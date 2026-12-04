import type { ConfiguratorValues } from '../definitions';
import { SITE_OPTIONS, getIpOutputValues } from '../configurator-options';
import { BATCH_LIMITS } from './limits';
import type { BatchRowInput } from './types';

export type TargetSites = 'both' | 'HN' | 'HCM';

export const TARGET_SITE_OPTIONS: Array<{ value: TargetSites; label: string; sites: string[] }> = [
  { value: 'both', label: 'HN + HCM', sites: SITE_OPTIONS.map((site) => site.value) },
  { value: 'HN', label: 'HN Only', sites: ['HN'] },
  { value: 'HCM', label: 'HCM Only', sites: ['HCM'] },
];

export interface CombinationRequest {
  template: string;
  ipType: string;
  /** Empty or undefined means every IP Output of the IP Type. */
  ipOutputs?: string[];
  targetSites: TargetSites;
  logo?: string;
  logoPosition?: string;
}

export function getTargetSiteValues(targetSites: TargetSites): string[] {
  return TARGET_SITE_OPTIONS.find((option) => option.value === targetSites)?.sites ?? [];
}

/**
 * Selected IP Outputs in Configurator option order. With no selection every IP Output of the
 * type is used. Values outside the type's list are kept after the valid ones, never dropped,
 * so validation can report them.
 */
export function resolveIpOutputs(ipType: string, selected?: string[]): string[] {
  const all = getIpOutputValues(ipType);
  const unique = [...new Set(selected ?? [])];
  if (unique.length === 0) return all;
  return [...all.filter((value) => unique.includes(value)), ...unique.filter((value) => !all.includes(value))];
}

/** Template × IP Outputs × Sites, grouped by site in the order HN then HCM. */
export function buildCombinationRows(request: CombinationRequest): BatchRowInput[] {
  const outputs = resolveIpOutputs(request.ipType, request.ipOutputs);
  const common: Omit<ConfiguratorValues, 'site' | 'ipOutput'> = {
    template: request.template,
    ipType: request.ipType,
    logo: request.logo ?? '',
    logoPosition: request.logoPosition ?? '',
  };
  return getTargetSiteValues(request.targetSites).flatMap((site) =>
    outputs.map((ipOutput) => ({ rowId: `${site}-${ipOutput}`, ...common, site, ipOutput })),
  );
}

/** Splits rows into logical batches that respect the per-batch row limit; no row is dropped. */
export function splitLogicalBatches<T>(rows: T[], maxRows: number = BATCH_LIMITS.maxRowsPerBatch): T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < rows.length; start += maxRows) batches.push(rows.slice(start, start + maxRows));
  return batches;
}

export function buildZipFileName(request: Pick<CombinationRequest, 'template' | 'ipType' | 'targetSites'>): string {
  const template = request.template.replace(/\.json$/i, '').replace(/[^A-Za-z0-9._-]/g, '_');
  const suffix = request.targetSites === 'both' ? 'DualSite' : `${request.targetSites}Only`;
  return `${template}_${request.ipType}_${suffix}.zip`;
}
