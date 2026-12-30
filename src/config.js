import path from 'node:path';

function intEnv(name, fallback, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const val = Number.parseInt(raw, 10);
  if (!Number.isFinite(val) || val < min || val > max) {
    throw new Error(`Invalid env ${name}="${raw}"`);
  }
  return val;
}

export function loadConfig(overrides = {}) {
  const dbRaw = overrides.dbPath ?? process.env.DB_PATH ?? './data/placement.sqlite';
  return {
    host: overrides.host ?? process.env.HOST ?? '127.0.0.1',
    port: overrides.port ?? intEnv('PORT', 4000, 0, 65535),
    dbPath: dbRaw === ':memory:' ? ':memory:' : path.resolve(process.cwd(), dbRaw),
    jwtSecret:
      overrides.jwtSecret ??
      process.env.JWT_SECRET ??
      'dev-placement-intelligence-secret-change-in-prod',
    jwtExpiresInSec: overrides.jwtExpiresInSec ?? intEnv('JWT_EXPIRES_IN_SEC', 86400, 60),
    refreshExpiresInSec:
      overrides.refreshExpiresInSec ?? intEnv('REFRESH_EXPIRES_IN_SEC', 604800, 300),
    rateLimitMax: overrides.rateLimitMax ?? intEnv('RATE_LIMIT_MAX', 180, 1),
    rateLimitWindowMs: overrides.rateLimitWindowMs ?? intEnv('RATE_LIMIT_WINDOW_MS', 60000, 1000),
    authRateLimitMax: overrides.authRateLimitMax ?? intEnv('AUTH_RATE_LIMIT_MAX', 30, 1),
    codeRunTimeoutMs: overrides.codeRunTimeoutMs ?? intEnv('CODE_RUN_TIMEOUT_MS', 2000, 200, 10000),
    maxBodyBytes: overrides.maxBodyBytes ?? 2 * 1024 * 1024,
    logLevel: overrides.logLevel ?? process.env.LOG_LEVEL ?? 'info',
  };
}
