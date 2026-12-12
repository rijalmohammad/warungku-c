import cors from 'cors';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { ProductConfig } from '../config/types.js';

export interface AppOptions {
  config: ProductConfig;
  /** Waktu aplikasi mulai berjalan (untuk endpoint health). */
  startedAt?: Date;
}

function isoOrNow(startedAt: Date): number {
  return Math.max(0, Math.floor((Date.now() - startedAt.getTime()) / 1000));
}

/**
 * Membangun aplikasi Express berdasarkan konfigurasi produk aktif.
 * Modul fitur opsional akan didaftarkan di sini pada fase berikutnya.
 */
export function createApp({ config, startedAt = new Date() }: AppOptions): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      product: config.product,
      uptimeSeconds: isoOrNow(startedAt),
    });
  });

  app.get('/api/config', (_req: Request, res: Response) => {
    res.json(config);
  });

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
    console.error('[WarungKu] Kesalahan tidak tertangani:', error);
    res.status(500).json({
      error: 'INTERNAL_ERROR',
      message: 'Terjadi kesalahan pada server.',
    });
  });

  return app;
}
