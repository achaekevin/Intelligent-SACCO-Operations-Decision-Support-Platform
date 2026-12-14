import { Router } from 'express';
import authRoutes from './authRoutes.js';
import organizationRoutes from './organizationRoutes.js';
import branchRoutes from './branchRoutes.js';
import userRoutes from './userRoutes.js';
import memberRoutes from './memberRoutes.js';
import savingsRoutes from './savingsRoutes.js';
import loanRoutes from './loanRoutes.js';
import accountingRoutes from './accountingRoutes.js';
import reportRoutes from './reportRoutes.js';
import mpesaRoutes from './mpesaRoutes.js';
import notificationRoutes from './notificationRoutes.js';
import auditLogRoutes from './auditLogRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import enterpriseRoutes from './enterpriseRoutes.js';
import adminRoutes from './adminRoutes.js';
import operationsRoutes from './operationsRoutes.js';
import shareRoutes from './shareRoutes.js';
import dashboardController from '../controllers/dashboardController.js';
import publicRoutes from './publicRoutes.js';

const router = Router();

router.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'SACCO Management System API is running',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV,
  });
});

router.get('/public/stats', dashboardController.getPublicStats);
router.use('/public', publicRoutes);

router.use('/auth',          authRoutes);
router.use('/organizations', organizationRoutes);
router.use('/branches',      branchRoutes);
router.use('/users',         userRoutes);
router.use('/members',       memberRoutes);
router.use('/savings',       savingsRoutes);
router.use('/loans',         loanRoutes);
router.use('/accounting',    accountingRoutes);
router.use('/reports',       reportRoutes);
router.use('/mpesa',         mpesaRoutes);
router.use('/notifications', notificationRoutes);
router.use('/audit-logs',    auditLogRoutes);
router.use('/dashboard',     dashboardRoutes);
router.use('/enterprise',    enterpriseRoutes);
router.use('/admin',         adminRoutes);
router.use('/operations',    operationsRoutes);
router.use('/shares',        shareRoutes);

export default router;
