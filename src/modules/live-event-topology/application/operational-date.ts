export function operationalDateAt(localDate: string, localTime: string, cutoff: string) {
  if (localTime >= cutoff) return localDate;
  return new Date(Date.parse(`${localDate}T12:00:00+07:00`) - 86_400_000).toISOString().slice(0, 10);
}
