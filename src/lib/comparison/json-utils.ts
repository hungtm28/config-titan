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
  return validateIgnorePath(path, false);
}

export function validateIgnorePath(path: string, allowWildcard: boolean): string {
  const normalized = path.trim();
  tokenizeJsonPath(normalized, allowWildcard);
  return normalized;
}

type JsonPathToken =
  | { kind: 'property'; value: string }
  | { kind: 'index'; value: number }
  | { kind: 'wildcard' };

function tokenizeJsonPath(path: string, allowWildcard: boolean): JsonPathToken[] {
  if (!path.startsWith('$')) throw new Error('A JSON Path must start with $.');
  const tokens: JsonPathToken[] = [];
  let position = 1;

  while (position < path.length) {
    if (path[position] === '.') {
      const match = path.slice(position + 1).match(/^[A-Za-z_$][\w$]*/);
      if (!match) throw new Error('A JSON Path contains an invalid property token.');
      tokens.push({ kind: 'property', value: match[0] });
      position += match[0].length + 1;
      continue;
    }

    if (path[position] !== '[') throw new Error('A JSON Path contains an invalid token.');
    if (path.startsWith('[*]', position)) {
      if (!allowWildcard) throw new Error('Wildcard tokens are only allowed in wildcard ignore rules.');
      tokens.push({ kind: 'wildcard' });
      position += 3;
      continue;
    }

    if (path[position + 1] === '"') {
      let end = position + 2;
      let escaped = false;
      for (; end < path.length; end += 1) {
        const character = path[end];
        if (escaped) {
          escaped = false;
        } else if (character === '\\') {
          escaped = true;
        } else if (character === '"') {
          break;
        }
      }
      if (end >= path.length || path[end + 1] !== ']') {
        throw new Error('A JSON Path contains an invalid quoted property token.');
      }
      let property: unknown;
      try {
        property = JSON.parse(path.slice(position + 1, end + 1));
      } catch {
        throw new Error('A JSON Path contains an invalid quoted property token.');
      }
      if (typeof property !== 'string') {
        throw new Error('A JSON Path property token must be a string.');
      }
      tokens.push({ kind: 'property', value: property });
      position = end + 2;
      continue;
    }

    const indexMatch = path.slice(position).match(/^\[(\d+)\]/);
    if (!indexMatch) throw new Error('A JSON Path contains an invalid array index.');
    const index = Number(indexMatch[1]);
    if (!Number.isSafeInteger(index)) throw new Error('A JSON Path array index is out of range.');
    tokens.push({ kind: 'index', value: index });
    position += indexMatch[0].length;
  }

  return tokens;
}

function pathTokensMatch(pattern: JsonPathToken[], path: JsonPathToken[]): boolean {
  let patternOffset = 0;
  let pathOffset = 0;

  if (
    pattern[0]?.kind === 'wildcard' &&
    path[0]?.kind !== 'index'
  ) {
    patternOffset = 1;
  }

  if (pattern.length - patternOffset > path.length - pathOffset) return false;
  while (patternOffset < pattern.length) {
    const expected = pattern[patternOffset];
    const actual = path[pathOffset];
    if (
      expected.kind !== 'wildcard' &&
      (expected.kind !== actual.kind || expected.value !== actual.value)
    ) {
      return false;
    }
    if (expected.kind === 'wildcard' && actual.kind !== 'index') return false;
    patternOffset += 1;
    pathOffset += 1;
  }
  return true;
}

export function jsonPathPatternMatches(pattern: string, path: string): boolean {
  const patternTokens = tokenizeJsonPath(pattern, true);
  const pathTokens = tokenizeJsonPath(path, false);
  return pathTokensMatch(patternTokens, pathTokens);
}

export function wildcardArrayIndexes(path: string): string {
  const tokens = tokenizeJsonPath(path, false);
  return tokens.reduce((result, token) => {
    if (token.kind === 'property') return appendPropertyPath(result, token.value);
    if (token.kind === 'index') return `${result}[*]`;
    return result;
  }, '$');
}
