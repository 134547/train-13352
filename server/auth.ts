import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  role_id: number;
  role_slug: string;
  role_name: string;
  is_main_admin: boolean;
  read_only: boolean;
  permissions: string[];
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

// In-memory IP rate limiter for login attempts
const ipAttempts = new Map<string, { count: number; resetAt: number }>();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function hashToken(token: string): string {
  const secret = process.env.SESSION_SECRET || 'dhiu-jharkhand-runtime-key';
  return crypto.createHmac('sha256', secret).update(token).digest('hex');
}

export function syncEnvAdminPassword() {
  const envPass = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  if (envPass) {
    const hash = hashPassword(envPass);
    db.prepare(`UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE username = 'dilshad1345'`)
      .run(hash);
  }
}

export function getAdminClaimStatus() {
  const envConfigured = Boolean(process.env.ADMIN_INITIAL_PASSWORD?.trim());
  const admin = db.prepare(`SELECT id, username, password_hash FROM users WHERE username = 'dilshad1345'`).get() as {
    id: number; username: string; password_hash: string | null;
  } | undefined;
  return {
    adminClaimed: envConfigured || Boolean(admin?.password_hash),
    envConfigured,
    adminUsername: 'dilshad1345',
  };
}

export function logAudit(
  user: { id: number | null; name: string },
  action: string,
  module: string,
  recordId: string | number | null,
  details?: Record<string, unknown> | string
) {
  const detailStr = typeof details === 'string' ? details : details ? JSON.stringify(details) : null;
  db.prepare(`
    INSERT INTO audit_logs (user_id, user_name, action, module, record_id, details)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(user.id, user.name, action, module, recordId ? String(recordId) : null, detailStr);
}

export function checkIpRateLimit(ip: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = ipAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    ipAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return { allowed: true };
  }
  if (entry.count >= 25) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true };
}

export function loadUserWithPermissions(userId: number): AuthUser | null {
  const row = db.prepare(`
    SELECT u.id, u.username, u.full_name, u.email, u.role_id, u.is_main_admin, u.read_only, u.is_active,
           r.slug AS role_slug, r.name AS role_name
    FROM users u
    JOIN roles r ON r.id = u.role_id
    WHERE u.id = ?
  `).get(userId) as {
    id: number; username: string; full_name: string; email: string | null;
    role_id: number; is_main_admin: number; read_only: number; is_active: number;
    role_slug: string; role_name: string;
  } | undefined;

  if (!row || !row.is_active) return null;

  const isMainAdmin = row.is_main_admin === 1 && row.username === 'dilshad1345';
  const readOnly = isMainAdmin ? false : row.read_only === 1;

  const rolePerms = db.prepare(`SELECT permission_code FROM role_permissions WHERE role_id = ?`).all(row.role_id) as Array<{ permission_code: string }>;
  const userOverrides = db.prepare(`SELECT permission_code, granted FROM user_permissions WHERE user_id = ?`).all(row.id) as Array<{ permission_code: string; granted: number }>;

  const permSet = new Set(rolePerms.map((p) => p.permission_code));
  for (const ov of userOverrides) {
    if (ov.granted) permSet.add(ov.permission_code);
    else permSet.delete(ov.permission_code);
  }

  // Enforce strict read-only strip if read_only = 1
  const permissions = Array.from(permSet).filter((code) => {
    if (readOnly && !code.endsWith('.view')) return false;
    return true;
  });

  return {
    id: row.id,
    username: row.username,
    full_name: row.full_name,
    email: row.email,
    role_id: row.role_id,
    role_slug: row.role_slug,
    role_name: row.role_name,
    is_main_admin: isMainAdmin,
    read_only: readOnly,
    permissions,
  };
}

export function createSession(userId: number, req: Request): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();
  db.prepare(`
    INSERT INTO sessions (user_id, token_hash, expires_at, ip_address, user_agent)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, tokenHash, expiresAt, req.ip || '', req.headers['user-agent'] || '');
  return token;
}

export function authenticateSession(token: string): AuthUser | null {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const sess = db.prepare(`
    SELECT user_id, expires_at FROM sessions WHERE token_hash = ?
  `).get(tokenHash) as { user_id: number; expires_at: string } | undefined;

  if (!sess) return null;
  if (new Date(sess.expires_at).getTime() < Date.now()) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    return null;
  }
  return loadUserWithPermissions(sess.user_id);
}

export function getOptionalAuthUser(req: Request): AuthUser | null {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearerToken) return null;
  const user = authenticateSession(bearerToken);
  if (user) req.authUser = user;
  return user;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearerToken) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  const user = authenticateSession(bearerToken);
  if (!user) {
    return res.status(401).json({ error: 'Invalid or expired session. Please log in again.' });
  }
  req.authUser = user;
  next();
}

export function requireMainAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (!req.authUser.is_main_admin) {
    return res.status(403).json({ error: 'Read-only account: Only the Main Admin can perform this action.' });
  }
  next();
}

export function requireWritePermission(permissionCode: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (req.authUser.is_main_admin) {
      return next();
    }
    if (req.authUser.read_only || !req.authUser.permissions.includes(permissionCode)) {
      return res.status(403).json({ error: 'Access denied: Your account has view-only permissions.' });
    }
    next();
  };
}

export { MAX_FAILED_ATTEMPTS, LOCKOUT_MINUTES };
