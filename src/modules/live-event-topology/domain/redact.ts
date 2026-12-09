const credentialPattern = /\b(password|passwd|credential|secret|token|api[_ -]?key)\s*[:=]\s*[^\s,;]+/gi;

export function redactCredentialLikeText(value: unknown): string {
  return String(value ?? '').replace(credentialPattern, '$1=[REDACTED]');
}

export function isDiscardableAllocationValue(value: string): boolean {
  return /^(?:true|false|x)$/i.test(value.trim());
}
