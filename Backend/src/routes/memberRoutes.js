import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import memberController from '../controllers/memberController.js';
import { authenticate, authorize, tenantIsolation, requireSelfOrRoles } from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { auditLog } from '../middlewares/auditLog.js';
import { registrationRateLimiter } from '../middlewares/rateLimit.js';
import {
  honeypotGuard,
  sanitizeTextFields,
  verifyUploadedFilesMiddleware,
} from '../utils/security.js';
import {
  registerMemberSchema, updateMemberSchema, updateMyProfileSchema, selfRegisterMemberSchema,
  addNextOfKinSchema, suspendMemberSchema, memberListQuerySchema,
} from '../validators/memberValidator.js';
import { ROLES } from '../constants/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEMBER_DOC_UPLOAD_DIR = path.join(__dirname, '../../uploads/documents');

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'application/pdf': '.pdf',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(MEMBER_DOC_UPLOAD_DIR, { recursive: true });
    cb(null, MEMBER_DOC_UPLOAD_DIR);
  },
  filename: (req, file, cb) => {
    const safeExt = MIME_TO_EXT[file.mimetype] || '.bin';
    cb(null, `${Date.now()}-${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: (parseInt(process.env.UPLOAD_MAX_SIZE_MB) || 5) * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedExt = /\.(jpeg|jpg|png|pdf)$/i;
    const ext = path.extname(file.originalname || '').toLowerCase();
    const validMime = Object.prototype.hasOwnProperty.call(MIME_TO_EXT, file.mimetype);
    if (allowedExt.test(ext) && validMime) return cb(null, true);
    cb(new Error('Only verified JPEG, PNG, and PDF files are allowed.'));
  },
});

const router = Router();

const staffRoles = [ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.LOAN_OFFICER];
const staffReadRoles = [ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.LOAN_OFFICER, ROLES.ACCOUNTANT];

/**
 * @swagger
 * tags:
 *   name: Members
 *   description: Member registration and management
 */

/**
 * @swagger
 * /members/self-register:
 *   post:
 *     summary: Member self-registration (Public endpoint)
 *     tags: [Members]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [firstName, lastName, email, phone, nationalId, dateOfBirth, address, password]
 *             properties:
 *               firstName: { type: string }
 *               lastName: { type: string }
 *               email: { type: string }
 *               phone: { type: string }
 *               nationalId: { type: string }
 *               dateOfBirth: { type: string, format: date }
 *               address: { type: string }
 *               password: { type: string }
 */
router.post(
  '/self-register',
  registrationRateLimiter,
  honeypotGuard(['_gotcha', 'companyWebsite']),
  validate(selfRegisterMemberSchema),
  sanitizeTextFields(['firstName', 'lastName', 'address']),
  memberController.selfRegister
);

// All remaining member endpoints require authentication and tenant isolation
router.use(authenticate, tenantIsolation);

/**
 * @swagger
 * /members:
 *   get:
 *     summary: List members with pagination, search, and filters
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer }
 *       - in: query
 *         name: limit
 *         schema: { type: integer }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *       - in: query
 *         name: status
 *         schema: { type: string, enum: [active, inactive, suspended, pending] }
 *       - in: query
 *         name: branchId
 *         schema: { type: string, format: uuid }
 */
router.get('/', authorize(...staffReadRoles), validate(memberListQuerySchema, 'query'), memberController.list);

/** @swagger
 * /members/stats:
 *   get:
 *     summary: Get member statistics for the organization
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/stats', authorize(...staffReadRoles), memberController.getStats);

/**
 * @swagger
 * /members/search:
 *   get:
 *     summary: Search members by number, ID, phone, name, or account number
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         schema: { type: string }
 *         description: Search query (member number, national ID, phone, name, or account number)
 */
router.get('/search', authorize(...staffReadRoles), memberController.search);

/**
 * @swagger
 * /members/{id}/profile:
 *   get:
 *     summary: Get full member profile with accounts, loans, and transactions
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/:id/profile', requireSelfOrRoles(staffReadRoles, 'id'), memberController.getProfile);

/**
 * @swagger
 * /members:
 *   post:
 *     summary: Register a new member
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.post('/',
  authorize(...staffRoles),
  validate(registerMemberSchema),
  auditLog('create', 'member'),
  memberController.register,
);

/**
 * @swagger
 * /members/{id}:
 *   get:
 *     summary: Get member details with accounts and documents
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/:id', requireSelfOrRoles(staffReadRoles, 'id'), memberController.getById);

/**
 * @swagger
 * /members/{id}:
 *   put:
 *     summary: Update member details
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.put('/me/profile',
  validate(updateMyProfileSchema),
  auditLog('update', 'member_profile'),
  memberController.updateMyProfile,
);

router.put('/:id',
  authorize(...staffRoles),
  validate(updateMemberSchema),
  auditLog('update', 'member'),
  memberController.update,
);

/**
 * @swagger
 * /members/{id}/activate:
 *   patch:
 *     summary: Activate a pending/inactive member
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.patch('/:id/activate',
  authorize(ROLES.SACCO_ADMIN, ROLES.MANAGER),
  auditLog('approve', 'member'),
  memberController.activate,
);

/**
 * @swagger
 * /members/{id}/suspend:
 *   patch:
 *     summary: Suspend a member account
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.patch('/:id/suspend',
  authorize(ROLES.SACCO_ADMIN, ROLES.MANAGER),
  validate(suspendMemberSchema),
  auditLog('update', 'member'),
  memberController.suspend,
);

/**
 * @swagger
 * /members/{id}/next-of-kin:
 *   post:
 *     summary: Add next of kin for a member
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.post('/:id/next-of-kin',
  authorize(...staffRoles),
  validate(addNextOfKinSchema),
  memberController.addNextOfKin,
);

/**
 * @swagger
 * /members/{id}/documents:
 *   post:
 *     summary: Upload a member document
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 */
router.post('/:id/documents',
  authorize(...staffRoles),
  upload.single('document'),
  verifyUploadedFilesMiddleware(['image/jpeg', 'image/png', 'application/pdf']),
  memberController.uploadDocument,
);

/**
 * @swagger
 * /members/{id}/statement:
 *   get:
 *     summary: Get member account statement
 *     tags: [Members]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: startDate
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: endDate
 *         schema: { type: string, format: date }
 */
router.get('/:id/statement', requireSelfOrRoles(staffReadRoles, 'id'), memberController.getStatement);

export default router;
