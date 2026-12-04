export function escapeCsvCell(value: string): string {
  const safeValue = /^[\u0000-\u0020\u00a0\ufeff]*[=+\-@]/.test(value)
    ? `'${value}`
    : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}
