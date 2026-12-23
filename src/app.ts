import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { ProductConfig } from '../config/types.js';
import { createAuthRoutes } from './core/auth/auth.routes.js';
import { AuthService } from './core/auth/auth.service.js';
import { PrismaStaffRepository } from './core/auth/prisma-staff.repository.js';
import type { StaffRepository } from './core/auth/staff.repository.js';
import { PrismaMenuItemRepository } from './core/menu/prisma-menu.repository.js';
import type { MenuItemRepository } from './core/menu/menu.repository.js';
import { createMenuRoutes } from './core/menu/menu.routes.js';
import { MenuService } from './core/menu/menu.service.js';
import { HttpError } from './lib/http-error.js';
import { createEventRoutes } from './core/events/event.routes.js';
import { OrderEventBus } from './core/order/order.events.js';
import { PrismaOrderRepository } from './core/order/prisma-order.repository.js';
import type { OrderRepository } from './core/order/order.types.js';
import { createOrderRoutes } from './core/order/order.routes.js';
import { OrderService } from './core/order/order.service.js';
import { createAuthenticate } from './middleware/authenticate.js';

export interface AppRepositories {
  staff: StaffRepository;
  menuItems: MenuItemRepository;
  orders: OrderRepository;
}

export interface AppOptions {
  config: ProductConfig;
  /** Waktu aplikasi mulai berjalan (untuk endpoint health). */
  startedAt?: Date;
  /** Repositori kustom (dipakai pengujian); default memakai Prisma. */
  repositories?: Partial<AppRepositories>;
  /** Bus event kustom untuk pengujian aliran SSE. */
  orderEvents?: OrderEventBus;
  /**
   * Origin frontend yang diizinkan mengakses API (CORS).
   * `'*'` mencerminkan origin peminta. Default dibaca dari env `CORS_ORIGINS`.
   */
  allowedOrigins?: string[] | '*';
}

function parseAllowedOrigins(raw: string | undefined): string[] | '*' {
  const value = raw?.trim();
  if (!value || value === '*') {
    return '*';
  }
  const origins = value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
  return origins.length > 0 ? origins : '*';
}

function isoOrNow(startedAt: Date): number {
  return Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 1000));
}

/**
 * Membangun aplikasi Express berdasarkan konfigurasi produk aktif.
 * Modul fitur opsional akan didaftarkan di sini pada fase berikutnya.
 */
export function createApp({
  config,
  startedAt = new Date(),
  repositories,
  allowedOrigins,
  orderEvents,
}: AppOptions): Express {
  const app = express();
  const staffRepository = repositories?.staff ?? new PrismaStaffRepository();
  const menuItemRepository = repositories?.menuItems ?? new PrismaMenuItemRepository();
  const orderRepository = repositories?.orders ?? new PrismaOrderRepository();
  const authService = new AuthService(staffRepository);
  const menuService = new MenuService(menuItemRepository);
  const eventBus = orderEvents ?? new OrderEventBus();
  const orderService = new OrderService(orderRepository, menuItemRepository, config, eventBus);
  const authenticate = createAuthenticate();
  const corsOrigins = allowedOrigins ?? parseAllowedOrigins(process.env.CORS_ORIGINS);

  app.disable('x-powered-by');
  app.use(cors({ origin: corsOrigins === '*' ? true : corsOrigins }));
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      product: config.product,
      uptimeSeconds: isoOrNow(startedAt),
    });
  });

  // Autentikasi staf (publik).
  app.use('/api/auth', createAuthRoutes(authService));

  // Seluruh endpoint selain /health dan /api/auth/login membutuhkan sesi staf.
  app.get('/api/config', authenticate, (_req: Request, res: Response) => {
    res.json(config);
  });

  app.use('/api/menu-items', createMenuRoutes(menuService, authenticate));
  app.use('/api/orders', createOrderRoutes(orderService, authenticate));
  app.use(
    '/api/events',
    createEventRoutes(eventBus, () => orderService.listActive(), authenticate),
  );

  app.use((req: Request, res: Response) => {
    res.status(404).json({
      error: 'NOT_FOUND',
      message: `Rute tidak ditemukan: ${req.method} ${req.path}`,
    });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof SyntaxError && 'body' in error) {
      res.status(400).json({
        error: 'INVALID_JSON',
        message: 'Body permintaan bukan JSON yang valid.',
      });
      return;
    }

    if (error instanceof HttpError) {
      const payload: { error: string; message: string; details?: unknown } = {
        error: error.code,
        message: error.message,
      };
      if (error.details !== undefined) {
        payload.details = error.details;
      }
      res.status(error.status).json(payload);
      return;
    }

    console.error('[WarungKu] Kesalahan tidak tertangani:', error);
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan pada server.',
    });
  });

  return app;
}
