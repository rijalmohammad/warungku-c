import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/loader.js';
import { createApp } from '../src/app.js';

const { config } = loadConfig('p2-kafe-dinein');

describe('GET /health', () => {
  it('melaporkan status ok beserta produk aktif', async () => {
    const app = createApp({ config });
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.product).toBe(config.product);
    expect(response.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
  });
});

describe('GET /api/config', () => {
  it('mengembalikan fitur dan pengaturan outlet aktif', async () => {
    const app = createApp({ config });
    const response = await request(app).get('/api/config');

    expect(response.status).toBe(200);
    expect(response.body).toEqual(config);
    expect(response.body.features.tableManagement).toBe(true);
    expect(response.body.outlet.name).toBe('Kafe Bahagia');
  });
});

describe('penanganan rute', () => {
  it('mengembalikan 404 standar untuk rute yang tidak dikenal', async () => {
    const app = createApp({ config });
    const response = await request(app).get('/api/tidak-ada');

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('NOT_FOUND');
    expect(response.body.message).toContain('/api/tidak-ada');
  });

  it('menerima body JSON pada permintaan POST', async () => {
    const app = createApp({ config });
    const response = await request(app).post('/api/tidak-ada').send({ contoh: true });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe('NOT_FOUND');
  });

  it('mengembalikan 400 untuk body JSON yang rusak', async () => {
    const app = createApp({ config });
    const response = await request(app)
      .post('/api/config')
      .set('Content-Type', 'application/json')
      .send('{"fitur":');

    expect(response.status).toBe(400);
    expect(response.body.error).toBe('INVALID_JSON');
  });
});
