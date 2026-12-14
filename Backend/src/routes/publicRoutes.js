import { Router } from 'express';
import publicController from '../controllers/publicController.js';
import validate from '../middlewares/validate.js';
import { publicInquiryRateLimiter } from '../middlewares/rateLimit.js';
import { honeypotGuard, sanitizeTextFields } from '../utils/security.js';
import { publicInquirySchema } from '../validators/operationsValidator.js';

const router = Router();

router.get('/products', publicController.getProducts);

router.post(
  '/inquiries',
  publicInquiryRateLimiter,
  honeypotGuard(['_gotcha', 'website', 'company_url']),
  validate(publicInquirySchema),
  sanitizeTextFields(['fullName', 'employerOrChama', 'message', 'sourcePage']),
  publicController.createInquiry
);

export default router;
