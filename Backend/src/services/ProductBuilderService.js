import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { getDbSchema, safeQuery, ensureGovernanceTables, resolveOrganizationId } from '../utils/schemaHelper.js';

export class ProductBuilderService {
  static products = [];

  static async getProducts(typeFilter = null, organizationId = null) {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      return this.products.filter((p) => {
        if (p.organizationId && organizationId && String(p.organizationId) !== String(organizationId)) return false;
        if (typeFilter && typeFilter !== 'ALL' && p.type !== typeFilter) return false;
        return true;
      });
    }

    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const out = [];

    if (!typeFilter || typeFilter === 'ALL' || typeFilter === 'SAVINGS') {
      const savRows = await safeQuery(
        `SELECT * FROM savings_products WHERE organization_id = ? ORDER BY created_at DESC`,
        [orgId]
      );
      for (const s of savRows) {
        out.push({
          id: s.id,
          organizationId: s.organization_id,
          code: s.code,
          name: s.name,
          type: 'SAVINGS',
          interestRate: parseFloat(s.interest_rate || 0),
          minDeposit: parseFloat(s.min_deposit || 0),
          minBalance: parseFloat(s.min_balance || 0),
          interestCalculationMethod: s.interest_posting_frequency || 'ANNUALLY',
          status: s.status,
          description: s.description || '',
          createdAt: s.created_at,
        });
      }
    }

    if (!typeFilter || typeFilter === 'ALL' || typeFilter === 'LOAN') {
      const loanRows = await safeQuery(
        `SELECT * FROM loan_products WHERE organization_id = ? ORDER BY created_at DESC`,
        [orgId]
      );
      for (const l of loanRows) {
        out.push({
          id: l.id,
          organizationId: l.organization_id,
          code: l.code,
          name: l.name,
          type: 'LOAN',
          interestRate: parseFloat(l.interest_rate || 0),
          maxAmount: parseFloat(l.max_amount || 0),
          minAmount: parseFloat(l.min_amount || 0),
          maxRepaymentMonths: parseInt(l.max_duration_months || 36, 10),
          savingsMultiplier: parseFloat(l.max_multiplier_of_savings || 3),
          penaltyRate: parseFloat(l.penalty_rate || 0),
          interestCalculationMethod: l.interest_type || 'REDUCING_BALANCE',
          status: l.status,
          description: `${l.interest_type || 'REDUCING_BALANCE'} · ${l.max_multiplier_of_savings || 3}x savings multiplier`,
          createdAt: l.created_at,
        });
      }
    }

    return out;
  }

  static async createProduct(productData, organizationId = null) {
    const code = (productData.code || `${productData.type}_${Date.now().toString().slice(-4)}`).toUpperCase();
    const schema = await getDbSchema();

    if (!schema.isSnakeCase) {
      const newProduct = {
        id: `prod_${Date.now()}`,
        organizationId: organizationId || null,
        code,
        name: productData.name,
        type: productData.type,
        interestRate: productData.interestRate,
        minDeposit: productData.minDeposit,
        maxAmount: productData.maxAmount,
        withdrawalLockMonths: productData.withdrawalLockMonths,
        gracePeriodMonths: productData.gracePeriodMonths,
        maxRepaymentMonths: productData.maxRepaymentMonths,
        requireGuarantors: productData.requireGuarantors,
        minGuarantorsCount: productData.minGuarantorsCount,
        savingsMultiplier: productData.savingsMultiplier,
        interestCalculationMethod: productData.interestCalculationMethod,
        description: productData.description,
        status: 'ACTIVE',
        createdAt: new Date().toISOString().split('T')[0],
      };
      this.products.push(newProduct);
      return newProduct;
    }

    await ensureGovernanceTables();
    const orgId = await resolveOrganizationId(organizationId);
    const id = crypto.randomUUID();

    if (productData.type === 'SAVINGS') {
      const freq = String(productData.interestCalculationMethod || '').toUpperCase().includes('MONTH') ? 'MONTHLY'
        : String(productData.interestCalculationMethod || '').toUpperCase().includes('QUART') ? 'QUARTERLY'
        : 'ANNUALLY';
      await sequelize.query(
        `INSERT INTO savings_products
         (id, organization_id, name, code, description, interest_rate, interest_posting_frequency, min_balance, min_deposit, allow_withdrawal, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id, orgId, productData.name, code, productData.description || '',
            parseFloat(productData.interestRate ?? 5), freq,
            parseFloat(productData.minDeposit ?? 500), parseFloat(productData.minDeposit ?? 100),
          ],
        }
      );
    } else {
      const intType = String(productData.interestCalculationMethod || '').toUpperCase() === 'FLAT' ? 'FLAT' : 'REDUCING_BALANCE';
      await sequelize.query(
        `INSERT INTO loan_products
         (id, organization_id, name, code, interest_rate, interest_type, min_amount, max_amount, min_duration_months, max_duration_months, max_multiplier_of_savings, penalty_rate, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1000, ?, 1, ?, ?, 2.0, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id, orgId, productData.name, code, parseFloat(productData.interestRate ?? 12), intType,
            parseFloat(productData.maxAmount ?? 1000000), parseInt(productData.maxRepaymentMonths ?? 36, 10),
            parseFloat(productData.savingsMultiplier ?? 3),
          ],
        }
      );
    }

    return {
      id,
      organizationId: orgId,
      code,
      name: productData.name,
      type: productData.type,
      interestRate: parseFloat(productData.interestRate ?? 0),
      status: 'ACTIVE',
      createdAt: new Date().toISOString().split('T')[0],
    };
  }

  static updateProduct(id, updated) {
    const idx = this.products.findIndex((p) => p.id === id);
    if (idx !== -1) {
      this.products[idx] = { ...this.products[idx], ...updated };
      return this.products[idx];
    }
    return null;
  }

  static toggleProductStatus(id) {
    const p = this.products.find((item) => item.id === id);
    if (p) {
      p.status = p.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      return p;
    }
    return null;
  }
}

export default ProductBuilderService;
