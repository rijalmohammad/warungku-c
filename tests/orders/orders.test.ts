import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { MenuItemSeed } from '../../src/core/menu/in-memory-menu.repository.js';
import { bearer, createTestContext, loginAs } from '../helpers/test-context.js';

const ORDER_MENU_SEEDS: MenuItemSeed[] = [
  {
    name: 'Nasi Goreng Spesial',
    price: 25_000,
    description: null,
    photoUrl: null,
    soldOut: false,
  },
  {
    name: 'Es Teh Manis',
    price: 5_000,
    description: null,
    photoUrl: null,
    soldOut: false,
  },
  {
    name: 'Kerupuk',
    price: 2_000,
    description: null,
    photoUrl: null,
    soldOut: true,
  },
];

async function createOrder(
  app: Parameters<typeof request>[0],
  token: string,
  body: unknown,
): Promise<request.Response> {
  return request(app)
    .post('/api/orders')
    .set(bearer(token))
    .send(body as object);
}

function simpleBody(extra: Record<string, unknown> = {}) {
  return {
    channel: 'TAKEAWAY',
    customerName: 'Budi',
    items: [{ menuItemId: 1, quantity: 2, note: 'tanpa bawang' }],
    ...extra,
  };
}

describe('POST /api/orders — pembuatan pesanan & total server', () => {
  it('membuat pesanan dengan total dihitung di server dan item lengkap', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    const response = await createOrder(app, token, {
      channel: 'TAKEAWAY',
      customerName: '  Budi  ',
      items: [
        { menuItemId: 1, quantity: 2, note: '  tanpa bawang  ' },
        { menuItemId: 2, quantity: 1, note: '' },
      ],
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: 1,
      code: 'A-001',
      status: 'NEW',
      channel: 'TAKEAWAY',
      customerName: 'Budi',
      cancelReason: null,
      total: 55_000,
    });
    expect(typeof response.body.createdAt).toBe('string');
    expect(response.body.items).toHaveLength(2);
    expect(response.body.items[0]).toMatchObject({
      menuItemId: 1,
      menuItemName: 'Nasi Goreng Spesial',
      quantity: 2,
      unitPrice: 25_000,
      note: 'tanpa bawang',
    });
    expect(response.body.items[1]).toMatchObject({
      menuItemId: 2,
      menuItemName: 'Es Teh Manis',
      quantity: 1,
      unitPrice: 5_000,
      note: null,
    });
  });

  it('memberi kode berurutan A-001, A-002 pada hari yang sama', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'owner@warungku.com');

    const first = await createOrder(app, token, simpleBody());
    const second = await createOrder(app, token, simpleBody());

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.code).toBe('A-001');
    expect(second.body.code).toBe('A-002');
  });

  it('mendukung kanal DINE_IN dan customerName kosong menjadi null', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    const response = await createOrder(app, token, {
      channel: 'DINE_IN',
      customerName: '   ',
      items: [{ menuItemId: 2, quantity: 1 }],
    });

    expect(response.status).toBe(201);
    expect(response.body.channel).toBe('DINE_IN');
    expect(response.body.customerName).toBeNull();
    expect(response.body.total).toBe(5_000);
  });

  it('menerima optionChoiceIds kosong tetapi menolak opsi yang belum didukung', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    const emptyChoices = await createOrder(app, token, {
      channel: 'TAKEAWAY',
      items: [{ menuItemId: 1, quantity: 1, optionChoiceIds: [] }],
    });
    expect(emptyChoices.status).toBe(201);

    const withChoices = await createOrder(app, token, {
      channel: 'TAKEAWAY',
      items: [{ menuItemId: 1, quantity: 1, optionChoiceIds: [10] }],
    });
    expect(withChoices.status).toBe(400);
    expect(withChoices.body.error).toBe('VALIDATION_ERROR');
  });

  it('menolak kanal yang tidak aktif pada produk', async () => {
    const p2 = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const p2Token = await loginAs(p2.app, 'kasir@warungku.com');
    const delivery = await createOrder(p2.app, p2Token, simpleBody({ channel: 'DELIVERY' }));
    expect(delivery.status).toBe(400);
    expect(delivery.body.error).toBe('CHANNEL_NOT_AVAILABLE');

    const p1 = createTestContext({ product: 'p1-warung-basic', menuSeeds: ORDER_MENU_SEEDS });
    const p1Token = await loginAs(p1.app, 'kasir@warungku.com');
    const dineIn = await createOrder(p1.app, p1Token, simpleBody({ channel: 'DINE_IN' }));
    expect(dineIn.status).toBe(400);
    expect(dineIn.body.error).toBe('CHANNEL_NOT_AVAILABLE');
    const takeaway = await createOrder(p1.app, p1Token, simpleBody({ channel: 'TAKEAWAY' }));
    expect(takeaway.status).toBe(201);

    const p3 = createTestContext({ product: 'p3-cloud-kitchen', menuSeeds: ORDER_MENU_SEEDS });
    const p3Token = await loginAs(p3.app, 'kasir@warungku.com');
    const p3Delivery = await createOrder(p3.app, p3Token, simpleBody({ channel: 'DELIVERY' }));
    expect(p3Delivery.status).toBe(201);
    const p3DineIn = await createOrder(p3.app, p3Token, simpleBody({ channel: 'DINE_IN' }));
    expect(p3DineIn.status).toBe(400);
    expect(p3DineIn.body.error).toBe('CHANNEL_NOT_AVAILABLE');
  });

  it('menolak item habis (409) dan item yang tidak ditemukan (404)', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    const soldOut = await createOrder(app, token, simpleBody({
      items: [{ menuItemId: 3, quantity: 1 }],
    }));
    expect(soldOut.status).toBe(409);
    expect(soldOut.body.error).toBe('MENU_ITEM_SOLD_OUT');

    const missing = await createOrder(app, token, simpleBody({
      items: [{ menuItemId: 999, quantity: 1 }],
    }));
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('MENU_ITEM_NOT_FOUND');
  });

  it('menolak total yang melampaui batas integer database', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    const response = await createOrder(app, token, simpleBody({
      items: [{ menuItemId: 1, quantity: 100_000 }],
    }));
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('ORDER_TOTAL_TOO_LARGE');
  });

  it('menolak body, kanal, item, dan field tidak valid dengan 400', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    const invalidBodies: unknown[] = [
      [],
      {},
      { channel: 'PICKUP', items: [{ menuItemId: 1, quantity: 1 }] },
      { channel: 123, items: [{ menuItemId: 1, quantity: 1 }] },
      { channel: 'TAKEAWAY' },
      { channel: 'TAKEAWAY', items: [] },
      { channel: 'TAKEAWAY', items: 'satu' },
      { channel: 'TAKEAWAY', items: [null] },
      { channel: 'TAKEAWAY', items: [{}] },
      { channel: 'TAKEAWAY', items: [{ menuItemId: 0, quantity: 1 }] },
      { channel: 'TAKEAWAY', items: [{ menuItemId: '1', quantity: 1 }] },
      { channel: 'TAKEAWAY', items: [{ menuItemId: 1, quantity: 0 }] },
      { channel: 'TAKEAWAY', items: [{ menuItemId: 1, quantity: -2 }] },
      { channel: 'TAKEAWAY', items: [{ menuItemId: 1, quantity: 1.5 }] },
      { channel: 'TAKEAWAY', items: [{ menuItemId: 1, quantity: '2' }] },
      { channel: 'TAKEAWAY', items: [{ menuItemId: 1, quantity: 1, note: 42 }] },
      { channel: 'TAKEAWAY', items: [{ menuItemId: 1, quantity: 1, price: 1 }] },
      { channel: 'TAKEAWAY', customerName: 42, items: [{ menuItemId: 1, quantity: 1 }] },
      { channel: 'TAKEAWAY', total: 1, items: [{ menuItemId: 1, quantity: 1 }] },
      simpleBody({ extra: true }),
    ];

    for (const body of invalidBodies) {
      const response = await createOrder(app, token, body);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('VALIDATION_ERROR');
    }
  });

  it('menolak akses tanpa token (401) dan peran tidak berwenang (403)', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });

    const anonymous = await request(app).post('/api/orders').send(simpleBody());
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error).toBe('UNAUTHENTICATED');

    const kitchenToken = await loginAs(app, 'dapur@warungku.com');
    const kitchen = await createOrder(app, kitchenToken, simpleBody());
    expect(kitchen.status).toBe(403);
    expect(kitchen.body.error).toBe('FORBIDDEN');
  });
});

describe('GET /api/orders — daftar, filter status & tanggal', () => {
  it('menampilkan semua pesanan terbaru lebih dulu dan mendukung filter', async () => {
    let now = new Date('2026-01-01T10:00:00.000Z');
    const { app } = createTestContext({
      menuSeeds: ORDER_MENU_SEEDS,
      now: () => now,
    });
    const token = await loginAs(app, 'kasir@warungku.com');

    const first = await createOrder(app, token, simpleBody({ channel: 'DINE_IN' }));
    now = new Date('2026-01-01T11:00:00.000Z');
    const second = await createOrder(app, token, simpleBody({ channel: 'TAKEAWAY' }));
    now = new Date('2026-01-02T09:00:00.000Z');
    const third = await createOrder(app, token, simpleBody({ channel: 'DINE_IN' }));

    expect([first.body.id, second.body.id, third.body.id]).toEqual([1, 2, 3]);

    const all = await request(app).get('/api/orders').set(bearer(token));
    expect(all.status).toBe(200);
    expect(all.body).toHaveLength(3);
    expect(all.body.map((order: { id: number }) => order.id)).toEqual([3, 2, 1]);
    expect(all.body[0].items).toHaveLength(1);

    await request(app)
      .post('/api/orders/1/status')
      .set(bearer(token))
      .send({ status: 'PREPARING' });

    const preparing = await request(app)
      .get('/api/orders?status=PREPARING')
      .set(bearer(token));
    expect(preparing.status).toBe(200);
    expect(preparing.body.map((order: { id: number }) => order.id)).toEqual([1]);

    const firstDay = await request(app)
      .get('/api/orders?date=2026-01-01')
      .set(bearer(token));
    expect(firstDay.status).toBe(200);
    expect(firstDay.body.map((order: { id: number }) => order.id)).toEqual([2, 1]);

    const combined = await request(app)
      .get('/api/orders?date=2026-01-01&status=NEW')
      .set(bearer(token));
    expect(combined.status).toBe(200);
    expect(combined.body.map((order: { id: number }) => order.id)).toEqual([2]);

    const secondDay = await request(app)
      .get('/api/orders?date=2026-01-02&status=NEW')
      .set(bearer(token));
    expect(secondDay.body.map((order: { id: number }) => order.id)).toEqual([3]);
  });

  it('menolak parameter query tidak valid dengan 400', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    for (const query of [
      'status=SELESAI',
      'date=2026-02-30',
      'date=01-01-2026',
      'status=NEW&status=READY',
      'date=2026-01-01&date=2026-01-02',
    ]) {
      const response = await request(app).get(`/api/orders?${query}`).set(bearer(token));
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('VALIDATION_ERROR');
    }
  });

  it('hanya dapat diakses Pemilik & Kasir', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });

    const anonymous = await request(app).get('/api/orders');
    expect(anonymous.status).toBe(401);

    for (const email of ['owner@warungku.com', 'kasir@warungku.com']) {
      const token = await loginAs(app, email);
      const response = await request(app).get('/api/orders').set(bearer(token));
      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    }

    const kitchenToken = await loginAs(app, 'dapur@warungku.com');
    const kitchen = await request(app).get('/api/orders').set(bearer(kitchenToken));
    expect(kitchen.status).toBe(403);
    expect(kitchen.body.error).toBe('FORBIDDEN');
  });
});

describe('PATCH /api/orders/:id — ubah item selama status NEW', () => {
  it('mengganti item dan menghitung ulang total di server', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');
    const created = await createOrder(app, token, simpleBody());

    const response = await request(app)
      .patch(`/api/orders/${created.body.id}`)
      .set(bearer(token))
      .send({
        items: [
          { menuItemId: 2, quantity: 3, note: 'es sedikit' },
          { menuItemId: 1, quantity: 1 },
        ],
      });

    expect(response.status).toBe(200);
    expect(response.body.code).toBe('A-001');
    expect(response.body.status).toBe('NEW');
    expect(response.body.total).toBe(40_000);
    expect(response.body.items).toHaveLength(2);
    expect(response.body.items[0]).toMatchObject({
      menuItemId: 2,
      quantity: 3,
      unitPrice: 5_000,
      note: 'es sedikit',
    });
    expect(response.body.items[1]).toMatchObject({
      menuItemId: 1,
      quantity: 1,
      note: null,
    });
  });

  it('menolak perubahan setelah status bukan NEW (409)', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');
    const created = await createOrder(app, token, simpleBody());

    await request(app)
      .post(`/api/orders/${created.body.id}/status`)
      .set(bearer(token))
      .send({ status: 'PREPARING' });

    const response = await request(app)
      .patch(`/api/orders/${created.body.id}`)
      .set(bearer(token))
      .send({ items: [{ menuItemId: 2, quantity: 1 }] });

    expect(response.status).toBe(409);
    expect(response.body.error).toBe('ORDER_NOT_EDITABLE');
  });

  it('menolak pesanan yang tidak ada, id salah, dan body tidak valid', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');
    const created = await createOrder(app, token, simpleBody());
    const id = created.body.id;

    const missing = await request(app)
      .patch('/api/orders/999')
      .set(bearer(token))
      .send({ items: [{ menuItemId: 1, quantity: 1 }] });
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('ORDER_NOT_FOUND');

    const badId = await request(app)
      .patch('/api/orders/abc')
      .set(bearer(token))
      .send({ items: [{ menuItemId: 1, quantity: 1 }] });
    expect(badId.status).toBe(400);
    expect(badId.body.error).toBe('VALIDATION_ERROR');

    for (const body of [
      {},
      { items: [] },
      { items: [{ menuItemId: 1, quantity: 0 }] },
      { items: [{ menuItemId: 1, quantity: 1 }], channel: 'DINE_IN' },
      { items: [{ menuItemId: 1, quantity: 1, extra: true }] },
      [],
    ]) {
      const response = await request(app)
        .patch(`/api/orders/${id}`)
        .set(bearer(token))
        .send(body as object);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('VALIDATION_ERROR');
    }

    const soldOut = await request(app)
      .patch(`/api/orders/${id}`)
      .set(bearer(token))
      .send({ items: [{ menuItemId: 3, quantity: 1 }] });
    expect(soldOut.status).toBe(409);
    expect(soldOut.body.error).toBe('MENU_ITEM_SOLD_OUT');

    const missingItem = await request(app)
      .patch(`/api/orders/${id}`)
      .set(bearer(token))
      .send({ items: [{ menuItemId: 999, quantity: 1 }] });
    expect(missingItem.status).toBe(404);
    expect(missingItem.body.error).toBe('MENU_ITEM_NOT_FOUND');
  });

  it('hanya Kasir yang boleh mengubah item pesanan', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const cashierToken = await loginAs(app, 'kasir@warungku.com');
    const created = await createOrder(app, cashierToken, simpleBody());
    const path = `/api/orders/${created.body.id}`;

    const anonymous = await request(app)
      .patch(path)
      .send({ items: [{ menuItemId: 2, quantity: 1 }] });
    expect(anonymous.status).toBe(401);

    for (const email of ['owner@warungku.com', 'dapur@warungku.com']) {
      const token = await loginAs(app, email);
      const response = await request(app)
        .patch(path)
        .set(bearer(token))
        .send({ items: [{ menuItemId: 2, quantity: 1 }] });
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('FORBIDDEN');
    }
  });
});

describe('POST /api/orders/:id/status — alur status & pembatalan', () => {
  it('Kasir memajukan NEW → PREPARING → READY → COMPLETED', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');
    const created = await createOrder(app, token, simpleBody());
    const path = `/api/orders/${created.body.id}/status`;

    const preparing = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'PREPARING', cancelReason: null });
    expect(preparing.status).toBe(200);
    expect(preparing.body.status).toBe('PREPARING');
    expect(preparing.body.cancelReason).toBeNull();

    const ready = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'READY' });
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe('READY');

    const completed = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'COMPLETED' });
    expect(completed.status).toBe(200);
    expect(completed.body.status).toBe('COMPLETED');

    const again = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'PREPARING' });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('INVALID_STATUS_TRANSITION');
  });

  it('Staf dapur hanya dapat memajukan ke PREPARING dan READY', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const cashierToken = await loginAs(app, 'kasir@warungku.com');
    const kitchenToken = await loginAs(app, 'dapur@warungku.com');
    const created = await createOrder(app, cashierToken, simpleBody());
    const path = `/api/orders/${created.body.id}/status`;

    const preparing = await request(app)
      .post(path)
      .set(bearer(kitchenToken))
      .send({ status: 'PREPARING' });
    expect(preparing.status).toBe(200);
    expect(preparing.body.status).toBe('PREPARING');

    const ready = await request(app)
      .post(path)
      .set(bearer(kitchenToken))
      .send({ status: 'READY' });
    expect(ready.status).toBe(200);
    expect(ready.body.status).toBe('READY');

    const complete = await request(app)
      .post(path)
      .set(bearer(kitchenToken))
      .send({ status: 'COMPLETED' });
    expect(complete.status).toBe(403);
    expect(complete.body.error).toBe('FORBIDDEN');

    const createdAgain = await createOrder(app, cashierToken, simpleBody());
    const cancelPath = `/api/orders/${createdAgain.body.id}/status`;
    const cancel = await request(app)
      .post(cancelPath)
      .set(bearer(kitchenToken))
      .send({ status: 'CANCELLED', cancelReason: 'Stok habis' });
    expect(cancel.status).toBe(403);
    expect(cancel.body.error).toBe('FORBIDDEN');

    const invalidJump = await request(app)
      .post(cancelPath)
      .set(bearer(kitchenToken))
      .send({ status: 'READY' });
    expect(invalidJump.status).toBe(409);
    expect(invalidJump.body.error).toBe('INVALID_STATUS_TRANSITION');
  });

  it('Kasir dapat membatalkan pesanan NEW atau PREPARING dengan alasan', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    const first = await createOrder(app, token, simpleBody());
    const cancelNew = await request(app)
      .post(`/api/orders/${first.body.id}/status`)
      .set(bearer(token))
      .send({ status: 'CANCELLED', cancelReason: '  Pelanggan batal  ' });
    expect(cancelNew.status).toBe(200);
    expect(cancelNew.body.status).toBe('CANCELLED');
    expect(cancelNew.body.cancelReason).toBe('Pelanggan batal');

    const cancelAgain = await request(app)
      .post(`/api/orders/${first.body.id}/status`)
      .set(bearer(token))
      .send({ status: 'CANCELLED', cancelReason: 'Lagi' });
    expect(cancelAgain.status).toBe(409);
    expect(cancelAgain.body.error).toBe('INVALID_STATUS_TRANSITION');

    const second = await createOrder(app, token, simpleBody());
    await request(app)
      .post(`/api/orders/${second.body.id}/status`)
      .set(bearer(token))
      .send({ status: 'PREPARING' });
    const cancelPreparing = await request(app)
      .post(`/api/orders/${second.body.id}/status`)
      .set(bearer(token))
      .send({ status: 'CANCELLED', cancelReason: 'Salah input' });
    expect(cancelPreparing.status).toBe(200);
    expect(cancelPreparing.body.status).toBe('CANCELLED');
    expect(cancelPreparing.body.cancelReason).toBe('Salah input');
  });

  it('menolak transisi tidak berurutan dan validasi body pembatalan', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');

    const created = await createOrder(app, token, simpleBody());
    const path = `/api/orders/${created.body.id}/status`;

    const jump = await request(app).post(path).set(bearer(token)).send({ status: 'READY' });
    expect(jump.status).toBe(409);
    expect(jump.body.error).toBe('INVALID_STATUS_TRANSITION');

    const completeFromNew = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'COMPLETED' });
    expect(completeFromNew.status).toBe(409);
    expect(completeFromNew.body.error).toBe('INVALID_STATUS_TRANSITION');

    const missingReason = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'CANCELLED' });
    expect(missingReason.status).toBe(400);
    expect(missingReason.body.error).toBe('VALIDATION_ERROR');

    const blankReason = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'CANCELLED', cancelReason: '   ' });
    expect(blankReason.status).toBe(400);
    expect(blankReason.body.error).toBe('VALIDATION_ERROR');

    const reasonOnPrepare = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'PREPARING', cancelReason: 'tidak perlu' });
    expect(reasonOnPrepare.status).toBe(400);
    expect(reasonOnPrepare.body.error).toBe('VALIDATION_ERROR');

    await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'PREPARING' });
    await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'READY' });
    const cancelReady = await request(app)
      .post(path)
      .set(bearer(token))
      .send({ status: 'CANCELLED', cancelReason: 'Terlambat' });
    expect(cancelReady.status).toBe(409);
    expect(cancelReady.body.error).toBe('INVALID_STATUS_TRANSITION');
  });

  it('menolak id, body, dan status tidak valid dengan 400 serta pesanan tidak ada 404', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const token = await loginAs(app, 'kasir@warungku.com');
    const created = await createOrder(app, token, simpleBody());
    const path = `/api/orders/${created.body.id}/status`;

    for (const body of [
      {},
      { status: 'DONE' },
      { status: 123 },
      { status: 'NEW', cancelReason: 42 },
      { status: 'PREPARING', extra: true },
      [],
    ]) {
      const response = await request(app).post(path).set(bearer(token)).send(body as object);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('VALIDATION_ERROR');
    }

    const badId = await request(app)
      .post('/api/orders/abc/status')
      .set(bearer(token))
      .send({ status: 'PREPARING' });
    expect(badId.status).toBe(400);
    expect(badId.body.error).toBe('VALIDATION_ERROR');

    const missing = await request(app)
      .post('/api/orders/999/status')
      .set(bearer(token))
      .send({ status: 'PREPARING' });
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBe('ORDER_NOT_FOUND');
  });

  it('membatasi akses: tanpa token 401, Pemilik 403, Staf dapur dibatasi', async () => {
    const { app } = createTestContext({ menuSeeds: ORDER_MENU_SEEDS });
    const cashierToken = await loginAs(app, 'kasir@warungku.com');
    const created = await createOrder(app, cashierToken, simpleBody());
    const path = `/api/orders/${created.body.id}/status`;

    const anonymous = await request(app).post(path).send({ status: 'PREPARING' });
    expect(anonymous.status).toBe(401);

    const ownerToken = await loginAs(app, 'owner@warungku.com');
    const owner = await request(app)
      .post(path)
      .set(bearer(ownerToken))
      .send({ status: 'PREPARING' });
    expect(owner.status).toBe(403);
    expect(owner.body.error).toBe('FORBIDDEN');
  });
});
