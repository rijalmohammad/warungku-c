export type Channel = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';
export type OrderStatus = 'NEW' | 'PREPARING' | 'READY' | 'COMPLETED' | 'CANCELLED';

/** Tipe konfigurasi produk yang dikirim backend pada `GET /api/config`. */
export interface ProductConfig {
  product: string;
  features: {
    menuCategories: boolean;
    itemOptions: boolean;
    channels: Channel[];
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

export interface OrderItem {
  id: number;
  menuItemId: number;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  note: string | null;
}

export interface Order {
  id: number;
  code: string;
  channel: Channel;
  status: OrderStatus;
  customerName: string | null;
  cancelReason: string | null;
  total: number;
  items: OrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderItemInput {
  menuItemId: number;
  quantity: number;
  note: string | null;
}

export interface CreateOrderInput {
  channel: Channel;
  customerName: string | null;
  items: OrderItemInput[];
}

export interface OrderStatusInput {
  status: OrderStatus;
  cancelReason?: string | null;
}

export interface OrderListQuery {
  status?: OrderStatus;
  date?: string;
}

export type OrderEventType = 'order.created' | 'order.updated' | 'order.status';

export interface OrderEvent {
  type: OrderEventType;
  order: Order;
  previousStatus?: OrderStatus;
  emittedAt: string;
}

export interface OrderSnapshotEvent {
  type: 'order.snapshot';
  orders: Order[];
  emittedAt: string;
}

export type OrderStreamEvent = OrderEvent | OrderSnapshotEvent;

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

function isOrderPayload(value: unknown): value is Order {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { id?: unknown; code?: unknown; items?: unknown };
  return (
    typeof candidate.id === 'number' &&
    typeof candidate.code === 'string' &&
    Array.isArray(candidate.items)
  );
}

function dispatchSseBlock(
  block: string,
  onEvent: (event: OrderStreamEvent) => void,
): void {
  const dataLines: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return;

  try {
    const parsed = JSON.parse(dataLines.join('\n')) as {
      type?: unknown;
      order?: unknown;
      orders?: unknown;
      emittedAt?: unknown;
    };
    if (parsed.type === 'order.snapshot' && Array.isArray(parsed.orders)) {
      if (parsed.orders.every(isOrderPayload)) {
        onEvent({
          type: 'order.snapshot',
          orders: parsed.orders,
          emittedAt: typeof parsed.emittedAt === 'string' ? parsed.emittedAt : '',
        });
      }
      return;
    }
    const isKnownType =
      parsed.type === 'order.created' ||
      parsed.type === 'order.updated' ||
      parsed.type === 'order.status';
    if (isKnownType && isOrderPayload(parsed.order)) {
      onEvent(parsed as OrderEvent);
    }
  } catch {
    // Abaikan bingkai SSE yang rusak.
  }
}

async function openEventStream(
  signal: AbortSignal,
  onOpen: () => void,
  onEvent: (event: OrderStreamEvent) => void,
): Promise<void> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  const session = loadSession();
  if (session) {
    headers['Authorization'] = `Bearer ${session.token}`;
  }

  const response = await fetch(apiUrl('/api/events'), { headers, signal });
  if (!response.ok) {
    let code = 'UNKNOWN_ERROR';
    let message = `Koneksi event gagal (status ${response.status}).`;
    try {
      const payload = (await response.json()) as { error?: unknown; message?: unknown };
      if (typeof payload.error === 'string') code = payload.error;
      if (typeof payload.message === 'string') message = payload.message;
    } catch {
      // Respons bukan JSON.
    }
    throw new ApiError(response.status, code, message);
  }

  const body = response.body;
  if (!body) {
    throw new Error('Aliran event tidak tersedia.');
  }

  onOpen();
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        dispatchSseBlock(block, onEvent);
        boundary = buffer.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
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
  fetchOrders(query: OrderListQuery = {}): Promise<Order[]> {
    const params = new URLSearchParams();
    if (query.status !== undefined) params.set('status', query.status);
    if (query.date !== undefined) params.set('date', query.date);
    const suffix = params.toString();
    return request<Order[]>(`/api/orders${suffix ? `?${suffix}` : ''}`);
  },
  createOrder(input: CreateOrderInput): Promise<Order> {
    return request<Order>('/api/orders', { method: 'POST', body: input });
  },
  updateOrderItems(id: number, items: OrderItemInput[]): Promise<Order> {
    return request<Order>(`/api/orders/${id}`, { method: 'PATCH', body: { items } });
  },
  updateOrderStatus(id: number, input: OrderStatusInput): Promise<Order> {
    return request<Order>(`/api/orders/${id}/status`, { method: 'POST', body: input });
  },
  subscribeEvents(
    onEvent: (event: OrderStreamEvent) => void,
    signal: AbortSignal,
    onOpen?: () => void,
  ): Promise<void> {
    return openEventStream(signal, onOpen ?? (() => undefined), onEvent);
  },
};
