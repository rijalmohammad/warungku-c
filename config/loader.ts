import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ProductConfig } from './types.js';
import { validateConfig } from './validator.js';

/** Produk default bila tidak ada `PRODUCT`/`CONFIG_PATH` di environment. */
export const DEFAULT_PRODUCT = 'p2-kafe-dinein';

export interface LoadedProductConfig {
  /** Konfigurasi yang sudah tervalidasi. */
  config: ProductConfig;
  /** Lokasi file konfigurasi yang dibaca. */
  source: string;
  /** Nama file konfigurasi tanpa ekstensi, mis. "p2-kafe-dinein". */
  slug: string;
}

export class ConfigLoadError extends Error {
  readonly source: string;

  constructor(message: string, source: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ConfigLoadError';
    this.source = source;
  }
}

export function getProductsDir(): string {
  return process.env.PRODUCTS_DIR ?? path.resolve(process.cwd(), 'config', 'products');
}

/**
 * Mengubah selector menjadi path absolut.
 * - Nama produk ("p2-kafe-dinein") → `<PRODUCTS_DIR>/p2-kafe-dinein.json`
 * - Path relatif/absolut ("config/products/x.json") → direktori kerja saat ini
 */
export function resolveConfigPath(selector: string): string {
  const looksLikePath = selector.endsWith('.json') || selector.includes('/') || selector.includes(path.sep);
  if (looksLikePath) {
    return path.resolve(process.cwd(), selector);
  }
  return path.join(getProductsDir(), `${selector}.json`);
}

/**
 * Memuat konfigurasi produk dari disk, lalu memvalidasinya
 * (struktur + batasan lintas-pohon FR-CFG-01).
 */
export function loadConfig(selector?: string): LoadedProductConfig {
  const chosen = selector ?? process.env.CONFIG_PATH ?? process.env.PRODUCT ?? DEFAULT_PRODUCT;
  const source = resolveConfigPath(chosen);

  let raw: string;
  try {
    raw = readFileSync(source, 'utf8');
  } catch (error) {
    throw new ConfigLoadError(`Gagal membaca file konfigurasi produk: ${source}`, source, { cause: error });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new ConfigLoadError(`File konfigurasi bukan JSON yang valid: ${source}`, source, { cause: error });
  }

  const config = validateConfig(parsed);
  return { config, source, slug: path.basename(source, '.json') };
}
