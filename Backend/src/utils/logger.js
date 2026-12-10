import winston from 'winston';
import 'winston-daily-rotate-file';
import path from 'path';
import { fileURLToPath } from 'url';
import { sanitizeLogData } from './security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const logDir = process.env.LOG_DIR || 'logs';
const logLevel = process.env.LOG_LEVEL || 'info';

export function sanitizeLogMessage(value) {
  return String(value ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 2000);
}

const formatMetadata = (meta) => {
  const keys = Object.keys(meta || {});
  if (keys.length === 0) return '';
  try {
    return ` | ${JSON.stringify(sanitizeLogData(meta))}`;
  } catch {
    return ' | [unserializable-metadata]';
  }
};

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
    const cleanMsg = sanitizeLogMessage(message);
    const metaSuffix = formatMetadata(meta);
    return stack
      ? `[${timestamp}] ${level.toUpperCase()}: ${cleanMsg}${metaSuffix}\n${stack}`
      : `[${timestamp}] ${level.toUpperCase()}: ${cleanMsg}${metaSuffix}`;
  })
);

const transports = [
  new winston.transports.Console({
    format: winston.format.combine(winston.format.colorize(), logFormat),
  }),
];

if (process.env.NODE_ENV !== 'test') {
  transports.push(
    new winston.transports.DailyRotateFile({
      filename: path.join(logDir, 'error-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      level: 'error',
      maxFiles: '30d',
      format: logFormat,
    }),
    new winston.transports.DailyRotateFile({
      filename: path.join(logDir, 'combined-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      maxFiles: '14d',
      format: logFormat,
    })
  );
}

const logger = winston.createLogger({
  level: logLevel,
  transports,
  exitOnError: false,
});

export default logger;
