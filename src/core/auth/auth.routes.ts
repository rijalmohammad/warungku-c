import { Router, type Request, type Response } from 'express';
import { HttpError } from '../../lib/http-error.js';
import { asyncHandler } from '../../middleware/async-handler.js';
import type { AuthService } from './auth.service.js';

function parseLoginBody(body: unknown): { email: string; password: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body permintaan harus berupa objek JSON.');
  }
  const source = body as Record<string, unknown>;
  const email = source['email'];
  const password = source['password'];

  if (typeof email !== 'string' || email.trim() === '') {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Field email wajib diisi.');
  }
  if (typeof password !== 'string' || password === '') {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Field password wajib diisi.');
  }
  return { email, password };
}

export function createAuthRoutes(authService: AuthService): Router {
  const router = Router();

  router.post(
    '/login',
    asyncHandler(async (req: Request, res: Response) => {
      const { email, password } = parseLoginBody(req.body);
      const result = await authService.login(email, password);
      res.status(200).json(result);
    }),
  );

  return router;
}
