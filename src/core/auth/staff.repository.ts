import type { Role } from './roles.js';

export interface StaffRecord {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  roles: Role[];
  active: boolean;
}

export interface StaffRepository {
  /** Mencari staf berdasarkan email yang sudah dinormalisasi (huruf kecil). */
  findByEmail(email: string): Promise<StaffRecord | null>;
}
