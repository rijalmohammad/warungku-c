import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type Role } from '@prisma/client';

const prisma = new PrismaClient();

const DEFAULT_SEED_PASSWORD = 'warungku123';
const PASSWORD_SALT_ROUNDS = 10;

interface StaffSeed {
  name: string;
  email: string;
  roles: Role[];
}

const STAFF_SEEDS: StaffSeed[] = [
  { name: 'Pemilik WarungKu', email: 'owner@warungku.com', roles: ['OWNER'] },
  { name: 'Budi Kasir', email: 'kasir@warungku.com', roles: ['CASHIER'] },
  { name: 'Sari Dapur', email: 'dapur@warungku.com', roles: ['KITCHEN'] },
];

async function main(): Promise<void> {
  const seedPassword = process.env['SEED_PASSWORD'] ?? DEFAULT_SEED_PASSWORD;
  const passwordHash = await bcrypt.hash(seedPassword, PASSWORD_SALT_ROUNDS);

  const outletCount = await prisma.outlet.count();
  if (outletCount === 0) {
    await prisma.outlet.create({
      data: {
        name: 'Kafe Bahagia',
        address: 'Jl. Merdeka No. 10, Jakarta',
        phone: '0215550123',
      },
    });
  }

  for (const seed of STAFF_SEEDS) {
    await prisma.staff.upsert({
      where: { email: seed.email },
      update: {
        name: seed.name,
        roles: seed.roles,
        passwordHash,
        active: true,
      },
      create: {
        name: seed.name,
        email: seed.email,
        roles: seed.roles,
        passwordHash,
        active: true,
      },
    });
  }

  console.log('[WarungKu] Seed selesai. Akun demo (kata sandi: %s):', seedPassword);
  for (const seed of STAFF_SEEDS) {
    console.log(`  - ${seed.email} (${seed.roles.join(', ')})`);
  }
}

main()
  .catch((error: unknown) => {
    console.error('[WarungKu] Seed gagal:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
