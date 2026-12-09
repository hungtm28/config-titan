import type { ValidationResponseShape } from './preflight-diagnostics';

export type ValidationResponseProfile = {
  versions: ReadonlySet<string>;
  approvedPairs: ReadonlySet<string>;
};

export function parseValidationResponseProfiles(
  value = process.env.HEADEND_TITAN_VALIDATION_200_PROFILES ?? '',
): ValidationResponseProfile {
  const profiles = new Map<string, ValidationResponseShape>();
  for (const entry of value.split(',').map((item) => item.trim()).filter(Boolean)) {
    const separator = entry.lastIndexOf(':');
    if (separator < 1) throw new Error('TITAN_VALIDATION_200_PROFILE_INVALID');
    const version = entry.slice(0, separator).trim();
    const shape = entry.slice(separator + 1).trim() as ValidationResponseShape;
    if (
      !version
      || ![
        'empty-json-array',
        'empty-json-object',
      ].includes(shape)
    ) {
      throw new Error('TITAN_VALIDATION_200_PROFILE_INVALID');
    }
    if (profiles.has(version)) throw new Error('TITAN_VALIDATION_200_PROFILE_DUPLICATE');
    profiles.set(version, shape);
  }
  return {
    versions: new Set(profiles.keys()),
    approvedPairs: new Set([...profiles].map(([version, shape]) => `${version}:${shape}`)),
  };
}

export function versionAllowsValidationShape(
  profile: ValidationResponseProfile,
  version: string,
  shape: ValidationResponseShape,
) {
  return profile.approvedPairs.has(`${version}:${shape}`);
}
