import { sequelize, Loan, LoanRepayment, LoanProduct, Guarantor, Member, SavingsAccount } from '../models/index.js';
import { NotFoundError, AppError, ForbiddenError } from '../utils/errors.js';
import {
  generateTransactionRef, calculateEMI, calculateSimpleInterest,
  formatAmount, getPagination,
} from '../utils/helpers.js';
import { LOAN_STATUSES, TRANSACTION_TYPES } from '../constants/index.js';
import { getDbSchema, assertMakerChecker, safeQuery, ensureGovernanceTables } from '../utils/schemaHelper.js';
import loanSnakeService, { getProductDocumentChecklist } from './loanSnakeService.js';
import notificationService from './notificationService.js';
import emailService from './emailService.js';
import { DECLARATION_VERSION } from '../validators/loanValidator.js';
import logger from '../utils/logger.js';
import { Op } from 'sequelize';
import {
  normalizeKenyanNationalId,
  normalizeKenyanKraPin,
  validateKenyanNationalId,
  validateKenyanKraPin,
  validateIdentityPair,
} from '../utils/kenyanIdentity.js';

class LoanService {
  // ─── Products ────────────────────────────────────────────────────
  async getProducts(organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      await ensureGovernanceTables();
      const rows = await safeQuery(
        `SELECT * FROM loan_products WHERE organization_id = ? AND status = 'ACTIVE' ORDER BY interest_rate ASC, name ASC`,
        [organizationId]
      );
      return rows.map((p) => ({
        id: p.id,
        name: p.name,
        code: p.code,
        interestRate: parseFloat(p.interest_rate || 0),
        interestMethod: String(p.interest_type || 'REDUCING_BALANCE').toLowerCase(),
        minAmount: parseFloat(p.min_amount || 0),
        maxAmount: parseFloat(p.max_amount || 0),
        minTermMonths: parseInt(p.min_duration_months || 1, 10),
        maxTermMonths: parseInt(p.max_duration_months || 60, 10),
        multiplierOfSavings: parseFloat(p.max_multiplier_of_savings || 3),
        penaltyRate: parseFloat(p.penalty_rate || 0),
        requiredDocuments: getProductDocumentChecklist(p),
      }));
    }
    const products = await LoanProduct.findAll({ where: { organizationId, isActive: true }, order: [['name', 'ASC']] });
    return products.map((p) => ({
      ...(p.toJSON ? p.toJSON() : p),
      requiredDocuments: getProductDocumentChecklist(p),
    }));
  }

  async getMemberLoanContext(memberId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getMemberLoanContext(memberId, organizationId);
    }
    const member = await Member.findOne({ where: { id: memberId, organizationId } });
    if (!member) throw new NotFoundError('Member not found.');
    const savingsBalance = await this._getMemberTotalSavings(memberId, organizationId);
    const loans = await Loan.findAll({ where: { memberId, organizationId } });
    const activeLoans = loans.filter((l) => ['disbursed', 'restructured'].includes(l.status));
    const outstandingLoanBalance = activeLoans.reduce((s, l) => s + parseFloat(l.principalBalance || 0), 0);
    const totalRepaid = loans.reduce((s, l) => s + parseFloat(l.totalPaid || 0), 0);
    return {
      memberId: member.id,
      memberNumber: member.memberNumber,
      fullName: `${member.firstName || ''} ${member.lastName || ''}`.trim(),
      phone: member.phone || '',
      nationalId: member.nationalId || null,
      kraPin: member.kraPin || null,
      status: String(member.status || 'active').toUpperCase(),
      savingsBalance: formatAmount(savingsBalance),
      shareCapitalBalance: 0,
      activeLoansCount: activeLoans.length,
      outstandingLoanBalance: formatAmount(outstandingLoanBalance),
      totalRepaid: formatAmount(totalRepaid),
      existingMonthlyObligations: formatAmount(activeLoans.reduce((s, l) => s + parseFloat(l.monthlyInstallment || 0), 0)),
      openApplicationsCount: loans.filter((l) => ['pending', 'under_review', 'approved'].includes(l.status)).length,
      policies: {
        processingFeePercent: 1.5,
        insuranceFeePercent: 0.5,
        guarantorExposureMultiplier: 4,
        dtiCeilingPercent: 50,
        minMembershipMonths: 6,
        statutoryShareMinimum: 10000,
      },
    };
  }

  async verifyGuarantorCandidate(organizationId, params) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.verifyGuarantorCandidate(organizationId, params);
    }
    const { memberNumber, borrowerMemberId, amountGuaranteed = 0 } = params;
    const cleanNo = String(memberNumber || '').trim();
    const member = await Member.findOne({
      where: { organizationId, memberNumber: cleanNo },
    });
    if (!member) {
      return {
        found: false,
        eligible: false,
        memberNumber: cleanNo,
        reason: 'No SACCO member matches that membership number.',
      };
    }
    const isActive = String(member.status || '').toLowerCase() === 'active';
    const isSelf = borrowerMemberId && member.id === borrowerMemberId;
    if (isSelf) {
      return {
        found: true,
        id: member.id,
        memberNumber: member.memberNumber,
        fullName: `${member.firstName} ${member.lastName}`.trim(),
        status: String(member.status).toUpperCase(),
        isActive,
        eligible: false,
        reason: 'Borrower cannot guarantee their own loan.',
      };
    }
    if (!isActive) {
      return {
        found: true,
        id: member.id,
        memberNumber: member.memberNumber,
        fullName: `${member.firstName} ${member.lastName}`.trim(),
        status: String(member.status).toUpperCase(),
        isActive: false,
        eligible: false,
        reason: 'Member account must be ACTIVE to act as a guarantor.',
      };
    }
    const savingsBalance = await this._getMemberTotalSavings(member.id, organizationId);
    const hasCapacity = savingsBalance <= 0 || parseFloat(amountGuaranteed || 0) <= savingsBalance * 4;
    return {
      found: true,
      id: member.id,
      memberNumber: member.memberNumber,
      fullName: `${member.firstName} ${member.lastName}`.trim(),
      status: String(member.status).toUpperCase(),
      isActive: true,
      eligible: hasCapacity,
      hasCapacity,
      reason: hasCapacity
        ? 'Verified active SACCO member eligible to guarantee.'
        : 'Guarantor exposure limit reached for this guarantee amount.',
    };
  }

  // ─── Apply ──────────────────────────────────────────────────────
  async apply(organizationId, branchId, data, appliedByUser) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.apply(organizationId, branchId, data, appliedByUser);
    }
    const appliedBy = typeof appliedByUser === 'string' ? appliedByUser : appliedByUser?.id;
    const member = await Member.findOne({ where: { id: data.memberId, organizationId, status: 'active' } });
    if (!member) throw new NotFoundError('Active member not found.');

    const submittedId = normalizeKenyanNationalId(data.nationalId ?? data.applicantDetails?.nationalId ?? '');
    const submittedPin = normalizeKenyanKraPin(data.kraPin ?? data.applicantDetails?.kraPin ?? '');
    if (submittedId) {
      const idCheck = validateKenyanNationalId(submittedId);
      if (!idCheck.valid) throw new AppError(idCheck.message, 400);
      const profileId = member.nationalId && validateKenyanNationalId(member.nationalId).valid
        ? normalizeKenyanNationalId(member.nationalId)
        : '';
      if (profileId && submittedId !== profileId) {
        throw new AppError('Entered National ID does not match the registered ID on your member profile.', 400);
      }
    }
    if (submittedPin) {
      const pinCheck = validateKenyanKraPin(submittedPin);
      if (!pinCheck.valid) throw new AppError(pinCheck.message, 400);
    }
    if (submittedId && submittedPin) {
      const pairCheck = validateIdentityPair(submittedId, submittedPin);
      if (!pairCheck.valid) throw new AppError(pairCheck.message, 400);
    }

    const product = await LoanProduct.findOne({ where: { id: data.loanProductId, organizationId, isActive: true } });
    if (!product) throw new NotFoundError('Loan product not found or inactive.');

    if (data.principalAmount < product.minAmount || data.principalAmount > product.maxAmount) {
      throw new AppError(
        `Loan amount must be between KES ${product.minAmount.toLocaleString()} and KES ${product.maxAmount.toLocaleString()}.`, 400
      );
    }
    if (data.termMonths < product.minTermMonths || data.termMonths > product.maxTermMonths) {
      throw new AppError(`Loan term must be between ${product.minTermMonths} and ${product.maxTermMonths} months.`, 400);
    }

    // Check savings multiplier eligibility
    const savingsBalance = await this._getMemberTotalSavings(data.memberId, organizationId);
    const maxEligible = savingsBalance * product.multiplierOfSavings;
    if (data.principalAmount > maxEligible) {
      throw new AppError(
        `Loan amount exceeds eligibility. Maximum based on savings: KES ${maxEligible.toLocaleString()}.`, 400
      );
    }

    // Prevent duplicate active applications
    const existingActive = await Loan.findOne({
      where: { memberId: data.memberId, organizationId, status: { [Op.in]: ['pending', 'under_review', 'approved'] } },
    });
    if (existingActive) throw new AppError('Member already has a pending or approved loan application.', 400);

    if (data.intakeChannel === 'MEMBER_PORTAL' && data.declarationAccepted !== true) {
      throw new AppError('You must accept the Loan Applicant Declaration before submitting your application.', 400);
    }

    const { interestAmount, totalRepayable, monthlyInstallment } = this._calculateLoanFigures(
      data.principalAmount, product.interestRate, product.interestMethod, data.termMonths
    );
    const processingFee = formatAmount(data.principalAmount * product.processingFeePercent / 100);
    const insuranceFee  = formatAmount(data.principalAmount * product.insuranceFeePercent / 100);
    const nextNumber = await this._nextLoanNumber(organizationId);

    const loan = await sequelize.transaction(async (t) => {
      const created = await Loan.create({
        organizationId,
        branchId: branchId || member.branchId,
        memberId: data.memberId,
        loanProductId: data.loanProductId,
        loanNumber: nextNumber,
        type: product.type,
        principalAmount: data.principalAmount,
        interestRate: product.interestRate,
        interestMethod: product.interestMethod,
        termMonths: data.termMonths,
        processingFee,
        insuranceFee,
        totalInterest: interestAmount,
        totalRepayable: totalRepayable + processingFee + insuranceFee,
        monthlyInstallment,
        principalBalance: data.principalAmount,
        interestBalance: interestAmount,
        penaltiesBalance: 0,
        totalPaid: 0,
        purpose: data.purpose,
        status: LOAN_STATUSES.PENDING,
        applicationDate: new Date().toISOString().split('T')[0],
        officerId: data.officerId || appliedBy || null,
        notes: data.declarationAccepted
          ? `${data.notes ? `${data.notes} | ` : ''}Declaration ${data.declarationVersion || DECLARATION_VERSION} accepted at ${new Date().toISOString()}`
          : data.notes,
      }, { transaction: t });

      if (Array.isArray(data.guarantors) && data.guarantors.length > 0) {
        const seen = new Set();
        for (const item of data.guarantors) {
          const gMember = item.memberId
            ? await Member.findOne({ where: { id: item.memberId, organizationId, status: 'active' }, transaction: t })
            : await Member.findOne({ where: { memberNumber: String(item.memberNumber || '').trim(), organizationId, status: 'active' }, transaction: t });
          if (!gMember) throw new NotFoundError(`Active guarantor member ${item.memberNumber || item.memberId} not found.`);
          if (gMember.id === member.id) throw new AppError('Borrower cannot guarantee their own loan.', 400);
          if (seen.has(gMember.id)) throw new AppError('Duplicate guarantor cannot be nominated twice.', 400);
          seen.add(gMember.id);
          const gAmount = parseFloat(item.amountGuaranteed || Math.round(data.principalAmount / data.guarantors.length));
          await Guarantor.create({
            organizationId,
            loanId: created.id,
            memberId: gMember.id,
            amountGuaranteed: gAmount,
            remainingLiability: gAmount,
            status: 'pending',
          }, { transaction: t });
        }
      }
      return created;
    });

    if (Array.isArray(data.guarantors) && data.guarantors.length > 0) {
      for (const item of data.guarantors) {
        if (item.memberId) {
          notificationService.create({
            organizationId,
            memberId: item.memberId,
            type: 'loan',
            title: 'Guarantor Request Received',
            message: `${member.firstName} ${member.lastName} nominated you to guarantee loan ${loan.loanNumber}. Log in to accept or decline.`,
            channels: ['in_app'],
          }).catch(() => {});
        }
      }
    }

    logger.info(`Loan application ${loan.loanNumber} submitted by member ${member.memberNumber}`);
    return loan;
  }

  // ─── Assess / Recommend ─────────────────────────────────────────
  async assessAndRecommend(loanId, organizationId, officerUser, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.assessAndRecommend(loanId, organizationId, officerUser, data);
    }
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    await loan.update({ status: LOAN_STATUSES.UNDER_REVIEW, officerId: officerUser.id, notes: data.affordabilityNotes || loan.notes });
    return { loan, recommendation: data.recommendation };
  }

  async getAssessmentReport(loanId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getAssessmentReport(loanId, organizationId);
    }
    const loan = await this.getById(loanId, organizationId);
    return { loan, appraisal: null, generatedAt: new Date().toISOString() };
  }

  // ─── Approve ────────────────────────────────────────────────────
  async approve(loanId, organizationId, approverUser, notes) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.approve(loanId, organizationId, approverUser, notes);
    }
    const approvedBy = typeof approverUser === 'string' ? approverUser : approverUser?.id;
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    if (!['pending', 'under_review'].includes(loan.status)) {
      throw new AppError(`Cannot approve a loan with status: ${loan.status}.`, 400);
    }
    assertMakerChecker(loan.officerId, approvedBy, 'approve a loan application you created or recommended');
    await loan.update({ status: LOAN_STATUSES.APPROVED, approvedAt: new Date(), approvedBy, notes: notes || loan.notes });

    const member = await Member.findByPk(loan.memberId);
    if (member?.email) {
      emailService.send({
        to: member.email,
        subject: 'Loan Application Approved',
        html: `<p>Dear ${member.firstName}, your loan application of KES ${parseFloat(loan.principalAmount).toLocaleString()} has been approved.</p>`,
      }).catch(() => {});
    }

    logger.info(`Loan ${loan.loanNumber} approved by ${approvedBy}`);
    return loan;
  }

  // ─── Reject ─────────────────────────────────────────────────────
  async reject(loanId, organizationId, rejectorUser, reason) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.reject(loanId, organizationId, rejectorUser, reason);
    }
    const rejectedBy = typeof rejectorUser === 'string' ? rejectorUser : rejectorUser?.id;
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    if (!['pending', 'under_review', 'approved'].includes(loan.status)) {
      throw new AppError(`Cannot reject a loan with status: ${loan.status}.`, 400);
    }
    await loan.update({ status: LOAN_STATUSES.REJECTED, rejectedAt: new Date(), rejectedBy, rejectionReason: reason });
    logger.info(`Loan ${loan.loanNumber} rejected: ${reason}`);
    return loan;
  }

  async defer(loanId, organizationId, officerUser, payload) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.deferApplication(loanId, organizationId, officerUser, payload);
    }
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    await loan.update({ notes: payload?.reason || loan.notes });
    return loan;
  }

  async returnApplication(loanId, organizationId, officerUser, payload) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.returnApplication(loanId, organizationId, officerUser, payload);
    }
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    await loan.update({ notes: payload?.reason || loan.notes });
    return loan;
  }

  async resubmit(loanId, organizationId, actorUser, payload) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.resubmitApplication(loanId, organizationId, actorUser, payload);
    }
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    await loan.update({ status: 'pending', notes: payload?.notes || loan.notes });
    return loan;
  }

  // ─── Disburse ───────────────────────────────────────────────────
  async disburse(loanId, organizationId, disburserUser, payload) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.disburse(loanId, organizationId, disburserUser, payload);
    }
    const disbursedBy = typeof disburserUser === 'string' ? disburserUser : disburserUser?.id;
    const { disbursementMethod, disbursementReference } = payload;
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    if (loan.status !== LOAN_STATUSES.APPROVED) {
      throw new AppError(`Only approved loans can be disbursed. Current status: ${loan.status}.`, 400);
    }
    assertMakerChecker(loan.approvedBy, disbursedBy, 'disburse a loan that you approved');

    const t = await sequelize.transaction();
    try {
      const firstRepaymentDate = new Date();
      firstRepaymentDate.setMonth(firstRepaymentDate.getMonth() + 1);

      await loan.update({
        status: LOAN_STATUSES.DISBURSED,
        disbursedAt: new Date(),
        disbursedBy,
        disbursementMethod,
        disbursementReference,
        firstRepaymentDate: firstRepaymentDate.toISOString().split('T')[0],
      }, { transaction: t });

      // Generate repayment schedule
      await this._generateRepaymentSchedule(loan, firstRepaymentDate, t);

      await t.commit();
      logger.info(`Loan ${loan.loanNumber} disbursed via ${disbursementMethod}`);
      return loan;
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  // ─── Repay ──────────────────────────────────────────────────────
  async repay(loanId, organizationId, payload) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.repay(loanId, organizationId, payload);
    }
    const { amount, paymentMethod, externalReference, processedBy } = payload;
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    if (loan.status !== LOAN_STATUSES.DISBURSED) {
      throw new AppError(`Only disbursed loans can receive repayments. Status: ${loan.status}.`, 400);
    }
    if (amount <= 0) throw new AppError('Repayment amount must be greater than zero.', 400);

    const t = await sequelize.transaction();
    try {
      const parsedAmount = formatAmount(amount);

      // Apply to oldest unpaid installment first
      const nextDue = await LoanRepayment.findOne({
        where: { loanId, status: { [Op.in]: ['pending', 'partial', 'overdue'] } },
        order: [['dueDate', 'ASC']],
        transaction: t,
      });

      if (nextDue) {
        const remaining = formatAmount(nextDue.dueAmount - nextDue.amountPaid);
        const applied = Math.min(parsedAmount, remaining);
        await nextDue.update({
          amountPaid: formatAmount(nextDue.amountPaid + applied),
          principalPaid: formatAmount(nextDue.principalPaid + (applied * (nextDue.principalDue / nextDue.dueAmount))),
          interestPaid: formatAmount(nextDue.interestPaid + (applied * (nextDue.interestDue / nextDue.dueAmount))),
          paymentDate: new Date(),
          paymentMethod,
          externalReference,
          processedBy,
          status: applied >= remaining ? 'paid' : 'partial',
        }, { transaction: t });
      }

      // Update loan balance
      const newPrincipalBalance = Math.max(0, formatAmount(loan.principalBalance - parsedAmount));
      await loan.update({
        totalPaid: formatAmount(loan.totalPaid + parsedAmount),
        principalBalance: newPrincipalBalance,
        status: newPrincipalBalance === 0 ? LOAN_STATUSES.COMPLETED : loan.status,
        ...(newPrincipalBalance === 0 && { closedAt: new Date(), closedBy: processedBy }),
      }, { transaction: t });

      await t.commit();
      logger.info(`Loan ${loan.loanNumber} repayment KES ${parsedAmount} received`);
      return loan;
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }

  // ─── Getters ────────────────────────────────────────────────────
  async list(organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.list(organizationId, query);
    }
    const { page, limit, offset } = getPagination(query);
    const where = { organizationId };
    if (query.status) where.status = query.status;
    if (query.memberId) where.memberId = query.memberId;
    if (query.branchId) where.branchId = query.branchId;

    const { rows, count } = await Loan.findAndCountAll({
      where, limit, offset,
      order: [['createdAt', 'DESC']],
      include: [
        { model: Member, as: 'member', attributes: ['id', 'firstName', 'lastName', 'memberNumber'] },
        { model: LoanProduct, as: 'product', attributes: ['id', 'name', 'type'] },
      ],
    });
    return { loans: rows, total: count, page, limit };
  }

  async getById(loanId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getById(loanId, organizationId);
    }
    const loan = await Loan.findOne({
      where: { id: loanId, organizationId },
      include: [
        { model: Member, as: 'member' },
        { model: LoanProduct, as: 'product' },
        { model: Guarantor, as: 'guarantors', include: [{ model: Member, as: 'guarantor', attributes: ['id', 'firstName', 'lastName', 'memberNumber'] }] },
        { model: LoanRepayment, as: 'repayments', limit: 5, order: [['dueDate', 'ASC']] },
      ],
    });
    if (!loan) throw new NotFoundError('Loan not found.');
    return loan;
  }

  async getRepaymentSchedule(loanId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getSchedule(loanId, organizationId);
    }
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    const schedule = await LoanRepayment.findAll({
      where: { loanId },
      order: [['dueDate', 'ASC']],
    });
    return { loan, schedule };
  }

  async addGuarantor(loanId, organizationId, payload) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.addGuarantor(loanId, organizationId, payload);
    }
    const { memberId, amountGuaranteed } = payload;
    const loan = await this._getLoanOrThrow(loanId, organizationId);
    if (!['pending', 'under_review'].includes(loan.status)) {
      throw new AppError('Guarantors can only be added to pending loans.', 400);
    }
    if (memberId === loan.memberId) throw new AppError('A borrower cannot guarantee their own loan.', 400);

    const guarantor = await Member.findOne({ where: { id: memberId, organizationId, status: 'active' } });
    if (!guarantor) throw new NotFoundError('Guarantor member not found or not active.');

    // Check if already a guarantor for this loan
    const existing = await Guarantor.findOne({ where: { loanId, memberId } });
    if (existing) throw new AppError('This member is already a guarantor for this loan.', 400);

    // Validate guarantor's savings capacity
    const guarantorSavings = await this._getMemberTotalSavings(memberId, organizationId);
    if (amountGuaranteed > guarantorSavings) {
      throw new AppError(
        `Guarantor's savings (KES ${guarantorSavings.toLocaleString()}) are insufficient to guarantee KES ${amountGuaranteed.toLocaleString()}.`, 400
      );
    }

    return Guarantor.create({ organizationId, loanId, memberId, amountGuaranteed, remainingLiability: amountGuaranteed });
  }

  async listGuarantors(organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.listGuarantors(organizationId, query);
    }
    const { page, limit, offset } = getPagination(query);
    const where = { organizationId };
    if (query.memberId) where.memberId = query.memberId;
    if (query.loanId) where.loanId = query.loanId;
    if (query.status) where.status = query.status;

    const { rows, count } = await Guarantor.findAndCountAll({
      where, limit, offset,
      order: [['createdAt', 'DESC']],
      include: [
        { 
          model: Member, 
          as: 'guarantor', 
          attributes: ['id', 'firstName', 'lastName', 'memberNumber', 'email', 'phone'] 
        },
        { 
          model: Loan, 
          as: 'loan',
          attributes: ['id', 'loanNumber', 'principalAmount', 'status', 'type'],
          include: [
            { model: Member, as: 'member', attributes: ['id', 'firstName', 'lastName', 'memberNumber'] }
          ]
        },
      ],
    });
    return { guarantors: rows, total: count, page, limit };
  }

  async acceptGuarantor(guarantorId, organizationId, memberId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.respondGuarantor(guarantorId, organizationId, memberId, 'ACCEPTED');
    }
    const guarantor = await Guarantor.findOne({ where: { id: guarantorId, organizationId } });
    if (!guarantor) throw new NotFoundError('Guarantor record not found.');
    if (guarantor.memberId !== memberId) throw new ForbiddenError('You can only accept your own guarantor requests.');
    if (guarantor.status !== 'pending') throw new AppError(`Cannot accept guarantor with status: ${guarantor.status}.`, 400);

    await guarantor.update({ status: 'accepted', acceptedAt: new Date() });
    logger.info(`Guarantor ${guarantorId} accepted by member ${memberId}`);
    return guarantor;
  }

  async declineGuarantor(guarantorId, organizationId, memberId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.respondGuarantor(guarantorId, organizationId, memberId, 'REJECTED');
    }
    const guarantor = await Guarantor.findOne({ where: { id: guarantorId, organizationId } });
    if (!guarantor) throw new NotFoundError('Guarantor record not found.');
    if (guarantor.memberId !== memberId) throw new ForbiddenError('You can only decline your own guarantor requests.');
    if (guarantor.status !== 'pending') throw new AppError(`Cannot decline guarantor with status: ${guarantor.status}.`, 400);

    await guarantor.update({ status: 'declined' });
    logger.info(`Guarantor ${guarantorId} declined by member ${memberId}`);
    return guarantor;
  }

  async releaseGuarantor(guarantorId, organizationId, releasedBy) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.releaseGuarantor(guarantorId, organizationId);
    }
    const guarantor = await Guarantor.findOne({ 
      where: { id: guarantorId, organizationId },
      include: [{ model: Loan, as: 'loan' }]
    });
    if (!guarantor) throw new NotFoundError('Guarantor record not found.');
    if (!['completed', 'rejected'].includes(guarantor.loan.status)) {
      throw new AppError('Guarantors can only be released when loan is completed or rejected.', 400);
    }

    await guarantor.update({ 
      status: 'released', 
      releasedAt: new Date(), 
      releasedBy,
      remainingLiability: 0 
    });
    logger.info(`Guarantor ${guarantorId} released by ${releasedBy}`);
    return guarantor;
  }

  async getGuarantorLiability(memberId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getGuarantorLiability(memberId, organizationId);
    }
    const guarantors = await Guarantor.findAll({
      where: { memberId, organizationId, status: { [Op.in]: ['pending', 'accepted'] } },
      include: [{ 
        model: Loan, 
        as: 'loan',
        attributes: ['id', 'loanNumber', 'principalAmount', 'principalBalance', 'status', 'type'],
        include: [{ model: Member, as: 'member', attributes: ['firstName', 'lastName', 'memberNumber'] }]
      }],
    });

    const totalGuaranteed = guarantors.reduce((sum, g) => sum + parseFloat(g.amountGuaranteed), 0);
    const totalLiability = guarantors.reduce((sum, g) => sum + parseFloat(g.remainingLiability), 0);

    return {
      guarantors,
      summary: {
        totalLoansGuaranteed: guarantors.length,
        totalAmountGuaranteed: formatAmount(totalGuaranteed),
        totalRemainingLiability: formatAmount(totalLiability),
      },
    };
  }

  async listCollateral(loanId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.listCollateral(loanId, organizationId);
    return [];
  }

  async addCollateral(loanId, organizationId, userId, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.addCollateral(loanId, organizationId, userId, data);
    throw new AppError('Collateral management requires v2 schema.', 400);
  }

  async listFollowups(loanId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.listFollowups(loanId, organizationId);
    return [];
  }

  async addFollowup(loanId, organizationId, officerUser, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.addFollowup(loanId, organizationId, officerUser, data);
    throw new AppError('Followup management requires v2 schema.', 400);
  }

  async recommendRestructure(loanId, organizationId, officerUser, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.recommendRestructure(loanId, organizationId, officerUser, data);
    throw new AppError('Restructuring requires approval workflow table.', 400);
  }

  async listDocuments(loanId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.listDocuments(loanId, organizationId);
    return { applicationId: loanId, documents: [], summary: { total: 0, required: 0, complete: 0, uploaded: 0, missing: 0, returned: 0 } };
  }

  async uploadDocument(loanId, organizationId, uploaderUser, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.uploadDocument(loanId, organizationId, uploaderUser, data);
    throw new AppError('Loan documents require v2 schema.', 400);
  }

  async reviewDocument(loanId, docId, organizationId, reviewerUser, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.reviewDocument(loanId, docId, organizationId, reviewerUser, data);
    throw new AppError('Loan document review requires v2 schema.', 400);
  }

  async getDocumentForDownload(loanId, docId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.getDocumentForDownload(loanId, docId, organizationId);
    throw new AppError('Loan document download requires v2 schema.', 400);
  }

  async updateApplicantDetails(loanId, organizationId, user, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.updateApplicantDetails(loanId, organizationId, user, data);
    throw new AppError('Applicant detail verification requires v2 schema.', 400);
  }

  async verifyApplicantDetails(loanId, organizationId, staffUser, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) return loanSnakeService.verifyApplicantDetails(loanId, organizationId, staffUser, data);
    throw new AppError('Applicant detail verification requires v2 schema.', 400);
  }

  async getStats(organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getStats(organizationId);
    }
    const [total, disbursed, pending, completed, defaulted] = await Promise.all([
      Loan.count({ where: { organizationId } }),
      Loan.count({ where: { organizationId, status: 'disbursed' } }),
      Loan.count({ where: { organizationId, status: 'pending' } }),
      Loan.count({ where: { organizationId, status: 'completed' } }),
      Loan.count({ where: { organizationId, status: 'defaulted' } }),
    ]);

    const [[disbursedSum]] = await sequelize.query(
      `SELECT SUM(principalBalance) as totalOutstanding FROM loans WHERE organizationId = ? AND status = 'disbursed' AND deletedAt IS NULL`,
      { replacements: [organizationId] }
    );
    return { total, disbursed, pending, completed, defaulted, totalOutstanding: disbursedSum?.totalOutstanding || 0 };
  }

  // ─── Loan Repayment Summary ──────────────────────────────────────
  async getLoanRepaymentSummary(loanId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getLoanSummary(loanId, organizationId);
    }
    const { User, Organization, Branch } = await import('../models/index.js');

    const loan = await Loan.findOne({
      where: { id: loanId, organizationId },
      include: [
        {
          model: Member,
          as: 'member',
          attributes: ['id', 'firstName', 'lastName', 'memberNumber', 'phone', 'email'],
        },
        {
          model: LoanProduct,
          as: 'product',
          attributes: ['name', 'type', 'penaltyRate'],
        },
      ],
    });

    if (!loan) {
      throw new NotFoundError('Loan not found.');
    }

    if (loan.status !== LOAN_STATUSES.DISBURSED) {
      throw new AppError('Only disbursed loans can accept repayments.', 400);
    }

    // Get next unpaid installment
    const nextInstallment = await LoanRepayment.findOne({
      where: { 
        loanId, 
        status: { [Op.in]: ['pending', 'partial', 'overdue'] } 
      },
      order: [['dueDate', 'ASC']],
    });

    // Calculate penalties for overdue payments
    let totalPenalties = 0;
    const today = new Date();
    if (nextInstallment && new Date(nextInstallment.dueDate) < today) {
      const daysOverdue = Math.floor((today - new Date(nextInstallment.dueDate)) / (1000 * 60 * 60 * 24));
      const penaltyRate = loan.product?.penaltyRate || 0.05; // 5% default
      totalPenalties = formatAmount(
        parseFloat(nextInstallment.dueAmount - nextInstallment.amountPaid) * penaltyRate * (daysOverdue / 30)
      );
    }

    // Get all unpaid installments
    const unpaidInstallments = await LoanRepayment.findAll({
      where: { 
        loanId, 
        status: { [Op.in]: ['pending', 'partial', 'overdue'] } 
      },
      order: [['dueDate', 'ASC']],
    });

    // Get recent repayments
    const recentRepayments = await LoanRepayment.findAll({
      where: { loanId, status: 'paid' },
      order: [['paymentDate', 'DESC']],
      limit: 5,
    });

    // Get organization and branch
    const organization = await Organization.findByPk(organizationId);
    const branch = await Branch.findByPk(loan.branchId);

    return {
      loan: {
        id: loan.id,
        loanNumber: loan.loanNumber,
        type: loan.type,
        principalAmount: parseFloat(loan.principalAmount),
        totalRepayable: parseFloat(loan.totalRepayable),
        monthlyInstallment: parseFloat(loan.monthlyInstallment),
        principalBalance: parseFloat(loan.principalBalance),
        interestBalance: parseFloat(loan.interestBalance),
        penaltiesBalance: parseFloat(loan.penaltiesBalance) + totalPenalties,
        totalPaid: parseFloat(loan.totalPaid),
        totalOutstanding: parseFloat(loan.principalBalance) + parseFloat(loan.interestBalance) + totalPenalties,
        disbursedAt: loan.disbursedAt,
        firstRepaymentDate: loan.firstRepaymentDate,
        termMonths: loan.termMonths,
        interestRate: loan.interestRate,
        status: loan.status,
      },
      member: {
        id: loan.member.id,
        name: `${loan.member.firstName} ${loan.member.lastName}`,
        memberNumber: loan.member.memberNumber,
        phone: loan.member.phone,
        email: loan.member.email,
      },
      nextPayment: nextInstallment ? {
        installmentNumber: nextInstallment.installmentNumber,
        dueDate: nextInstallment.dueDate,
        dueAmount: parseFloat(nextInstallment.dueAmount),
        amountPaid: parseFloat(nextInstallment.amountPaid),
        remaining: parseFloat(nextInstallment.dueAmount - nextInstallment.amountPaid),
        principalDue: parseFloat(nextInstallment.principalDue),
        interestDue: parseFloat(nextInstallment.interestDue),
        penaltyDue: totalPenalties,
        isOverdue: new Date(nextInstallment.dueDate) < today,
        daysOverdue: new Date(nextInstallment.dueDate) < today 
          ? Math.floor((today - new Date(nextInstallment.dueDate)) / (1000 * 60 * 60 * 24))
          : 0,
      } : null,
      unpaidInstallments: unpaidInstallments.map(inst => ({
        installmentNumber: inst.installmentNumber,
        dueDate: inst.dueDate,
        dueAmount: parseFloat(inst.dueAmount),
        amountPaid: parseFloat(inst.amountPaid),
        remaining: parseFloat(inst.dueAmount - inst.amountPaid),
        status: inst.status,
      })),
      recentPayments: recentRepayments.map(rep => ({
        installmentNumber: rep.installmentNumber,
        paymentDate: rep.paymentDate,
        amountPaid: parseFloat(rep.amountPaid),
        paymentMethod: rep.paymentMethod,
        reference: rep.reference,
      })),
      organization: {
        name: organization?.name || process.env.APP_NAME,
        phone: organization?.phone,
        email: organization?.email,
      },
      branch: {
        name: branch?.name,
        code: branch?.code,
      },
    };
  }

  async getRepaymentReceipt(repaymentId, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getRepaymentReceipt(repaymentId, organizationId);
    }
    const { User, Organization, Branch } = await import('../models/index.js');

    const repayment = await LoanRepayment.findOne({
      where: { id: repaymentId, organizationId },
      include: [
        {
          model: Loan,
          as: 'loan',
          attributes: ['loanNumber', 'type', 'principalBalance'],
          include: [
            {
              model: Member,
              as: 'member',
              attributes: ['firstName', 'lastName', 'memberNumber', 'phone'],
            },
          ],
        },
        {
          model: User,
          as: 'processor',
          attributes: ['firstName', 'lastName'],
        },
      ],
    });

    if (!repayment) {
      throw new NotFoundError('Repayment record not found.');
    }

    const organization = await Organization.findByPk(organizationId);
    const branch = await Branch.findByPk(repayment.loan.branchId);

    return {
      receipt: {
        reference: repayment.reference,
        paymentDate: repayment.paymentDate,
        installmentNumber: repayment.installmentNumber,
        amountPaid: parseFloat(repayment.amountPaid),
        principalPaid: parseFloat(repayment.principalPaid),
        interestPaid: parseFloat(repayment.interestPaid),
        penaltyPaid: parseFloat(repayment.penaltyPaid),
        paymentMethod: repayment.paymentMethod,
        externalReference: repayment.externalReference,
        status: repayment.status,
      },
      loan: {
        loanNumber: repayment.loan.loanNumber,
        type: repayment.loan.type,
        principalBalance: parseFloat(repayment.loan.principalBalance),
      },
      member: {
        name: `${repayment.loan.member.firstName} ${repayment.loan.member.lastName}`,
        memberNumber: repayment.loan.member.memberNumber,
        phone: repayment.loan.member.phone,
      },
      teller: {
        name: repayment.processor
          ? `${repayment.processor.firstName} ${repayment.processor.lastName}`
          : 'System',
      },
      organization: {
        name: organization?.name || process.env.APP_NAME,
        phone: organization?.phone,
        email: organization?.email,
        address: organization?.address,
      },
      branch: {
        name: branch?.name,
        code: branch?.code,
      },
    };
  }

  async reverseRepayment(repaymentId, organizationId, payload) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.reverseRepayment(repaymentId, organizationId, payload);
    }
    throw new AppError('Loan repayment reversal requires v2 ledger schema.', 400);
  }

  async getArrearsReport(organizationId, query = {}) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getArrearsReport(organizationId, query);
    }
    const today = new Date().toISOString().slice(0, 10);
    const overdue = await LoanRepayment.findAll({
      where: { organizationId, status: { [Op.in]: ['pending', 'partial', 'overdue'] }, dueDate: { [Op.lt]: today } },
      include: [{ model: Loan, as: 'loan', include: [{ model: Member, as: 'member' }] }],
    });
    const byLoan = new Map();
    for (const r of overdue) {
      if (!r.loan) continue;
      if (!byLoan.has(r.loanId)) {
        const dpd = Math.max(1, Math.floor((new Date() - new Date(r.dueDate)) / 86400000));
        byLoan.set(r.loanId, {
          loanId: r.loanId,
          loanNumber: r.loan.loanNumber,
          memberId: r.loan.memberId,
          memberNumber: r.loan.member?.memberNumber || '',
          memberName: `${r.loan.member?.firstName || ''} ${r.loan.member?.lastName || ''}`.trim(),
          phone: r.loan.member?.phone || '',
          principalAmount: parseFloat(r.loan.principalAmount || 0),
          balanceAmount: parseFloat(r.loan.principalBalance || 0),
          overdueInstallments: 0,
          overdueAmount: 0,
          pendingPenalties: 0,
          daysPastDue: dpd,
          riskBucket: dpd > 90 ? 'Substandard / Doubtful' : dpd > 30 ? 'Substandard (31 - 90 days)' : 'Watch (1 - 30 days)',
          status: r.loan.status,
        });
      }
      const item = byLoan.get(r.loanId);
      item.overdueInstallments += 1;
      item.overdueAmount = formatAmount(item.overdueAmount + (parseFloat(r.dueAmount || 0) - parseFloat(r.amountPaid || 0)));
    }
    const items = [...byLoan.values()];
    return {
      summary: {
        totalArrearsLoans: items.length,
        totalOverdueAmount: formatAmount(items.reduce((s, x) => s + x.overdueAmount, 0)),
        totalAtRiskBalance: formatAmount(items.reduce((s, x) => s + x.balanceAmount, 0)),
        totalPendingPenalties: 0,
      },
      items,
    };
  }

  async getLoanStatement(id, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      return loanSnakeService.getLoanStatement(id, organizationId);
    }
    const loan = await this.getById(id, organizationId);
    const { schedule } = await this.getRepaymentSchedule(id, organizationId);
    return {
      organization: { name: process.env.APP_NAME || 'Imara SACCO' },
      loan,
      schedule,
      ledger: [],
      penalties: [],
      totals: {
        totalDisbursed: parseFloat(loan.principalAmount || 0),
        totalRepaid: parseFloat(loan.totalPaid || 0),
        closingBalance: parseFloat(loan.principalBalance || 0),
      },
      clearance: {
        isCleared: loan.status === LOAN_STATUSES.COMPLETED,
        clearanceCertificateNo: loan.status === LOAN_STATUSES.COMPLETED ? `CLR-${loan.loanNumber}` : null,
      },
    };
  }

  // ─── Private helpers ─────────────────────────────────────────────
  _calculateLoanFigures(principal, rate, method, termMonths) {
    let interestAmount, totalRepayable, monthlyInstallment;
    if (method === 'flat') {
      interestAmount = formatAmount(calculateSimpleInterest(principal, rate, termMonths));
      totalRepayable = formatAmount(principal + interestAmount);
      monthlyInstallment = formatAmount(totalRepayable / termMonths);
    } else {
      monthlyInstallment = formatAmount(calculateEMI(principal, rate, termMonths));
      totalRepayable = formatAmount(monthlyInstallment * termMonths);
      interestAmount = formatAmount(totalRepayable - principal);
    }
    return { interestAmount, totalRepayable, monthlyInstallment };
  }

  async _generateRepaymentSchedule(loan, firstRepaymentDate, t) {
    const scheduleRows = [];
    const { principalAmount, interestRate, interestMethod, termMonths, monthlyInstallment } = loan;
    let remainingPrincipal = parseFloat(principalAmount);

    for (let i = 1; i <= termMonths; i++) {
      const dueDate = new Date(firstRepaymentDate);
      dueDate.setMonth(dueDate.getMonth() + (i - 1));

      let interestDue, principalDue;
      if (interestMethod === 'reducing_balance') {
        interestDue = formatAmount(remainingPrincipal * (interestRate / 100 / 12));
        principalDue = formatAmount(Math.min(monthlyInstallment - interestDue, remainingPrincipal));
      } else {
        interestDue = formatAmount((parseFloat(principalAmount) * (interestRate / 100) * (termMonths / 12)) / termMonths);
        principalDue = formatAmount(parseFloat(principalAmount) / termMonths);
      }

      remainingPrincipal = formatAmount(Math.max(0, remainingPrincipal - principalDue));

      scheduleRows.push({
        organizationId: loan.organizationId,
        loanId: loan.id,
        memberId: loan.memberId,
        reference: generateTransactionRef(),
        installmentNumber: i,
        dueDate: dueDate.toISOString().split('T')[0],
        dueAmount: formatAmount(principalDue + interestDue),
        principalDue,
        interestDue,
        penaltyDue: 0,
        amountPaid: 0,
        principalPaid: 0,
        interestPaid: 0,
        penaltyPaid: 0,
        status: 'pending',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }

    await LoanRepayment.bulkCreate(scheduleRows, { transaction: t });
  }

  async _getMemberTotalSavings(memberId, organizationId) {
    const [[result]] = await sequelize.query(
      `SELECT SUM(balance) as total FROM savings_accounts WHERE memberId = ? AND organizationId = ? AND status = 'active' AND deletedAt IS NULL`,
      { replacements: [memberId, organizationId] }
    );
    return parseFloat(result?.total || 0);
  }

  async _getLoanOrThrow(loanId, organizationId) {
    const loan = await Loan.findOne({ where: { id: loanId, organizationId } });
    if (!loan) throw new NotFoundError('Loan not found.');
    return loan;
  }

  async _nextLoanNumber(organizationId) {
    const count = await Loan.count({ where: { organizationId }, paranoid: false });
    const year = new Date().getFullYear();
    return `LN-${year}${String(count + 1).padStart(5, '0')}`;
  }
}

export default new LoanService();
