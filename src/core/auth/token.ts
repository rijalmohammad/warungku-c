import jwt from 'jsonwebtoken';
import { isRole, type Role } from './roles.js';

/** Masa berlaku sesi staf: 12 jam (FR-USR-01, NFR-06). */
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

export interface SessionStaff {
  id: number;
  name: string;
  email: string;
  roles: Role[];
}

interface SessionPayload {
  name: string;
  email: string;
  roles: Role[];
}

const DEV_FALLBACK_SECRET = 'warungku-dev-session-secret';

function getSessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret !== undefined && secret.trim() !== '') {
    return secret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET wajib diisi pada lingkungan production.');
  }
  return DEV_FALLBACK_SECRET;
}

export function issueToken(staff: SessionStaff): string {
  const payload: SessionPayload = {
    name: staff.name,
    email: staff.email,
    roles: staff.roles,
  };
  return jwt.sign(payload, getSessionSecret(), {
    algorithm: 'HS256',
    subject: String(staff.id),
    expiresIn: SESSION_TTL_SECONDS,
  });
}

/**
 * Memverifikasi token sesi dan mengembalikan identitas staf.
 * Melempar error bila token tidak valid, diubah, atau kedaluwarsa.
 */
export function verifyToken(token: string): SessionStaff {
  const decoded = jwt.verify(token, getSessionSecret(), { algorithms: ['HS256'] });
  if (typeof decoded === 'string' || typeof decoded.sub !== 'string') {
    throw new Error('Token sesi tidak valid.');
  }

  const payload = decoded as jwt.JwtPayload & Partial<SessionPayload>;
  if (
    typeof payload.name !== 'string' ||
    typeof payload.email !== 'string' ||
    !Array.isArray(payload.roles)
  ) {
    throw new Error('Token sesi tidak valid.');
  }

  const roles = payload.roles.filter(isRole);
  if (roles.length === 0 || roles.length !== payload.roles.length) {
    throw new Error('Token sesi tidak valid.');
  }

  const id = Number(decoded.sub);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Token sesi tidak valid.');
  }

  return { id, name: payload.name, email: payload.email, roles };
}
