import type { JsonValue } from './types';

export const MAX_JSON_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_JSON_DEPTH = 128;
export const MAX_JSON_NODES = 200_000;

export type JsonInputErrorCode =
  | 'file-too-large'
  | 'invalid-json'
  | 'json-too-deep'
  | 'json-too-complex';

export class JsonInputError extends Error {
  constructor(
    message: string,
    public readonly code: JsonInputErrorCode,
  ) {
    super(message);
    this.name = 'JsonInputError';
  }
}

export function parseJsonDocument(content: string): JsonValue {
  if (new Blob([content]).size > MAX_JSON_FILE_BYTES) {
    throw new JsonInputError(
      `Each JSON input must be no larger than ${formatFileSize(MAX_JSON_FILE_BYTES)}.`,
      'file-too-large',
    );
  }

  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new JsonInputError('The selected file does not contain valid JSON.', 'invalid-json');
  }

  assertJsonLimits(value);
  return value as JsonValue;
}

export function assertJsonLimits(value: unknown): asserts value is JsonValue {
  const pending: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let nodeCount = 0;

  while (pending.length > 0) {
    const current = pending.pop()!;
    nodeCount += 1;
    if (nodeCount > MAX_JSON_NODES) {
      throw new JsonInputError(
        `JSON exceeds the supported limit of ${MAX_JSON_NODES.toLocaleString()} values.`,
        'json-too-complex',
      );
    }
    if (current.depth > MAX_JSON_DEPTH) {
      throw new JsonInputError(
        `JSON nesting cannot exceed ${MAX_JSON_DEPTH} levels.`,
        'json-too-deep',
      );
    }

    if (Array.isArray(current.value)) {
      for (const child of current.value) {
        pending.push({ value: child, depth: current.depth + 1 });
      }
    } else if (isJsonObject(current.value)) {
      for (const child of Object.values(current.value)) {
        pending.push({ value: child, depth: current.depth + 1 });
      }
    } else if (
      current.value !== null &&
      typeof current.value !== 'string' &&
      typeof current.value !== 'number' &&
      typeof current.value !== 'boolean'
    ) {
      throw new JsonInputError('The selected file contains a non-JSON value.', 'invalid-json');
    }
  }
}

export function isJsonObject(value: unknown): value is { [key: string]: JsonValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function getJsonValueType(value: JsonValue | undefined, present = true): string {
  if (!present) return 'missing';
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return typeof value;
}

export function formatJsonValue(value: JsonValue | undefined, present: boolean): string {
  if (!present) return 'undefined (missing)';
  return JSON.stringify(value, null, 2) ?? 'undefined';
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

export function appendPropertyPath(path: string, key: string): string {
  if (/^[A-Za-z_$][\w$]*$/.test(key)) return `${path}.${key}`;
  return `${path}[${JSON.stringify(key)}]`;
}

export function appendArrayPath(path: string, index: number): string {
  return `${path}[${index}]`;
}

export function getPathDepth(path: string): number {
  return (path.match(/\.|\[/g) ?? []).length;
}

export function getParameterName(path: string): string {
  if (path === '$') return '$';
  const bracketProperty = path.match(/\["((?:\\.|[^"])*)"\]$/);
  if (bracketProperty) {
    try {
      return JSON.parse(`"${bracketProperty[1]}"`) as string;
    } catch {
      return bracketProperty[1];
    }
  }
  const arrayIndex = path.match(/\[(\d+)\]$/);
  if (arrayIndex) return `[${arrayIndex[1]}]`;
  return path.slice(path.lastIndexOf('.') + 1);
}

export function validateExactIgnorePath(path: string): string {
  const normalized = path.trim();
  if (!normalized.startsWith('$')) {
    throw new Error('An exact JSON Path must start with $.');
  }
  if (normalized.includes('*')) {
    throw new Error('Wildcard ignore rules are not supported; enter one exact JSON Path.');
  }
  return normalized;
}
