import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../lib/prisma.js';
import { isRole } from './roles.js';
import type { StaffRecord, StaffRepository } from './staff.repository.js';

export class PrismaStaffRepository implements StaffRepository {
  constructor(private readonly client: PrismaClient = defaultPrisma) {}

  async findByEmail(email: string): Promise<StaffRecord | null> {
    const staff = await this.client.staff.findUnique({ where: { email } });
    if (!staff) {
      return null;
    }
    return {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      passwordHash: staff.passwordHash,
      roles: staff.roles.filter(isRole),
      active: staff.active,
    };
  }
}
