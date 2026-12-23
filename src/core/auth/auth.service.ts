import { HttpError } from '../../lib/http-error.js';
import { verifyPassword } from './password.js';
import type { Role } from './roles.js';
import type { StaffRepository } from './staff.repository.js';
import { issueToken, type SessionStaff } from './token.js';

export interface PublicStaff {
  id: number;
  name: string;
  email: string;
  roles: Role[];
}

export interface LoginResult {
  token: string;
  staff: PublicStaff;
}

export class AuthService {
  constructor(private readonly staffRepository: StaffRepository) {}

  async login(emailInput: string, password: string): Promise<LoginResult> {
    const email = emailInput.trim().toLowerCase();
    const record = await this.staffRepository.findByEmail(email);
    if (!record || !record.active) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email atau kata sandi salah.');
    }

    const passwordValid = await verifyPassword(password, record.passwordHash);
    if (!passwordValid) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email atau kata sandi salah.');
    }

    const staff: PublicStaff = {
      id: record.id,
      name: record.name,
      email: record.email,
      roles: [...record.roles],
    };
    const sessionStaff: SessionStaff = staff;
    return { token: issueToken(sessionStaff), staff };
  }
}
