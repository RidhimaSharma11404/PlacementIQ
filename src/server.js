import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { openDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { createLogger } from './middleware/logger.js';
import { AppError } from './middleware/errors.js';
import { SlidingWindowRateLimiter } from './middleware/rateLimiter.js';
import { sendJson, serveStatic } from './middleware/httpUtils.js';
import { AuthService } from './services/authService.js';
import { ResumeService } from './services/resumeService.js';
import { AssessmentService } from './services/assessmentService.js';
import { CodingService } from './services/codingService.js';
import { AnalyticsService } from './services/analyticsService.js';
import { createApiHandler } from './routes/router.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '../public');

function applyHeaders(res, requestId) {
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Request-Id');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
}

export function createApp(overrides = {}) {
  const config = loadConfig(overrides);
  const logger = overrides.logger ?? createLogger({ level: config.logLevel });
  const db = openDatabase(config.dbPath);
  seedDatabase(db);

  const services = {
    auth: new AuthService(db, config),
    resumes: new ResumeService(db),
    assessments: new AssessmentService(db),
    coding: new CodingService(db, config),
    analytics: new AnalyticsService(db),
  };

  const limiters = {
    api: new SlidingWindowRateLimiter({
      maxRequests: config.rateLimitMax,
      windowMs: config.rateLimitWindowMs,
    }),
    auth: new SlidingWindowRateLimiter({
      maxRequests: config.authRateLimitMax,
      windowMs: config.rateLimitWindowMs,
    }),
  };

  const handleApi = createApiHandler({ services, limiters, config });

  const server = http.createServer(async (req, res) => {
    const requestId = String(req.headers['x-request-id'] || crypto.randomUUID());
    applyHeaders(res, requestId);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const started = Date.now();
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    res.on('finish', () => {
      if (url.pathname.startsWith('/api/')) {
        logger.info('api request', {
          requestId,
          method: req.method,
          path: url.pathname,
          status: res.statusCode,
          durationMs: Date.now() - started,
        });
      }
    });

    try {
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url);
        return;
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        await serveStatic(res, PUBLIC_DIR, url.pathname);
        return;
      }
      sendJson(res, 405, { error: 'Method not allowed' });
    } catch (err) {
      if (err instanceof AppError) {
        sendJson(res, err.statusCode, {
          error: err.message,
          ...(err.details ? { details: err.details } : {}),
          requestId,
        });
        return;
      }
      logger.error('unhandled server error', {
        requestId,
        method: req.method,
        path: url.pathname,
        error: err instanceof Error ? err.message : String(err),
      });
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal server error', requestId });
      } else {
        res.end();
      }
    }
  });

  async function start() {
    await new Promise((resolve) => server.listen(config.port, config.host, resolve));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : config.port;
    const baseUrl = `http://${config.host}:${port}`;
    logger.info('Placement Intelligence Platform listening', { url: baseUrl, dbPath: config.dbPath });
    return { baseUrl, port };
  }

  async function close() {
    await new Promise((resolve) => server.close(() => resolve()));
    db.close();
  }

  return { config, db, services, server, start, close };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const app = createApp();
  const logger = createLogger({ level: app.config.logLevel });

  const shutdown = async (signal) => {
    logger.info('shutting down', { signal });
    await app.close();
    process.exit(0);
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  app.start().catch((err) => {
    logger.error('startup failed', { error: err.message });
    process.exit(1);
  });
}
