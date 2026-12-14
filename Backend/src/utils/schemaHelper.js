import sequelize from '../config/database.js';
import { ForbiddenError } from './errors.js';
import { ROLES } from '../constants/index.js';

let cachedSchema = null;
let governanceReady = false;
let governancePromise = null;

export const getDbSchema = async () => {
  if (cachedSchema) return cachedSchema;
  try {
    const [tables] = await sequelize.query(
      `SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()`
    );
    const tableSet = new Set(tables.map((t) => t.TABLE_NAME));

    const [memberCols] = await sequelize.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'members'`
    );
    const memberColSet = new Set(memberCols.map((c) => c.COLUMN_NAME));

    cachedSchema = {
      isSnakeCase: memberColSet.has('organization_id'),
      tables: tableSet,
    };
  } catch {
    cachedSchema = { isSnakeCase: false, tables: new Set() };
  }
  return cachedSchema;
};

export const resetSchemaCache = () => {
  cachedSchema = null;
};

export const safeQuery = async (sql, replacements = []) => {
  try {
    const [rows] = await sequelize.query(sql, { replacements });
    return rows || [];
  } catch {
    return [];
  }
};

export const safeScalar = async (sql, replacements = [], field = 'val') => {
  const rows = await safeQuery(sql, replacements);
  if (!rows[0]) return 0;
  if (Object.prototype.hasOwnProperty.call(rows[0], field)) return rows[0][field] ?? 0;
  const firstVal = Object.values(rows[0])[0];
  return firstVal ?? 0;
};

export const resolveOrganizationId = async (preferredOrgId = null) => {
  if (preferredOrgId) return preferredOrgId;
  const rows = await safeQuery(`SELECT id FROM organizations LIMIT 1`);
  return rows[0]?.id || null;
};

/**
 * Resolves the database member.id belonging to the authenticated user.
 */
export const resolveMemberIdForUser = async ({ organizationId, userId, email, memberId } = {}) => {
  if (memberId) return memberId;
  const schema = await getDbSchema();
  const orgId = await resolveOrganizationId(organizationId);
  if (!orgId) return null;

  if (schema.isSnakeCase) {
    if (userId) {
      const byUser = await safeQuery(
        `SELECT id FROM members WHERE organization_id = ? AND user_id = ? LIMIT 1`,
        [orgId, userId]
      );
      if (byUser[0]?.id) return byUser[0].id;
    }
    if (email) {
      const byContact = await safeQuery(
        `SELECT m.id FROM members m
         LEFT JOIN member_contacts mc ON mc.member_id = m.id AND mc.contact_type = 'EMAIL'
         WHERE m.organization_id = ? AND LOWER(mc.contact_value) = LOWER(?) LIMIT 1`,
        [orgId, email]
      );
      if (byContact[0]?.id) return byContact[0].id;
    }
    return null;
  }

  const { Member, User } = await import('../models/index.js');
  if (userId) {
    const userRow = await User.findByPk(userId).catch(() => null);
    if (userRow?.memberId) return userRow.memberId;
  }
  if (email) {
    const memberRow = await Member.findOne({ where: { organizationId: orgId, email: email.toLowerCase() } }).catch(() => null);
    if (memberRow?.id) return memberRow.id;
  }
  return null;
};

/**
 * Throws ForbiddenError if a member role user attempts to access another member's record.
 */
export const assertMemberOwnership = async (req, targetMemberId) => {
  if (!req.user) throw new ForbiddenError('Authentication required.');
  if ((req.user.role || '').toLowerCase() !== ROLES.MEMBER) return;

  const ownMemberId = await resolveMemberIdForUser({
    organizationId: req.user.organizationId,
    userId: req.user.id,
    email: req.user.email,
    memberId: req.user.memberId,
  });

  if (!ownMemberId || String(ownMemberId) !== String(targetMemberId)) {
    throw new ForbiddenError('Members may only access their own financial records.');
  }
};

/**
 * Enforces maker-checker separation: the initiator of a request cannot approve or authorize it.
 */
export const assertMakerChecker = (makerId, checkerId, actionDescription = 'approve your own request') => {
  if (makerId && checkerId && String(makerId) === String(checkerId)) {
    throw new ForbiddenError(`Maker-checker control: You cannot ${actionDescription}.`);
  }
};

/**
 * Safely creates additive governance tables if they do not already exist.
 * Never alters, drops, or resets existing tables or records.
 */
export const ensureGovernanceTables = async () => {
  if (governanceReady) return;
  if (governancePromise) return governancePromise;
  governancePromise = (async () => {
    try {
    const schema = await getDbSchema();
    const existingTables = schema?.tables || new Set();
    let schemaMutated = false;

    const ensureTable = async (tableName, createSql) => {
      if (existingTables.has(tableName)) return;
      await sequelize.query(createSql);
      existingTables.add(tableName);
      schemaMutated = true;
    };

    await ensureTable('approval_requests', `
      CREATE TABLE IF NOT EXISTS approval_requests (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        branch_id VARCHAR(36) NULL,
        request_type VARCHAR(50) NOT NULL,
        entity_id VARCHAR(36) NULL,
        reference_no VARCHAR(80) NOT NULL,
        amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        title VARCHAR(255) NOT NULL,
        reason TEXT NULL,
        maker_id VARCHAR(36) NOT NULL,
        maker_name VARCHAR(150) NULL,
        maker_role VARCHAR(50) NULL,
        checker_id VARCHAR(36) NULL,
        checker_name VARCHAR(150) NULL,
        checker_role VARCHAR(50) NULL,
        decision ENUM('PENDING','APPROVED','REJECTED','RETURNED') NOT NULL DEFAULT 'PENDING',
        decision_notes TEXT NULL,
        metadata JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        decided_at TIMESTAMP NULL,
        INDEX idx_appr_org_dec (organization_id, decision),
        INDEX idx_appr_type (request_type)
      )
    `);

    await ensureTable('support_tickets', `
      CREATE TABLE IF NOT EXISTS support_tickets (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        branch_id VARCHAR(36) NULL,
        member_id VARCHAR(36) NULL,
        user_id VARCHAR(36) NOT NULL,
        ticket_number VARCHAR(50) NOT NULL,
        category VARCHAR(60) NOT NULL,
        subject VARCHAR(200) NOT NULL,
        description TEXT NOT NULL,
        priority ENUM('LOW','MEDIUM','HIGH','URGENT') NOT NULL DEFAULT 'MEDIUM',
        status ENUM('OPEN','IN_REVIEW','ESCALATED','RESOLVED','CLOSED') NOT NULL DEFAULT 'OPEN',
        resolution_notes TEXT NULL,
        assigned_to VARCHAR(36) NULL,
        resolved_by VARCHAR(36) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        resolved_at TIMESTAMP NULL,
        INDEX idx_ticket_org_status (organization_id, status),
        INDEX idx_ticket_member (member_id)
      )
    `);

    await ensureTable('announcements', `
      CREATE TABLE IF NOT EXISTS announcements (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        title VARCHAR(200) NOT NULL,
        message TEXT NOT NULL,
        audience VARCHAR(50) NOT NULL DEFAULT 'ALL',
        priority ENUM('NORMAL','IMPORTANT') NOT NULL DEFAULT 'NORMAL',
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_by VARCHAR(36) NULL,
        created_by_name VARCHAR(150) NULL,
        expires_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_ann_org_active (organization_id, is_active)
      )
    `);

    await ensureTable('loan_appraisals', `
      CREATE TABLE IF NOT EXISTS loan_appraisals (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        loan_id VARCHAR(36) NOT NULL,
        member_id VARCHAR(36) NOT NULL,
        officer_id VARCHAR(36) NOT NULL,
        officer_name VARCHAR(150) NULL,
        monthly_income DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        monthly_expenses DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        requested_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        savings_balance DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        eligibility_score DECIMAL(5,2) NOT NULL DEFAULT 0.00,
        dsr_percent DECIMAL(5,2) NOT NULL DEFAULT 0.00,
        recommendation ENUM('APPROVE','REJECT','DEFER','RETURN') NOT NULL,
        affordability_notes TEXT NULL,
        collateral_verified TINYINT(1) NOT NULL DEFAULT 0,
        guarantors_verified TINYINT(1) NOT NULL DEFAULT 0,
        risk_rating ENUM('LOW','MEDIUM','HIGH') NOT NULL DEFAULT 'MEDIUM',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_appr_loan (loan_id)
      )
    `);

    await ensureTable('loan_followups', `
      CREATE TABLE IF NOT EXISTS loan_followups (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        loan_id VARCHAR(36) NOT NULL,
        member_id VARCHAR(36) NULL,
        officer_id VARCHAR(36) NOT NULL,
        officer_name VARCHAR(150) NULL,
        activity_type ENUM('CALL','VISIT','SMS','PROMISE_TO_PAY','RESTRUCTURE_REQUEST','NOTE') NOT NULL DEFAULT 'CALL',
        outcome VARCHAR(120) NULL,
        next_follow_up_date DATE NULL,
        notes TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_fup_loan (loan_id)
      )
    `);

    await ensureTable('financial_periods', `
      CREATE TABLE IF NOT EXISTS financial_periods (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        period_name VARCHAR(80) NOT NULL,
        start_date DATE NOT NULL,
        end_date DATE NOT NULL,
        status ENUM('OPEN','CLOSED') NOT NULL DEFAULT 'OPEN',
        closed_by VARCHAR(36) NULL,
        closed_at TIMESTAMP NULL,
        closing_notes TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_period_org (organization_id, status)
      )
    `);

    await ensureTable('reconciliations', `
      CREATE TABLE IF NOT EXISTS reconciliations (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        reconciliation_type ENUM('BANK','CASHBOOK','MPESA') NOT NULL,
        statement_date DATE NOT NULL,
        system_balance DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        external_balance DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        variance DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        matched_count INT NOT NULL DEFAULT 0,
        unmatched_count INT NOT NULL DEFAULT 0,
        status ENUM('DRAFT','RECONCILED','APPROVED') NOT NULL DEFAULT 'RECONCILED',
        notes TEXT NULL,
        prepared_by VARCHAR(36) NOT NULL,
        approved_by VARCHAR(36) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        approved_at TIMESTAMP NULL,
        INDEX idx_recon_org (organization_id, reconciliation_type)
      )
    `);

    await ensureTable('backup_logs', `
      CREATE TABLE IF NOT EXISTS backup_logs (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        backup_ref VARCHAR(80) NOT NULL,
        scope VARCHAR(80) NOT NULL DEFAULT 'FULL_ORGANIZATION',
        record_counts JSON NULL,
        status ENUM('COMPLETED','VERIFIED','FAILED') NOT NULL DEFAULT 'COMPLETED',
        created_by VARCHAR(36) NULL,
        file_name VARCHAR(150) NULL,
        notes TEXT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_backup_org (organization_id)
      )
    `);

    await ensureTable('staged_loan_guarantors', `
      CREATE TABLE IF NOT EXISTS staged_loan_guarantors (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        application_id VARCHAR(36) NOT NULL,
        guarantor_member_id VARCHAR(36) NOT NULL,
        guaranteed_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        status ENUM('PENDING','ACCEPTED','REJECTED','RELEASED') NOT NULL DEFAULT 'PENDING',
        responded_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_staged_guar_app (application_id),
        INDEX idx_staged_guar_mem (guarantor_member_id)
      )
    `);

    await ensureTable('staged_loan_collateral', `
      CREATE TABLE IF NOT EXISTS staged_loan_collateral (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        application_id VARCHAR(36) NOT NULL,
        asset_type VARCHAR(100) NOT NULL,
        asset_name VARCHAR(255) NOT NULL,
        estimated_value DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        document_reference VARCHAR(255) NULL,
        status ENUM('PLEDGED','RELEASED','LIQUIDATED') NOT NULL DEFAULT 'PLEDGED',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_staged_coll_app (application_id)
      )
    `);

    await ensureTable('loan_application_documents', `
      CREATE TABLE IF NOT EXISTS loan_application_documents (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        application_id VARCHAR(36) NOT NULL,
        document_type VARCHAR(80) NOT NULL,
        document_label VARCHAR(150) NOT NULL,
        is_required TINYINT(1) NOT NULL DEFAULT 1,
        status ENUM('MISSING','UPLOADED','COMPLETE','RETURNED_FOR_CORRECTION') NOT NULL DEFAULT 'MISSING',
        file_name VARCHAR(255) NULL,
        stored_filename VARCHAR(255) NULL,
        mime_type VARCHAR(120) NULL,
        file_size INT NULL,
        notes TEXT NULL,
        return_reason TEXT NULL,
        uploaded_by VARCHAR(36) NULL,
        uploaded_at TIMESTAMP NULL,
        reviewed_by VARCHAR(36) NULL,
        reviewed_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_loan_doc_app (application_id),
        INDEX idx_loan_doc_org (organization_id)
      )
    `);

    const [allCols] = await sequelize.query(
      `SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME IN ('loan_applications', 'loan_products', 'users', 'mpesa_transactions', 'staged_loan_guarantors', 'loan_guarantors')`
    );
    const colsByTable = {};
    for (const row of allCols || []) {
      if (!colsByTable[row.TABLE_NAME]) colsByTable[row.TABLE_NAME] = new Set();
      colsByTable[row.TABLE_NAME].add(row.COLUMN_NAME);
    }

    const loanAppColSet = colsByTable.loan_applications || new Set();
    for (const [col, def] of [
      ['intake_channel', "VARCHAR(32) NULL DEFAULT 'STAFF_ASSISTED'"],
      ['applicant_details', 'JSON NULL'],
      ['details_verified_by', 'VARCHAR(36) NULL'],
      ['details_verified_at', 'TIMESTAMP NULL'],
    ]) {
      if (loanAppColSet.size > 0 && !loanAppColSet.has(col)) {
        await sequelize.query(`ALTER TABLE loan_applications ADD COLUMN ${col} ${def}`);
        schemaMutated = true;
      }
    }

    const loanProdColSet = colsByTable.loan_products || new Set();
    if (loanProdColSet.size > 0 && !loanProdColSet.has('required_documents')) {
      await sequelize.query(`ALTER TABLE loan_products ADD COLUMN required_documents JSON NULL`);
      schemaMutated = true;
    }

    const stagedGuarCols = colsByTable.staged_loan_guarantors || new Set();
    if (stagedGuarCols.size > 0 && !stagedGuarCols.has('responded_at')) {
      await sequelize.query(`ALTER TABLE staged_loan_guarantors ADD COLUMN responded_at TIMESTAMP NULL`);
      schemaMutated = true;
    }

    const liveGuarCols = colsByTable.loan_guarantors || new Set();
    if (liveGuarCols.size > 0 && !liveGuarCols.has('responded_at')) {
      await sequelize.query(`ALTER TABLE loan_guarantors ADD COLUMN responded_at TIMESTAMP NULL`);
      schemaMutated = true;
    }

    const usersColSet = colsByTable.users || new Set();
    if (usersColSet.size > 0 && !usersColSet.has('role')) {
      await sequelize.query(`ALTER TABLE users ADD COLUMN role VARCHAR(50) NULL AFTER user_type`);
      const initialEmailRoleMap = [
        ['admin@sacco.com', 'sacco_admin'],
        ['manager@sacco.com', 'manager'],
        ['loanofficer@sacco.com', 'loan_officer'],
        ['accountant@sacco.com', 'accountant'],
        ['member@sacco.com', 'member'],
      ];
      for (const [em, rl] of initialEmailRoleMap) {
        await sequelize.query(`UPDATE users SET role = ? WHERE LOWER(email) = ? AND role IS NULL`, {
          replacements: [rl, em],
        });
      }
      schemaMutated = true;
    }

    const mpesaColSet = colsByTable.mpesa_transactions || new Set();
    if (mpesaColSet.size > 0) {
      const additiveMpesa = [
        ['organization_id', 'VARCHAR(36) NULL'],
        ['checkout_request_id', 'VARCHAR(120) NULL'],
        ['merchant_request_id', 'VARCHAR(120) NULL'],
        ['result_code', 'VARCHAR(20) NULL'],
        ['result_desc', 'VARCHAR(255) NULL'],
        ['reconciled_module', 'VARCHAR(40) NULL'],
        ['reconciled_entity_id', 'VARCHAR(36) NULL'],
      ];
      for (const [col, def] of additiveMpesa) {
        if (!mpesaColSet.has(col)) {
          await sequelize.query(`ALTER TABLE mpesa_transactions ADD COLUMN ${col} ${def}`);
          schemaMutated = true;
        }
      }
    }

    await ensureTable('enterprise_documents', `
      CREATE TABLE IF NOT EXISTS enterprise_documents (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        member_id VARCHAR(36) NOT NULL,
        title VARCHAR(200) NOT NULL,
        document_type VARCHAR(60) NOT NULL DEFAULT 'AGREEMENT',
        file_name VARCHAR(255) NULL,
        approval_status ENUM('PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'PENDING',
        signature_hash VARCHAR(128) NULL,
        signed_by VARCHAR(150) NULL,
        signer_id VARCHAR(36) NULL,
        signed_at TIMESTAMP NULL,
        review_history JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_ent_doc_org_mem (organization_id, member_id)
      )
    `);

    await ensureTable('internal_messages', `
      CREATE TABLE IF NOT EXISTS internal_messages (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        entity_type VARCHAR(64) NOT NULL,
        entity_id VARCHAR(100) NOT NULL,
        sender_id VARCHAR(36) NULL,
        sender_role VARCHAR(50) NULL,
        sender_name VARCHAR(150) NOT NULL,
        recipient_role VARCHAR(50) NOT NULL DEFAULT 'ALL',
        message_text TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_int_msg_entity (organization_id, entity_type, entity_id)
      )
    `);

    await ensureTable('employer_checkoff_batches', `
      CREATE TABLE IF NOT EXISTS employer_checkoff_batches (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        batch_number VARCHAR(60) NOT NULL,
        employer_name VARCHAR(150) NOT NULL,
        payroll_month VARCHAR(20) NOT NULL,
        total_amount DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        total_rows INT NOT NULL DEFAULT 0,
        processed_rows INT NOT NULL DEFAULT 0,
        failed_rows INT NOT NULL DEFAULT 0,
        status ENUM('UPLOADED','PROCESSED','PARTIAL','FAILED') NOT NULL DEFAULT 'UPLOADED',
        uploaded_by VARCHAR(36) NOT NULL,
        approved_by VARCHAR(36) NULL,
        notes TEXT NULL,
        rows_payload JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        processed_at TIMESTAMP NULL,
        INDEX idx_checkoff_org (organization_id, created_at)
      )
    `);

    await ensureTable('standing_orders', `
      CREATE TABLE IF NOT EXISTS standing_orders (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        member_id VARCHAR(36) NOT NULL,
        source_account_id VARCHAR(36) NOT NULL,
        target_type ENUM('LOAN_REPAYMENT','SAVINGS_TRANSFER','SHARE_PURCHASE') NOT NULL,
        target_id VARCHAR(36) NOT NULL,
        amount DECIMAL(15,2) NOT NULL,
        frequency ENUM('WEEKLY','MONTHLY') NOT NULL DEFAULT 'MONTHLY',
        next_run_date DATE NOT NULL,
        last_run_at TIMESTAMP NULL,
        status ENUM('ACTIVE','PAUSED','CANCELLED') NOT NULL DEFAULT 'ACTIVE',
        created_by VARCHAR(36) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_so_org_mem (organization_id, member_id),
        INDEX idx_so_due (organization_id, status, next_run_date)
      )
    `);

    await ensureTable('automation_job_runs', `
      CREATE TABLE IF NOT EXISTS automation_job_runs (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        job_id VARCHAR(64) NOT NULL,
        job_name VARCHAR(150) NOT NULL,
        run_date_key VARCHAR(20) NOT NULL,
        records_affected INT NOT NULL DEFAULT 0,
        summary TEXT NULL,
        status ENUM('SUCCESS','SKIPPED','FAILED') NOT NULL DEFAULT 'SUCCESS',
        triggered_by VARCHAR(36) NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_job_runs_org (organization_id, job_id, run_date_key)
      )
    `);

    await ensureTable('dividend_declarations', `
      CREATE TABLE IF NOT EXISTS dividend_declarations (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        financial_year INT NOT NULL,
        dividend_rate DECIMAL(5,2) NOT NULL,
        withholding_tax_rate DECIMAL(5,2) NOT NULL DEFAULT 5.00,
        total_gross DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        total_tax DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        total_net DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        member_count INT NOT NULL DEFAULT 0,
        status ENUM('DECLARED','APPROVED','PAID') NOT NULL DEFAULT 'DECLARED',
        declared_by VARCHAR(36) NOT NULL,
        approved_by VARCHAR(36) NULL,
        paid_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_div_org_yr (organization_id, financial_year)
      )
    `);

    await ensureTable('revoked_users', `
      CREATE TABLE IF NOT EXISTS revoked_users (
        user_id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NULL,
        email VARCHAR(255) NOT NULL,
        reason VARCHAR(120) NOT NULL DEFAULT 'DELETED_BY_ADMIN',
        revoked_by VARCHAR(36) NULL,
        revoked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_revoked_users_email (email)
      )
    `);

    await ensureTable('revoked_tokens', `
      CREATE TABLE IF NOT EXISTS revoked_tokens (
        token_hash VARCHAR(64) PRIMARY KEY,
        user_id VARCHAR(36) NULL,
        expires_at DATETIME NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_revoked_tokens_user (user_id),
        INDEX idx_revoked_tokens_exp (expires_at)
      )
    `);

    await ensureTable('idempotency_keys', `
      CREATE TABLE IF NOT EXISTS idempotency_keys (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        user_id VARCHAR(36) NOT NULL,
        route_key VARCHAR(160) NOT NULL,
        idempotency_key VARCHAR(120) NOT NULL,
        request_hash VARCHAR(64) NOT NULL,
        status ENUM('PROCESSING','COMPLETED','FAILED') NOT NULL DEFAULT 'PROCESSING',
        response_status INT NULL,
        response_body JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_idem_scope (organization_id, user_id, route_key, idempotency_key),
        INDEX idx_idem_created (created_at)
      )
    `);

    await ensureTable('error_diagnostics', `
      CREATE TABLE IF NOT EXISTS error_diagnostics (
        id VARCHAR(64) PRIMARY KEY,
        reference_id VARCHAR(40) NOT NULL,
        request_id VARCHAR(80) NULL,
        organization_id VARCHAR(36) NULL,
        user_id VARCHAR(36) NULL,
        user_role VARCHAR(50) NULL,
        error_type VARCHAR(100) NOT NULL,
        error_code VARCHAR(80) NOT NULL,
        status_code INT NOT NULL,
        message VARCHAR(500) NOT NULL,
        module_name VARCHAR(80) NOT NULL,
        http_method VARCHAR(12) NOT NULL,
        request_path VARCHAR(255) NOT NULL,
        metadata JSON NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY uq_err_diag_ref (reference_id),
        INDEX idx_err_diag_org_time (organization_id, created_at),
        INDEX idx_err_diag_status (status_code, created_at)
      )
    `);

    await ensureTable('public_inquiries', `
      CREATE TABLE IF NOT EXISTS public_inquiries (
        id VARCHAR(36) PRIMARY KEY,
        organization_id VARCHAR(36) NOT NULL,
        inquiry_number VARCHAR(40) NOT NULL,
        full_name VARCHAR(120) NOT NULL,
        email VARCHAR(150) NOT NULL,
        phone VARCHAR(30) NULL,
        employer_or_chama VARCHAR(150) NULL,
        category ENUM('MEMBERSHIP','EMPLOYER_CHECKOFF','CHAMA_GROUP','INVESTMENT','GENERAL_SUPPORT') NOT NULL DEFAULT 'MEMBERSHIP',
        message TEXT NOT NULL,
        source_page VARCHAR(60) NOT NULL DEFAULT 'support',
        status ENUM('NEW','CONTACTED','CONVERTED','CLOSED') NOT NULL DEFAULT 'NEW',
        resolution_notes TEXT NULL,
        resolved_by VARCHAR(36) NULL,
        resolved_at TIMESTAMP NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uq_pub_inq_num (organization_id, inquiry_number),
        INDEX idx_pub_inq_org_status (organization_id, status, created_at)
      )
    `);

    const ensureEnumValues = async (tableName, columnName, requiredValues, alterDefinitionSql) => {
      if (!schema?.isSnakeCase || !existingTables.has(tableName)) return;
      const [colRows] = await sequelize.query(
        `SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
        { replacements: [tableName, columnName] }
      );
      const colType = String(colRows?.[0]?.COLUMN_TYPE || '');
      if (colType && requiredValues.some((v) => !colType.includes(`'${v}'`))) {
        await sequelize.query(`ALTER TABLE ${tableName} MODIFY COLUMN ${columnName} ${alterDefinitionSql}`);
        schemaMutated = true;
      }
    };

    const ensureColumn = async (tableName, columnName, columnDefSql) => {
      if (!schema?.isSnakeCase || !existingTables.has(tableName)) return;
      const [colRows] = await sequelize.query(
        `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
        { replacements: [tableName, columnName] }
      );
      if (!colRows?.length) {
        await sequelize.query(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefSql}`);
        schemaMutated = true;
      }
    };

    await ensureEnumValues(
      'deposits',
      'status',
      ['REVERSED'],
      "ENUM('PENDING','COMPLETED','FAILED','REVERSED') NOT NULL DEFAULT 'COMPLETED'"
    );
    await ensureEnumValues(
      'withdrawals',
      'status',
      ['REVERSED'],
      "ENUM('PENDING','APPROVED','REJECTED','COMPLETED','REVERSED') NOT NULL DEFAULT 'COMPLETED'"
    );
    await ensureEnumValues(
      'loan_applications',
      'status',
      ['DEFERRED', 'RETURNED'],
      "ENUM('DRAFT','SUBMITTED','VERIFIED','DEFERRED','RETURNED','APPROVED','REJECTED','DISBURSED') NOT NULL DEFAULT 'SUBMITTED'"
    );
    await ensureColumn('loan_applications', 'decision_notes', 'TEXT NULL');
    await ensureColumn('loan_applications', 'deferred_until', 'DATE NULL');
    await ensureColumn('loan_applications', 'rejected_reason', 'TEXT NULL');

    await ensureBaselineMasterData();

    governanceReady = true;
    if (schemaMutated) cachedSchema = null;
  } catch (err) {
    // Allow graceful error reporting if DB unavailable during offline unit tests
    if (process.env.NODE_ENV !== 'test') {
      console.error('Governance table check notice:', err.message);
    }
  } finally {
    governancePromise = null;
  }
  })();
  return governancePromise;
};

export const ensureBaselineMasterData = async () => {
  const schema = await getDbSchema();
  if (!schema.isSnakeCase) return;

  const orgId = await resolveOrganizationId();
  if (!orgId) return;

  const coaCount = await safeScalar('SELECT COUNT(*) AS total FROM chart_of_accounts WHERE organization_id = ?', [orgId]);
  if (coaCount === 0) {
    const baseAccounts = [
      ['1001', 'Cash & Bank Control', 'ASSET'],
      ['1002', 'M-Pesa Paybill Clearing', 'ASSET'],
      ['1100', 'Loans & Advances Receivable', 'ASSET'],
      ['1105', 'Interest Receivable', 'ASSET'],
      ['2001', 'Member Savings Deposits', 'LIABILITY'],
      ['2002', 'Member Fixed & Holiday Deposits', 'LIABILITY'],
      ['3001', 'Member Share Capital', 'EQUITY'],
      ['3002', 'Retained Surplus / Reserves', 'EQUITY'],
      ['4001', 'Loan Interest Income', 'INCOME'],
      ['4002', 'Loan Processing & Admin Fees', 'INCOME'],
      ['4003', 'Penalty & Late Fee Income', 'INCOME'],
      ['5001', 'Staff & Operating Expenses', 'EXPENSE'],
      ['5002', 'Interest Paid on Member Savings', 'EXPENSE'],
    ];
    for (const [code, name, type] of baseAccounts) {
      await sequelize.query(
        `INSERT INTO chart_of_accounts (id, organization_id, account_code, account_name, account_type, is_active, created_at)
         VALUES (UUID(), ?, ?, ?, ?, 1, NOW())`,
        { replacements: [orgId, code, name, type] }
      );
    }
  }

  if (schema.tables.has('income_categories')) {
    const icCount = await safeScalar('SELECT COUNT(*) AS total FROM income_categories');
    if (icCount === 0) {
      for (const [code, name, desc] of [
        ['INC-INT', 'Loan Interest & Penalties', 'Interest and late fees earned on member loans'],
        ['INC-FEE', 'Registration & Processing Fees', 'Membership, appraisal and ledger fees'],
        ['INC-INV', 'Investment & Bank Interest', 'Treasury bills and bank deposit returns'],
      ]) {
        await sequelize.query(
          `INSERT INTO income_categories (id, name, code, description, created_at) VALUES (UUID(), ?, ?, ?, NOW())`,
          { replacements: [name, code, desc] }
        );
      }
    }
  }

  if (schema.tables.has('expense_categories')) {
    const ecCount = await safeScalar('SELECT COUNT(*) AS total FROM expense_categories');
    if (ecCount === 0) {
      for (const [code, name, desc] of [
        ['EXP-OPS', 'Administrative & Office Expenses', 'Rent, utilities, stationery and communication'],
        ['EXP-STF', 'Staff Payroll & Allowances', 'Salaries, statutory deductions and training'],
        ['EXP-SYS', 'ICT & M-Pesa Integration Fees', 'Software hosting, SMS and gateway charges'],
      ]) {
        await sequelize.query(
          `INSERT INTO expense_categories (id, name, code, description, created_at) VALUES (UUID(), ?, ?, ?, NOW())`,
          { replacements: [name, code, desc] }
        );
      }
    }
  }

  if (schema.tables.has('savings_products')) {
    const spCount = await safeScalar('SELECT COUNT(*) AS total FROM savings_products WHERE organization_id = ?', [orgId]);
    if (spCount === 0) {
      for (const [name, code, desc, rate, minBal, minDep, allowW] of [
        ['Regular BOSA Deposits', 'SAV-BOSA', 'Core member non-withdrawable collateral deposits backing loans (3x multiplier).', 6.5, 1000, 500, 1],
        ['Flexible FOSA Savings', 'SAV-FOSA', 'Everyday withdrawable savings & M-Pesa mobile wallet account.', 3.0, 200, 100, 1],
        ['Education & Goal Saver', 'SAV-EDU', 'Target savings plan for school fees and annual goals.', 8.0, 500, 500, 1],
      ]) {
        await sequelize.query(
          `INSERT INTO savings_products (id, organization_id, name, code, description, interest_rate, interest_posting_frequency, min_balance, min_deposit, allow_withdrawal, status, created_at, updated_at)
           VALUES (UUID(), ?, ?, ?, ?, ?, 'ANNUALLY', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
          { replacements: [orgId, name, code, desc, rate, minBal, minDep, allowW] }
        );
      }
    }
  }

  if (schema.tables.has('loan_products')) {
    const lpCount = await safeScalar('SELECT COUNT(*) AS total FROM loan_products WHERE organization_id = ?', [orgId]);
    if (lpCount === 0) {
      for (const [name, code, rate, method, minAmt, maxAmt, minM, maxM, mult, pen] of [
        ['Smallholder & Micro-Business Loan', 'LN-SHB', 8.0, 'REDUCING_BALANCE', 500, 1500000, 1, 36, 0.0, 1.5],
        ['Normal Development Loan', 'LN-DEV', 9.5, 'REDUCING_BALANCE', 1000, 2000000, 1, 48, 3.0, 2.0],
        ['Instant Emergency Loan', 'LN-EMG', 9.0, 'FLAT', 500, 250000, 1, 12, 0.0, 2.0],
        ['Business & Asset Booster', 'LN-BUS', 10.0, 'REDUCING_BALANCE', 2000, 5000000, 1, 60, 5.0, 2.0],
      ]) {
        await sequelize.query(
          `INSERT INTO loan_products (id, organization_id, name, code, interest_rate, interest_type, min_amount, max_amount, min_duration_months, max_duration_months, max_multiplier_of_savings, penalty_rate, status, created_at, updated_at)
           VALUES (UUID(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
          { replacements: [orgId, name, code, rate, method, minAmt, maxAmt, minM, maxM, mult, pen] }
        );
      }
    }

    const orgRows = await safeQuery(`SELECT id FROM organizations`);
    for (const orgRow of orgRows) {
      const targetOrgId = orgRow.id;
      const alreadyAligned = await safeScalar(
        `SELECT COUNT(*) AS total FROM organization_settings WHERE organization_id = ? AND setting_key = 'smallholder_loan_catalog_v1'`,
        [targetOrgId]
      );
      if (alreadyAligned > 0) continue;

      const existingShb = await safeScalar(
        `SELECT COUNT(*) AS total FROM loan_products WHERE organization_id = ? AND code = 'LN-SHB'`,
        [targetOrgId]
      );
      if (existingShb === 0) {
        await sequelize.query(
          `INSERT INTO loan_products (id, organization_id, name, code, interest_rate, interest_type, min_amount, max_amount, min_duration_months, max_duration_months, max_multiplier_of_savings, penalty_rate, status, created_at, updated_at)
           VALUES (UUID(), ?, 'Smallholder & Micro-Business Loan', 'LN-SHB', 8.0, 'REDUCING_BALANCE', 500, 1500000, 1, 36, 0.0, 1.5, 'ACTIVE', NOW(), NOW())`,
          { replacements: [targetOrgId] }
        );
      }

      await sequelize.query(
        `UPDATE loan_products SET interest_rate = 9.5, min_amount = LEAST(min_amount, 1000), min_duration_months = 1, updated_at = NOW()
         WHERE organization_id = ? AND code = 'LN-DEV' AND interest_rate >= 12.0`,
        { replacements: [targetOrgId] }
      );
      await sequelize.query(
        `UPDATE loan_products SET interest_rate = 9.0, min_amount = LEAST(min_amount, 500), max_multiplier_of_savings = 0.0, updated_at = NOW()
         WHERE organization_id = ? AND code = 'LN-EMG' AND interest_rate >= 14.0`,
        { replacements: [targetOrgId] }
      );
      await sequelize.query(
        `UPDATE loan_products SET interest_rate = 10.0, min_amount = LEAST(min_amount, 2000), min_duration_months = 1, max_multiplier_of_savings = 5.0, updated_at = NOW()
         WHERE organization_id = ? AND code = 'LN-BUS' AND interest_rate >= 13.5`,
        { replacements: [targetOrgId] }
      );

      if (schema.tables.has('organization_settings')) {
        await sequelize.query(
          `INSERT INTO organization_settings (id, organization_id, setting_key, setting_value, data_type, description, updated_at)
           VALUES (UUID(), ?, 'smallholder_loan_catalog_v1', 'true', 'boolean', 'Smallholder-friendly loan products and rates initialized', NOW())`,
          { replacements: [targetOrgId] }
        );
      }
    }
  }

  if (schema.tables.has('organization_settings')) {
    const osCount = await safeScalar('SELECT COUNT(*) AS total FROM organization_settings WHERE organization_id = ?', [orgId]);
    if (osCount === 0) {
      const defaults = [
        ['high_value_withdrawal_limit', '100000', 'number', 'Withdrawals above this amount (KES) require Manager maker-checker authorization'],
        ['manager_loan_approval_limit', '2000000', 'number', 'Maximum single loan amount (KES) a Manager may approve'],
        ['loan_processing_fee_percent', '1.5', 'number', 'Default loan application processing fee percentage'],
        ['loan_insurance_fee_percent', '0.5', 'number', 'Default credit life insurance levy percentage'],
        ['late_penalty_grace_days', '5', 'number', 'Grace period days before overdue installment penalties apply'],
        ['sms_notifications_enabled', 'true', 'boolean', 'Enable SMS payment and loan status alerts'],
        ['mpesa_shortcode', '174379', 'string', 'M-Pesa Paybill / Till Shortcode'],
        ['mpesa_environment', 'sandbox', 'string', 'Daraja API environment (sandbox or production)'],
        ['mpesa_callback_url', 'https://api.sacco.local/api/v1/mpesa/callback', 'string', 'M-Pesa C2B/STK push callback endpoint'],
        ['sacco_currency', 'KES', 'string', 'Default accounting currency'],
      ];
      for (const [k, v, dt, desc] of defaults) {
        await sequelize.query(
          `INSERT INTO organization_settings (id, organization_id, setting_key, setting_value, data_type, description, updated_at)
           VALUES (UUID(), ?, ?, ?, ?, ?, NOW())`,
          { replacements: [orgId, k, v, dt, desc] }
        );
      }
    }
  }

  if (schema.tables.has('financial_periods')) {
    const fpCount = await safeScalar('SELECT COUNT(*) AS total FROM financial_periods WHERE organization_id = ?', [orgId]);
    if (fpCount === 0) {
      const yr = new Date().getFullYear();
      await sequelize.query(
        `INSERT INTO financial_periods (id, organization_id, period_name, start_date, end_date, status, created_at)
         VALUES (UUID(), ?, ?, ?, ?, 'OPEN', NOW())`,
        { replacements: [orgId, `FY ${yr}`, `${yr}-01-01`, `${yr}-12-31`] }
      );
    }
  }

  if (schema.tables.has('workflows')) {
    const wfCount = await safeScalar('SELECT COUNT(*) AS total FROM workflows');
    if (wfCount === 0) {
      for (const [code, name, mod] of [
        ['WF_LOAN_APPROVAL', 'Multi-Stage Loan Appraisal & Approval', 'LOANS'],
        ['WF_HIGH_WITHDRAWAL', 'High-Value Withdrawal Maker-Checker', 'SAVINGS'],
        ['WF_REVERSAL_CTRL', 'Journal & Transaction Reversal Control', 'ACCOUNTING'],
      ]) {
        await sequelize.query(
          `INSERT INTO workflows (id, name, code, module, is_active, created_at) VALUES (UUID(), ?, ?, ?, 1, NOW())`,
          { replacements: [name, code, mod] }
        );
      }
    }
  }
};

