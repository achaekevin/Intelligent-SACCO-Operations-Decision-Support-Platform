import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { sequelize } from '../models/index.js';
import { authenticate, authorize, tenantIsolation } from '../middlewares/auth.js';
import { auditLog } from '../middlewares/auditLog.js';
import { successResponse, createdResponse } from '../utils/response.js';
import { ROLES } from '../constants/index.js';
import { getDbSchema, safeQuery, safeScalar, ensureGovernanceTables } from '../utils/schemaHelper.js';
import validate from '../middlewares/validate.js';
import { sanitizeTextFields, encryptBackupBuffer, resolveContainedPath } from '../utils/security.js';
import { adminSettingsSchema, backupCreateSchema, workflowUpdateSchema } from '../validators/operationsValidator.js';
import { AppError, NotFoundError, ForbiddenError } from '../utils/errors.js';
import { findDiagnosticByReferenceId, listDiagnostics } from '../utils/errorDiagnostics.js';
import logger from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_ARCHIVE_DIR = path.join(__dirname, '../../backups');

const router = Router();
router.use(authenticate, tenantIsolation, authorize(ROLES.SACCO_ADMIN));

const writeAudit = async (userId, action, entityName, entityId, newValues) => {
  try {
    await sequelize.query(
      `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, created_at)
       VALUES (UUID(), ?, ?, ?, ?, ?, NOW())`,
      { replacements: [userId, action, entityName, entityId || null, JSON.stringify(newValues || {})] }
    );
  } catch (err) {
    logger.warn('Admin audit insert failed', { action, entityName, error: err.message });
  }
};

// ─── Roles & Permissions Matrix ───────────────────────────────────────────────
router.get('/roles-permissions', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      return successResponse(res, { data: { roles: [], permissions: [], assignments: [] } });
    }
    const roles = await safeQuery(
      `SELECT id, name, code, description, is_system FROM roles WHERE organization_id = ? ORDER BY name ASC`,
      [req.user.organizationId]
    );
    const permissions = await safeQuery(
      `SELECT id, module, name, code, description FROM permissions ORDER BY module ASC, name ASC`
    );
    const rp = await safeQuery(`SELECT role_id, permission_id FROM role_permissions`);
    const map = {};
    for (const row of rp) {
      if (!map[row.role_id]) map[row.role_id] = [];
      map[row.role_id].push(row.permission_id);
    }
    return successResponse(res, {
      data: {
        roles: roles.map((r) => ({ ...r, permissionIds: map[r.id] || [] })),
        permissions,
      },
    });
  } catch (err) { next(err); }
});

router.put('/roles/:roleId/permissions', auditLog('update', 'role_permissions'), async (req, res, next) => {
  try {
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) throw new AppError('Role permission editor requires v2 schema.', 400);
    const { permissionIds = [] } = req.body;
    const [role] = await safeQuery(
      `SELECT * FROM roles WHERE id = ? AND organization_id = ? LIMIT 1`,
      [req.params.roleId, req.user.organizationId]
    );
    if (!role) throw new NotFoundError('Role not found.');
    if (role.code === 'SYSTEM_ADMIN' && permissionIds.length === 0) {
      throw new ForbiddenError('Cannot remove all permissions from System Administrator.');
    }

    const t = await sequelize.transaction();
    try {
      await sequelize.query(`DELETE FROM role_permissions WHERE role_id = ?`, {
        replacements: [role.id],
        transaction: t,
      });
      for (const pid of permissionIds) {
        await sequelize.query(
          `INSERT IGNORE INTO role_permissions (role_id, permission_id, assigned_at) VALUES (?, ?, NOW())`,
          { replacements: [role.id, pid], transaction: t }
        );
      }
      await t.commit();
    } catch (e) {
      await t.rollback();
      throw e;
    }

    await writeAudit(req.user.id, 'ROLE_PERMISSIONS_UPDATED', 'roles', role.id, {
      roleCode: role.code,
      permissionCount: permissionIds.length,
    });
    return successResponse(res, { message: `Updated permissions for ${role.name}.`, data: { roleId: role.id, permissionIds } });
  } catch (err) { next(err); }
});

// ─── System Settings, Limits, Charges & M-Pesa Integration ────────────────────
router.get('/settings', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) {
      return successResponse(res, { data: { settings: [], map: {} } });
    }
    const rows = await safeQuery(
      `SELECT setting_key, setting_value, data_type, description, updated_at
       FROM organization_settings WHERE organization_id = ? ORDER BY setting_key ASC`,
      [req.user.organizationId]
    );
    const map = {};
    for (const r of rows) map[r.setting_key] = r.setting_value;
    return successResponse(res, { data: { settings: rows, map } });
  } catch (err) { next(err); }
});

router.put('/settings', validate(adminSettingsSchema), auditLog('update', 'organization_settings'), async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const schema = await getDbSchema();
    if (!schema.isSnakeCase) throw new AppError('Settings store requires v2 schema.', 400);
    const entries = req.body.settings || req.body;
    const pairs = Array.isArray(entries)
      ? entries
      : Object.entries(entries).map(([key, value]) => ({ key, value }));

    for (const item of pairs) {
      const k = String(item.key || item.setting_key || '').trim();
      if (!k) continue;
      const v = String(item.value ?? item.setting_value ?? '');
      const dt = item.dataType || (v === 'true' || v === 'false' ? 'boolean' : !Number.isNaN(Number(v)) && v !== '' ? 'number' : 'string');
      const [exists] = await safeQuery(
        `SELECT id FROM organization_settings WHERE organization_id = ? AND setting_key = ? LIMIT 1`,
        [req.user.organizationId, k]
      );
      if (exists) {
        await sequelize.query(
          `UPDATE organization_settings SET setting_value = ?, data_type = ?, updated_at = NOW() WHERE id = ?`,
          { replacements: [v, dt, exists.id] }
        );
      } else {
        await sequelize.query(
          `INSERT INTO organization_settings (id, organization_id, setting_key, setting_value, data_type, description, updated_at)
           VALUES (UUID(), ?, ?, ?, ?, ?, NOW())`,
          { replacements: [req.user.organizationId, k, v, dt, item.description || k] }
        );
      }
    }

    await writeAudit(req.user.id, 'SYSTEM_SETTINGS_UPDATED', 'organization_settings', req.user.organizationId, {
      updatedKeys: pairs.map((p) => p.key || p.setting_key),
    });
    const rows = await safeQuery(
      `SELECT setting_key, setting_value, data_type, description, updated_at
       FROM organization_settings WHERE organization_id = ? ORDER BY setting_key ASC`,
      [req.user.organizationId]
    );
    const map = {};
    for (const r of rows) map[r.setting_key] = r.setting_value;
    return successResponse(res, { message: 'System configuration updated.', data: { settings: rows, map } });
  } catch (err) { next(err); }
});

// ─── Savings Products Configuration ───────────────────────────────────────────
router.get('/products/savings', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const rows = await safeQuery(
      `SELECT * FROM savings_products WHERE organization_id = ? ORDER BY name ASC`,
      [req.user.organizationId]
    );
    return successResponse(res, { data: rows });
  } catch (err) { next(err); }
});

router.post('/products/savings', auditLog('create', 'savings_product'), async (req, res, next) => {
  try {
    const {
      name, code, description = '', interestRate = 5, interestPostingFrequency = 'ANNUALLY',
      minBalance = 500, minDeposit = 100, allowWithdrawal = true, status = 'ACTIVE',
    } = req.body;
    if (!name || !code) throw new AppError('Product name and code are required.', 400);
    const id = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO savings_products (id, organization_id, name, code, description, interest_rate, interest_posting_frequency, min_balance, min_deposit, allow_withdrawal, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      {
        replacements: [
          id, req.user.organizationId, name, String(code).toUpperCase(), description,
          parseFloat(interestRate), String(interestPostingFrequency).toUpperCase(),
          parseFloat(minBalance), parseFloat(minDeposit), allowWithdrawal ? 1 : 0, String(status).toUpperCase(),
        ],
      }
    );
    await writeAudit(req.user.id, 'SAVINGS_PRODUCT_CREATED', 'savings_products', id, { name, code });
    return createdResponse(res, { message: 'Savings product created.', data: { id, name, code } });
  } catch (err) { next(err); }
});

router.patch('/products/savings/:id', auditLog('update', 'savings_product'), async (req, res, next) => {
  try {
    const [existing] = await safeQuery(
      `SELECT * FROM savings_products WHERE id = ? AND organization_id = ? LIMIT 1`,
      [req.params.id, req.user.organizationId]
    );
    if (!existing) throw new NotFoundError('Savings product not found.');
    const b = req.body;
    await sequelize.query(
      `UPDATE savings_products SET
        name = ?, description = ?, interest_rate = ?, interest_posting_frequency = ?,
        min_balance = ?, min_deposit = ?, allow_withdrawal = ?, status = ?, updated_at = NOW()
       WHERE id = ?`,
      {
        replacements: [
          b.name ?? existing.name,
          b.description ?? existing.description,
          b.interestRate !== undefined ? parseFloat(b.interestRate) : existing.interest_rate,
          b.interestPostingFrequency ? String(b.interestPostingFrequency).toUpperCase() : existing.interest_posting_frequency,
          b.minBalance !== undefined ? parseFloat(b.minBalance) : existing.min_balance,
          b.minDeposit !== undefined ? parseFloat(b.minDeposit) : existing.min_deposit,
          b.allowWithdrawal !== undefined ? (b.allowWithdrawal ? 1 : 0) : existing.allow_withdrawal,
          b.status ? String(b.status).toUpperCase() : existing.status,
          existing.id,
        ],
      }
    );
    await writeAudit(req.user.id, 'SAVINGS_PRODUCT_UPDATED', 'savings_products', existing.id, b);
    return successResponse(res, { message: 'Savings product updated.' });
  } catch (err) { next(err); }
});

// ─── Loan Products & Interest Rates Configuration ─────────────────────────────
router.get('/products/loans', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const rows = await safeQuery(
      `SELECT * FROM loan_products WHERE organization_id = ? ORDER BY name ASC`,
      [req.user.organizationId]
    );
    return successResponse(res, { data: rows });
  } catch (err) { next(err); }
});

router.post('/products/loans', auditLog('create', 'loan_product'), async (req, res, next) => {
  try {
    const {
      name, code, interestRate = 12, interestType = 'REDUCING_BALANCE',
      minAmount = 1000, maxAmount = 1000000, minDurationMonths = 1, maxDurationMonths = 48,
      maxMultiplierOfSavings = 3, penaltyRate = 2, status = 'ACTIVE',
    } = req.body;
    if (!name || !code) throw new AppError('Loan product name and code are required.', 400);
    const id = crypto.randomUUID();
    await sequelize.query(
      `INSERT INTO loan_products (id, organization_id, name, code, interest_rate, interest_type, min_amount, max_amount, min_duration_months, max_duration_months, max_multiplier_of_savings, penalty_rate, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      {
        replacements: [
          id, req.user.organizationId, name, String(code).toUpperCase(),
          parseFloat(interestRate), String(interestType).toUpperCase(),
          parseFloat(minAmount), parseFloat(maxAmount),
          parseInt(minDurationMonths, 10), parseInt(maxDurationMonths, 10),
          parseFloat(maxMultiplierOfSavings), parseFloat(penaltyRate), String(status).toUpperCase(),
        ],
      }
    );
    await writeAudit(req.user.id, 'LOAN_PRODUCT_CREATED', 'loan_products', id, { name, code, interestRate });
    return createdResponse(res, { message: 'Loan product created.', data: { id, name, code } });
  } catch (err) { next(err); }
});

router.patch('/products/loans/:id', auditLog('update', 'loan_product'), async (req, res, next) => {
  try {
    const [existing] = await safeQuery(
      `SELECT * FROM loan_products WHERE id = ? AND organization_id = ? LIMIT 1`,
      [req.params.id, req.user.organizationId]
    );
    if (!existing) throw new NotFoundError('Loan product not found.');
    const b = req.body;
    await sequelize.query(
      `UPDATE loan_products SET
        name = ?, interest_rate = ?, interest_type = ?, min_amount = ?, max_amount = ?,
        min_duration_months = ?, max_duration_months = ?, max_multiplier_of_savings = ?,
        penalty_rate = ?, status = ?, updated_at = NOW()
       WHERE id = ?`,
      {
        replacements: [
          b.name ?? existing.name,
          b.interestRate !== undefined ? parseFloat(b.interestRate) : existing.interest_rate,
          b.interestType ? String(b.interestType).toUpperCase() : existing.interest_type,
          b.minAmount !== undefined ? parseFloat(b.minAmount) : existing.min_amount,
          b.maxAmount !== undefined ? parseFloat(b.maxAmount) : existing.max_amount,
          b.minDurationMonths !== undefined ? parseInt(b.minDurationMonths, 10) : existing.min_duration_months,
          b.maxDurationMonths !== undefined ? parseInt(b.maxDurationMonths, 10) : existing.max_duration_months,
          b.maxMultiplierOfSavings !== undefined ? parseFloat(b.maxMultiplierOfSavings) : existing.max_multiplier_of_savings,
          b.penaltyRate !== undefined ? parseFloat(b.penaltyRate) : existing.penalty_rate,
          b.status ? String(b.status).toUpperCase() : existing.status,
          existing.id,
        ],
      }
    );
    await writeAudit(req.user.id, 'LOAN_PRODUCT_UPDATED', 'loan_products', existing.id, b);
    return successResponse(res, { message: 'Loan product updated.' });
  } catch (err) { next(err); }
});

// ─── Security Activity Monitoring ─────────────────────────────────────────────
router.get('/security-summary', async (req, res, next) => {
  try {
    const orgId = req.user.organizationId;
    const loginHistory = await safeQuery(
      `SELECT lh.id, lh.login_status, lh.ip_address, lh.failure_reason, lh.created_at,
              u.email, u.first_name, u.last_name
       FROM login_history lh
       INNER JOIN users u ON u.id = lh.user_id
       WHERE u.organization_id = ?
       ORDER BY lh.created_at DESC LIMIT 50`,
      [orgId]
    );
    const failed24h = await safeScalar(
      `SELECT COUNT(*) AS total FROM login_history lh INNER JOIN users u ON u.id = lh.user_id
       WHERE u.organization_id = ? AND lh.login_status = 'FAILED' AND lh.created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
      [orgId]
    );
    const accessDenied24h = await safeScalar(
      `SELECT COUNT(*) AS total FROM audit_logs al INNER JOIN users u ON u.id = al.user_id
       WHERE u.organization_id = ? AND al.action = 'access_denied' AND al.created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
      [orgId]
    );
    const lockedUsers = await safeScalar(
      `SELECT COUNT(*) AS total FROM users WHERE organization_id = ? AND status IN ('LOCKED','INACTIVE')`,
      [orgId]
    );
    const recentDenied = await safeQuery(
      `SELECT al.id, al.action, al.entity_name, al.new_values, al.ip_address, al.created_at, u.email
       FROM audit_logs al INNER JOIN users u ON u.id = al.user_id
       WHERE u.organization_id = ? AND al.action IN ('access_denied','login_failed')
       ORDER BY al.created_at DESC LIMIT 25`,
      [orgId]
    );
    return successResponse(res, {
      data: {
        metrics: { failedLogins24h: failed24h, accessDenied24h, lockedUsers },
        loginHistory,
        securityAlerts: recentDenied,
      },
    });
  } catch (err) { next(err); }
});

router.get('/error-diagnostics', async (req, res, next) => {
  try {
    const items = await listDiagnostics({
      organizationId: req.user.organizationId,
      statusCode: req.query.statusCode || null,
      moduleName: req.query.module || null,
      search: req.query.search || null,
      limit: req.query.limit || 50,
    });
    return successResponse(res, { data: items });
  } catch (err) { next(err); }
});

router.get('/error-diagnostics/:referenceId', async (req, res, next) => {
  try {
    const item = await findDiagnosticByReferenceId(req.params.referenceId, req.user.organizationId);
    if (!item) {
      throw new NotFoundError('No error diagnostic record found for that reference ID.');
    }
    return successResponse(res, { data: item });
  } catch (err) { next(err); }
});

// ─── Backup & Recovery Management ─────────────────────────────────────────────
router.get('/backups', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const rows = await safeQuery(
      `SELECT b.*, u.email AS created_by_email
       FROM backup_logs b LEFT JOIN users u ON u.id = b.created_by
       WHERE b.organization_id = ? ORDER BY b.created_at DESC LIMIT 30`,
      [req.user.organizationId]
    );
    return successResponse(res, { data: rows });
  } catch (err) { next(err); }
});

router.post('/backups', validate(backupCreateSchema), sanitizeTextFields(['notes']), auditLog('create', 'backup'), async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const orgId = req.user.organizationId;
    const scope = req.body.scope || 'FULL_ORGANIZATION';
    const counts = {
      members: await safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ?`, [orgId]),
      savingsAccounts: await safeScalar(`SELECT COUNT(*) AS total FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ?`, [orgId]),
      loans: await safeScalar(`SELECT COUNT(*) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`, [orgId]),
      journalEntries: await safeScalar(`SELECT COUNT(*) AS total FROM journal_entries WHERE organization_id = ?`, [orgId]),
      auditLogs: await safeScalar(`SELECT COUNT(*) AS total FROM audit_logs al INNER JOIN users u ON u.id = al.user_id WHERE u.organization_id = ?`, [orgId]),
    };

    const payload = {
      generatedAt: new Date().toISOString(),
      scope,
      counts,
      organization: (await safeQuery(`SELECT * FROM organizations WHERE id = ?`, [orgId]))[0] || null,
      branches: await safeQuery(`SELECT * FROM branches WHERE organization_id = ?`, [orgId]),
      settings: await safeQuery(`SELECT setting_key, setting_value, data_type FROM organization_settings WHERE organization_id = ?`, [orgId]),
      usersSummary: await safeQuery(`SELECT id, email, first_name, last_name, role, status, mfa_enabled, last_login_at FROM users WHERE organization_id = ?`, [orgId]),
      members: scope === 'FINANCIAL_ONLY' ? [] : await safeQuery(`SELECT * FROM members WHERE organization_id = ?`, [orgId]),
      savingsProducts: await safeQuery(`SELECT * FROM savings_products WHERE organization_id = ?`, [orgId]),
      savingsAccounts: scope === 'MEMBERS_ONLY' ? [] : await safeQuery(`SELECT sa.* FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ?`, [orgId]),
      loanProducts: await safeQuery(`SELECT * FROM loan_products WHERE organization_id = ?`, [orgId]),
      loans: scope === 'MEMBERS_ONLY' ? [] : await safeQuery(`SELECT l.* FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`, [orgId]),
      chartOfAccounts: scope === 'MEMBERS_ONLY' ? [] : await safeQuery(`SELECT * FROM chart_of_accounts WHERE organization_id = ?`, [orgId]),
      journalEntries: scope === 'MEMBERS_ONLY' ? [] : await safeQuery(`SELECT * FROM journal_entries WHERE organization_id = ?`, [orgId]),
    };

    const jsonBuf = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
    const gzipped = zlib.gzipSync(jsonBuf);
    const { encrypted, data: archiveBuf } = encryptBackupBuffer(gzipped);
    const checksum = crypto.createHash('sha256').update(archiveBuf).digest('hex');

    const id = crypto.randomUUID();
    const ref = `BKP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(crypto.randomInt(1000, 10000))}`;
    const fileName = `${ref.toLowerCase()}.json.gz${encrypted ? '.enc' : ''}`;

    fs.mkdirSync(BACKUP_ARCHIVE_DIR, { recursive: true });
    const filePath = resolveContainedPath(BACKUP_ARCHIVE_DIR, fileName);
    fs.writeFileSync(filePath, archiveBuf);

    const recordMeta = { ...counts, sha256: checksum, encrypted, sizeBytes: archiveBuf.length };

    await sequelize.query(
      `INSERT INTO backup_logs (id, organization_id, backup_ref, scope, record_counts, status, created_by, file_name, notes, created_at)
       VALUES (?, ?, ?, ?, ?, 'COMPLETED', ?, ?, ?, NOW())`,
      {
        replacements: [
          id, orgId, ref, scope, JSON.stringify(recordMeta), req.user.id, fileName,
          req.body.notes || (encrypted ? 'Encrypted compressed archive snapshot' : 'Compressed archive snapshot'),
        ],
      }
    );
    await writeAudit(req.user.id, 'BACKUP_CREATED', 'backup_logs', id, { backupRef: ref, counts: recordMeta });
    return createdResponse(res, {
      message: `Backup archive ${ref} created (${archiveBuf.length} bytes).`,
      data: { id, backupRef: ref, fileName, scope, recordCounts: recordMeta, encrypted, status: 'COMPLETED' },
    });
  } catch (err) { next(err); }
});

router.get('/backups/:id/download', async (req, res, next) => {
  try {
    const [bkp] = await safeQuery(
      `SELECT * FROM backup_logs WHERE id = ? AND organization_id = ? LIMIT 1`,
      [req.params.id, req.user.organizationId]
    );
    if (!bkp) throw new NotFoundError('Backup record not found.');

    if (bkp.file_name) {
      try {
        const archivePath = resolveContainedPath(BACKUP_ARCHIVE_DIR, bkp.file_name);
        if (fs.existsSync(archivePath)) {
          const archiveData = fs.readFileSync(archivePath);
          const meta = typeof bkp.record_counts === 'string' ? JSON.parse(bkp.record_counts || '{}') : (bkp.record_counts || {});
          if (meta.sha256) {
            const actualHash = crypto.createHash('sha256').update(archiveData).digest('hex');
            if (actualHash !== meta.sha256) {
              throw new AppError('Backup archive integrity checksum mismatch.', 500);
            }
          }
          res.setHeader('Content-Type', bkp.file_name.endsWith('.enc') ? 'application/octet-stream' : 'application/gzip');
          res.setHeader('Content-Disposition', `attachment; filename="${bkp.file_name}"`);
          return res.send(archiveData);
        }
      } catch (fsErr) {
        if (fsErr instanceof AppError) throw fsErr;
      }
    }

    const orgId = req.user.organizationId;
    const snapshot = {
      backupRef: bkp.backup_ref,
      generatedAt: bkp.created_at,
      organization: (await safeQuery(`SELECT * FROM organizations WHERE id = ?`, [orgId]))[0],
      branches: await safeQuery(`SELECT * FROM branches WHERE organization_id = ?`, [orgId]),
      settings: await safeQuery(`SELECT setting_key, setting_value, data_type FROM organization_settings WHERE organization_id = ?`, [orgId]),
      savingsProducts: await safeQuery(`SELECT * FROM savings_products WHERE organization_id = ?`, [orgId]),
      loanProducts: await safeQuery(`SELECT * FROM loan_products WHERE organization_id = ?`, [orgId]),
      chartOfAccounts: await safeQuery(`SELECT * FROM chart_of_accounts WHERE organization_id = ?`, [orgId]),
      membersSummary: await safeQuery(`SELECT id, member_number, first_name, last_name, status, joined_date FROM members WHERE organization_id = ?`, [orgId]),
      counts: bkp.record_counts,
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="${bkp.file_name || 'sacco-backup.json'}"`);
    return res.send(JSON.stringify(snapshot, null, 2));
  } catch (err) { next(err); }
});

// ─── Approval Workflows Configuration ─────────────────────────────────────────
router.get('/workflows', async (req, res, next) => {
  try {
    await ensureGovernanceTables();
    const workflows = await safeQuery(`SELECT * FROM workflows ORDER BY created_at DESC`);
    const steps = await safeQuery(
      `SELECT ws.*, r.name AS role_name, r.code AS role_code
       FROM workflow_steps ws LEFT JOIN roles r ON r.id = ws.approver_role_id
       ORDER BY ws.step_order ASC`
    );
    return successResponse(res, {
      data: workflows.map((w) => ({
        ...w,
        steps: steps.filter((s) => s.workflow_id === w.id),
      })),
    });
  } catch (err) { next(err); }
});

router.patch('/workflows/:id', validate(workflowUpdateSchema), sanitizeTextFields(['name']), auditLog('update', 'workflow'), async (req, res, next) => {
  try {
    const { isActive, name } = req.body;
    const [wf] = await safeQuery(`SELECT * FROM workflows WHERE id = ? LIMIT 1`, [req.params.id]);
    if (!wf) throw new NotFoundError('Workflow not found.');
    await sequelize.query(`UPDATE workflows SET is_active = ?, name = ? WHERE id = ?`, {
      replacements: [isActive !== undefined ? (isActive ? 1 : 0) : wf.is_active, name ?? wf.name, wf.id],
    });
    return successResponse(res, { message: 'Workflow configuration updated.' });
  } catch (err) { next(err); }
});

export default router;
