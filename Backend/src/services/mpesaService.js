import crypto from 'crypto';
import axios from 'axios';
import { sequelize } from '../models/index.js';
import { AppError, NotFoundError, BadGatewayError, RequestTimeoutError } from '../utils/errors.js';
import { formatAmount, getPagination } from '../utils/helpers.js';
import { getDbSchema, safeQuery, safeScalar, ensureGovernanceTables, resolveOrganizationId } from '../utils/schemaHelper.js';
import savingsSnakeService from './savingsSnakeService.js';
import loanSnakeService from './loanSnakeService.js';
import accountingSnakeService from './accountingSnakeService.js';
import logger from '../utils/logger.js';

/**
 * Safaricom Daraja API integration + sacco_db idempotent payment auto-reconciliation.
 */
class MpesaService {
  constructor() {
    this.baseUrl = process.env.MPESA_ENV === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';
    this.shortcode = process.env.MPESA_SHORTCODE;
    this.passkey = process.env.MPESA_PASSKEY;
    this.consumerKey = process.env.MPESA_CONSUMER_KEY;
    this.consumerSecret = process.env.MPESA_CONSUMER_SECRET;
    this.callbackUrl = process.env.MPESA_CALLBACK_URL;
  }

  _hasCredentials() {
    return Boolean(this.consumerKey && this.consumerSecret && this.shortcode && this.passkey && this.callbackUrl);
  }

  _assertConfigured() {
    if (!this._hasCredentials()) {
      throw new AppError('M-Pesa Daraja credentials are not configured in server environment.', 400);
    }
  }

  _translateDarajaError(err, actionLabel) {
    if (err instanceof AppError) return err;
    if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
      return new RequestTimeoutError(`${actionLabel} timed out waiting for M-Pesa gateway. Verify transaction status before retrying.`);
    }
    return new BadGatewayError(`${actionLabel} failed due to an upstream payment gateway error. Verify transaction status before retrying.`);
  }

  async getAccessToken() {
    this._assertConfigured();
    try {
      const credentials = Buffer.from(`${this.consumerKey}:${this.consumerSecret}`).toString('base64');
      const res = await axios.get(`${this.baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
        headers: { Authorization: `Basic ${credentials}` },
        timeout: 15000,
      });
      return res.data.access_token;
    } catch (err) {
      logger.error('M-Pesa token request failed', { error: err?.message, code: err?.code });
      throw this._translateDarajaError(err, 'M-Pesa gateway authentication');
    }
  }

  getPassword(timestamp) {
    return Buffer.from(`${this.shortcode}${this.passkey}${timestamp}`).toString('base64');
  }

  getTimestamp() {
    return new Date().toISOString().replace(/[-T:.Z]/g, '').slice(0, 14);
  }

  async stkPush({ organizationId, phoneNumber, amount, accountRef, description = 'Payment' }) {
    const token = await this.getAccessToken();
    const timestamp = this.getTimestamp();

    const payload = {
      BusinessShortCode: this.shortcode,
      Password: this.getPassword(timestamp),
      Timestamp: timestamp,
      TransactionType: 'CustomerPayBillOnline',
      Amount: Math.ceil(amount),
      PartyA: phoneNumber,
      PartyB: this.shortcode,
      PhoneNumber: phoneNumber,
      CallBackURL: this.callbackUrl,
      AccountReference: accountRef,
      TransactionDesc: description,
    };

    let res;
    try {
      res = await axios.post(`${this.baseUrl}/mpesa/stkpush/v1/processrequest`, payload, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        timeout: 15000,
      });
    } catch (err) {
      logger.error('M-Pesa STK Push gateway call failed', { phoneNumber, accountRef, error: err?.message, code: err?.code });
      throw this._translateDarajaError(err, 'M-Pesa STK Push request');
    }

    await this.recordStkInitiation(organizationId, {
      phoneNumber,
      amount: Math.ceil(amount),
      accountRef,
      checkoutRequestId: res.data.CheckoutRequestID,
      merchantRequestId: res.data.MerchantRequestID,
    });

    logger.info(`STK Push initiated for ${phoneNumber}: ${res.data.CheckoutRequestID}`);
    return res.data;
  }

  async recordStkInitiation(organizationId, { phoneNumber, amount, accountRef, checkoutRequestId, merchantRequestId }) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      const id = crypto.randomUUID();
      await sequelize.query(
        `INSERT INTO mpesa_transactions
         (id, organization_id, transaction_type, amount, phone_number, account_reference, checkout_request_id, merchant_request_id, status, created_at)
         VALUES (?, ?, 'STK_PUSH', ?, ?, ?, ?, ?, 'PENDING', NOW())`,
        {
          replacements: [id, organizationId, formatAmount(amount), phoneNumber, accountRef || null, checkoutRequestId || null, merchantRequestId || null],
        }
      );
      return { id, checkoutRequestId };
    }

    const { MpesaTransaction } = await import('../models/index.js');
    const record = await MpesaTransaction.create({
      organizationId,
      phoneNumber,
      amount,
      checkoutRequestId,
      merchantRequestId,
      transactionType: 'stk_push',
      status: 'pending',
    });
    return { id: record.id, checkoutRequestId };
  }

  async _resolveAccountTarget(organizationId, accountReference, phoneNumber = null) {
    const ref = String(accountReference || '').trim();
    if (ref) {
      const [loan] = await safeQuery(
        `SELECT l.id, l.loan_number, l.member_id, m.organization_id
         FROM loans l
         JOIN members m ON m.id = l.member_id
         WHERE m.organization_id = ? AND UPPER(l.loan_number) = UPPER(?) AND l.status IN ('ACTIVE','RESTRUCTURED') LIMIT 1`,
        [organizationId, ref]
      );
      if (loan) return { module: 'LOANS', entityId: loan.id, label: loan.loan_number };

      const [savByAcc] = await safeQuery(
        `SELECT sa.id, sa.account_number, m.organization_id
         FROM savings_accounts sa
         JOIN members m ON m.id = sa.member_id
         WHERE m.organization_id = ? AND UPPER(sa.account_number) = UPPER(?) AND sa.status = 'ACTIVE' LIMIT 1`,
        [organizationId, ref]
      );
      if (savByAcc) return { module: 'SAVINGS', entityId: savByAcc.id, label: savByAcc.account_number };

      const [savByMemberNo] = await safeQuery(
        `SELECT sa.id, sa.account_number, m.organization_id
         FROM members m
         JOIN savings_accounts sa ON sa.member_id = m.id
         WHERE m.organization_id = ? AND UPPER(m.member_number) = UPPER(?) AND sa.status = 'ACTIVE'
         ORDER BY sa.created_at ASC LIMIT 1`,
        [organizationId, ref]
      );
      if (savByMemberNo) return { module: 'SAVINGS', entityId: savByMemberNo.id, label: savByMemberNo.account_number };
    }

    if (phoneNumber) {
      const last9 = String(phoneNumber).replace(/\D/g, '').slice(-9);
      if (last9.length === 9) {
        const [savByPhone] = await safeQuery(
          `SELECT sa.id, sa.account_number
           FROM members m
           LEFT JOIN member_contacts mc ON mc.member_id = m.id AND mc.contact_type = 'PRIMARY_PHONE'
           LEFT JOIN users u ON u.id = m.user_id
           JOIN savings_accounts sa ON sa.member_id = m.id AND sa.status = 'ACTIVE'
           WHERE m.organization_id = ? AND (mc.contact_value LIKE ? OR u.phone LIKE ?)
           ORDER BY sa.created_at ASC LIMIT 1`,
          [organizationId, `%${last9}`, `%${last9}`]
        );
        if (savByPhone) return { module: 'SAVINGS', entityId: savByPhone.id, label: savByPhone.account_number };
      }
    }

    return null;
  }

  async _postMpesaGlEntry(organizationId, { module, amount, receipt, description }) {
    try {
      const creditCode = module === 'LOANS' ? '1100' : '2001';
      await accountingSnakeService.post({
        organizationId,
        description: `M-Pesa ${receipt}: ${description}`,
        lines: [
          { accountCode: '1002', type: 'debit', amount },
          { accountCode: creditCode, type: 'credit', amount },
        ],
      });
    } catch (err) {
      logger.warn(`M-Pesa auto GL posting skipped (${receipt}): ${err.message}`);
    }
  }

  async reconcilePaymentRecord(organizationId, { mpesaTxId, amount, receiptNumber, accountReference, phoneNumber, processedBy = null }) {
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) return { reconciled: false, reason: 'Invalid amount' };

    const existingTarget = await this._resolveAccountTarget(organizationId, accountReference, phoneNumber);
    if (!existingTarget) {
      return { reconciled: false, reason: 'No matching active loan, savings account, or member reference found.' };
    }

    if (receiptNumber) {
      if (existingTarget.module === 'LOANS') {
        const existingRepayment = await safeQuery(
          `SELECT id FROM loan_repayments WHERE loan_id = ? AND receipt_number = ? LIMIT 1`,
          [existingTarget.entityId, receiptNumber]
        );
        if (existingRepayment.length > 0) {
          await sequelize.query(
            `UPDATE mpesa_transactions SET status = 'RECONCILED', reconciled_module = ?, reconciled_entity_id = ? WHERE id = ?`,
            { replacements: [existingTarget.module, existingTarget.entityId, mpesaTxId] }
          );
          return { alreadyReconciled: true, reconciled: true, module: existingTarget.module, entityId: existingTarget.entityId, label: existingTarget.label };
        }
      } else {
        const existingDeposit = await safeQuery(
          `SELECT id FROM deposits WHERE savings_account_id = ? AND channel_reference = ? LIMIT 1`,
          [existingTarget.entityId, receiptNumber]
        );
        if (existingDeposit.length > 0) {
          await sequelize.query(
            `UPDATE mpesa_transactions SET status = 'RECONCILED', reconciled_module = ?, reconciled_entity_id = ? WHERE id = ?`,
            { replacements: [existingTarget.module, existingTarget.entityId, mpesaTxId] }
          );
          return { alreadyReconciled: true, reconciled: true, module: existingTarget.module, entityId: existingTarget.entityId, label: existingTarget.label };
        }
      }
    }

    const target = existingTarget;

    if (target.module === 'LOANS') {
      await loanSnakeService.repay(target.entityId, organizationId, {
        amount: parsedAmount,
        paymentMethod: 'mpesa',
        externalReference: receiptNumber,
        processedBy,
        skipAccounting: true,
      });
    } else {
      await savingsSnakeService.deposit(organizationId, null, {
        accountId: target.entityId,
        amount: parsedAmount,
        paymentMethod: 'mpesa',
        externalReference: receiptNumber,
        description: `M-Pesa Deposit (${receiptNumber})`,
        processedBy,
        skipAccounting: true,
      });
    }

    await sequelize.query(
      `UPDATE mpesa_transactions
       SET status = 'RECONCILED', reconciled_module = ?, reconciled_entity_id = ?
       WHERE id = ?`,
      { replacements: [target.module, target.entityId, mpesaTxId] }
    );

    await this._postMpesaGlEntry(organizationId, {
      module: target.module,
      amount: parsedAmount,
      receipt: receiptNumber || mpesaTxId,
      description: `${target.module} auto-reconciliation (${target.label})`,
    });

    return { reconciled: true, module: target.module, entityId: target.entityId, label: target.label };
  }

  async handleCallback(organizationId, callbackData) {
    const stkCallback = callbackData?.Body?.stkCallback;
    if (!stkCallback?.CheckoutRequestID) {
      logger.warn('Malformed M-Pesa STK callback payload ignored.');
      return { ignored: true };
    }

    const { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = stkCallback;
    const schema = await getDbSchema();

    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      const t = await sequelize.transaction();
      let txRow = null;
      let shouldReconcile = false;
      try {
        const [rows] = await sequelize.query(
          `SELECT * FROM mpesa_transactions WHERE checkout_request_id = ? LIMIT 1 FOR UPDATE`,
          { replacements: [CheckoutRequestID], transaction: t }
        );
        txRow = rows?.[0];
        if (!txRow) {
          await t.commit();
          logger.warn(`STK callback for unknown checkout request: ${CheckoutRequestID}`);
          return { notFound: true };
        }

        const currentStatus = String(txRow.status || '').toUpperCase();
        const needsRecoveryReconcile =
          currentStatus === 'COMPLETED' && !txRow.reconciled_module && Number(ResultCode) === 0;

        if (currentStatus === 'RECONCILED' || (currentStatus === 'COMPLETED' && !needsRecoveryReconcile)) {
          await t.commit();
          return { alreadyProcessed: true, status: txRow.status };
        }

        const meta = CallbackMetadata?.Item
          ? Object.fromEntries(CallbackMetadata.Item.map((i) => [i.Name, i.Value]))
          : {};
        const nextStatus = Number(ResultCode) === 0 ? 'COMPLETED' : 'FAILED';

        await sequelize.query(
          `UPDATE mpesa_transactions
           SET status = ?, mpesa_receipt_number = COALESCE(?, mpesa_receipt_number),
               transaction_date = COALESCE(NOW(), transaction_date),
               result_code = ?, result_desc = ?, raw_callback_payload = ?
           WHERE id = ?`,
          {
            replacements: [
              nextStatus,
              meta.MpesaReceiptNumber || null,
              String(ResultCode ?? ''),
              String(ResultDesc || ''),
              JSON.stringify(callbackData),
              txRow.id,
            ],
            transaction: t,
          }
        );
        await t.commit();
        shouldReconcile = Number(ResultCode) === 0;

        if (shouldReconcile) {
          const resolvedOrg = await resolveOrganizationId(txRow.organization_id || organizationId);
          try {
            return await this.reconcilePaymentRecord(resolvedOrg, {
              mpesaTxId: txRow.id,
              amount: meta.Amount || txRow.amount,
              receiptNumber: meta.MpesaReceiptNumber || txRow.mpesa_receipt_number || CheckoutRequestID,
              accountReference: txRow.account_reference,
              phoneNumber: meta.PhoneNumber || txRow.phone_number,
            });
          } catch (recErr) {
            logger.error('M-Pesa STK callback ledger reconciliation failed', {
              mpesaTxId: txRow.id,
              checkoutRequestId: CheckoutRequestID,
              error: recErr.message,
            });
            await sequelize.query(
              `UPDATE mpesa_transactions SET result_desc = ? WHERE id = ? AND status != 'RECONCILED'`,
              { replacements: [`Payment captured; awaiting manual reconciliation: ${String(recErr.message).slice(0, 180)}`, txRow.id] }
            ).catch(() => {});
            return { reconciled: false, pendingManualReconciliation: true, reason: recErr.message };
          }
        }
        return { failed: true, resultDesc: ResultDesc };
      } catch (err) {
        try { await t.rollback(); } catch { /* already committed/rolled back */ }
        throw err;
      }
    }

    const { MpesaTransaction } = await import('../models/index.js');
    const record = await MpesaTransaction.findOne({ where: { checkoutRequestId: CheckoutRequestID, organizationId } });
    if (!record) return;
    if (['completed', 'reconciled'].includes(String(record.status).toLowerCase())) return { alreadyProcessed: true };

    if (ResultCode === 0 && CallbackMetadata?.Item) {
      const meta = Object.fromEntries(CallbackMetadata.Item.map((i) => [i.Name, i.Value]));
      await record.update({
        status: 'completed',
        mpesaReceiptNumber: meta.MpesaReceiptNumber,
        resultCode: String(ResultCode),
        resultDesc: ResultDesc,
        callbackPayload: callbackData,
      });
    } else {
      await record.update({
        status: 'failed',
        resultCode: String(ResultCode),
        resultDesc: ResultDesc,
        callbackPayload: callbackData,
      });
    }
  }

  async validateC2B(organizationId, payload = {}) {
    const resolvedOrg = await resolveOrganizationId(organizationId);
    const amount = parseFloat(payload.TransAmount || 0);
    if (!resolvedOrg || !Number.isFinite(amount) || amount <= 0) {
      return { ResultCode: 'C2B00013', ResultDesc: 'Rejected: Invalid Amount' };
    }
    const target = await this._resolveAccountTarget(resolvedOrg, payload.BillRefNumber, payload.MSISDN);
    if (!target) {
      return { ResultCode: 'C2B00012', ResultDesc: 'Rejected: Invalid Account Number' };
    }
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }

  async handleC2BConfirmation(organizationId, payload = {}) {
    await ensureGovernanceTables();
    const resolvedOrg = await resolveOrganizationId(organizationId);
    const transId = String(payload.TransID || '').trim();
    const amount = formatAmount(payload.TransAmount);
    const phone = String(payload.MSISDN || '').trim();
    const accountRef = String(payload.BillRefNumber || '').trim();

    if (!transId || amount <= 0) {
      throw new AppError('Invalid C2B confirmation payload.', 400);
    }

    const t = await sequelize.transaction();
    let txId = crypto.randomUUID();
    let targetRow = null;
    try {
      const [existing] = await sequelize.query(
        `SELECT id, status, reconciled_module FROM mpesa_transactions WHERE mpesa_receipt_number = ? LIMIT 1 FOR UPDATE`,
        { replacements: [transId], transaction: t }
      );
      if (existing?.[0]) {
        targetRow = existing[0];
        if (String(targetRow.status).toUpperCase() === 'RECONCILED' || targetRow.reconciled_module) {
          await t.commit();
          return { alreadyProcessed: true, status: targetRow.status, receipt: transId };
        }
        txId = targetRow.id;
      } else {
        await sequelize.query(
          `INSERT INTO mpesa_transactions
           (id, organization_id, transaction_type, mpesa_receipt_number, transaction_date, amount, phone_number, account_reference, raw_callback_payload, status, created_at)
           VALUES (?, ?, 'C2B_PAYBILL', ?, NOW(), ?, ?, ?, ?, 'COMPLETED', NOW())`,
          {
            replacements: [txId, resolvedOrg, transId, amount, phone, accountRef, JSON.stringify(payload)],
            transaction: t,
          }
        );
      }
      await t.commit();
    } catch (err) {
      await t.rollback();
      throw err;
    }

    try {
      const reconciled = await this.reconcilePaymentRecord(resolvedOrg, {
        mpesaTxId: txId,
        amount,
        receiptNumber: transId,
        accountReference: accountRef,
        phoneNumber: phone,
      });
      return { id: txId, receipt: transId, amount, ...reconciled };
    } catch (recErr) {
      logger.error('M-Pesa C2B ledger reconciliation failed', { mpesaTxId: txId, receipt: transId, error: recErr.message });
      return { id: txId, receipt: transId, amount, reconciled: false, pendingManualReconciliation: true, reason: recErr.message };
    }
  }

  async listTransactions(organizationId, query = {}) {
    const schema = await getDbSchema();
    const { page, limit, offset } = getPagination(query);
    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      const params = [organizationId];
      let extra = '';
      if (query.status) {
        extra += ' AND UPPER(status) = ?';
        params.push(String(query.status).toUpperCase());
      }
      const total = Number(
        await safeScalar(
          `SELECT COUNT(*) AS val FROM mpesa_transactions WHERE (organization_id = ? OR organization_id IS NULL) ${extra}`,
          params
        )
      );
      const rows = await safeQuery(
        `SELECT * FROM mpesa_transactions WHERE (organization_id = ? OR organization_id IS NULL) ${extra} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );
      return { rows, count: total, page, limit };
    }

    const { MpesaTransaction } = await import('../models/index.js');
    const where = { organizationId };
    if (query.status) where.status = query.status;
    const { count, rows } = await MpesaTransaction.findAndCountAll({
      where, limit, offset, order: [['createdAt', 'DESC']],
    });
    return { rows, count, page, limit };
  }

  async getStatus(organizationId, checkoutRequestId, { skipGateway = false } = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      const [row] = await safeQuery(
        `SELECT * FROM mpesa_transactions WHERE checkout_request_id = ? AND (organization_id = ? OR organization_id IS NULL) LIMIT 1`,
        [checkoutRequestId, organizationId]
      );
      if (!row) return null;

      const upperStatus = String(row.status || '').toUpperCase();
      if (upperStatus === 'PENDING' && !skipGateway && this._hasCredentials()) {
        try {
          const darajaRes = await this.queryTransactionStatus(checkoutRequestId);
          if (darajaRes && darajaRes.ResultCode !== undefined && darajaRes.ResultCode !== null) {
            const numericCode = Number(darajaRes.ResultCode);
            const syntheticCallback = {
              Body: {
                stkCallback: {
                  CheckoutRequestID: checkoutRequestId,
                  ResultCode: numericCode,
                  ResultDesc: darajaRes.ResultDesc || (numericCode === 0 ? 'Success via Daraja query' : 'Failed via Daraja query'),
                  CallbackMetadata: { Item: [{ Name: 'Amount', Value: row.amount }] },
                },
              },
            };
            await this.handleCallback(organizationId, syntheticCallback);
            const [refreshed] = await safeQuery(
              `SELECT * FROM mpesa_transactions WHERE checkout_request_id = ? LIMIT 1`,
              [checkoutRequestId]
            );
            return {
              ...(refreshed || row),
              verificationState: numericCode === 0 ? 'VERIFIED' : 'FAILED',
            };
          }
        } catch (err) {
          logger.warn('M-Pesa unknown-outcome query failed safely', { checkoutRequestId, error: err.message });
          return {
            ...row,
            verificationState: 'UNKNOWN_REQUIRES_VERIFICATION',
            unknownOutcome: true,
          };
        }
      }

      return {
        ...row,
        verificationState: upperStatus === 'PENDING' ? 'PENDING_CONFIRMATION' : upperStatus,
      };
    }
    const { MpesaTransaction } = await import('../models/index.js');
    return MpesaTransaction.findOne({ where: { checkoutRequestId, organizationId } });
  }

  async reconcileManual(organizationId, txId, { accountReference = null, processedBy = null } = {}) {
    await ensureGovernanceTables();
    const [tx] = await safeQuery(
      `SELECT * FROM mpesa_transactions WHERE id = ? AND (organization_id = ? OR organization_id IS NULL) LIMIT 1`,
      [txId, organizationId]
    );
    if (!tx) throw new NotFoundError('M-Pesa transaction not found.');
    if (String(tx.status).toUpperCase() === 'RECONCILED') {
      return { alreadyReconciled: true, id: tx.id };
    }
    const result = await this.reconcilePaymentRecord(organizationId, {
      mpesaTxId: tx.id,
      amount: tx.amount,
      receiptNumber: tx.mpesa_receipt_number || tx.id,
      accountReference: accountReference || tx.account_reference,
      phoneNumber: tx.phone_number,
      processedBy,
    });
    if (!result.reconciled) {
      throw new AppError(result.reason || 'Unable to match M-Pesa transaction to loan or savings account.', 400);
    }
    return { id: tx.id, ...result };
  }

  async queryTransactionStatus(checkoutRequestId) {
    const token = await this.getAccessToken();
    const timestamp = this.getTimestamp();

    const res = await axios.post(`${this.baseUrl}/mpesa/stkpushquery/v1/query`, {
      BusinessShortCode: this.shortcode,
      Password: this.getPassword(timestamp),
      Timestamp: timestamp,
      CheckoutRequestID: checkoutRequestId,
    }, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
    });
    return res.data;
  }

  async b2cPayment({ phoneNumber, amount, remarks, occasion = '' }) {
    const token = await this.getAccessToken();

    const res = await axios.post(`${this.baseUrl}/mpesa/b2c/v3/paymentrequest`, {
      OriginatorConversationID: `B2C-${Date.now()}`,
      InitiatorName: process.env.MPESA_B2C_INITIATOR,
      SecurityCredential: process.env.MPESA_B2C_SECURITY_CREDENTIAL,
      CommandID: 'BusinessPayment',
      Amount: Math.ceil(amount),
      PartyA: this.shortcode,
      PartyB: phoneNumber,
      Remarks: remarks,
      QueueTimeOutURL: `${this.callbackUrl}/b2c/timeout`,
      ResultURL: `${this.callbackUrl}/b2c/result`,
      Occasion: occasion,
    }, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
    });

    logger.info(`B2C initiated to ${phoneNumber}: KES ${amount}`);
    return res.data;
  }
}

export default new MpesaService();
