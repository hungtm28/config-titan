export function assertTitanWriteCapableRole(role: string | undefined) {
  if (!['Operator', 'Api', 'Administrator'].includes(role ?? '')) {
    throw new Error('TITAN_IMPORT_ROLE_INVALID');
  }
  return role as 'Operator' | 'Api' | 'Administrator';
}
