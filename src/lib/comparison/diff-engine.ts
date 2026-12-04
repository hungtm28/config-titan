import {
  appendArrayPath,
  appendPropertyPath,
  getJsonValueType,
  getParameterName,
  isJsonObject,
  jsonPathPatternMatches,
  validateIgnorePath,
} from './json-utils';
import type {
  ComparisonResult,
  ComparisonRow,
  ComparisonSummary,
  DifferenceType,
  JsonValue,
} from './types';

const EMPTY_SUMMARY: ComparisonSummary = {
  totalCompared: 0,
  Matched: 0,
  Modified: 0,
  Added: 0,
  Removed: 0,
  'Type Changed': 0,
};

export function summarizeComparisonRows(rows: ComparisonRow[]): ComparisonSummary {
  const summary = { ...EMPTY_SUMMARY };
  for (const row of rows) summary[row.differenceType] += 1;
  summary.totalCompared = rows.length;
  return summary;
}

export function compareJson(
  source: JsonValue,
  reference: JsonValue,
  ignoredPaths: string[] = [],
): ComparisonResult {
  return compareJsonWithPathBases(source, reference, ignoredPaths);
}

export function compareJsonWithPathBases(
  source: JsonValue,
  reference: JsonValue,
  ignoredPaths: string[] = [],
  sourceBasePath = '$',
  referenceBasePath = '$',
  rowContext?: {
    jobId: string;
    jobIdentifier: string;
    sourceJob: string;
    referenceJob: string;
    codec: string;
  },
): ComparisonResult {
  const rows: ComparisonRow[] = [];

  const addRow = (
    logicalPath: string,
    sourcePath: string,
    referencePath: string,
    sourcePresent: boolean,
    sourceValue: JsonValue | undefined,
    referencePresent: boolean,
    referenceValue: JsonValue | undefined,
    differenceType: DifferenceType,
  ) => {
    const sourceType = getJsonValueType(sourceValue, sourcePresent);
    const referenceType = getJsonValueType(referenceValue, referencePresent);
    const path = rowContext ? sourcePath : logicalPath;
    rows.push({
      id: rowContext ? `${rowContext.jobId}:${logicalPath}` : path,
      path,
      logicalPath,
      sourcePath,
      referencePath,
      parameterName: getParameterName(path),
      sourcePresent,
      sourceValue,
      referencePresent,
      referenceValue,
      differenceType,
      valueType: sourceType === referenceType ? sourceType : `${sourceType} → ${referenceType}`,
      ...rowContext,
    });
  };

  const compareNode = (
    logicalPath: string,
    sourcePath: string,
    referencePath: string,
    sourcePresent: boolean,
    sourceValue: JsonValue | undefined,
    referencePresent: boolean,
    referenceValue: JsonValue | undefined,
  ) => {
    if (!sourcePresent) {
      addRow(logicalPath, sourcePath, referencePath, false, undefined, true, referenceValue, 'Added');
      return;
    }
    if (!referencePresent) {
      addRow(logicalPath, sourcePath, referencePath, true, sourceValue, false, undefined, 'Removed');
      return;
    }

    const sourceArray = Array.isArray(sourceValue);
    const referenceArray = Array.isArray(referenceValue);
    const sourceObject = isJsonObject(sourceValue);
    const referenceObject = isJsonObject(referenceValue);
    const sourceType = getJsonValueType(sourceValue);
    const referenceType = getJsonValueType(referenceValue);

    if (sourceType !== referenceType) {
      addRow(logicalPath, sourcePath, referencePath, true, sourceValue, true, referenceValue, 'Type Changed');
      return;
    }

    if (sourceArray && referenceArray) {
      if (sourceValue.length === 0 && referenceValue.length === 0) {
        addRow(logicalPath, sourcePath, referencePath, true, sourceValue, true, referenceValue, 'Matched');
        return;
      }
      const length = Math.max(sourceValue.length, referenceValue.length);
      for (let index = 0; index < length; index += 1) {
        compareNode(
          appendArrayPath(logicalPath, index),
          appendArrayPath(sourcePath, index),
          appendArrayPath(referencePath, index),
          index < sourceValue.length,
          sourceValue[index],
          index < referenceValue.length,
          referenceValue[index],
        );
      }
      return;
    }

    if (sourceObject && referenceObject) {
      const keys = [...new Set([...Object.keys(sourceValue), ...Object.keys(referenceValue)])].sort();
      if (keys.length === 0) {
        addRow(logicalPath, sourcePath, referencePath, true, sourceValue, true, referenceValue, 'Matched');
        return;
      }
      for (const key of keys) {
        compareNode(
          appendPropertyPath(logicalPath, key),
          appendPropertyPath(sourcePath, key),
          appendPropertyPath(referencePath, key),
          Object.prototype.hasOwnProperty.call(sourceValue, key),
          sourceValue[key],
          Object.prototype.hasOwnProperty.call(referenceValue, key),
          referenceValue[key],
        );
      }
      return;
    }

    const isEqual = sourceValue === referenceValue;
    addRow(
      logicalPath,
      sourcePath,
      referencePath,
      true,
      sourceValue,
      true,
      referenceValue,
      isEqual ? 'Matched' : 'Modified',
    );
  };

  compareNode('$', sourceBasePath, referenceBasePath, true, source, true, reference);
  return applyIgnoreRules({
    rows,
    ignoredRows: [],
    summary: summarizeComparisonRows(rows),
    ignoredValueCount: 0,
  }, ignoredPaths);
}

function collectTerminalPaths(
  value: JsonValue | undefined,
  present: boolean,
  path: string,
  output: Set<string>,
): void {
  if (!present) return;
  if (Array.isArray(value)) {
    if (value.length === 0) output.add(path);
    value.forEach((item, index) =>
      collectTerminalPaths(item, true, appendArrayPath(path, index), output),
    );
    return;
  }
  if (isJsonObject(value)) {
    const keys = Object.keys(value);
    if (keys.length === 0) output.add(path);
    keys.forEach((key) =>
      collectTerminalPaths(value[key], true, appendPropertyPath(path, key), output),
    );
    return;
  }
  output.add(path);
}

export function applyIgnoreRules(
  comparison: ComparisonResult,
  ignoredPaths: string[],
): ComparisonResult {
  const rules = [...new Set(ignoredPaths.map((path) => validateIgnorePath(path, true)))];
  const ignoredRows: ComparisonRow[] = [];
  const rows: ComparisonRow[] = [];
  let ignoredValueCount = 0;

  for (const row of comparison.rows) {
    const matchedRules = rules.filter((rule) =>
      jsonPathPatternMatches(rule, row.path) ||
      Boolean(row.logicalPath && jsonPathPatternMatches(rule, row.logicalPath)) ||
      jsonPathPatternMatches(rule, row.sourcePath) ||
      jsonPathPatternMatches(rule, row.referencePath),
    );
    if (matchedRules.length === 0) {
      rows.push(row);
      continue;
    }

    ignoredRows.push({ ...row, ignoredByRule: matchedRules });
    const terminalPaths = new Set<string>();
    collectTerminalPaths(row.sourceValue, row.sourcePresent, row.path, terminalPaths);
    collectTerminalPaths(row.referenceValue, row.referencePresent, row.path, terminalPaths);
    ignoredValueCount += terminalPaths.size;
  }

  const jobOverview = comparison.jobOverview
    ? {
      ...comparison.jobOverview,
      entries: comparison.jobOverview.entries.map((entry) =>
        entry.status === 'paired'
          ? {
            ...entry,
            summary: summarizeComparisonRows(rows.filter((row) => row.jobId === entry.id)),
          }
          : entry,
      ),
    }
    : undefined;

  return {
    ...comparison,
    rows,
    ignoredRows,
    summary: summarizeComparisonRows(rows),
    ignoredValueCount,
    ...(jobOverview ? { jobOverview } : {}),
  };
}

export function selectLegacyArrayRoot(value: JsonValue): JsonValue {
  if (!Array.isArray(value)) return value;
  if (value.length === 0) {
    throw new Error('File vs Template requires the first item of a root array.');
  }
  return value[0];
}
