import Joi from 'joi';

export const approvalDecisionSchema = Joi.object({
  decision: Joi.string().valid('APPROVED', 'REJECTED', 'RETURNED', 'approved', 'rejected', 'returned').required(),
  decisionNotes: Joi.string().max(1000).optional().allow('', null),
});

export const createTicketSchema = Joi.object({
  category: Joi.string().max(50).default('GENERAL'),
  subject: Joi.string().min(3).max(200).required(),
  description: Joi.string().min(5).max(3000).required(),
  priority: Joi.string().valid('LOW', 'MEDIUM', 'HIGH', 'URGENT', 'low', 'medium', 'high', 'urgent').default('MEDIUM'),
});

export const updateTicketSchema = Joi.object({
  status: Joi.string().valid('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED', 'open', 'in_progress', 'resolved', 'closed').optional(),
  resolutionNotes: Joi.string().max(2000).optional().allow('', null),
}).min(1);

export const createAnnouncementSchema = Joi.object({
  title: Joi.string().min(3).max(200).required(),
  message: Joi.string().min(3).max(5000).required(),
  audience: Joi.string().valid('ALL', 'STAFF', 'MEMBERS', 'all', 'staff', 'members').default('ALL'),
  priority: Joi.string().valid('LOW', 'NORMAL', 'HIGH', 'URGENT', 'low', 'normal', 'high', 'urgent').default('NORMAL'),
});

export const createAccountSchema = Joi.object({
  code: Joi.string().min(2).max(50).optional(),
  accountCode: Joi.string().min(2).max(50).optional(),
  name: Joi.string().min(2).max(150).optional(),
  accountName: Joi.string().min(2).max(150).optional(),
  type: Joi.string().valid('asset', 'liability', 'equity', 'income', 'expense', 'ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE').optional(),
  accountType: Joi.string().valid('asset', 'liability', 'equity', 'income', 'expense', 'ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE').optional(),
  category: Joi.string().max(100).optional().allow('', null),
  normalBalance: Joi.string().valid('debit', 'credit', 'DEBIT', 'CREDIT').optional(),
  parentId: Joi.string().uuid().optional().allow('', null),
  description: Joi.string().max(1000).optional().allow('', null),
}).or('code', 'accountCode').or('name', 'accountName');

export const createJournalEntrySchema = Joi.object({
  description: Joi.string().min(3).max(1000).optional(),
  narration: Joi.string().min(3).max(1000).optional(),
  date: Joi.date().optional(),
  entryDate: Joi.date().optional(),
  module: Joi.string().max(50).optional(),
  sourceId: Joi.string().max(100).optional().allow('', null),
  referenceNumber: Joi.string().max(100).optional().allow('', null),
  lines: Joi.array().min(2).items(
    Joi.object({
      accountId: Joi.string().optional(),
      accountCode: Joi.string().optional(),
      type: Joi.string().valid('debit', 'credit', 'DEBIT', 'CREDIT').optional(),
      amount: Joi.number().positive().optional(),
      debit: Joi.number().min(0).default(0),
      credit: Joi.number().min(0).default(0),
      description: Joi.string().max(500).optional().allow('', null),
    }).or('accountId', 'accountCode')
  ).required(),
}).or('description', 'narration');

export const reverseJournalEntrySchema = Joi.object({
  reason: Joi.string().min(3).max(1000).required(),
});

export const incomeExpenseSchema = Joi.object({
  kind: Joi.string().valid('INCOME', 'EXPENSE', 'income', 'expense').required(),
  categoryId: Joi.string().optional().allow('', null),
  branchId: Joi.string().optional().allow('', null),
  amount: Joi.number().positive().max(100000000).required(),
  reference: Joi.string().max(100).optional().allow('', null),
  party: Joi.string().max(200).optional().allow('', null),
  receivedFrom: Joi.string().max(200).optional().allow('', null),
  paidTo: Joi.string().max(200).optional().allow('', null),
  description: Joi.string().max(1000).optional().allow('', null),
  date: Joi.date().optional(),
});

export const createReconciliationSchema = Joi.object({
  reconciliationType: Joi.string().max(50).optional(),
  periodName: Joi.string().max(100).optional(),
  statementDate: Joi.date().optional(),
  systemBalance: Joi.number().optional(),
  externalBalance: Joi.number().optional(),
  bankBalance: Joi.number().optional(),
  bookBalance: Joi.number().optional(),
  matchedCount: Joi.number().integer().min(0).optional(),
  unmatchedCount: Joi.number().integer().min(0).optional(),
  varianceNotes: Joi.string().max(1000).optional().allow('', null),
  accountId: Joi.string().optional().allow('', null),
  notes: Joi.string().max(1000).optional().allow('', null),
});

export const createPeriodSchema = Joi.object({
  periodName: Joi.string().trim().min(2).max(100).required(),
  startDate: Joi.date().required(),
  endDate: Joi.date().required(),
});

export const updatePeriodSchema = Joi.object({
  periodName: Joi.string().trim().min(2).max(100).optional(),
  startDate: Joi.date().optional(),
  endDate: Joi.date().optional(),
}).min(1);

export const closePeriodSchema = Joi.object({
  closingNotes: Joi.string().max(1000).optional().allow('', null),
});

export const adminSettingsSchema = Joi.object({
  settings: Joi.alternatives().try(
    Joi.array().items(
      Joi.object({
        key: Joi.string().max(100).optional(),
        setting_key: Joi.string().max(100).optional(),
        value: Joi.alternatives().try(Joi.string().max(1000).allow(''), Joi.number(), Joi.boolean()).optional(),
        setting_value: Joi.alternatives().try(Joi.string().max(1000).allow(''), Joi.number(), Joi.boolean()).optional(),
        dataType: Joi.string().valid('string', 'number', 'boolean').optional(),
      })
    ),
    Joi.object().pattern(
      Joi.string().min(1).max(100),
      Joi.alternatives().try(Joi.string().max(1000).allow(''), Joi.number(), Joi.boolean())
    )
  ).optional(),
}).unknown(true);

export const evaluateEligibilitySchema = Joi.object({
  memberId: Joi.string().optional().allow('', null),
  requestedAmount: Joi.number().min(0).max(100000000).allow(null, '').default(0),
  loanProductId: Joi.string().optional().allow('', null),
  monthlyIncome: Joi.number().min(0).max(100000000).optional().allow(null, ''),
});

export const signEnterpriseDocumentSchema = Joi.object({
  docId: Joi.string().required(),
  signerName: Joi.string().min(2).max(150).optional(),
  signerId: Joi.alternatives().try(Joi.string(), Joi.number()).optional(),
});

export const resolveAlertSchema = Joi.object({
  alertId: Joi.string().required(),
  note: Joi.string().max(1000).optional().allow('', null),
});

export const processApprovalSchema = Joi.object({
  approvalId: Joi.string().required(),
  action: Joi.string().valid('APPROVED', 'REJECTED', 'approved', 'rejected').required(),
  notes: Joi.string().max(1000).optional().allow('', null),
});

export const processBatchApprovalSchema = Joi.object({
  approvalIds: Joi.array().min(1).max(100).items(Joi.string().required()).required(),
  action: Joi.string().valid('APPROVED', 'REJECTED', 'approved', 'rejected').required(),
  notes: Joi.string().max(1000).optional().allow('', null),
});

export const createEnterpriseMessageSchema = Joi.object({
  entityType: Joi.string().min(2).max(64).required(),
  entityId: Joi.alternatives().try(Joi.string().max(100), Joi.number()).required(),
  senderRole: Joi.string().max(50).optional(),
  senderName: Joi.string().max(150).optional(),
  recipientRole: Joi.string().max(50).optional(),
  text: Joi.string().min(1).max(2000).required(),
});

export const createEnterpriseProductSchema = Joi.object({
  code: Joi.string().max(50).optional(),
  name: Joi.string().min(2).max(150).required(),
  type: Joi.string().valid('SAVINGS', 'LOAN').required(),
  interestRate: Joi.number().min(0).max(100).optional(),
  minDeposit: Joi.number().min(0).optional(),
  maxAmount: Joi.number().positive().optional(),
  withdrawalLockMonths: Joi.number().integer().min(0).optional(),
  gracePeriodMonths: Joi.number().integer().min(0).optional(),
  maxRepaymentMonths: Joi.number().integer().min(1).optional(),
  requireGuarantors: Joi.boolean().optional(),
  minGuarantorsCount: Joi.number().integer().min(0).optional(),
  savingsMultiplier: Joi.number().min(0).optional(),
  interestCalculationMethod: Joi.string().max(64).optional(),
  description: Joi.string().max(1000).optional().allow('', null),
});

export const createRuleSchema = Joi.object({
  name: Joi.string().min(2).max(150).required(),
  category: Joi.string().max(50).required(),
  condition: Joi.string().max(500).required(),
  actionType: Joi.string().max(100).required(),
  actionValue: Joi.string().max(500).required(),
  description: Joi.string().max(1000).optional().allow('', null),
});

export const createWorkflowSchema = Joi.object({
  name: Joi.string().min(2).max(150).required(),
  entityType: Joi.string().min(2).max(50).required(),
  steps: Joi.array().min(1).items(
    Joi.object({
      level: Joi.number().integer().min(1).required(),
      role: Joi.string().max(50).required(),
      label: Joi.string().max(150).required(),
    })
  ).required(),
  minAmountForCeo: Joi.number().min(0).optional(),
});

export const backupCreateSchema = Joi.object({
  scope: Joi.string().valid('FULL_ORGANIZATION', 'FINANCIAL_ONLY', 'MEMBERS_ONLY').default('FULL_ORGANIZATION'),
  notes: Joi.string().max(500).optional().allow('', null),
});

export const workflowUpdateSchema = Joi.object({
  isActive: Joi.boolean().optional(),
  name: Joi.string().min(2).max(150).optional(),
}).min(1);

export const publicInquirySchema = Joi.object({
  fullName: Joi.string().trim().min(2).max(120).required(),
  email: Joi.string().trim().email().max(150).required(),
  phone: Joi.string().trim().max(30).optional().allow('', null),
  employerOrChama: Joi.string().trim().max(150).optional().allow('', null),
  category: Joi.string()
    .valid('MEMBERSHIP', 'EMPLOYER_CHECKOFF', 'CHAMA_GROUP', 'INVESTMENT', 'GENERAL_SUPPORT')
    .default('MEMBERSHIP'),
  message: Joi.string().trim().min(10).max(2000).required(),
  sourcePage: Joi.string().trim().max(60).optional().allow('', null),
  _gotcha: Joi.string().max(200).optional().allow('', null),
  website: Joi.string().max(200).optional().allow('', null),
});
