import { Prisma, type MenuItem, type PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../lib/prisma.js';
import {
  MenuItemInUseError,
  type CreateMenuItemData,
  type MenuItemRecord,
  type MenuItemRepository,
  type UpdateMenuItemData,
} from './menu.repository.js';

function toRecord(item: MenuItem): MenuItemRecord {
  return {
    id: item.id,
    name: item.name,
    price: item.price,
    description: item.description,
    photoUrl: item.photoUrl,
    soldOut: item.soldOut,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

export class PrismaMenuItemRepository implements MenuItemRepository {
  constructor(private readonly client: PrismaClient = defaultPrisma) {}

  async list(): Promise<MenuItemRecord[]> {
    const items = await this.client.menuItem.findMany({ orderBy: { name: 'asc' } });
    return items.map(toRecord);
  }

  async findById(id: number): Promise<MenuItemRecord | null> {
    const item = await this.client.menuItem.findUnique({ where: { id } });
    return item ? toRecord(item) : null;
  }

  async create(data: CreateMenuItemData): Promise<MenuItemRecord> {
    const item = await this.client.menuItem.create({
      data: {
        name: data.name,
        price: data.price,
        description: data.description,
        photoUrl: data.photoUrl,
      },
    });
    return toRecord(item);
  }

  async update(id: number, data: UpdateMenuItemData): Promise<MenuItemRecord> {
    const updateData: Prisma.MenuItemUncheckedUpdateInput = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.price !== undefined) updateData.price = data.price;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.photoUrl !== undefined) updateData.photoUrl = data.photoUrl;
    if (data.soldOut !== undefined) updateData.soldOut = data.soldOut;

    const item = await this.client.menuItem.update({ where: { id }, data: updateData });
    return toRecord(item);
  }

  async delete(id: number): Promise<void> {
    try {
      await this.client.menuItem.delete({ where: { id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw new MenuItemInUseError(id);
      }
      throw error;
    }
  }
}
