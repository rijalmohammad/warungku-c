export interface MenuItemRecord {
  id: number;
  name: string;
  price: number;
  description: string | null;
  photoUrl: string | null;
  soldOut: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateMenuItemData {
  name: string;
  price: number;
  description: string | null;
  photoUrl: string | null;
}

export interface UpdateMenuItemData {
  name?: string;
  price?: number;
  description?: string | null;
  photoUrl?: string | null;
  soldOut?: boolean;
}

/** Dilempar repositori saat item menu tidak dapat dihapus karena sudah dirujuk pesanan. */
export class MenuItemInUseError extends Error {
  readonly menuItemId: number;

  constructor(menuItemId: number) {
    super(`Item menu #${menuItemId} sedang dipakai pada pesanan.`);
    this.name = 'MenuItemInUseError';
    this.menuItemId = menuItemId;
  }
}

export interface MenuItemRepository {
  list(): Promise<MenuItemRecord[]>;
  findById(id: number): Promise<MenuItemRecord | null>;
  create(data: CreateMenuItemData): Promise<MenuItemRecord>;
  update(id: number, data: UpdateMenuItemData): Promise<MenuItemRecord>;
  delete(id: number): Promise<void>;
}
