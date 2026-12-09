import { jsonPathPatternMatches } from './json-utils';
import { RUNTIME_ONLY_PATHS } from './ignore-presets';
import type { ComparisonRow } from './types';

export type ConfigurationPatch = {
  operation: 'add' | 'remove' | 'replace';
  path: string;
  value?: unknown;
  previousValue?: unknown;
};

export function isRuntimeOnlyPath(path: string) {
  return RUNTIME_ONLY_PATHS.some((pattern) => jsonPathPatternMatches(pattern, path));
}

export function extractConfigurationPatch(rows: ComparisonRow[]): ConfigurationPatch[] {
  return rows.flatMap((row) => {
    if (
      row.differenceType === 'Matched'
      || isRuntimeOnlyPath(row.path)
      || isRuntimeOnlyPath(row.sourcePath)
      || isRuntimeOnlyPath(row.referencePath)
      || Boolean(row.logicalPath && isRuntimeOnlyPath(row.logicalPath))
    ) {
      return [];
    }
    const operation = row.differenceType === 'Added'
      ? 'add'
      : row.differenceType === 'Removed'
        ? 'remove'
        : 'replace';
    return [{
      operation,
      path: row.sourcePath,
      value: row.sourcePresent ? row.sourceValue : undefined,
      previousValue: row.referencePresent ? row.referenceValue : undefined,
    }];
  });
}

