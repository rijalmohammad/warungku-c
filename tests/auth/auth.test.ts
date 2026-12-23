import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PASSWORD_SALT_ROUNDS,
  hashPassword,
  verifyPassword,
} from '../../src/core/auth/password.js';
import { SESSION_TTL_SECONDS, issueToken, verifyToken, type SessionStaff } from '../../src/core/auth/token.js';
import { bearer, createTestContext, loginAs } from '../helpers/test-context.js';

const staffSession: SessionStaff = {
  id: 7,
  name: 'Staf Uji',
  email: 'staf@warungku.com',
  roles: ['OWNER'],
};

const ORIGINAL_NODE_ENV = process.env.NODE_ENV;
const ORIGINAL_SESSION_SECRET = process.env.SESSION_SECRET;

afterEach(() => {
  process.env.NODE_ENV = ORIGINAL_NODE_ENV;
  if (ORIGINAL_SESSION_SECRET === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = ORIGINAL_SESSION_SECRET;
  }
  vi.useRealTimers();
});

describe('hashPassword & verifyPassword', () => {
  it('menghasilkan hash bcrypt, bukan teks asli', async () => {
    const hash = await hashPassword('rahasia123');
    expect(hash).not.toBe('rahasia123');
    expect(hash.startsWith('$2')).toBe(true);
    expect(hash.length).toBeGreaterThan(50);
    expect(PASSWORD_SALT_ROUNDS).toBe(10);
  });

  it('memverifikasi kata sandi benar dan menolak yang salah', async () => {
    const hash = await hashPassword('rahasia123');
    await expect(verifyPassword('rahasia123', hash)).resolves.toBe(true);
    await expect(verifyPassword('salah', hash)).resolves.toBe(false);
  });
});

describe('token sesi', () => {
  it('menerbitkan token yang dapat diverifikasi kembali', () => {
    const token = issueToken(staffSession);
    const verified = verifyToken(token);
    expect(verified).toEqual(staffSession);
  });

  it('memberi masa berlaku 12 jam', () => {
    const token = issueToken(staffSession);
    const decoded = jwt.decode(token) as jwt.JwtPayload;
    expect(typeof decoded.iat).toBe('number');
    expect(typeof decoded.exp).toBe('number');
    expect((decoded.exp as number) - (decoded.iat as number)).toBe(SESSION_TTL_SECONDS);
    expect(SESSION_TTL_SECONDS).toBe(43200);
  });

  it('menolak token yang diubah, bukan JWT, atau ditandatangani rahasia lain', () => {
    const token = issueToken(staffSession);
    const tampered = `${token.slice(0, -2)}xx`;
    expect(() => verifyToken(tampered)).toThrow();
    expect(() => verifyToken('bukan-token')).toThrow();

    const otherSecret = jwt.sign(
      { name: 'Penyusup', email: 'x@y.com', roles: ['OWNER'] },
      'rahasia-lain',
      { subject: '1', expiresIn: 3600 },
    );
    expect(() => verifyToken(otherSecret)).toThrow();
  });

  it('menolak token dengan klaim tidak lengkap atau peran tidak dikenal', () => {
    const secret = 'warungku-dev-session-secret';
    const missingName = jwt.sign({ email: 'a@b.com', roles: ['OWNER'] }, secret, {
      subject: '1',
      expiresIn: 3600,
    });
    const badRoles = jwt.sign({ name: 'A', email: 'a@b.com', roles: ['SUPERADMIN'] }, secret, {
      subject: '1',
      expiresIn: 3600,
    });
    const badSubject = jwt.sign({ name: 'A', email: 'a@b.com', roles: ['OWNER'] }, secret, {
      subject: 'bukan-angka',
      expiresIn: 3600,
    });
    expect(() => verifyToken(missingName)).toThrow();
    expect(() => verifyToken(badRoles)).toThrow();
    expect(() => verifyToken(badSubject)).toThrow();
  });

  it('menolak token kedaluwarsa setelah 12 jam', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    const token = issueToken(staffSession);
    vi.setSystemTime(new Date('2026-01-01T12:00:01Z'));
    expect(() => verifyToken(token)).toThrow();
  });

  it('memakai SESSION_SECRET dari environment bila tersedia', () => {
    process.env.SESSION_SECRET = 'rahasia-kustom-uji';
    const token = issueToken(staffSession);
    expect(verifyToken(token).email).toBe(staffSession.email);
    delete process.env.SESSION_SECRET;
    expect(() => verifyToken(token)).toThrow();
  });

  it('menolak penerbitan token di production tanpa SESSION_SECRET', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.SESSION_SECRET;
    expect(() => issueToken(staffSession)).toThrow('SESSION_SECRET');
  });
});

describe('POST /api/auth/login', () => {
  it('mengembalikan token dan profil staf tanpa passwordHash', async () => {
    const { app } = createTestContext();
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'kasir@warungku.com', password: 'rahasia123' });

    expect(response.status).toBe(200);
    expect(typeof response.body.token).toBe('string');
    expect(response.body.staff).toEqual({
      id: 2,
      name: 'Budi Kasir',
      email: 'kasir@warungku.com',
      roles: ['CASHIER'],
    });
    expect(response.body.staff.passwordHash).toBeUndefined();
  });

  it('menormalisasi email (spasi & huruf besar)', async () => {
    const { app } = createTestContext();
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: '  Owner@WarungKu.com  ', password: 'rahasia123' });

    expect(response.status).toBe(200);
    expect(response.body.staff.roles).toEqual(['OWNER']);
  });

  it('menolak kata sandi salah, email tak dikenal, dan staf nonaktif dengan 401', async () => {
    const { app } = createTestContext();
    const cases = [
      { email: 'kasir@warungku.com', password: 'salah' },
      { email: 'tidak-ada@warungku.com', password: 'rahasia123' },
      { email: 'nonaktif@warungku.com', password: 'rahasia123' },
    ];
    for (const body of cases) {
      const response = await request(app).post('/api/auth/login').send(body);
      expect(response.status).toBe(401);
      expect(response.body.error).toBe('INVALID_CREDENTIALS');
    }
  });

  it('menolak email atau password kosong dengan 400', async () => {
    const { app } = createTestContext();
    for (const body of [
      {},
      { email: '', password: 'rahasia123' },
      { email: '  ', password: 'rahasia123' },
      { email: 'kasir@warungku.com' },
      { email: 'kasir@warungku.com', password: 123 },
      { email: 123, password: 'rahasia123' },
      [],
    ]) {
      const response = await request(app).post('/api/auth/login').send(body);
      expect(response.status).toBe(400);
      expect(response.body.error).toBe('VALIDATION_ERROR');
    }
  });
});

describe('GET /api/config memerlukan sesi staf', () => {
  it('menolak tanpa header Authorization (401 UNAUTHENTICATED)', async () => {
    const { app } = createTestContext();
    const response = await request(app).get('/api/config');
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHENTICATED');
  });

  it('menolak skema Authorization selain Bearer', async () => {
    const { app } = createTestContext();
    const response = await request(app).get('/api/config').set('Authorization', 'Basic abc123');
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHENTICATED');
  });

  it('mengizinkan semua peran staf yang terautentikasi', async () => {
    const { app } = createTestContext();
    for (const email of ['owner@warungku.com', 'kasir@warungku.com', 'dapur@warungku.com']) {
      const token = await loginAs(app, email);
      const response = await request(app).get('/api/config').set(bearer(token));
      expect(response.status).toBe(200);
      expect(response.body.product).toBe('P2 Kafe Dine-in');
      expect(response.body.features.tableManagement).toBe(true);
    }
  });

  it('menolak token yang tidak valid', async () => {
    const { app } = createTestContext();
    const response = await request(app).get('/api/config').set(bearer('token-palsu'));
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('UNAUTHENTICATED');
  });
});
