'use client';

import { AlertTriangle, Bell, Check, ChevronDown, ChevronLeft, ChevronRight, Database, Expand, ExternalLink, Pause, Pin, Play, RotateCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { TopologyFlow } from '@/modules/live-event-topology/ui/topology-flow';
import { useTopologyWorkspace } from '@/modules/live-event-topology/ui/topology-provider';
import { rememberTopologyPath } from '@/modules/live-event-topology/ui/topology-navigation';
import { operationalDateAt } from '@/modules/live-event-topology/application/operational-date';
import { visibleEventsForSite } from '@/modules/live-event-topology/application/event-site';
import { monitoringProjectionForNode, useMonitoringClient } from '@/modules/monitoring-core/ui/monitoring-provider';
import { eventNeedsConfirmation, isChecklistDateActive, sortMonitoredEvents, validatePinnedEvent } from '@/modules/live-event-topology/application/monitoring-state';

function formatPercent(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : `${value.toFixed(1)}%`;
}
function formatGiB(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : `${(value / 1024 ** 3).toFixed(1)} GiB`;
}

export default function TopologyMonitoringPage() {
  const router = useRouter();
  const { events, topologies, dailyAlarms, health, selectedEventId, setSelectedEventId, scenario, lifecycleOverrides, setEventEnded, setEventDeleted, monitoringDate, setMonitoringDate, operationalCutoff, autoSwitch, setAutoSwitch, pinnedId, setPinnedId, eventSiteFilter, setEventSiteFilter, sourceStatus } = useTopologyWorkspace();
  const monitoring = useMonitoringClient();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [selectedNode, setSelectedNode] = useState<string>();
  const [mappingOpen, setMappingOpen] = useState(false);
  const [showPastDays, setShowPastDays] = useState(false);
  const [operationalClock, setOperationalClock] = useState(() => Date.now());
  const siteEvents = useMemo(() => visibleEventsForSite(events, eventSiteFilter), [eventSiteFilter, events]);
  const dayEvents = useMemo(() => siteEvents.filter((event) => event.checklistDate === monitoringDate), [siteEvents, monitoringDate]);
  const dayTopologies = useMemo(() => topologies.filter((topology) => dayEvents.some((event) => event.id === topology.eventId)), [dayEvents, topologies]);
  const selectedTopology = dayTopologies.find((item) => item.eventId === selectedEventId) ?? dayTopologies[0];
  const selectedEvent = dayEvents.find((item) => item.id === selectedTopology?.eventId);
  const selectedNodeData = selectedTopology?.nodes.find((node) => node.id === selectedNode);
  const selectedMonitoring = monitoringProjectionForNode(selectedNodeData?.deviceId, monitoring.byDevice);
  const selectedEdgeData = selectedTopology?.edges.find((edge) => edge.id === selectedNode);
  const visibleEvents = useMemo(() => dayEvents.filter((event) => lifecycleOverrides[event.id]?.status !== 'deleted'), [dayEvents, lifecycleOverrides]);
  const monitoredEvents = useMemo(() => visibleEvents.filter((event) => lifecycleOverrides[event.id]?.status !== 'ended'), [visibleEvents, lifecycleOverrides]);
  const endedEvents = useMemo(() => visibleEvents.filter((event) => lifecycleOverrides[event.id]?.status === 'ended'), [visibleEvents, lifecycleOverrides]);
  const sortedEvents = useMemo(() => sortMonitoredEvents(monitoredEvents, health), [monitoredEvents, health]);
  const rotationEventsRef = useRef(sortedEvents);
  rotationEventsRef.current = sortedEvents;
  const checklistDates = useMemo(() => [...new Set(siteEvents.map((event) => event.checklistDate))].sort(), [siteEvents]);
  const nowInVietnam = new Date(operationalClock);
  const vietnamParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(nowInVietnam);
  const today = `${vietnamParts.find((part) => part.type === 'year')?.value}-${vietnamParts.find((part) => part.type === 'month')?.value}-${vietnamParts.find((part) => part.type === 'day')?.value}`;
  const currentTime = `${vietnamParts.find((part) => part.type === 'hour')?.value}:${vietnamParts.find((part) => part.type === 'minute')?.value}`;
  const operationalToday = operationalDateAt(today, currentTime, operationalCutoff);
  const now = operationalClock;
  const hasActiveOnDate = (date: string) => isChecklistDateActive(siteEvents, date, lifecycleOverrides, now);
  const activeDates = checklistDates.filter((date) => date >= operationalToday || hasActiveOnDate(date));
  const pastDates = checklistDates.filter((date) => date < operationalToday && !hasActiveOnDate(date));
  const selectMonitoringDate = (date: string) => {
    const eligible = visibleEvents.find((event) =>
      event.checklistDate === date
      && lifecycleOverrides[event.id]?.status !== 'deleted',
    );
    setMonitoringDate(date);
    setSelectedNode(undefined);
    setPinnedId(validatePinnedEvent(visibleEvents, pinnedId, date));
    if (eligible) setSelectedEventId(eligible.id);
    setAutoSwitch(false);
  };

  useEffect(() => {
    const timer = window.setInterval(() => setOperationalClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!autoSwitch || pinnedId) return;
    const timer = window.setInterval(() => {
      const candidates = rotationEventsRef.current;
      if (candidates.length < 2) return;
      setSelectedEventId((current) => {
        const currentIndex = candidates.findIndex((event) => event.id === current);
        return candidates[(currentIndex + 1) % candidates.length]?.id ?? current;
      });
      setSelectedNode(undefined);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [autoSwitch, pinnedId, setSelectedEventId]);

  useEffect(() => {
    if (sortedEvents.length === 0 && autoSwitch) setAutoSwitch(false);
  }, [autoSwitch, setAutoSwitch, sortedEvents.length]);

  useEffect(() => {
    if (dayEvents.some((event) => event.id === selectedEventId && lifecycleOverrides[event.id]?.status !== 'deleted')) return;
    const next = sortedEvents[0] ?? endedEvents[0];
    if (next) setSelectedEventId(next.id);
  }, [dayEvents, endedEvents, lifecycleOverrides, selectedEventId, setSelectedEventId, sortedEvents]);

  const openFullscreen = () => document.documentElement.requestFullscreen?.();
  const warningCount = health.filter((item) => item.health === 'warning').length;
  const criticalCount = health.filter((item) => item.health === 'critical').length;

  const endEvent = (eventId: string) => {
    setEventEnded(eventId, true);
    if (pinnedId === eventId) setPinnedId(undefined);
    const next = sortedEvents.find((event) => event.id !== eventId);
    if (selectedEventId === eventId && next) setSelectedEventId(next.id);
  };

  const deleteEvent = (eventId: string) => {
    if (!window.confirm('Ẩn Event này khỏi Monitoring Wall? Có thể khôi phục lại trong Settings.')) return;
    setEventDeleted(eventId, true);
    if (pinnedId === eventId) setPinnedId(undefined);
    const next = sortedEvents.find((event) => event.id !== eventId);
    if (selectedEventId === eventId && next) setSelectedEventId(next.id);
  };

  return (
    <div className="relative -mx-4 -mb-4 flex h-[calc(100vh-7rem)] min-w-0 flex-col overflow-hidden sm:-mx-6 sm:-mb-5 lg:-mx-8 2xl:-mx-10">
      <header className="relative flex shrink-0 flex-wrap items-center gap-2 border-b bg-card px-4 py-2">
        <div>
          <p className="text-xs text-muted-foreground">Live Event Topology</p>
          <h1 className="text-lg font-semibold">Monitoring Wall</h1>
        </div>
        <Badge variant="outline">Ngày {monitoringDate.split('-').reverse().join('/')}</Badge>
        <select aria-label="Event Site" className="h-7 rounded border bg-background px-2 text-xs" value={eventSiteFilter} onChange={(event) => setEventSiteFilter(event.target.value as 'HN' | 'HCM' | 'all')}>
          <option value="HN">Event Site: HN</option>
          <option value="HCM">Event Site: HCM</option>
          <option value="all">Event Site: All</option>
        </select>
        <Badge variant="outline">{selectedEvent?.id.startsWith('mock-') ? 'Mock Checklist' : 'Checklist XLSX'}</Badge>
        <Badge className="bg-cyan-500/15 text-cyan-400">SIMULATION: {scenario}</Badge>
        <Badge variant="outline">
          {sourceStatus.type === 'google-drive-xlsx' ? 'Google Drive' : sourceStatus.type === 'local-xlsx' ? 'Local XLSX' : 'Mock'}
          {' · '}{sourceStatus.status === 'connected' ? 'Connected' : sourceStatus.status === 'stale' ? 'Stale' : sourceStatus.status === 'error' ? 'Error' : 'Unknown'}
        </Badge>
        {sourceStatus.type !== 'mock' && (
          <span className="text-[10px] text-muted-foreground">
            {sourceStatus.lastSuccessfulSync ? `Sync ${new Date(sourceStatus.lastSuccessfulSync).toLocaleTimeString('vi-VN')}` : 'Chưa sync'}
            {' · '}{sourceStatus.eventCount} Event · {sourceStatus.worksheetCount} sheet
          </span>
        )}
        <span className="text-xs text-muted-foreground">{monitoredEvents.length} đang theo dõi · {endedEvents.length} đã kết thúc · {warningCount} Warning · {criticalCount} Critical</span>
      </header>
      <div className="shrink-0 border-b bg-card/80 px-4 py-2">
        <div className="flex items-center gap-2 overflow-x-auto">
          <Button size="icon" variant="outline" onClick={() => {
            const index = checklistDates.indexOf(monitoringDate);
            if (index > 0) selectMonitoringDate(checklistDates[index - 1]);
          }} aria-label="Ngày trước"><ChevronLeft className="size-4" /></Button>
          <Button size="sm" variant="outline" onClick={() => selectMonitoringDate(checklistDates.includes(operationalToday) ? operationalToday : today)}>Hôm nay</Button>
          <input aria-label="Chọn ngày giám sát" className="h-8 rounded-md border bg-background px-2 text-xs" type="date" value={monitoringDate} onChange={(event) => selectMonitoringDate(event.target.value)} />
          <Button size="icon" variant="outline" onClick={() => {
            const index = checklistDates.indexOf(monitoringDate);
            if (index >= 0 && index < checklistDates.length - 1) selectMonitoringDate(checklistDates[index + 1]);
          }} aria-label="Ngày tiếp theo"><ChevronRight className="size-4" /></Button>
          {activeDates.map((date) => {
            const count = visibleEvents.filter((event) => event.checklistDate === date).length;
            const past = date < operationalToday && !hasActiveOnDate(date);
            return <button key={date} type="button" title={past ? 'Ngày đã qua' : date > operationalToday ? 'Ngày sắp tới' : 'Ngày đang vận hành'} onClick={() => selectMonitoringDate(date)} className={`shrink-0 rounded-md border px-3 py-1.5 text-xs ${monitoringDate === date ? 'border-primary bg-primary/15 text-primary' : past ? 'bg-muted/50 text-muted-foreground' : 'bg-background'}`}>
              <span className="font-medium">{date.slice(8, 10)}/{date.slice(5, 7)}</span>
              <span className="ml-2 text-[10px] opacity-70">{count}</span>
            </button>;
          })}
          {pastDates.length > 0 && <Button size="sm" variant="ghost" onClick={() => setShowPastDays((value) => !value)}>Ngày đã qua ({pastDates.length})</Button>}
          {showPastDays && pastDates.map((date) => (
            <button key={date} type="button" onClick={() => selectMonitoringDate(date)} className={`shrink-0 rounded-md border px-3 py-1.5 text-xs ${monitoringDate === date ? 'border-primary bg-primary/15 text-primary' : 'bg-muted/50 text-muted-foreground'}`}>
              {date.slice(8, 10)}/{date.slice(5, 7)}
            </button>
          ))}
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">Worksheet {selectedEvent?.sourceCoordinates[0]?.worksheet ?? monitoringDate.slice(8, 10)} · {dayEvents.length} Event</span>
        </div>
        {!checklistDates.includes(monitoringDate) && <p className="mt-2 text-xs text-amber-500">Không có Checklist cho ngày này. Chưa chuyển sang workbook khác hoặc Mock Checklist.</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-b bg-card/70 px-4 py-2">
          <Button variant="outline" size="sm" onClick={() => { rememberTopologyPath('/topology'); router.push('/topology/editor'); }}>Editor</Button>
          <Button variant="outline" size="sm" onClick={() => { rememberTopologyPath('/topology'); router.push('/topology/settings'); }}>Cài đặt</Button>
          <Button variant="outline" size="sm" disabled={monitoredEvents.length === 0} onClick={() => setAutoSwitch((value) => !value)}>
            {autoSwitch ? <Pause className="mr-2 size-4" /> : <Play className="mr-2 size-4" />}Auto Switch
          </Button>
          <Button variant="outline" size="sm" onClick={openFullscreen}><Expand className="mr-2 size-4" />Fullscreen</Button>
      </div>

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden px-3 pb-2 pt-3 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
        {sidebarOpen ? (
          <aside className="w-full min-h-0 overflow-y-auto rounded-lg border bg-card/50 lg:w-64">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <span className="text-sm font-semibold">Events</span>
              <Button size="icon" variant="ghost" onClick={() => setSidebarOpen(false)}><ChevronLeft className="size-4" /></Button>
            </div>
            <div className="space-y-1 p-2">
              {sortedEvents.map((event) => {
                const eventHealth = health.find((item) => item.eventId === event.id);
                const eventAlarms = dailyAlarms.filter((alarm) => alarm.relatedEvents.some((item) => item.id === event.id));
                const hasStaleAlarm = eventAlarms.some((alarm) => alarm.freshness === 'stale');
                return (
                  <div key={event.id} className={`rounded-md border p-2 ${selectedEventId === event.id ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-accent'}`}>
                  <button type="button" onClick={() => { setSelectedEventId(event.id); setSelectedNode(undefined); }} className="w-full text-left">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] uppercase text-muted-foreground">{event.site} · {event.startsAt.slice(11, 16)} · {event.contributionType}</span>
                      <span className={`h-2 w-2 rounded-full ${eventHealth?.health === 'critical' ? 'bg-red-500' : eventHealth?.health === 'warning' ? 'bg-amber-500' : 'bg-muted-foreground'}`} />
                    </div>
                    <p className="mt-1 text-xs font-medium">{event.title}</p>
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {eventHealth?.alarmIds.length ?? 0} device alarms
                      {hasStaleAlarm ? ' · stale last-known' : ''}
                      {eventNeedsConfirmation(event, lifecycleOverrides[event.id]?.status, operationalClock)
                        ? ' · Cần xác nhận'
                        : ''}
                    </p>
                  </button>
                  <div className="mt-2 flex gap-1">
                    <Button type="button" size="sm" variant="outline" className="h-7 flex-1 px-2 text-[10px]" onClick={() => endEvent(event.id)} aria-label={`Đã kết thúc ${event.title}`}><Check className="mr-1 size-3" />Đã kết thúc</Button>
                    <Button type="button" size="icon" variant="outline" className="h-7 w-7" onClick={() => deleteEvent(event.id)} aria-label={`Xóa ${event.title}`}><Trash2 className="size-3.5" /></Button>
                  </div>
                  </div>
                );
              })}
              {monitoredEvents.length === 0 && <p className="rounded border border-dashed p-3 text-xs text-muted-foreground">Không còn Event đủ điều kiện Auto Switch.</p>}
              {endedEvents.length > 0 && <div className="border-t pt-3">
                <p className="px-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Đã kết thúc ({endedEvents.length})</p>
                {endedEvents.map((event) => <div key={event.id} className="mt-1 rounded border bg-muted/30 p-2 opacity-70">
                  <button type="button" onClick={() => setSelectedEventId(event.id)} className="w-full text-left">
                    <p className="text-[10px] text-muted-foreground">{event.site} · {event.startsAt.slice(11, 16)} · OFF</p>
                    <p className="mt-1 text-xs font-medium">{event.title}</p>
                  </button>
                  <div className="mt-2 flex gap-1">
                    <Button type="button" size="sm" variant="outline" className="h-7 flex-1 text-[10px]" onClick={() => setEventEnded(event.id, false)} aria-label={`Mở lại ${event.title}`}><RotateCcw className="mr-1 size-3" />Mở lại</Button>
                    <Button type="button" size="icon" variant="outline" className="h-7 w-7" onClick={() => deleteEvent(event.id)} aria-label={`Xóa ${event.title}`}><Trash2 className="size-3.5" /></Button>
                  </div>
                </div>)}
              </div>}
            </div>
          </aside>
        ) : <Button className="hidden lg:flex" size="icon" variant="outline" onClick={() => setSidebarOpen(true)}><ChevronRight /></Button>}

        <section className="min-h-0 min-w-0 overflow-y-auto">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold">{selectedEvent?.title}</h2>
              <p className="text-xs text-muted-foreground">{selectedEvent?.site} · {selectedEvent?.contributionType} · {selectedEvent?.format} · Planning/Inferred · Signal: Unknown</p>
            </div>
            <Button size="sm" variant={pinnedId === selectedEventId ? 'default' : 'outline'} onClick={() => setPinnedId(pinnedId ? undefined : selectedEventId)}>
              <Pin className="mr-2 size-4" />{pinnedId ? 'Pinned' : 'Pin Event'}
            </Button>
          </div>
          {selectedEvent?.id && lifecycleOverrides[selectedEvent.id]?.status === 'deleted' ? (
            <div className="flex h-[420px] items-center justify-center rounded border text-sm text-muted-foreground">Event đã bị xóa mềm. Khôi phục trong Settings để xem lại.</div>
          ) : selectedTopology ? <TopologyFlow
            key={selectedTopology.eventId + selectedTopology.revision}
            topology={selectedTopology}
            monitoringByDevice={monitoring.byDevice}
            onNodeClick={(_event, node) => { setSelectedNode(node.id); setInspectorOpen(true); setAutoSwitch(false); }}
            onEdgeClick={(_event, edge) => { setSelectedNode(edge.id); setInspectorOpen(true); setAutoSwitch(false); }}
          /> : <div className="flex h-[420px] items-center justify-center rounded border text-sm text-muted-foreground">Không có Checklist cho ngày này.</div>}
          <button type="button" onClick={() => setMappingOpen((value) => !value)} className="mt-2 flex w-full items-center gap-2 rounded-md border bg-card/60 px-3 py-2 text-left text-xs">
            <Database className="size-4" /><span className="font-medium">Kiểm tra dữ liệu Checklist</span><ChevronDown className={`ml-auto size-4 transition-transform ${mappingOpen ? 'rotate-180' : ''}`} />
          </button>
          {mappingOpen && selectedEvent && (
            <div className="mt-2 max-h-64 overflow-auto rounded-md border bg-card/50 p-3 text-xs">
              <div className="grid gap-2 sm:grid-cols-2">
                <p><b>Worksheet:</b> {selectedEvent.sourceCoordinates[0]?.worksheet}</p>
                <p><b>Event ID:</b> <span className="font-mono">{selectedEvent.id}</span></p>
                <p><b>Checklist Date:</b> {selectedEvent.checklistDate}</p>
                <p><b>Event Start:</b> {selectedEvent.startsAt}</p>
                <p><b>Block:</b> {selectedEvent.sourceCoordinates[0]?.block ?? 'Mock'}</p>
                <p><b>Dòng:</b> {selectedEvent.sourceCoordinates[0]?.row}</p>
                <p><b>Site / Contribution:</b> {selectedEvent.site} / {selectedEvent.contributionType}</p>
                <p><b>Physical Devices:</b> {selectedTopology?.nodes.filter((node) => node.kind === 'device').length ?? 0}</p>
                <p><b>Signal Sources:</b> {selectedTopology?.nodes.filter((node) => node.kind === 'signal-source').length ?? 0}</p>
              </div>
              <div className="mt-3 space-y-1">
                {selectedEvent.allocations.map((allocation) => (
                  <div key={allocation.id} className="grid grid-cols-[110px_minmax(0,1fr)_72px] gap-2 border-t py-2">
                    <span className="text-muted-foreground">{allocation.sourceCoordinate.columnName ?? allocation.rawRole}<br />Row {allocation.sourceCoordinate.row}</span>
                    <span>
                      {allocation.deviceCandidates.map((device) => `${device.name}${device.managementIp ? ` · ${device.managementIp}` : ''}`).join(', ') || allocation.jobCandidates.map((job) => job.name).join(', ') || 'Unknown'}
                      <span className="block text-[10px] text-muted-foreground">{allocation.warnings.join('; ') || 'Mapped'}</span>
                    </span>
                    <span className="uppercase">{allocation.branch}</span>
                  </div>
                ))}
              </div>
              {selectedEvent.needsReview.length > 0 && <p className="mt-2 text-amber-500">Warning: {selectedEvent.needsReview.join('; ')}</p>}
              {selectedTopology?.warnings.length > 0 && <p className="mt-2 text-amber-500">Topology conflict: {selectedTopology.warnings.join('; ')}</p>}
            </div>
          )}
        </section>

        {inspectorOpen ? (
          <aside className="w-full min-h-0 overflow-y-auto rounded-lg border bg-card/50 lg:w-72">
            <div className="flex items-center justify-between border-b px-3 py-2">
              <span className="flex items-center gap-2 text-sm font-semibold"><SlidersHorizontal className="size-4" />Inspector</span>
              <Button size="icon" variant="ghost" onClick={() => setInspectorOpen(false)}><ChevronRight className="size-4" /></Button>
            </div>
            <div className="space-y-3 p-3 text-xs">
              {selectedNode ? (
                <>
                  <div><span className="text-muted-foreground">{selectedNodeData ? 'Thiết bị' : 'Liên kết'}</span><p className="mt-1 font-semibold">{selectedNodeData?.label ?? `${selectedEdgeData?.from} → ${selectedEdgeData?.to}`}</p></div>
                  <div className="grid grid-cols-2 gap-2">
                    <p>Device Site<br /><b>{selectedNodeData?.site ?? selectedEvent?.site ?? 'Unknown'}</b></p>
                    <p>Vai trò<br /><b>{selectedNodeData?.role ?? 'Link'}</b></p>
                    <p>Branch<br /><b>{selectedNodeData?.branch ?? 'Planning'}</b></p>
                    <p>Job<br /><b>{selectedNodeData?.jobIds?.join(' · ') ?? selectedNodeData?.jobId ?? 'Unknown'}</b></p>
                  </div>
                  {selectedNodeData && (
                    <div className="rounded border bg-background/40 p-3">
                      <p>Inventory Resolution<br /><b>{selectedNodeData.resolutionStatus ?? 'Not Configured'}</b></p>
                      <p className="mt-1 text-muted-foreground">{selectedNodeData.resolutionReason ?? 'Inventory was not configured for this snapshot.'}</p>
                      <p className="mt-1 text-muted-foreground">Event Site: {selectedNodeData.eventSite ?? selectedEvent?.site ?? 'Unknown'} · Device Site evidence: {selectedNodeData.deviceSiteEvidence ?? 'none'}</p>
                      {selectedNodeData.managementIp && <p className="mt-1">Management: {selectedNodeData.managementUrl ? <a className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline" href={selectedNodeData.managementUrl} target="_blank" rel="noopener noreferrer" title="Open device management">{selectedNodeData.managementIp}<ExternalLink className="size-3" /></a> : selectedNodeData.managementIp}</p>}
                      {selectedNodeData.channelNames?.length ? <p className="mt-1">Channels: {selectedNodeData.channelNames.join(', ')}</p> : null}
                      {selectedNodeData.outputReferences?.length ? <p className="mt-1">Outputs: {selectedNodeData.outputReferences.map((item) => `${item.reference}${item.vlan ? ` · VLAN ${item.vlan}` : ''}`).join(', ')}</p> : null}
                      {selectedNodeData.resolutionEvidence?.length ? <p className="mt-1 font-mono text-[10px]">{selectedNodeData.resolutionEvidence.join(' · ')}</p> : null}
                      {selectedNodeData.resolutionStatus === 'logical-group' && <p className="mt-1 text-amber-500">Pending Discovery · not a verified physical association</p>}
                    </div>
                  )}
                  {selectedNodeData?.kind === 'signal-source' && (
                    <div className="rounded border bg-background/40 p-3">
                      <p className="font-mono">{selectedNodeData.signalReference}</p>
                      <p className="mt-2 text-muted-foreground">
                        Protocol: {selectedNodeData.protocol?.toUpperCase() ?? 'Unknown'} ·
                        VLAN: {selectedNodeData.vlan ?? 'Unknown'} ·
                        Port: {selectedNodeData.port ?? 'Unknown'}
                      </p>
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded border p-2">CPU<p className="mt-1 font-semibold">{formatPercent(selectedMonitoring?.capabilities.resources?.observation?.metrics?.cpu?.utilizationPercent)}</p></div>
                    <div className="rounded border p-2">RAM<p className="mt-1 font-semibold">{formatPercent(selectedMonitoring?.capabilities.resources?.observation?.metrics?.memory?.utilizationPercent)}</p><span className="text-[10px] text-muted-foreground">{formatGiB(selectedMonitoring?.capabilities.resources?.observation?.metrics?.memory?.usedBytes)} / {formatGiB(selectedMonitoring?.capabilities.resources?.observation?.metrics?.memory?.totalBytes)}</span></div>
                    <div className="rounded border p-2">Nhiệt độ<p className="mt-1 font-semibold">{selectedMonitoring?.capabilities.temperature?.observation?.metrics?.temperature?.[0]?.celsius ?? '—'}</p></div>
                    <div className="rounded border p-2">Freshness<p className="mt-1 font-semibold capitalize">{selectedMonitoring?.freshness ?? 'no-data'}</p></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 rounded border bg-background/40 p-3">
                    <p>Reachability<br /><b>{selectedMonitoring?.reachability ?? 'unknown'}</b></p>
                    <p>Health<br /><b>{selectedMonitoring?.health ?? 'unknown'}</b></p>
                    <p>Workload<br /><b>{selectedMonitoring?.workload ?? 'unknown'}</b></p>
                    <p>Running / Total Jobs<br /><b>{selectedMonitoring?.capabilities.jobs?.observation?.metrics?.workload?.runningJobCount ?? '—'} / {selectedMonitoring?.capabilities.jobs?.observation?.metrics?.workload?.totalJobCount ?? '—'}</b></p>
                    <p>Active Alarms<br /><b>{selectedMonitoring?.capabilities.alarms?.observation?.alarms?.length ?? 'No data'}</b></p>
                    <p>Provider<br /><b>{selectedMonitoring?.capabilities.identity?.observation?.providerId ?? 'No data'}</b></p>
                    <p>Version<br /><b>{selectedMonitoring?.capabilities.identity?.observation?.identity?.softwareVersion ?? '—'}</b></p>
                    <p className="col-span-2">Last observation<br /><b>{formatVietnamTime(selectedMonitoring?.updatedAt)}</b></p>
                  </div>
                  <div className="rounded border border-amber-500/30 bg-amber-500/5 p-3 text-amber-500">Monitoring client: {monitoring.status}. Real polling: {monitoring.engine?.realPollingEnabled ? 'enabled' : 'disabled'}.</div>
                </>
              ) : <p className="py-8 text-center text-muted-foreground">Chọn node hoặc link để xem chi tiết.</p>}
            </div>
          </aside>
        ) : <Button className="hidden lg:flex" size="icon" variant="outline" onClick={() => setInspectorOpen(true)}><ChevronLeft /></Button>}
      </main>

      <section className="max-h-44 shrink-0 overflow-y-auto border-t bg-card/50 px-3 py-2">
        <div className="flex items-center gap-2 text-sm font-semibold"><Bell className="size-4" />Daily Alarm Panel · {monitoringDate}</div>
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {dailyAlarms.length === 0 ? <p className="text-xs text-muted-foreground">Không có cảnh báo đang mở cho ngày vận hành này.</p> : dailyAlarms.map((alarm) => (
            <div key={alarm.id} className={`flex min-w-80 items-start gap-2 rounded border p-2 text-left text-xs ${alarm.severity === 'critical' ? 'border-red-500/30 bg-red-500/5' : 'border-amber-500/30 bg-amber-500/5'}`}>
              <AlertTriangle className={`mt-0.5 size-4 shrink-0 ${alarm.severity === 'critical' ? 'text-red-500' : 'text-amber-500'}`} />
              <span className="min-w-0">
                <b>{alarm.deviceName}</b> · {alarm.site} · {alarm.severity}
                <br /><span className="text-muted-foreground">{alarm.message ?? 'Alarm detail unavailable'}</span>
                {alarm.jobName ? <><br /><span>Job: {alarm.jobName}</span></> : null}
                <br /><span className="text-muted-foreground">{alarm.observedAt ? formatVietnamTime(alarm.observedAt) : 'Timestamp unavailable'} · {alarm.freshness}{alarm.freshness === 'stale' ? ' last-known' : ''}</span>
                <br /><span className="text-muted-foreground">{alarm.relatedEvents.length} Event: {alarm.relatedEvents.map((event) => event.title).join(', ')}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {alarm.relatedEvents.map((event) => (
                    <button key={event.id} type="button" className="rounded bg-secondary px-1.5 py-0.5 text-primary hover:bg-secondary/70" onClick={() => {
                      const topology = topologies.find((item) => item.eventId === event.id);
                      if (!topology) return;
                      setSelectedEventId(event.id);
                      setSelectedNode(topology.nodes.find((node) => node.deviceId === alarm.deviceId)?.id);
                    }}>
                      Open {event.title}
                    </button>
                  ))}
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function formatVietnamTime(value?: string | null) {
  if (!value) return 'No observation';
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.valueOf())
    ? 'Invalid timestamp'
    : `${timestamp.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} ICT`;
}
