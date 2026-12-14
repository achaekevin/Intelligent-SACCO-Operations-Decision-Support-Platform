import publicService from '../services/publicService.js';
import { successResponse, createdResponse } from '../utils/response.js';

class PublicController {
  async getProducts(req, res, next) {
    try {
      const data = await publicService.getPublicProducts();
      return successResponse(res, { data });
    } catch (err) {
      return next(err);
    }
  }

  async createInquiry(req, res, next) {
    try {
      const data = await publicService.createPublicInquiry(req.body);
      return createdResponse(res, {
        message: `Inquiry ${data.inquiryNumber} received. Our member desk will contact you shortly.`,
        data,
      });
    } catch (err) {
      return next(err);
    }
  }
}

export default new PublicController();
