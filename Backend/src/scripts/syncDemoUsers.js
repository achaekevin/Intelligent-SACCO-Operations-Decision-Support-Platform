import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { sequelize } from '../models/index.js';
import { getDbSchema, resolveOrganizationId } from '../utils/schemaHelper.js';

const DEFAULT_ACCOUNTS = [
  {
    email: 'admin@sacco.co.ke',
    password: 'admin123',
    firstName: 'System',
    lastName: 'Administrator',
    phone: '+254712100001',
    userType: 'ADMIN',
    role: 'sacco_admin',
  },
  {
    email: 'manager@sacco.co.ke',
    password: 'manager123',
    firstName: 'Brian',
    lastName: 'Otieno',
    phone: '+254712100003',
    userType: 'STAFF',
    role: 'manager',
  },
  {
    email: 'loans@sacco.co.ke',
    password: 'loans123',
    firstName: 'Peter',
    lastName: 'Kamau',
    phone: '+254712100002',
    userType: 'STAFF',
    role: 'loan_officer',
  },
  {
    email: 'accountant@sacco.co.ke',
    password: 'accountant123',
    firstName: 'Susan',
    lastName: 'Njeri',
    phone: '+254712100004',
    userType: 'STAFF',
    role: 'accountant',
  },
  {
    email: 'member@sacco.co.ke',
    password: 'member123',
    firstName: 'Samuel',
    lastName: 'Member',
    phone: '+254712100005',
    userType: 'MEMBER',
    role: 'member',
  },
  {
    email: 'admin@sacco.com',
    password: 'admin123',
    firstName: 'System',
    lastName: 'Administrator',
    phone: '+254712100001',
    userType: 'ADMIN',
    role: 'sacco_admin',
  },
  {
    email: 'manager@sacco.com',
    password: 'manager123',
    firstName: 'Brian',
    lastName: 'Otieno',
    phone: '+254712100003',
    userType: 'STAFF',
    role: 'manager',
  },
  {
    email: 'loanofficer@sacco.com',
    password: 'loans123',
    firstName: 'Jane',
    lastName: 'LoanOfficer',
    phone: '+254712100002',
    userType: 'STAFF',
    role: 'loan_officer',
  },
  {
    email: 'accountant@sacco.com',
    password: 'accountant123',
    firstName: 'Susan',
    lastName: 'Njeri',
    phone: '+254712100004',
    userType: 'STAFF',
    role: 'accountant',
  },
  {
    email: 'member@sacco.com',
    password: 'member123',
    firstName: 'Samuel',
    lastName: 'Member',
    phone: '+254712100005',
    userType: 'MEMBER',
    role: 'member',
  },
];

async function run() {
  const schema = await getDbSchema();
  if (!schema.isSnakeCase) {
    console.log('Non-snake-case schema detected; run Sequelize seeders instead.');
    await sequelize.close();
    return;
  }

  const orgId = await resolveOrganizationId();
  if (!orgId) {
    throw new Error('No organization found in organizations table.');
  }

  const [branches] = await sequelize.query(
    `SELECT id FROM branches WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1`,
    { replacements: [orgId] }
  );
  const branchId = branches[0]?.id || null;
  const rounds = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12;

  for (const acct of DEFAULT_ACCOUNTS) {
    const hash = await bcrypt.hash(acct.password, rounds);
    const [existing] = await sequelize.query(
      `SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1`,
      { replacements: [acct.email] }
    );

    if (existing[0]) {
      await sequelize.query(
        `UPDATE users
         SET password_hash = ?, first_name = ?, last_name = ?, phone = ?, user_type = ?, role = ?, status = 'ACTIVE', updated_at = NOW()
         WHERE id = ?`,
        {
          replacements: [hash, acct.firstName, acct.lastName, acct.phone, acct.userType, acct.role, existing[0].id],
        }
      );
      console.log(`Updated ${acct.email} (${acct.role})`);
    } else {
      await sequelize.query(
        `INSERT INTO users
         (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, mfa_enabled, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 0, NOW(), NOW())`,
        {
          replacements: [
            crypto.randomUUID(),
            orgId,
            branchId,
            acct.email,
            acct.email,
            hash,
            acct.firstName,
            acct.lastName,
            acct.phone,
            acct.userType,
            acct.role,
          ],
        }
      );
      console.log(`Created ${acct.email} (${acct.role})`);
    }
  }

  // Link member@sacco.co.ke email contact to sample member MEM-2026-0001 if present
  const [sampleMembers] = await sequelize.query(
    `SELECT id FROM members WHERE organization_id = ? ORDER BY created_at ASC LIMIT 1`,
    { replacements: [orgId] }
  );
  if (sampleMembers[0]) {
    const memberId = sampleMembers[0].id;
    const [mcRows] = await sequelize.query(
      `SELECT id FROM member_contacts WHERE member_id = ? AND contact_type = 'EMAIL' AND LOWER(contact_value) = 'member@sacco.co.ke' LIMIT 1`,
      { replacements: [memberId] }
    );
    if (!mcRows[0]) {
      await sequelize.query(
        `INSERT INTO member_contacts (id, member_id, contact_type, contact_value, is_verified, created_at)
         VALUES (?, ?, 'EMAIL', 'member@sacco.co.ke', 1, NOW())`,
        { replacements: [crypto.randomUUID(), memberId] }
      );
      console.log(`Linked member@sacco.co.ke to member ${memberId}`);
    }
  }

  await sequelize.close();
}

run().catch(async (err) => {
  console.error(err);
  try { await sequelize.close(); } catch {}
  process.exit(1);
});
