/**
 * Tipe konfigurasi produk WarungKu (SPL).
 *
 * Satu basis kode dapat menghasilkan beberapa varian produk. Varian dipilih
 * sepenuhnya melalui file konfigurasi (lihat `config/products/*.json`).
 */

export const CHANNELS = ['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const;
export type Channel = (typeof CHANNELS)[number];

export const PAYMENT_METHODS = ['CASH', 'QRIS', 'BANK_TRANSFER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_TIMINGS = ['PAY_NOW', 'PAY_LATER'] as const;
export type PaymentTiming = (typeof PAYMENT_TIMINGS)[number];

export const LANGUAGES = ['id', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export interface ProductFeatures {
  /** Fitur opsional: kategori menu. */
  menuCategories: boolean;
  /** Fitur opsional: grup opsi pada item menu (level pedas, topping, dll). */
  itemOptions: boolean;
  /** Kanal penjualan yang diaktifkan (minimal satu). */
  channels: Channel[];
  /** Fitur opsional: manajemen meja (wajib bila kanal DINE_IN aktif). */
  tableManagement: boolean;
  /** Fitur opsional: pesan mandiri lewat QR di meja. */
  qrSelfOrder: boolean;
  /** Fitur opsional: layar dapur (Kitchen Display System). */
  kitchenDisplay: boolean;
  /** Metode pembayaran yang diaktifkan (CASH selalu wajib). */
  paymentMethods: PaymentMethod[];
  /** Waktu pembayaran: bayar di awal atau di akhir. */
  paymentTiming: PaymentTiming;
  /** Fitur opsional: poin loyalitas pelanggan. */
  loyaltyPoints: boolean;
  /** Fitur opsional: ekspor laporan pesanan ke CSV. */
  csvExport: boolean;
  /** Bahasa antarmuka yang aktif. */
  language: Language;
}

export interface OutletSettings {
  name: string;
  address?: string;
  phone?: string;
  qrisImage?: string;
  bankAccount?: string;
}

export interface ProductConfig {
  /** Nama produk, mis. "P2 Kafe Dine-in". */
  product: string;
  features: ProductFeatures;
  outlet?: OutletSettings;
}
