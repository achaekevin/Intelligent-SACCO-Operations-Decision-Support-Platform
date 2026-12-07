import savingsService from '../services/savingsService.js';
import approvalService, { REQUEST_TYPES } from '../services/approvalService.js';
import { assertMemberOwnership, assertMakerChecker } from '../utils/schemaHelper.js';
import { ForbiddenError } from '../utils/errors.js';
import { ROLES } from '../constants/index.js';
import { successResponse, createdResponse, paginatedResponse } from '../utils/response.js';

class SavingsController {
  // ─── Accounts ─────────────────────────────────────────────────
  async createAccount(req, res, next) {
    try {
      const account = await savingsService.createAccount(
        req.user.organizationId,
        req.body.branchId || req.user.branchId,
        req.body.memberId,
        req.body,
      );
      return createdResponse(res, { message: 'Savings account opened.', data: account });
    } catch (err) { next(err); }
  }

  async listAccounts(req, res, next) {
    try {
      const result = await savingsService.getAccounts(req.user.organizationId, req.query);
      return paginatedResponse(res, { data: result.accounts, total: result.total, page: result.page, limit: result.limit });
    } catch (err) { next(err); }
  }

  async getAccountById(req, res, next) {
    try {
      const account = await savingsService.getAccountById(req.params.id, req.user.organizationId);
      await assertMemberOwnership(req, account.memberId);
      return successResponse(res, { data: account });
    } catch (err) { next(err); }
  }

  async getMemberAccounts(req, res, next) {
    try {
      const accounts = await savingsService.getAccountsByMember(req.params.memberId, req.user.organizationId);
      return successResponse(res, { data: accounts });
    } catch (err) { next(err); }
  }

  // ─── Transactions ─────────────────────────────────────────────
  async deposit(req, res, next) {
    try {
      const result = await savingsService.deposit(
        req.user.organizationId,
        req.user.branchId,
        { ...req.body, processedBy: req.user.id },
      );
      return createdResponse(res, { message: 'Deposit processed successfully.', data: result });
    } catch (err) { next(err); }
  }

  async withdraw(req, res, next) {
    try {
      const amount = parseFloat(req.body.amount || 0);
      const threshold = await approvalService.getThreshold(req.user.organizationId, 'high_value_withdrawal_limit');

      if (amount > threshold) {
        if (req.body.approvalRequestId) {
          const reqRow = await approvalService.getById(req.body.approvalRequestId, req.user.organizationId);
          if (reqRow.decision !== 'APPROVED' || reqRow.request_type !== REQUEST_TYPES.HIGH_VALUE_WITHDRAWAL) {
            throw new ForbiddenError('Valid Manager/Admin approval is required for high-value withdrawals.');
          }
          assertMakerChecker(reqRow.maker_id, reqRow.checker_id, 'authorize your own withdrawal');
        } else {
          const approvalRequest = await approvalService.createRequest({
            organizationId: req.user.organizationId,
            branchId: req.user.branchId,
            requestType: REQUEST_TYPES.HIGH_VALUE_WITHDRAWAL,
            entityId: req.body.accountId,
            referenceNo: `WTH-${Date.now().toString().slice(-6)}`,
            amount,
            title: `High-Value Savings Withdrawal (KES ${amount.toLocaleString()})`,
            reason: req.body.description || `Withdrawal exceeds threshold of KES ${threshold.toLocaleString()}`,
            maker: req.user,
            metadata: {
              accountId: req.body.accountId,
              amount,
              paymentMethod: req.body.paymentMethod || 'cash',
              externalReference: req.body.externalReference || null,
            },
          });
          return res.status(202).json({
            success: true,
            requiresApproval: true,
            message: `Withdrawal exceeds KES ${threshold.toLocaleString()} limit and has been routed for Manager approval.`,
            data: approvalRequest,
          });
        }
      }

      const result = await savingsService.withdraw(
        req.user.organizationId,
        req.user.branchId,
        { ...req.body, processedBy: req.user.id },
      );
      return successResponse(res, { message: 'Withdrawal processed successfully.', data: result });
    } catch (err) { next(err); }
  }

  async transfer(req, res, next) {
    try {
      const result = await savingsService.transfer(req.user.organizationId, {
        ...req.body,
        processedBy: req.user.id,
      });
      return successResponse(res, { message: 'Transfer processed successfully.', data: result });
    } catch (err) { next(err); }
  }

  async reverseTransaction(req, res, next) {
    try {
      if (req.body.approvalRequestId) {
        const reqRow = await approvalService.getById(req.body.approvalRequestId, req.user.organizationId);
        if (reqRow.decision !== 'APPROVED' || reqRow.request_type !== REQUEST_TYPES.TRANSACTION_REVERSAL) {
          throw new ForbiddenError('Transaction reversal requires approved maker-checker authorization.');
        }
        assertMakerChecker(reqRow.maker_id, reqRow.checker_id, 'authorize your own reversal');
        const result = await savingsService.reverseTransaction(
          req.params.transactionId,
          req.user.organizationId,
          { reason: req.body.reason, reversedBy: req.user.id },
        );
        return successResponse(res, { message: 'Transaction reversed.', data: result });
      }

      const approvalRequest = await approvalService.createRequest({
        organizationId: req.user.organizationId,
        branchId: req.user.branchId,
        requestType: REQUEST_TYPES.TRANSACTION_REVERSAL,
        entityId: req.params.transactionId,
        referenceNo: `REV-${Date.now().toString().slice(-6)}`,
        amount: parseFloat(req.body.amount || 0),
        title: `Transaction Reversal Request`,
        reason: req.body.reason,
        maker: req.user,
        metadata: { transactionId: req.params.transactionId, reason: req.body.reason },
      });
      return res.status(202).json({
        success: true,
        requiresApproval: true,
        message: 'Reversal request submitted for secondary authorization (maker-checker).',
        data: approvalRequest,
      });
    } catch (err) { next(err); }
  }

  async listTransactions(req, res, next) {
    try {
      const result = await savingsService.getTransactions(req.user.organizationId, req.query);
      return paginatedResponse(res, { data: result.transactions, total: result.total, page: result.page, limit: result.limit });
    } catch (err) { next(err); }
  }

  async getAccountTransactions(req, res, next) {
    try {
      const account = await savingsService.getAccountById(req.params.id, req.user.organizationId);
      await assertMemberOwnership(req, account.memberId);
      const result = await savingsService.getAccountTransactions(req.params.id, req.user.organizationId, req.query);
      return paginatedResponse(res, { data: result.transactions, total: result.total, page: result.page, limit: result.limit });
    } catch (err) { next(err); }
  }

  async getReceipt(req, res, next) {
    try {
      const receipt = await savingsService.getTransactionReceipt(
        req.params.transactionId,
        req.user.organizationId
      );
      if ((req.user.role || '').toLowerCase() === ROLES.MEMBER && receipt.member?.id) {
        await assertMemberOwnership(req, receipt.member.id);
      }
      return successResponse(res, { data: receipt });
    } catch (err) { next(err); }
  }
}

export default new SavingsController();
