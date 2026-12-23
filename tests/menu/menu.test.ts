import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bearer, createTestContext, loginAs } from '../helpers/test-context.js';

describe('GET /api/menu-items', () => {
  it('dapat dibaca oleh semua peran staf', async () => {
    const { app } = createTestContext();
    for (const email of ['owner@warungku.com', 'kasir@warungku.com', 'dapur@warungku.com']) {
      const token = await loginAs(app, email);
      const response = await request(app).get('/api/menu-items').set(bearer(token));
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body)).toBe(true);
      expect(response.body).toHaveLength(2);
      expect(response.body.map((item: { name: string }) => item.name)).toEqual([
        'Es Teh Manis',
        'Nasi Goreng Spesial',
      ]);
    }
  });

  it('menolak permintaan tanpa token', async () => {
    const { app } = createTestContext();
    const response = await request(app).get('/api/menu-items');
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHENTICATED');
  });
});

describe('POST /api/menu-items', () => {
  it('memungkinkan pemilik menambah item menu (default tersedia)', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'owner@warungku.com');
    const response = await request(app)
      .post('/api/menu-items')
      .set(bearer(token))
      .send({
        name: '  Mie Goreng  ',
        price: 20000,
        description: 'Pedas manis',
        photoUrl: 'https://example.com/mie.jpg',
      });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      name: 'Mie Goreng',
      price: 20000,
      description: 'Pedas manis',
      photoUrl: 'https://example.com/mie.jpg',
      soldOut: false,
    });
    expect(typeof response.body.id).toBe('number');

    const list = await request(app).get('/api/menu-items').set(bearer(token));
    expect(list.body).toHaveLength(3);
  });

  it('menyimpan deskripsi & foto sebagai null bila tidak diisi', async () => {
    const { app } = createTestContext({ menuSeeds: [] });
    const token = await loginAs(app, 'owner@warungku.com');
    const response = await request(app)
      .post('/api/menu-items')
      .set(bearer(token))
      .send({ name: 'Air Mineral', price: 4000, description: '', photoUrl: null });

    expect(response.status).toBe(201);
    expect(response.body.description).toBeNull();
    expect(response.body.photoUrl).toBeNull();
  });

  it('menolak kasir dan staf dapur dengan 403 FORBIDDEN', async () => {
    const { app } = createTestContext();
    for (const email of ['kasir@warungku.com', 'dapur@warungku.com']) {
      const token = await loginAs(app, email);
      const response = await request(app)
        .post('/api/menu-items')
        .set(bearer(token))
        .send({ name: 'Menu Baru', price: 10000 });
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('FORBIDDEN');
    }
  });

  it('menolak body tidak valid dengan 400 VALIDATION_ERROR', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'owner@warungku.com');
    const invalidBodies: unknown[] = [
      {},
      { name: '', price: 10000 },
      { name: '   ', price: 10000 },
      { name: 'a'.repeat(101), price: 10000 },
      { name: 'Menu', price: -1 },
      { name: 'Menu', price: 10.5 },
      { name: 'Menu', price: '10000' },
      { name: 'Menu' },
      { name: 'Menu', price: 10000, description: 123 },
      { name: 'Menu', price: 10000, photoUrl: 123 },
      { name: 'Menu', price: 10000, extra: true },
      [],
    ];

    for (const body of invalidBodies) {
      const response = await request(app).post('/api/menu-items').set(bearer(token)).send(body as object);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('VALIDATION_ERROR');
    }
  });
});

describe('PATCH /api/menu-items/:id', () => {
  it('memungkinkan kasir menandai item habis/tersedia', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'kasir@warungku.com');

    const habis = await request(app).patch('/api/menu-items/1').set(bearer(token)).send({ soldOut: true });
    expect(habis.status).toBe(200);
    expect(habis.body.soldOut).toBe(true);

    const tersedia = await request(app)
      .patch('/api/menu-items/1')
      .set(bearer(token))
      .send({ soldOut: false });
    expect(tersedia.status).toBe(200);
    expect(tersedia.body.soldOut).toBe(false);
  });

  it('menolak kasir yang mengubah field selain soldOut dengan 403', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'kasir@warungku.com');
    const response = await request(app)
      .patch('/api/menu-items/1')
      .set(bearer(token))
      .send({ name: 'Diubah Kasir' });

    expect(response.status).toBe(403);
    expect(response.body.error).toBe('FORBIDDEN');

    const list = await request(app).get('/api/menu-items').set(bearer(token));
    const item = list.body.find((entry: { id: number }) => entry.id === 1);
    expect(item.name).toBe('Nasi Goreng Spesial');
  });

  it('menolak staf dapur mengubah item menu (403)', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'dapur@warungku.com');
    const response = await request(app)
      .patch('/api/menu-items/1')
      .set(bearer(token))
      .send({ soldOut: true });
    expect(response.status).toBe(403);
    expect(response.body.error).toBe('FORBIDDEN');
  });

  it('memungkinkan pemilik mengubah seluruh field dan mengosongkan deskripsi', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'owner@warungku.com');
    const response = await request(app)
      .patch('/api/menu-items/1')
      .set(bearer(token))
      .send({ name: 'Nasi Goreng Jumbo', price: 32000, description: null, photoUrl: '' });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: 1,
      name: 'Nasi Goreng Jumbo',
      price: 32000,
      description: null,
      photoUrl: null,
    });
  });

  it('mengembalikan 404 untuk item yang tidak ada', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'owner@warungku.com');
    const response = await request(app)
      .patch('/api/menu-items/999')
      .set(bearer(token))
      .send({ soldOut: true });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('MENU_ITEM_NOT_FOUND');
  });

  it('menolak id tidak valid, body kosong, dan field tidak valid dengan 400', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'owner@warungku.com');

    const badId = await request(app).patch('/api/menu-items/abc').set(bearer(token)).send({ soldOut: true });
    expect(badId.status).toBe(400);
    expect(badId.body.error).toBe('VALIDATION_ERROR');

    const empty = await request(app).patch('/api/menu-items/1').set(bearer(token)).send({});
    expect(empty.status).toBe(400);
    expect(empty.body.error).toBe('VALIDATION_ERROR');

    const invalidSends: unknown[] = [
      { soldOut: 'ya' },
      { name: '' },
      { price: -5 },
      { price: 1.5 },
      { description: 42 },
      { photoUrl: 42 },
      { unknownField: true },
      [],
    ];
    for (const body of invalidSends) {
      const response = await request(app)
        .patch('/api/menu-items/1')
        .set(bearer(token))
        .send(body as object);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('VALIDATION_ERROR');
    }
  });
});

describe('DELETE /api/menu-items/:id', () => {
  it('memungkinkan pemilik menghapus item menu (204)', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'owner@warungku.com');
    const response = await request(app).delete('/api/menu-items/1').set(bearer(token));

    expect(response.status).toBe(204);
    const list = await request(app).get('/api/menu-items').set(bearer(token));
    expect(list.body).toHaveLength(1);
    expect(list.body[0].name).toBe('Es Teh Manis');

    const again = await request(app).delete('/api/menu-items/1').set(bearer(token));
    expect(again.status).toBe(404);
    expect(again.body.error).toBe('MENU_ITEM_NOT_FOUND');
  });

  it('menolak penghapusan item yang sudah dipakai pesanan (409)', async () => {
    const { app, menuRepository } = createTestContext();
    menuRepository.markInUse(1);
    const token = await loginAs(app, 'owner@warungku.com');
    const response = await request(app).delete('/api/menu-items/1').set(bearer(token));

    expect(response.status).toBe(409);
    expect(response.body.error).toBe('MENU_ITEM_IN_USE');
  });

  it('menolak kasir, dapur, dan permintaan tanpa token', async () => {
    const { app } = createTestContext();
    for (const email of ['kasir@warungku.com', 'dapur@warungku.com']) {
      const token = await loginAs(app, email);
      const response = await request(app).delete('/api/menu-items/1').set(bearer(token));
      expect(response.status).toBe(403);
      expect(response.body.error).toBe('FORBIDDEN');
    }

    const anonymous = await request(app).delete('/api/menu-items/1');
    expect(anonymous.status).toBe(401);
    expect(anonymous.body.error).toBe('UNAUTHENTICATED');
  });
});
