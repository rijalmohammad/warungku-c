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

export type Role = 'OWNER' | 'CASHIER' | 'KITCHEN';

export interface Staff {
  id: number;
  name: string;
  email: string;
  roles: Role[];
}

export interface StoredSession {
  token: string;
  staff: Staff;
}

export interface MenuItem {
  id: number;
  name: string;
  price: number;
  description: string | null;
  photoUrl: string | null;
  soldOut: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MenuItemInput {
  name: string;
  price: number;
  description: string | null;
  photoUrl: string | null;
}

export type MenuItemPatch = Partial<{
  name: string;
  price: number;
  description: string | null;
  photoUrl: string | null;
  soldOut: boolean;
}>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const SESSION_KEY = 'warungku_session';

/**
 * Base URL backend bila frontend dan backend dideploy terpisah (origin berbeda).
 * Diisi saat build lewat `VITE_API_BASE_URL`; kosong = origin yang sama / proxy Vite.
 */
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

function isStoredSession(value: unknown): value is StoredSession {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { token?: unknown; staff?: unknown };
  if (typeof candidate.token !== 'string' || candidate.token === '') return false;
  if (typeof candidate.staff !== 'object' || candidate.staff === null) return false;
  const staff = candidate.staff as { id?: unknown; name?: unknown; email?: unknown; roles?: unknown };
  return (
    typeof staff.id === 'number' &&
    typeof staff.name === 'string' &&
    typeof staff.email === 'string' &&
    Array.isArray(staff.roles)
  );
}

export function loadSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isStoredSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  window.localStorage.removeItem(SESSION_KEY);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
}

async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.auth !== false) {
    const session = loadSession();
    if (session) {
      headers['Authorization'] = `Bearer ${session.token}`;
    }
  }

  const response = await fetch(apiUrl(url), {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const info = (typeof payload === 'object' && payload !== null ? payload : {}) as {
      error?: unknown;
      message?: unknown;
    };
    throw new ApiError(
      response.status,
      typeof info.error === 'string' ? info.error : 'UNKNOWN_ERROR',
      typeof info.message === 'string'
        ? info.message
        : `Permintaan gagal (status ${response.status}).`,
    );
  }

  return payload as T;
}

export const api = {
  login(email: string, password: string): Promise<StoredSession> {
    return request<StoredSession>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
      auth: false,
    });
  },
  fetchConfig(): Promise<ProductConfig> {
    return request<ProductConfig>('/api/config');
  },
  fetchMenuItems(): Promise<MenuItem[]> {
    return request<MenuItem[]>('/api/menu-items');
  },
  createMenuItem(input: MenuItemInput): Promise<MenuItem> {
    return request<MenuItem>('/api/menu-items', { method: 'POST', body: input });
  },
  updateMenuItem(id: number, patch: MenuItemPatch): Promise<MenuItem> {
    return request<MenuItem>(`/api/menu-items/${id}`, { method: 'PATCH', body: patch });
  },
  deleteMenuItem(id: number): Promise<void> {
    return request<void>(`/api/menu-items/${id}`, { method: 'DELETE' });
  },
};
