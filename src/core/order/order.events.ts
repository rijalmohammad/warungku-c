import type { OrderRecord, OrderStatus } from './order.types.js';

export type OrderEventType = 'order.created' | 'order.updated' | 'order.status';

export interface OrderEvent {
  type: OrderEventType;
  order: OrderRecord;
  previousStatus?: OrderStatus;
  emittedAt: string;
}

export type OrderEventListener = (event: OrderEvent) => void;

/** Bus event dalam proses untuk aliran SSE (NFR-02). */
export class OrderEventBus {
  private readonly listeners = new Set<OrderEventListener>();

  subscribe(listener: OrderEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  publish(event: OrderEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event);
      } catch (error) {
        console.error('[WarungKu] Pendengar event pesanan gagal:', error);
      }
    }
  }

  listenerCount(): number {
    return this.listeners.size;
  }
}
