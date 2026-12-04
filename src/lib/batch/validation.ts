import { ConfiguratorSchema, type ConfiguratorValues } from '../definitions';
import {
  IP_TYPE_VALUES,
  LOGO_POSITION_VALUES,
  LOGO_VALUES,
  SITE_VALUES,
  buildConfiguratorFilename,
  getIpOutputValues,
} from '../configurator-options';
import {
  getConfiguratorTemplateEntries,
  type TemplateCatalogDocument,
  type TemplateCatalogEntry,
} from '../template-catalog';
import { isSafeBatchFilename } from './filename';
import type { BatchIssue, BatchRowInput } from './types';

export interface ValidationRow {
  rowId: string;
  input: ConfiguratorValues;
}

export interface ValidationContext {
  catalog: TemplateCatalogDocument;
  ipMappingRules: unknown;
}

type RuleRecord = {
  site?: string;
  site_outputs?: Record<string, unknown>;
  valueMap?: Record<string, string>;
};

type RuleGroups = Record<string, { rules?: RuleRecord[] } | undefined>;

/** Copies only known fields; anything that is not a string is left empty so the schema reports it. */
export function normalizeBatchInput(input: BatchRowInput | Record<string, unknown>): ConfiguratorValues {
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const optional = (value: unknown) => (typeof value === 'string' ? value : undefined);
  const source = (input ?? {}) as Record<string, unknown>;
  return {
    template: text(source.template),
    site: text(source.site),
    ipType: text(source.ipType),
    ipOutput: text(source.ipOutput),
    logo: optional(source.logo),
    logoPosition: optional(source.logoPosition),
  };
}

function error(
  code: BatchIssue['code'],
  message: string,
  field?: BatchIssue['field'],
): BatchIssue {
  return { severity: 'error', code, message, ...(field ? { field } : {}) };
}

function warning(
  code: BatchIssue['code'],
  message: string,
  field?: BatchIssue['field'],
  relatedRowIds?: string[],
): BatchIssue {
  return {
    severity: 'warning',
    code,
    message,
    ...(field ? { field } : {}),
    ...(relatedRowIds ? { relatedRowIds } : {}),
  };
}

export function findTemplateEntry(
  catalog: TemplateCatalogDocument,
  filename: string,
): TemplateCatalogEntry | undefined {
  return catalog.entries.find((entry) => entry.filename === filename);
}

function validateTemplate(catalog: TemplateCatalogDocument, filename: string): BatchIssue | undefined {
  const permitted = getConfiguratorTemplateEntries(catalog).some((entry) => entry.filename === filename);
  if (permitted) return undefined;

  const entry = findTemplateEntry(catalog, filename);
  if (!entry) return error('TEMPLATE_NOT_FOUND', 'Template is not in the catalog.', 'template');
  if (!entry.enabled) return error('TEMPLATE_DISABLED', 'Template is not enabled.', 'template');
  if (entry.validationStatus !== 'valid') {
    return error('TEMPLATE_INVALID', 'Template failed catalog validation.', 'template');
  }
  return error(
    'TEMPLATE_NOT_CONFIGURATOR_COMPATIBLE',
    'Template is not compatible with the Configurator.',
    'template',
  );
}

function ruleCoversSite(rule: RuleRecord, site: string): boolean {
  if (rule.site_outputs) return Boolean(rule.site_outputs[site]);
  return !rule.site || rule.site === site;
}

function validateIpMapping(values: ConfiguratorValues, rulesDocument: unknown): BatchIssue[] {
  const rules = (rulesDocument && typeof rulesDocument === 'object' ? rulesDocument : {}) as RuleGroups;
  const requiredGroups = values.ipType === 'DRM' ? ['DRM'] : ['IPTV_4K', 'IPTV', 'OTT'];
  const issues: BatchIssue[] = [];

  for (const group of requiredGroups) {
    const groupRules = rules[group]?.rules ?? [];
    if (!groupRules.some((rule) => ruleCoversSite(rule, values.site))) {
      issues.push(
        error('IP_MAPPING_MISSING', `IP mapping group ${group} has no rule for site ${values.site}.`, 'site'),
      );
    }
  }

  // Only 4K NonDRM and DRM outputs are resolved through an explicit per-output value map.
  const valueMapGroup =
    values.ipType === 'DRM' ? 'DRM' : values.template.toUpperCase().includes('4K') ? 'IPTV_4K' : undefined;
  if (valueMapGroup && issues.length === 0) {
    const siteRules = (rules[valueMapGroup]?.rules ?? []).filter((rule) => ruleCoversSite(rule, values.site));
    const mapped = siteRules.some((rule) => rule.valueMap && values.ipOutput in rule.valueMap);
    if (!mapped) {
      issues.push(
        error(
          'IP_OUTPUT_NOT_IN_VALUE_MAP',
          `IP output ${values.ipOutput} has no entry in the ${valueMapGroup} mapping for site ${values.site}.`,
          'ipOutput',
        ),
      );
    }
  }

  return issues;
}

function validateRow(row: ValidationRow, context: ValidationContext): BatchIssue[] {
  const values = row.input;
  const issues: BatchIssue[] = [];

  const parsed = ConfiguratorSchema.safeParse(values);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof ConfiguratorValues | undefined;
      issues.push(error('FIELD_INVALID', issue.message, field));
    }
  }

  if (values.template) {
    const templateIssue = validateTemplate(context.catalog, values.template);
    if (templateIssue) issues.push(templateIssue);
  }

  const siteValid = SITE_VALUES.includes(values.site);
  if (values.site && !siteValid) {
    issues.push(error('SITE_INVALID', `Site must be one of: ${SITE_VALUES.join(', ')}.`, 'site'));
  }

  const ipTypeValid = IP_TYPE_VALUES.includes(values.ipType);
  if (values.ipType && !ipTypeValid) {
    issues.push(error('IP_TYPE_INVALID', `IP Type must be one of: ${IP_TYPE_VALUES.join(', ')}.`, 'ipType'));
  }

  const ipOutputValid = ipTypeValid && getIpOutputValues(values.ipType).includes(values.ipOutput);
  if (ipTypeValid && values.ipOutput && !ipOutputValid) {
    issues.push(error('IP_OUTPUT_NOT_ALLOWED', `IP Output is not available for IP Type ${values.ipType}.`, 'ipOutput'));
  }

  if (values.logo && !LOGO_VALUES.includes(values.logo)) {
    issues.push(error('LOGO_INVALID', 'Logo is not one of the Configurator logos.', 'logo'));
  }
  if (values.logoPosition && !LOGO_POSITION_VALUES.includes(values.logoPosition)) {
    issues.push(error('LOGO_POSITION_INVALID', 'Logo Position is not one of the Configurator positions.', 'logoPosition'));
  }
  if (values.logoPosition && !values.logo) {
    issues.push(warning('LOGO_POSITION_WITHOUT_LOGO', 'Logo Position is ignored when no Logo is selected.', 'logoPosition'));
  }

  if (siteValid && ipTypeValid && ipOutputValid && values.template) {
    issues.push(...validateIpMapping(values, context.ipMappingRules));
  }

  if (values.template && siteValid && values.ipOutput && !isSafeBatchFilename(buildConfiguratorFilename(values))) {
    issues.push(error('FILENAME_UNSAFE', 'The generated filename contains unsupported characters.', 'template'));
  }

  return issues;
}

/**
 * Pre-generation validation for a whole batch. Returns one issue list per row (same order).
 * Errors block generation; warnings never do. Inputs are never modified.
 */
export function validateBatchRows(rows: ValidationRow[], context: ValidationContext): BatchIssue[][] {
  const issues = rows.map((row) => validateRow(row, context));

  const byRowId = new Map<string, number[]>();
  rows.forEach((row, index) => byRowId.set(row.rowId, [...(byRowId.get(row.rowId) ?? []), index]));
  for (const indexes of byRowId.values()) {
    if (indexes.length < 2) continue;
    for (const index of indexes) {
      issues[index].push(error('DUPLICATE_ROW_ID', 'Row id is used by more than one row.'));
    }
  }

  const byFilename = new Map<string, number[]>();
  rows.forEach((row, index) => {
    if (!row.input.template || !row.input.site || !row.input.ipOutput) return;
    const key = buildConfiguratorFilename(row.input).toLowerCase();
    byFilename.set(key, [...(byFilename.get(key) ?? []), index]);
  });
  for (const indexes of byFilename.values()) {
    if (indexes.length < 2) continue;
    for (const index of indexes) {
      const related = indexes.filter((other) => other !== index).map((other) => rows[other].rowId);
      issues[index].push({
        severity: 'error',
        code: 'FILENAME_DUPLICATE',
        message: 'Another row would generate the same filename.',
        relatedRowIds: related,
      });
    }
  }

  // Same site and IP output on different templates usually share multicast addresses; warn only.
  const byNetworkKey = new Map<string, number[]>();
  rows.forEach((row, index) => {
    const { site, ipType, ipOutput } = row.input;
    if (!site || !ipType || !ipOutput) return;
    const key = `${site}|${ipType}|${ipOutput}`;
    byNetworkKey.set(key, [...(byNetworkKey.get(key) ?? []), index]);
  });
  for (const indexes of byNetworkKey.values()) {
    for (const index of indexes) {
      const related = indexes
        .filter((other) => other !== index && rows[other].input.template !== rows[index].input.template)
        .map((other) => rows[other].rowId);
      if (related.length === 0) continue;
      issues[index].push(
        warning(
          'SAME_SITE_IP_OUTPUT',
          'Another row with a different template uses the same site, IP Type and IP Output; outputs may share multicast addresses. Confirm they belong to different network domains.',
          'ipOutput',
          related,
        ),
      );
    }
  }

  return issues;
}
