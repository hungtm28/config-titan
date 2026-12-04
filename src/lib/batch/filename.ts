export function isSafeBatchFilename(filename: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._ ()-]{0,200}$/.test(filename) && !filename.includes('..');
}
