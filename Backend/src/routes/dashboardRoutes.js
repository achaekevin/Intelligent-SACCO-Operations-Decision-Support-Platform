import { Router } from 'express';
import dashboardController from '../controllers/dashboardController.js';
import { authenticate, authorize, tenantIsolation } from '../middlewares/auth.js';
import { ROLES } from '../constants/index.js';

const router = Router();
router.use(authenticate, tenantIsolation);

/**
 * @swagger
 * tags:
 *   name: Dashboard
 *   description: Dashboard statistics and data
 */

/**
 * @swagger
 * /dashboard/admin/stats:
 *   get:
 *     summary: Get admin dashboard statistics
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/admin/stats', authorize(ROLES.SACCO_ADMIN), dashboardController.getAdminStats);

/**
 * @swagger
 * /dashboard/admin/transactions:
 *   get:
 *     summary: Get recent transactions for admin dashboard
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/admin/transactions', authorize(ROLES.SACCO_ADMIN), dashboardController.getRecentTransactions);

/**
 * @swagger
 * /dashboard/member/stats:
 *   get:
 *     summary: Get member dashboard statistics
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/member/stats', dashboardController.getMemberStats);

/**
 * @swagger
 * /dashboard/member/transactions:
 *   get:
 *     summary: Get recent transactions for member dashboard
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/member/transactions', dashboardController.getMemberTransactions);
router.get('/member/loans', dashboardController.getMemberLoans);
/**
 * @swagger
 * /dashboard/member/repayments:
 *   get:
 *     summary: Get the authenticated member's repayment history and outstanding loans
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/member/repayments', authorize(ROLES.MEMBER), dashboardController.getMemberRepayments);

/**
 * @swagger
 * /dashboard/charts/savings-growth:
 *   get:
 *     summary: Get savings growth chart data
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/charts/savings-growth', dashboardController.getSavingsGrowth);

/**
 * @swagger
 * /dashboard/charts/member-growth:
 *   get:
 *     summary: Get member growth chart data
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/charts/member-growth', dashboardController.getMemberGrowth);

router.get('/loan-officer/stats', authorize(ROLES.SACCO_ADMIN, ROLES.MANAGER, ROLES.LOAN_OFFICER), dashboardController.getLoanOfficerStats);
router.get('/branch-manager/stats', authorize(ROLES.SACCO_ADMIN, ROLES.MANAGER), dashboardController.getBranchManagerStats);
router.get('/accountant/stats', authorize(ROLES.SACCO_ADMIN, ROLES.ACCOUNTANT), dashboardController.getAccountantStats);

export default router;
