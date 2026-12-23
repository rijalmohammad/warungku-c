import { HttpError } from '../../lib/http-error.js';
import type { SessionStaff } from '../auth/token.js';
import {
  MenuItemInUseError,
  type CreateMenuItemData,
  type MenuItemRecord,
  type MenuItemRepository,
  type UpdateMenuItemData,
} from './menu.repository.js';

export class MenuService {
  constructor(private readonly repository: MenuItemRepository) {}

  list(): Promise<MenuItemRecord[]> {
    return this.repository.list();
  }

  create(data: CreateMenuItemData): Promise<MenuItemRecord> {
    return this.repository.create({
      name: data.name,
      price: data.price,
      description: data.description,
      photoUrl: data.photoUrl,
    });
  }

  async update(
    id: number,
    actor: SessionStaff,
    patch: UpdateMenuItemData,
  ): Promise<MenuItemRecord> {
    const keys = Object.keys(patch) as Array<keyof UpdateMenuItemData>;
    if (keys.length === 0) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Tidak ada perubahan yang dikirim.');
    }

    const isOwner = actor.roles.includes('OWNER');
    if (!isOwner && keys.some((key) => key !== 'soldOut')) {
      throw new HttpError(403, 'FORBIDDEN', 'Kasir hanya dapat mengubah status habis/tersedia item menu.');
    }

    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new HttpError(404, 'MENU_ITEM_NOT_FOUND', 'Item menu tidak ditemukan.');
    }

    return this.repository.update(id, patch);
  }

  async remove(id: number): Promise<void> {
    const existing = await this.repository.findById(id);
    if (!existing) {
      throw new HttpError(404, 'MENU_ITEM_NOT_FOUND', 'Item menu tidak ditemukan.');
    }
    try {
      await this.repository.delete(id);
    } catch (error) {
      if (error instanceof MenuItemInUseError) {
        throw new HttpError(
          409,
          'MENU_ITEM_IN_USE',
          'Item menu sudah dipakai pada pesanan sehingga tidak dapat dihapus.',
        );
      }
      throw error;
    }
  }
}
