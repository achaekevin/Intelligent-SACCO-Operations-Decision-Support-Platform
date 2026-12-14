import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import loanController from '../controllers/loanController.js';
import { authenticate, authorize, tenantIsolation, requireSelfOrRoles } from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { auditLog } from '../middlewares/auditLog.js';
import { requireIdempotency } from '../middlewares/idempotency.js';
import { resolveMemberIdForUser } from '../utils/schemaHelper.js';
import { verifyUploadedFilesMiddleware } from '../utils/security.js';
import { AppError } from '../utils/errors.js';
import { LOAN_DOC_UPLOAD_DIR } from '../services/loanSnakeService.js';
import {
  applyLoanSchema, approveLoanSchema, rejectLoanSchema, deferLoanSchema, returnLoanSchema, resubmitLoanSchema,
  disburseLoanSchema, repayLoanSchema, reverseRepaymentSchema, addGuarantorSchema, verifyGuarantorQuerySchema,
  loanListQuerySchema, guarantorListQuerySchema,
  assessLoanSchema, collateralSchema, followupSchema, restructureLoanSchema,
  reviewDocumentSchema, applicantDetailsSchema, verifyDetailsSchema,
} from '../validators/loanValidator.js';
import { ROLES } from '../constants/index.js';

const LOAN_DOC_MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

const loanDocStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(LOAN_DOC_UPLOAD_DIR, { recursive: true });
    cb(null, LOAN_DOC_UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const safeExt = LOAN_DOC_MIME_TO_EXT[file.mimetype] || '.bin';
    cb(null, `loan-doc-${Date.now()}-${crypto.randomUUID()}${safeExt}`);
  },
});

const loanDocUpload = multer({
  storage: loanDocStorage,
  limits: { fileSize: (parseInt(process.env.UPLOAD_MAX_SIZE_MB) || 5) * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /\.(jpeg|jpg|png|pdf)$/i;
    const validMime = Object.prototype.hasOwnProperty.call(LOAN_DOC_MIME_TO_EXT, file.mimetype);
    if (allowed.test(path.extname(file.originalname || '')) && validMime) return cb(null, true);
    cb(new AppError('Only verified JPEG, PNG, and PDF files are allowed.', 400));
  },
});

const router = Router();
router.use(authenticate, tenantIsolation);

const loanStaff    = [ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.LOAN_OFFICER, ROLES.ACCOUNTANT];
const loanOfficers = [ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.LOAN_OFFICER];
const approvers    = [ROLES.SACCO_ADMIN, ROLES.MANAGER];
const accountants  = [ROLES.ACCOUNTANT, ROLES.SACCO_ADMIN];
const applicants   = [ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.LOAN_OFFICER, ROLES.MEMBER];

/**
 * @swagger
 * tags:
 *   name: Loans
 *   description: Full loan lifecycle management with maker-checker controls
 */

router.get('/products',                   loanController.getProducts);
router.get('/member-context',             authorize(ROLES.MEMBER), loanController.getMemberContext);
router.get('/member-context/:memberId',   authorize(...loanOfficers), loanController.getMemberContextById);
router.get('/my',                validate(loanListQuerySchema, 'query'), loanController.getMyLoans);
router.get('/guarantors/verify', validate(verifyGuarantorQuerySchema, 'query'), loanController.verifyGuarantorCandidate);
router.get('/guarantors/my',     validate(guarantorListQuerySchema, 'query'), loanController.getMyGuarantorRequests);

router.get('/',              authorize(...loanStaff), validate(loanListQuerySchema, 'query'), loanController.list);
router.get('/stats',         authorize(...loanStaff), loanController.getStats);
router.get('/arrears',       authorize(...loanStaff), loanController.getArrears);
router.get('/guarantors',    authorize(...loanStaff), validate(guarantorListQuerySchema, 'query'), loanController.listGuarantors);
router.get('/guarantors/:memberId/liability', requireSelfOrRoles(loanStaff, 'memberId'), loanController.getGuarantorLiability);

const injectMemberIdIfSelf = async (req, res, next) => {
  try {
    if (req.user?.role === 'member') {
      const mId = await resolveMemberIdForUser({
        organizationId: req.user.organizationId,
        userId: req.user.id,
        email: req.user.email,
        memberId: req.user.memberId,
      });
      if (mId) req.body.memberId = mId;
    }
    return next();
  } catch (err) { return next(err); }
};

router.post('/apply',        authorize(...applicants), requireIdempotency('loan_apply'), injectMemberIdIfSelf, validate(applyLoanSchema), auditLog('create', 'loan'), loanController.apply);
router.get('/:id',           loanController.getById);
router.get('/:id/schedule',  loanController.getSchedule);
router.get('/:id/summary',   loanController.getLoanSummary);
router.get('/:id/statement', loanController.getStatement);

router.post('/:id/assess',            authorize(...loanOfficers), validate(assessLoanSchema), auditLog('assess', 'loan'), loanController.assess);
router.get('/:id/assessment-report',  loanController.getAssessmentReport);
router.get('/:id/collateral',         loanController.listCollateral);
router.post('/:id/collateral',        authorize(...loanOfficers), validate(collateralSchema), auditLog('collateral', 'loan'), loanController.addCollateral);
router.get('/:id/documents',          loanController.listDocuments);
router.post('/:id/documents',         authorize(...applicants), loanController.ensureLoanUploadAccess, loanDocUpload.single('file'), verifyUploadedFilesMiddleware(['image/jpeg', 'image/png', 'application/pdf']), auditLog('upload', 'loan_document'), loanController.uploadDocument);
router.patch('/:id/documents/:docId', authorize(...loanOfficers), validate(reviewDocumentSchema), auditLog('review', 'loan_document'), loanController.reviewDocument);
router.get('/:id/documents/:docId/download', loanController.downloadDocument);
router.patch('/:id/applicant-details', authorize(...applicants), validate(applicantDetailsSchema), auditLog('update', 'loan_applicant_details'), loanController.updateApplicantDetails);
router.patch('/:id/verify-details',    authorize(...loanOfficers), validate(verifyDetailsSchema), auditLog('verify', 'loan_details'), loanController.verifyApplicantDetails);
router.get('/:id/followups',          authorize(...loanOfficers), loanController.listFollowups);
router.post('/:id/followups',         authorize(...loanOfficers), validate(followupSchema), auditLog('followup', 'loan'), loanController.addFollowup);
router.post('/:id/restructure-recommend', authorize(...loanOfficers), validate(restructureLoanSchema), auditLog('restructure', 'loan'), loanController.recommendRestructure);

router.post('/:id/guarantors',        authorize(...applicants), validate(addGuarantorSchema), loanController.addGuarantor);
router.patch('/guarantors/:id/accept',  loanController.acceptGuarantor);
router.patch('/guarantors/:id/decline', loanController.declineGuarantor);
router.patch('/guarantors/:id/release', authorize(...approvers), loanController.releaseGuarantor);

router.patch('/:id/approve',  authorize(...approvers), validate(approveLoanSchema), auditLog('approve', 'loan'), loanController.approve);
router.patch('/:id/reject',   authorize(...approvers), validate(rejectLoanSchema), auditLog('reject', 'loan'), loanController.reject);
router.patch('/:id/defer',    authorize(...loanOfficers), validate(deferLoanSchema), auditLog('defer', 'loan'), loanController.defer);
router.patch('/:id/return',   authorize(...loanOfficers), validate(returnLoanSchema), auditLog('return', 'loan'), loanController.returnApplication);
router.patch('/:id/resubmit', authorize(...applicants), validate(resubmitLoanSchema), auditLog('resubmit', 'loan'), loanController.resubmit);
router.patch('/:id/disburse', authorize(...accountants), requireIdempotency('loan_disburse'), validate(disburseLoanSchema), auditLog('disburse', 'loan'), loanController.disburse);
router.post('/:id/repay',     authorize(ROLES.ACCOUNTANT), requireIdempotency('loan_repay'), validate(repayLoanSchema), auditLog('deposit', 'loan'), loanController.repay);
router.post('/repayments/:repaymentId/reverse', authorize(ROLES.ACCOUNTANT, ROLES.MANAGER, ROLES.SACCO_ADMIN), requireIdempotency('loan_repay_reverse'), validate(reverseRepaymentSchema), auditLog('reverse', 'loan_repayment'), loanController.reverseRepayment);
router.get('/repayments/:repaymentId/receipt', loanController.getRepaymentReceipt);

export default router;
