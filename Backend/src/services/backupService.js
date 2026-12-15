import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { sequelize } from '../models/index.js';
import { ensureGovernanceTables, safeQuery, safeScalar } from '../utils/schemaHelper.js';
import { encryptBackupBuffer, decryptBackupBuffer, resolveContainedPath } from '../utils/security.js';
import { AppError, NotFoundError } from '../utils/errors.js';
import logger from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const BACKUP_ARCHIVE_DIR = path.join(__dirname, '../../backups');

const DEFAULT_RETENTION_COUNT = 14;

const writeBackupAudit = async (userId, action, entityId, payload) => {
  try {
    await sequelize.query(
      `INSERT INTO audit_logs (id, user_id, action, entity_name, entity_id, new_values, created_at)
       VALUES (UUID(), ?, ?, 'backup_logs', ?, ?, NOW())`,
      { replacements: [userId || null, action, entityId || null, JSON.stringify(payload || {})] }
    );
  } catch (e) {
    logger.warn(`Backup audit notice (${action}): ${e.message}`);
  }
};

const notifyAdminsBackupFailure = async (organizationId, title, message) => {
  try {
    const admins = await safeQuery(
      `SELECT id FROM users WHERE organization_id = ? AND role = 'sacco_admin' AND status = 'ACTIVE'`,
      [organizationId]
    );
    for (const adm of admins) {
      await sequelize.query(
        `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
         VALUES (UUID(), ?, ?, ?, 'ALERT', 0, NOW())`,
        { replacements: [adm.id, title, message] }
      );
    }
  } catch (e) {
    logger.warn(`Backup failure notification skipped: ${e.message}`);
  }
};

const parseMeta = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
};

class BackupService {
  async getRetentionPolicy(organizationId) {
    await ensureGovernanceTables();
    const [row] = await safeQuery(
      `SELECT setting_value FROM organization_settings WHERE organization_id = ? AND setting_key = 'backup_retention_count' LIMIT 1`,
      [organizationId]
    );
    const parsed = parseInt(row?.setting_value, 10);
    return Number.isFinite(parsed) && parsed >= 3 && parsed <= 90 ? parsed : DEFAULT_RETENTION_COUNT;
  }

  async enforceRetention(organizationId) {
    const keepCount = await this.getRetentionPolicy(organizationId);
    const allRows = await safeQuery(
      `SELECT id, backup_ref, file_name FROM backup_logs
       WHERE organization_id = ?
       ORDER BY created_at DESC`,
      [organizationId]
    );
    const expired = allRows.slice(keepCount);
    let prunedFiles = 0;
    for (const bkp of expired) {
      if (bkp.file_name) {
        try {
          const p = resolveContainedPath(BACKUP_ARCHIVE_DIR, bkp.file_name);
          if (fs.existsSync(p)) {
            fs.unlinkSync(p);
            prunedFiles += 1;
          }
        } catch {
          // Ignore file removal error on already-pruned files
        }
      }
    }
    return { keepCount, totalRecords: allRows.length, prunedFiles };
  }

  async createBackup(organizationId, { createdBy = null, scope = 'FULL_ORGANIZATION', notes = '' } = {}) {
    await ensureGovernanceTables();
    const id = crypto.randomUUID();
    const ref = `BKP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(crypto.randomInt(1000, 10000))}`;

    try {
      const counts = {
        members: Number(await safeScalar(`SELECT COUNT(*) AS total FROM members WHERE organization_id = ?`, [organizationId])),
        savingsAccounts: Number(await safeScalar(`SELECT COUNT(*) AS total FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ?`, [organizationId])),
        loans: Number(await safeScalar(`SELECT COUNT(*) AS total FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`, [organizationId])),
        journalEntries: Number(await safeScalar(`SELECT COUNT(*) AS total FROM journal_entries WHERE organization_id = ?`, [organizationId])),
        shareAccounts: Number(await safeScalar(`SELECT COUNT(*) AS total FROM share_accounts sh JOIN members m ON m.id = sh.member_id WHERE m.organization_id = ?`, [organizationId])),
        auditLogs: Number(await safeScalar(`SELECT COUNT(*) AS total FROM audit_logs al LEFT JOIN users u ON u.id = al.user_id WHERE u.organization_id = ?`, [organizationId])),
      };

      const includeFinancial = scope !== 'MEMBERS_ONLY';
      const includeMembers = scope !== 'FINANCIAL_ONLY';

      const payload = {
        schemaVersion: '2.0',
        generatedAt: new Date().toISOString(),
        organizationId,
        scope,
        counts,
        organization: (await safeQuery(`SELECT * FROM organizations WHERE id = ?`, [organizationId]))[0] || null,
        branches: await safeQuery(`SELECT * FROM branches WHERE organization_id = ?`, [organizationId]),
        settings: await safeQuery(`SELECT setting_key, setting_value, data_type FROM organization_settings WHERE organization_id = ?`, [organizationId]),
        usersSummary: await safeQuery(`SELECT id, email, first_name, last_name, role, status, mfa_enabled, last_login_at FROM users WHERE organization_id = ?`, [organizationId]),
        members: includeMembers ? await safeQuery(`SELECT * FROM members WHERE organization_id = ?`, [organizationId]) : [],
        savingsProducts: await safeQuery(`SELECT * FROM savings_products WHERE organization_id = ?`, [organizationId]),
        savingsAccounts: includeFinancial ? await safeQuery(`SELECT sa.* FROM savings_accounts sa JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        deposits: includeFinancial ? await safeQuery(`SELECT d.* FROM deposits d JOIN savings_accounts sa ON sa.id = d.savings_account_id JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        withdrawals: includeFinancial ? await safeQuery(`SELECT w.* FROM withdrawals w JOIN savings_accounts sa ON sa.id = w.savings_account_id JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        transfers: includeFinancial ? await safeQuery(`SELECT t.* FROM transfers t JOIN savings_accounts sa ON sa.id = t.source_account_id JOIN members m ON m.id = sa.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        shareAccounts: includeFinancial ? await safeQuery(`SELECT sh.* FROM share_accounts sh JOIN members m ON m.id = sh.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        shareTransactions: includeFinancial ? await safeQuery(`SELECT st.* FROM share_transactions st JOIN share_accounts sh ON sh.id = st.share_account_id JOIN members m ON m.id = sh.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        dividendDeclarations: includeFinancial ? await safeQuery(`SELECT * FROM dividend_declarations WHERE organization_id = ?`, [organizationId]) : [],
        dividends: includeFinancial ? await safeQuery(`SELECT dv.* FROM dividends dv JOIN share_accounts sh ON sh.id = dv.share_account_id JOIN members m ON m.id = sh.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        loanProducts: await safeQuery(`SELECT * FROM loan_products WHERE organization_id = ?`, [organizationId]),
        loanApplications: includeFinancial ? await safeQuery(`SELECT la.* FROM loan_applications la JOIN members m ON m.id = la.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        loans: includeFinancial ? await safeQuery(`SELECT l.* FROM loans l JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        loanSchedules: includeFinancial ? await safeQuery(`SELECT ls.* FROM loan_schedules ls JOIN loans l ON l.id = ls.loan_id JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        loanRepayments: includeFinancial ? await safeQuery(`SELECT lr.* FROM loan_repayments lr JOIN loans l ON l.id = lr.loan_id JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        loanPenalties: includeFinancial ? await safeQuery(`SELECT lp.* FROM loan_penalties lp JOIN loans l ON l.id = lp.loan_id JOIN members m ON m.id = l.member_id WHERE m.organization_id = ?`, [organizationId]) : [],
        chartOfAccounts: includeFinancial ? await safeQuery(`SELECT * FROM chart_of_accounts WHERE organization_id = ?`, [organizationId]) : [],
        journalEntries: includeFinancial ? await safeQuery(`SELECT * FROM journal_entries WHERE organization_id = ?`, [organizationId]) : [],
        journalEntryLines: includeFinancial ? await safeQuery(`SELECT jel.* FROM journal_entry_lines jel JOIN journal_entries je ON je.id = jel.journal_entry_id WHERE je.organization_id = ?`, [organizationId]) : [],
        generalLedger: includeFinancial ? await safeQuery(`SELECT gl.* FROM general_ledger gl JOIN journal_entries je ON je.id = gl.journal_entry_id WHERE je.organization_id = ?`, [organizationId]) : [],
        reconciliations: includeFinancial ? await safeQuery(`SELECT * FROM reconciliations WHERE organization_id = ?`, [organizationId]) : [],
        financialPeriods: includeFinancial ? await safeQuery(`SELECT * FROM financial_periods WHERE organization_id = ?`, [organizationId]) : [],
      };

      const jsonBuf = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
      const gzipped = zlib.gzipSync(jsonBuf);
      const { encrypted, data: archiveBuf } = encryptBackupBuffer(gzipped);
      const checksum = crypto.createHash('sha256').update(archiveBuf).digest('hex');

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
            id,
            organizationId,
            ref,
            scope,
            JSON.stringify(recordMeta),
            createdBy || null,
            fileName,
            notes || (encrypted ? 'Encrypted compressed archive snapshot' : 'Compressed archive snapshot'),
          ],
        }
      );

      await this.enforceRetention(organizationId);
      await writeBackupAudit(createdBy, 'BACKUP_CREATED', id, { backupRef: ref, counts: recordMeta, organizationId });

      return { id, backupRef: ref, fileName, scope, recordCounts: recordMeta, encrypted, status: 'COMPLETED' };
    } catch (err) {
      await safeQuery(
        `INSERT INTO backup_logs (id, organization_id, backup_ref, scope, record_counts, status, created_by, notes, created_at)
         VALUES (?, ?, ?, ?, ?, 'FAILED', ?, ?, NOW())`,
        [id, organizationId, ref, scope, JSON.stringify({ error: err.message }), createdBy || null, `Failed: ${err.message}`]
      );
      await notifyAdminsBackupFailure(
        organizationId,
        `Backup Failed (${ref})`,
        `Scheduled or manual database backup ${ref} failed: ${err.message}`
      );
      throw err;
    }
  }

  _readAndDecodeArchive(bkp) {
    if (!bkp.file_name) {
      throw new AppError('Backup archive filename is missing from log record.', 400);
    }
    const archivePath = resolveContainedPath(BACKUP_ARCHIVE_DIR, bkp.file_name);
    if (!fs.existsSync(archivePath)) {
      throw new NotFoundError('Backup archive file no longer exists on disk.');
    }
    const archiveBuf = fs.readFileSync(archivePath);
    const meta = parseMeta(bkp.record_counts);
    const actualHash = crypto.createHash('sha256').update(archiveBuf).digest('hex');
    if (meta.sha256 && actualHash !== meta.sha256) {
      throw new AppError(`Backup integrity verification failed: SHA-256 checksum mismatch (${actualHash.slice(0, 12)} != ${meta.sha256.slice(0, 12)}).`, 422);
    }

    const decrypted = decryptBackupBuffer(archiveBuf);
    const unzipped = zlib.gunzipSync(decrypted);
    const parsed = JSON.parse(unzipped.toString('utf8'));
    return { meta, actualHash, archiveBytes: archiveBuf.length, payload: parsed };
  }

  async verifyBackup(id, organizationId, actorUserId = null) {
    await ensureGovernanceTables();
    const [bkp] = await safeQuery(
      `SELECT * FROM backup_logs WHERE id = ? AND organization_id = ? LIMIT 1`,
      [id, organizationId]
    );
    if (!bkp) throw new NotFoundError('Backup record not found.');

    try {
      const { meta, actualHash, archiveBytes, payload } = this._readAndDecodeArchive(bkp);
      if (!payload || !payload.organization || !payload.generatedAt) {
        throw new AppError('Decoded backup archive missing required organization header.', 422);
      }

      const verifiedTables = {
        members: Array.isArray(payload.members) ? payload.members.length : 0,
        savingsAccounts: Array.isArray(payload.savingsAccounts) ? payload.savingsAccounts.length : 0,
        loans: Array.isArray(payload.loans) ? payload.loans.length : 0,
        journalEntries: Array.isArray(payload.journalEntries) ? payload.journalEntries.length : 0,
        journalEntryLines: Array.isArray(payload.journalEntryLines) ? payload.journalEntryLines.length : 0,
        shareAccounts: Array.isArray(payload.shareAccounts) ? payload.shareAccounts.length : 0,
      };

      const nextMeta = { ...meta, verifiedAt: new Date().toISOString(), verifiedTables };
      await sequelize.query(
        `UPDATE backup_logs SET status = 'VERIFIED', record_counts = ? WHERE id = ?`,
        { replacements: [JSON.stringify(nextMeta), bkp.id] }
      );
      await writeBackupAudit(actorUserId, 'BACKUP_VERIFIED', bkp.id, {
        backupRef: bkp.backup_ref,
        sha256: actualHash,
        verifiedTables,
        organizationId,
      });

      return {
        id: bkp.id,
        backupRef: bkp.backup_ref,
        status: 'VERIFIED',
        checksumMatch: true,
        sha256: actualHash,
        archiveBytes,
        verifiedTables,
        verifiedAt: nextMeta.verifiedAt,
      };
    } catch (err) {
      await safeQuery(`UPDATE backup_logs SET status = 'FAILED', notes = CONCAT(COALESCE(notes,''), ' | Verify failed: ', ?) WHERE id = ?`, [err.message.slice(0, 200), bkp.id]);
      await notifyAdminsBackupFailure(
        organizationId,
        `Backup Integrity Verification Failed (${bkp.backup_ref})`,
        `Archive verification for ${bkp.backup_ref} failed: ${err.message}`
      );
      throw err;
    }
  }

  async verifyIsolatedRestore(id, organizationId, actorUserId = null) {
    await ensureGovernanceTables();
    const [bkp] = await safeQuery(
      `SELECT * FROM backup_logs WHERE id = ? AND organization_id = ? LIMIT 1`,
      [id, organizationId]
    );
    if (!bkp) throw new NotFoundError('Backup record not found.');

    const { payload, actualHash } = this._readAndDecodeArchive(bkp);

    const memberIds = new Set((payload.members || []).map((m) => m.id));
    const orphanLoans = (payload.loans || []).filter((l) => bkp.scope === 'FULL_ORGANIZATION' && memberIds.size > 0 && !memberIds.has(l.member_id)).length;
    const orphanSavings = (payload.savingsAccounts || []).filter((s) => bkp.scope === 'FULL_ORGANIZATION' && memberIds.size > 0 && !memberIds.has(s.member_id)).length;

    const jeTotals = (payload.journalEntryLines || []).reduce(
      (acc, l) => ({
        debit: acc.debit + parseFloat(l.debit ?? l.debit_amount ?? 0),
        credit: acc.credit + parseFloat(l.credit ?? l.credit_amount ?? 0),
      }),
      { debit: 0, credit: 0 }
    );
    const ledgerBalanced = Math.abs(jeTotals.debit - jeTotals.credit) < 0.05;

    const tableSummary = {
      branches: (payload.branches || []).length,
      members: (payload.members || []).length,
      savingsAccounts: (payload.savingsAccounts || []).length,
      deposits: (payload.deposits || []).length,
      withdrawals: (payload.withdrawals || []).length,
      shareAccounts: (payload.shareAccounts || []).length,
      loans: (payload.loans || []).length,
      loanRepayments: (payload.loanRepayments || []).length,
      journalEntries: (payload.journalEntries || []).length,
      journalEntryLines: (payload.journalEntryLines || []).length,
      financialPeriods: (payload.financialPeriods || []).length,
    };

    const restoreReady = ledgerBalanced && orphanLoans === 0 && orphanSavings === 0;
    await writeBackupAudit(actorUserId, 'BACKUP_RESTORE_DRY_RUN', bkp.id, {
      backupRef: bkp.backup_ref,
      restoreReady,
      isolatedMode: true,
      liveDatabaseUntouched: true,
      ledgerBalanced,
      orphanLoans,
      orphanSavings,
      organizationId,
    });

    return {
      id: bkp.id,
      backupRef: bkp.backup_ref,
      sha256: actualHash,
      isolatedMode: true,
      liveDatabaseUntouched: true,
      restoreReady,
      integrityChecks: {
        ledgerDoubleEntryBalanced: ledgerBalanced,
        totalJournalDebits: Number(jeTotals.debit.toFixed(2)),
        totalJournalCredits: Number(jeTotals.credit.toFixed(2)),
        orphanLoanReferences: orphanLoans,
        orphanSavingsReferences: orphanSavings,
      },
      tableSummary,
      testedAt: new Date().toISOString(),
    };
  }

  getRecoveryDocumentation(retentionCount) {
    return {
      retentionCount,
      scheduleCron: '0 2 * * * (Daily 02:00 Africa/Nairobi)',
      storageIsolation: 'Stored outside public HTTP directories with AES-256-GCM encryption (SACCOENC1) when BACKUP_ENCRYPTION_KEY is set.',
      steps: [
        '1. Verify archive integrity via Checksum & Archive Verify before any recovery drill.',
        '2. Run Isolated Restore Dry-Run to validate referential integrity and GL debit/credit equality without affecting live production tables.',
        '3. Provision an empty staging MySQL database matching production schema migrations.',
        '4. Decrypt and restore staging records, verify Trial Balance & Member Balances match closing balances, then execute controlled cutover.',
      ],
    };
  }
}

export default new BackupService();
