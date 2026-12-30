import crypto from 'node:crypto';
import { hashPassword, verifyPassword } from '../db/seed.js';
import { badRequest, conflict, unauthorized } from '../middleware/errors.js';

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input) {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

export function signJwt(payload, secret, expiresInSec) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const jti = crypto.randomBytes(12).toString('hex');
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      jti,
      iat: nowSec,
      exp: nowSec + expiresInSec,
    })
  );
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');
  return { token: `${header}.${body}.${signature}`, jti, exp: nowSec + expiresInSec };
}

export function verifyJwt(token, secret) {
  if (!token || typeof token !== 'string') throw unauthorized('Missing authentication token');
  const parts = token.split('.');
  if (parts.length !== 3) throw unauthorized('Malformed JWT');
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw unauthorized('Invalid token signature');
  }

  let claims;
  try {
    claims = JSON.parse(base64UrlDecode(body));
  } catch {
    throw unauthorized('Corrupt token payload');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!claims.exp || claims.exp <= nowSec) {
    throw unauthorized('Token expired');
  }
  return claims;
}

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    targetRole: row.target_role,
    graduationYear: row.graduation_year,
    createdAt: row.created_at,
  };
}

export class AuthService {
  constructor(db, config) {
    this.db = db;
    this.secret = config.jwtSecret;
    this.accessTtl = config.jwtExpiresInSec;
    this.refreshTtl = config.refreshExpiresInSec;
  }

  issueTokens(user) {
    const access = signJwt(
      { sub: user.id, email: user.email, role: user.role, typ: 'access' },
      this.secret,
      this.accessTtl
    );
    const refresh = signJwt(
      { sub: user.id, typ: 'refresh' },
      this.secret,
      this.refreshTtl
    );
    this.db
      .prepare('INSERT INTO refresh_tokens (jti, user_id, expires_at, revoked, created_at) VALUES (?, ?, ?, 0, ?)')
      .run(refresh.jti, user.id, refresh.exp * 1000, Date.now());
    return {
      accessToken: access.token,
      refreshToken: refresh.token,
      expiresIn: this.accessTtl,
    };
  }

  register({ name, email, password, targetRole = 'Software Development Engineer', graduationYear = 2027 }) {
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (cleanName.length < 2) throw badRequest('Name must be at least 2 characters');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw badRequest('Valid email is required');
    if (typeof password !== 'string' || password.length < 8) {
      throw badRequest('Password must be at least 8 characters');
    }

    const exists = this.db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (exists) throw conflict('An account with this email already exists');

    const id = `usr_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    this.db
      .prepare(`
        INSERT INTO users (id, name, email, password_hash, role, target_role, graduation_year, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'student', ?, ?, ?, ?)
      `)
      .run(
        id,
        cleanName,
        cleanEmail,
        hashPassword(password),
        String(targetRole).slice(0, 80),
        Number.isInteger(graduationYear) ? graduationYear : null,
        now,
        now
      );

    const userRow = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    return { user: publicUser(userRow), ...this.issueTokens(userRow) };
  }

  login({ email, password }) {
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || typeof password !== 'string') {
      throw badRequest('Email and password are required');
    }
    const row = this.db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw unauthorized('Invalid email or password');
    }
    return { user: publicUser(row), ...this.issueTokens(row) };
  }

  refresh(refreshToken) {
    const claims = verifyJwt(refreshToken, this.secret);
    if (claims.typ !== 'refresh') throw unauthorized('Invalid refresh token');

    const stored = this.db
      .prepare('SELECT * FROM refresh_tokens WHERE jti = ? AND revoked = 0')
      .get(claims.jti);
    if (!stored || stored.expires_at <= Date.now()) {
      throw unauthorized('Refresh token revoked or expired');
    }

    // Rotate refresh token
    this.db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE jti = ?').run(claims.jti);
    const userRow = this.db.prepare('SELECT * FROM users WHERE id = ?').get(claims.sub);
    if (!userRow) throw unauthorized('User not found');

    return { user: publicUser(userRow), ...this.issueTokens(userRow) };
  }

  logout(accessToken, refreshToken = null) {
    try {
      const claims = verifyJwt(accessToken, this.secret);
      this.db
        .prepare('INSERT OR IGNORE INTO revoked_tokens (jti, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
        .run(claims.jti, claims.sub, claims.exp * 1000, Date.now());
    } catch {
      // Ignore already expired access token during logout
    }
    if (refreshToken) {
      try {
        const rClaims = verifyJwt(refreshToken, this.secret);
        this.db.prepare('UPDATE refresh_tokens SET revoked = 1 WHERE jti = ?').run(rClaims.jti);
      } catch {
        // Ignore
      }
    }
  }

  authenticateRequest(req) {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      throw unauthorized('Missing Bearer token in Authorization header');
    }
    const token = authHeader.slice(7).trim();
    const claims = verifyJwt(token, this.secret);
    if (claims.typ !== 'access') throw unauthorized('Invalid access token');

    const revoked = this.db.prepare('SELECT jti FROM revoked_tokens WHERE jti = ?').get(claims.jti);
    if (revoked) throw unauthorized('Token has been revoked');

    const userRow = this.db.prepare('SELECT * FROM users WHERE id = ?').get(claims.sub);
    if (!userRow) throw unauthorized('User account no longer exists');

    return { user: publicUser(userRow), claims, token };
  }

  updateProfile(userId, { name, targetRole, graduationYear }) {
    const current = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!current) throw unauthorized('User not found');
    const nextName = typeof name === 'string' && name.trim().length >= 2 ? name.trim() : current.name;
    const nextRole =
      typeof targetRole === 'string' && targetRole.trim() ? targetRole.trim().slice(0, 80) : current.target_role;
    const nextYear = Number.isInteger(graduationYear) ? graduationYear : current.graduation_year;
    this.db
      .prepare('UPDATE users SET name = ?, target_role = ?, graduation_year = ?, updated_at = ? WHERE id = ?')
      .run(nextName, nextRole, nextYear, Date.now(), userId);
    return publicUser(this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
  }
}
