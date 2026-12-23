import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { MenuItemSeed } from '../../src/core/menu/in-memory-menu.repository.js';
import { OrderEventBus, type OrderEvent } from '../../src/core/order/order.events.js';
import { bearer, createTestContext, loginAs } from '../helpers/test-context.js';

const MENU_SEEDS: MenuItemSeed[] = [
  {
    name: 'Nasi Goreng Spesial',
    price: 25_000,
    description: null,
    photoUrl: null,
    soldOut: false,
  },
];

interface SseClient {
  controller: AbortController;
  waitForEvent(eventName: string, timeoutMs?: number): Promise<OrderEvent>;
  close(): void;
}

function extractEvent(buffer: string, eventName: string): OrderEvent | null {
  for (const block of buffer.split('\n\n')) {
    const lines = block.split('\n');
    const eventLine = lines.find((line) => line.startsWith('event:'));
    const dataLine = lines.find((line) => line.startsWith('data:'));
    if (!eventLine || !dataLine) continue;
    if (eventLine.slice('event:'.length).trim() !== eventName) continue;
    try {
      return JSON.parse(dataLine.slice('data:'.length).trim()) as OrderEvent;
    } catch {
      return null;
    }
  }
  return null;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(label)), ms);
    }),
  ]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

async function openSse(port: number, token: string): Promise<SseClient> {
  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${port}/api/events`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: controller.signal,
  });
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const body = response.body;
  if (!body) throw new Error('Body SSE tidak tersedia.');
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  async function waitForEvent(eventName: string, timeoutMs = 4000): Promise<OrderEvent> {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      const found = extractEvent(buffer, eventName);
      if (found) return found;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(`Event "${eventName}" tidak diterima. Buffer: ${buffer}`);
      }
      const chunk = await withTimeout(
        reader.read(),
        remaining,
        `Menunggu event "${eventName}" melebihi batas waktu.`,
      );
      if (chunk.done) {
        throw new Error(`Aliran SSE ditutup sebelum event "${eventName}".`);
      }
      buffer += decoder.decode(chunk.value, { stream: true });
    }
  }

  return {
    controller,
    waitForEvent,
    close: () => controller.abort(),
  };
}

describe('OrderEventBus', () => {
  it('menyebarkan event ke pelanggan dan berhenti setelah unsubscribe', () => {
    const bus = new OrderEventBus();
    const received: OrderEvent[] = [];
    const unsubscribe = bus.subscribe((event) => received.push(event));
    expect(bus.listenerCount()).toBe(1);

    const event: OrderEvent = {
      type: 'order.created',
      order: {
        id: 1,
        code: 'A-001',
        channel: 'TAKEAWAY',
        status: 'NEW',
        customerName: 'Budi',
        cancelReason: null,
        total: 25_000,
        items: [],
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      emittedAt: '2026-01-01T00:00:00.000Z',
    };
    bus.publish(event);
    expect(received).toEqual([event]);

    unsubscribe();
    bus.publish(event);
    expect(received).toHaveLength(1);
    expect(bus.listenerCount()).toBe(0);
  });

  it('melanjutkan pengiriman walau satu pendengar melempar error', () => {
    const bus = new OrderEventBus();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const received: OrderEvent[] = [];
    bus.subscribe(() => {
      throw new Error('listener rusak');
    });
    bus.subscribe((event) => received.push(event));

    const event = {
      type: 'order.updated',
      order: {
        id: 1,
        code: 'A-001',
        channel: 'TAKEAWAY',
        status: 'NEW',
        customerName: null,
        cancelReason: null,
        total: 0,
        items: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      emittedAt: new Date().toISOString(),
    } satisfies OrderEvent;

    expect(() => bus.publish(event)).not.toThrow();
    expect(received).toHaveLength(1);
    errorSpy.mockRestore();
  });
});

describe('GET /api/events — Server-Sent Events', () => {
  it('menolak koneksi tanpa token dengan 401', async () => {
    const { app } = createTestContext({ menuSeeds: MENU_SEEDS });
    const response = await request(app).get('/api/events');
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHENTICATED');
  });

  it('mengirim event pesanan baru dan perubahan status ke semua klien < 5 detik', async () => {
    const context = createTestContext({ menuSeeds: MENU_SEEDS });
    const server = context.app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const port = (server.address() as AddressInfo).port;
    const clients: SseClient[] = [];

    try {
      const cashierToken = await loginAs(context.app, 'kasir@warungku.com');
      const kitchenToken = await loginAs(context.app, 'dapur@warungku.com');
      const cashier = await openSse(port, cashierToken);
      const kitchen = await openSse(port, kitchenToken);
      clients.push(cashier, kitchen);

      const created = await request(context.app)
        .post('/api/orders')
        .set(bearer(cashierToken))
        .send({
          channel: 'TAKEAWAY',
          customerName: 'Budi',
          items: [{ menuItemId: 1, quantity: 2 }],
        });
      expect(created.status).toBe(201);
      const orderId = created.body.id as number;

      const createdEvent = await cashier.waitForEvent('order.created');
      expect(createdEvent.type).toBe('order.created');
      expect(createdEvent.order.id).toBe(orderId);
      expect(createdEvent.order.code).toBe('A-001');
      expect(createdEvent.order.total).toBe(50_000);

      const startedAt = Date.now();
      const statusResponse = await request(context.app)
        .post(`/api/orders/${orderId}/status`)
        .set(bearer(cashierToken))
        .send({ status: 'PREPARING' });
      expect(statusResponse.status).toBe(200);

      const [cashierEvent, kitchenEvent] = await Promise.all([
        cashier.waitForEvent('order.status'),
        kitchen.waitForEvent('order.status'),
      ]);
      const elapsed = Date.now() - startedAt;

      expect(elapsed).toBeLessThan(5000);
      for (const event of [cashierEvent, kitchenEvent]) {
        expect(event.type).toBe('order.status');
        expect(event.previousStatus).toBe('NEW');
        expect(event.order.id).toBe(orderId);
        expect(event.order.status).toBe('PREPARING');
      }

      expect(context.orderEvents.listenerCount()).toBe(2);
    } finally {
      for (const client of clients) client.close();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('membersihkan pendengar saat klien memutus koneksi', async () => {
    const context = createTestContext({ menuSeeds: MENU_SEEDS });
    const server = context.app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const port = (server.address() as AddressInfo).port;

    try {
      const token = await loginAs(context.app, 'kasir@warungku.com');
      const client = await openSse(port, token);
      expect(context.orderEvents.listenerCount()).toBe(1);

      client.close();
      await new Promise<void>((resolve) => setTimeout(resolve, 100));
      expect(context.orderEvents.listenerCount()).toBe(0);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
