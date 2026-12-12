import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ConfigLoadError,
  DEFAULT_PRODUCT,
  getProductsDir,
  loadConfig,
  resolveConfigPath,
} from '../../config/loader.js';
import { ConfigValidationError } from '../../config/validator.js';

const ORIGINAL_ENV = { ...process.env };
let tempDir: string | undefined;

function makeTempProduct(name: string, contents: string): string {
  if (!tempDir) tempDir = mkdtempSync(path.join(tmpdir(), 'warungku-config-'));
  const file = path.join(tempDir, `${name}.json`);
  writeFileSync(file, contents);
  return file;
}

beforeEach(() => {
  delete process.env.PRODUCT;
  delete process.env.CONFIG_PATH;
  delete process.env.PRODUCTS_DIR;
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

describe('resolveConfigPath', () => {
  it('mengubah slug produk menjadi path di direktori produk', () => {
    expect(resolveConfigPath('p1-warung-basic')).toBe(
      path.join(process.cwd(), 'config', 'products', 'p1-warung-basic.json'),
    );
  });

  it('menghormati PRODUCTS_DIR', () => {
    process.env.PRODUCTS_DIR = '/tmp/produk';
    expect(resolveConfigPath('kustom')).toBe('/tmp/produk/kustom.json');
    expect(getProductsDir()).toBe('/tmp/produk');
  });

  it('mempertahankan path eksplisit', () => {
    expect(resolveConfigPath('config/products/p2-kafe-dinein.json')).toBe(
      path.join(process.cwd(), 'config', 'products', 'p2-kafe-dinein.json'),
    );
  });
});

describe('loadConfig', () => {
  it('memuat ketiga preset produk dengan konfigurasi valid', () => {
    const productSlugs = ['p1-warung-basic', 'p2-kafe-dinein', 'p3-cloud-kitchen'];
    for (const slug of productSlugs) {
      const loaded = loadConfig(slug);
      expect(loaded.slug).toBe(slug);
      expect(loaded.config.product).toBeTruthy();
      expect(loaded.source.endsWith(`${slug}.json`)).toBe(true);
    }
  });

  it('preset P1 Warung Basic berjalan sebagai produk dasar', () => {
    const { config } = loadConfig('p1-warung-basic');
    expect(config.features.channels).toEqual(['TAKEAWAY']);
    expect(config.features.paymentMethods).toEqual(['CASH']);
    expect(config.features.paymentTiming).toBe('PAY_NOW');
    expect(config.features.tableManagement).toBe(false);
  });

  it('preset P2 Kafe Dine-in mengaktifkan fitur dine-in', () => {
    const { config } = loadConfig('p2-kafe-dinein');
    expect(config.features.tableManagement).toBe(true);
    expect(config.features.qrSelfOrder).toBe(true);
    expect(config.features.kitchenDisplay).toBe(true);
    expect(config.features.paymentTiming).toBe('PAY_LATER');
    expect(config.features.language).toBe('id');
  });

  it('preset P3 Cloud Kitchen memakai pengiriman dan ekspor CSV', () => {
    const { config } = loadConfig('p3-cloud-kitchen');
    expect(config.features.channels).toContain('DELIVERY');
    expect(config.features.paymentTiming).toBe('PAY_NOW');
    expect(config.features.csvExport).toBe(true);
    expect(config.features.language).toBe('en');
  });

  it('memakai PRODUCT dari environment', () => {
    process.env.PRODUCT = 'p1-warung-basic';
    expect(loadConfig().slug).toBe('p1-warung-basic');
  });

  it('CONFIG_PATH menang atas PRODUCT', () => {
    process.env.PRODUCT = 'p1-warung-basic';
    process.env.CONFIG_PATH = 'config/products/p3-cloud-kitchen.json';
    expect(loadConfig().slug).toBe('p3-cloud-kitchen');
  });

  it('memakai produk default bila environment kosong', () => {
    expect(loadConfig().slug).toBe(DEFAULT_PRODUCT);
  });

  it('melempar ConfigLoadError bila file tidak ditemukan', () => {
    expect(() => loadConfig('produk-tidak-ada')).toThrow(ConfigLoadError);
    expect(() => loadConfig('produk-tidak-ada')).toThrow('Gagal membaca file konfigurasi');
  });

  it('melempar ConfigLoadError bila JSON tidak valid', () => {
    const file = makeTempProduct('rusak', '{ ini bukan json');
    expect(() => loadConfig(file)).toThrow(ConfigLoadError);
    expect(() => loadConfig(file)).toThrow('bukan JSON yang valid');
  });

  it('melempar ConfigValidationError bila konfigurasi melanggar aturan', () => {
    const file = makeTempProduct(
      'langgar-c1',
      JSON.stringify({
        product: 'Produk Salah',
        features: {
          menuCategories: false,
          itemOptions: false,
          channels: ['DINE_IN'],
          tableManagement: false,
          qrSelfOrder: false,
          kitchenDisplay: false,
          paymentMethods: ['CASH'],
          paymentTiming: 'PAY_NOW',
          loyaltyPoints: false,
          csvExport: false,
          language: 'id',
        },
      }),
    );
    expect(() => loadConfig(file)).toThrow(ConfigValidationError);
  });
});
