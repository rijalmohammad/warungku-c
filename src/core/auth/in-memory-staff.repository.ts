import type { StaffRecord, StaffRepository } from './staff.repository.js';

/** Implementasi repositori staf di memori untuk pengujian. */
export class InMemoryStaffRepository implements StaffRepository {
  private readonly staff: StaffRecord[];

  constructor(staff: StaffRecord[] = []) {
    this.staff = staff.map((record) => ({ ...record, roles: [...record.roles] }));
  }

  async findByEmail(email: string): Promise<StaffRecord | null> {
    return this.staff.find((record) => record.email === email) ?? null;
  }
}
