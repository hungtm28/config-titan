export function sameOriginMutation(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const requestHost = request.headers.get('host') || request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    return new URL(origin).host === (requestHost || new URL(request.url).host);
  } catch {
    return false;
  }
}
