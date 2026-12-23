import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Role } from '../core/auth/roles.js';
import { HttpError } from '../lib/http-error.js';

/** Middleware RBAC: hanya peran yang diizinkan yang dapat melanjutkan permintaan. */
export function requireRoles(...allowed: Role[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const staff = req.staff;
    if (!staff) {
      next(new HttpError(401, 'UNAUTHENTICATED', 'Token sesi diperlukan.'));
      return;
    }
    if (!staff.roles.some((role) => allowed.includes(role))) {
      next(new HttpError(403, 'FORBIDDEN', 'Anda tidak memiliki akses untuk tindakan ini.'));
      return;
    }
    next();
  };
}
