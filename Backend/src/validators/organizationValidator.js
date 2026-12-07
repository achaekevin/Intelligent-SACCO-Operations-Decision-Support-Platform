import Joi from 'joi';

const phoneSchema = Joi.string().min(7).max(20);

export const registerOrganizationSchema = Joi.object({
  name: Joi.string().min(3).max(150).required().label('Organization name'),
  email: Joi.string().email().required().label('Organization email'),
  phone: phoneSchema.required().label('Organization phone'),
  address: Joi.string().min(2).max(500).required().label('Address'),
  registrationNumber: Joi.string().max(100).optional().allow('', null),
  taxPin: Joi.string().max(50).optional().allow('', null),
  website: Joi.string().max(255).optional().allow('', null),
  adminFirstName: Joi.string().min(2).max(100).required().label('Admin first name'),
  adminLastName: Joi.string().min(2).max(100).required().label('Admin last name'),
  adminEmail: Joi.string().email().required().label('Admin email'),
  adminPhone: phoneSchema.required().label('Admin phone'),
  adminPassword: Joi.string().min(8).max(128).required().label('Admin password'),
});

export const updateOrganizationSchema = Joi.object({
  name: Joi.string().min(3).max(150).optional(),
  email: Joi.string().email().optional(),
  phone: phoneSchema.optional(),
  address: Joi.string().max(500).optional().allow('', null),
  registrationNumber: Joi.string().max(100).optional().allow('', null),
  taxPin: Joi.string().max(50).optional().allow('', null),
  website: Joi.string().max(255).optional().allow('', null),
});

export const updateOrganizationStatusSchema = Joi.object({
  status: Joi.string().valid('active', 'suspended', 'trial', 'expired').required(),
});

export const updateOrganizationSettingsSchema = Joi.object({
  currency: Joi.string().max(10).optional(),
  timezone: Joi.string().max(64).optional(),
  interestMethod: Joi.string().valid('flat', 'reducing_balance').optional(),
  enableMpesa: Joi.boolean().optional(),
  loanApprovalLevels: Joi.number().integer().min(1).max(5).optional(),
  minSavingsBalance: Joi.number().min(0).optional(),
  maxLoanMultiplier: Joi.number().positive().max(20).optional(),
  requireGuarantors: Joi.boolean().optional(),
}).min(1);
