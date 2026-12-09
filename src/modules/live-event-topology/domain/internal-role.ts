export type InternalRole = 'viewer' | 'operator' | 'admin';

const rank: Record<InternalRole, number> = { viewer: 1, operator: 2, admin: 3 };

export function canAccess(role: InternalRole | undefined, required: InternalRole) {
  return Boolean(role && rank[role] >= rank[required]);
}
