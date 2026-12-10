import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import hpp from 'hpp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import requestContext from './middlewares/requestContext.js';
import errorHandler from './middlewares/errorHandler.js';
import { errorResponse, notFoundResponse } from './utils/response.js';
import apiRoutes from './routes/index.js';
import { setupSwagger } from './config/swagger.js';
import logger from './utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const createApp = () => {
  const app = express();
  app.use(requestContext);

  const trustProxyRaw = String(process.env.TRUST_PROXY || '').trim();
  if (trustProxyRaw) {
    app.set(
      'trust proxy',
      trustProxyRaw === 'true' ? 1 : /^\d+$/.test(trustProxyRaw) ? parseInt(trustProxyRaw, 10) : trustProxyRaw
    );
  }

  // Enforce HTTPS behind TLS-terminating reverse proxy when explicitly enabled
  if (process.env.NODE_ENV === 'production' && process.env.FORCE_HTTPS === 'true') {
    app.use((req, res, next) => {
      if (!req.secure && req.headers['x-forwarded-proto'] === 'http') {
        return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
      }
      return next();
    });
  }

  // ─── Security Headers ────────────────────────────────────────
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: process.env.NODE_ENV === 'production'
      ? { maxAge: 31536000, includeSubDomains: true }
      : false,
    crossOriginEmbedderPolicy: false,
  }));

  app.use((req, res, next) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    next();
  });

  // ─── CORS ─────────────────────────────────────────────────────
  app.use(cors({
    origin: (origin, callback) => {
      const allowed = [
        ...(process.env.CORS_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5174')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        ...(process.env.RENDER_EXTERNAL_URL ? [process.env.RENDER_EXTERNAL_URL.trim()] : []),
      ];
      // Allow all requests in development (including network access)
      if (!origin || allowed.includes(origin) || process.env.NODE_ENV === 'development') {
        return callback(null, true);
      }
      callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-Id', 'X-Correlation-Id', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-Id', 'X-Error-Reference-Id', 'X-Idempotent-Replay', 'Retry-After'],
    maxAge: 86400,
  }));

  app.use(rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX) || 100,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
      const retryAfterSeconds = req.rateLimit?.resetTime
        ? Math.max(1, Math.ceil((new Date(req.rateLimit.resetTime).getTime() - Date.now()) / 1000))
        : Math.ceil((parseInt(process.env.RATE_LIMIT_WINDOW_MS, 10) || 900000) / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return errorResponse(res, {
        message: 'Too many requests. Please try again later.',
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
        retryAfterSeconds,
      });
    },
    skip: (req) => process.env.NODE_ENV === 'test',
  }));

  // ─── Body Parsers ─────────────────────────────────────────────
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  app.use(cookieParser(process.env.COOKIE_SECRET));

  // ─── HTTP Parameter Pollution Prevention ─────────────────────
  app.use(hpp());

  // ─── Compression ─────────────────────────────────────────────
  app.use(compression());

  // ─── HTTP Request Logging ─────────────────────────────────────
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('combined', {
      stream: { write: (message) => logger.info(message.trim()) },
      skip: (req) => req.url === '/api/v1/health',
    }));
  }

  // Public static serving of /uploads removed — uploaded KYC/loan files are served only via authenticated API routes.

  // ─── Swagger Docs ─────────────────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    setupSwagger(app);
    logger.info('Swagger docs available at /api-docs');
  }

  // ─── API Routes ───────────────────────────────────────────────
  app.use('/api/v1', apiRoutes);

  // ─── Serve Built Frontend SPA (Single-Service Production Host) ─
  const frontendDistPath = path.resolve(__dirname, '../../Frontend/dist');
  const frontendIndexPath = path.join(frontendDistPath, 'index.html');
  if (fs.existsSync(frontendIndexPath)) {
    app.use(express.static(frontendDistPath, {
      maxAge: '7d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    }));

    app.get('*', (req, res, next) => {
      if (
        req.path.startsWith('/api') ||
        req.path.startsWith('/uploads') ||
        req.path.startsWith('/socket.io')
      ) {
        return next();
      }
      return res.sendFile(frontendIndexPath);
    });
  }

  app.use((req, res) => {
    return notFoundResponse(res, `Route ${req.method} ${req.originalUrl} not found`);
  });

  // ─── Global Error Handler (must be last) ──────────────────────
  app.use(errorHandler);

  return app;
};

export default createApp;
