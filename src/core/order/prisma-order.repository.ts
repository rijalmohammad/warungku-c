import { Prisma, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../lib/prisma.js';
import {
  formatOrderCode,
  maxOrderSequence,
  utcDateKey,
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

const ORDER_INCLUDE = {
  items: {
    orderBy: { id: 'asc' },
    include: { menuItem: { select: { name: true } } },
  },
} satisfies Prisma.OrderInclude;

type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

function toRecord(order: OrderWithRelations): OrderRecord {
  return {
    id: order.id,
    code: order.code,
    channel: order.channel,
    status: order.status,
    customerName: order.customerName,
    cancelReason: order.cancelReason,
    total: order.total,
    items: order.items.map((item) => ({
      id: item.id,
      menuItemId: item.menuItemId,
      menuItemName: item.menuItem.name,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      note: item.note,
    })),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

function itemRows(items: CreateOrderItemData[]) {
  return items.map((item) => ({
    menuItemId: item.menuItemId,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    note: item.note,
  }));
}

export class PrismaOrderRepository implements OrderRepository {
  constructor(private readonly client: PrismaClient = defaultPrisma) {}

  async list(filter: OrderListFilter = {}): Promise<OrderRecord[]> {
    const where: Prisma.OrderWhereInput = {};
    if (filter.status !== undefined) {
      where.status = filter.status;
    }
    if (filter.statuses !== undefined) {
      where.status = { in: [...filter.statuses] };
    }
    if (filter.dateStart !== undefined || filter.dateEnd !== undefined) {
      where.createdAt = {};
      if (filter.dateStart !== undefined) {
        where.createdAt.gte = filter.dateStart;
      }
      if (filter.dateEnd !== undefined) {
        where.createdAt.lt = filter.dateEnd;
      }
    }

    const orders = await this.client.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: ORDER_INCLUDE,
    });
    return orders.map(toRecord);
  }

  async findById(id: number): Promise<OrderRecord | null> {
    const order = await this.client.order.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });
    return order ? toRecord(order) : null;
  }

  async create(data: CreateOrderData): Promise<OrderRecord> {
    const now = new Date();
    const { start, end } = utcDayRange(now);
    const lockKey = utcDateKey(now);

    return this.client.$transaction(async (tx) => {
      // Serialisasi pembuatan kode per hari agar tidak ada nomor urut ganda.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(${lockKey}::bigint)::text AS locked`;

      const existing = await tx.order.findMany({
        where: { createdAt: { gte: start, lt: end } },
        select: { code: true },
      });
      const sequence = maxOrderSequence(existing.map((entry) => entry.code)) + 1;

      const order = await tx.order.create({
        data: {
          code: formatOrderCode(sequence),
          channel: data.channel,
          customerName: data.customerName,
          total: data.total,
          createdAt: now,
          items: { create: itemRows(data.items) },
        },
        include: ORDER_INCLUDE,
      });
      return toRecord(order);
    });
  }

  async replaceItems(
    id: number,
    items: CreateOrderItemData[],
    total: number,
  ): Promise<OrderRecord> {
    const order = await this.client.order.update({
      where: { id },
      data: {
        total,
        items: {
          deleteMany: {},
          create: itemRows(items),
        },
      },
      include: ORDER_INCLUDE,
    });
    return toRecord(order);
  }

  async updateStatus(
    id: number,
    status: OrderStatus,
    cancelReason: string | null,
  ): Promise<OrderRecord> {
    const order = await this.client.order.update({
      where: { id },
      data: { status, cancelReason },
      include: ORDER_INCLUDE,
    });
    return toRecord(order);
  }
}
