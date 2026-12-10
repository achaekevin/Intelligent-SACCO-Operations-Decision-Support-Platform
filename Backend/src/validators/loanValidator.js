import Joi from 'joi';
import {
  validateKenyanNationalId,
  validateKenyanKraPin,
  validateIdentityPair,
  normalizeKenyanNationalId,
  normalizeKenyanKraPin,
} from '../utils/kenyanIdentity.js';

const kenyanNationalIdRule = Joi.string()
  .trim()
  .custom((value, helpers) => {
    const check = validateKenyanNationalId(value);
    if (!check.valid) return helpers.message(check.message);
    return check.normalized;
  })
  .label('Kenyan National ID');

const kenyanKraPinRule = Joi.string()
  .trim()
  .custom((value, helpers) => {
    const check = validateKenyanKraPin(value);
    if (!check.valid) return helpers.message(check.message);
    return check.normalized;
  })
  .label('Kenyan KRA PIN');

const applicantDetailsFields = {
  fullName: Joi.string().trim().min(2).max(150).optional().allow('', null),
  phone: Joi.string().trim().max(40).optional().allow('', null),
  email: Joi.string().trim().email().optional().allow('', null),
  nationalId: kenyanNationalIdRule.optional().allow('', null),
  kraPin: kenyanKraPinRule.optional().allow('', null),
  occupationOrBusiness: Joi.string().trim().min(2).max(150).optional().allow('', null),
  monthlyIncome: Joi.number().min(0).max(100000000).optional().allow(null, ''),
  physicalAddress: Joi.string().trim().max(255).optional().allow('', null),
  nextOfKinName: Joi.string().trim().max(150).optional().allow('', null),
  nextOfKinPhone: Joi.string().trim().max(40).optional().allow('', null),
  payoutMethod: Joi.string().valid('account_credit', 'mpesa', 'bank_transfer', 'cash').optional().allow('', null),
  mpesaPhone: Joi.string().trim().max(40).optional().allow('', null),
};

export const applyLoanSchema = Joi.object({
  memberId: Joi.string().uuid().required().label('Member'),
  loanProductId: Joi.string().uuid().required().label('Loan product'),
  principalAmount: Joi.number().positive().required().label('Amount'),
  termMonths: Joi.number().integer().min(1).max(120).required().label('Term (months)'),
  purpose: Joi.string().min(10).max(500).required().label('Loan purpose'),
  disbursementMethod: Joi.string()
    .valid('cash', 'mpesa', 'bank_transfer', 'account_credit')
    .default('account_credit'),
  nationalId: kenyanNationalIdRule.optional().allow('', null),
  kraPin: kenyanKraPinRule.optional().allow('', null),
  officerId: Joi.string().uuid().optional().allow(null),
  notes: Joi.string().max(1000).optional().allow('', null),
  intakeChannel: Joi.string().valid('STAFF_ASSISTED', 'MEMBER_PORTAL').optional().allow('', null),
  applicantDetails: Joi.object(applicantDetailsFields).optional(),
  confirmAccuracy: Joi.boolean().optional(),
}).custom((value, helpers) => {
  const id = normalizeKenyanNationalId(value.nationalId || value.applicantDetails?.nationalId || '');
  const pin = normalizeKenyanKraPin(value.kraPin || value.applicantDetails?.kraPin || '');
  if (id && pin) {
    const pairCheck = validateIdentityPair(id, pin);
    if (!pairCheck.valid) return helpers.message(pairCheck.message);
  }
  return value;
});

export const applicantDetailsSchema = Joi.object({
  ...applicantDetailsFields,
  confirmAccuracy: Joi.boolean().default(true),
});

export const verifyDetailsSchema = Joi.object({
  verified: Joi.boolean().default(true),
  approveUploadedDocs: Joi.boolean().default(true),
  notes: Joi.string().max(500).optional().allow('', null),
});

export const approveLoanSchema = Joi.object({
  notes: Joi.string().max(500).optional().allow('', null),
});

export const rejectLoanSchema = Joi.object({
  reason: Joi.string().min(10).max(500).required().label('Rejection reason'),
});

export const disburseLoanSchema = Joi.object({
  disbursementMethod: Joi.string()
    .valid('cash', 'mpesa', 'bank_transfer', 'account_credit')
    .required(),
  disbursementReference: Joi.string().max(100).optional().allow('', null),
  notes: Joi.string().max(500).optional().allow('', null),
});

export const repayLoanSchema = Joi.object({
  amount: Joi.number().positive().required().label('Repayment amount'),
  paymentMethod: Joi.string()
    .valid('cash', 'mpesa', 'bank_transfer', 'account_debit')
    .default('cash'),
  externalReference: Joi.string().max(100).optional().allow('', null),
  notes: Joi.string().max(500).optional().allow('', null),
});

export const addGuarantorSchema = Joi.object({
  memberId: Joi.string().uuid().required().label('Guarantor member'),
  amountGuaranteed: Joi.number().positive().required().label('Guaranteed amount'),
});

export const guarantorListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  memberId: Joi.string().uuid().optional(),
  loanId: Joi.string().uuid().optional(),
  status: Joi.string().valid('pending', 'accepted', 'declined', 'released').optional(),
});

export const restructureLoanSchema = Joi.object({
  newTermMonths: Joi.number().integer().min(1).max(120).required(),
  newInterestRate: Joi.number().min(0).max(100).optional(),
  reason: Joi.string().min(10).max(500).required(),
});

export const assessLoanSchema = Joi.object({
  monthlyIncome: Joi.number().min(0).required(),
  monthlyExpenses: Joi.number().min(0).default(0),
  collateralVerified: Joi.boolean().default(false),
  guarantorsVerified: Joi.boolean().default(false),
  riskRating: Joi.string().valid('LOW', 'MEDIUM', 'HIGH').default('MEDIUM'),
  recommendation: Joi.string().valid('APPROVE', 'REJECT', 'DEFER', 'RETURN').required(),
  affordabilityNotes: Joi.string().max(1000).optional().allow('', null),
});

export const collateralSchema = Joi.object({
  assetType: Joi.string().min(2).max(100).required(),
  assetName: Joi.string().min(2).max(255).required(),
  estimatedValue: Joi.number().positive().required(),
  documentReference: Joi.string().max(255).optional().allow('', null),
});

export const followupSchema = Joi.object({
  activityType: Joi.string().valid('CALL', 'VISIT', 'SMS', 'PROMISE_TO_PAY', 'RESTRUCTURE_REQUEST', 'NOTE').default('CALL'),
  outcome: Joi.string().max(120).optional().allow('', null),
  nextFollowUpDate: Joi.date().iso().optional().allow(null),
  notes: Joi.string().min(5).max(1000).required(),
});

export const reviewDocumentSchema = Joi.object({
  status: Joi.string().valid('MISSING', 'UPLOADED', 'COMPLETE', 'RETURNED_FOR_CORRECTION').required(),
  returnReason: Joi.when('status', {
    is: 'RETURNED_FOR_CORRECTION',
    then: Joi.string().min(5).max(500).required().label('Return reason'),
    otherwise: Joi.string().max(500).optional().allow('', null),
  }),
  notes: Joi.string().max(500).optional().allow('', null),
});

export const loanListQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).default(20).custom((val) => Math.min(val, 100)),
  status: Joi.string()
    .valid('pending', 'under_review', 'approved', 'rejected', 'disbursed', 'completed', 'defaulted', 'restructured', 'SUBMITTED', 'VERIFIED', 'APPROVED', 'REJECTED', 'DISBURSED', 'ACTIVE', 'PAID_OFF', 'DEFAULTED', 'RESTRUCTURED')
    .optional(),
  intakeChannel: Joi.string().valid('STAFF_ASSISTED', 'MEMBER_PORTAL').optional(),
  memberId: Joi.string().uuid().optional(),
  branchId: Joi.string().uuid().optional(),
  startDate: Joi.date().iso().optional(),
  endDate: Joi.date().iso().optional(),
  sort: Joi.string().optional(),
});
