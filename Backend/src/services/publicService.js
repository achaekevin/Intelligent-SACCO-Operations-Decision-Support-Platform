import crypto from 'crypto';
import sequelize from '../config/database.js';
import {
  getDbSchema,
  safeQuery,
  safeScalar,
  resolveOrganizationId,
  ensureGovernanceTables,
} from '../utils/schemaHelper.js';

const DEFAULT_PUBLIC_ORGANIZATION = {
  name: 'Imara SACCO',
  code: 'IMARA',
  phone: '+254 700 412 890',
  email: 'hello@imarasacco.co.ke',
  address: 'Kisii, Kenya',
  website: '',
  currency: 'KES',
};

class PublicService {
  async getPublicProducts() {
    const schema = await getDbSchema();
    const orgId = await resolveOrganizationId();

    const result = {
      organization: { ...DEFAULT_PUBLIC_ORGANIZATION },
      fees: {
        processingFeePercent: 1.5,
        insuranceFeePercent: 0.5,
        currency: 'KES',
      },
      loanProducts: [],
      savingsProducts: [],
    };

    if (!orgId) {
      return result;
    }

    if (schema.tables.has('organizations')) {
      const [org] = await safeQuery(
        `SELECT name, code, email, phone, address, website FROM organizations WHERE id = ? LIMIT 1`,
        [orgId]
      );
      if (org) {
        result.organization = {
          name: org.name || DEFAULT_PUBLIC_ORGANIZATION.name,
          code: org.code || DEFAULT_PUBLIC_ORGANIZATION.code,
          phone: org.phone || DEFAULT_PUBLIC_ORGANIZATION.phone,
          email: org.email || DEFAULT_PUBLIC_ORGANIZATION.email,
          address: org.address || DEFAULT_PUBLIC_ORGANIZATION.address,
          website: org.website || '',
          currency: 'KES',
        };
      }
    }

    if (schema.tables.has('organization_settings')) {
      const settingsRows = await safeQuery(
        `SELECT setting_key, setting_value
         FROM organization_settings
         WHERE organization_id = ?
           AND setting_key IN ('loan_processing_fee_percent', 'loan_insurance_fee_percent', 'sacco_currency')`,
        [orgId]
      );
      for (const row of settingsRows) {
        if (row.setting_key === 'loan_processing_fee_percent') {
          result.fees.processingFeePercent = Number(row.setting_value ?? 1.5);
        } else if (row.setting_key === 'loan_insurance_fee_percent') {
          result.fees.insuranceFeePercent = Number(row.setting_value ?? 0.5);
        } else if (row.setting_key === 'sacco_currency' && row.setting_value) {
          result.fees.currency = String(row.setting_value).toUpperCase();
          result.organization.currency = result.fees.currency;
        }
      }
    }

    if (schema.tables.has('loan_products')) {
      const rawLoanProducts = schema.isSnakeCase
        ? await safeQuery(
            `SELECT id, name, code, interest_rate, interest_type, min_amount, max_amount,
                    min_duration_months, max_duration_months, max_multiplier_of_savings,
                    penalty_rate, status
             FROM loan_products
             WHERE organization_id = ?
               AND UPPER(COALESCE(status, 'ACTIVE')) = 'ACTIVE'
             ORDER BY min_amount ASC`,
            [orgId]
          )
        : await safeQuery(
            `SELECT id, name, code, type AS product_type,
                    interestRate AS interest_rate,
                    interestMethod AS interest_type,
                    minAmount AS min_amount,
                    maxAmount AS max_amount,
                    minTermMonths AS min_duration_months,
                    maxTermMonths AS max_duration_months,
                    multiplierOfSavings AS max_multiplier_of_savings,
                    processingFeePercent AS processing_fee_percent,
                    insuranceFeePercent AS insurance_fee_percent,
                    penaltyRate AS penalty_rate,
                    requiresGuarantor AS requires_guarantor,
                    minGuarantors AS min_guarantors
             FROM loan_products
             WHERE organizationId = ?
               AND isActive = 1
               AND deletedAt IS NULL
             ORDER BY minAmount ASC`,
            [orgId]
          );

      result.loanProducts = rawLoanProducts.map((lp) => {
        const rawMethod = String(lp.interest_type || 'reducing_balance').toLowerCase();
        const isFlat = rawMethod.includes('flat');
        return {
          id: lp.id,
          name: lp.name,
          code: lp.code || '',
          productType: lp.product_type || null,
          interestRate: Number(lp.interest_rate || 0),
          interestMethod: isFlat ? 'flat' : 'reducing_balance',
          interestMethodLabel: isFlat ? 'Flat Rate' : 'Reducing Balance',
          minAmount: Number(lp.min_amount || 1000),
          maxAmount: Number(lp.max_amount || 2000000),
          minTermMonths: Number(lp.min_duration_months || 1),
          maxTermMonths: Number(lp.max_duration_months || 48),
          savingsMultiplier:
            lp.max_multiplier_of_savings !== undefined && lp.max_multiplier_of_savings !== null
              ? Number(lp.max_multiplier_of_savings)
              : 0,
          processingFeePercent:
            lp.processing_fee_percent !== undefined && lp.processing_fee_percent !== null
              ? Number(lp.processing_fee_percent)
              : result.fees.processingFeePercent,
          insuranceFeePercent:
            lp.insurance_fee_percent !== undefined && lp.insurance_fee_percent !== null
              ? Number(lp.insurance_fee_percent)
              : result.fees.insuranceFeePercent,
          penaltyRate: Number(lp.penalty_rate || 0),
          requiresGuarantor: lp.requires_guarantor !== undefined ? Boolean(lp.requires_guarantor) : true,
          minGuarantors: Number(lp.min_guarantors ?? 1),
        };
      });
    }

    if (schema.tables.has('savings_products')) {
      const rawSavings = await safeQuery(
        `SELECT id, name, code, description, interest_rate, interest_posting_frequency,
                min_balance, min_deposit, allow_withdrawal, status
         FROM savings_products
         WHERE organization_id = ?
           AND UPPER(COALESCE(status, 'ACTIVE')) = 'ACTIVE'
         ORDER BY min_deposit ASC`,
        [orgId]
      );

      result.savingsProducts = rawSavings.map((sp) => ({
        id: sp.id,
        name: sp.name,
        code: sp.code || '',
        description: sp.description || '',
        interestRate: Number(sp.interest_rate || 0),
        postingFrequency: sp.interest_posting_frequency || 'ANNUALLY',
        minBalance: Number(sp.min_balance || 0),
        minDeposit: Number(sp.min_deposit || 0),
        allowWithdrawal: Boolean(sp.allow_withdrawal),
      }));
    }

    return result;
  }

  async createPublicInquiry(payload) {
    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId();
    if (!orgId) {
      const err = new Error('SACCO organization configuration is unavailable.');
      err.statusCode = 503;
      throw err;
    }

    const total = await safeScalar(
      `SELECT COUNT(*) AS total FROM public_inquiries WHERE organization_id = ?`,
      [orgId]
    );
    const id = crypto.randomUUID();
    const randomSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const inquiryNumber = `INQ-${new Date().getFullYear()}${String(total + 1).padStart(4, '0')}-${randomSuffix}`;
    const category = String(payload.category || 'MEMBERSHIP').toUpperCase();
    const sourcePage = String(payload.sourcePage || 'support').slice(0, 60);

    await sequelize.query(
      `INSERT INTO public_inquiries
         (id, organization_id, inquiry_number, full_name, email, phone, employer_or_chama, category, message, source_page, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', NOW(), NOW())`,
      {
        replacements: [
          id,
          orgId,
          inquiryNumber,
          payload.fullName,
          payload.email,
          payload.phone || null,
          payload.employerOrChama || null,
          category,
          payload.message,
          sourcePage,
        ],
      }
    );

    return {
      id,
      inquiryNumber,
      category,
      status: 'NEW',
    };
  }
}

export default new PublicService();
