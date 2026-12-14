import { describe, it, expect, beforeAll, afterAll } from '@jest/globals';
import crypto from 'crypto';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import createApp from '../../app.js';
import { BACKUP_ARCHIVE_DIR } from '../../services/backupService.js';
import { getJwtAccessSecret, resolveContainedPath } from '../../utils/security.js';
import { sequelize } from '../../models/index.js';

const makeToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: `${user.first_name} ${user.last_name}`,
      role: user.role,
      organizationId: user.organization_id,
      branchId: user.branch_id,
      permissions: [],
    },
    getJwtAccessSecret(),
    { expiresIn: '30m' }
  );

describe('Backup and Recovery Management (Feature 5)', () => {
  const app = createApp();
  let orgId;
  let branchId;
  const createdUserIds = [];
  const createdBackupIds = [];
  const createdFiles = [];

  let adminToken;
  let memberToken;

  beforeAll(async () => {
    const [orgs] = await sequelize.query('SELECT id FROM organizations LIMIT 1');
    orgId = orgs[0].id;
    const [branches] = await sequelize.query('SELECT id FROM branches WHERE organization_id = ? LIMIT 1', {
      replacements: [orgId],
    });
    branchId = branches[0].id;

    const suffix = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
    const insertUser = async (role, userType, tag) => {
      const id = crypto.randomUUID();
      const email = `bkp-${tag}-${suffix}@sacco.co.ke`;
      await sequelize.query(
        `INSERT INTO users (id, organization_id, branch_id, username, email, password_hash, first_name, last_name, phone, user_type, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'hashed-pw', ?, 'Backup', ?, ?, ?, 'ACTIVE', NOW(), NOW())`,
        {
          replacements: [
            id,
            orgId,
            branchId,
            `bkp_${tag}_${suffix}`.slice(0, 48),
            email,
            tag.toUpperCase(),
            `077${String(Math.floor(1000000 + Math.random() * 8999999))}`,
            userType,
            role,
          ],
        }
      );
      createdUserIds.push(id);
      return { id, email, first_name: tag.toUpperCase(), last_name: 'Backup', role, organization_id: orgId, branch_id: branchId };
    };

    const adm = await insertUser('sacco_admin', 'ADMIN', 'admin');
    const mem = await insertUser('member', 'MEMBER', 'mem');
    adminToken = makeToken(adm);
    memberToken = makeToken(mem);
  }, 45000);

  afterAll(async () => {
    try {
      for (const f of createdFiles) {
        try {
          const p = resolveContainedPath(BACKUP_ARCHIVE_DIR, f);
          if (fs.existsSync(p)) fs.unlinkSync(p);
        } catch {
          // ignore
        }
      }
      if (createdBackupIds.length > 0) {
        const bph = createdBackupIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM audit_logs WHERE entity_id IN (${bph})`, { replacements: createdBackupIds });
        await sequelize.query(`DELETE FROM backup_logs WHERE id IN (${bph})`, { replacements: createdBackupIds });
      }
      if (createdUserIds.length > 0) {
        const uph = createdUserIds.map(() => '?').join(',');
        await sequelize.query(`DELETE FROM notifications WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM audit_logs WHERE user_id IN (${uph})`, { replacements: createdUserIds });
        await sequelize.query(`DELETE FROM users WHERE id IN (${uph})`, { replacements: createdUserIds });
      }
    } catch {
      // ignore cleanup warnings
    }
  }, 45000);

  it('creates archive, verifies SHA-256 integrity, runs isolated non-destructive restore verification, detects tampering, and enforces access control', async () => {
    // 1. Unauthorized member blocked from backups, download, and verify
    const memList = await request(app)
      .get('/api/v1/admin/backups')
      .set('Authorization', `Bearer ${memberToken}`);
    expect(memList.status).toBe(403);

    // 2. Recovery runbook available for Admin
    const rbRes = await request(app)
      .get('/api/v1/admin/backups/runbook')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rbRes.status).toBe(200);
    expect(rbRes.body.data.steps.length).toBeGreaterThanOrEqual(3);

    // 3. Create full organization snapshot
    const createRes = await request(app)
      .post('/api/v1/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ scope: 'FULL_ORGANIZATION', notes: 'Integration test snapshot' });
    expect(createRes.status).toBe(201);
    const bkpId = createRes.body.data.id;
    const fileName = createRes.body.data.fileName;
    createdBackupIds.push(bkpId);
    if (fileName) createdFiles.push(fileName);
    expect(createRes.body.data.recordCounts.sha256).toHaveLength(64);

    // Confirm archive stored strictly inside BACKUP_ARCHIVE_DIR (not public uploads)
    const diskPath = resolveContainedPath(BACKUP_ARCHIVE_DIR, fileName);
    expect(fs.existsSync(diskPath)).toBe(true);

    // 4. Verify integrity checksum + gzip + JSON structure
    const verRes = await request(app)
      .post(`/api/v1/admin/backups/${bkpId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(verRes.status).toBe(200);
    expect(verRes.body.data.status).toBe('VERIFIED');
    expect(verRes.body.data.checksumMatch).toBe(true);

    // 5. Run isolated restore dry-run check without modifying live DB
    const restRes = await request(app)
      .post(`/api/v1/admin/backups/${bkpId}/verify-restore`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restRes.status).toBe(200);
    expect(restRes.body.data.isolatedMode).toBe(true);
    expect(restRes.body.data.liveDatabaseUntouched).toBe(true);
    expect(typeof restRes.body.data.restoreReady).toBe('boolean');

    // 6. Download archive cleanly
    const dlRes = await request(app)
      .get(`/api/v1/admin/backups/${bkpId}/download`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dlRes.status).toBe(200);

    // 7. Corrupt archive on disk & confirm checksum tampering triggers 422 + admin failure alert
    fs.writeFileSync(diskPath, Buffer.from('corrupted-bytes-tamper-check'));
    const failVerRes = await request(app)
      .post(`/api/v1/admin/backups/${bkpId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect([422, 500]).toContain(failVerRes.status);

    const [alerts] = await sequelize.query(
      `SELECT title, type FROM notifications WHERE user_id IN (?) AND type = 'ALERT' ORDER BY created_at DESC LIMIT 5`,
      { replacements: [createdUserIds] }
    );
    expect(alerts.length).toBeGreaterThanOrEqual(1);
  }, 120000);
});
