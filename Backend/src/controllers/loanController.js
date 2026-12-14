import path from 'path';
import loanService from '../services/loanService.js';
import { successResponse, createdResponse, paginatedResponse } from '../utils/response.js';
import { resolveMemberIdForUser, assertMemberOwnership } from '../utils/schemaHelper.js';
import { ForbiddenError, AppError } from '../utils/errors.js';

const getActorMemberId = async (req) => {
  return resolveMemberIdForUser({
    organizationId: req.user.organizationId,
    userId: req.user.id,
    email: req.user.email,
    memberId: req.user.memberId,
  });
};

class LoanController {
  async getProducts(req, res, next) {
    try {
      const products = await loanService.getProducts(req.user.organizationId);
      return successResponse(res, { data: products });
    } catch (err) { next(err); }
  }

  async getMemberContext(req, res, next) {
    try {
      const ownMemberId = await getActorMemberId(req);
      if (!ownMemberId) throw new ForbiddenError('No member profile linked to your account.');
      const context = await loanService.getMemberLoanContext(ownMemberId, req.user.organizationId);
      return successResponse(res, { data: context });
    } catch (err) { next(err); }
  }

  async getMemberContextById(req, res, next) {
    try {
      const targetMemberId = String(req.params.memberId || '').trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetMemberId)) {
        throw new AppError('Valid member ID is required.', 400);
      }
      const context = await loanService.getMemberLoanContext(targetMemberId, req.user.organizationId);
      return successResponse(res, { data: context });
    } catch (err) { next(err); }
  }

  async verifyGuarantorCandidate(req, res, next) {
    try {
      const borrowerMemberId =
        req.user.role === 'member'
          ? await getActorMemberId(req)
          : (req.query.borrowerMemberId || null);
      const result = await loanService.verifyGuarantorCandidate(req.user.organizationId, {
        memberNumber: req.query.memberNumber,
        borrowerMemberId,
        amountGuaranteed: req.query.amount ? parseFloat(req.query.amount) : 0,
      });
      return successResponse(res, { data: result });
    } catch (err) { next(err); }
  }

  async apply(req, res, next) {
    try {
      const payload = { ...req.body };
      if (req.user.role === 'member') {
        const ownMemberId = await getActorMemberId(req);
        if (!ownMemberId) throw new ForbiddenError('No member profile linked to your account.');
        payload.memberId = ownMemberId;
        payload.intakeChannel = 'MEMBER_PORTAL';
        if (payload.declarationAccepted !== true) {
          throw new AppError('You must accept the Loan Applicant Declaration before submitting your application.', 400);
        }
      } else {
        if (!payload.memberId) {
          throw new AppError('Member is required for loan application.', 400);
        }
        payload.intakeChannel = payload.intakeChannel === 'MEMBER_PORTAL' ? 'MEMBER_PORTAL' : 'STAFF_ASSISTED';
      }
      const loan = await loanService.apply(req.user.organizationId, req.user.branchId, payload, req.user);
      return createdResponse(res, { message: 'Loan application submitted successfully.', data: loan });
    } catch (err) { next(err); }
  }

  async getMyLoans(req, res, next) {
    try {
      const ownMemberId = await getActorMemberId(req);
      if (!ownMemberId) return paginatedResponse(res, { data: [], total: 0, page: 1, limit: 20 });
      const result = await loanService.list(req.user.organizationId, { ...req.query, memberId: ownMemberId });
      // Omit sensitive internal credit appraisal commentary from member portal payload
      const memberSafeLoans = (result.loans || []).map(({ appraisal, ...safeLoan }) => safeLoan);
      return paginatedResponse(res, { data: memberSafeLoans, total: result.total, page: result.page, limit: result.limit });
    } catch (err) { next(err); }
  }

  async getMyGuarantorRequests(req, res, next) {
    try {
      const ownMemberId = await getActorMemberId(req);
      if (!ownMemberId) return paginatedResponse(res, { data: [], total: 0, page: 1, limit: 20 });
      const result = await loanService.listGuarantors(req.user.organizationId, { ...req.query, memberId: ownMemberId });
      return paginatedResponse(res, { data: result.guarantors, total: result.total, page: result.page, limit: result.limit });
    } catch (err) { next(err); }
  }

  async list(req, res, next) {
    try {
      const result = await loanService.list(req.user.organizationId, req.query);
      return paginatedResponse(res, { data: result.loans, total: result.total, page: result.page, limit: result.limit });
    } catch (err) { next(err); }
  }

  async getById(req, res, next) {
    try {
      const loan = await loanService.getById(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') {
        await assertMemberOwnership(req, loan.memberId);
        const { appraisal, ...memberSafeLoan } = loan;
        return successResponse(res, { data: memberSafeLoan });
      }
      return successResponse(res, { data: loan });
    } catch (err) { next(err); }
  }

  async assess(req, res, next) {
    try {
      const result = await loanService.assessAndRecommend(req.params.id, req.user.organizationId, req.user, req.body);
      return successResponse(res, { message: 'Loan appraisal recorded and routed for decision.', data: result });
    } catch (err) { next(err); }
  }

  async getAssessmentReport(req, res, next) {
    try {
      const report = await loanService.getAssessmentReport(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') {
        await assertMemberOwnership(req, report.loan.memberId);
        // Strip internal officer underwriting appraisal notes from member responses
        const safeReport = {
          ...report,
          appraisal: undefined,
        };
        return successResponse(res, { data: safeReport });
      }
      return successResponse(res, { data: report });
    } catch (err) { next(err); }
  }

  async approve(req, res, next) {
    try {
      const loan = await loanService.approve(req.params.id, req.user.organizationId, req.user, req.body.notes);
      return successResponse(res, { message: 'Loan approved.', data: loan });
    } catch (err) { next(err); }
  }

  async reject(req, res, next) {
    try {
      const loan = await loanService.reject(req.params.id, req.user.organizationId, req.user, req.body.reason);
      return successResponse(res, { message: 'Loan rejected.', data: loan });
    } catch (err) { next(err); }
  }

  async defer(req, res, next) {
    try {
      const loan = await loanService.defer(req.params.id, req.user.organizationId, req.user, req.body);
      return successResponse(res, { message: 'Loan application deferred.', data: loan });
    } catch (err) { next(err); }
  }

  async returnApplication(req, res, next) {
    try {
      const loan = await loanService.returnApplication(req.params.id, req.user.organizationId, req.user, req.body);
      return successResponse(res, { message: 'Loan application returned for correction.', data: loan });
    } catch (err) { next(err); }
  }

  async resubmit(req, res, next) {
    try {
      const existing = await loanService.getById(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, existing.memberId);
      const loan = await loanService.resubmit(req.params.id, req.user.organizationId, req.user, req.body);
      return successResponse(res, { message: 'Loan application resubmitted for review.', data: loan });
    } catch (err) { next(err); }
  }

  async disburse(req, res, next) {
    try {
      const loan = await loanService.disburse(req.params.id, req.user.organizationId, req.user, req.body);
      return successResponse(res, { message: 'Loan disbursed successfully.', data: loan });
    } catch (err) { next(err); }
  }

  async repay(req, res, next) {
    try {
      const loan = await loanService.repay(req.params.id, req.user.organizationId, { ...req.body, processedBy: req.user.id });
      return successResponse(res, { message: 'Repayment recorded successfully.', data: loan });
    } catch (err) { next(err); }
  }

  async getSchedule(req, res, next) {
    try {
      const result = await loanService.getRepaymentSchedule(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, result.loan.memberId);
      return successResponse(res, { data: result });
    } catch (err) { next(err); }
  }

  async addGuarantor(req, res, next) {
    try {
      const loan = await loanService.getById(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, loan.memberId);
      const guarantor = await loanService.addGuarantor(req.params.id, req.user.organizationId, req.body);
      return createdResponse(res, { message: 'Guarantor added.', data: guarantor });
    } catch (err) { next(err); }
  }

  async listGuarantors(req, res, next) {
    try {
      const result = await loanService.listGuarantors(req.user.organizationId, req.query);
      return paginatedResponse(res, { data: result.guarantors, total: result.total, page: result.page, limit: result.limit });
    } catch (err) { next(err); }
  }

  async acceptGuarantor(req, res, next) {
    try {
      const memberId = await getActorMemberId(req);
      const guarantor = await loanService.acceptGuarantor(req.params.id, req.user.organizationId, memberId);
      return successResponse(res, { message: 'Guarantor request accepted.', data: guarantor });
    } catch (err) { next(err); }
  }

  async declineGuarantor(req, res, next) {
    try {
      const memberId = await getActorMemberId(req);
      const guarantor = await loanService.declineGuarantor(req.params.id, req.user.organizationId, memberId);
      return successResponse(res, { message: 'Guarantor request declined.', data: guarantor });
    } catch (err) { next(err); }
  }

  async releaseGuarantor(req, res, next) {
    try {
      const guarantor = await loanService.releaseGuarantor(req.params.id, req.user.organizationId, req.user.id);
      return successResponse(res, { message: 'Guarantor released.', data: guarantor });
    } catch (err) { next(err); }
  }

  async getGuarantorLiability(req, res, next) {
    try {
      const result = await loanService.getGuarantorLiability(req.params.memberId, req.user.organizationId);
      return successResponse(res, { data: result });
    } catch (err) { next(err); }
  }

  async listCollateral(req, res, next) {
    try {
      const loan = await loanService.getById(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, loan.memberId);
      const collateral = await loanService.listCollateral(req.params.id, req.user.organizationId);
      return successResponse(res, { data: collateral });
    } catch (err) { next(err); }
  }

  async addCollateral(req, res, next) {
    try {
      const item = await loanService.addCollateral(req.params.id, req.user.organizationId, req.user.id, req.body);
      return createdResponse(res, { message: 'Collateral documented successfully.', data: item });
    } catch (err) { next(err); }
  }

  async listFollowups(req, res, next) {
    try {
      const list = await loanService.listFollowups(req.params.id, req.user.organizationId);
      return successResponse(res, { data: list });
    } catch (err) { next(err); }
  }

  async addFollowup(req, res, next) {
    try {
      const item = await loanService.addFollowup(req.params.id, req.user.organizationId, req.user, req.body);
      return createdResponse(res, { message: 'Collection follow-up recorded.', data: item });
    } catch (err) { next(err); }
  }

  async recommendRestructure(req, res, next) {
    try {
      const result = await loanService.recommendRestructure(req.params.id, req.user.organizationId, req.user, req.body);
      return createdResponse(res, { message: 'Loan restructuring recommendation submitted for approval.', data: result });
    } catch (err) { next(err); }
  }

  async getStats(req, res, next) {
    try {
      const stats = await loanService.getStats(req.user.organizationId);
      return successResponse(res, { data: stats });
    } catch (err) { next(err); }
  }

  async getLoanSummary(req, res, next) {
    try {
      const summary = await loanService.getLoanRepaymentSummary(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, summary.member?.id || summary.loan?.memberId);
      return successResponse(res, { data: summary });
    } catch (err) { next(err); }
  }

  async getRepaymentReceipt(req, res, next) {
    try {
      const receipt = await loanService.getRepaymentReceipt(req.params.repaymentId, req.user.organizationId);
      if (req.user.role === 'member' && receipt.member?.id) await assertMemberOwnership(req, receipt.member.id);
      return successResponse(res, { data: receipt });
    } catch (err) { next(err); }
  }

  async reverseRepayment(req, res, next) {
    try {
      const result = await loanService.reverseRepayment(req.params.repaymentId, req.user.organizationId, {
        reason: req.body.reason,
        reversedBy: req.user.id,
      });
      return successResponse(res, { message: `Repayment reversed (${result.reversalReference}).`, data: result });
    } catch (err) { next(err); }
  }

  async getArrears(req, res, next) {
    try {
      const report = await loanService.getArrearsReport(req.user.organizationId, req.query);
      return successResponse(res, { data: report });
    } catch (err) { next(err); }
  }

  async getStatement(req, res, next) {
    try {
      const statement = await loanService.getLoanStatement(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') {
        await assertMemberOwnership(req, statement.loan.memberId);
      }
      return successResponse(res, { data: statement });
    } catch (err) { next(err); }
  }

  async listDocuments(req, res, next) {
    try {
      const docs = await loanService.listDocuments(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, docs.memberId);
      return successResponse(res, { data: docs });
    } catch (err) { next(err); }
  }

  async ensureLoanUploadAccess(req, res, next) {
    try {
      const loan = await loanService.getById(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, loan.memberId);
      return next();
    } catch (err) { return next(err); }
  }

  async uploadDocument(req, res, next) {
    try {
      const loan = await loanService.getById(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, loan.memberId);
      const doc = await loanService.uploadDocument(req.params.id, req.user.organizationId, req.user, {
        file: req.file,
        documentId: req.body?.documentId,
        documentType: req.body?.documentType,
        documentLabel: req.body?.documentLabel,
        notes: req.body?.notes,
      });
      return createdResponse(res, { message: 'Loan document uploaded.', data: doc });
    } catch (err) { next(err); }
  }

  async reviewDocument(req, res, next) {
    try {
      const doc = await loanService.reviewDocument(req.params.id, req.params.docId, req.user.organizationId, req.user, req.body);
      return successResponse(res, { message: 'Checklist document status updated.', data: doc });
    } catch (err) { next(err); }
  }

  async downloadDocument(req, res, next) {
    try {
      const fileMeta = await loanService.getDocumentForDownload(req.params.id, req.params.docId, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, fileMeta.memberId);
      const allowedMimes = ['image/jpeg', 'image/png', 'application/pdf'];
      const safeContentType = allowedMimes.includes(fileMeta.mimeType) ? fileMeta.mimeType : 'application/octet-stream';
      const safeFileName = path.basename(String(fileMeta.fileName || 'loan-document')).replace(/[^\w.\-() ]+/g, '_');
      res.setHeader('Content-Type', safeContentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      return res.download(fileMeta.filePath, safeFileName);
    } catch (err) { next(err); }
  }

  async updateApplicantDetails(req, res, next) {
    try {
      const loan = await loanService.getById(req.params.id, req.user.organizationId);
      if (req.user.role === 'member') await assertMemberOwnership(req, loan.memberId);
      const updated = await loanService.updateApplicantDetails(req.params.id, req.user.organizationId, req.user, req.body);
      return successResponse(res, { message: 'Applicant details saved and confirmed for verification.', data: updated });
    } catch (err) { next(err); }
  }

  async verifyApplicantDetails(req, res, next) {
    try {
      const updated = await loanService.verifyApplicantDetails(req.params.id, req.user.organizationId, req.user, req.body);
      return successResponse(res, { message: 'Applicant details verification updated.', data: updated });
    } catch (err) { next(err); }
  }
}
export default new LoanController();
