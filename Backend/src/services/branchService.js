import crypto from 'crypto';
import { branchRepository } from '../repositories/index.js';
import { sequelize, Branch, Member, SavingsAccount, Loan } from '../models/index.js';
import { ConflictError, ForbiddenError } from '../utils/errors.js';
import { getPagination, getOrderClause } from '../utils/helpers.js';
import { getDbSchema, safeQuery, safeScalar } from '../utils/schemaHelper.js';

class BranchService {
  async create(organizationId, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const code = String(data.code || '').toUpperCase();
      const exists = await safeScalar(`SELECT COUNT(*) AS total FROM branches WHERE organization_id = ? AND code = ?`, [organizationId, code]);
      if (exists > 0) throw new ConflictError('A branch with this code already exists in your organization.');
      const id = crypto.randomUUID();
      await sequelize.query(
        `INSERT INTO branches (id, organization_id, name, code, phone, email, location, manager_name, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id, organizationId, data.name, code, data.phone || null, data.email || null,
            data.location || data.address || '', data.managerName || null,
          ],
        }
      );
      return { id, name: data.name, code, phone: data.phone, email: data.email, location: data.location || data.address || '', status: 'active' };
    }
    const exists = await branchRepository.existsByCode(organizationId, data.code);
    if (exists) throw new ConflictError('A branch with this code already exists in your organization.');

    return branchRepository.create({ ...data, organizationId, code: data.code.toUpperCase() });
  }

  async list(organizationId, query = {}) {
    const { page, limit, offset } = getPagination(query);
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const params = [organizationId];
      let extra = '';
      if (query.status) { extra += ' AND LOWER(status) = ?'; params.push(String(query.status).toLowerCase()); }
      const total = await safeScalar(`SELECT COUNT(*) AS total FROM branches WHERE organization_id = ? ${extra}`, params);
      const rows = await safeQuery(
        `SELECT * FROM branches WHERE organization_id = ? ${extra} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );
      return {
        branches: rows.map((b) => ({
          id: b.id,
          organizationId: b.organization_id,
          name: b.name,
          code: b.code,
          phone: b.phone,
          email: b.email,
          address: b.location,
          location: b.location,
          managerName: b.manager_name,
          status: String(b.status || 'ACTIVE').toLowerCase(),
          createdAt: b.created_at,
        })),
        total,
        page,
        limit,
      };
    }

    const { rows: branches, count: total } = await Branch.findAndCountAll({
      where: { organizationId, ...(query.status && { status: query.status }) },
      limit,
      offset,
      order: getOrderClause(query.sort, ['name', 'createdAt']),
    });
    return { branches, total, page, limit };
  }

  async getById(id, organizationId) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [b] = await safeQuery(`SELECT * FROM branches WHERE id = ? AND organization_id = ? LIMIT 1`, [id, organizationId]);
      return b || null;
    }
    return branchRepository.findOne({ where: { id, organizationId } });
  }

  async update(id, organizationId, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const b = await this.getById(id, organizationId);
      if (!b) throw new Error('Branch not found.');
      await sequelize.query(
        `UPDATE branches SET name = ?, code = ?, phone = ?, email = ?, location = ?, manager_name = ?, status = ?, updated_at = NOW() WHERE id = ?`,
        {
          replacements: [
            data.name ?? b.name,
            data.code ? String(data.code).toUpperCase() : b.code,
            data.phone ?? b.phone,
            data.email ?? b.email,
            data.location ?? data.address ?? b.location,
            data.managerName ?? b.manager_name,
            data.status ? String(data.status).toUpperCase() : b.status,
            b.id,
          ],
        }
      );
      return this.getById(id, organizationId);
    }
    const branch = await branchRepository.findOne({ where: { id, organizationId } });
    if (!branch) throw new Error('Branch not found.');

    if (data.code && data.code.toUpperCase() !== branch.code) {
      const exists = await branchRepository.existsByCode(organizationId, data.code, id);
      if (exists) throw new ConflictError('Branch code already in use.');
      data.code = data.code.toUpperCase();
    }

    await branch.update(data);
    return branch;
  }

  async delete(id, organizationId) {
    const branch = await branchRepository.findOne({ where: { id, organizationId } });
    if (!branch) throw new Error('Branch not found.');

    // Prevent deletion if branch has members
    const memberCount = await Member.count({ where: { branchId: id, organizationId } });
    if (memberCount > 0) {
      throw new ForbiddenError('Cannot delete branch with active members. Transfer members first.');
    }

    await branch.destroy();
    return branch;
  }

  async getStats(id, organizationId) {
    const [totalMembers, activeMembers, savingsCount, activeLoans] = await Promise.all([
      Member.count({ where: { branchId: id, organizationId } }),
      Member.count({ where: { branchId: id, organizationId, status: 'active' } }),
      SavingsAccount.count({ where: { branchId: id, organizationId, status: 'active' } }),
      Loan.count({ where: { branchId: id, organizationId, status: 'disbursed' } }),
    ]);

    const { sequelize } = await import('../models/index.js');
    const [[savingsSums]] = await sequelize.query(
      `SELECT SUM(balance) as totalSavings FROM savings_accounts WHERE branchId = ? AND organizationId = ? AND status = 'active' AND deletedAt IS NULL`,
      { replacements: [id, organizationId] }
    );

    return {
      totalMembers,
      activeMembers,
      savingsCount,
      activeLoans,
      totalSavings: savingsSums?.totalSavings || 0,
    };
  }

  async assignManager(branchId, organizationId, managerId) {
    const branch = await branchRepository.findOne({ where: { id: branchId, organizationId } });
    if (!branch) throw new Error('Branch not found.');
    await branch.update({ managerId });
    return branch;
  }
}

export default new BranchService();
