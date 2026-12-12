import {
  CHANNELS,
  LANGUAGES,
  PAYMENT_METHODS,
  PAYMENT_TIMINGS,
  type Channel,
  type Language,
  type OutletSettings,
  type PaymentMethod,
  type PaymentTiming,
  type ProductConfig,
  type ProductFeatures,
} from './types.js';

/** Aturan validasi: SCHEMA untuk struktur, C1–C4 untuk batasan lintas-pohon (FR-CFG-01). */
export type ConfigRule = 'SCHEMA' | 'C1' | 'C2' | 'C3' | 'C4';

export interface ConfigIssue {
  rule: ConfigRule;
  field: string;
  message: string;
}

export class ConfigValidationError extends Error {
  readonly issues: ConfigIssue[];

  constructor(issues: ConfigIssue[]) {
    super(formatIssues(issues));
    this.name = 'ConfigValidationError';
    this.issues = issues;
  }
}

export function formatIssues(issues: ConfigIssue[]): string {
  return issues.map((issue) => `- [${issue.rule}] ${issue.field}: ${issue.message}`).join('\n');
}

type JsonObject = Record<string, unknown>;

const FEATURE_BOOLEAN_KEYS = [
  'menuCategories',
  'itemOptions',
  'tableManagement',
  'qrSelfOrder',
  'kitchenDisplay',
  'loyaltyPoints',
  'csvExport',
] as const;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  issues: ConfigIssue[],
): T | undefined {
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    issues.push({
      rule: 'SCHEMA',
      field,
      message: `Wajib salah satu dari: ${allowed.join(', ')}.`,
    });
    return undefined;
  }
  return value as T;
}

function parseEnumArray<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  issues: ConfigIssue[],
): T[] | undefined {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push({
      rule: 'SCHEMA',
      field,
      message: `Wajib berupa array tidak kosong berisi: ${allowed.join(', ')}.`,
    });
    return undefined;
  }

  const parsed: T[] = [];
  for (const [index, entry] of value.entries()) {
    if (typeof entry !== 'string' || !(allowed as readonly string[]).includes(entry)) {
      issues.push({
        rule: 'SCHEMA',
        field: `${field}[${index}]`,
        message: `Nilai tidak dikenal, gunakan salah satu dari: ${allowed.join(', ')}.`,
      });
      continue;
    }
    if (parsed.includes(entry as T)) {
      issues.push({
        rule: 'SCHEMA',
        field: `${field}[${index}]`,
        message: `Nilai "${entry}" duplikat.`,
      });
      continue;
    }
    parsed.push(entry as T);
  }

  return parsed;
}

function parseOptionalString(
  source: JsonObject,
  key: string,
  field: string,
  issues: ConfigIssue[],
): string | undefined {
  const value = source[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    issues.push({ rule: 'SCHEMA', field, message: 'Wajib berupa teks.' });
    return undefined;
  }
  return value;
}

function parseOutlet(value: unknown, issues: ConfigIssue[]): OutletSettings | undefined {
  if (value === undefined) return undefined;
  if (!isObject(value)) {
    issues.push({ rule: 'SCHEMA', field: 'outlet', message: 'Wajib berupa objek.' });
    return undefined;
  }

  const name = value['name'];
  if (typeof name !== 'string' || name.trim() === '') {
    issues.push({ rule: 'SCHEMA', field: 'outlet.name', message: 'Wajib diisi dengan teks yang tidak kosong.' });
  }

  const outlet: OutletSettings = { name: typeof name === 'string' ? name.trim() : '' };
  const optionalKeys = ['address', 'phone', 'qrisImage', 'bankAccount'] as const;
  for (const key of optionalKeys) {
    const parsed = parseOptionalString(value, key, `outlet.${key}`, issues);
    if (parsed !== undefined) outlet[key] = parsed;
  }
  return outlet;
}

/**
 * Memeriksa batasan lintas-pohon model fitur (FR-CFG-01):
 * C1 DINE_IN → TableManagement
 * C2 QRSelfOrder → DINE_IN (+ TableManagement)
 * C3 PAY_LATER → DINE_IN
 * C4 ¬(DELIVERY ∧ PAY_LATER)
 */
export function validateConstraints(features: ProductFeatures): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const hasDineIn = features.channels.includes('DINE_IN');
  const hasDelivery = features.channels.includes('DELIVERY');

  if (hasDineIn && !features.tableManagement) {
    issues.push({
      rule: 'C1',
      field: 'features.tableManagement',
      message: 'Kanal DINE_IN (makan di tempat) membutuhkan tableManagement=true.',
    });
  }

  if (features.qrSelfOrder && !hasDineIn) {
    issues.push({
      rule: 'C2',
      field: 'features.qrSelfOrder',
      message: 'qrSelfOrder=true membutuhkan kanal DINE_IN yang aktif.',
    });
  }

  if (features.qrSelfOrder && !features.tableManagement) {
    issues.push({
      rule: 'C2',
      field: 'features.tableManagement',
      message: 'qrSelfOrder=true membutuhkan tableManagement=true.',
    });
  }

  if (features.paymentTiming === 'PAY_LATER' && !hasDineIn) {
    issues.push({
      rule: 'C3',
      field: 'features.paymentTiming',
      message: 'paymentTiming PAY_LATER membutuhkan kanal DINE_IN yang aktif.',
    });
  }

  if (hasDelivery && features.paymentTiming === 'PAY_LATER') {
    issues.push({
      rule: 'C4',
      field: 'features.paymentTiming',
      message: 'Kanal DELIVERY tidak boleh digabung dengan paymentTiming PAY_LATER.',
    });
  }

  return issues;
}

/**
 * Memvalidasi konfigurasi produk mentah (hasil `JSON.parse`).
 * Melempar `ConfigValidationError` bila struktur atau batasan lintas-pohon dilanggar.
 */
export function validateConfig(input: unknown): ProductConfig {
  if (!isObject(input)) {
    throw new ConfigValidationError([
      { rule: 'SCHEMA', field: '$', message: 'Konfigurasi harus berupa objek JSON.' },
    ]);
  }

  const issues: ConfigIssue[] = [];

  const product = input['product'];
  if (typeof product !== 'string' || product.trim() === '') {
    issues.push({ rule: 'SCHEMA', field: 'product', message: 'Wajib diisi dengan teks yang tidak kosong.' });
  }

  const rawFeatures = input['features'];
  if (!isObject(rawFeatures)) {
    throw new ConfigValidationError([
      ...issues,
      { rule: 'SCHEMA', field: 'features', message: 'Wajib berupa objek.' },
    ]);
  }

  for (const key of FEATURE_BOOLEAN_KEYS) {
    if (typeof rawFeatures[key] !== 'boolean') {
      issues.push({ rule: 'SCHEMA', field: `features.${key}`, message: 'Wajib bernilai boolean (true/false).' });
    }
  }

  const channels = parseEnumArray<Channel>(rawFeatures['channels'], CHANNELS, 'features.channels', issues);
  const paymentMethods = parseEnumArray<PaymentMethod>(
    rawFeatures['paymentMethods'],
    PAYMENT_METHODS,
    'features.paymentMethods',
    issues,
  );
  const paymentTiming = parseEnum<PaymentTiming>(
    rawFeatures['paymentTiming'],
    PAYMENT_TIMINGS,
    'features.paymentTiming',
    issues,
  );
  const language = parseEnum<Language>(rawFeatures['language'], LANGUAGES, 'features.language', issues);

  if (paymentMethods && !paymentMethods.includes('CASH')) {
    issues.push({
      rule: 'SCHEMA',
      field: 'features.paymentMethods',
      message: 'Metode pembayaran CASH wajib aktif karena merupakan fitur inti.',
    });
  }

  const outlet = parseOutlet(input['outlet'], issues);

  if (issues.length > 0) {
    throw new ConfigValidationError(issues);
  }

  const features: ProductFeatures = {
    menuCategories: rawFeatures['menuCategories'] as boolean,
    itemOptions: rawFeatures['itemOptions'] as boolean,
    channels: channels as Channel[],
    tableManagement: rawFeatures['tableManagement'] as boolean,
    qrSelfOrder: rawFeatures['qrSelfOrder'] as boolean,
    kitchenDisplay: rawFeatures['kitchenDisplay'] as boolean,
    paymentMethods: paymentMethods as PaymentMethod[],
    paymentTiming: paymentTiming as PaymentTiming,
    loyaltyPoints: rawFeatures['loyaltyPoints'] as boolean,
    csvExport: rawFeatures['csvExport'] as boolean,
    language: language as Language,
  };

  const constraintIssues = validateConstraints(features);
  if (constraintIssues.length > 0) {
    throw new ConfigValidationError(constraintIssues);
  }

  const config: ProductConfig = { product: (product as string).trim(), features };
  if (outlet) {
    config.outlet = outlet;
  }
  return config;
}
