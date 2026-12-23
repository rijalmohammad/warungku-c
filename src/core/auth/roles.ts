/** Peran staf yang didukung RBAC (FR-USR-02). */
export const ROLES = ['OWNER', 'CASHIER', 'KITCHEN'] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}
