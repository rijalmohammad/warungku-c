import { Router, type Request, type RequestHandler, type Response } from 'express';
import { CHANNELS, type Channel } from '../../../config/types.js';
import { HttpError } from '../../lib/http-error.js';
import { asyncHandler } from '../../middleware/async-handler.js';
import { requireRoles } from '../../middleware/rbac.js';
import { parseIsoDateUtc } from './order-code.js';
import type { OrderListFilter, OrderStatus } from './order.types.js';
import { ORDER_STATUSES } from './order.types.js';
import type {
  CreateOrderRequest,
  OrderService,
  UpdateOrderItemsRequest,
  UpdateOrderStatusRequest,
} from './order.service.js';

const CREATE_FIELDS: ReadonlySet<string> = new Set(['channel', 'customerName', 'items']);
const UPDATE_FIELDS: ReadonlySet<string> = new Set(['items']);
const STATUS_FIELDS: ReadonlySet<string> = new Set(['status', 'cancelReason']);
const ITEM_FIELDS: ReadonlySet<string> = new Set([
  'menuItemId',
  'quantity',
  'note',
  'optionChoiceIds',
]);

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function throwIfInvalid(errors: string[]): void {
  if (errors.length > 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', errors.join(' '), errors);
  }
}

function parseNullableText(
  value: unknown,
  field: string,
  errors: string[],
): string | null | undefined {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    errors.push(`${field} wajib berupa teks atau null.`);
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function parseItems(value: unknown, errors: string[]): CreateOrderRequest['items'] {
  const items: CreateOrderRequest['items'] = [];
  if (!Array.isArray(value) || value.length === 0) {
    errors.push('items wajib berupa array berisi minimal satu item.');
    return items;
  }

  value.forEach((raw: unknown, index: number) => {
    const prefix = `items[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${prefix} harus berupa objek.`);
      return;
    }
    for (const key of Object.keys(raw)) {
      if (!ITEM_FIELDS.has(key)) {
        errors.push(`${prefix}: field tidak dikenal: ${key}.`);
      }
    }
    if (raw['optionChoiceIds'] !== undefined) {
      const choices = raw['optionChoiceIds'];
      if (!Array.isArray(choices) || choices.length > 0) {
        errors.push(`${prefix}.optionChoiceIds belum didukung pada fase ini.`);
      }
    }

    let valid = true;
    const menuItemId = raw['menuItemId'];
    if (
      typeof menuItemId !== 'number' ||
      !Number.isSafeInteger(menuItemId) ||
      menuItemId <= 0
    ) {
      errors.push(`${prefix}.menuItemId wajib berupa bilangan bulat positif.`);
      valid = false;
    }

    const quantity = raw['quantity'];
    if (typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity <= 0) {
      errors.push(`${prefix}.quantity wajib berupa bilangan bulat >= 1.`);
      valid = false;
    }

    const note = parseNullableText(raw['note'], `${prefix}.note`, errors);
    if (note === undefined) {
      valid = false;
    }

    if (valid && typeof menuItemId === 'number' && typeof quantity === 'number') {
      items.push({ menuItemId, quantity, note: note ?? null });
    }
  });

  return items;
}

function parseCreateBody(body: unknown): CreateOrderRequest {
  if (!isRecord(body)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body permintaan harus berupa objek JSON.');
  }

  const errors: string[] = [];
  for (const key of Object.keys(body)) {
    if (!CREATE_FIELDS.has(key)) {
      errors.push(`Field tidak dikenal: ${key}.`);
    }
  }

  let channel: Channel | undefined;
  const channelRaw = body['channel'];
  if (
    typeof channelRaw !== 'string' ||
    !(CHANNELS as readonly string[]).includes(channelRaw)
  ) {
    errors.push(`channel wajib salah satu dari ${CHANNELS.join(', ')}.`);
  } else {
    channel = channelRaw as Channel;
  }

  const customerName = parseNullableText(body['customerName'], 'customerName', errors);
  const items = parseItems(body['items'], errors);
  throwIfInvalid(errors);

  if (!channel) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Kanal pesanan tidak valid.');
  }
  return { channel, customerName: customerName ?? null, items };
}

function parseUpdateBody(body: unknown): UpdateOrderItemsRequest {
  if (!isRecord(body)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body permintaan harus berupa objek JSON.');
  }

  const errors: string[] = [];
  for (const key of Object.keys(body)) {
    if (!UPDATE_FIELDS.has(key)) {
      errors.push(`Field tidak dikenal: ${key}.`);
    }
  }
  const items = parseItems(body['items'], errors);
  throwIfInvalid(errors);
  return { items };
}

function parseStatusBody(body: unknown): UpdateOrderStatusRequest {
  if (!isRecord(body)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body permintaan harus berupa objek JSON.');
  }

  const errors: string[] = [];
  for (const key of Object.keys(body)) {
    if (!STATUS_FIELDS.has(key)) {
      errors.push(`Field tidak dikenal: ${key}.`);
    }
  }

  let status: OrderStatus | undefined;
  const statusRaw = body['status'];
  if (
    typeof statusRaw !== 'string' ||
    !(ORDER_STATUSES as readonly string[]).includes(statusRaw)
  ) {
    errors.push(`status wajib salah satu dari ${ORDER_STATUSES.join(', ')}.`);
  } else {
    status = statusRaw as OrderStatus;
  }

  const cancelReason = parseNullableText(body['cancelReason'], 'cancelReason', errors);
  throwIfInvalid(errors);

  if (!status) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Status pesanan tidak valid.');
  }
  return { status, cancelReason: cancelReason ?? null };
}

function singleQueryValue(raw: unknown, name: string): string | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'VALIDATION_ERROR', `Parameter query ${name} tidak valid.`);
  }
  return raw;
}

function parseListQuery(query: Request['query']): OrderListFilter {
  const filter: OrderListFilter = {};

  const status = singleQueryValue(query['status'], 'status');
  if (status !== undefined) {
    if (!(ORDER_STATUSES as readonly string[]).includes(status)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Status pesanan pada query tidak valid.');
    }
    filter.status = status as OrderStatus;
  }

  const date = singleQueryValue(query['date'], 'date');
  if (date !== undefined) {
    const start = parseIsoDateUtc(date);
    if (!start) {
      throw new HttpError(
        400,
        'VALIDATION_ERROR',
        'Parameter query date wajib berformat YYYY-MM-DD yang valid.',
      );
    }
    filter.dateStart = start;
    filter.dateEnd = new Date(start.getTime() + DAY_IN_MS);
  }

  return filter;
}

function parseIdParam(raw: string | undefined): number {
  if (!raw || !/^\d+$/.test(raw)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'ID pesanan tidak valid.');
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'ID pesanan tidak valid.');
  }
  return id;
}

function requireStaff(req: Request) {
  const staff = req.staff;
  if (!staff) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Token sesi diperlukan.');
  }
  return staff;
}

export function createOrderRoutes(
  orderService: OrderService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    '/',
    requireRoles('OWNER', 'CASHIER'),
    asyncHandler(async (req: Request, res: Response) => {
      const filter = parseListQuery(req.query);
      const orders = await orderService.list(filter);
      res.status(200).json(orders);
    }),
  );

  router.post(
    '/',
    requireRoles('OWNER', 'CASHIER'),
    asyncHandler(async (req: Request, res: Response) => {
      const request = parseCreateBody(req.body);
      const order = await orderService.create(request);
      res.status(201).json(order);
    }),
  );

  router.patch(
    '/:id',
    requireRoles('CASHIER'),
    asyncHandler(async (req: Request, res: Response) => {
      const id = parseIdParam(req.params['id']);
      const request = parseUpdateBody(req.body);
      const order = await orderService.updateItems(id, request);
      res.status(200).json(order);
    }),
  );

  router.post(
    '/:id/status',
    requireRoles('CASHIER', 'KITCHEN'),
    asyncHandler(async (req: Request, res: Response) => {
      const id = parseIdParam(req.params['id']);
      const request = parseStatusBody(req.body);
      const actor = requireStaff(req);
      const order = await orderService.updateStatus(id, actor, request);
      res.status(200).json(order);
    }),
  );

  return router;
}
