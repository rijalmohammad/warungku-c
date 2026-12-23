import {
  MenuItemInUseError,
  type CreateMenuItemData,
  type MenuItemRecord,
  type MenuItemRepository,
  type UpdateMenuItemData,
} from './menu.repository.js';

export type MenuItemSeed = Omit<MenuItemRecord, 'id' | 'createdAt' | 'updatedAt'>;

/** Implementasi repositori menu di memori untuk pengujian. */
export class InMemoryMenuItemRepository implements MenuItemRepository {
  private readonly items = new Map<number, MenuItemRecord>();
  private readonly inUseIds = new Set<number>();
  private nextId = 1;

  constructor(initial: MenuItemSeed[] = []) {
    for (const item of initial) {
      const now = new Date();
      this.items.set(this.nextId, {
        ...item,
        id: this.nextId,
        createdAt: now,
        updatedAt: now,
      });
      this.nextId += 1;
    }
  }

  /** Menandai item sebagai sudah dipakai pesanan untuk menguji respons 409. */
  markInUse(id: number): void {
    this.inUseIds.add(id);
  }

  async list(): Promise<MenuItemRecord[]> {
    return [...this.items.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  async findById(id: number): Promise<MenuItemRecord | null> {
    return this.items.get(id) ?? null;
  }

  async create(data: CreateMenuItemData): Promise<MenuItemRecord> {
    const now = new Date();
    const item: MenuItemRecord = {
      ...data,
      id: this.nextId,
      soldOut: false,
      createdAt: now,
      updatedAt: now,
    };
    this.nextId += 1;
    this.items.set(item.id, item);
    return item;
  }

  async update(id: number, data: UpdateMenuItemData): Promise<MenuItemRecord> {
    const existing = this.items.get(id);
    if (!existing) {
      throw new Error(`Item menu #${id} tidak ditemukan.`);
    }
    const updated: MenuItemRecord = { ...existing, updatedAt: new Date() };
    if (data.name !== undefined) updated.name = data.name;
    if (data.price !== undefined) updated.price = data.price;
    if (data.description !== undefined) updated.description = data.description;
    if (data.photoUrl !== undefined) updated.photoUrl = data.photoUrl;
    if (data.soldOut !== undefined) updated.soldOut = data.soldOut;
    this.items.set(id, updated);
    return updated;
  }

  async delete(id: number): Promise<void> {
    if (this.inUseIds.has(id)) {
      throw new MenuItemInUseError(id);
    }
    this.items.delete(id);
  }
}
