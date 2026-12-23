import { Router, type Request, type RequestHandler, type Response } from 'express';
import { HttpError } from '../../lib/http-error.js';
import { asyncHandler } from '../../middleware/async-handler.js';
import { requireRoles } from '../../middleware/rbac.js';
import type { CreateMenuItemData, UpdateMenuItemData } from './menu.repository.js';
import type { MenuService } from './menu.service.js';

const CREATE_FIELDS = ['name', 'price', 'description', 'photoUrl'] as const;
const UPDATE_FIELDS = ['name', 'price', 'description', 'photoUrl', 'soldOut'] as const;

const CREATE_FIELD_SET: ReadonlySet<string> = new Set(CREATE_FIELDS);
const UPDATE_FIELD_SET: ReadonlySet<string> = new Set(UPDATE_FIELDS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateName(value: unknown, errors: string[]): string | undefined {
  if (typeof value !== 'string' || value.trim() === '') {
    errors.push('name wajib berupa teks yang tidak kosong.');
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length > 100) {
    errors.push('name maksimal 100 karakter.');
    return undefined;
  }
  return trimmed;
}

function validatePrice(value: unknown, errors: string[]): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    errors.push('price wajib berupa bilangan bulat >= 0 (Rupiah).');
    return undefined;
  }
  return value;
}

/** Mengembalikan undefined bila field tidak dikirim, null bila dikosongkan. */
function validateOptionalText(
  value: unknown,
  field: string,
  errors: string[],
): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    errors.push(`${field} wajib berupa teks atau null.`);
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

function throwIfInvalid(errors: string[]): void {
  if (errors.length > 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', errors.join(' '), errors);
  }
}

function parseCreateBody(body: unknown): CreateMenuItemData {
  if (!isRecord(body)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body permintaan harus berupa objek JSON.');
  }

  const errors: string[] = [];
  for (const key of Object.keys(body)) {
    if (!CREATE_FIELD_SET.has(key)) {
      errors.push(`Field tidak dikenal: ${key}.`);
    }
  }

  const name = validateName(body['name'], errors);
  const price = validatePrice(body['price'], errors);
  const description = validateOptionalText(body['description'], 'description', errors);
  const photoUrl = validateOptionalText(body['photoUrl'], 'photoUrl', errors);
  throwIfInvalid(errors);

  if (name === undefined || price === undefined) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Data item menu tidak valid.');
  }
  return {
    name,
    price,
    description: description ?? null,
    photoUrl: photoUrl ?? null,
  };
}

function parseUpdateBody(body: unknown): UpdateMenuItemData {
  if (!isRecord(body)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Body permintaan harus berupa objek JSON.');
  }

  const errors: string[] = [];
  for (const key of Object.keys(body)) {
    if (!UPDATE_FIELD_SET.has(key)) {
      errors.push(`Field tidak dikenal: ${key}.`);
    }
  }

  const patch: UpdateMenuItemData = {};

  if ('name' in body) {
    const name = validateName(body['name'], errors);
    if (name !== undefined) patch.name = name;
  }
  if ('price' in body) {
    const price = validatePrice(body['price'], errors);
    if (price !== undefined) patch.price = price;
  }
  if ('description' in body) {
    const description = validateOptionalText(body['description'], 'description', errors);
    if (description !== undefined) patch.description = description;
  }
  if ('photoUrl' in body) {
    const photoUrl = validateOptionalText(body['photoUrl'], 'photoUrl', errors);
    if (photoUrl !== undefined) patch.photoUrl = photoUrl;
  }
  if ('soldOut' in body) {
    const soldOut = body['soldOut'];
    if (typeof soldOut !== 'boolean') {
      errors.push('soldOut wajib bernilai boolean.');
    } else {
      patch.soldOut = soldOut;
    }
  }

  throwIfInvalid(errors);
  return patch;
}

function parseIdParam(raw: string | undefined): number {
  if (!raw || !/^\d+$/.test(raw)) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'ID item menu tidak valid.');
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'ID item menu tidak valid.');
  }
  return id;
}

export function createMenuRoutes(menuService: MenuService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use(authenticate);

  router.get(
    '/',
    asyncHandler(async (_req: Request, res: Response) => {
      const items = await menuService.list();
      res.status(200).json(items);
    }),
  );

  router.post(
    '/',
    requireRoles('OWNER'),
    asyncHandler(async (req: Request, res: Response) => {
      const data = parseCreateBody(req.body);
      const item = await menuService.create(data);
      res.status(201).json(item);
    }),
  );

  router.patch(
    '/:id',
    requireRoles('OWNER', 'CASHIER'),
    asyncHandler(async (req: Request, res: Response) => {
      const id = parseIdParam(req.params['id']);
      const patch = parseUpdateBody(req.body);
      const actor = req.staff;
      if (!actor) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Token sesi diperlukan.');
      }
      const item = await menuService.update(id, actor, patch);
      res.status(200).json(item);
    }),
  );

  router.delete(
    '/:id',
    requireRoles('OWNER'),
    asyncHandler(async (req: Request, res: Response) => {
      const id = parseIdParam(req.params['id']);
      await menuService.remove(id);
      res.status(204).send();
    }),
  );

  return router;
}
