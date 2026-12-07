'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const q = (sql) => queryInterface.sequelize.query(sql);

    await q(`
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
        decided_at TIMESTAMP NULL
      )
    `);

    await q(`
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
        resolved_at TIMESTAMP NULL
      )
    `);

    await q(`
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
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await q(`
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
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await q(`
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
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await q(`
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
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await q(`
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
        approved_at TIMESTAMP NULL
      )
    `);

    await q(`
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
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
  },

  async down(queryInterface) {
    // Non-destructive policy: retain historical governance tables on rollback
    void queryInterface;
  },
};
