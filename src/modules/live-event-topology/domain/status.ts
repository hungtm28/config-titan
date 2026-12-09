export const rotationDefaults = {
  intervalMs: 10_000,
  minimumIntervalMs: 1_000,
} as const;

export const healthRank = {
  healthy: 0,
  unknown: 1,
  warning: 2,
  critical: 3,
  offline: 4,
} as const;

export const alarmSeverityRank = {
  info: 0,
  warning: 1,
  critical: 2,
} as const;
