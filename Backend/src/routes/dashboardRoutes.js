import { Router } from 'express';
import dashboardController from '../controllers/dashboardController.js';
import { authenticate, tenantIsolation } from '../middlewares/auth.js';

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
router.get('/admin/stats', dashboardController.getAdminStats);

/**
 * @swagger
 * /dashboard/admin/transactions:
 *   get:
 *     summary: Get recent transactions for admin dashboard
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/admin/transactions', dashboardController.getRecentTransactions);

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

/**
 * @swagger
 * /dashboard/teller/stats:
 *   get:
 *     summary: Get teller dashboard statistics (today only)
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/teller/stats', dashboardController.getTellerStats);

/**
 * @swagger
 * /dashboard/teller/transactions:
 *   get:
 *     summary: Get teller recent transactions (today only)
 *     tags: [Dashboard]
 *     security: [{ bearerAuth: [] }]
 */
router.get('/teller/transactions', dashboardController.getTellerTransactions);
router.get('/loan-officer/stats', dashboardController.getLoanOfficerStats);
router.get('/branch-manager/stats', dashboardController.getBranchManagerStats);
router.get('/accountant/stats', dashboardController.getAccountantStats);
router.get('/auditor/stats', dashboardController.getAuditorStats);

export default router;
