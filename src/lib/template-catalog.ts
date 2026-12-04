export type TemplateValidationStatus = 'valid' | 'invalid';

export type TemplateCatalogEntry = {
  filename: string;
  displayName: string;
  enabled: boolean;
  displayOrder: number;
  fileSize: number;
  contentHash: string;
  jobCount: number;
  detectedCodecs: string[];
  validationStatus: TemplateValidationStatus;
  validationMessage?: string;
  configuratorCompatible: boolean;
  templateRevision: number;
};

export type TemplateCatalogDocument = {
  templates: string[];
  configuratorTemplates: string[];
  entries: TemplateCatalogEntry[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCatalogEntry(value: unknown): value is TemplateCatalogEntry {
  if (!isRecord(value)) return false;
  return (
    typeof value.filename === 'string' &&
    typeof value.displayName === 'string' &&
    typeof value.enabled === 'boolean' &&
    typeof value.displayOrder === 'number' &&
    typeof value.fileSize === 'number' &&
    typeof value.contentHash === 'string' &&
    typeof value.jobCount === 'number' &&
    Array.isArray(value.detectedCodecs) &&
    value.detectedCodecs.every((codec) => typeof codec === 'string') &&
    (value.validationStatus === 'valid' || value.validationStatus === 'invalid') &&
    (value.validationMessage === undefined || typeof value.validationMessage === 'string') &&
    typeof value.configuratorCompatible === 'boolean' &&
    typeof value.templateRevision === 'number'
  );
}

export function parseTemplateCatalog(value: unknown): TemplateCatalogDocument {
  if (
    !isRecord(value) ||
    !Array.isArray(value.templates) ||
    !value.templates.every((filename) => typeof filename === 'string') ||
    !Array.isArray(value.configuratorTemplates) ||
    !value.configuratorTemplates.every((filename) => typeof filename === 'string') ||
    !Array.isArray(value.entries) ||
    !value.entries.every(isCatalogEntry)
  ) {
    throw new Error('The template catalog is invalid or has not been synchronized.');
  }
  return value as TemplateCatalogDocument;
}

export function getAvailableTemplateEntries(
  catalog: TemplateCatalogDocument,
): TemplateCatalogEntry[] {
  return catalog.entries
    .filter((entry) => entry.enabled && entry.validationStatus === 'valid')
    .sort((left, right) => left.displayOrder - right.displayOrder || compareNames(left.filename, right.filename));
}

export function getConfiguratorTemplateEntries(
  catalog: TemplateCatalogDocument,
): TemplateCatalogEntry[] {
  return getAvailableTemplateEntries(catalog).filter((entry) => entry.configuratorCompatible);
}

function compareNames(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
