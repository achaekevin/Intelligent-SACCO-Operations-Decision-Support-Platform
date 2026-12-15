import { sequelize, Organization, Branch, User, Role } from '../models/index.js';
import crypto from 'crypto';
import { organizationRepository } from '../repositories/index.js';
import { NotFoundError, ConflictError } from '../utils/errors.js';
import { redisSet, redisGet, redisDel } from '../config/redis.js';
import { CACHE_TTL, ROLES } from '../constants/index.js';
import { getDbSchema, safeQuery, safeScalar } from '../utils/schemaHelper.js';
import emailService from './emailService.js';
import logger from '../utils/logger.js';

class OrganizationService {
  async register(data) {
    const { 
      name, email, phone, address,
      adminFirstName, adminLastName, adminEmail, adminPhone, adminPassword 
    } = data;

    // Check if organization email already exists
    const existingOrg = await Organization.findOne({ where: { email: email.toLowerCase() } });
    if (existingOrg) {
      throw new ConflictError('An organization with this email already exists.');
    }

    // Check if admin email already exists
    const existingUser = await User.findOne({ where: { email: adminEmail.toLowerCase() } });
    if (existingUser) {
      throw new ConflictError('A user with this email already exists.');
    }

    // Generate organization code (first 3 letters of name + cryptographically random 3 digits)
    const codePrefix = name.substring(0, 3).toUpperCase().replace(/[^A-Z]/g, '');
    const codeNumber = crypto.randomInt(100, 1000);
    let code = `${codePrefix}${codeNumber}`;

    // Ensure code is unique
    let codeExists = await Organization.findOne({ where: { code } });
    while (codeExists) {
      const newNumber = crypto.randomInt(100, 1000);
      code = `${codePrefix}${newNumber}`;
      codeExists = await Organization.findOne({ where: { code } });
    }

    // Create organization
    const organization = await Organization.create({
      name,
      code,
      email: email.toLowerCase(),
      phone,
      address,
      status: 'trial', // Start with trial status
      settings: {
        currency: 'KES',
        timezone: 'Africa/Nairobi',
        interestMethod: 'reducing_balance',
        enableMpesa: false,
        loanApprovalLevels: 2,
      },
    });

    // Create main branch
    const branch = await Branch.create({
      organizationId: organization.id,
      name: 'Main Branch',
      code: 'MAIN',
      address,
      phone,
      email: email.toLowerCase(),
      status: 'active',
      isHeadquarters: true,
    });

    // Find or create SACCO Admin role
    const [roleRecord] = await Role.findOrCreate({
      where: { slug: ROLES.SACCO_ADMIN, organizationId: organization.id },
      defaults: { 
        name: 'SACCO Admin', 
        slug: ROLES.SACCO_ADMIN, 
        description: 'Full access within SACCO',
        isSystem: true 
      },
    });

    // Create admin user
    const adminUser = await User.create({
      organizationId: organization.id,
      branchId: branch.id,
      roleId: roleRecord.id,
      firstName: adminFirstName,
      lastName: adminLastName,
      email: adminEmail.toLowerCase(),
      phone: adminPhone,
      password: adminPassword,
      role: ROLES.SACCO_ADMIN,
      status: 'active',
      isEmailVerified: false,
      mustChangePassword: false,
    });

    // Send welcome email
    try {
      await emailService.sendWelcomeEmail(adminUser, null);
    } catch (error) {
      logger.error('Failed to send welcome email:', error);
    }

    logger.info(`New SACCO registered: ${name} (${code}) with admin: ${adminEmail}`);

    return {
      organization: {
        id: organization.id,
        name: organization.name,
        code: organization.code,
        email: organization.email,
      },
      admin: {
        id: adminUser.id,
        name: `${adminUser.firstName} ${adminUser.lastName}`,
        email: adminUser.email,
      },
    };
  }

  async getById(id) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [org] = await safeQuery(`SELECT * FROM organizations WHERE id = ? LIMIT 1`, [id]);
      if (!org) throw new NotFoundError('Organization not found.');
      const settingsRows = await safeQuery(`SELECT setting_key, setting_value FROM organization_settings WHERE organization_id = ?`, [id]);
      const settings = {};
      for (const s of settingsRows) settings[s.setting_key] = s.setting_value;
      return {
        id: org.id,
        name: org.name,
        code: org.code,
        registrationNumber: org.registration_number,
        taxPin: org.tax_pin,
        email: org.email,
        phone: org.phone,
        website: org.website,
        address: org.address,
        status: String(org.status || 'ACTIVE').toLowerCase(),
        settings,
      };
    }

    const cached = await redisGet(`org:${id}`);
    if (cached) return cached;

    const org = await organizationRepository.findByIdOrThrow(id);
    await redisSet(`org:${id}`, org.toJSON(), CACHE_TTL.MEDIUM);
    return org;
  }

  async update(id, data) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const org = await this.getById(id);
      await sequelize.query(
        `UPDATE organizations SET name = ?, email = ?, phone = ?, address = ?, registration_number = ?, tax_pin = ?, website = ?, updated_at = NOW() WHERE id = ?`,
        {
          replacements: [
            data.name ?? org.name,
            data.email ?? org.email,
            data.phone ?? org.phone,
            data.address ?? org.address,
            data.registrationNumber ?? org.registrationNumber,
            data.taxPin ?? org.taxPin,
            data.website ?? org.website,
            id,
          ],
        }
      );
      return this.getById(id);
    }

    const org = await organizationRepository.findByIdOrThrow(id);

    if (data.code && data.code !== org.code) {
      const exists = await organizationRepository.findByCode(data.code.toUpperCase());
      if (exists) throw new ConflictError('Organization code already in use.');
      data.code = data.code.toUpperCase();
    }

    await org.update(data);
    await redisDel(`org:${id}`);
    return org;
  }

  async updateSettings(id, settings) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      for (const [k, v] of Object.entries(settings || {})) {
        const [ex] = await safeQuery(`SELECT id FROM organization_settings WHERE organization_id = ? AND setting_key = ? LIMIT 1`, [id, k]);
        if (ex) {
          await sequelize.query(`UPDATE organization_settings SET setting_value = ?, updated_at = NOW() WHERE id = ?`, { replacements: [String(v), ex.id] });
        } else {
          await sequelize.query(`INSERT INTO organization_settings (id, organization_id, setting_key, setting_value, data_type, updated_at) VALUES (UUID(), ?, ?, ?, 'string', NOW())`, { replacements: [id, k, String(v)] });
        }
      }
      return this.getById(id);
    }

    const org = await organizationRepository.findByIdOrThrow(id);
    const merged = { ...org.settings, ...settings };
    await org.update({ settings: merged });
    await redisDel(`org:${id}`);
    return org;
  }

  async updateStatus(id, status) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [org] = await safeQuery(`SELECT id FROM organizations WHERE id = ? LIMIT 1`, [id]);
      if (!org) throw new NotFoundError('Organization not found.');
      await sequelize.query(`UPDATE organizations SET status = ?, updated_at = NOW() WHERE id = ?`, {
        replacements: [String(status || 'ACTIVE').toUpperCase(), id],
      });
      await redisDel(`org:${id}`);
      return this.getById(id);
    }
    const org = await organizationRepository.update(id, { status });
    await redisDel(`org:${id}`);
    return org;
  }

  async getStats(id) {
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const [totalMembers, totalBranches, activeSavings, activeLoans] = await Promise.all([
        safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ? AND status = 'ACTIVE'`, [id]),
        safeScalar(`SELECT COUNT(*) AS total FROM branches WHERE organization_id = ? AND status = 'ACTIVE'`, [id]),
        safeScalar(`SELECT COUNT(*) AS total FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ? AND sa.status = 'ACTIVE'`, [id]),
        safeScalar(`SELECT COUNT(*) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ? AND l.status = 'ACTIVE'`, [id]),
      ]);
      return { totalMembers, totalBranches, activeSavings, activeLoans };
    }

    const { Member, SavingsAccount, Loan, Branch: BranchModel } = await import('../models/index.js');
    const [totalMembers, totalBranches, activeSavings, activeLoans] = await Promise.all([
      Member.count({ where: { organizationId: id, status: 'active' } }),
      BranchModel.count({ where: { organizationId: id, status: 'active' } }),
      SavingsAccount.count({ where: { organizationId: id, status: 'active' } }),
      Loan.count({ where: { organizationId: id, status: 'disbursed' } }),
    ]);
    return { totalMembers, totalBranches, activeSavings, activeLoans };
  }

  // Super Admin: list all organizations
  async listAll({ page = 1, limit = 20, status } = {}) {
    const offset = (page - 1) * limit;
    const schema = await getDbSchema();
    if (schema.isSnakeCase) {
      const params = [];
      let extra = '';
      if (status) {
        extra = 'WHERE LOWER(status) = ?';
        params.push(String(status).toLowerCase());
      }
      const count = await safeScalar(`SELECT COUNT(*) AS total FROM organizations ${extra}`, params);
      const rows = await safeQuery(
        `SELECT id, name, code, registration_number AS registrationNumber, tax_pin AS taxPin, email, phone, website, logo_url AS logoUrl, address, LOWER(status) AS status, created_at AS createdAt, updated_at AS updatedAt
         FROM organizations ${extra} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        [...params, limit, offset]
      );
      return { rows, count };
    }
    const where = {};
    if (status) where.status = status;
    return Organization.findAndCountAll({ where, limit, offset, order: [['createdAt', 'DESC']] });
  }
}

export default new OrganizationService();
