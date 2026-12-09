import type { Alarm, EventHealth } from '../domain/models';
import { alarmSeverityRank, healthRank, rotationDefaults } from '../domain/status';

export interface RotationState {
  selectedEventId?: string;
  paused: boolean;
  pinnedEventId?: string;
  lastAdvancedAt: number;
  acknowledgedAlarmIds: ReadonlySet<string>;
}

export interface RotationDecision {
  eventId?: string;
  reason: 'pinned' | 'paused' | 'critical' | 'interval' | 'no-events';
  intervalMs: number;
}

export function rotateEvents(
  health: readonly EventHealth[],
  alarms: readonly Alarm[],
  state: RotationState,
  now: number,
  intervalMs = rotationDefaults.intervalMs,
): RotationDecision {
  const safeInterval = Math.max(intervalMs, rotationDefaults.minimumIntervalMs);
  if (state.pinnedEventId) {
    return { eventId: state.pinnedEventId, reason: 'pinned', intervalMs: safeInterval };
  }
  if (state.paused) {
    return { eventId: state.selectedEventId, reason: 'paused', intervalMs: safeInterval };
  }

  const newCritical = alarms.find((alarm) =>
    alarm.severity === 'critical'
    && !alarm.acknowledgedAt
    && !state.acknowledgedAlarmIds.has(alarm.id),
  );
  if (newCritical) {
    const targetEventId = newCritical.eventId
      ?? health.find((entry) => entry.alarmIds.includes(newCritical.id))?.eventId;
    if (targetEventId) return { eventId: targetEventId, reason: 'critical', intervalMs: safeInterval };
  }
  const newWarning = alarms.find((alarm) =>
    alarm.severity === 'warning'
    && !alarm.acknowledgedAt
    && !state.acknowledgedAlarmIds.has(alarm.id),
  );
  if (newWarning) {
    const targetEventId = newWarning.eventId
      ?? health.find((entry) => entry.alarmIds.includes(newWarning.id))?.eventId;
    if (targetEventId) return { eventId: targetEventId, reason: 'critical', intervalMs: safeInterval };
  }

  const ordered = [...health].sort((a, b) => healthRank[b.health] - healthRank[a.health] || a.eventId.localeCompare(b.eventId));
  if (ordered.length === 0) return { reason: 'no-events', intervalMs: safeInterval };
  if (now - state.lastAdvancedAt < safeInterval) {
    return { eventId: state.selectedEventId ?? ordered[0].eventId, reason: 'interval', intervalMs: safeInterval };
  }
  const currentIndex = ordered.findIndex((entry) => entry.eventId === state.selectedEventId);
  return { eventId: ordered[(currentIndex + 1) % ordered.length].eventId, reason: 'interval', intervalMs: safeInterval };
}

export function rankAlarms(alarms: readonly Alarm[]): Alarm[] {
  return [...alarms].sort((a, b) =>
    alarmSeverityRank[b.severity] - alarmSeverityRank[a.severity]
    || b.updatedAt.localeCompare(a.updatedAt),
  );
}
