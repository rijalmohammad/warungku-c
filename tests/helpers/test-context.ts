import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import request from 'supertest';
import { loadConfig } from '../../config/loader.js';
import { createApp } from '../../src/app.js';
import { InMemoryStaffRepository } from '../../src/core/auth/in-memory-staff.repository.js';
import type { StaffRecord } from '../../src/core/auth/staff.repository.js';
import { InMemoryMenuItemRepository, type MenuItemSeed } from '../../src/core/menu/in-memory-menu.repository.js';
import { InMemoryOrderRepository } from '../../src/core/order/in-memory-order.repository.js';
import { OrderEventBus } from '../../src/core/order/order.events.js';

export const TEST_PASSWORD = 'rahasia123';
/** Hash bcrypt biaya rendah khusus pengujian agar test cepat. */
export const TEST_PASSWORD_HASH = bcrypt.hashSync(TEST_PASSWORD, 4);

export function createStaffFixtures(): StaffRecord[] {
  return [
    {
      id: 1,
      name: 'Pemilik WarungKu',
      email: 'owner@warungku.com',
      passwordHash: TEST_PASSWORD_HASH,
      roles: ['OWNER'],
      active: true,
    },
    {
      id: 2,
      name: 'Budi Kasir',
      email: 'kasir@warungku.com',
      passwordHash: TEST_PASSWORD_HASH,
      roles: ['CASHIER'],
      active: true,
    },
    {
      id: 3,
      name: 'Sari Dapur',
      email: 'dapur@warungku.com',
      passwordHash: TEST_PASSWORD_HASH,
      roles: ['KITCHEN'],
      active: true,
    },
    {
      id: 4,
      name: 'Staf Nonaktif',
      email: 'nonaktif@warungku.com',
      passwordHash: TEST_PASSWORD_HASH,
      roles: ['CASHIER'],
      active: false,
    },
  ];
}

export function createMenuSeeds(): MenuItemSeed[] {
  return [
    {
      name: 'Nasi Goreng Spesial',
      price: 25000,
      description: 'Dengan telor dan ayam',
      photoUrl: null,
      soldOut: false,
    },
    {
      name: 'Es Teh Manis',
      price: 5000,
      description: null,
      photoUrl: null,
      soldOut: true,
    },
  ];
}

export interface TestContext {
  app: Express;
  staffRepository: InMemoryStaffRepository;
  menuRepository: InMemoryMenuItemRepository;
  orderRepository: InMemoryOrderRepository;
  orderEvents: OrderEventBus;
}

export interface TestContextOptions {
  product?: string;
  staff?: StaffRecord[];
  menuSeeds?: MenuItemSeed[];
  allowedOrigins?: string[] | '*';
  /** Jam yang dapat diatur untuk menguji reset kode harian. */
  now?: () => Date;
}

export function createTestContext(options: TestContextOptions = {}): TestContext {
  const { config } = loadConfig(options.product ?? 'p2-kafe-dinein');
  const staffRepository = new InMemoryStaffRepository(options.staff ?? createStaffFixtures());
  const menuRepository = new InMemoryMenuItemRepository(options.menuSeeds ?? createMenuSeeds());
  const orderRepository = new InMemoryOrderRepository(options.now);
  const orderEvents = new OrderEventBus();
  const app = createApp({
    config,
    repositories: {
      staff: staffRepository,
      menuItems: menuRepository,
      orders: orderRepository,
    },
    orderEvents,
    ...(options.allowedOrigins !== undefined ? { allowedOrigins: options.allowedOrigins } : {}),
  });
  return { app, staffRepository, menuRepository, orderRepository, orderEvents };
}

export async function loginAs(
  app: Express,
  email: string,
  password: string = TEST_PASSWORD,
): Promise<string> {
  const response = await request(app).post('/api/auth/login').send({ email, password });
  if (response.status !== 200) {
    throw new Error(`Login pengujian gagal (${response.status}): ${JSON.stringify(response.body)}`);
  }
  return (response.body as { token: string }).token;
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}
