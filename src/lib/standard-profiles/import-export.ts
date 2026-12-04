import { parseStandardProfileSet, type StandardProfileSet } from './types';

export const MAX_PROFILE_IMPORT_BYTES = 5 * 1024 * 1024;

export function exportStandardProfile(profile: StandardProfileSet): string {
  return JSON.stringify(parseStandardProfileSet(profile), null, 2);
}

export function importStandardProfile(content: string): StandardProfileSet {
  if (new TextEncoder().encode(content).byteLength > MAX_PROFILE_IMPORT_BYTES) {
    throw new Error('Profile import exceeds the 5 MB limit.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('Profile import is not valid JSON.');
  }
  return parseStandardProfileSet(parsed);
}
