'use client';

import { useEffect, useMemo, useState } from 'react';
import { Database, Search, Server, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { DeviceInventoryEntry } from '../domain/models';
import { monitoringProjectionForNode, useMonitoringClient } from '../../monitoring-core/ui/monitoring-provider';

type RelatedEvent = { eventId: string; title: string; checklistDate: string; jobs: string[] };
type InventoryResponse = {
  configured: boolean;
  reason?: 'not-configured' | 'invalid-configuration';
  message?: string;
  source?: 'local' | 'synthetic';
  counts?: { total: number; hn: number; hcm: number };
  devices?: DeviceInventoryEntry[];
  related?: Record<string, RelatedEvent[]>;
  resolutionSummary?: {
    snapshotId?: string | null;
    hnEvents: number;
    deviceAllocations: number;
    resolved: number;
    unresolved: number;
    ambiguous: number;
    outOfScope: number;
    physicalOnly: number;
    logicalSignal: number;
    logicalGroup: number;
    physicalResolutionRate: number;
    classificationCoverage: number;
    reasons: Array<{ reason: string; count: number }>;
  };
  unresolvedBreakdown?: Array<{ role: string; branch: string; block: string; reason: string; count: number }>;
  logicalGroups?: Array<{
    id: string;
    channelName: string | null;
    channelIdentity: string | null;
    associationState: string;
    resolutionReason: string;
    candidatePhysicalDeviceIds: string[];
    verifiedPhysicalDeviceIds: string[];
  }>;
};

export function InventoryWorkspace() {
  const monitoring = useMonitoringClient();
  const [data, setData] = useState<InventoryResponse>();
  const [authorized, setAuthorized] = useState<boolean>();
  const [search, setSearch] = useState('');
  const [site, setSite] = useState('all');
  const [block, setBlock] = useState('all');
  const [family, setFamily] = useState('all');
  const [selectedId, setSelectedId] = useState<string>();
  const [resolutionFilter, setResolutionFilter] = useState('all');
  const unresolved = data?.unresolvedBreakdown ?? [];
  const filteredUnresolved = unresolved.filter((item) =>
    resolutionFilter === 'all'
    || item.role === resolutionFilter
    || item.reason === resolutionFilter,
  );

  useEffect(() => {
    void fetch('/api/topology/auth')
      .then((response) => response.json() as Promise<{ authenticated: boolean }>)
      .then((result) => {
        setAuthorized(result.authenticated);
        if (!result.authenticated) return;
        return fetch('/api/topology/inventory').then(async (response) => {
          const body = await response.json() as InventoryResponse;
          setData(body);
        });
      })
      .catch(() => setAuthorized(false));
  }, []);

  const devices = useMemo(() => data?.devices ?? [], [data?.devices]);
  const filtered = useMemo(() => devices.filter((device) => {
    const text = `${device.displayName} ${device.id} ${device.hostname ?? ''} ${device.managementAddress ?? ''}`.toLowerCase();
    return (!search || text.includes(search.toLowerCase()))
      && (site === 'all' || device.site === site)
      && (block === 'all' || device.block === block)
      && (family === 'all' || device.productFamily === family);
  }), [block, devices, family, search, site]);
  const selected = devices.find((device) => device.id === selectedId);
  const selectedMonitoring = monitoringProjectionForNode(selected?.id, monitoring.byDevice);
  const related = selected ? data?.related?.[selected.id] ?? [] : [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Infrastructure"
        title="Device Inventory"
        description="Internal physical-device identity and Checklist allocation resolver. Monitoring values remain unknown until a provider is connected."
        actions={<Badge variant="outline"><ShieldCheck className="mr-2 size-3.5" />Read-only inventory</Badge>}
      />
      {authorized === false ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-5">
          <h2 className="font-semibold">Authorization Required</h2>
          <p className="mt-2 text-sm text-muted-foreground">Đăng nhập Viewer, Operator hoặc Admin trong internal session để xem inventory.</p>
          <Button asChild className="mt-4" variant="outline"><Link href="/topology/settings">Open Topology Settings</Link></Button>
        </div>
      ) : data && !data.configured ? (
        <div className="rounded-lg border border-dashed p-8 text-center">
          <Database className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-3 font-semibold">Inventory Not Configured</h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-muted-foreground">{data.message}</p>
          <p className="mt-2 text-xs text-muted-foreground">Configure an inventory JSON outside the repository and public directory on the internal server.</p>
        </div>
      ) : authorized ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Metric label="Total devices" value={data?.counts?.total ?? 0} />
            <Metric label="HN devices" value={data?.counts?.hn ?? 0} />
            <Metric label="HCM shared devices" value={data?.counts?.hcm ?? 0} />
          </div>
          <div className="rounded border bg-card/50 p-3 text-xs text-muted-foreground">
            Monitoring client: <b className="text-foreground">{monitoring.status}</b>
            {' · '}Last update: {monitoring.lastUpdatedAt ?? '—'}
            {' · '}Real polling: {monitoring.engine?.realPollingEnabled ? 'Enabled' : 'Disabled'}
          </div>
          {data?.source === 'synthetic' && (
            <p className="rounded border border-cyan-500/30 bg-cyan-500/5 p-3 text-xs text-cyan-500">
              SYNTHETIC MODE — dữ liệu sử dụng documentation addresses; không phải inventory vận hành thật.
            </p>
          )}
          {data?.resolutionSummary && (
            <section className="rounded-lg border bg-card/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold">Checklist Resolver</h2>
                  <p className="text-xs text-muted-foreground">Drive snapshot {data.resolutionSummary.snapshotId ?? 'not identified'} · Event Site HN · no fuzzy matching</p>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="outline">{data.resolutionSummary.hnEvents} HN Events</Badge>
                  <Badge variant="outline">{data.resolutionSummary.deviceAllocations} Allocations</Badge>
                  <Badge variant="outline">{data.resolutionSummary.resolved} Resolved</Badge>
                  <Badge variant="outline">{data.resolutionSummary.unresolved} Unresolved</Badge>
                  <Badge variant="outline">{data.resolutionSummary.ambiguous} Ambiguous</Badge>
                  <Badge variant="outline">{data.resolutionSummary.physicalOnly} Physical Only</Badge>
                  <Badge variant="outline">{data.resolutionSummary.logicalSignal} Logical Signal</Badge>
                  <Badge variant="outline">{data.resolutionSummary.logicalGroup} Logical Group</Badge>
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <p className="rounded border p-3 text-xs">Physical Resolution Rate <b className="ml-2">{(data.resolutionSummary.physicalResolutionRate * 100).toFixed(2)}%</b></p>
                <p className="rounded border p-3 text-xs">Classification Coverage <b className="ml-2">{(data.resolutionSummary.classificationCoverage * 100).toFixed(2)}%</b></p>
              </div>
              {data.resolutionSummary.reasons.length > 0 && (
                <ul className="mt-3 grid gap-1 border-t pt-3 text-xs text-muted-foreground sm:grid-cols-2">
                  {data.resolutionSummary.reasons.map((item) => <li key={item.reason}>{item.reason} <b className="text-foreground">({item.count})</b></li>)}
                </ul>
              )}
              {unresolved.length > 0 && (
                <div className="mt-4 border-t pt-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold">Unresolved Physical Allocations</h3>
                    <Select value={resolutionFilter} onValueChange={setResolutionFilter}>
                      <SelectTrigger className="w-64"><SelectValue placeholder="Filter by role/reason" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All unresolved</SelectItem>
                        {[...new Set(unresolved.map((item) => item.role))].map((role) => <SelectItem key={role} value={role}>{role}</SelectItem>)}
                        {unresolved.map((item) => <SelectItem key={item.reason} value={item.reason}>{item.reason}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <ul className="mt-3 space-y-1 text-xs">
                    {filteredUnresolved.map((item) => <li key={`${item.role}:${item.reason}`} className="flex justify-between gap-3 rounded border px-3 py-2">
                      <span>{item.role} · {item.branch} · {item.block} · {item.reason}</span><b>{item.count}</b>
                    </li>)}
                  </ul>
                </div>
              )}
              {(data.logicalGroups?.length ?? 0) > 0 && (
                <div className="mt-4 border-t pt-4">
                  <h3 className="text-sm font-semibold">NEA Logical Channel Groups</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Pending Discovery does not mean connected or physically resolved.</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {data.logicalGroups?.slice(0, 20).map((group) => (
                      <div key={group.id} className="rounded border p-3 text-xs">
                        <p className="font-medium">{group.channelName ?? 'Missing channel identity'}</p>
                        <p className="mt-1 text-muted-foreground">{group.associationState} · candidates {group.candidatePhysicalDeviceIds.length} · verified {group.verifiedPhysicalDeviceIds.length}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
          <section className="rounded-lg border bg-card/50">
            <div className="grid gap-3 border-b p-4 md:grid-cols-[minmax(220px,1fr)_repeat(3,180px)]">
              <label className="relative">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, ID, hostname, address" />
              </label>
              <Filter label="Site" value={site} setValue={setSite} options={['HN', 'HCM']} />
              <Filter label="Block" value={block} setValue={setBlock} options={['gateway', 'decoder', 'encoder', 'transcoder', 'nea-live']} />
              <Filter label="Product" value={family} setValue={setFamily} options={['TITAN Edge', 'TITAN Live', 'NEA-Live']} />
            </div>
            <Table containerClassName="max-h-[60vh]">
              <TableHeader><TableRow>
                <TableHead>Device</TableHead><TableHead>Management IP</TableHead><TableHead>Site / Block</TableHead>
                <TableHead>Product</TableHead><TableHead>Reachability / Health</TableHead><TableHead>Workload / Freshness</TableHead><TableHead>Monitoring</TableHead><TableHead>Discovery</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {filtered.map((device) => (
                  <TableRow key={device.id} className="cursor-pointer" onClick={() => setSelectedId(device.id)} data-state={selectedId === device.id ? 'selected' : undefined}>
                    <TableCell><p className="font-medium">{device.displayName}</p><p className="text-[10px] text-muted-foreground">{device.id}</p></TableCell>
                    <TableCell className="font-mono text-xs">{device.managementAddress ?? 'Unknown'}</TableCell>
                    <TableCell>{device.site} · {device.block}</TableCell>
                    <TableCell>{device.productFamily}</TableCell>
                    <TableCell>{monitoring.byDevice.get(device.id)?.reachability ?? 'unknown'} / {monitoring.byDevice.get(device.id)?.health ?? 'unknown'}</TableCell>
                    <TableCell>{monitoring.byDevice.get(device.id)?.workload ?? 'unknown'} / {monitoring.byDevice.get(device.id)?.freshness ?? 'no-data'}</TableCell>
                    <TableCell><Badge variant="outline">{device.monitoringScope}</Badge></TableCell>
                    <TableCell>{device.discoveryState}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {filtered.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No devices match the current filters.</p>}
          </section>
          {selected && (
            <section className="grid gap-4 rounded-lg border bg-card/50 p-4 lg:grid-cols-2">
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">Device detail</p>
                <h2 className="mt-1 text-lg font-semibold">{selected.displayName}</h2>
                <dl className="mt-3 grid grid-cols-[130px_1fr] gap-2 text-xs">
                  <dt className="text-muted-foreground">Identity</dt><dd className="font-mono">{selected.id}</dd>
                  <dt className="text-muted-foreground">Hostname</dt><dd>{selected.hostname ?? 'Unknown'}</dd>
                  <dt className="text-muted-foreground">Management port</dt><dd>{selected.managementPort ?? 'Unknown'}</dd>
                  <dt className="text-muted-foreground">Model / firmware</dt><dd>{selected.model ?? 'Unknown'} · {selected.firmwareVersion ?? 'Unknown'}</dd>
                  <dt className="text-muted-foreground">Provider</dt><dd>{selected.monitoringProvider ?? 'Not assigned'} / {selected.monitoringScope}</dd>
                  <dt className="text-muted-foreground">Observed provider</dt><dd>{selectedMonitoring?.capabilities.identity?.observation?.providerId ?? 'No observation'}</dd>
                  <dt className="text-muted-foreground">Software version</dt><dd>{selectedMonitoring?.capabilities.identity?.observation?.identity?.softwareVersion ?? 'Unknown'}</dd>
                  <dt className="text-muted-foreground">Capabilities</dt><dd>{selected.capabilities.join(', ') || 'Unknown'}</dd>
                  <dt className="text-muted-foreground">Discovery</dt><dd>{selected.discoveryState} · {selected.lastDiscoveredAt ?? 'Never discovered'}</dd>
                  <dt className="text-muted-foreground">Monitoring</dt><dd>{selectedMonitoring?.reachability ?? 'unknown'} · {selectedMonitoring?.health ?? 'unknown'} · {selectedMonitoring?.workload ?? 'unknown'}</dd>
                  <dt className="text-muted-foreground">Freshness</dt><dd>{selectedMonitoring?.freshness ?? 'no-data'} · {selectedMonitoring?.updatedAt ?? 'No observation'}</dd>
                  <dt className="text-muted-foreground">CPU / RAM</dt><dd>{selectedMonitoring?.capabilities.resources?.observation?.metrics?.cpu?.utilizationPercent ?? '—'} / {selectedMonitoring?.capabilities.resources?.observation?.metrics?.memory?.utilizationPercent ?? '—'}</dd>
                  <dt className="text-muted-foreground">Temperature</dt><dd>{selectedMonitoring?.capabilities.temperature?.observation?.metrics?.temperature?.[0]?.celsius ?? '—'}</dd>
                  <dt className="text-muted-foreground">Running Jobs</dt><dd>{selectedMonitoring?.capabilities.jobs?.observation?.metrics?.workload?.runningJobCount ?? '—'}</dd>
                  <dt className="text-muted-foreground">Active alarms</dt><dd>{selectedMonitoring?.capabilities.alarms?.observation?.alarms?.length ?? '—'}</dd>
                </dl>
              </div>
              <div>
                <p className="flex items-center gap-2 text-sm font-semibold"><Server className="size-4" />Related Events & Jobs</p>
                <div className="mt-3 space-y-2">
                  {related.length ? related.map((event) => (
                    <div key={event.eventId} className="rounded border p-3 text-xs">
                      <p className="font-medium">{event.title}</p>
                      <p className="text-muted-foreground">{event.checklistDate} · {event.jobs.join(', ') || 'No Job identified'}</p>
                    </div>
                  )) : <p className="rounded border border-dashed p-4 text-xs text-muted-foreground">No server snapshot allocation is currently related to this device.</p>}
                </div>
              </div>
            </section>
          )}
        </>
      ) : <p className="text-sm text-muted-foreground">Loading internal inventory…</p>}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return <div className="rounded-lg border bg-card/50 p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></div>;
}

function Filter({ label, value, setValue, options }: { label: string; value: string; setValue: (value: string) => void; options: string[] }) {
  return <Select value={value} onValueChange={setValue}>
    <SelectTrigger aria-label={label}><SelectValue placeholder={label} /></SelectTrigger>
    <SelectContent><SelectItem value="all">All {label}</SelectItem>{options.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}</SelectContent>
  </Select>;
}
