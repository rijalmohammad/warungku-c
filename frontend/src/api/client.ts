/** Tipe konfigurasi produk yang dikirim backend pada `GET /api/config`. */
export interface ProductConfig {
  product: string;
  features: {
    menuCategories: boolean;
    itemOptions: boolean;
    channels: Array<'DINE_IN' | 'TAKEAWAY' | 'DELIVERY'>;
    tableManagement: boolean;
    qrSelfOrder: boolean;
    kitchenDisplay: boolean;
    paymentMethods: Array<'CASH' | 'QRIS' | 'BANK_TRANSFER'>;
    paymentTiming: 'PAY_NOW' | 'PAY_LATER';
    loyaltyPoints: boolean;
    csvExport: boolean;
    language: 'id' | 'en';
  };
  outlet?: {
    name: string;
    address?: string;
    phone?: string;
    qrisImage?: string;
    bankAccount?: string;
  };
}

export interface HealthStatus {
  status: string;
  product?: string;
  uptimeSeconds: number;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Permintaan ${url} gagal (${response.status})`);
  }
  return (await response.json()) as T;
}

export function fetchConfig(): Promise<ProductConfig> {
  return getJson<ProductConfig>('/api/config');
}

export function fetchHealth(): Promise<HealthStatus> {
  return getJson<HealthStatus>('/health');
}
