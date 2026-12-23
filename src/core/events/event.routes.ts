import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { OrderEventBus } from '../order/order.events.js';

const HEARTBEAT_INTERVAL_MS = 15_000;

/**
 * GET /api/events — aliran Server-Sent Events untuk perubahan pesanan
 * (NFR-02). Setiap event dikirim sebagai `event: <tipe>` dan `data: <JSON>`.
 */
export function createEventRoutes(
  events: OrderEventBus,
  authenticate: RequestHandler,
): Router {
  const router = Router();

  router.get('/', authenticate, (req: Request, res: Response) => {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write(': connected\n\n');

    let closed = false;
    const unsubscribe = events.subscribe((event) => {
      if (closed) {
        return;
      }
      try {
        res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      } catch {
        cleanup();
      }
    });

    const heartbeat = setInterval(() => {
      if (!closed) {
        res.write(': ping\n\n');
      }
    }, HEARTBEAT_INTERVAL_MS);
    heartbeat.unref();

    function cleanup(): void {
      if (closed) {
        return;
      }
      closed = true;
      clearInterval(heartbeat);
      unsubscribe();
    }

    req.on('close', cleanup);
    res.on('close', cleanup);
  });

  return router;
}
