import { Router, type Request, type RequestHandler, type Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import type { OrderEvent, OrderEventBus } from '../order/order.events.js';
import type { OrderRecord } from '../order/order.types.js';

const HEARTBEAT_INTERVAL_MS = 15_000;

function writeBlock(res: Response, eventName: string, payload: unknown): void {
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
}

/**
 * GET /api/events — aliran Server-Sent Events untuk perubahan pesanan
 * (NFR-02). Setiap event dikirim sebagai `event: <tipe>` dan `data: <JSON>`.
 * Saat klien terhubung, server langsung mengirim `order.snapshot` berisi
 * pesanan aktif (NEW, PREPARING, READY) agar layar staf langsung terisi.
 */
export function createEventRoutes(
  events: OrderEventBus,
  listActiveOrders: () => Promise<OrderRecord[]>,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.get(
    '/',
    authenticate,
    asyncHandler(async (req: Request, res: Response) => {
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders();
      res.write(': connected\n\n');

      let closed = false;
      let ready = false;
      const pending: OrderEvent[] = [];

      function cleanup(): void {
        if (closed) {
          return;
        }
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
      }

      function safeWrite(eventName: string, payload: unknown): void {
        if (closed) {
          return;
        }
        try {
          writeBlock(res, eventName, payload);
        } catch {
          cleanup();
        }
      }

      const unsubscribe = events.subscribe((event) => {
        if (closed) {
          return;
        }
        if (!ready) {
          pending.push(event);
          return;
        }
        safeWrite(event.type, event);
      });

      const heartbeat = setInterval(() => {
        if (closed) {
          return;
        }
        try {
          res.write(': ping\n\n');
        } catch {
          cleanup();
        }
      }, HEARTBEAT_INTERVAL_MS);
      heartbeat.unref();

      req.on('close', cleanup);
      res.on('close', cleanup);

      let activeOrders: OrderRecord[];
      try {
        activeOrders = await listActiveOrders();
      } catch (error) {
        console.error('[WarungKu] Gagal mengambil snapshot pesanan aktif:', error);
        cleanup();
        if (!res.writableEnded) {
          res.end();
        }
        return;
      }

      if (closed) {
        return;
      }

      safeWrite('order.snapshot', {
        type: 'order.snapshot',
        orders: activeOrders,
        emittedAt: new Date().toISOString(),
      });
      ready = true;
      for (const event of pending.splice(0)) {
        safeWrite(event.type, event);
      }
    }),
  );

  return router;
}
