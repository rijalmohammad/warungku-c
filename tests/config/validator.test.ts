import { describe, expect, it } from 'vitest';
import { ConfigValidationError, formatIssues, validateConfig, validateConstraints } from '../../config/validator.js';
import type { ProductFeatures } from '../../config/types.js';

interface RawOverrides {
  product?: unknown;
  features?: Record<string, unknown>;
  outlet?: unknown;
}

function rawConfig(overrides: RawOverrides = {}): unknown {
  return {
    product: overrides.product !== undefined ? overrides.product : 'Produk Uji',
    features: {
      menuCategories: false,
      itemOptions: false,
      channels: ['TAKEAWAY'],
      tableManagement: false,
      qrSelfOrder: false,
      kitchenDisplay: false,
      paymentMethods: ['CASH'],
      paymentTiming: 'PAY_NOW',
      loyaltyPoints: false,
      csvExport: false,
      language: 'id',
      ...overrides.features,
    },
    ...(overrides.outlet !== undefined ? { outlet: overrides.outlet } : {}),
  };
}

function rulesOf(fn: () => unknown): string[] {
  try {
    fn();
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      return error.issues.map((issue) => issue.rule);
    }
    throw error;
  }
  return [];
}

function baseFeatures(overrides: Partial<ProductFeatures> = {}): ProductFeatures {
  return {
    menuCategories: false,
    itemOptions: false,
    channels: ['TAKEAWAY'],
    tableManagement: false,
    qrSelfOrder: false,
    kitchenDisplay: false,
    paymentMethods: ['CASH'],
    paymentTiming: 'PAY_NOW',
    loyaltyPoints: false,
    csvExport: false,
    language: 'id',
    ...overrides,
  };
}

describe('validateConfig — struktur', () => {
  it('menerima konfigurasi minimal yang valid', () => {
    const config = validateConfig(rawConfig({ product: '  Warung Uji  ' }));
    expect(config.product).toBe('Warung Uji');
    expect(config.features.channels).toEqual(['TAKEAWAY']);
    expect(config.features.paymentMethods).toEqual(['CASH']);
    expect(config.outlet).toBeUndefined();
  });

  it('menerima outlet lengkap', () => {
    const config = validateConfig(
      rawConfig({
        outlet: {
          name: 'Kafe Uji',
          address: 'Jl. Uji 1',
          phone: '0812',
          qrisImage: '/qris.png',
          bankAccount: 'BCA 123',
        },
      }),
    );
    expect(config.outlet).toEqual({
      name: 'Kafe Uji',
      address: 'Jl. Uji 1',
      phone: '0812',
      qrisImage: '/qris.png',
      bankAccount: 'BCA 123',
    });
  });

  it('menolak input yang bukan objek', () => {
    expect(rulesOf(() => validateConfig(null))).toEqual(['SCHEMA']);
    expect(rulesOf(() => validateConfig([]))).toEqual(['SCHEMA']);
    expect(rulesOf(() => validateConfig('teks'))).toEqual(['SCHEMA']);
  });

  it('menolak product kosong dan features yang hilang', () => {
    expect(() => validateConfig(rawConfig({ product: '   ' }))).toThrow('product');
    expect(() => validateConfig({ product: 'X' })).toThrow(ConfigValidationError);
    expect(() => validateConfig({ product: 'X', features: 'bukan objek' })).toThrow('features');
  });

  it('menolak boolean fitur yang salah tipe', () => {
    expect(rulesOf(() => validateConfig(rawConfig({ features: { tableManagement: 'ya' } })))).toEqual(['SCHEMA']);
  });

  it('menolak channels yang kosong, tidak dikenal, atau duplikat', () => {
    expect(rulesOf(() => validateConfig(rawConfig({ features: { channels: [] } })))).toEqual(['SCHEMA']);
    expect(rulesOf(() => validateConfig(rawConfig({ features: { channels: ['DRIVE_THRU'] } })))).toEqual([
      'SCHEMA',
    ]);
    expect(
      rulesOf(() => validateConfig(rawConfig({ features: { channels: ['TAKEAWAY', 'TAKEAWAY'] } }))),
    ).toEqual(['SCHEMA']);
  });

  it('mewajibkan metode pembayaran CASH (fitur inti)', () => {
    const issues = (() => {
      try {
        validateConfig(rawConfig({ features: { paymentMethods: ['QRIS'] } }));
      } catch (error) {
        if (error instanceof ConfigValidationError) return error.issues;
        throw error;
      }
      return [];
    })();
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('CASH');
  });

  it('menolak paymentTiming dan language yang tidak dikenal', () => {
    expect(rulesOf(() => validateConfig(rawConfig({ features: { paymentTiming: 'PAY_MAYBE' } })))).toEqual([
      'SCHEMA',
    ]);
    expect(rulesOf(() => validateConfig(rawConfig({ features: { language: 'jp' } })))).toEqual(['SCHEMA']);
  });

  it('menolak outlet yang tidak valid', () => {
    expect(rulesOf(() => validateConfig(rawConfig({ outlet: 'kafe' })))).toEqual(['SCHEMA']);
    expect(rulesOf(() => validateConfig(rawConfig({ outlet: { name: '  ' } })))).toEqual(['SCHEMA']);
    expect(rulesOf(() => validateConfig(rawConfig({ outlet: { name: 'Kafe', phone: 123 } })))).toEqual([
      'SCHEMA',
    ]);
  });
});

describe('validateConfig — batasan lintas-pohon (FR-CFG-01)', () => {
  it('menerima varian dine-in lengkap', () => {
    const config = validateConfig(
      rawConfig({
        features: {
          channels: ['DINE_IN', 'TAKEAWAY'],
          tableManagement: true,
          qrSelfOrder: true,
          paymentTiming: 'PAY_LATER',
          paymentMethods: ['CASH', 'QRIS'],
        },
      }),
    );
    expect(config.features.tableManagement).toBe(true);
  });

  it('C1: DINE_IN tanpa manajemen meja ditolak', () => {
    expect(rulesOf(() => validateConfig(rawConfig({ features: { channels: ['DINE_IN'] } })))).toEqual(['C1']);
  });

  it('C2: QR self-order membutuhkan DINE_IN dan manajemen meja', () => {
    const rules = rulesOf(() => validateConfig(rawConfig({ features: { qrSelfOrder: true } })));
    expect(rules).toContain('C2');
    expect(rules.every((rule) => rule === 'C2')).toBe(true);
  });

  it('C3: PAY_LATER tanpa DINE_IN ditolak', () => {
    expect(rulesOf(() => validateConfig(rawConfig({ features: { paymentTiming: 'PAY_LATER' } })))).toEqual([
      'C3',
    ]);
  });

  it('C4: DELIVERY tidak boleh digabung dengan PAY_LATER', () => {
    const rules = rulesOf(() =>
      validateConfig(
        rawConfig({ features: { channels: ['DINE_IN', 'DELIVERY'], tableManagement: true, paymentTiming: 'PAY_LATER' } }),
      ),
    );
    expect(rules).toEqual(['C4']);
  });

  it('mengizinkan DELIVERY dengan pembayaran di awal', () => {
    const config = validateConfig(rawConfig({ features: { channels: ['DELIVERY', 'TAKEAWAY'] } }));
    expect(config.features.channels).toContain('DELIVERY');
  });
});

describe('validateConstraints', () => {
  it('mengembalikan daftar kosong untuk fitur yang konsisten', () => {
    expect(validateConstraints(baseFeatures())).toEqual([]);
  });

  it('melaporkan semua pelanggaran sekaligus', () => {
    const issues = validateConstraints(
      baseFeatures({ channels: ['DELIVERY'], qrSelfOrder: true, paymentTiming: 'PAY_LATER' }),
    );
    expect(issues.map((issue) => issue.rule)).toEqual(['C2', 'C2', 'C3', 'C4']);
  });
});

describe('formatIssues', () => {
  it('menyusun pesan yang mudah dibaca', () => {
    const message = formatIssues([
      { rule: 'C1', field: 'features.tableManagement', message: 'Contoh pesan.' },
    ]);
    expect(message).toBe('- [C1] features.tableManagement: Contoh pesan.');
  });

  it('menyertakan kode aturan pada pesan error', () => {
    try {
      validateConfig(rawConfig({ features: { channels: ['DINE_IN'] } }));
      throw new Error('seharusnya gagal');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigValidationError);
      expect((error as Error).message).toContain('[C1]');
      expect((error as ConfigValidationError).issues).toHaveLength(1);
    }
  });
});
