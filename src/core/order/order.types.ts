import type { Channel } from '../../../config/types.js';

export const ORDER_STATUSES = [
  'NEW',
  'PREPARING',
  'READY',
  'COMPLETED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Status yang masih berjalan dan ditampilkan pada antrean aktif (Papan Dapur). */
export const ACTIVE_ORDER_STATUSES = ['NEW', 'PREPARING', 'READY'] as const;

export interface OrderItemRecord {
  id: number;
  menuItemId: number;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  note: string | null;
}

export interface OrderRecord {
  id: number;
  code: string;
  channel: Channel;
  status: OrderStatus;
  customerName: string | null;
  cancelReason: string | null;
  total: number;
  items: OrderItemRecord[];
  createdAt: Date;
  updatedAt: Date;
}

/** Item pesanan yang sudah dikirim klien dan lolos validasi bentuk. */
export interface OrderItemInput {
  menuItemId: number;
  quantity: number;
  note: string | null;
}

/** Item pesanan yang sudah dilengkapi nama dan harga satuan dari katalog. */
export interface CreateOrderItemData {
  menuItemId: number;
  menuItemName: string;
  quantity: number;
  unitPrice: number;
  note: string | null;
}

export interface CreateOrderData {
  channel: Channel;
  customerName: string | null;
  total: number;
  items: CreateOrderItemData[];
}

export interface OrderListFilter {
  status?: OrderStatus;
  statuses?: readonly OrderStatus[];
  dateStart?: Date;
  dateEnd?: Date;
}

export interface OrderRepository {
  list(filter: OrderListFilter): Promise<OrderRecord[]>;
  findById(id: number): Promise<OrderRecord | null>;
  create(data: CreateOrderData): Promise<OrderRecord>;
  replaceItems(id: number, items: CreateOrderItemData[], total: number): Promise<OrderRecord>;
  updateStatus(
    id: number,
    status: OrderStatus,
    cancelReason: string | null,
  ): Promise<OrderRecord>;
}
