// Single source of truth for the Configurator option lists, shared by ConfiguratorForm and
// Batch Configuration. Values and order must not change without owner approval. This module
// is bundled into the client, so it must never contain IP Mapping or multicast data.
import type { ConfiguratorValues } from './definitions';

export type ConfiguratorOption = { value: string; label: string };

export const SITE_OPTIONS: ConfiguratorOption[] = [
  { value: 'HN', label: 'HN' },
  { value: 'HCM', label: 'HCM' },
];

export const IP_TYPE_OPTIONS: ConfiguratorOption[] = [
  { value: 'DRM', label: 'DRM' },
  { value: 'NonDRM', label: 'Non-DRM' },
];

const toOptions = (values: string[]): ConfiguratorOption[] =>
  values.map((value) => ({ value, label: value }));

export const IP_OUTPUT_NON_DRM_OPTIONS = toOptions([
  '17', '18', '48', '49', '50', '51', '52', '53', '54', '55', '56', '57', '58', '59', '203', '204',
]);

export const IP_OUTPUT_DRM_OPTIONS = toOptions([
  '27', '28', '30', '31', '32', '33', '34', '35', '37', '38',
  '100', '101', '5', '6', '73', '76', '77',
]);

export const LOGO_OPTIONS: ConfiguratorOption[] = [
  { value: 'Fplay_TT_EPL.png', label: 'Fplay_TT_EPL.png' },
  { value: 'Fplay_TTDQ.png', label: 'Fplay_TTDQ.png' },
  { value: 'Fplay_TT.png', label: 'Fplay_TT.png' },
];

export const LOGO_POSITION_OPTIONS: ConfiguratorOption[] = [
  { value: 'top-right', label: 'Top Right' },
  { value: 'bottom-right', label: 'Bottom Right' },
  { value: 'top-left', label: 'Top Left' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'epl', label: 'EPL' },
];

export const SITE_VALUES = SITE_OPTIONS.map((option) => option.value);
export const IP_TYPE_VALUES = IP_TYPE_OPTIONS.map((option) => option.value);
export const LOGO_VALUES = LOGO_OPTIONS.map((option) => option.value);
export const LOGO_POSITION_VALUES = LOGO_POSITION_OPTIONS.map((option) => option.value);

export function getIpOutputOptions(ipType: string): ConfiguratorOption[] {
  if (ipType === 'DRM') return IP_OUTPUT_DRM_OPTIONS;
  if (ipType === 'NonDRM') return IP_OUTPUT_NON_DRM_OPTIONS;
  return [];
}

export function getIpOutputValues(ipType: string): string[] {
  return getIpOutputOptions(ipType).map((option) => option.value);
}

/** Download file name of one Configurator result; also used for every Batch file. */
export function buildConfiguratorFilename(
  values: Pick<ConfiguratorValues, 'template' | 'site' | 'ipOutput'>,
): string {
  const templateNameWithoutExt = values.template.replace(/\.JSON/i, '');
  const eplPrefix = values.template.toUpperCase().startsWith('EPL_') ? 'EPL_' : '';
  return `${eplPrefix}${values.site}_${templateNameWithoutExt}_${values.ipOutput}.json`;
}
