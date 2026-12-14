import { createClient } from 'redis';
import logger from '../utils/logger.js';

let redisClient = null;
let redisWarned = false;
const memoryStore = new Map();
const MAX_MEMORY_ENTRIES = 10000;

const setMemoryEntry = (key, value, ttlSeconds = null) => {
  if (memoryStore.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryStore.keys().next().value;
    if (oldestKey !== undefined) memoryStore.delete(oldestKey);
  }
  const expiresAt = ttlSeconds && Number(ttlSeconds) > 0
    ? Date.now() + Number(ttlSeconds) * 1000
    : null;
  memoryStore.set(key, { serialized: JSON.stringify(value), expiresAt });
};

const getMemoryEntry = (key) => {
  const entry = memoryStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt && entry.expiresAt <= Date.now()) {
    memoryStore.delete(key);
    return null;
  }
  return entry.serialized;
};

export const connectRedis = async () => {
  try {
    const client = createClient({
      socket: {
        host: process.env.REDIS_HOST || 'localhost',
        port: parseInt(process.env.REDIS_PORT) || 6379,
        reconnectStrategy: false,
      },
      ...(process.env.REDIS_PASSWORD && { password: process.env.REDIS_PASSWORD }),
      database: parseInt(process.env.REDIS_DB) || 0,
    });

    client.on('error', (err) => {
      if (!redisWarned) {
        logger.warn(`Redis notice: ${err.message}. System running with in-memory fallback.`);
        redisWarned = true;
      }
    });

    client.on('connect', () => logger.info('Redis connected successfully'));
    client.on('ready', () => logger.info('Redis client ready'));

    await client.connect();
    redisClient = client;
    return redisClient;
  } catch (err) {
    if (!redisWarned) {
      logger.warn(`Redis is not active locally (${err.message}). Caching running in safe fallback mode.`);
      redisWarned = true;
    }
    return null;
  }
};

export const getRedisClient = () => {
  return redisClient;
};

export const redisSet = async (key, value, ttlSeconds = null) => {
  try {
    if (!redisClient || !redisClient.isOpen) {
      setMemoryEntry(key, value, ttlSeconds);
      return;
    }
    const serialized = JSON.stringify(value);
    if (ttlSeconds) {
      await redisClient.setEx(key, ttlSeconds, serialized);
    } else {
      await redisClient.set(key, serialized);
    }
  } catch {
    setMemoryEntry(key, value, ttlSeconds);
  }
};

export const redisGet = async (key) => {
  try {
    if (!redisClient || !redisClient.isOpen) {
      const raw = getMemoryEntry(key);
      return raw ? JSON.parse(raw) : null;
    }
    const value = await redisClient.get(key);
    return value ? JSON.parse(value) : null;
  } catch {
    return null;
  }
};

export const redisDel = async (key) => {
  try {
    memoryStore.delete(key);
    if (!redisClient || !redisClient.isOpen) return;
    await redisClient.del(key);
  } catch {
    // Ignore fallback cleanup errors
  }
};

export const redisExists = async (key) => {
  try {
    if (!redisClient || !redisClient.isOpen) {
      return getMemoryEntry(key) !== null ? 1 : 0;
    }
    return await redisClient.exists(key);
  } catch {
    return 0;
  }
};

export default { connectRedis, getRedisClient, redisSet, redisGet, redisDel, redisExists };
