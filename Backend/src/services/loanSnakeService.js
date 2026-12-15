import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sequelize } from '../models/index.js';
import { NotFoundError, AppError, ForbiddenError, ConflictError } from '../utils/errors.js';
import accountingSnakeService from './accountingSnakeService.js';
import {
  generateTransactionRef, calculateEMI, calculateSimpleInterest, formatAmount, getPagination,
} from '../utils/helpers.js';
import { assertMakerChecker, safeQuery, safeScalar, ensureGovernanceTables } from '../utils/schemaHelper.js';
import { resolveContainedPath } from '../utils/security.js';
import {
  normalizeKenyanNationalId,
  normalizeKenyanKraPin,
  validateKenyanNationalId,
  validateKenyanKraPin,
  validateIdentityPair,
} from '../utils/kenyanIdentity.js';
import approvalService, { REQUEST_TYPES } from './approvalService.js';
import LoanEligibilityEngine from './LoanEligibilityEngine.js';
import notificationService from './notificationService.js';
import { DECLARATION_VERSION } from '../validators/loanValidator.js';
import logger from '../utils/logger.js';

const DECLARATION_STATEMENTS = [
  'I confirm that the information provided in this application is accurate and complete.',
  'I authorize the SACCO to verify the information and supporting documents submitted.',
  'I understand that submitting this application does not guarantee loan approval.',
  'I agree to comply with the applicable SACCO loan terms and conditions if my application is approved.',
];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const LOAN_DOC_UPLOAD_DIR = path.join(__dirname, '../../uploads/loan-documents');

/**
 * Returns the standardized document checklist required for a given loan product.
 */
export const getProductDocumentChecklist = (product) => {
  if (product?.required_documents) {
    try {
      const parsed = typeof product.required_documents === 'string'
        ? JSON.parse(product.required_documents)
        : product.required_documents;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((d, idx) => ({
          type: String(d.type || `DOC_${idx + 1}`).toUpperCase(),
          label: d.label || d.name || String(d.type || 'Supporting Document'),
          required: d.required !== false,
        }));
      }
    } catch {
      // Fall back to default checklist if JSON is malformed
    }
  }

  return [
    { type: 'IDENTITY_DOC', label: 'National ID Card OR KRA PIN Certificate / Form', required: true },
  ];
};

const IDENTITY_DOC_TYPES = ['IDENTITY_DOC', 'NATIONAL_ID', 'KRA_PIN', 'ID_CARD'];

const checkIdentityVerificationReady = (docRows = []) => {
  const returned = docRows.filter((d) => String(d.status || '').toUpperCase() === 'RETURNED_FOR_CORRECTION');
  const uploadedOrComplete = docRows.filter(
    (d) => Boolean(d.stored_filename) || ['UPLOADED', 'COMPLETE'].includes(String(d.status || '').toUpperCase())
  );
  const identityDocs = uploadedOrComplete.filter((d) =>
    IDENTITY_DOC_TYPES.includes(String(d.document_type || '').toUpperCase())
  );
  const hasVerificationUpload = identityDocs.length > 0 || uploadedOrComplete.length > 0;
  const hasCompletedVerification =
    (identityDocs.length > 0 && identityDocs.some((d) => String(d.status || '').toUpperCase() === 'COMPLETE')) ||
    uploadedOrComplete.some((d) => String(d.status || '').toUpperCase() === 'COMPLETE');

  return {
    returned,
    uploadedOrComplete,
    hasVerificationUpload,
    hasCompletedVerification,
  };
};
const STATUS_FROM_SNAKE = {
  DRAFT: 'returned',
  RETURNED: 'returned',
  DEFERRED: 'deferred',
  SUBMITTED: 'pending',
  VERIFIED: 'under_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  DISBURSED: 'disbursed',
  ACTIVE: 'disbursed',
  PAID_OFF: 'completed',
  DEFAULTED: 'defaulted',
  RESTRUCTURED: 'restructured',
  WRITTEN_OFF: 'defaulted',
};

const normStatus = (raw) => STATUS_FROM_SNAKE[String(raw || '').toUpperCase()] || 'pending';

const calcFigures = (principal, rate, method, termMonths) => {
  const m = String(method || 'REDUCING_BALANCE').toLowerCase();
  const p = parseFloat(principal);
  const r = parseFloat(rate);
  const n = parseInt(termMonths, 10);
  if (m === 'flat') {
    const interestAmount = formatAmount(calculateSimpleInterest(p, r, n));
    const totalRepayable = formatAmount(p + interestAmount);
    const monthlyInstallment = formatAmount(totalRepayable / n);
    return { interestAmount, totalRepayable, monthlyInstallment, interestMethod: 'flat' };
  }
  const monthlyInstallment = formatAmount(calculateEMI(p, r, n));
  const totalRepayable = formatAmount(monthlyInstallment * n);
  const interestAmount = formatAmount(Math.max(0, totalRepayable - p));
  return { interestAmount, totalRepayable, monthlyInstallment, interestMethod: 'reducing_balance' };
};

const writeAudit = async (userId, action, entityName, entityId, oldValues, newValues) => {
  try {
    await sequelize.query(
      `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, old_values, new_values, created_at)
       VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
      {
        replacements: [
          userId || null,
          action,
          entityName,
          entityId,
          oldValues ? JSON.stringify(oldValues) : null,
          newValues ? JSON.stringify(newValues) : null,
        ],
      }
    );
  } catch (e) {
    logger.warn(`Audit log notice (${action}): ${e.message}`);
  }
};

export const resolveLoanOrApp = async (id, organizationId) => {
  const [loanRow] = await safeQuery(
    `SELECT l.*, m.organization_id, m.branch_id, m.member_number, m.first_name, m.last_name, m.user_id AS member_user_id,
            m.id_number AS member_national_id, m.tax_number AS member_kra_pin,
            p.name AS product_name, p.code AS product_code, p.interest_type, p.penalty_rate, p.required_documents AS product_required_documents
     FROM loans l
     JOIN members m ON m.id = l.member_id
     LEFT JOIN loan_products p ON p.id = l.product_id
     WHERE (l.id = ? OR l.application_id = ?) AND m.organization_id = ?
     LIMIT 1`,
    [id, id, organizationId]
  );

  const appId = loanRow?.application_id || id;
  const [appRow] = await safeQuery(
    `SELECT a.*, m.organization_id, m.branch_id, m.member_number, m.first_name, m.last_name, m.user_id AS member_user_id,
            m.id_number AS member_national_id, m.tax_number AS member_kra_pin,
            p.name AS product_name, p.code AS product_code, p.interest_rate AS product_rate, p.interest_type, p.penalty_rate, p.required_documents AS product_required_documents
     FROM loan_applications a
     JOIN members m ON m.id = a.member_id
     LEFT JOIN loan_products p ON p.id = a.product_id
     WHERE a.id = ? AND m.organization_id = ?
     LIMIT 1`,
    [appId, organizationId]
  );

  if (!loanRow && !appRow) {
    throw new NotFoundError('Loan or loan application not found.');
  }

  return { loan: loanRow || null, application: appRow || null };
};

export const getWorkflowActors = async (applicationId, loanId) => {
  const ids = [applicationId, loanId].filter(Boolean);
  if (ids.length === 0) return {};
  const placeholders = ids.map(() => '?').join(',');
  const audits = await safeQuery(
    `SELECT action, user_id, new_values, created_at FROM audit_logs WHERE entity_id IN (${placeholders}) ORDER BY created_at DESC`,
    ids
  );
  const [appraisal] = await safeQuery(
    `SELECT officer_id, officer_name, recommendation, eligibility_score, dsr_percent, risk_rating, affordability_notes, collateral_verified, guarantors_verified, created_at
     FROM loan_appraisals WHERE loan_id IN (${placeholders}) ORDER BY updated_at DESC LIMIT 1`,
    ids
  );

  let appliedBy = null;
  let recommendedBy = appraisal?.officer_id || null;
  let approvedBy = null;
  let disbursedBy = null;

  for (const a of audits) {
    let parsed = {};
    try { parsed = typeof a.new_values === 'string' ? JSON.parse(a.new_values) : (a.new_values || {}); } catch { parsed = {}; }
    if (a.action === 'LOAN_APPLIED' && !appliedBy) appliedBy = a.user_id || parsed.appliedBy;
    if (a.action === 'LOAN_ASSESSED' && !recommendedBy) recommendedBy = a.user_id || parsed.officerId;
    if (a.action === 'LOAN_APPROVED' && !approvedBy) approvedBy = a.user_id || parsed.approvedBy;
    if (a.action === 'LOAN_DISBURSED' && !disbursedBy) disbursedBy = a.user_id || parsed.disbursedBy;
  }

  return { appliedBy, recommendedBy, approvedBy, disbursedBy, latestAppraisal: appraisal || null };
};

const parseApplicantDetails = (raw) => {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const formatUnifiedRecord = (app, loan, appraisal, milestones = null) => {
  const rawStatus = loan ? loan.status : app.status;
  const principal = parseFloat(loan?.principal_amount ?? app?.applied_amount ?? 0);
  const rate = parseFloat(loan?.interest_rate ?? app?.product_rate ?? 12);
  const term = parseInt(loan?.duration_months ?? app?.duration_months ?? 12, 10);
  const method = loan?.interest_type || app?.interest_type || 'REDUCING_BALANCE';
  const figs = calcFigures(principal, rate, method, term);
  const balance = parseFloat(loan?.balance_amount ?? figs.totalRepayable);
  const totalRepayable = parseFloat(loan?.total_repayable ?? figs.totalRepayable);
  const applicantDetails = parseApplicantDetails(app?.applicant_details);
  const resolvedNationalId = applicantDetails?.nationalId || loan?.member_national_id || app?.member_national_id || null;
  const resolvedKraPin = applicantDetails?.kraPin || loan?.member_kra_pin || app?.member_kra_pin || null;

  return {
    id: loan?.id || app?.id,
    applicationId: app?.id || loan?.application_id || null,
    loanId: loan?.id || null,
    memberId: loan?.member_id || app?.member_id,
    loanProductId: loan?.product_id || app?.product_id,
    loanNumber: loan?.loan_number || app?.application_number,
    applicationNumber: app?.application_number || null,
    intakeChannel: app?.intake_channel || loan?.intake_channel || 'STAFF_ASSISTED',
    nationalId: resolvedNationalId,
    kraPin: resolvedKraPin,
    applicantDetails,
    detailsConfirmedByMember: Boolean(applicantDetails?.memberConfirmedAt),
    detailsVerified: Boolean(app?.details_verified_at),
    detailsVerifiedAt: app?.details_verified_at || null,
    detailsVerifiedBy: app?.details_verified_by || null,
    type: (loan?.product_code || app?.product_code || loan?.product_name || app?.product_name || 'personal').toLowerCase(),
    principalAmount: principal,
    interestRate: rate,
    interestMethod: figs.interestMethod,
    termMonths: term,
    totalInterest: parseFloat(loan?.total_interest ?? figs.interestAmount),
    totalRepayable,
    monthlyInstallment: figs.monthlyInstallment,
    principalBalance: loan ? balance : principal,
    totalPaid: loan ? Math.max(0, formatAmount(totalRepayable - balance)) : 0,
    purpose: app?.purpose || '',
    status: normStatus(rawStatus),
    rawStatus,
    decisionNotes: app?.decision_notes || null,
    deferredUntil: app?.deferred_until || null,
    rejectedReason: app?.rejected_reason || null,
    applicationDate: app?.applied_at || loan?.created_at,
    approvedAt: app?.approved_at || null,
    approvedBy: app?.approved_by || null,
    disbursedAt: loan?.disbursed_at || null,
    maturityDate: loan?.maturity_date || null,
    createdAt: app?.applied_at || loan?.created_at,
    member: {
      id: loan?.member_id || app?.member_id,
      firstName: loan?.first_name || app?.first_name,
      lastName: loan?.last_name || app?.last_name,
      memberNumber: loan?.member_number || app?.member_number,
      nationalId: resolvedNationalId,
      kraPin: resolvedKraPin,
      branchId: loan?.branch_id || app?.branch_id,
    },
    product: {
      id: loan?.product_id || app?.product_id,
      name: loan?.product_name || app?.product_name,
      code: loan?.product_code || app?.product_code,
      penaltyRate: parseFloat(loan?.penalty_rate ?? app?.penalty_rate ?? 2),
    },
    appraisal: appraisal || null,
    ...(milestones ? { milestones } : {}),
  };
};

const summarizeGuarantors = (guarantorRows = []) => {
  const list = guarantorRows || [];
  const accepted = list.filter((g) => String(g.status || '').toLowerCase() === 'accepted').length;
  const pending = list.filter((g) => String(g.status || '').toLowerCase() === 'pending').length;
  const declined = list.filter((g) => String(g.status || '').toLowerCase() === 'declined').length;
  const totalGuaranteed = formatAmount(
    list
      .filter((g) => ['pending', 'accepted'].includes(String(g.status || '').toLowerCase()))
      .reduce((sum, g) => sum + parseFloat(g.amountGuaranteed || 0), 0)
  );
  const total = list.length;
  const allAccepted = total > 0 && pending === 0 && declined === 0 && accepted === total;
  let statusLabel = 'NO_GUARANTORS';
  if (total > 0) {
    if (declined > 0 && accepted === 0 && pending === 0) statusLabel = 'DECLINED';
    else if (allAccepted) statusLabel = 'FULLY_ACCEPTED';
    else if (accepted > 0) statusLabel = 'PARTIALLY_ACCEPTED';
    else statusLabel = 'PENDING_CONSENT';
  }
  return {
    total,
    accepted,
    pending,
    declined,
    totalGuaranteed,
    allAccepted,
    statusLabel,
  };
};

class LoanSnakeService {
  async getMemberLoanContext(memberId, organizationId) {
    await ensureGovernanceTables();
    const [member] = await safeQuery(
      `SELECT m.id, m.member_number, m.first_name, m.last_name, m.id_number, m.tax_number,
              m.status, m.joined_date, m.created_at, u.email AS user_email, m.user_id,
              u.phone AS user_phone, me.employer_name
       FROM members m
       LEFT JOIN users u ON u.id = m.user_id
       LEFT JOIN member_employment me ON me.member_id = m.id
       WHERE m.id = ? AND m.organization_id = ?
       LIMIT 1`,
      [memberId, organizationId]
    );
    if (!member) throw new NotFoundError('Active member profile not found.');

    const [contactRow] = await safeQuery(
      `SELECT contact_value FROM member_contacts WHERE member_id = ? AND contact_type = 'PRIMARY_PHONE' LIMIT 1`,
      [memberId]
    );
    const [savingsBal, shareBal, loanRows, repaidRow, pendingAppsCount, settingRows] = await Promise.all([
      safeScalar(`SELECT COALESCE(SUM(balance), 0) AS total FROM savings_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE'`, [memberId]),
      safeScalar(`SELECT COALESCE(SUM(total_amount), 0) AS total FROM share_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE'`, [memberId]),
      safeQuery(`SELECT id, principal_amount, balance_amount, total_repayable, duration_months, status FROM loans WHERE member_id = ?`, [memberId]),
      safeScalar(
        `SELECT COALESCE(SUM(lr.amount_paid), 0) AS total
         FROM loan_repayments lr
         JOIN loans l ON l.id = lr.loan_id
         WHERE l.member_id = ? AND lr.amount_paid > 0`,
        [memberId]
      ),
      safeScalar(
        `SELECT COUNT(*) AS total FROM loan_applications WHERE member_id = ? AND status IN ('DRAFT','SUBMITTED','VERIFIED','APPROVED')`,
        [memberId]
      ),
      safeQuery(
        `SELECT setting_key, setting_value FROM organization_settings
         WHERE organization_id = ? AND setting_key IN ('loan_processing_fee_percent','loan_insurance_fee_percent','guarantor_exposure_multiplier','late_penalty_grace_days')`,
        [organizationId]
      ),
    ]);

    const settingsMap = {};
    for (const s of settingRows || []) {
      settingsMap[s.setting_key] = s.setting_value;
    }

    const activeLoans = (loanRows || []).filter((l) =>
      ['DISBURSED', 'ACTIVE', 'DEFAULTED', 'RESTRUCTURED'].includes(String(l.status || '').toUpperCase())
    );
    const outstandingLoanBalance = formatAmount(
      activeLoans.reduce((sum, l) => sum + parseFloat(l.balance_amount || 0), 0)
    );
    const existingMonthlyObligations = formatAmount(
      activeLoans.reduce((sum, l) => {
        const term = Math.max(1, parseInt(l.duration_months || 12, 10));
        const totalRep = parseFloat(l.total_repayable || l.principal_amount || 0);
        return sum + totalRep / term;
      }, 0)
    );
    const joinDate = new Date(member.joined_date || member.created_at || Date.now());
    const membershipMonths = Math.max(0, Math.floor((Date.now() - joinDate.getTime()) / (1000 * 60 * 60 * 24 * 30.44)));

    return {
      memberId: member.id,
      memberNumber: member.member_number,
      fullName: `${member.first_name || ''} ${member.last_name || ''}`.trim(),
      phone: contactRow?.contact_value || member.user_phone || '',
      nationalId: member.id_number || null,
      kraPin: member.tax_number || null,
      employmentStatus: member.employer_name ? 'SALARIED' : 'SELF_EMPLOYED_OR_UNSPECIFIED',
      status: String(member.status || 'ACTIVE').toUpperCase(),
      savingsBalance: formatAmount(savingsBal),
      shareCapitalBalance: formatAmount(shareBal),
      activeLoansCount: activeLoans.length,
      outstandingLoanBalance,
      totalRepaid: formatAmount(repaidRow),
      existingMonthlyObligations,
      openApplicationsCount: Number(pendingAppsCount || 0),
      membershipMonths,
      policies: {
        processingFeePercent: parseFloat(settingsMap.loan_processing_fee_percent || '1.5'),
        insuranceFeePercent: parseFloat(settingsMap.loan_insurance_fee_percent || '0.5'),
        guarantorExposureMultiplier: parseFloat(settingsMap.guarantor_exposure_multiplier || '4'),
        latePenaltyGraceDays: parseInt(settingsMap.late_penalty_grace_days || '5', 10),
        dtiCeilingPercent: 50,
        minMembershipMonths: 6,
        statutoryShareMinimum: 10000,
      },
    };
  }

  async _resolveAndValidateGuarantor(organizationId, borrowerMemberId, { memberId = null, memberNumber = null, amountGuaranteed = 0 }, options = {}) {
    const { excludeMemberIds = new Set(), targetLoanId = null, checkLoanExisting = false } = options;
    let guarMember = null;
    if (memberId) {
      [guarMember] = await safeQuery(
        `SELECT id, first_name, last_name, member_number, status FROM members WHERE id = ? AND organization_id = ? LIMIT 1`,
        [memberId, organizationId]
      );
    } else if (memberNumber) {
      [guarMember] = await safeQuery(
        `SELECT id, first_name, last_name, member_number, status FROM members WHERE UPPER(member_number) = UPPER(?) AND organization_id = ? LIMIT 1`,
        [String(memberNumber).trim(), organizationId]
      );
    }

    if (!guarMember) {
      return {
        found: false,
        eligible: false,
        reason: `No SACCO member matches membership number ${memberNumber || ''}.`.trim(),
      };
    }

    const fullName = `${guarMember.first_name || ''} ${guarMember.last_name || ''}`.trim();
    const statusUpper = String(guarMember.status || '').toUpperCase();
    const isActive = statusUpper === 'ACTIVE';

    if (guarMember.id === borrowerMemberId) {
      return {
        found: true,
        eligible: false,
        id: guarMember.id,
        memberNumber: guarMember.member_number,
        fullName,
        status: statusUpper,
        isActive,
        reason: 'Borrower cannot guarantee their own loan.',
      };
    }

    if (!isActive) {
      return {
        found: true,
        eligible: false,
        id: guarMember.id,
        memberNumber: guarMember.member_number,
        fullName,
        status: statusUpper,
        isActive: false,
        reason: `Member ${guarMember.member_number} account status is ${statusUpper} (must be ACTIVE).`,
      };
    }

    if (excludeMemberIds.has(guarMember.id)) {
      return {
        found: true,
        eligible: false,
        id: guarMember.id,
        memberNumber: guarMember.member_number,
        fullName,
        status: statusUpper,
        isActive: true,
        reason: `Member ${guarMember.member_number} has already been selected as a guarantor.`,
      };
    }

    if (checkLoanExisting && targetLoanId) {
      const [existingLive] = await safeQuery(
        `SELECT id FROM loan_guarantors WHERE loan_id = ? AND guarantor_member_id = ? AND status != 'RELEASED' LIMIT 1`,
        [targetLoanId, guarMember.id]
      );
      const [existingStaged] = await safeQuery(
        `SELECT id FROM staged_loan_guarantors WHERE application_id = ? AND guarantor_member_id = ? AND status != 'RELEASED' LIMIT 1`,
        [targetLoanId, guarMember.id]
      );
      if (existingLive || existingStaged) {
        return {
          found: true,
          eligible: false,
          id: guarMember.id,
          memberNumber: guarMember.member_number,
          fullName,
          status: statusUpper,
          isActive: true,
          reason: `Member ${guarMember.member_number} is already assigned as a guarantor for this loan.`,
        };
      }
    }

    const [savCap, shareCap, liveCommitted, stagedCommitted, multSetting] = await Promise.all([
      safeScalar(`SELECT COALESCE(SUM(balance), 0) AS total FROM savings_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE'`, [guarMember.id]),
      safeScalar(`SELECT COALESCE(SUM(total_amount), 0) AS total FROM share_accounts WHERE member_id = ? AND UPPER(status) = 'ACTIVE'`, [guarMember.id]),
      safeScalar(
        `SELECT COALESCE(SUM(lg.guaranteed_amount), 0) AS total FROM loan_guarantors lg
         JOIN loans l ON l.id = lg.loan_id
         WHERE lg.guarantor_member_id = ? AND lg.status IN ('PENDING','ACCEPTED') AND l.status IN ('ACTIVE','RESTRUCTURED','DISBURSED')`,
        [guarMember.id]
      ),
      safeScalar(
        `SELECT COALESCE(SUM(sg.guaranteed_amount), 0) AS total FROM staged_loan_guarantors sg
         JOIN loan_applications la ON la.id = sg.application_id
         WHERE sg.guarantor_member_id = ? AND sg.status IN ('PENDING','ACCEPTED') AND la.status IN ('SUBMITTED','VERIFIED','APPROVED','PENDING','UNDER_REVIEW')`,
        [guarMember.id]
      ),
      safeQuery(
        `SELECT setting_value FROM organization_settings WHERE organization_id = ? AND setting_key = 'guarantor_exposure_multiplier' LIMIT 1`,
        [organizationId]
      ),
    ]);

    const guarantorDeposits = formatAmount(parseFloat(savCap || 0) + parseFloat(shareCap || 0));
    const multiplier = parseFloat(multSetting[0]?.setting_value || '4');
    const existingCommitted = formatAmount(parseFloat(liveCommitted || 0) + parseFloat(stagedCommitted || 0));
    const requestedGuarantee = parseFloat(amountGuaranteed || 0);
    const maxCapacity = formatAmount(guarantorDeposits * multiplier);
    const hasCapacity = guarantorDeposits > 0 && existingCommitted + requestedGuarantee <= maxCapacity;

    const capacityReason =
      guarantorDeposits <= 0
        ? `Member ${guarMember.member_number} has KES 0 active savings/share capital deposits to guarantee loans.`
        : !hasCapacity
          ? `Guarantor exposure limit exceeded (${multiplier}x savings/shares policy). Remaining guarantee capacity is insufficient.`
          : `Verified active SACCO member eligible under ${multiplier}x deposit cover policy.`;

    return {
      found: true,
      id: guarMember.id,
      memberNumber: guarMember.member_number,
      fullName,
      status: statusUpper,
      isActive: true,
      multiplier,
      hasCapacity,
      eligible: hasCapacity,
      reason: capacityReason,
    };
  }

  async verifyGuarantorCandidate(organizationId, { memberNumber, borrowerMemberId = null, amountGuaranteed = 0 }) {
    await ensureGovernanceTables();
    return this._resolveAndValidateGuarantor(organizationId, borrowerMemberId, {
      memberNumber,
      amountGuaranteed,
    });
  }

  async apply(organizationId, branchId, data, appliedByUser) {
    await ensureGovernanceTables();
    const appliedById = typeof appliedByUser === 'string' ? appliedByUser : appliedByUser?.id;

    const [member] = await safeQuery(
      `SELECT id, branch_id, member_number, first_name, last_name, id_number, tax_number, status FROM members WHERE id = ? AND organization_id = ? LIMIT 1`,
      [data.memberId, organizationId]
    );
    if (!member || String(member.status).toUpperCase() !== 'ACTIVE') {
      throw new NotFoundError('Active member not found.');
    }

    const submittedNationalId = normalizeKenyanNationalId(data.nationalId ?? data.applicantDetails?.nationalId ?? '');
    const submittedKraPin = normalizeKenyanKraPin(data.kraPin ?? data.applicantDetails?.kraPin ?? '');
    const storedIdCheck = member.id_number ? validateKenyanNationalId(member.id_number) : { valid: false };
    const storedKraCheck = member.tax_number ? validateKenyanKraPin(member.tax_number) : { valid: false };
    const memberValidId = storedIdCheck.valid ? storedIdCheck.normalized : '';
    const memberValidKra = storedKraCheck.valid ? storedKraCheck.normalized : '';

    if (submittedNationalId) {
      const check = validateKenyanNationalId(submittedNationalId);
      if (!check.valid) throw new AppError(check.message, 400);
      if (memberValidId && submittedNationalId !== memberValidId) {
        throw new AppError('Entered National ID does not match the registered National ID on your member profile.', 400);
      }
    } else if (!memberValidId) {
      throw new AppError('Valid Kenyan National ID number (7 to 9 digits) is required before submitting a loan application.', 400);
    }

    if (submittedKraPin) {
      const check = validateKenyanKraPin(submittedKraPin);
      if (!check.valid) throw new AppError(check.message, 400);
      if (memberValidKra && submittedKraPin !== memberValidKra) {
        throw new AppError('Entered KRA PIN does not match the verified KRA PIN on your member profile.', 400);
      }
    } else if (!memberValidKra) {
      throw new AppError('Kenyan KRA PIN is required on your first loan application (11 characters, e.g. A014982736K).', 400);
    }

    const effectiveNationalId = submittedNationalId || memberValidId;
    const effectiveKraPin = submittedKraPin || memberValidKra;
    const pairCheck = validateIdentityPair(effectiveNationalId, effectiveKraPin);
    if (!pairCheck.valid) {
      throw new AppError(pairCheck.message, 400);
    }

    const [duplicateIdOwner] = await safeQuery(
      `SELECT id FROM members WHERE organization_id = ? AND id_number = ? AND id != ? LIMIT 1`,
      [organizationId, effectiveNationalId, member.id]
    );
    if (duplicateIdOwner) {
      throw new AppError('This National ID number is already linked to another member account.', 409);
    }

    const [duplicateKraOwner] = await safeQuery(
      `SELECT id FROM members WHERE organization_id = ? AND UPPER(tax_number) = ? AND id != ? LIMIT 1`,
      [organizationId, effectiveKraPin, member.id]
    );
    if (duplicateKraOwner) {
      throw new AppError('This KRA PIN is already linked to another member account.', 409);
    }

    const [product] = await safeQuery(
      `SELECT * FROM loan_products WHERE id = ? AND organization_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [data.loanProductId, organizationId]
    );
    if (!product) throw new NotFoundError('Active loan product not found.');

    const principal = parseFloat(data.principalAmount);
    const termMonths = parseInt(data.termMonths, 10);
    if (principal < parseFloat(product.min_amount) || principal > parseFloat(product.max_amount)) {
      throw new AppError(
        `Loan amount must be between KES ${parseFloat(product.min_amount).toLocaleString()} and KES ${parseFloat(product.max_amount).toLocaleString()}.`,
        400
      );
    }
    if (termMonths < parseInt(product.min_duration_months, 10) || termMonths > parseInt(product.max_duration_months, 10)) {
      throw new AppError(
        `Loan term must be between ${product.min_duration_months} and ${product.max_duration_months} months.`,
        400
      );
    }

    const savingsBal = await safeScalar(
      `SELECT COALESCE(SUM(balance), 0) AS total FROM savings_accounts WHERE member_id = ? AND status = 'ACTIVE'`,
      [data.memberId]
    );
    const multiplier = parseFloat(product.max_multiplier_of_savings || 0);
    if (multiplier > 0 && savingsBal > 0) {
      const maxEligible = savingsBal * multiplier;
      if (principal > maxEligible) {
        throw new AppError(`Loan amount exceeds savings eligibility limit (max KES ${maxEligible.toLocaleString()}).`, 400);
      }
    }

    const existingPending = await safeScalar(
      `SELECT COUNT(*) AS total FROM loan_applications WHERE member_id = ? AND status IN ('DRAFT','SUBMITTED','VERIFIED','APPROVED')`,
      [data.memberId]
    );
    if (existingPending > 0) {
      throw new AppError('Member already has an open or approved loan application.', 400);
    }

    const intakeChannel = data.intakeChannel === 'MEMBER_PORTAL' ? 'MEMBER_PORTAL' : 'STAFF_ASSISTED';
    const explicitAccepted = data.declarationAccepted === true || (intakeChannel !== 'MEMBER_PORTAL' && data.confirmAccuracy === true);
    if (intakeChannel === 'MEMBER_PORTAL' && data.declarationAccepted !== true) {
      throw new AppError('You must accept the Loan Applicant Declaration before submitting your application.', 400);
    }

    const totalApps = await safeScalar(`SELECT COUNT(*) AS total FROM loan_applications`, []);
    const uniqueSuffix = `${totalApps + 1}-${Date.now().toString().slice(-5)}`;
    const appNo = `LA-${new Date().getFullYear()}-${uniqueSuffix}`;
    const appId = crypto.randomUUID();
    const rawDetails = data.applicantDetails && typeof data.applicantDetails === 'object' ? data.applicantDetails : {};
    const declarationAcceptedAt = explicitAccepted ? new Date().toISOString() : null;
    const storedDetails = {
      ...rawDetails,
      nationalId: effectiveNationalId,
      kraPin: effectiveKraPin,
      identityCapturedAt: new Date().toISOString(),
      monthlyIncome: rawDetails.monthlyIncome !== undefined && rawDetails.monthlyIncome !== '' && rawDetails.monthlyIncome !== null
        ? parseFloat(rawDetails.monthlyIncome)
        : null,
      memberConfirmedAt: declarationAcceptedAt,
      declaration: explicitAccepted
        ? {
            accepted: true,
            version: data.declarationVersion || DECLARATION_VERSION,
            memberId: member.id,
            acceptedAt: declarationAcceptedAt,
            statements: DECLARATION_STATEMENTS,
          }
        : {
            accepted: false,
            version: data.declarationVersion || DECLARATION_VERSION,
            memberId: member.id,
            acceptedAt: null,
          },
    };

    const rawGuarantorList = Array.isArray(data.guarantors) ? [...data.guarantors] : [];
    for (const fallbackNum of [data.firstGuarantorMemberNumber, data.secondGuarantorMemberNumber]) {
      if (fallbackNum && !rawGuarantorList.some((g) => String(g.memberNumber || '').toUpperCase() === String(fallbackNum).trim().toUpperCase())) {
        rawGuarantorList.push({ memberNumber: String(fallbackNum).trim() });
      }
    }

    const validatedGuarantors = [];
    if (rawGuarantorList.length > 0) {
      const seenGuarantorIds = new Set();
      const defaultSplitAmount = formatAmount(principal / rawGuarantorList.length);
      for (const candidate of rawGuarantorList) {
        const amt = parseFloat(candidate.amountGuaranteed || defaultSplitAmount);
        if (!Number.isFinite(amt) || amt <= 0) {
          throw new AppError('Proposed guaranteed amount must be greater than KES 0.', 400);
        }
        const check = await this._resolveAndValidateGuarantor(
          organizationId,
          member.id,
          { memberId: candidate.memberId || null, memberNumber: candidate.memberNumber || null, amountGuaranteed: amt },
          { excludeMemberIds: seenGuarantorIds }
        );
        if (!check.found || !check.eligible) {
          throw new AppError(check.reason || 'Selected guarantor is not eligible.', 400);
        }
        seenGuarantorIds.add(check.id);
        validatedGuarantors.push({
          id: crypto.randomUUID(),
          memberId: check.id,
          memberNumber: check.memberNumber,
          fullName: check.fullName,
          amountGuaranteed: amt,
        });
      }
    }

    const t = await sequelize.transaction();
    try {
      if (!memberValidId || !memberValidKra) {
        await sequelize.query(
          `UPDATE members SET id_number = ?, tax_number = ?, updated_at = NOW() WHERE id = ?`,
          {
            replacements: [effectiveNationalId, effectiveKraPin, member.id],
            transaction: t,
          }
        );
      }

      await sequelize.query(
        `INSERT INTO loan_applications (id, member_id, product_id, application_number, applied_amount, duration_months, purpose, status, intake_channel, applicant_details, applied_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'SUBMITTED', ?, ?, NOW())`,
        {
          replacements: [
            appId,
            data.memberId,
            data.loanProductId,
            appNo,
            principal,
            termMonths,
            data.purpose,
            intakeChannel,
            JSON.stringify(storedDetails),
          ],
          transaction: t,
        }
      );

      for (const vg of validatedGuarantors) {
        await sequelize.query(
          `INSERT INTO staged_loan_guarantors (id, organization_id, application_id, guarantor_member_id, guaranteed_amount, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'PENDING', NOW())`,
          {
            replacements: [vg.id, organizationId, appId, vg.memberId, vg.amountGuaranteed],
            transaction: t,
          }
        );
      }

      await this._seedChecklistIfNeeded({
        id: appId,
        product_code: product.code,
        product_name: product.name,
        product_required_documents: product.required_documents,
      }, organizationId, t);

      await t.commit();
    } catch (txErr) {
      await t.rollback();
      throw txErr;
    }

    const memberFullName = `${member.first_name || ''} ${member.last_name || ''}`.trim();
    await approvalService.createRequest({
      organizationId,
      branchId: member.branch_id || branchId || null,
      requestType: REQUEST_TYPES.LOAN_APPROVAL,
      entityId: appId,
      referenceNo: appNo,
      amount: principal,
      title: `Loan Application: ${appNo} (${memberFullName || member.member_number})`,
      reason: data.purpose,
      maker: {
        id: appliedById || member.id,
        name: memberFullName || member.member_number,
        role: intakeChannel === 'MEMBER_PORTAL' ? 'member' : (appliedByUser?.role || 'staff'),
      },
      metadata: {
        appliedBy: appliedById || member.id,
        memberId: member.id,
        memberNumber: member.member_number,
        memberName: memberFullName,
        nationalId: effectiveNationalId,
        kraPin: effectiveKraPin,
        productName: product.name,
        termMonths,
        intakeChannel,
        declarationAccepted: explicitAccepted,
        declarationVersion: explicitAccepted ? (data.declarationVersion || DECLARATION_VERSION) : null,
        guarantorsCount: validatedGuarantors.length,
      },
    });

    for (const vg of validatedGuarantors) {
      notificationService.create({
        organizationId,
        memberId: vg.memberId,
        type: 'loan',
        title: 'Guarantor Invitation Received',
        message: `${memberFullName || member.member_number} (${member.member_number}) nominated you to guarantee KES ${vg.amountGuaranteed.toLocaleString()} for loan application ${appNo}. Please open My Loans & Guarantor Commitments to accept or decline.`,
        channels: ['in_app'],
      }).catch((nErr) => logger.warn('Guarantor notification notice:', nErr?.message));
    }

    await writeAudit(appliedById, 'LOAN_APPLIED', 'loan_applications', appId, null, {
      appliedBy: appliedById,
      officerId: data.officerId || appliedById,
      intakeChannel,
      disbursementMethod: data.disbursementMethod || 'account_credit',
      notes: data.notes || null,
      memberNumber: member.member_number,
      amount: principal,
      declarationAccepted: explicitAccepted,
      declarationVersion: explicitAccepted ? (data.declarationVersion || DECLARATION_VERSION) : null,
      guarantors: validatedGuarantors.map((g) => ({ memberId: g.memberId, memberNumber: g.memberNumber, amountGuaranteed: g.amountGuaranteed })),
    });

    const { application } = await resolveLoanOrApp(appId, organizationId);
    const createdRecord = formatUnifiedRecord(application, null, null);
    createdRecord.guarantors = validatedGuarantors.map((vg) => ({
      id: vg.id,
      loanId: appId,
      memberId: vg.memberId,
      amountGuaranteed: vg.amountGuaranteed,
      status: 'pending',
      respondedAt: null,
      guarantor: { id: vg.memberId, memberNumber: vg.memberNumber, firstName: vg.fullName.split(' ')[0] || '', lastName: vg.fullName.split(' ').slice(1).join(' ') },
    }));
    createdRecord.guarantorSummary = summarizeGuarantors(createdRecord.guarantors);
    return createdRecord;
  }

  async list(organizationId, query = {}) {
    const { page, limit, offset } = getPagination(query);
    const params = [organizationId];
    let whereExtra = '';

    if (query.memberId) {
      whereExtra += ' AND a.member_id = ?';
      params.push(query.memberId);
    }
    if (query.branchId) {
      whereExtra += ' AND m.branch_id = ?';
      params.push(query.branchId);
    }
    if (query.intakeChannel) {
      whereExtra += ` AND COALESCE(a.intake_channel, 'STAFF_ASSISTED') = ?`;
      params.push(query.intakeChannel);
    }
    if (query.status) {
      const s = String(query.status).toLowerCase();
      if (s === 'pending' || s === 'submitted') whereExtra += ` AND a.status IN ('DRAFT','SUBMITTED')`;
      else if (s === 'under_review' || s === 'verified') whereExtra += ` AND a.status = 'VERIFIED'`;
      else if (s === 'deferred') whereExtra += ` AND a.status = 'DEFERRED'`;
      else if (s === 'returned') whereExtra += ` AND a.status IN ('RETURNED','DRAFT')`;
      else if (s === 'approved') whereExtra += ` AND a.status = 'APPROVED'`;
      else if (s === 'rejected') whereExtra += ` AND a.status = 'REJECTED'`;
      else if (s === 'disbursed' || s === 'active') whereExtra += ` AND l.status = 'ACTIVE'`;
      else if (s === 'completed' || s === 'paid_off') whereExtra += ` AND l.status = 'PAID_OFF'`;
      else if (s === 'defaulted') whereExtra += ` AND l.status = 'DEFAULTED'`;
      else if (s === 'restructured') whereExtra += ` AND l.status = 'RESTRUCTURED'`;
    }

    const total = await safeScalar(
      `SELECT COUNT(*) AS total
       FROM loan_applications a
       JOIN members m ON m.id = a.member_id
       LEFT JOIN loans l ON l.application_id = a.id
       WHERE m.organization_id = ? ${whereExtra}`,
      params
    );

    const rows = await safeQuery(
      `SELECT a.id AS app_id, a.member_id, a.product_id, a.application_number, a.applied_amount, a.duration_months AS app_duration,
              a.purpose, a.status AS app_status, a.decision_notes, a.deferred_until, a.rejected_reason,
              COALESCE(a.intake_channel, 'STAFF_ASSISTED') AS intake_channel,
              a.applicant_details, a.details_verified_by, a.details_verified_at,
              a.applied_at, a.approved_at, a.approved_by,
              l.id AS l_id, l.loan_number, l.principal_amount, l.interest_rate AS l_rate, l.duration_months AS l_duration,
              l.total_interest, l.total_repayable, l.balance_amount, l.status AS l_status, l.disbursed_at, l.maturity_date, l.created_at AS l_created_at,
              m.first_name, m.last_name, m.member_number, m.id_number AS member_national_id, m.tax_number AS member_kra_pin, m.branch_id,
              p.name AS product_name, p.code AS product_code, p.interest_rate AS product_rate, p.interest_type, p.penalty_rate,
              ap.recommendation AS ap_rec, ap.eligibility_score AS ap_score, ap.dsr_percent AS ap_dsr, ap.risk_rating AS ap_risk, ap.updated_at AS ap_updated_at
       FROM loan_applications a
       JOIN members m ON m.id = a.member_id
       LEFT JOIN loans l ON l.application_id = a.id
       LEFT JOIN loan_products p ON p.id = a.product_id
       LEFT JOIN (
         SELECT la.* FROM loan_appraisals la
         INNER JOIN (SELECT loan_id, MAX(updated_at) AS max_u FROM loan_appraisals GROUP BY loan_id) latest
           ON latest.loan_id = la.loan_id AND latest.max_u = la.updated_at
       ) ap ON ap.loan_id = a.id
       WHERE m.organization_id = ? ${whereExtra}
       ORDER BY COALESCE(l.created_at, a.applied_at) DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const appIds = rows.map((r) => r.app_id).filter(Boolean);
    const loanIds = rows.map((r) => r.l_id).filter(Boolean);
    const approvalMap = new Map();
    const docSummaryMap = new Map();
    const guarantorsByAppMap = new Map();
    const guarantorsByLoanMap = new Map();
    if (appIds.length > 0) {
      const ph = appIds.map(() => '?').join(',');
      const loanPh = loanIds.map(() => '?').join(',');
      const [apprRows, docRows, stagedGuarRows, liveGuarRows] = await Promise.all([
        safeQuery(
          `SELECT ar.entity_id, ar.decision, ar.decision_notes, ar.decided_at, ar.created_at
           FROM approval_requests ar
           WHERE ar.request_type = 'LOAN_APPROVAL' AND ar.entity_id IN (${ph})
           ORDER BY ar.created_at DESC`,
          appIds
        ),
        safeQuery(
          `SELECT id, application_id, document_type, document_label, is_required, status, file_name, stored_filename, uploaded_at, return_reason
           FROM loan_application_documents
           WHERE application_id IN (${ph})
           ORDER BY is_required DESC, created_at ASC`,
          appIds
        ),
        safeQuery(
          `SELECT sg.id, sg.application_id, sg.guarantor_member_id AS memberId, sg.guaranteed_amount AS amountGuaranteed,
                  sg.status, sg.responded_at, sg.created_at, m.first_name, m.last_name, m.member_number
           FROM staged_loan_guarantors sg
           JOIN members m ON m.id = sg.guarantor_member_id
           WHERE sg.application_id IN (${ph})
           ORDER BY sg.created_at ASC`,
          appIds
        ),
        loanIds.length > 0
          ? safeQuery(
              `SELECT lg.id, lg.loan_id, lg.guarantor_member_id AS memberId, lg.guaranteed_amount AS amountGuaranteed,
                      lg.status, lg.responded_at, lg.created_at, m.first_name, m.last_name, m.member_number
               FROM loan_guarantors lg
               JOIN members m ON m.id = lg.guarantor_member_id
               WHERE lg.loan_id IN (${loanPh})
               ORDER BY lg.created_at ASC`,
              loanIds
            )
          : Promise.resolve([]),
      ]);
      for (const g of stagedGuarRows || []) {
        if (!guarantorsByAppMap.has(g.application_id)) guarantorsByAppMap.set(g.application_id, []);
        const rawSt = String(g.status || 'PENDING').toLowerCase();
        guarantorsByAppMap.get(g.application_id).push({
          id: g.id,
          loanId: g.application_id,
          memberId: g.memberId,
          amountGuaranteed: parseFloat(g.amountGuaranteed || 0),
          status: rawSt === 'rejected' ? 'declined' : rawSt,
          respondedAt: g.responded_at || null,
          createdAt: g.created_at,
          guarantor: { id: g.memberId, firstName: g.first_name, lastName: g.last_name, memberNumber: g.member_number },
        });
      }
      for (const g of liveGuarRows || []) {
        if (!guarantorsByLoanMap.has(g.loan_id)) guarantorsByLoanMap.set(g.loan_id, []);
        const rawSt = String(g.status || 'PENDING').toLowerCase();
        guarantorsByLoanMap.get(g.loan_id).push({
          id: g.id,
          loanId: g.loan_id,
          memberId: g.memberId,
          amountGuaranteed: parseFloat(g.amountGuaranteed || 0),
          status: rawSt === 'rejected' ? 'declined' : rawSt,
          respondedAt: g.responded_at || null,
          createdAt: g.created_at,
          guarantor: { id: g.memberId, firstName: g.first_name, lastName: g.last_name, memberNumber: g.member_number },
        });
      }
      for (const ar of apprRows) {
        if (!approvalMap.has(ar.entity_id)) approvalMap.set(ar.entity_id, ar);
      }
      for (const doc of docRows) {
        if (!docSummaryMap.has(doc.application_id)) {
          docSummaryMap.set(doc.application_id, {
            total: 0,
            complete: 0,
            uploaded: 0,
            missing: 0,
            returned: 0,
            returnedItems: [],
            uploadedDocuments: [],
          });
        }
        const entry = docSummaryMap.get(doc.application_id);
        entry.total += 1;
        if (doc.stored_filename) {
          entry.uploadedDocuments.push({
            id: doc.id,
            applicationId: doc.application_id,
            documentType: doc.document_type,
            documentLabel: doc.document_label,
            status: doc.status,
            fileName: doc.file_name || doc.stored_filename,
            uploadedAt: doc.uploaded_at || null,
            hasFile: true,
          });
        }
        if (doc.status === 'COMPLETE') entry.complete += 1;
        else if (doc.status === 'UPLOADED') entry.uploaded += 1;
        else if (doc.status === 'RETURNED_FOR_CORRECTION') {
          entry.returned += 1;
          entry.returnedItems.push({
            label: doc.document_label,
            reason: doc.return_reason || 'Please re-upload a clear copy.',
          });
        } else {
          entry.missing += 1;
        }
      }
    }

    const loans = rows.map((r) => {
      const app = {
        id: r.app_id,
        member_id: r.member_id,
        product_id: r.product_id,
        application_number: r.application_number,
        applied_amount: r.applied_amount,
        duration_months: r.app_duration,
        purpose: r.purpose,
        status: r.app_status,
        decision_notes: r.decision_notes || null,
        deferred_until: r.deferred_until || null,
        rejected_reason: r.rejected_reason || null,
        intake_channel: r.intake_channel,
        applicant_details: r.applicant_details,
        details_verified_by: r.details_verified_by,
        details_verified_at: r.details_verified_at,
        applied_at: r.applied_at,
        approved_at: r.approved_at,
        approved_by: r.approved_by,
        first_name: r.first_name,
        last_name: r.last_name,
        member_number: r.member_number,
        member_national_id: r.member_national_id,
        member_kra_pin: r.member_kra_pin,
        branch_id: r.branch_id,
        product_name: r.product_name,
        product_code: r.product_code,
        product_rate: r.product_rate,
        interest_type: r.interest_type,
        penalty_rate: r.penalty_rate,
      };
      const loan = r.l_id ? {
        id: r.l_id,
        application_id: r.app_id,
        member_id: r.member_id,
        product_id: r.product_id,
        loan_number: r.loan_number,
        principal_amount: r.principal_amount,
        interest_rate: r.l_rate,
        duration_months: r.l_duration,
        total_interest: r.total_interest,
        total_repayable: r.total_repayable,
        balance_amount: r.balance_amount,
        status: r.l_status,
        disbursed_at: r.disbursed_at,
        maturity_date: r.maturity_date,
        created_at: r.l_created_at,
        first_name: r.first_name,
        last_name: r.last_name,
        member_number: r.member_number,
        member_national_id: r.member_national_id,
        member_kra_pin: r.member_kra_pin,
        branch_id: r.branch_id,
        product_name: r.product_name,
        product_code: r.product_code,
        interest_type: r.interest_type,
        penalty_rate: r.penalty_rate,
      } : null;
      const appraisal = r.ap_rec ? {
        recommendation: r.ap_rec,
        eligibilityScore: parseFloat(r.ap_score || 0),
        dsrPercent: parseFloat(r.ap_dsr || 0),
        riskRating: r.ap_risk,
      } : null;

      const latestApproval = approvalMap.get(r.app_id);
      const docSummary = docSummaryMap.get(r.app_id) || null;
      const isDeferred = r.app_status === 'DEFERRED';
      const isReturned = r.app_status === 'DRAFT' || r.app_status === 'RETURNED' || latestApproval?.decision === 'RETURNED' || (docSummary?.returned || 0) > 0;
      const safeDecisionNotes =
        r.decision_notes ||
        r.rejected_reason ||
        (latestApproval && ['APPROVED', 'REJECTED', 'RETURNED'].includes(latestApproval.decision)
          ? (latestApproval.decision_notes || null)
          : null);

      const milestones = {
        appliedAt: r.applied_at,
        assessedAt: r.ap_updated_at || null,
        approvedAt: r.approved_at || null,
        decidedAt: latestApproval?.decided_at || r.approved_at || null,
        disbursedAt: r.disbursed_at || null,
        deferredUntil: r.deferred_until || null,
        decision: latestApproval?.decision || null,
        decisionNotes: safeDecisionNotes,
        isDeferred,
        isReturned,
        documentSummary: docSummary,
      };
      const formatted = formatUnifiedRecord(app, loan, appraisal, milestones);
      formatted.uploadedDocuments = docSummary?.uploadedDocuments || [];
      const rowGuarantors = (r.l_id ? guarantorsByLoanMap.get(r.l_id) : null) || guarantorsByAppMap.get(r.app_id) || [];
      formatted.guarantors = rowGuarantors;
      formatted.guarantorSummary = summarizeGuarantors(rowGuarantors);
      return formatted;
    });

    return { loans, total, page, limit };
  }

  async getById(id, organizationId) {
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    const appId = application?.id || loan?.application_id || id;
    const actors = await getWorkflowActors(appId, loan?.id);
    const record = formatUnifiedRecord(application, loan, actors.latestAppraisal);

    // Fetch guarantors (active or staged)
    const guarantors = loan
      ? await safeQuery(
          `SELECT g.id, g.loan_id, g.guarantor_member_id AS memberId, g.guaranteed_amount AS amountGuaranteed,
                  g.status, g.responded_at, g.created_at, m.first_name, m.last_name, m.member_number
           FROM loan_guarantors g
           JOIN members m ON m.id = g.guarantor_member_id
           WHERE g.loan_id = ?`,
          [loan.id]
        )
      : await safeQuery(
          `SELECT g.id, g.application_id AS loanId, g.guarantor_member_id AS memberId, g.guaranteed_amount AS amountGuaranteed,
                  g.status, g.responded_at, g.created_at, m.first_name, m.last_name, m.member_number
           FROM staged_loan_guarantors g
           JOIN members m ON m.id = g.guarantor_member_id
           WHERE g.application_id = ?`,
          [appId]
        );

    const collateral = await this.listCollateral(id, organizationId);
    const followups = await this.listFollowups(id, organizationId);

    const repayments = loan
      ? await safeQuery(`SELECT * FROM loan_repayments WHERE loan_id = ? ORDER BY payment_date DESC`, [loan.id])
      : [];

    const histIds = [appId, loan?.id].filter(Boolean);
    const histPh = histIds.map(() => '?').join(',');
    const auditHistory = histIds.length > 0
      ? await safeQuery(
          `SELECT al.id, al.action, al.entity_name, al.entity_id, al.new_values, al.created_at,
                  u.first_name AS actor_first_name, u.last_name AS actor_last_name, u.role AS actor_role
           FROM audit_logs al
           LEFT JOIN users u ON u.id = al.user_id
           WHERE al.entity_id IN (${histPh})
             AND al.action IN (
               'LOAN_APPLIED','LOAN_ASSESSED','LOAN_DETAILS_VERIFIED','LOAN_RETURNED',
               'LOAN_DEFERRED','LOAN_RESUBMITTED','LOAN_APPROVED','LOAN_REJECTED','LOAN_DISBURSED',
               'LOAN_REPAYMENT_RECORDED','LOAN_REPAYMENT_REVERSED'
             )
           ORDER BY al.created_at ASC`,
          histIds
        )
      : [];

    const workflowHistory = auditHistory.map((h) => {
      let details = {};
      try {
        details = typeof h.new_values === 'string' ? JSON.parse(h.new_values) : (h.new_values || {});
      } catch {
        details = {};
      }
      return {
        id: h.id,
        action: h.action,
        actorName: `${h.actor_first_name || ''} ${h.actor_last_name || ''}`.trim() || 'SACCO System',
        actorRole: h.actor_role || null,
        notes: details.reason || details.notes || details.recommendation || null,
        deferUntil: details.deferUntil || null,
        timestamp: h.created_at,
      };
    });

    const mappedGuarantors = guarantors.map((g) => {
      const st = String(g.status || 'PENDING').toLowerCase();
      return {
        ...g,
        amountGuaranteed: parseFloat(g.amountGuaranteed || 0),
        status: st === 'rejected' ? 'declined' : st,
        respondedAt: g.responded_at || null,
        guarantor: { id: g.memberId, firstName: g.first_name, lastName: g.last_name, memberNumber: g.member_number },
      };
    });

    return {
      ...record,
      workflowActors: {
        appliedBy: actors.appliedBy,
        recommendedBy: actors.recommendedBy,
        approvedBy: actors.approvedBy || application?.approved_by || null,
        disbursedBy: actors.disbursedBy,
      },
      workflowHistory,
      guarantors: mappedGuarantors,
      guarantorSummary: summarizeGuarantors(mappedGuarantors),
      collateral,
      followups,
      repayments: repayments.map((rp) => ({
        id: rp.id,
        reference: rp.receipt_number,
        amountPaid: parseFloat(rp.amount_paid || 0),
        principalPaid: parseFloat(rp.principal_paid || 0),
        interestPaid: parseFloat(rp.interest_paid || 0),
        penaltyPaid: parseFloat(rp.penalty_paid || 0),
        paymentMethod: String(rp.payment_method || 'CASH').toLowerCase(),
        paymentDate: rp.payment_date,
      })),
    };
  }

  async assessAndRecommend(id, organizationId, officerUser, data) {
    await ensureGovernanceTables();
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    const appId = application?.id;
    if (!appId) throw new AppError('Loan application record not found for appraisal.', 400);
    if (!['DRAFT', 'SUBMITTED', 'VERIFIED', 'DEFERRED', 'RETURNED'].includes(application.status)) {
      throw new AppError(`Cannot appraise application with status ${application.status}.`, 400);
    }

    const stagedGuarRows = await safeQuery(
      `SELECT id, status, guaranteed_amount AS amountGuaranteed FROM staged_loan_guarantors WHERE application_id = ? AND status != 'RELEASED'`,
      [appId]
    );
    const guarSummary = summarizeGuarantors(
      stagedGuarRows.map((g) => ({
        ...g,
        status: String(g.status || '').toLowerCase() === 'rejected' ? 'declined' : String(g.status || '').toLowerCase(),
      }))
    );
    if (data.guarantorsVerified && guarSummary.total > 0 && (guarSummary.pending > 0 || guarSummary.accepted === 0)) {
      throw new AppError(
        'Cannot mark guarantors as verified until nominated guarantors have responded and accepted.',
        400
      );
    }
    if (data.recommendation === 'APPROVE' && guarSummary.total > 0 && (guarSummary.pending > 0 || guarSummary.accepted === 0)) {
      throw new AppError(
        'Nominated guarantors have not yet accepted this loan application. Wait for guarantor consent or choose DEFER/RETURN.',
        400
      );
    }

    const eligibility = await LoanEligibilityEngine.evaluateEligibility({
      memberId: application.member_id,
      organizationId,
      requestedAmount: parseFloat(application.applied_amount),
      loanProductId: application.product_id,
      monthlyIncome: parseFloat(data.monthlyIncome),
    });

    const apprId = crypto.randomUUID();
    const officerName = `${officerUser.firstName || ''} ${officerUser.lastName || ''}`.trim() || officerUser.email;

    // Remove previous appraisal draft if re-assessed before decision
    await sequelize.query(`DELETE FROM loan_appraisals WHERE loan_id = ?`, { replacements: [appId] });
    await sequelize.query(
      `INSERT INTO loan_appraisals (id, organization_id, loan_id, member_id, officer_id, officer_name,
        monthly_income, monthly_expenses, requested_amount, savings_balance, eligibility_score, dsr_percent,
        recommendation, affordability_notes, collateral_verified, guarantors_verified, risk_rating, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      {
        replacements: [
          apprId,
          organizationId,
          appId,
          application.member_id,
          officerUser.id,
          officerName,
          parseFloat(data.monthlyIncome || 0),
          parseFloat(data.monthlyExpenses || 0),
          parseFloat(application.applied_amount || 0),
          eligibility.totalSavings || 0,
          eligibility.score || 0,
          eligibility.dtiRatio || 0,
          data.recommendation,
          data.affordabilityNotes || eligibility.recommendation,
          data.collateralVerified ? 1 : 0,
          data.guarantorsVerified ? 1 : 0,
          data.riskRating || 'MEDIUM',
        ],
      }
    );

    const newStatus = data.recommendation === 'RETURN'
      ? 'RETURNED'
      : data.recommendation === 'DEFER'
        ? 'DEFERRED'
        : 'VERIFIED';
    await sequelize.query(
      `UPDATE loan_applications SET status = ?, decision_notes = COALESCE(?, decision_notes) WHERE id = ?`,
      { replacements: [newStatus, data.affordabilityNotes || null, appId] }
    );

    const actors = await getWorkflowActors(appId, loan?.id);
    if (newStatus === 'VERIFIED') {
      await sequelize.query(
        `DELETE FROM approval_requests WHERE entity_id = ? AND request_type = 'LOAN_APPROVAL' AND decision = 'PENDING'`,
        { replacements: [appId] }
      );
      await approvalService.createRequest({
        organizationId,
        branchId: application.branch_id,
        requestType: REQUEST_TYPES.LOAN_APPROVAL,
        entityId: appId,
        referenceNo: application.application_number,
        amount: parseFloat(application.applied_amount),
        title: `Loan Appraisal Recommendation (${data.recommendation}): ${application.application_number}`,
        reason: data.affordabilityNotes || `Recommended ${data.recommendation} by ${officerName} (Score: ${eligibility.score}%)`,
        maker: officerUser,
        metadata: {
          appliedBy: actors.appliedBy,
          officerId: officerUser.id,
          memberId: application.member_id,
          memberName: `${application.first_name} ${application.last_name}`,
          recommendation: data.recommendation,
          eligibilityScore: eligibility.score,
          dsrPercent: eligibility.dtiRatio,
          riskRating: data.riskRating || 'MEDIUM',
        },
      });
    }

    await writeAudit(officerUser.id, 'LOAN_ASSESSED', 'loan_applications', appId, null, {
      officerId: officerUser.id,
      recommendation: data.recommendation,
      score: eligibility.score,
      dsrPercent: eligibility.dtiRatio,
    });

    return { appraisalId: apprId, eligibility, recommendation: data.recommendation, status: normStatus(newStatus) };
  }

  async getAssessmentReport(id, organizationId) {
    const detail = await this.getById(id, organizationId);
    const appId = detail.applicationId || detail.id;
    const [appraisal] = await safeQuery(`SELECT * FROM loan_appraisals WHERE loan_id = ? ORDER BY updated_at DESC LIMIT 1`, [appId]);

    const eligibility = await LoanEligibilityEngine.evaluateEligibility({
      memberId: detail.memberId,
      organizationId,
      requestedAmount: detail.principalAmount,
      loanProductId: detail.loanProductId,
      monthlyIncome: appraisal ? parseFloat(appraisal.monthly_income) : undefined,
    });

    return {
      loan: detail,
      appraisal: appraisal || null,
      eligibility,
      collateralCount: detail.collateral.length,
      guarantorsCount: detail.guarantors.length,
      guarantorSummary: detail.guarantorSummary || summarizeGuarantors(detail.guarantors),
      generatedAt: new Date().toISOString(),
    };
  }

  async _notifyWorkflowMember(application, title, message, type = 'INFO') {
    try {
      const userId = application?.member_user_id;
      if (!userId) return;
      await sequelize.query(
        `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
         VALUES (UUID(), ?, ?, ?, ?, 0, NOW())`,
        { replacements: [userId, title, message, type] }
      );
    } catch (e) {
      logger.warn(`Workflow notification skipped: ${e.message}`);
    }
  }

  async deferApplication(id, organizationId, officerUser, { reason, deferUntil } = {}) {
    await ensureGovernanceTables();
    const officerId = typeof officerUser === 'string' ? officerUser : officerUser?.id;
    const officerRole = typeof officerUser === 'object' ? officerUser?.role : null;
    const { application, loan } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application not found.', 404);
    if (!['SUBMITTED', 'VERIFIED', 'RETURNED', 'DRAFT'].includes(application.status)) {
      throw new AppError(`Cannot defer application with status: ${application.status}.`, 400);
    }

    const deferDateStr = deferUntil
      ? (deferUntil instanceof Date ? deferUntil.toISOString().slice(0, 10) : String(deferUntil).slice(0, 10))
      : null;

    await sequelize.query(
      `UPDATE loan_applications SET status = 'DEFERRED', decision_notes = ?, deferred_until = ? WHERE id = ?`,
      { replacements: [reason, deferDateStr, application.id] }
    );

    await writeAudit(officerId, 'LOAN_DEFERRED', 'loan_applications', application.id, null, {
      deferredBy: officerId,
      role: officerRole,
      reason,
      deferUntil: deferDateStr,
    });

    await this._notifyWorkflowMember(
      application,
      `Loan Application Deferred (${application.application_number})`,
      `Your loan application ${application.application_number} has been deferred. Reason: ${reason}${deferDateStr ? ` (Review date: ${deferDateStr})` : ''}`,
      'WARNING'
    );

    const updated = await resolveLoanOrApp(application.id, organizationId);
    const actors = await getWorkflowActors(application.id, loan?.id);
    return formatUnifiedRecord(updated.application, updated.loan, actors.latestAppraisal);
  }

  async returnApplication(id, organizationId, officerUser, { reason } = {}) {
    await ensureGovernanceTables();
    const officerId = typeof officerUser === 'string' ? officerUser : officerUser?.id;
    const officerRole = typeof officerUser === 'object' ? officerUser?.role : null;
    const { application, loan } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application not found.', 404);
    if (!['SUBMITTED', 'VERIFIED', 'DEFERRED', 'APPROVED'].includes(application.status)) {
      throw new AppError(`Cannot return application with status: ${application.status}.`, 400);
    }

    await sequelize.query(
      `UPDATE loan_applications SET status = 'RETURNED', decision_notes = ? WHERE id = ?`,
      { replacements: [reason, application.id] }
    );

    await sequelize.query(
      `UPDATE approval_requests SET decision = 'RETURNED', checker_id = ?, checker_role = ?, decision_notes = ?, decided_at = NOW()
       WHERE entity_id = ? AND request_type = 'LOAN_APPROVAL' AND decision = 'PENDING'`,
      { replacements: [officerId, officerRole || 'loan_officer', reason, application.id] }
    );

    await writeAudit(officerId, 'LOAN_RETURNED', 'loan_applications', application.id, null, {
      returnedBy: officerId,
      role: officerRole,
      reason,
    });

    await this._notifyWorkflowMember(
      application,
      `Loan Application Returned for Correction (${application.application_number})`,
      `Action required on loan application ${application.application_number}: ${reason}`,
      'WARNING'
    );

    const updated = await resolveLoanOrApp(application.id, organizationId);
    const actors = await getWorkflowActors(application.id, loan?.id);
    return formatUnifiedRecord(updated.application, updated.loan, actors.latestAppraisal);
  }

  async resubmitApplication(id, organizationId, actorUser, data = {}) {
    await ensureGovernanceTables();
    const actorId = typeof actorUser === 'string' ? actorUser : actorUser?.id;
    const { application, loan } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application not found.', 404);
    if (!['RETURNED', 'DRAFT', 'DEFERRED'].includes(application.status)) {
      throw new AppError(`Only returned or deferred applications can be resubmitted. Current status: ${application.status}.`, 400);
    }

    const newAmount = data.amount ?? data.principalAmount ?? application.applied_amount;
    const newTerm = data.termMonths ?? application.duration_months;
    const newPurpose = data.purpose ?? application.purpose;

    await sequelize.query(
      `UPDATE loan_applications
       SET status = 'SUBMITTED',
           applied_amount = ?,
           duration_months = ?,
           purpose = ?,
           deferred_until = NULL
       WHERE id = ?`,
      { replacements: [parseFloat(newAmount), parseInt(newTerm, 10), newPurpose, application.id] }
    );

    await writeAudit(actorId, 'LOAN_RESUBMITTED', 'loan_applications', application.id, null, {
      resubmittedBy: actorId,
      notes: data.notes || 'Applicant updated and resubmitted application for review.',
      appliedAmount: parseFloat(newAmount),
      termMonths: parseInt(newTerm, 10),
    });

    const updated = await resolveLoanOrApp(application.id, organizationId);
    const actors = await getWorkflowActors(application.id, loan?.id);
    return formatUnifiedRecord(updated.application, updated.loan, actors.latestAppraisal);
  }

  async approve(id, organizationId, approverUser, notes) {
    await ensureGovernanceTables();
    const approverId = typeof approverUser === 'string' ? approverUser : approverUser?.id;
    const approverRole = typeof approverUser === 'object' ? approverUser?.role : null;

    const { application, loan } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application not found.', 404);
    if (!['SUBMITTED', 'VERIFIED', 'DEFERRED'].includes(application.status)) {
      throw new AppError(`Cannot approve loan with status: ${application.status}.`, 400);
    }

    const actors = await getWorkflowActors(application.id, loan?.id);
    assertMakerChecker(actors.appliedBy, approverId, 'approve a loan application you submitted');
    assertMakerChecker(actors.recommendedBy, approverId, 'approve a loan application you appraised or recommended');

    const guarRows = await safeQuery(
      `SELECT status, guaranteed_amount AS amountGuaranteed FROM staged_loan_guarantors WHERE application_id = ? AND status != 'RELEASED'`,
      [application.id]
    );
    const guarSummary = summarizeGuarantors(
      guarRows.map((g) => ({
        ...g,
        status: String(g.status || '').toLowerCase() === 'rejected' ? 'declined' : String(g.status || '').toLowerCase(),
      }))
    );
    if (guarSummary.total > 0 && guarSummary.pending > 0) {
      throw new AppError('Nominated guarantors have not yet accepted this loan application.', 400);
    }
    if (guarSummary.total > 0 && guarSummary.declined > 0 && guarSummary.accepted === 0) {
      throw new AppError('All nominated guarantors declined this request. Replacement guarantors are required.', 400);
    }

    const amount = parseFloat(application.applied_amount || 0);
    if (approverRole === 'manager') {
      const limit = await approvalService.getThreshold(organizationId, 'manager_loan_approval_limit', 2000000);
      if (amount > limit) {
        throw new ForbiddenError(
          `Loan amount KES ${amount.toLocaleString()} exceeds Manager approval limit (KES ${limit.toLocaleString()}). Requires Administrator co-signoff.`
        );
      }
    }

    await sequelize.query(
      `UPDATE loan_applications SET status = 'APPROVED', approved_at = NOW(), approved_by = ?, decision_notes = COALESCE(?, decision_notes) WHERE id = ?`,
      { replacements: [approverId, notes || null, application.id] }
    );

    // Sync any pending approval_request row
    await sequelize.query(
      `UPDATE approval_requests SET decision = 'APPROVED', checker_id = ?, checker_role = ?, decision_notes = ?, decided_at = NOW()
       WHERE entity_id = ? AND request_type = 'LOAN_APPROVAL' AND decision = 'PENDING'`,
      { replacements: [approverId, approverRole || 'manager', notes || 'Approved', application.id] }
    );

    await writeAudit(approverId, 'LOAN_APPROVED', 'loan_applications', application.id, null, {
      approvedBy: approverId,
      notes: notes || null,
      amount,
    });

    await this._notifyWorkflowMember(
      application,
      `Loan Application Approved (${application.application_number})`,
      `Good news! Your loan application ${application.application_number} for KES ${amount.toLocaleString()} has been approved.`,
      'SUCCESS'
    );

    const updated = await resolveLoanOrApp(application.id, organizationId);
    return formatUnifiedRecord(updated.application, updated.loan, actors.latestAppraisal);
  }

  async reject(id, organizationId, rejectorUser, reason) {
    await ensureGovernanceTables();
    const rejectorId = typeof rejectorUser === 'string' ? rejectorUser : rejectorUser?.id;
    const rejectorRole = typeof rejectorUser === 'object' ? rejectorUser?.role : null;
    const { application, loan } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application not found.', 404);
    if (!['DRAFT', 'SUBMITTED', 'VERIFIED', 'DEFERRED', 'RETURNED', 'APPROVED'].includes(application.status)) {
      throw new AppError(`Cannot reject loan with status: ${application.status}.`, 400);
    }

    const actors = await getWorkflowActors(application.id, loan?.id);
    if (actors.recommendedBy && actors.recommendedBy === rejectorId) {
      assertMakerChecker(actors.recommendedBy, rejectorId, 'make final rejection on your own appraisal recommendation');
    }

    await sequelize.query(
      `UPDATE loan_applications SET status = 'REJECTED', approved_by = ?, decision_notes = ?, rejected_reason = ? WHERE id = ?`,
      { replacements: [rejectorId, reason, reason, application.id] }
    );

    const [apprUpdated] = await sequelize.query(
      `UPDATE approval_requests SET decision = 'REJECTED', checker_id = ?, checker_role = ?, decision_notes = ?, decided_at = NOW()
       WHERE entity_id = ? AND request_type = 'LOAN_APPROVAL' AND decision = 'PENDING'`,
      { replacements: [rejectorId, rejectorRole || 'manager', reason, application.id] }
    );
    if (!apprUpdated?.affectedRows) {
      await ensureGovernanceTables();
      await sequelize.query(
        `INSERT INTO approval_requests (
           id, organization_id, branch_id, request_type, entity_id, reference_no, amount, title, reason,
           maker_id, checker_id, checker_role, decision, decision_notes, created_at, decided_at
         ) VALUES (?, ?, ?, 'LOAN_APPROVAL', ?, ?, ?, ?, ?, ?, ?, ?, 'REJECTED', ?, NOW(), NOW())`,
        {
          replacements: [
            crypto.randomUUID(),
            organizationId,
            application.branch_id || null,
            application.id,
            application.application_number,
            parseFloat(application.applied_amount || 0),
            `Loan Application Declined: ${application.application_number}`,
            reason,
            actors.appliedBy || application.member_id,
            rejectorId,
            rejectorRole || 'sacco_admin',
            reason,
          ],
        }
      );
    }

    await writeAudit(rejectorId, 'LOAN_REJECTED', 'loan_applications', application.id, null, { rejectedBy: rejectorId, reason });
    await this._notifyWorkflowMember(
      application,
      `Loan Application Declined (${application.application_number})`,
      `Your loan application ${application.application_number} was declined. Reason: ${reason}`,
      'ALERT'
    );
    const updated = await resolveLoanOrApp(application.id, organizationId);
    return formatUnifiedRecord(updated.application, updated.loan, actors.latestAppraisal);
  }

  async disburse(id, organizationId, disburserUser, { disbursementMethod, disbursementReference, notes }) {
    const disburserId = typeof disburserUser === 'string' ? disburserUser : disburserUser?.id;
    const { application, loan } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application not found.', 404);
    if (loan || application.status !== 'APPROVED') {
      throw new AppError(`Only approved loans can be disbursed. Current status: ${application.status}.`, 400);
    }

    if (String(application.intake_channel || '').toUpperCase() === 'MEMBER_PORTAL') {
      const docRows = await safeQuery(
        `SELECT id, document_type, document_label, is_required, status, stored_filename FROM loan_application_documents WHERE application_id = ?`,
        [application.id]
      );
      const docCheck = checkIdentityVerificationReady(docRows);
      if (docCheck.returned.length > 0) {
        throw new AppError(
          `Returned document(s) must be re-uploaded and verified before disbursement: ${docCheck.returned.map((d) => d.document_label).join(', ')}.`,
          400
        );
      }
      if (!docCheck.hasVerificationUpload) {
        throw new AppError(
          'Member must upload a National ID card copy or KRA PIN certificate before disbursement.',
          400
        );
      }
      const isVerified = Boolean(application.details_verified_at) || docCheck.hasCompletedVerification;
      if (!isVerified) {
        throw new AppError(
          'Uploaded ID card or KRA document must be verified by an Administrator or Loan Officer before disbursement.',
          400
        );
      }
    }

    const actors = await getWorkflowActors(application.id, null);
    assertMakerChecker(application.approved_by || actors.approvedBy, disburserId, 'disburse a loan that you approved');
    assertMakerChecker(actors.appliedBy, disburserId, 'disburse a loan application you submitted');

    const [product] = await safeQuery(`SELECT * FROM loan_products WHERE id = ? LIMIT 1`, [application.product_id]);
    const rate = parseFloat(product?.interest_rate || 12);
    const term = parseInt(application.duration_months, 10);
    const principal = parseFloat(application.applied_amount);
    const method = product?.interest_type || 'REDUCING_BALANCE';
    const figs = calcFigures(principal, rate, method, term);

    const t = await sequelize.transaction();
    try {
      const loanCount = await safeScalar(`SELECT COUNT(*) AS total FROM loans`, []);
      const loanSuffix = `${loanCount + 1}-${Date.now().toString().slice(-5)}`;
      const loanNo = `LN-${new Date().getFullYear()}-${loanSuffix}`;
      const newLoanId = crypto.randomUUID();
      const maturityDate = new Date();
      maturityDate.setMonth(maturityDate.getMonth() + term);

      await sequelize.query(
        `INSERT INTO loans (id, application_id, member_id, product_id, loan_number, principal_amount, interest_rate,
          duration_months, total_interest, total_repayable, balance_amount, status, disbursed_at, maturity_date, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NOW(), ?, NOW(), NOW())`,
        {
          replacements: [
            newLoanId,
            application.id,
            application.member_id,
            application.product_id,
            loanNo,
            principal,
            rate,
            term,
            figs.interestAmount,
            figs.totalRepayable,
            figs.totalRepayable,
            maturityDate.toISOString().split('T')[0],
          ],
          transaction: t,
        }
      );

      await sequelize.query(`UPDATE loan_applications SET status = 'DISBURSED' WHERE id = ?`, {
        replacements: [application.id],
        transaction: t,
      });

      // Generate schedule installments
      let remainingPrincipal = principal;
      for (let i = 1; i <= term; i++) {
        const dueDate = new Date();
        dueDate.setMonth(dueDate.getMonth() + i);
        let interestDue, principalDue;
        if (figs.interestMethod === 'reducing_balance') {
          interestDue = formatAmount(remainingPrincipal * (rate / 100 / 12));
          principalDue = formatAmount(Math.min(figs.monthlyInstallment - interestDue, remainingPrincipal));
        } else {
          interestDue = formatAmount(figs.interestAmount / term);
          principalDue = formatAmount(principal / term);
        }
        remainingPrincipal = formatAmount(Math.max(0, remainingPrincipal - principalDue));
        await sequelize.query(
          `INSERT INTO loan_schedules (id, loan_id, installment_number, due_date, principal_due, interest_due, total_due, status, paid_amount)
           VALUES (UUID(), ?, ?, ?, ?, ?, ?, 'PENDING', 0.00)`,
          {
            replacements: [
              newLoanId,
              i,
              dueDate.toISOString().split('T')[0],
              principalDue,
              interestDue,
              formatAmount(principalDue + interestDue),
            ],
            transaction: t,
          }
        );
      }

      // Copy staged guarantors & collateral to live loan tables
      const stagedGuar = await safeQuery(`SELECT * FROM staged_loan_guarantors WHERE application_id = ?`, [application.id]);
      for (const g of stagedGuar) {
        const mappedStatus = g.status === 'REJECTED' ? 'REJECTED' : g.status === 'ACCEPTED' ? 'ACCEPTED' : 'PENDING';
        await sequelize.query(
          `INSERT INTO loan_guarantors (id, loan_id, guarantor_member_id, guaranteed_amount, status, created_at)
           VALUES (UUID(), ?, ?, ?, ?, NOW())`,
          { replacements: [newLoanId, g.guarantor_member_id, g.guaranteed_amount, mappedStatus], transaction: t }
        );
      }

      const stagedColl = await safeQuery(`SELECT * FROM staged_loan_collateral WHERE application_id = ?`, [application.id]);
      for (const c of stagedColl) {
        await sequelize.query(
          `INSERT INTO loan_collateral (id, loan_id, asset_type, asset_name, estimated_value, document_reference, status, created_at)
           VALUES (UUID(), ?, ?, ?, ?, ?, ?, NOW())`,
          { replacements: [newLoanId, c.asset_type, c.asset_name, c.estimated_value, c.document_reference, c.status], transaction: t }
        );
      }

      // Credit savings account if account_credit
      if (disbursementMethod === 'account_credit') {
        const [savAcc] = await sequelize.query(
          `SELECT id, balance FROM savings_accounts WHERE member_id = ? AND status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1 FOR UPDATE`,
          { replacements: [application.member_id], transaction: t }
        );
        if (savAcc?.length > 0) {
          await sequelize.query(`UPDATE savings_accounts SET balance = balance + ?, updated_at = NOW() WHERE id = ?`, {
            replacements: [principal, savAcc[0].id],
            transaction: t,
          });
        }
      }

      // Record platform financial transaction
      await sequelize.query(
        `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
         VALUES (UUID(), ?, ?, ?, 'LOANS', ?, 'DEBIT', 'POSTED', ?, NOW())`,
        {
          replacements: [
            organizationId,
            application.branch_id || null,
            disbursementReference || generateTransactionRef(),
            principal,
            `Loan disbursement ${loanNo} (${disbursementMethod || 'account_credit'})`,
          ],
          transaction: t,
        }
      );

      const disbCreditCode =
        disbursementMethod === 'account_credit'
          ? '2001'
          : disbursementMethod === 'mpesa'
            ? '1002'
            : '1001';
      try {
        await accountingSnakeService.post({
          organizationId,
          description: `Loan disbursement ${loanNo} (${disbursementMethod || 'account_credit'})`,
          postedBy: disburserId,
          transaction: t,
          lines: [
            { accountCode: '1100', type: 'debit', amount: principal },
            { accountCode: disbCreditCode, type: 'credit', amount: principal },
          ],
        });
      } catch (glErr) {
        if (glErr instanceof ForbiddenError) throw glErr;
        logger.warn(`Loan disbursement GL post skipped (${loanNo}): ${glErr.message}`);
      }

      await t.commit();

      await writeAudit(disburserId, 'LOAN_DISBURSED', 'loans', newLoanId, null, {
        disbursedBy: disburserId,
        applicationId: application.id,
        loanNumber: loanNo,
        disbursementMethod,
        disbursementReference,
        notes,
        amount: principal,
      });

      await this._notifyWorkflowMember(
        application,
        `Loan Disbursed (${loanNo})`,
        `Your loan ${loanNo} of KES ${principal.toLocaleString()} has been disbursed via ${disbursementMethod || 'account_credit'}.`,
        'SUCCESS'
      );

      const updated = await resolveLoanOrApp(newLoanId, organizationId);
      return formatUnifiedRecord(updated.application, updated.loan, actors.latestAppraisal);
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async _syncOverdueSchedulesForOrg(organizationId) {
    await sequelize.query(
      `UPDATE loan_schedules ls
       JOIN loans l ON l.id = ls.loan_id
       JOIN members m ON m.id = l.member_id
       SET ls.status = 'OVERDUE'
       WHERE m.organization_id = ?
         AND l.status IN ('ACTIVE','RESTRUCTURED','DEFAULTED')
         AND ls.status IN ('PENDING','PARTIAL')
         AND ls.due_date < CURDATE()`,
      { replacements: [organizationId] }
    );
  }

  async _recomputeSchedulesFromRepayments(loanId, transaction = null) {
    await sequelize.query(
      `UPDATE loan_schedules
       SET paid_amount = 0.00,
           status = CASE WHEN due_date < CURDATE() THEN 'OVERDUE' ELSE 'PENDING' END
       WHERE loan_id = ?`,
      { replacements: [loanId], transaction }
    );

    const [netRows] = await sequelize.query(
      `SELECT COALESCE(SUM(amount_paid - penalty_paid), 0) AS net_schedule_paid
       FROM loan_repayments WHERE loan_id = ?`,
      { replacements: [loanId], transaction }
    );
    let pool = Math.max(0, formatAmount(parseFloat(netRows?.[0]?.net_schedule_paid || 0)));

    const [schedules] = await sequelize.query(
      `SELECT * FROM loan_schedules WHERE loan_id = ? ORDER BY installment_number ASC FOR UPDATE`,
      { replacements: [loanId], transaction }
    );

    const todayStr = new Date().toISOString().slice(0, 10);
    for (const row of schedules) {
      const totalDue = formatAmount(row.total_due);
      if (pool <= 0) {
        const dueStr = String(row.due_date || '').slice(0, 10);
        const st = dueStr && dueStr < todayStr ? 'OVERDUE' : 'PENDING';
        await sequelize.query(`UPDATE loan_schedules SET paid_amount = 0.00, status = ? WHERE id = ?`, {
          replacements: [st, row.id],
          transaction,
        });
        continue;
      }
      const applyHere = Math.min(pool, Math.max(0, totalDue));
      pool = formatAmount(pool - applyHere);
      const dueStr = String(row.due_date || '').slice(0, 10);
      const st = applyHere + 0.005 >= totalDue
        ? 'PAID'
        : applyHere > 0
          ? 'PARTIAL'
          : (dueStr && dueStr < todayStr ? 'OVERDUE' : 'PENDING');
      await sequelize.query(`UPDATE loan_schedules SET paid_amount = ?, status = ? WHERE id = ?`, {
        replacements: [applyHere, st, row.id],
        transaction,
      });
    }
  }

  async repay(id, organizationId, { amount, paymentMethod, externalReference, processedBy, skipAccounting = false, transaction: extTx = null }) {
    const { loan } = await resolveLoanOrApp(id, organizationId);
    if (!loan || !['ACTIVE', 'RESTRUCTURED', 'DEFAULTED'].includes(loan.status)) {
      throw new AppError('Only active/disbursed loans can receive repayments.', 400);
    }
    const parsedAmount = formatAmount(amount);
    if (parsedAmount <= 0) throw new AppError('Repayment amount must be positive.', 400);

    const trimmedRef = externalReference ? String(externalReference).trim() : '';
    if (trimmedRef) {
      const [dup] = await safeQuery(
        `SELECT id FROM loan_repayments WHERE loan_id = ? AND receipt_number = ? LIMIT 1`,
        [loan.id, trimmedRef]
      );
      if (dup) {
        throw new ConflictError(`A repayment with reference "${trimmedRef}" has already been recorded for this loan.`);
      }
    }

    const t = extTx || (await sequelize.transaction());
    try {
      const [lockedLoans] = await sequelize.query(
        `SELECT * FROM loans WHERE id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [loan.id], transaction: t }
      );
      const lockedLoan = lockedLoans?.[0];
      if (!lockedLoan || !['ACTIVE', 'RESTRUCTURED', 'DEFAULTED'].includes(lockedLoan.status)) {
        throw new AppError('Only active/disbursed loans can receive repayments.', 400);
      }

      let remainingToAllocate = parsedAmount;
      let penaltyPaid = 0;
      let interestPaid = 0;

      const [pendingPenalties] = await sequelize.query(
        `SELECT * FROM loan_penalties WHERE loan_id = ? AND status = 'PENDING' ORDER BY assessed_at ASC FOR UPDATE`,
        { replacements: [lockedLoan.id], transaction: t }
      );
      for (const pen of pendingPenalties) {
        if (remainingToAllocate <= 0) break;
        const penAmt = formatAmount(pen.penalty_amount);
        if (remainingToAllocate + 0.005 >= penAmt) {
          await sequelize.query(`UPDATE loan_penalties SET status = 'PAID' WHERE id = ?`, {
            replacements: [pen.id],
            transaction: t,
          });
          penaltyPaid = formatAmount(penaltyPaid + penAmt);
          remainingToAllocate = formatAmount(remainingToAllocate - penAmt);
        }
      }

      const [dueRows] = await sequelize.query(
        `SELECT * FROM loan_schedules
         WHERE loan_id = ? AND status IN ('OVERDUE','PENDING','PARTIAL')
         ORDER BY installment_number ASC FOR UPDATE`,
        { replacements: [lockedLoan.id], transaction: t }
      );

      const todayStr = new Date().toISOString().slice(0, 10);
      for (const sched of dueRows) {
        if (remainingToAllocate <= 0) {
          const dueStr = String(sched.due_date || '').slice(0, 10);
          if (sched.status === 'PENDING' && dueStr && dueStr < todayStr) {
            await sequelize.query(`UPDATE loan_schedules SET status = 'OVERDUE' WHERE id = ?`, {
              replacements: [sched.id],
              transaction: t,
            });
          }
          continue;
        }
        const totalDue = formatAmount(sched.total_due);
        const alreadyPaid = formatAmount(sched.paid_amount || 0);
        const remainingDue = Math.max(0, formatAmount(totalDue - alreadyPaid));
        if (remainingDue <= 0) continue;

        const applied = Math.min(remainingToAllocate, remainingDue);
        const ratio = totalDue > 0 ? parseFloat(sched.interest_due) / totalDue : 0;
        const rowInterest = formatAmount(applied * ratio);
        interestPaid = formatAmount(interestPaid + rowInterest);

        const newPaid = formatAmount(alreadyPaid + applied);
        const newInstStatus = newPaid + 0.005 >= totalDue ? 'PAID' : 'PARTIAL';

        await sequelize.query(`UPDATE loan_schedules SET paid_amount = ?, status = ? WHERE id = ?`, {
          replacements: [newPaid, newInstStatus, sched.id],
          transaction: t,
        });
        remainingToAllocate = formatAmount(remainingToAllocate - applied);
      }

      const principalPaid = Math.max(0, formatAmount(parsedAmount - interestPaid - penaltyPaid));

      const methodMap = {
        cash: 'CASH',
        mpesa: 'MPESA',
        bank_transfer: 'CHECK',
        cheque: 'CHECK',
        account_debit: 'SAVINGS_DEDUCTION',
      };
      const dbMethod = methodMap[String(paymentMethod || 'cash').toLowerCase()] || 'CASH';
      const receiptNo = trimmedRef || generateTransactionRef();
      const repaymentId = crypto.randomUUID();

      await sequelize.query(
        `INSERT INTO loan_repayments (id, loan_id, receipt_number, amount_paid, principal_paid, interest_paid, penalty_paid, payment_method, payment_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        { replacements: [repaymentId, loan.id, receiptNo, parsedAmount, principalPaid, interestPaid, penaltyPaid, dbMethod], transaction: t }
      );

      const rawNextBalance = formatAmount(parseFloat(lockedLoan.balance_amount) - parsedAmount);
      const newBalance = rawNextBalance <= 0.01 ? 0 : rawNextBalance;
      const newStatus = newBalance === 0 ? 'PAID_OFF' : (lockedLoan.status === 'DEFAULTED' && newBalance > 0 ? 'ACTIVE' : lockedLoan.status);
      await sequelize.query(`UPDATE loans SET balance_amount = ?, status = ?, updated_at = NOW() WHERE id = ?`, {
        replacements: [newBalance, newStatus, lockedLoan.id],
        transaction: t,
      });

      if (newStatus === 'PAID_OFF') {
        await sequelize.query(
          `UPDATE loan_guarantors SET status = 'RELEASED' WHERE loan_id = ? AND status IN ('PENDING','ACCEPTED')`,
          { replacements: [lockedLoan.id], transaction: t }
        );
      }

      await sequelize.query(
        `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
         VALUES (UUID(), ?, ?, ?, 'LOANS', ?, 'CREDIT', 'POSTED', ?, NOW())`,
        {
          replacements: [organizationId, loan.branch_id || null, receiptNo, parsedAmount, `Loan repayment for ${loan.loan_number}`],
          transaction: t,
        }
      );

      if (!skipAccounting) {
        const debitCode = dbMethod === 'MPESA' ? '1002' : '1001';
        const glLines = [{ accountCode: debitCode, type: 'debit', amount: parsedAmount }];
        if (principalPaid > 0) glLines.push({ accountCode: '1100', type: 'credit', amount: principalPaid });
        if (interestPaid > 0) glLines.push({ accountCode: '4001', type: 'credit', amount: interestPaid });
        if (penaltyPaid > 0) glLines.push({ accountCode: '4003', type: 'credit', amount: penaltyPaid });
        if (glLines.length >= 2) {
          try {
            await accountingSnakeService.post({
              organizationId,
              description: `Loan repayment ${loan.loan_number} (${receiptNo})`,
              postedBy: processedBy,
              transaction: t,
              lines: glLines,
            });
          } catch (glErr) {
            if (glErr instanceof ForbiddenError) throw glErr;
            logger.warn(`Loan repayment GL post skipped (${receiptNo}): ${glErr.message}`);
          }
        }
      }

      if (!extTx) {
        await t.commit();
        await writeAudit(processedBy, 'LOAN_REPAYMENT', 'loans', loan.id, null, {
          repaymentId,
          receiptNo,
          amount: parsedAmount,
          principalPaid,
          interestPaid,
          penaltyPaid,
          paymentMethod: dbMethod,
        });

        const updated = await resolveLoanOrApp(loan.id, organizationId);
        const result = formatUnifiedRecord(updated.application, updated.loan, null);
        result.lastRepaymentId = repaymentId;
        result.lastReceiptNumber = receiptNo;
        return result;
      }

      return {
        id: loan.id,
        loanNumber: loan.loan_number,
        balanceAmount: newBalance,
        status: newStatus.toLowerCase(),
        lastRepaymentId: repaymentId,
        lastReceiptNumber: receiptNo,
      };
    } catch (err) {
      if (!extTx) await t.rollback();
      throw err;
    }
  }

  async reverseRepayment(repaymentId, organizationId, { reason, reversedBy }) {
    await ensureGovernanceTables();
    const [orig] = await safeQuery(
      `SELECT lr.*, l.id AS resolved_loan_id, l.loan_number, l.balance_amount, l.status AS loan_status,
              m.organization_id, m.branch_id
       FROM loan_repayments lr
       JOIN loans l ON l.id = lr.loan_id
       JOIN members m ON m.id = l.member_id
       WHERE lr.id = ? AND m.organization_id = ? LIMIT 1`,
      [repaymentId, organizationId]
    );
    if (!orig) throw new NotFoundError('Loan repayment record not found.');
    if (parseFloat(orig.amount_paid || 0) <= 0 || String(orig.receipt_number || '').startsWith('REV-')) {
      throw new AppError('Reversal records cannot themselves be reversed.', 400);
    }

    const revRef = `REV-${orig.receipt_number}`.slice(0, 95);
    const [alreadyRev] = await safeQuery(
      `SELECT id FROM loan_repayments WHERE loan_id = ? AND receipt_number = ? LIMIT 1`,
      [orig.resolved_loan_id, revRef]
    );
    if (alreadyRev) {
      throw new AppError(`Repayment ${orig.receipt_number} has already been reversed.`, 400);
    }

    const [postAudit] = await safeQuery(
      `SELECT user_id FROM audit_logs
       WHERE entity_name = 'loans' AND action = 'LOAN_REPAYMENT' AND new_values LIKE ? LIMIT 1`,
      [`%${orig.receipt_number}%`]
    );
    if (postAudit?.user_id) {
      assertMakerChecker(postAudit.user_id, reversedBy, 'reverse a loan repayment you posted yourself');
    }

    const origAmount = formatAmount(orig.amount_paid);
    const origPrin = formatAmount(orig.principal_paid);
    const origInt = formatAmount(orig.interest_paid);
    const origPen = formatAmount(orig.penalty_paid);
    const revId = crypto.randomUUID();
    const revTxId = crypto.randomUUID();

    const t = await sequelize.transaction();
    try {
      const [lockedLoans] = await sequelize.query(
        `SELECT * FROM loans WHERE id = ? LIMIT 1 FOR UPDATE`,
        { replacements: [orig.resolved_loan_id], transaction: t }
      );
      const lockedLoan = lockedLoans?.[0];
      if (!lockedLoan) throw new NotFoundError('Associated loan record not found.');

      await sequelize.query(
        `INSERT INTO loan_repayments (id, loan_id, receipt_number, amount_paid, principal_paid, interest_paid, penalty_paid, payment_method, payment_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        {
          replacements: [revId, lockedLoan.id, revRef, -origAmount, -origPrin, -origInt, -origPen, orig.payment_method],
          transaction: t,
        }
      );

      if (origPen > 0) {
        const [paidPens] = await sequelize.query(
          `SELECT id FROM loan_penalties WHERE loan_id = ? AND status = 'PAID' ORDER BY assessed_at DESC`,
          { replacements: [lockedLoan.id], transaction: t }
        );
        if (paidPens?.[0]) {
          await sequelize.query(`UPDATE loan_penalties SET status = 'PENDING' WHERE id = ?`, {
            replacements: [paidPens[0].id],
            transaction: t,
          });
        }
      }

      await this._recomputeSchedulesFromRepayments(lockedLoan.id, t);

      const restoredBalance = formatAmount(parseFloat(lockedLoan.balance_amount || 0) + origAmount);
      const restoredStatus = lockedLoan.status === 'PAID_OFF' ? 'ACTIVE' : lockedLoan.status;
      await sequelize.query(
        `UPDATE loans SET balance_amount = ?, status = ?, updated_at = NOW() WHERE id = ?`,
        { replacements: [restoredBalance, restoredStatus, lockedLoan.id], transaction: t }
      );

      const [origTxRows] = await sequelize.query(
        `SELECT id FROM transactions WHERE organization_id = ? AND transaction_number = ? LIMIT 1`,
        { replacements: [organizationId, orig.receipt_number], transaction: t }
      );
      const origTxId = origTxRows?.[0]?.id || null;

      await sequelize.query(
        `INSERT INTO transactions (id, organization_id, branch_id, transaction_number, module, amount, type, status, narrative, created_at)
         VALUES (?, ?, ?, ?, 'LOANS', ?, 'DEBIT', 'POSTED', ?, NOW())`,
        {
          replacements: [
            revTxId,
            organizationId,
            orig.branch_id || null,
            revRef,
            origAmount,
            `[REVERSAL OF ${orig.receipt_number}] ${reason}`,
          ],
          transaction: t,
        }
      );

      if (origTxId) {
        await sequelize.query(`UPDATE transactions SET status = 'REVERSED' WHERE id = ?`, {
          replacements: [origTxId],
          transaction: t,
        });
        await sequelize.query(
          `INSERT INTO transaction_reversals (id, original_transaction_id, reversal_transaction_id, reason, reversed_by, created_at)
           VALUES (UUID(), ?, ?, ?, ?, NOW())`,
          { replacements: [origTxId, revTxId, reason, reversedBy], transaction: t }
        );
      }

      const creditCode = orig.payment_method === 'MPESA' ? '1002' : '1001';
      const glLines = [{ accountCode: creditCode, type: 'credit', amount: origAmount }];
      if (origPrin > 0) glLines.push({ accountCode: '1100', type: 'debit', amount: origPrin });
      if (origInt > 0) glLines.push({ accountCode: '4001', type: 'debit', amount: origInt });
      if (origPen > 0) glLines.push({ accountCode: '4003', type: 'debit', amount: origPen });
      if (glLines.length >= 2) {
        try {
          await accountingSnakeService.post({
            organizationId,
            description: `[REVERSAL OF ${orig.receipt_number}] Loan ${orig.loan_number}: ${reason}`,
            postedBy: reversedBy,
            transaction: t,
            lines: glLines,
          });
        } catch (glErr) {
          if (glErr instanceof ForbiddenError) throw glErr;
          logger.warn(`Loan repayment reversal GL post skipped (${revRef}): ${glErr.message}`);
        }
      }

      await t.commit();
      await writeAudit(reversedBy, 'LOAN_REPAYMENT_REVERSED', 'loan_repayments', orig.id, { amount: origAmount, receipt: orig.receipt_number }, {
        reversalId: revId,
        reversalRef: revRef,
        reason,
        restoredBalance,
      });

      return {
        originalRepaymentId: orig.id,
        reversalId: revId,
        reversalReference: revRef,
        loanId: lockedLoan.id,
        loanNumber: orig.loan_number,
        restoredBalance,
        status: restoredStatus,
      };
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  async getRepaymentReceipt(repaymentId, organizationId) {
    const [rp] = await safeQuery(
      `SELECT lr.*, l.loan_number, l.balance_amount, l.principal_amount,
              p.name AS product_name, p.code AS product_code,
              m.id AS member_id, m.first_name, m.last_name, m.member_number, m.branch_id,
              o.name AS org_name, o.phone AS org_phone, o.email AS org_email, o.address AS org_address,
              b.name AS branch_name, b.code AS branch_code
       FROM loan_repayments lr
       JOIN loans l ON l.id = lr.loan_id
       JOIN members m ON m.id = l.member_id
       LEFT JOIN loan_products p ON p.id = l.product_id
       LEFT JOIN organizations o ON o.id = m.organization_id
       LEFT JOIN branches b ON b.id = m.branch_id
       WHERE lr.id = ? AND m.organization_id = ? LIMIT 1`,
      [repaymentId, organizationId]
    );
    if (!rp) throw new NotFoundError('Repayment record not found.');

    const [revRow] = await safeQuery(
      `SELECT id FROM loan_repayments WHERE loan_id = ? AND receipt_number = ? LIMIT 1`,
      [rp.loan_id, `REV-${rp.receipt_number}`.slice(0, 95)]
    );

    return {
      receipt: {
        id: rp.id,
        reference: rp.receipt_number,
        paymentDate: rp.payment_date,
        amountPaid: parseFloat(rp.amount_paid || 0),
        principalPaid: parseFloat(rp.principal_paid || 0),
        interestPaid: parseFloat(rp.interest_paid || 0),
        penaltyPaid: parseFloat(rp.penalty_paid || 0),
        paymentMethod: String(rp.payment_method || 'CASH').toLowerCase(),
        status: revRow ? 'reversed' : parseFloat(rp.amount_paid || 0) < 0 ? 'reversal' : 'completed',
      },
      loan: {
        id: rp.loan_id,
        loanNumber: rp.loan_number,
        type: rp.product_name || rp.product_code || 'Loan Facility',
        principalBalance: parseFloat(rp.balance_amount || 0),
      },
      member: {
        id: rp.member_id,
        name: `${rp.first_name || ''} ${rp.last_name || ''}`.trim(),
        memberNumber: rp.member_number,
      },
      teller: { name: 'SACCO Cashier / System' },
      organization: {
        name: rp.org_name || 'Imara SACCO',
        phone: rp.org_phone || '',
        email: rp.org_email || '',
        address: rp.org_address || '',
      },
      branch: {
        name: rp.branch_name || 'Head Office',
        code: rp.branch_code || 'HQ',
      },
    };
  }

  async getArrearsReport(organizationId, { branchId = null, minDaysOverdue = 1 } = {}) {
    await ensureGovernanceTables();
    await this._syncOverdueSchedulesForOrg(organizationId);

    const params = [organizationId];
    let branchFilter = '';
    if (branchId) {
      branchFilter = 'AND m.branch_id = ?';
      params.push(branchId);
    }

    const rows = await safeQuery(
      `SELECT l.id, l.loan_number, l.principal_amount, l.total_repayable, l.balance_amount, l.status, l.disbursed_at, l.maturity_date,
              m.id AS member_id, m.member_number, m.first_name, m.last_name,
              COALESCE((SELECT contact_value FROM member_contacts mc WHERE mc.member_id = m.id AND mc.contact_type = 'PRIMARY_PHONE' LIMIT 1), '') AS phone,
              COUNT(CASE WHEN ls.status IN ('OVERDUE','PENDING','PARTIAL') AND ls.due_date < CURDATE() THEN 1 END) AS overdue_installments,
              COALESCE(SUM(CASE WHEN ls.status IN ('OVERDUE','PENDING','PARTIAL') AND ls.due_date < CURDATE() THEN GREATEST(0, ls.total_due - ls.paid_amount) ELSE 0 END), 0) AS overdue_amount,
              MIN(CASE WHEN ls.status IN ('OVERDUE','PENDING','PARTIAL') AND ls.due_date < CURDATE() THEN ls.due_date END) AS oldest_overdue_date,
              COALESCE(DATEDIFF(CURDATE(), MIN(CASE WHEN ls.status IN ('OVERDUE','PENDING','PARTIAL') AND ls.due_date < CURDATE() THEN ls.due_date END)), 0) AS days_past_due,
              COALESCE((SELECT SUM(lp2.penalty_amount) FROM loan_penalties lp2 WHERE lp2.loan_id = l.id AND lp2.status = 'PENDING'), 0) AS pending_penalties,
              (SELECT lf.outcome FROM loan_followups lf WHERE lf.loan_id = l.id ORDER BY lf.created_at DESC LIMIT 1) AS latest_followup_outcome,
              (SELECT lf.created_at FROM loan_followups lf WHERE lf.loan_id = l.id ORDER BY lf.created_at DESC LIMIT 1) AS last_followup_at
       FROM loans l
       JOIN members m ON m.id = l.member_id
       LEFT JOIN loan_schedules ls ON ls.loan_id = l.id
       WHERE m.organization_id = ?
         AND l.status IN ('ACTIVE','RESTRUCTURED','DEFAULTED')
         AND l.balance_amount > 0
         ${branchFilter}
       GROUP BY l.id
       HAVING days_past_due >= ? OR l.status = 'DEFAULTED'
       ORDER BY days_past_due DESC, overdue_amount DESC`,
      [...params, Math.max(0, parseInt(minDaysOverdue, 10) || 1)]
    );

    const bucketOf = (dpd) => {
      if (dpd > 180) return 'Loss (> 180 days)';
      if (dpd > 90) return 'Doubtful (91 - 180 days)';
      if (dpd > 30) return 'Substandard (31 - 90 days)';
      if (dpd >= 1) return 'Watch (1 - 30 days)';
      return 'Defaulted';
    };

    const items = rows.map((r) => {
      const dpd = Math.max(0, parseInt(r.days_past_due || 0, 10));
      return {
        loanId: r.id,
        loanNumber: r.loan_number,
        memberId: r.member_id,
        memberNumber: r.member_number,
        memberName: `${r.first_name || ''} ${r.last_name || ''}`.trim(),
        phone: r.phone || '',
        principalAmount: parseFloat(r.principal_amount || 0),
        balanceAmount: parseFloat(r.balance_amount || 0),
        overdueInstallments: Number(r.overdue_installments || 0),
        overdueAmount: formatAmount(r.overdue_amount || 0),
        pendingPenalties: formatAmount(r.pending_penalties || 0),
        oldestOverdueDate: r.oldest_overdue_date || null,
        daysPastDue: dpd,
        riskBucket: bucketOf(dpd),
        status: normStatus(r.status),
        lastFollowupAt: r.last_followup_at || null,
        latestFollowupOutcome: r.latest_followup_outcome || null,
      };
    });

    return {
      summary: {
        totalArrearsLoans: items.length,
        totalOverdueAmount: formatAmount(items.reduce((s, x) => s + x.overdueAmount, 0)),
        totalAtRiskBalance: formatAmount(items.reduce((s, x) => s + x.balanceAmount, 0)),
        totalPendingPenalties: formatAmount(items.reduce((s, x) => s + x.pendingPenalties, 0)),
      },
      items,
    };
  }

  async getLoanStatement(id, organizationId) {
    const detail = await this.getById(id, organizationId);
    const { schedule } = await this.getSchedule(id, organizationId);
    const loanId = detail.loanId || detail.id;

    const [penalties, orgRows] = await Promise.all([
      detail.loanId
        ? safeQuery(`SELECT * FROM loan_penalties WHERE loan_id = ? ORDER BY assessed_at ASC`, [loanId])
        : [],
      safeQuery(`SELECT name, code, phone, email, address FROM organizations WHERE id = ? LIMIT 1`, [organizationId]),
    ]);

    const revRefSet = new Set(
      (detail.repayments || [])
        .map((r) => String(r.reference || ''))
        .filter((ref) => ref.startsWith('REV-'))
        .map((ref) => ref.slice(4))
    );
    const entries = [];

    if (detail.disbursedAt || detail.loanId) {
      entries.push({
        date: detail.disbursedAt || detail.createdAt,
        reference: detail.loanNumber,
        type: 'DISBURSEMENT',
        description: `Loan Principal & Scheduled Interest (${detail.interestRate}% · ${detail.termMonths} months)`,
        debit: formatAmount(detail.totalRepayable),
        credit: 0,
      });
    }

    for (const p of penalties) {
      entries.push({
        date: p.assessed_at,
        reference: `PEN-${String(p.id).slice(0, 8).toUpperCase()}`,
        type: 'PENALTY',
        description: p.reason || 'Late payment penalty',
        debit: formatAmount(p.penalty_amount),
        credit: 0,
      });
    }

    const repaymentsChron = [...(detail.repayments || [])].reverse();
    for (const rp of repaymentsChron) {
      const amt = parseFloat(rp.amountPaid || 0);
      const isReversal = amt < 0 || String(rp.reference || '').startsWith('REV-');
      entries.push({
        id: rp.id,
        date: rp.paymentDate,
        reference: rp.reference,
        type: isReversal ? 'REVERSAL' : 'REPAYMENT',
        description: isReversal
          ? `Reversal entry (${rp.paymentMethod.toUpperCase()})`
          : `Repayment via ${rp.paymentMethod.toUpperCase()} (Prin: ${formatAmount(rp.principalPaid)} / Int: ${formatAmount(rp.interestPaid)}${rp.penaltyPaid > 0 ? ` / Pen: ${formatAmount(rp.penaltyPaid)}` : ''})`,
        debit: amt < 0 ? Math.abs(amt) : 0,
        credit: amt > 0 ? amt : 0,
        isReversed: revRefSet.has(String(rp.reference || '')),
      });
    }

    entries.sort((a, b) => new Date(a.date) - new Date(b.date));
    let runningBalance = 0;
    const ledger = entries.map((e) => {
      runningBalance = formatAmount(runningBalance + e.debit - e.credit);
      return { ...e, runningBalance };
    });

    const isCleared = detail.rawStatus === 'PAID_OFF' || (detail.loanId && detail.principalBalance <= 0.01);
    const releasedCount = (detail.guarantors || []).filter((g) => g.status === 'released').length;

    return {
      organization: orgRows[0] || { name: 'Imara SACCO' },
      loan: detail,
      schedule,
      ledger,
      penalties: penalties.map((p) => ({
        id: p.id,
        amount: formatAmount(p.penalty_amount),
        reason: p.reason,
        status: p.status,
        assessedAt: p.assessed_at,
      })),
      totals: {
        totalDisbursed: formatAmount(detail.principalAmount),
        totalInterestCharged: formatAmount(detail.totalInterest),
        totalPenaltiesAssessed: formatAmount(penalties.reduce((s, p) => s + parseFloat(p.penalty_amount || 0), 0)),
        totalPrincipalPaid: formatAmount((detail.repayments || []).reduce((s, r) => s + parseFloat(r.principalPaid || 0), 0)),
        totalInterestPaid: formatAmount((detail.repayments || []).reduce((s, r) => s + parseFloat(r.interestPaid || 0), 0)),
        totalPenaltyPaid: formatAmount((detail.repayments || []).reduce((s, r) => s + parseFloat(r.penaltyPaid || 0), 0)),
        totalRepaid: formatAmount((detail.repayments || []).reduce((s, r) => s + parseFloat(r.amountPaid || 0), 0)),
        closingBalance: formatAmount(detail.principalBalance),
      },
      clearance: {
        isCleared,
        clearanceCertificateNo: isCleared ? `CLR-${detail.loanNumber}` : null,
        clearedDate: isCleared ? (repaymentsChron[repaymentsChron.length - 1]?.paymentDate || detail.createdAt) : null,
        releasedGuarantorsCount: releasedCount,
      },
    };
  }

  async getSchedule(id, organizationId) {
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    const record = formatUnifiedRecord(application, loan, null);
    if (!loan) {
      // Return projected schedule for pending/approved application
      const schedule = [];
      let rem = record.principalAmount;
      for (let i = 1; i <= record.termMonths; i++) {
        const d = new Date();
        d.setMonth(d.getMonth() + i);
        const intDue = record.interestMethod === 'reducing_balance'
          ? formatAmount(rem * (record.interestRate / 100 / 12))
          : formatAmount(record.totalInterest / record.termMonths);
        const prinDue = record.interestMethod === 'reducing_balance'
          ? formatAmount(Math.min(record.monthlyInstallment - intDue, rem))
          : formatAmount(record.principalAmount / record.termMonths);
        rem = Math.max(0, formatAmount(rem - prinDue));
        schedule.push({
          installmentNumber: i,
          dueDate: d.toISOString().split('T')[0],
          dueAmount: formatAmount(prinDue + intDue),
          principalDue: prinDue,
          interestDue: intDue,
          amountPaid: 0,
          status: 'projected',
        });
      }
      return { loan: record, schedule };
    }

    const rows = await safeQuery(`SELECT * FROM loan_schedules WHERE loan_id = ? ORDER BY installment_number ASC`, [loan.id]);
    return {
      loan: record,
      schedule: rows.map((r) => ({
        id: r.id,
        installmentNumber: r.installment_number,
        dueDate: r.due_date,
        dueAmount: parseFloat(r.total_due),
        principalDue: parseFloat(r.principal_due),
        interestDue: parseFloat(r.interest_due),
        amountPaid: parseFloat(r.paid_amount),
        status: String(r.status || 'PENDING').toLowerCase(),
      })),
    };
  }

  async addGuarantor(id, organizationId, { memberId = null, memberNumber = null, amountGuaranteed }) {
    await ensureGovernanceTables();
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    if (!loan && !application) throw new NotFoundError('Loan or loan application not found.');
    const borrowerMemberId = loan?.member_id || application?.member_id;
    const targetLoanId = loan?.id || application?.id;

    const check = await this._resolveAndValidateGuarantor(
      organizationId,
      borrowerMemberId,
      { memberId, memberNumber, amountGuaranteed },
      { targetLoanId, checkLoanExisting: true }
    );
    if (!check.found) throw new NotFoundError(check.reason);
    if (!check.eligible) throw new AppError(check.reason, 400);

    const resolvedMemberId = check.id;
    const gId = crypto.randomUUID();
    if (loan) {
      await sequelize.query(
        `INSERT INTO loan_guarantors (id, loan_id, guarantor_member_id, guaranteed_amount, status, created_at)
         VALUES (?, ?, ?, ?, 'PENDING', NOW())`,
        { replacements: [gId, targetLoanId, resolvedMemberId, parseFloat(amountGuaranteed)] }
      );
    } else {
      await sequelize.query(
        `INSERT INTO staged_loan_guarantors (id, organization_id, application_id, guarantor_member_id, guaranteed_amount, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'PENDING', NOW())`,
        { replacements: [gId, organizationId, targetLoanId, resolvedMemberId, parseFloat(amountGuaranteed)] }
      );
    }

    const loanRef = loan?.loan_number || application?.application_number || 'Loan Request';
    notificationService.create({
      organizationId,
      memberId: resolvedMemberId,
      type: 'loan',
      title: 'Guarantor Invitation Received',
      message: `You were nominated to guarantee KES ${parseFloat(amountGuaranteed).toLocaleString()} for ${loanRef}. Review and accept or decline in your Member Portal.`,
      channels: ['in_app'],
    }).catch(() => {});

    const [firstName = '', ...restNames] = (check.fullName || '').split(' ');
    return {
      id: gId,
      loanId: targetLoanId,
      memberId: resolvedMemberId,
      amountGuaranteed: parseFloat(amountGuaranteed),
      status: 'pending',
      respondedAt: null,
      guarantor: { id: resolvedMemberId, firstName, lastName: restNames.join(' '), memberNumber: check.memberNumber },
    };
  }

  async listGuarantors(organizationId, query = {}) {
    await ensureGovernanceTables();
    const { page, limit } = getPagination(query);
    const liveRows = await safeQuery(
      `SELECT g.id, g.loan_id AS loanId, g.guarantor_member_id AS memberId, g.guaranteed_amount AS amountGuaranteed,
              g.status, g.responded_at, g.created_at,
              gm.first_name AS gf, gm.last_name AS gl, gm.member_number AS gnum,
              l.loan_number AS loanNumber, l.principal_amount AS principalAmount, l.status AS loanStatus,
              bm.first_name AS bf, bm.last_name AS bl, bm.member_number AS bnum,
              'LIVE' AS sourceTable
       FROM loan_guarantors g
       JOIN loans l ON l.id = g.loan_id
       JOIN members gm ON gm.id = g.guarantor_member_id
       JOIN members bm ON bm.id = l.member_id
       WHERE bm.organization_id = ?
       ORDER BY g.created_at DESC`,
      [organizationId]
    );

    const stagedRows = await safeQuery(
      `SELECT g.id, g.application_id AS loanId, g.guarantor_member_id AS memberId, g.guaranteed_amount AS amountGuaranteed,
              g.status, g.responded_at, g.created_at,
              gm.first_name AS gf, gm.last_name AS gl, gm.member_number AS gnum,
              a.application_number AS loanNumber, a.applied_amount AS principalAmount, a.status AS loanStatus,
              bm.first_name AS bf, bm.last_name AS bl, bm.member_number AS bnum,
              'STAGED' AS sourceTable
       FROM staged_loan_guarantors g
       JOIN loan_applications a ON a.id = g.application_id
       JOIN members gm ON gm.id = g.guarantor_member_id
       JOIN members bm ON bm.id = a.member_id
       WHERE g.organization_id = ? AND a.status != 'DISBURSED'
       ORDER BY g.created_at DESC`,
      [organizationId]
    );

    let combined = [...stagedRows, ...liveRows].map((r) => ({
      id: r.id,
      loanId: r.loanId,
      memberId: r.memberId,
      amountGuaranteed: parseFloat(r.amountGuaranteed || 0),
      remainingLiability: parseFloat(r.amountGuaranteed || 0),
      status: String(r.status || 'PENDING').toLowerCase() === 'rejected' ? 'declined' : String(r.status || 'PENDING').toLowerCase(),
      respondedAt: r.responded_at || null,
      createdAt: r.created_at,
      guarantor: { id: r.memberId, firstName: r.gf, lastName: r.gl, memberNumber: r.gnum },
      loan: {
        id: r.loanId,
        loanNumber: r.loanNumber,
        principalAmount: parseFloat(r.principalAmount || 0),
        status: normStatus(r.loanStatus),
        member: { firstName: r.bf, lastName: r.bl, memberNumber: r.bnum },
      },
    }));

    if (query.memberId) combined = combined.filter((x) => x.memberId === query.memberId);
    if (query.loanId) combined = combined.filter((x) => x.loanId === query.loanId);
    if (query.status) combined = combined.filter((x) => x.status === String(query.status).toLowerCase());

    const total = combined.length;
    const paged = combined.slice((page - 1) * limit, page * limit);
    return { guarantors: paged, total, page, limit };
  }

  async respondGuarantor(guarantorId, organizationId, memberId, decision) {
    await ensureGovernanceTables();
    const newDbStatus = decision === 'ACCEPTED' ? 'ACCEPTED' : 'REJECTED';
    const responseLabel = decision === 'ACCEPTED' ? 'accepted' : 'declined';
    const [live] = await safeQuery(
      `SELECT g.*, l.member_id AS borrower_member_id, l.loan_number AS ref_no
       FROM loan_guarantors g JOIN loans l ON l.id = g.loan_id WHERE g.id = ? LIMIT 1`,
      [guarantorId]
    );
    if (live) {
      if (live.guarantor_member_id !== memberId) throw new ForbiddenError('You may only respond to your own guarantor invitations.');
      if (String(live.status || '').toUpperCase() !== 'PENDING') {
        throw new AppError(`Guarantor request was already ${String(live.status).toLowerCase()}.`, 400);
      }
      await sequelize.query(
        `UPDATE loan_guarantors SET status = ?, responded_at = NOW() WHERE id = ?`,
        { replacements: [newDbStatus, guarantorId] }
      );
      notificationService.create({
        organizationId,
        memberId: live.borrower_member_id,
        type: 'loan',
        title: `Guarantor Request ${decision === 'ACCEPTED' ? 'Accepted' : 'Declined'}`,
        message: `A nominated guarantor has ${responseLabel} your guarantee request for loan ${live.ref_no}.`,
        channels: ['in_app'],
      }).catch(() => {});
      return { id: guarantorId, status: responseLabel, respondedAt: new Date().toISOString() };
    }
    const [staged] = await safeQuery(
      `SELECT sg.*, a.member_id AS borrower_member_id, a.application_number AS ref_no
       FROM staged_loan_guarantors sg JOIN loan_applications a ON a.id = sg.application_id
       WHERE sg.id = ? AND sg.organization_id = ? LIMIT 1`,
      [guarantorId, organizationId]
    );
    if (!staged) throw new NotFoundError('Guarantor invitation not found.');
    if (staged.guarantor_member_id !== memberId) throw new ForbiddenError('You may only respond to your own guarantor invitations.');
    if (String(staged.status || '').toUpperCase() !== 'PENDING') {
      throw new AppError(`Guarantor request was already ${String(staged.status).toLowerCase()}.`, 400);
    }
    await sequelize.query(
      `UPDATE staged_loan_guarantors SET status = ?, responded_at = NOW() WHERE id = ?`,
      { replacements: [newDbStatus, guarantorId] }
    );
    notificationService.create({
      organizationId,
      memberId: staged.borrower_member_id,
      type: 'loan',
      title: `Guarantor Request ${decision === 'ACCEPTED' ? 'Accepted' : 'Declined'}`,
      message: `A nominated guarantor has ${responseLabel} your guarantee request for loan application ${staged.ref_no}.`,
      channels: ['in_app'],
    }).catch(() => {});
    return { id: guarantorId, status: responseLabel, respondedAt: new Date().toISOString() };
  }

  async releaseGuarantor(guarantorId, organizationId) {
    await sequelize.query(`UPDATE loan_guarantors SET status = 'RELEASED' WHERE id = ?`, { replacements: [guarantorId] });
    await sequelize.query(`UPDATE staged_loan_guarantors SET status = 'RELEASED' WHERE id = ? AND organization_id = ?`, { replacements: [guarantorId, organizationId] });
    return { id: guarantorId, status: 'released' };
  }

  async getGuarantorLiability(memberId, organizationId) {
    const { guarantors } = await this.listGuarantors(organizationId, { memberId, limit: 100 });
    const active = guarantors.filter((g) => ['pending', 'accepted'].includes(g.status));
    const totalAmountGuaranteed = active.reduce((s, g) => s + g.amountGuaranteed, 0);
    return {
      guarantors: active,
      summary: {
        totalLoansGuaranteed: active.length,
        totalAmountGuaranteed: formatAmount(totalAmountGuaranteed),
        totalRemainingLiability: formatAmount(totalAmountGuaranteed),
      },
    };
  }

  async listCollateral(id, organizationId) {
    await ensureGovernanceTables();
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    const live = loan ? await safeQuery(`SELECT * FROM loan_collateral WHERE loan_id = ? ORDER BY created_at DESC`, [loan.id]) : [];
    const staged = application ? await safeQuery(`SELECT * FROM staged_loan_collateral WHERE application_id = ? ORDER BY created_at DESC`, [application.id]) : [];
    const rows = live.length > 0 ? live : staged;
    return rows.map((c) => ({
      id: c.id,
      assetType: c.asset_type,
      assetName: c.asset_name,
      estimatedValue: parseFloat(c.estimated_value || 0),
      documentReference: c.document_reference || '',
      status: c.status,
      createdAt: c.created_at,
    }));
  }

  async addCollateral(id, organizationId, userId, data) {
    await ensureGovernanceTables();
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    const colId = crypto.randomUUID();
    if (loan) {
      await sequelize.query(
        `INSERT INTO loan_collateral (id, loan_id, asset_type, asset_name, estimated_value, document_reference, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'PLEDGED', NOW())`,
        { replacements: [colId, loan.id, data.assetType, data.assetName, parseFloat(data.estimatedValue), data.documentReference || null] }
      );
    } else if (application) {
      await sequelize.query(
        `INSERT INTO staged_loan_collateral (id, organization_id, application_id, asset_type, asset_name, estimated_value, document_reference, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'PLEDGED', NOW())`,
        { replacements: [colId, organizationId, application.id, data.assetType, data.assetName, parseFloat(data.estimatedValue), data.documentReference || null] }
      );
    }
    await writeAudit(userId, 'COLLATERAL_ADDED', 'loan_collateral', colId, null, { loanId: loan?.id || application?.id, assetName: data.assetName });
    return { id: colId, ...data, status: 'PLEDGED' };
  }

  async listFollowups(id, organizationId) {
    await ensureGovernanceTables();
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    const ids = [loan?.id, application?.id].filter(Boolean);
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    return safeQuery(
      `SELECT * FROM loan_followups WHERE loan_id IN (${placeholders}) AND organization_id = ? ORDER BY created_at DESC`,
      [...ids, organizationId]
    );
  }

  async addFollowup(id, organizationId, officerUser, data) {
    await ensureGovernanceTables();
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    const targetId = loan?.id || application?.id;
    const memberId = loan?.member_id || application?.member_id;
    const fId = crypto.randomUUID();
    const officerName = `${officerUser.firstName || ''} ${officerUser.lastName || ''}`.trim() || officerUser.email;

    await sequelize.query(
      `INSERT INTO loan_followups (id, organization_id, loan_id, member_id, officer_id, officer_name, activity_type, outcome, next_follow_up_date, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      {
        replacements: [
          fId,
          organizationId,
          targetId,
          memberId,
          officerUser.id,
          officerName,
          data.activityType || 'CALL',
          data.outcome || null,
          data.nextFollowUpDate || null,
          data.notes,
        ],
      }
    );
    await writeAudit(officerUser.id, 'LOAN_FOLLOWUP', 'loan_followups', fId, null, { loanId: targetId, activityType: data.activityType });
    return { id: fId, loanId: targetId, ...data, officerName };
  }

  async recommendRestructure(id, organizationId, officerUser, { newTermMonths, newInterestRate, reason }) {
    await ensureGovernanceTables();
    const { loan } = await resolveLoanOrApp(id, organizationId);
    if (!loan || !['ACTIVE', 'DEFAULTED', 'RESTRUCTURED'].includes(loan.status)) {
      throw new AppError('Only active or defaulted disbursed loans can be recommended for restructuring.', 400);
    }

    const req = await approvalService.createRequest({
      organizationId,
      branchId: loan.branch_id || null,
      requestType: REQUEST_TYPES.LOAN_RESTRUCTURE,
      entityId: loan.id,
      referenceNo: loan.loan_number,
      amount: parseFloat(loan.balance_amount || 0),
      title: `Loan Restructure Request: ${loan.loan_number}`,
      reason,
      maker: officerUser,
      metadata: {
        previousDurationMonths: loan.duration_months,
        newDurationMonths: parseInt(newTermMonths, 10),
        previousInterestRate: parseFloat(loan.interest_rate),
        newInterestRate: newInterestRate !== undefined ? parseFloat(newInterestRate) : parseFloat(loan.interest_rate),
      },
    });
    await writeAudit(officerUser.id, 'LOAN_RESTRUCTURE_RECOMMENDED', 'loans', loan.id, null, { approvalRequestId: req.id, newTermMonths });
    return { approvalRequest: req, requiresApproval: true };
  }

  async getStats(organizationId) {
    const [pending, underReview, approved, active, paidOff, defaulted] = await Promise.all([
      safeScalar(`SELECT COUNT(*) AS total FROM loan_applications a JOIN members m ON m.id = a.member_id WHERE m.organization_id = ? AND a.status IN ('DRAFT','SUBMITTED')`, [organizationId]),
      safeScalar(`SELECT COUNT(*) AS total FROM loan_applications a JOIN members m ON m.id = a.member_id WHERE m.organization_id = ? AND a.status = 'VERIFIED'`, [organizationId]),
      safeScalar(`SELECT COUNT(*) AS total FROM loan_applications a JOIN members m ON m.id = a.member_id WHERE m.organization_id = ? AND a.status = 'APPROVED'`, [organizationId]),
      safeScalar(`SELECT COUNT(*) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.status IN ('ACTIVE','RESTRUCTURED')`, [organizationId]),
      safeScalar(`SELECT COUNT(*) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.status = 'PAID_OFF'`, [organizationId]),
      safeScalar(`SELECT COUNT(*) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.status = 'DEFAULTED'`, [organizationId]),
    ]);
    const totalOutstanding = await safeScalar(
      `SELECT COALESCE(SUM(l.balance_amount), 0) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.status IN ('ACTIVE','DEFAULTED','RESTRUCTURED')`,
      [organizationId]
    );
    return {
      total: pending + underReview + approved + active + paidOff + defaulted,
      pending: pending + underReview,
      approved,
      disbursed: active,
      completed: paidOff,
      defaulted,
      totalOutstanding,
    };
  }

  async getLoanSummary(id, organizationId) {
    const detail = await this.getById(id, organizationId);
    const { schedule } = await this.getSchedule(id, organizationId);
    const today = new Date();
    const penaltiesPending = detail.loanId
      ? await safeScalar(
          `SELECT COALESCE(SUM(penalty_amount), 0) AS total FROM loan_penalties WHERE loan_id = ? AND status = 'PENDING'`,
          [detail.loanId]
        )
      : 0;

    const unpaid = schedule
      .filter((s) => s.status !== 'paid')
      .map((s) => {
        const remaining = Math.max(0, formatAmount((s.dueAmount || 0) - (s.amountPaid || 0)));
        const dueDt = new Date(s.dueDate);
        const isOverdue = !Number.isNaN(dueDt.getTime()) && dueDt < today && remaining > 0;
        const daysOverdue = isOverdue ? Math.max(1, Math.floor((today - dueDt) / (1000 * 60 * 60 * 24))) : 0;
        return { ...s, remaining, isOverdue, daysOverdue };
      });

    const next = unpaid[0] || null;
    const revRefSet = new Set(
      (detail.repayments || [])
        .map((r) => String(r.reference || ''))
        .filter((ref) => ref.startsWith('REV-'))
        .map((ref) => ref.slice(4))
    );

    return {
      loan: {
        ...detail,
        penaltiesBalance: formatAmount(penaltiesPending),
        totalOutstanding: formatAmount(detail.principalBalance || 0),
      },
      member: {
        id: detail.memberId,
        name: `${detail.member.firstName} ${detail.member.lastName}`,
        memberNumber: detail.member.memberNumber,
      },
      nextPayment: next
        ? {
            ...next,
            penaltyDue: formatAmount(penaltiesPending),
          }
        : null,
      unpaidInstallments: unpaid,
      recentPayments: detail.repayments.slice(0, 10).map((rp) => ({
        ...rp,
        isReversed: revRefSet.has(String(rp.reference || '')),
      })),
    };
  }

  // ─── Per-Product Loan Document Checklist & Uploads ─────────────────
  async _seedChecklistIfNeeded(application, organizationId, transaction = null) {
    await ensureGovernanceTables();
    if (!application?.id) return;
    const [[existingRow]] = await sequelize.query(
      `SELECT COUNT(*) AS val FROM loan_application_documents WHERE application_id = ?`,
      { replacements: [application.id], ...(transaction ? { transaction } : {}) }
    );
    const existingCount = Number(existingRow?.val || 0);
    if (existingCount > 0) return;

    const checklist = getProductDocumentChecklist({
      code: application.product_code,
      name: application.product_name,
      required_documents: application.product_required_documents,
    });

    for (const item of checklist) {
      await sequelize.query(
        `INSERT INTO loan_application_documents (
           id, organization_id, application_id, document_type, document_label, is_required, status, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, 'MISSING', NOW())`,
        {
          replacements: [
            crypto.randomUUID(),
            organizationId,
            application.id,
            item.type,
            item.label,
            item.required ? 1 : 0,
          ],
          ...(transaction ? { transaction } : {}),
        }
      );
    }
  }

  async listDocuments(id, organizationId) {
    await ensureGovernanceTables();
    const { loan, application } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application record not found.', 404);

    await this._seedChecklistIfNeeded(application, organizationId);

    const rows = await safeQuery(
      `SELECT * FROM loan_application_documents
       WHERE application_id = ? AND organization_id = ?
       ORDER BY is_required DESC, created_at ASC`,
      [application.id, organizationId]
    );

    const docCheck = checkIdentityVerificationReady(rows);
    const missingCount = docCheck.hasVerificationUpload
      ? rows.filter((d) => d.is_required && !IDENTITY_DOC_TYPES.includes(String(d.document_type || '').toUpperCase()) && d.status === 'MISSING').length
      : rows.filter((d) => d.is_required && d.status === 'MISSING').length;

    const summary = {
      total: rows.length,
      required: rows.filter((d) => !!d.is_required).length,
      complete: rows.filter((d) => d.status === 'COMPLETE').length,
      uploaded: rows.filter((d) => d.status === 'UPLOADED').length,
      missing: missingCount,
      returned: rows.filter((d) => d.status === 'RETURNED_FOR_CORRECTION').length,
      identitySatisfied: docCheck.hasVerificationUpload,
    };

    return {
      applicationId: application.id,
      loanId: loan?.id || null,
      memberId: application.member_id,
      loanNumber: loan?.loan_number || application.application_number,
      productName: application.product_name || 'Loan Product',
      intakeChannel: application.intake_channel || 'STAFF_ASSISTED',
      summary,
      documents: rows.map((d) => ({
        id: d.id,
        applicationId: d.application_id,
        documentType: d.document_type,
        documentLabel: d.document_label,
        isRequired: !!d.is_required,
        status: d.status,
        fileName: d.file_name || null,
        mimeType: d.mime_type || null,
        fileSize: d.file_size || null,
        notes: d.notes || null,
        returnReason: d.return_reason || null,
        uploadedAt: d.uploaded_at || null,
        reviewedAt: d.reviewed_at || null,
        hasFile: !!d.stored_filename,
      })),
    };
  }

  async uploadDocument(id, organizationId, uploaderUser, { file, documentId, documentType, documentLabel, notes }) {
    await ensureGovernanceTables();
    if (!file) throw new AppError('Please attach a PDF, JPG, or PNG file.', 400);

    const { application } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application record not found.', 404);
    await this._seedChecklistIfNeeded(application, organizationId);

    const uploaderId = typeof uploaderUser === 'string' ? uploaderUser : uploaderUser?.id;
    let targetDoc = null;
    if (documentId) {
      const rows = await safeQuery(
        `SELECT * FROM loan_application_documents WHERE id = ? AND application_id = ? LIMIT 1`,
        [documentId, application.id]
      );
      targetDoc = rows[0] || null;
    } else if (documentType && String(documentType).toUpperCase() !== 'SUPPORTING_DOC') {
      const upperType = String(documentType).toUpperCase();
      const rows = await safeQuery(
        `SELECT * FROM loan_application_documents WHERE application_id = ? AND UPPER(document_type) = UPPER(?) LIMIT 1`,
        [application.id, upperType]
      );
      targetDoc = rows[0] || null;
      if (!targetDoc && IDENTITY_DOC_TYPES.includes(upperType)) {
        const openIdentityRows = await safeQuery(
          `SELECT * FROM loan_application_documents WHERE application_id = ? AND UPPER(document_type) = 'IDENTITY_DOC' AND status = 'MISSING' LIMIT 1`,
          [application.id]
        );
        targetDoc = openIdentityRows[0] || null;
      }
    }

    let docId = targetDoc?.id || crypto.randomUUID();
    if (targetDoc) {
      const cleanUpdatedLabel = documentLabel ? String(documentLabel).trim().slice(0, 150) : null;
      await sequelize.query(
        `UPDATE loan_application_documents
         SET status = 'UPLOADED',
             document_label = COALESCE(?, document_label),
             file_name = ?, stored_filename = ?, mime_type = ?, file_size = ?,
             notes = COALESCE(?, notes), return_reason = NULL, uploaded_by = ?, uploaded_at = NOW()
         WHERE id = ?`,
        {
          replacements: [
            cleanUpdatedLabel,
            file.originalname,
            file.filename,
            file.mimetype,
            file.size,
            notes || null,
            uploaderId || null,
            docId,
          ],
        }
      );
    } else {
      const cleanType = String(documentType || 'SUPPORTING_DOC').toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      const cleanLabel = documentLabel || documentType || 'Additional Supporting Document';
      await sequelize.query(
        `INSERT INTO loan_application_documents (
           id, organization_id, application_id, document_type, document_label, is_required,
           status, file_name, stored_filename, mime_type, file_size, notes, uploaded_by, uploaded_at, created_at
         ) VALUES (?, ?, ?, ?, ?, 0, 'UPLOADED', ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
        {
          replacements: [
            docId,
            organizationId,
            application.id,
            cleanType,
            cleanLabel,
            file.originalname,
            file.filename,
            file.mimetype,
            file.size,
            notes || null,
            uploaderId || null,
          ],
        }
      );
    }

    await writeAudit(uploaderId, 'LOAN_DOCUMENT_UPLOADED', 'loan_application_documents', docId, null, {
      applicationId: application.id,
      fileName: file.originalname,
      documentType: targetDoc?.document_type || documentType || 'SUPPORTING_DOC',
    });

    const [saved] = await safeQuery(`SELECT * FROM loan_application_documents WHERE id = ? LIMIT 1`, [docId]);
    return {
      id: saved.id,
      applicationId: saved.application_id,
      documentType: saved.document_type,
      documentLabel: saved.document_label,
      isRequired: !!saved.is_required,
      status: saved.status,
      fileName: saved.file_name,
      hasFile: !!saved.stored_filename,
      uploadedAt: saved.uploaded_at,
    };
  }

  async updateApplicantDetails(id, organizationId, user, payload) {
    await ensureGovernanceTables();
    const { application, loan } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application record not found.', 404);
    if (loan || !['DRAFT', 'SUBMITTED', 'VERIFIED', 'APPROVED'].includes(application.status)) {
      throw new AppError(`Cannot modify applicant details for loan with status ${application.status}.`, 400);
    }

    const existing = parseApplicantDetails(application.applicant_details) || {};
    const merged = {
      ...existing,
      ...payload,
      monthlyIncome: payload.monthlyIncome !== undefined && payload.monthlyIncome !== '' && payload.monthlyIncome !== null
        ? parseFloat(payload.monthlyIncome)
        : (existing.monthlyIncome ?? null),
      memberConfirmedAt: payload.confirmAccuracy !== false ? new Date().toISOString() : (existing.memberConfirmedAt || null),
    };
    delete merged.confirmAccuracy;

    await sequelize.query(
      `UPDATE loan_applications
       SET applicant_details = ?, details_verified_by = NULL, details_verified_at = NULL
       WHERE id = ?`,
      { replacements: [JSON.stringify(merged), application.id] }
    );

    const actorId = typeof user === 'string' ? user : user?.id;
    await writeAudit(actorId, 'LOAN_APPLICANT_DETAILS_UPDATED', 'loan_applications', application.id, null, {
      memberConfirmedAt: merged.memberConfirmedAt,
    });

    return this.getById(application.id, organizationId);
  }

  async verifyApplicantDetails(id, organizationId, staffUser, { verified = true, approveUploadedDocs = true, notes = '' }) {
    await ensureGovernanceTables();
    const { application, loan } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application record not found.', 404);
    if (loan || !['DRAFT', 'SUBMITTED', 'VERIFIED', 'APPROVED'].includes(application.status)) {
      throw new AppError(`Cannot verify details for loan with status ${application.status}.`, 400);
    }

    await this._seedChecklistIfNeeded(application, organizationId);
    const staffId = typeof staffUser === 'string' ? staffUser : staffUser?.id;

    if (verified) {
      const docs = await safeQuery(
        `SELECT id, document_type, document_label, is_required, status, stored_filename FROM loan_application_documents WHERE application_id = ?`,
        [application.id]
      );
      const docCheck = checkIdentityVerificationReady(docs);
      if (docCheck.returned.length > 0) {
        throw new AppError(
          `Returned document(s) must be re-uploaded before verification: ${docCheck.returned.map((d) => d.document_label).join(', ')}`,
          400
        );
      }
      if (!docCheck.hasVerificationUpload) {
        throw new AppError(
          'Cannot verify application until the member uploads their National ID card or KRA PIN form.',
          400
        );
      }

      if (approveUploadedDocs) {
        await sequelize.query(
          `UPDATE loan_application_documents
           SET status = 'COMPLETE', reviewed_by = ?, reviewed_at = NOW()
           WHERE application_id = ? AND status = 'UPLOADED'`,
          { replacements: [staffId || null, application.id] }
        );
      }

      await sequelize.query(
        `UPDATE loan_applications SET details_verified_by = ?, details_verified_at = NOW() WHERE id = ?`,
        { replacements: [staffId || null, application.id] }
      );
    } else {
      await sequelize.query(
        `UPDATE loan_applications SET details_verified_by = NULL, details_verified_at = NULL WHERE id = ?`,
        { replacements: [application.id] }
      );
    }

    await writeAudit(staffId, 'LOAN_DETAILS_VERIFIED', 'loan_applications', application.id, null, {
      verified,
      notes: notes || null,
    });

    return this.getById(application.id, organizationId);
  }

  async reviewDocument(id, docId, organizationId, reviewerUser, { status, returnReason, notes }) {
    await ensureGovernanceTables();
    const { application } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application record not found.', 404);

    const [doc] = await safeQuery(
      `SELECT * FROM loan_application_documents WHERE id = ? AND application_id = ? AND organization_id = ? LIMIT 1`,
      [docId, application.id, organizationId]
    );
    if (!doc) throw new NotFoundError('Checklist document item not found.');

    const reviewerId = typeof reviewerUser === 'string' ? reviewerUser : reviewerUser?.id;
    const cleanReason = status === 'RETURNED_FOR_CORRECTION' ? String(returnReason || '').trim() : null;

    await sequelize.query(
      `UPDATE loan_application_documents
       SET status = ?, return_reason = ?, notes = COALESCE(?, notes), reviewed_by = ?, reviewed_at = NOW()
       WHERE id = ?`,
      { replacements: [status, cleanReason, notes || null, reviewerId || null, docId] }
    );

    await writeAudit(reviewerId, 'LOAN_DOCUMENT_REVIEWED', 'loan_application_documents', docId, { status: doc.status }, {
      applicationId: application.id,
      status,
      returnReason: cleanReason,
    });

    const [updated] = await safeQuery(`SELECT * FROM loan_application_documents WHERE id = ? LIMIT 1`, [docId]);
    return {
      id: updated.id,
      applicationId: updated.application_id,
      documentType: updated.document_type,
      documentLabel: updated.document_label,
      isRequired: !!updated.is_required,
      status: updated.status,
      fileName: updated.file_name,
      returnReason: updated.return_reason,
      notes: updated.notes,
      hasFile: !!updated.stored_filename,
      reviewedAt: updated.reviewed_at,
    };
  }

  async getDocumentForDownload(id, docId, organizationId) {
    await ensureGovernanceTables();
    const { application } = await resolveLoanOrApp(id, organizationId);
    if (!application) throw new AppError('Loan application record not found.', 404);

    const [doc] = await safeQuery(
      `SELECT * FROM loan_application_documents WHERE id = ? AND application_id = ? AND organization_id = ? LIMIT 1`,
      [docId, application.id, organizationId]
    );
    if (!doc || !doc.stored_filename) {
      throw new NotFoundError('Uploaded attachment not found for this checklist item.');
    }

    const filePath = resolveContainedPath(LOAN_DOC_UPLOAD_DIR, doc.stored_filename);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundError('Attachment file is missing on server storage.');
    }

    return {
      memberId: application.member_id,
      filePath,
      fileName: doc.file_name || doc.stored_filename,
      mimeType: doc.mime_type || 'application/octet-stream',
    };
  }
}

export default new LoanSnakeService();
