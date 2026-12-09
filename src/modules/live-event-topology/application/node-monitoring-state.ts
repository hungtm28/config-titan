import type { TopologyNode } from '../domain/models';
import type { MonitoringProjection } from '../../monitoring-core/ui/monitoring-provider';

export function nodeMonitoringVisual(node: TopologyNode, monitoring?: MonitoringProjection) {
  const alarms = monitoring?.capabilities.alarms?.observation?.alarms ?? [];
  if (monitoring?.reachability === 'unreachable' && alarms.length === 0) {
    return {
      className: 'border-slate-400/60 bg-slate-500/5 shadow-none',
      dotClassName: 'bg-slate-400',
      label: 'Unreachable',
    };
  }
  if (monitoring?.freshness === 'stale') {
    const lastKnown = alarms.some((alarm) => alarm.severity === 'critical')
      ? 'Critical Alarm'
      : alarms.some((alarm) => alarm.severity === 'warning')
        ? 'Warning Alarm'
        : monitoring.workload === 'active' ? 'Active' : monitoring.workload === 'idle' ? 'Idle' : 'Unknown';
    const color = lastKnown === 'Critical Alarm'
      ? 'border-red-500 shadow-none'
      : lastKnown === 'Warning Alarm'
        ? 'border-amber-500 shadow-none'
        : 'border-slate-400/60 shadow-none';
    return {
      className: `border-dashed opacity-80 bg-card ${color}`,
      style: { borderColor: lastKnown === 'Critical Alarm' ? '#ef4444' : lastKnown === 'Warning Alarm' ? '#f59e0b' : '#94a3b8', backgroundColor: 'rgba(30,41,59,.28)' },
      dotClassName: lastKnown === 'Critical Alarm' ? 'bg-red-500' : lastKnown === 'Warning Alarm' ? 'bg-amber-500' : 'bg-slate-400',
      label: `Stale · Last known ${lastKnown}`,
    };
  }
  if (alarms.some((alarm) => alarm.severity === 'critical')) {
    return { className: 'border-red-500 bg-red-500/10 shadow-red-500/20', dotClassName: 'bg-red-500', label: 'Critical Alarm', style: { borderColor: '#ef4444', backgroundColor: 'rgba(239,68,68,.09)' } };
  }
  if (alarms.some((alarm) => alarm.severity === 'warning')) {
    return { className: 'border-amber-500 bg-amber-500/10 shadow-amber-500/20', dotClassName: 'bg-amber-500', label: 'Warning Alarm', style: { borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,.09)' } };
  }
  if (monitoring?.reachability === 'unreachable' || monitoring?.freshness === 'no-data' || monitoring?.reachability === 'unknown') {
    return {
      className: 'border-slate-400/50 bg-slate-500/5 opacity-80 shadow-none',
      dotClassName: 'bg-slate-400',
      label: monitoring?.reachability === 'unreachable'
        ? 'Unreachable'
        : `${monitoring?.reachability ?? 'unknown'} · ${monitoring?.freshness ?? 'no-data'}`,
    };
  }
  if (monitoring?.workload === 'active') {
    return { className: 'border-emerald-500 bg-emerald-500/10 shadow-emerald-500/20', dotClassName: 'bg-emerald-500', label: 'Active', style: { borderColor: '#10b981', backgroundColor: 'rgba(16,185,129,.08)' } };
  }
  if (monitoring?.workload === 'idle') {
    return { className: 'border-slate-400 bg-slate-500/5 shadow-none', dotClassName: 'bg-slate-400', label: 'Idle' };
  }
  if (node.state === 'critical' || node.state === 'offline') {
    return { className: 'border-red-500 shadow-red-500/20', dotClassName: 'bg-red-500', label: node.state === 'offline' ? 'Offline' : 'Critical' };
  }
  if (node.state === 'warning') {
    return { className: 'border-amber-500 shadow-amber-500/20', dotClassName: 'bg-amber-500', label: 'Warning' };
  }
  return { className: 'border-slate-400/50 shadow-none', dotClassName: 'bg-slate-400', label: 'Unknown · No Data' };
}
