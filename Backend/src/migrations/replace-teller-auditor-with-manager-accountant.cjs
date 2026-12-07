'use strict';

const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const [roleCols] = await queryInterface.sequelize.query(`SHOW COLUMNS FROM users LIKE 'role'`);
    const now = new Date();

    if (roleCols.length === 0) {
      // Snake-case legacy schema (user_type + roles.code)
      const [mgrRoles] = await queryInterface.sequelize.query(
        `SELECT id FROM roles WHERE code IN ('TELLER', 'MANAGER') LIMIT 1`
      );
      if (mgrRoles[0]) {
        await queryInterface.sequelize.query(
          `UPDATE roles SET name = 'Manager', code = 'MANAGER', description = 'Manage branch operations, members, and loan approvals', updated_at = ? WHERE id = ?`,
          { replacements: [now, mgrRoles[0].id] }
        );
      }

      const [accRoles] = await queryInterface.sequelize.query(
        `SELECT id FROM roles WHERE code IN ('ACCOUNTANT', 'AUDITOR') LIMIT 1`
      );
      if (accRoles[0]) {
        await queryInterface.sequelize.query(
          `UPDATE roles SET name = 'Accountant', code = 'ACCOUNTANT', description = 'Manage accounting ledgers, savings transactions, loan disbursements, and financial reports', updated_at = ? WHERE id = ?`,
          { replacements: [now, accRoles[0].id] }
        );
      } else {
        const [orgs] = await queryInterface.sequelize.query(`SELECT id FROM organizations LIMIT 1`);
        if (orgs[0]) {
          await queryInterface.sequelize.query(
            `INSERT INTO roles (id, organization_id, name, code, description, is_system, created_at, updated_at) VALUES (?, ?, 'Accountant', 'ACCOUNTANT', 'Manage accounting ledgers, savings transactions, loan disbursements, and financial reports', 1, ?, ?)`,
            { replacements: [uuidv4(), orgs[0].id, now, now] }
          );
        }
      }

      const managerHash = await bcrypt.hash('manager123', 10);
      await queryInterface.sequelize.query(
        `UPDATE users SET username = 'manager@sacco.com', email = 'manager@sacco.com', first_name = 'Brian', last_name = 'Otieno', password_hash = ?, updated_at = ? WHERE email IN ('teller@sacco.com', 'teller@sacco.co.ke')`,
        { replacements: [managerHash, now] }
      );
      await queryInterface.sequelize.query(
        `DELETE FROM users WHERE email IN ('auditor@sacco.com', 'auditor@sacco.co.ke')`
      );
      return;
    }

    // CamelCase Sequelize schema (users.role ENUM + roles.slug)
    await queryInterface.sequelize.query(`
      ALTER TABLE users
      MODIFY COLUMN role ENUM(
        'sacco_admin', 'manager', 'branch_manager', 'loan_officer',
        'accountant', 'cashier', 'auditor', 'member'
      ) NOT NULL;
    `);

    const [existingRoles] = await queryInterface.sequelize.query(
      `SELECT id, slug FROM roles WHERE organizationId IS NULL AND slug IN ('manager', 'accountant', 'cashier', 'auditor')`
    );
    const bySlug = Object.fromEntries(existingRoles.map((r) => [r.slug, r.id]));

    if (!bySlug.manager) {
      if (bySlug.cashier) {
        await queryInterface.sequelize.query(
          `UPDATE roles SET name = 'Manager', slug = 'manager', description = 'Manage branch operations, members, and loan approvals', updatedAt = ? WHERE id = ?`,
          { replacements: [now, bySlug.cashier] }
        );
        bySlug.manager = bySlug.cashier;
      } else {
        const managerRoleId = uuidv4();
        await queryInterface.bulkInsert('roles', [{
          id: managerRoleId, organizationId: null, name: 'Manager', slug: 'manager',
          description: 'Manage branch operations, members, and loan approvals',
          isSystem: true, createdAt: now, updatedAt: now,
        }]);
        bySlug.manager = managerRoleId;
      }
    }

    if (!bySlug.accountant) {
      if (bySlug.auditor) {
        await queryInterface.sequelize.query(
          `UPDATE roles SET name = 'Accountant', slug = 'accountant', description = 'Manage accounting ledgers, savings postings, disbursements, and financial reports', updatedAt = ? WHERE id = ?`,
          { replacements: [now, bySlug.auditor] }
        );
        bySlug.accountant = bySlug.auditor;
      } else {
        const accountantRoleId = uuidv4();
        await queryInterface.bulkInsert('roles', [{
          id: accountantRoleId, organizationId: null, name: 'Accountant', slug: 'accountant',
          description: 'Manage accounting ledgers, savings postings, disbursements, and financial reports',
          isSystem: true, createdAt: now, updatedAt: now,
        }]);
        bySlug.accountant = accountantRoleId;
      }
    }

    await queryInterface.sequelize.query(
      `UPDATE users SET role = 'manager', roleId = COALESCE(?, roleId) WHERE role IN ('cashier', 'branch_manager')`,
      { replacements: [bySlug.manager] }
    );
    await queryInterface.sequelize.query(
      `UPDATE users SET role = 'accountant', roleId = COALESCE(?, roleId) WHERE role = 'auditor'`,
      { replacements: [bySlug.accountant] }
    );
    await queryInterface.sequelize.query(
      `UPDATE users SET email = 'manager@sacco.co.ke' WHERE email = 'teller@sacco.co.ke'`
    );
    await queryInterface.sequelize.query(
      `UPDATE users SET email = 'accountant@sacco.co.ke' WHERE email = 'auditor@sacco.co.ke'`
    );

    await queryInterface.sequelize.query(`
      ALTER TABLE users
      MODIFY COLUMN role ENUM('sacco_admin', 'manager', 'loan_officer', 'accountant', 'member') NOT NULL;
    `);
  },

  async down(queryInterface) {
    const [roleCols] = await queryInterface.sequelize.query(`SHOW COLUMNS FROM users LIKE 'role'`);
    if (roleCols.length === 0) return;

    await queryInterface.sequelize.query(`
      ALTER TABLE users
      MODIFY COLUMN role ENUM(
        'sacco_admin', 'manager', 'branch_manager', 'loan_officer',
        'accountant', 'cashier', 'auditor', 'member'
      ) NOT NULL;
    `);

    await queryInterface.sequelize.query(`UPDATE users SET role = 'cashier' WHERE role = 'manager'`);
    await queryInterface.sequelize.query(`UPDATE users SET role = 'auditor' WHERE role = 'accountant'`);

    await queryInterface.sequelize.query(`
      ALTER TABLE users
      MODIFY COLUMN role ENUM('sacco_admin', 'loan_officer', 'cashier', 'auditor', 'member') NOT NULL;
    `);
  },
};
