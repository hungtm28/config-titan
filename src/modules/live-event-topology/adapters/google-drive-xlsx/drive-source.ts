const driveFilePattern = /^[A-Za-z0-9_-]{10,}$/;

export function parseDriveFileId(input: string): string | undefined {
  const value = input.trim();
  if (driveFilePattern.test(value)) return value;
  try {
    const url = new URL(value);
    if (url.hostname !== 'drive.google.com' && url.hostname !== 'docs.google.com') return undefined;
    const fileMatch = url.pathname.match(/\/(?:file|spreadsheets)\/d\/([A-Za-z0-9_-]+)/);
    if (fileMatch && driveFilePattern.test(fileMatch[1])) return fileMatch[1];
    const queryId = url.searchParams.get('id');
    return queryId && driveFilePattern.test(queryId) ? queryId : undefined;
  } catch {
    return undefined;
  }
}

export function allowedDriveFileIds() {
  return new Set(
    (process.env.HEADEND_DRIVE_ALLOWED_FILE_IDS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  );
}

export function assertAllowedDriveFile(fileId: string) {
  const allowed = allowedDriveFileIds();
  if (allowed.size === 0 || !allowed.has(fileId)) {
    throw new Error('DRIVE_FILE_NOT_ALLOWED');
  }
}

export function driveConfigurationStatus() {
  const hasCredential = Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_CREDENTIALS_JSON
      || process.env.GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
  );
  return {
    configured: hasCredential && allowedDriveFileIds().size > 0,
    hasCredential,
    hasAllowlist: allowedDriveFileIds().size > 0,
  };
}
