import { sequelize } from '../models/index.js';
import { sanitizeLogData } from './security.js';
import { sanitizeLogMessage } from './logger.js';

const MAX_MEMORY_DIAGNOSTICS = 250;
const memoryDiagnostics = [];
let diagnosticsTableReady = false;
let diagnosticsTablePromise = null;

function sanitizePath(rawPath) {
  return sanitizeLogMessage(rawPath || '').slice(0, 255);
}

export function inferAffectedModule(pathValue = '') {
  const parts = String(pathValue).replace(/^\/api\/v1\/?/, '').split('/').filter(Boolean);
  return parts[0] || 'system';
}

export async function ensureErrorDiagnosticsTable() {
  if (diagnosticsTableReady) return true;
  if (diagnosticsTablePromise) return diagnosticsTablePromise;

  diagnosticsTablePromise = (async () => {
    try {
      await sequelize.query(`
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
      diagnosticsTableReady = true;
      return true;
    } catch {
      return false;
    } finally {
      diagnosticsTablePromise = null;
    }
  })();

  return diagnosticsTablePromise;
}

export async function recordErrorDiagnostic(entry) {
  try {
    const safeEntry = {
      referenceId: sanitizeLogMessage(entry.referenceId).slice(0, 40),
      requestId: sanitizeLogMessage(entry.requestId || '').slice(0, 80) || null,
      organizationId: entry.organizationId || null,
      userId: entry.userId || null,
      userRole: entry.userRole ? sanitizeLogMessage(entry.userRole).slice(0, 50) : null,
      errorType: sanitizeLogMessage(entry.errorType || 'Error').slice(0, 100),
      errorCode: sanitizeLogMessage(entry.errorCode || 'INTERNAL_SERVER_ERROR').slice(0, 80),
      statusCode: Number(entry.statusCode) || 500,
      message: sanitizeLogMessage(entry.message || 'Unexpected error').slice(0, 500),
      moduleName: sanitizeLogMessage(entry.moduleName || inferAffectedModule(entry.requestPath)).slice(0, 80),
      httpMethod: sanitizeLogMessage(entry.httpMethod || 'GET').slice(0, 12),
      requestPath: sanitizePath(entry.requestPath),
      metadata: entry.metadata ? sanitizeLogData(entry.metadata) : null,
      timestamp: entry.timestamp || new Date().toISOString(),
    };

    memoryDiagnostics.unshift(safeEntry);
    if (memoryDiagnostics.length > MAX_MEMORY_DIAGNOSTICS) {
      memoryDiagnostics.length = MAX_MEMORY_DIAGNOSTICS;
    }

    const ready = await ensureErrorDiagnosticsTable();
    if (ready) {
      await sequelize.query(
        `INSERT IGNORE INTO error_diagnostics
         (id, reference_id, request_id, organization_id, user_id, user_role, error_type, error_code, status_code, message, module_name, http_method, request_path, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
        {
          replacements: [
            safeEntry.referenceId,
            safeEntry.referenceId,
            safeEntry.requestId,
            safeEntry.organizationId,
            safeEntry.userId,
            safeEntry.userRole,
            safeEntry.errorType,
            safeEntry.errorCode,
            safeEntry.statusCode,
            safeEntry.message,
            safeEntry.moduleName,
            safeEntry.httpMethod,
            safeEntry.requestPath,
            safeEntry.metadata ? JSON.stringify(safeEntry.metadata) : null,
          ],
        }
      );
    }
  } catch {
    // Logging/diagnostic persistence failures must never crash or block error responses
  }
}

function canAdminViewDiagnostic(row, organizationId) {
  if (!row) return false;
  if (row.organizationId && String(row.organizationId) === String(organizationId)) return true;
  if (!row.organizationId && !row.userId) return true;
  return false;
}

function toSafeAdminView(row) {
  return {
    referenceId: row.referenceId || row.reference_id,
    requestId: row.requestId || row.request_id || null,
    errorType: row.errorType || row.error_type,
    errorCode: row.errorCode || row.error_code,
    statusCode: Number(row.statusCode || row.status_code || 500),
    message: row.message,
    moduleName: row.moduleName || row.module_name,
    httpMethod: row.httpMethod || row.http_method,
    requestPath: row.requestPath || row.request_path,
    userId: row.userId || row.user_id || null,
    userRole: row.userRole || row.user_role || null,
    metadata: typeof row.metadata === 'string' ? (() => { try { return JSON.parse(row.metadata); } catch { return null; } })() : (row.metadata || null),
    timestamp: row.timestamp || row.created_at,
  };
}

export async function findDiagnosticByReferenceId(referenceId, organizationId) {
  const ref = sanitizeLogMessage(referenceId).trim();
  if (!ref) return null;

  const memMatch = memoryDiagnostics.find((item) => item.referenceId === ref);
  if (memMatch) {
    return canAdminViewDiagnostic(memMatch, organizationId) ? toSafeAdminView(memMatch) : null;
  }

  try {
    const ready = await ensureErrorDiagnosticsTable();
    if (!ready) return null;
    const [rows] = await sequelize.query(
      `SELECT * FROM error_diagnostics
       WHERE reference_id = ?
         AND (organization_id = ? OR (organization_id IS NULL AND user_id IS NULL))
       LIMIT 1`,
      { replacements: [ref, organizationId] }
    );
    return rows?.[0] ? toSafeAdminView(rows[0]) : null;
  } catch {
    return null;
  }
}

export async function listDiagnostics({ organizationId, statusCode = null, moduleName = null, search = null, limit = 50 } = {}) {
  const cappedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));

  try {
    const ready = await ensureErrorDiagnosticsTable();
    if (ready) {
      const conds = ['(organization_id = ? OR (organization_id IS NULL AND user_id IS NULL))'];
      const params = [organizationId];
      if (statusCode) {
        conds.push('status_code = ?');
        params.push(parseInt(statusCode, 10));
      }
      if (moduleName) {
        conds.push('module_name = ?');
        params.push(String(moduleName).slice(0, 80));
      }
      if (search) {
        conds.push('(reference_id LIKE ? OR message LIKE ? OR request_path LIKE ? OR error_code LIKE ?)');
        const pat = `%${String(search).trim()}%`;
        params.push(pat, pat, pat, pat);
      }
      const [rows] = await sequelize.query(
        `SELECT * FROM error_diagnostics WHERE ${conds.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
        { replacements: [...params, cappedLimit] }
      );
      if (rows && rows.length > 0) {
        return rows.map(toSafeAdminView);
      }
    }
  } catch {
    // Fall back to in-memory ring when DB is offline
  }

  return memoryDiagnostics
    .filter((row) => canAdminViewDiagnostic(row, organizationId))
    .filter((row) => (!statusCode || row.statusCode === parseInt(statusCode, 10)))
    .filter((row) => (!moduleName || row.moduleName === moduleName))
    .filter((row) => {
      if (!search) return true;
      const q = String(search).toLowerCase();
      return (
        row.referenceId.toLowerCase().includes(q) ||
        row.message.toLowerCase().includes(q) ||
        row.requestPath.toLowerCase().includes(q) ||
        row.errorCode.toLowerCase().includes(q)
      );
    })
    .slice(0, cappedLimit)
    .map(toSafeAdminView);
}
