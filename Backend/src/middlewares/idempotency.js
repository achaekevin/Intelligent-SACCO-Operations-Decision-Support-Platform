import crypto from 'crypto';
import { sequelize } from '../models/index.js';
import { getDbSchema, ensureGovernanceTables } from '../utils/schemaHelper.js';
import { errorResponse } from '../utils/response.js';
import logger from '../utils/logger.js';

const VALID_IDEMPOTENCY_KEY = /^[a-zA-Z0-9._:-]{8,120}$/;
const memoryStore = new Map();

function hashPayload(body) {
  try {
    return crypto.createHash('sha256').update(JSON.stringify(body ?? {})).digest('hex');
  } catch {
    return crypto.createHash('sha256').update('').digest('hex');
  }
}

export function requireIdempotency(operationName = 'financial_operation') {
  return async (req, res, next) => {
    const rawKey = req.headers['idempotency-key'];
    if (!rawKey) return next();

    const idempotencyKey = String(rawKey).trim();
    if (!VALID_IDEMPOTENCY_KEY.test(idempotencyKey)) {
      return errorResponse(res, {
        message: 'Invalid Idempotency-Key header format.',
        statusCode: 400,
        code: 'INVALID_IDEMPOTENCY_KEY',
      });
    }

    const organizationId = req.user?.organizationId || 'global';
    const userId = req.user?.id || 'anonymous';
    const routeKey = `${req.method}:${req.baseUrl || ''}${req.route?.path || req.path}:${operationName}`.slice(0, 160);
    const requestHash = hashPayload(req.body);
    const compositeMemKey = `${organizationId}:${userId}:${routeKey}:${idempotencyKey}`;

    const schema = await getDbSchema();
    const useDb = Boolean(schema?.isSnakeCase && schema.tables.has('idempotency_keys'));

    try {
      if (useDb) {
        await ensureGovernanceTables();
        const [existingRows] = await sequelize.query(
          `SELECT * FROM idempotency_keys
           WHERE organization_id = ? AND user_id = ? AND route_key = ? AND idempotency_key = ?
           LIMIT 1`,
          { replacements: [organizationId, userId, routeKey, idempotencyKey] }
        );
        const existing = existingRows?.[0];

        if (existing) {
          if (existing.request_hash !== requestHash) {
            return errorResponse(res, {
              message: 'Idempotency-Key was already used with a different transaction payload.',
              statusCode: 409,
              code: 'IDEMPOTENCY_KEY_MISMATCH',
            });
          }
          if (existing.status === 'COMPLETED' && existing.response_status && existing.response_status < 500) {
            const parsedBody = typeof existing.response_body === 'string'
              ? JSON.parse(existing.response_body)
              : existing.response_body;
            res.setHeader('X-Idempotent-Replay', 'true');
            return res.status(existing.response_status).json(parsedBody);
          }
          if (existing.status === 'PROCESSING') {
            const ageMs = Date.now() - new Date(existing.updated_at || existing.created_at).getTime();
            if (ageMs < 120000) {
              return errorResponse(res, {
                message: 'A request with this transaction key is still processing. Verify transaction status before retrying.',
                statusCode: 409,
                code: 'DUPLICATE_IN_FLIGHT',
              });
            }
          }
        }

        const recordId = existing?.id || crypto.randomUUID();
        if (existing) {
          await sequelize.query(
            `UPDATE idempotency_keys SET status = 'PROCESSING', updated_at = NOW() WHERE id = ?`,
            { replacements: [recordId] }
          );
        } else {
          await sequelize.query(
            `INSERT INTO idempotency_keys (id, organization_id, user_id, route_key, idempotency_key, request_hash, status, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, 'PROCESSING', NOW(), NOW())`,
            { replacements: [recordId, organizationId, userId, routeKey, idempotencyKey, requestHash] }
          );
        }

        const originalJson = res.json.bind(res);
        res.json = (body) => {
          res.json = originalJson;
          const finalStatus = res.statusCode || 200;
          const persistPromise = finalStatus < 500
            ? sequelize.query(
                `UPDATE idempotency_keys SET status = 'COMPLETED', response_status = ?, response_body = ?, updated_at = NOW() WHERE id = ?`,
                { replacements: [finalStatus, JSON.stringify(body ?? {}), recordId] }
              )
            : sequelize.query(
                `UPDATE idempotency_keys SET status = 'FAILED', response_status = ?, updated_at = NOW() WHERE id = ?`,
                { replacements: [finalStatus, recordId] }
              );
          persistPromise
            .catch((err) => logger.warn('Idempotency state update failed:', err.message))
            .finally(() => {
              originalJson(body);
            });
          return res;
        };

        return next();
      }

      const memExisting = memoryStore.get(compositeMemKey);
      if (memExisting) {
        if (memExisting.requestHash !== requestHash) {
          return errorResponse(res, {
            message: 'Idempotency-Key was already used with a different transaction payload.',
            statusCode: 409,
            code: 'IDEMPOTENCY_KEY_MISMATCH',
          });
        }
        if (memExisting.status === 'COMPLETED' && memExisting.responseStatus < 500) {
          res.setHeader('X-Idempotent-Replay', 'true');
          return res.status(memExisting.responseStatus).json(memExisting.responseBody);
        }
        if (memExisting.status === 'PROCESSING' && Date.now() - memExisting.updatedAt < 120000) {
          return errorResponse(res, {
            message: 'A request with this transaction key is still processing. Verify transaction status before retrying.',
            statusCode: 409,
            code: 'DUPLICATE_IN_FLIGHT',
          });
        }
      }

      memoryStore.set(compositeMemKey, {
        requestHash,
        status: 'PROCESSING',
        updatedAt: Date.now(),
      });

      const originalJson = res.json.bind(res);
      res.json = (body) => {
        res.json = originalJson;
        const finalStatus = res.statusCode || 200;
        if (finalStatus < 500) {
          memoryStore.set(compositeMemKey, {
            requestHash,
            status: 'COMPLETED',
            responseStatus: finalStatus,
            responseBody: body,
            updatedAt: Date.now(),
          });
        } else {
          memoryStore.delete(compositeMemKey);
        }
        return originalJson(body);
      };

      return next();
    } catch (err) {
      if (err?.parent?.code === 'ER_DUP_ENTRY') {
        return errorResponse(res, {
          message: 'Duplicate transaction submission detected. Please verify transaction status before retrying.',
          statusCode: 409,
          code: 'DUPLICATE_IN_FLIGHT',
        });
      }
      return next(err);
    }
  };
}

export default requireIdempotency;
