import type { WorkspaceStateDocument } from '../domain/models';

export const WORKSPACE_TIME_ZONE = 'Asia/Ho_Chi_Minh';
export const WORKSPACE_CUTOFF = '05:00';

export function operationalDate(now = new Date(), cutoff = WORKSPACE_CUTOFF) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WORKSPACE_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const current = `${value('year')}-${value('month')}-${value('day')}`;
  const minutes = Number(value('hour')) * 60 + Number(value('minute'));
  const [cutoffHour, cutoffMinute] = cutoff.split(':').map(Number);
  if (minutes >= cutoffHour * 60 + cutoffMinute) return current;
  const date = new Date(`${current}T12:00:00+07:00`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function retainWorkspaceState(state: WorkspaceStateDocument, now = new Date()): WorkspaceStateDocument {
  const today = operationalDate(now);
  const threshold = new Date(`${today}T12:00:00+07:00`);
  threshold.setUTCDate(threshold.getUTCDate() - 2);
  const keepFrom = threshold.toISOString().slice(0, 10);
  const shouldKeep = (checklistDate: string | null, status?: string) =>
    status === 'active' || checklistDate === null || checklistDate >= keepFrom;
  return {
    ...state,
    lifecycle: state.lifecycle.filter((entry) => shouldKeep(entry.checklistDate, entry.status)),
    overrides: state.overrides.filter((entry) => {
      const lifecycle = state.lifecycle.find((item) => item.eventId === entry.eventId);
      return shouldKeep(lifecycle?.checklistDate ?? null, lifecycle?.status);
    }),
    tombstones: state.tombstones.filter((tombstone) => {
      const lifecycle = state.lifecycle.find((item) => item.eventId === tombstone.eventId);
      return shouldKeep(lifecycle?.checklistDate ?? null, lifecycle?.status);
    }),
  };
}
