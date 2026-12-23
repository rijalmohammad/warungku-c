import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { verifyToken, type SessionStaff } from '../core/auth/token.js';
import { HttpError } from '../lib/http-error.js';

declare global {
  namespace Express {
    interface Request {
      staff?: SessionStaff;
    }
  }
}

function extractBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null;
  }
  const [scheme, token] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token;
}

/** Middleware yang memvalidasi token sesi Bearer dan mengisi `req.staff`. */
export function createAuthenticate(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Token sesi diperlukan.'));
      return;
    }
    try {
      req.staff = verifyToken(token);
      next();
    } catch {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Token sesi tidak valid atau telah kedaluwarsa.'));
    }
  };
}
