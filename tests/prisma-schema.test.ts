import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const schemaPath = path.resolve(process.cwd(), 'prisma', 'schema.prisma');
const migrationPath = path.resolve(
  process.cwd(),
  'prisma',
  'migrations',
  '20260101000000_init',
  'migration.sql',
);

const schema = readFileSync(schemaPath, 'utf8');
const migration = readFileSync(migrationPath, 'utf8');

function extractModels(source: string): string[] {
  return [...source.matchAll(/^model\s+(\w+)\s*\{/gm)].map((match) => match[1] as string);
}

function extractEnums(source: string): string[] {
  return [...source.matchAll(/^enum\s+(\w+)\s*\{/gm)].map((match) => match[1] as string);
}

const CORE_MODELS = ['Outlet', 'Staff', 'MenuItem', 'Order', 'OrderItem', 'Payment'];

describe('skema Prisma — kelas domain inti', () => {
  it('mendefinisikan enam kelas domain inti', () => {
    expect(extractModels(schema).sort()).toEqual([...CORE_MODELS].sort());
  });

  it('mendefinisikan enumerasi untuk kanal, status, pembayaran, dan peran', () => {
    expect(extractEnums(schema).sort()).toEqual(['Channel', 'OrderStatus', 'PaymentMethod', 'Role'].sort());
  });

  it('memetakan relasi Order → OrderItem → MenuItem', () => {
    expect(schema).toMatch(/items\s+OrderItem\[\]/);
    expect(schema).toMatch(/menuItem\s+MenuItem\s+@relation\(fields: \[menuItemId\], references: \[id\]\)/);
    expect(schema).toMatch(/order\s+Order\s+@relation\(fields: \[orderId\], references: \[id\], onDelete: Cascade\)/);
  });

  it('memetakan relasi Order → Payment', () => {
    expect(schema).toMatch(/payments\s+Payment\[\]/);
    expect(schema).toMatch(/order\s+Order\s+@relation\(fields: \[orderId\], references: \[id\], onDelete: Cascade\)/);
  });

  it('memakai Rupiah sebagai bilangan bulat', () => {
    expect(schema).toMatch(/price\s+Int/);
    expect(schema).toMatch(/total\s+Int/);
    expect(schema).toMatch(/amount\s+Int/);
  });
});

describe('migrasi awal — kesesuaian dengan skema', () => {
  it('membuat tabel untuk setiap model', () => {
    for (const model of extractModels(schema)) {
      expect(migration).toContain(`CREATE TABLE "${model}"`);
    }
  });

  it('membuat tipe enum untuk setiap enum', () => {
    for (const enumName of extractEnums(schema)) {
      expect(migration).toContain(`CREATE TYPE "${enumName}" AS ENUM`);
    }
  });

  it('memakai foreign key dengan cascade pada OrderItem dan Payment', () => {
    expect(migration).toMatch(/ALTER TABLE "OrderItem"[\s\S]*?FOREIGN KEY \("orderId"\)/);
    expect(migration).toMatch(/ALTER TABLE "Payment"[\s\S]*?FOREIGN KEY \("orderId"\)/);
    expect(migration.match(/ON DELETE CASCADE/g)?.length).toBe(2);
  });

  it('menambahkan indeks untuk kolom pencarian utama', () => {
    expect(migration).toContain('"Order_code_idx"');
    expect(migration).toContain('"Order_status_idx"');
    expect(migration).toContain('"OrderItem_orderId_idx"');
    expect(migration).toContain('"Payment_orderId_idx"');
  });
});
