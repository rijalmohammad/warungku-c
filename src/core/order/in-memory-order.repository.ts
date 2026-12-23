import {
  formatOrderCode,
  maxOrderSequence,
  utcDayRange,
} from './order-code.js';
import type {
  CreateOrderData,
  CreateOrderItemData,
  OrderListFilter,
  OrderRecord,
  OrderRepository,
  OrderStatus,
} from './order.types.js';

export type Clock = () => Date;

export const DEFAULT_CLOCK: Clock = () => new Date();

/** Implementasi repositori pesanan di memori untuk pengujian. */
export class InMemoryOrderRepository implements OrderRepository {
  private readonly orders = new Map<number, OrderRecord>();
  private nextOrderId = 1;
  private nextItemId = 1;

  constructor(private readonly clock: Clock = DEFAULT_CLOCK) {}

  private clone(order: OrderRecord): OrderRecord {
    return {
      ...order,
      items: order.items.map((item) => ({ ...item })),
    };
  }

  private buildItems(items: CreateOrderItemData[]): OrderRecord['items'] {
    return items.map((item) => ({
      id: this.nextItemId++,
      menuItemId: item.menuItemId,
      menuItemName: item.menuItemName,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      note: item.note,
    }));
  }

  async list(filter: OrderListFilter = {}): Promise<OrderRecord[]> {
    return [...this.orders.values()]
      .filter((order) => filter.status === undefined || order.status === filter.status)
      .filter(
        (order) =>
          filter.statuses === undefined || filter.statuses.includes(order.status),
      )
      .filter((order) => filter.dateStart === undefined || order.createdAt >= filter.dateStart)
      .filter((order) => filter.dateEnd === undefined || order.createdAt < filter.dateEnd)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          b.id - a.id,
      )
      .map((order) => this.clone(order));
  }

  async findById(id: number): Promise<OrderRecord | null> {
    const order = this.orders.get(id);
    return order ? this.clone(order) : null;
  }

  async create(data: CreateOrderData): Promise<OrderRecord> {
    const now = this.clock();
    const { start, end } = utcDayRange(now);
    const codesToday = [...this.orders.values()]
      .filter((order) => order.createdAt >= start && order.createdAt < end)
      .map((order) => order.code);
    const sequence = maxOrderSequence(codesToday) + 1;

    const order: OrderRecord = {
      id: this.nextOrderId++,
      code: formatOrderCode(sequence),
      channel: data.channel,
      status: 'NEW',
      customerName: data.customerName,
      cancelReason: null,
      total: data.total,
      items: this.buildItems(data.items),
      createdAt: now,
      updatedAt: now,
    };
    this.orders.set(order.id, order);
    return this.clone(order);
  }

  async replaceItems(
    id: number,
    items: CreateOrderItemData[],
    total: number,
  ): Promise<OrderRecord> {
    const existing = this.orders.get(id);
    if (!existing) {
      throw new Error(`Pesanan #${id} tidak ditemukan.`);
    }
    const updated: OrderRecord = {
      ...existing,
      items: this.buildItems(items),
      total,
      updatedAt: this.clock(),
    };
    this.orders.set(id, updated);
    return this.clone(updated);
  }

  async updateStatus(
    id: number,
    status: OrderStatus,
    cancelReason: string | null,
  ): Promise<OrderRecord> {
    const existing = this.orders.get(id);
    if (!existing) {
      throw new Error(`Pesanan #${id} tidak ditemukan.`);
    }
    const updated: OrderRecord = {
      ...existing,
      status,
      cancelReason,
      updatedAt: this.clock(),
    };
    this.orders.set(id, updated);
    return this.clone(updated);
  }
}
