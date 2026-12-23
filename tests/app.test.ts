import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { bearer, createTestContext, loginAs } from './helpers/test-context.js';

describe('GET /health', () => {
  it('melaporkan status ok beserta produk aktif tanpa autentikasi', async () => {
    const { app } = createTestContext();
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.product).toBe('P2 Kafe Dine-in');
    expect(response.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});

describe('GET /api/config', () => {
  it('mengembalikan fitur dan pengaturan outlet aktif untuk staf terautentikasi', async () => {
    const { app } = createTestContext();
    const token = await loginAs(app, 'owner@warungku.com');
    const response = await request(app).get('/api/config').set(bearer(token));

    expect(response.status).toBe(200);
    expect(response.body.product).toBe('P2 Kafe Dine-in');
    expect(response.body.features.tableManagement).toBe(true);
    expect(response.body.outlet.name).toBe('Kafe Bahagia');
  });

  it('menolak permintaan tanpa token sesi', async () => {
    const { app } = createTestContext();
    const response = await request(app).get('/api/config');
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHENTICATED');
  });
});

describe('penanganan rute', () => {
  it('mengembalikan 404 standar untuk rute yang tidak dikenal', async () => {
    const { app } = createTestContext();
    const response = await request(app).get('/api/tidak-ada');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('NOT_FOUND');
    expect(response.body.message).toContain('/api/tidak-ada');
  });

  it('menerima body JSON pada permintaan POST', async () => {
    const { app } = createTestContext();
    const response = await request(app).post('/api/tidak-ada').send({ contoh: true });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('NOT_FOUND');
  });

  it('mengembalikan 400 untuk body JSON yang rusak', async () => {
    const { app } = createTestContext();
    const response = await request(app)
      .post('/api/config')
      .set('Content-Type', 'application/json')
      .send('{"fitur":');

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_JSON');
  });
});

describe('CORS untuk frontend yang dideploy terpisah', () => {
  it('menjawab preflight dari origin mana pun secara default', async () => {
    const { app } = createTestContext();
    const response = await request(app)
      .options('/api/auth/login')
      .set('Origin', 'https://warungku-web.onrender.com')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe(
      'https://warungku-web.onrender.com',
    );
    expect(String(response.headers['access-control-allow-headers']).toLowerCase()).toContain(
      'authorization',
    );
  });

  it('hanya mengizinkan origin pada daftar yang dikonfigurasi', async () => {
    const { app } = createTestContext({ allowedOrigins: ['https://app.example.com'] });

    const allowed = await request(app).get('/health').set('Origin', 'https://app.example.com');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.example.com');

    const blocked = await request(app).get('/health').set('Origin', 'https://evil.example.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('membaca daftar origin dari env CORS_ORIGINS', async () => {
    process.env.CORS_ORIGINS = 'https://a.example.com, https://b.example.com';
    try {
      const { app } = createTestContext();
      const response = await request(app).get('/health').set('Origin', 'https://b.example.com');
      expect(response.headers['access-control-allow-origin']).toBe('https://b.example.com');
    } finally {
      delete process.env.CORS_ORIGINS;
    }
  });
});
