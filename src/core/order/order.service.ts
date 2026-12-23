import type { ProductConfig } from '../../../config/types.js';
import { HttpError } from '../../lib/http-error.js';
import type { SessionStaff } from '../auth/token.js';
import type { MenuItemRepository } from '../menu/menu.repository.js';
import type { OrderEventBus } from './order.events.js';
import { ACTIVE_ORDER_STATUSES } from './order.types.js';
import type {
  CreateOrderItemData,
  OrderListFilter,
  OrderRecord,
  OrderRepository,
  OrderStatus,
} from './order.types.js';
import type { Channel } from '../../../config/types.js';

const MAX_INT32 = 2_147_483_647;

const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  NEW: ['PREPARING', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

const KITCHEN_TARGETS: ReadonlySet<OrderStatus> = new Set(['PREPARING', 'READY']);

export interface CreateOrderRequest {
  channel: Channel;
  customerName: string | null;
  items: Array<{ menuItemId: number; quantity: number; note: string | null }>;
}

export interface UpdateOrderItemsRequest {
  items: Array<{ menuItemId: number; quantity: number; note: string | null }>;
}

export interface UpdateOrderStatusRequest {
  status: OrderStatus;
  cancelReason: string | null;
}

interface ResolvedItems {
  items: CreateOrderItemData[];
  total: number;
}

export class OrderService {
  constructor(
    private readonly repository: OrderRepository,
    private readonly menuItems: MenuItemRepository,
    private readonly config: ProductConfig,
    private readonly events: OrderEventBus,
  ) {}

  list(filter: OrderListFilter = {}): Promise<OrderRecord[]> {
    return this.repository.list(filter);
  }

  /** Antrean pesanan aktif (NEW, PREPARING, READY) untuk snapshot SSE. */
  listActive(): Promise<OrderRecord[]> {
    return this.repository.list({ statuses: ACTIVE_ORDER_STATUSES });
  }

  async create(request: CreateOrderRequest): Promise<OrderRecord> {
    if (!this.config.features.channels.includes(request.channel)) {
      throw new HttpError(
        400,
        'CHANNEL_NOT_AVAILABLE',
        `Kanal ${request.channel} tidak aktif pada produk ${this.config.product}.`,
      );
    }

    const resolved = await this.resolveItems(request.items);
    const order = await this.repository.create({
      channel: request.channel,
      customerName: request.customerName,
      total: resolved.total,
      items: resolved.items,
    });
    this.publish('order.created', order);
    return order;
  }

  async updateItems(id: number, request: UpdateOrderItemsRequest): Promise<OrderRecord> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new HttpError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ditemukan.');
    }
    if (existing.status !== 'NEW') {
      throw new HttpError(
        409,
        'ORDER_NOT_EDITABLE',
        'Item pesanan hanya dapat diubah selama status pesanan NEW.',
      );
    }

    const resolved = await this.resolveItems(request.items);
    const order = await this.repository.replaceItems(id, resolved.items, resolved.total);
    this.publish('order.updated', order);
    return order;
  }

  async updateStatus(
    id: number,
    actor: SessionStaff,
    request: UpdateOrderStatusRequest,
  ): Promise<OrderRecord> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new HttpError(404, 'ORDER_NOT_FOUND', 'Pesanan tidak ditemukan.');
    }

    const target = request.status;
    const isCashier = actor.roles.includes('CASHIER');
    if (!isCashier && !KITCHEN_TARGETS.has(target)) {
      throw new HttpError(
        403,
        'FORBIDDEN',
        'Staf dapur hanya dapat memajukan status pesanan ke PREPARING atau READY.',
      );
    }

    const allowed = ALLOWED_TRANSITIONS[existing.status];
    if (!allowed.includes(target)) {
      throw new HttpError(
        409,
        'INVALID_STATUS_TRANSITION',
        `Status pesanan tidak dapat diubah dari ${existing.status} menjadi ${target}.`,
      );
    }

    if (target === 'CANCELLED') {
      if (!request.cancelReason) {
        throw new HttpError(
          400,
          'VALIDATION_ERROR',
          'cancelReason wajib diisi saat membatalkan pesanan.',
        );
      }
    } else if (request.cancelReason !== null) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        'cancelReason hanya boleh diisi saat membatalkan pesanan.',
      );
    }

    const previousStatus = existing.status;
    const order = await this.repository.updateStatus(
      id,
      target,
      target === 'CANCELLED' ? request.cancelReason : null,
    );
    this.publish('order.status', order, previousStatus);
    return order;
  }

  private publish(
    type: 'order.created' | 'order.updated' | 'order.status',
    order: OrderRecord,
    previousStatus?: OrderStatus,
  ): void {
    this.events.publish({
      type,
      order,
      ...(previousStatus !== undefined ? { previousStatus } : {}),
      emittedAt: new Date().toISOString(),
    });
  }

  private async resolveItems(
    inputs: Array<{ menuItemId: number; quantity: number; note: string | null }>,
  ): Promise<ResolvedItems> {
    const uniqueIds = [...new Set(inputs.map((item) => item.menuItemId))];
    const lookups = await Promise.all(
      uniqueIds.map(async (id) => [id, await this.menuItems.findById(id)] as const),
    );
    const catalog = new Map(lookups);

    let total = 0;
    const resolved: CreateOrderItemData[] = [];
    for (const input of inputs) {
      const menuItem = catalog.get(input.menuItemId);
      if (!menuItem) {
        throw new HttpError(
          404,
          'MENU_ITEM_NOT_FOUND',
          `Item menu #${input.menuItemId} tidak ditemukan.`,
        );
      }
      if (menuItem.soldOut) {
        throw new HttpError(
          409,
          'MENU_ITEM_SOLD_OUT',
          `Item menu "${menuItem.name}" sedang habis.`,
        );
      }

      const lineTotal = menuItem.price * input.quantity;
      total += lineTotal;
      if (!Number.isSafeInteger(total) || total > MAX_INT32) {
        throw new HttpError(
          400,
          'ORDER_TOTAL_TOO_LARGE',
          'Total pesanan melebihi batas yang didukung.',
        );
      }

      resolved.push({
        menuItemId: menuItem.id,
        menuItemName: menuItem.name,
        quantity: input.quantity,
        unitPrice: menuItem.price,
        note: input.note,
      });
    }

    return { items: resolved, total };
  }
}
