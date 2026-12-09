export type IgnorePreset = {
  label: string;
  group: 'Runtime' | 'Identity' | 'Input' | 'Output' | 'Optional';
  path: string;
  defaultIgnored: boolean;
  runtimeOnly?: boolean;
};

export const IGNORE_PRESETS: readonly IgnorePreset[] = [
  { label: 'Runtime State', group: 'Runtime', path: '$[*].State', defaultIgnored: true, runtimeOnly: true },
  { label: 'Load Message', group: 'Runtime', path: '$[*].LoadMessage', defaultIgnored: true, runtimeOnly: true },
  { label: 'CPU Load', group: 'Runtime', path: '$[*].Loads', defaultIgnored: true, runtimeOnly: true },
  { label: 'Thumbnail URL', group: 'Runtime', path: '$[*].ThumbnailUrl', defaultIgnored: true, runtimeOnly: true },
  { label: 'Template UID', group: 'Identity', path: '$[*].Device.Template.UID', defaultIgnored: true, runtimeOnly: true },
  { label: 'Job UID', group: 'Identity', path: '$[*].UID', defaultIgnored: true, runtimeOnly: true },
  { label: 'Template Name', group: 'Identity', path: '$[*].Device.Template.Name', defaultIgnored: false },
  { label: 'Job Name', group: 'Identity', path: '$[*].Name', defaultIgnored: false },
  { label: 'Input URL', group: 'Input', path: '$[*].Input[*].IPInputList[*].Url', defaultIgnored: false },
  { label: 'Input Interface', group: 'Input', path: '$[*].Input[*].IPInputList[*].Interface', defaultIgnored: false },
  { label: 'Output Interface', group: 'Output', path: '$[*].Outputs[*][*].Outputs[*].Interface', defaultIgnored: false },
  { label: 'Output URL', group: 'Output', path: '$[*].Outputs[*][*].Outputs[*].Url', defaultIgnored: false },
  { label: 'Logos', group: 'Optional', path: '$[*].Logos', defaultIgnored: false },
  { label: 'Video Input PID', group: 'Optional', path: '$[*].Mapping.PidMappingList[*].VideoInputTrack[*].ID', defaultIgnored: false },
  { label: 'Audio Input PID', group: 'Optional', path: '$[*].Mapping.PidMappingList[*].AudioInputTrack[*].ID', defaultIgnored: false },
  { label: 'Advanced Audio Configuration', group: 'Optional', path: '$[*].Device.Template.GlobalConfiguration.AdvancedAudioConfiguration', defaultIgnored: false },
];

export const DEFAULT_IGNORED_PATHS = IGNORE_PRESETS
  .filter((preset) => preset.defaultIgnored)
  .map((preset) => preset.path);

export const RUNTIME_ONLY_PATHS = IGNORE_PRESETS
  .filter((preset) => preset.runtimeOnly)
  .map((preset) => preset.path);

export function resetDefaultIgnoredPaths(current: string[]): string[] {
  const presetPaths = new Set(IGNORE_PRESETS.map((preset) => preset.path));
  return [
    ...current.filter((path) => !presetPaths.has(path)),
    ...DEFAULT_IGNORED_PATHS.filter((path) => !current.includes(path)),
  ];
}

