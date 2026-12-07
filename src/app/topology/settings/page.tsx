'use client';

import { CheckCircle2, FileUp, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TopologyBackButton } from '@/modules/live-event-topology/ui/topology-navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LocalXlsxEventProvider } from '@/modules/live-event-topology/adapters/local-xlsx/local-xlsx-event-provider';
import { useTopologyWorkspace, type SimulationScenario } from '@/modules/live-event-topology/ui/topology-provider';
import { useMonitoringClient } from '@/modules/monitoring-core/ui/monitoring-provider';

const sourceKey = 'headend-studio:topology:source-settings:v1';

type PersistedSourceSettings = {
  sourceUrl?: string;
  fileId?: string;
  month?: string;
  year?: string;
  day?: string;
  sourceType?: 'local-xlsx' | 'google-drive-xlsx';
  lastSync?: string;
};

export default function TopologySettingsPage() {
  const monitoring = useMonitoringClient();
  const { workspaceRevision, workspaceUpdatedAt, workspaceSyncStatus, importLocalWorkspace, events, setEvents, selectedEventId, setSelectedEventId, scenario, setScenario, lifecycleOverrides, setEventEnded, setEventDeleted, monitoringDate, setMonitoringDate, operationalCutoff, setOperationalCutoff, sourceStatus, setSourceStatus, sourceConfig, setSourceConfig } = useTopologyWorkspace();
  const { fileUrl: sourceUrl, fileId, month, year, type: sourceType } = sourceConfig;
  const setSourceUrl = (fileUrl: string) => setSourceConfig((current) => ({ ...current, fileUrl }));
  const setFileId = (fileId: string) => setSourceConfig((current) => ({ ...current, fileId }));
  const setMonth = (month: string) => setSourceConfig((current) => ({ ...current, month }));
  const setYear = (year: string) => setSourceConfig((current) => ({ ...current, year }));
  const setSourceType = (type: typeof sourceConfig.type) => setSourceConfig((current) => ({ ...current, type }));
  const [status, setStatus] = useState(
    sourceStatus.type === 'google-drive-xlsx' && sourceStatus.status === 'connected'
      ? `Google Drive snapshot đã sẵn sàng: ${sourceStatus.eventCount} Event.`
      : 'Chưa kết nối nguồn',
  );
  const [day, setDay] = useState('05');
  const [syncHistory, setSyncHistory] = useState<string[]>([]);
  const [lastFile, setLastFile] = useState<File>();
  const [connectionStatus, setConnectionStatus] = useState(
    sourceStatus.status === 'connected' ? 'connected' : 'Not Configured',
  );
  const [lastAttempt, setLastAttempt] = useState(sourceStatus.lastAttempt ?? '');
  const [lastSuccessfulSync, setLastSuccessfulSync] = useState(sourceStatus.lastSuccessfulSync ?? '');
  const [sourceVersion, setSourceVersion] = useState(sourceStatus.sourceVersion ?? '');
  const [errorMessage, setErrorMessage] = useState('');
  const [eventCount, setEventCount] = useState(sourceStatus.eventCount);
  const [worksheetCount, setWorksheetCount] = useState(sourceStatus.worksheetCount);
  const [passphrase, setPassphrase] = useState('');
  const [internalRole, setInternalRole] = useState<'viewer' | 'operator' | 'admin' | undefined>();
  const [authMessage, setAuthMessage] = useState('');
  const lastAutoSyncDay = useRef('');

  useEffect(() => {
    const stored = window.localStorage.getItem(sourceKey);
    if (!stored) return;
    try {
      const settings = JSON.parse(stored) as PersistedSourceSettings;
      setSourceConfig((current) => ({
        ...current,
        fileUrl: settings.sourceUrl ?? current.fileUrl,
        fileId: settings.fileId ?? current.fileId,
        month: settings.month ?? current.month,
        year: settings.year ?? current.year,
        type: settings.sourceType ?? current.type,
      }));
      setDay(settings.day ?? '05');
    } catch {
      window.localStorage.removeItem(sourceKey);
    }
  }, [setSourceConfig]);

  useEffect(() => {
    window.localStorage.setItem(sourceKey, JSON.stringify({
      sourceUrl,
      fileId,
      month,
      year,
      day,
      sourceType,
    } satisfies PersistedSourceSettings));
  }, [day, fileId, month, sourceType, sourceUrl, year]);

  useEffect(() => {
    void fetch('/api/topology/auth').then((response) => response.json()).then((result: { authenticated: boolean; role?: 'viewer' | 'operator' | 'admin' }) => {
      if (result.authenticated) setInternalRole(result.role);
    });
    const refreshStatus = () => fetch('/api/topology/drive/status')
      .then((response) => response.json() as Promise<{
        status: string; message: string; lastAttempt?: string; lastSuccess?: string; nextSync?: string;
        error?: string; stale?: boolean; eventCount?: number; sourceVersion?: string;
        snapshot?: { events: typeof events; revision: string };
      }>)
      .then((result) => {
        setConnectionStatus(result.status === 'not-configured' ? 'Not Configured' : result.status);
        setLastAttempt(result.lastAttempt ?? '');
        setLastSuccessfulSync(result.lastSuccess ?? '');
        setSourceVersion(result.sourceVersion ?? '');
        setEventCount(result.eventCount ?? 0);
        setErrorMessage(result.error ?? result.message);
        if (result.snapshot) setEvents(result.snapshot.events);
        if (result.status !== 'not-configured') {
          setSourceStatus((current) => ({
            ...current,
            type: 'google-drive-xlsx',
            status: result.status === 'connected' ? 'connected' : result.status === 'stale' ? 'stale' : result.status === 'no-data' ? 'error' : 'unknown',
            lastAttempt: result.lastAttempt,
            lastSuccessfulSync: result.lastSuccess,
            nextSync: result.nextSync,
            error: result.error,
            stale: result.stale,
            eventCount: result.eventCount ?? 0,
            sourceVersion: result.sourceVersion,
          }));
        }
      })
      .catch(() => {
        setConnectionStatus('Not Configured');
        setErrorMessage('Không xác định được trạng thái backend Drive.');
      });
    void refreshStatus();
    const timer = window.setInterval(() => void refreshStatus(), 30_000);
    return () => window.clearInterval(timer);
  }, [setEvents, setSourceStatus]);

  const login = async () => {
    const response = await fetch('/api/topology/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase }),
    });
    const result = await response.json() as { authenticated: boolean; role?: 'viewer' | 'operator' | 'admin'; message?: string };
    setPassphrase('');
    setInternalRole(result.authenticated ? result.role : undefined);
    setAuthMessage(result.message ?? (result.authenticated ? `Đã xác thực: ${result.role}` : 'Xác thực thất bại.'));
  };

  const driveRequest = async (operation: 'test' | 'sync') => {
    const attemptedAt = new Date().toISOString();
    setLastAttempt(attemptedAt);
    setSourceStatus((current) => ({ ...current, lastAttempt: attemptedAt }));
    setConnectionStatus('Testing');
    setErrorMessage('');
    if (operation === 'sync' && internalRole === 'admin') {
      const sourceResponse = await fetch('/api/topology/workspace/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expectedRevision: workspaceRevision,
          fileUrl: sourceUrl,
          fileId,
          month: Number(month),
          year: Number(year),
        }),
      });
      if (!sourceResponse.ok) {
        const sourceResult = await sourceResponse.json() as { code?: string };
        setConnectionStatus(sourceResponse.status === 409 ? 'Conflict' : 'Error');
        setErrorMessage(sourceResult.code ?? 'Canonical Drive source could not be saved.');
        return;
      }
    }
    const response = await fetch(`/api/topology/drive/${operation}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileUrl: sourceUrl,
        fileId,
        month: Number(month),
        year: Number(year),
        activeEventIds: Object.values(lifecycleOverrides)
          .filter((override) => override.status === 'active')
          .map((override) => override.eventId),
      }),
    });
    const result = await response.json() as {
      ok: boolean;
      status?: string;
      message?: string;
      fileId?: string;
      sourceVersion?: string;
      lastSuccessfulSync?: string;
      eventCount?: number;
      snapshot?: { events: typeof events; revision: string };
      metadata?: { sourceVersion?: string };
    };
    if (!response.ok || !result.ok) {
      setConnectionStatus(response.status === 401 ? 'Authorization Required' : 'Error');
      setErrorMessage(result.message ?? 'Drive request thất bại.');
      if (response.status !== 401) {
        setSourceStatus((current) => ({ ...current, type: 'google-drive-xlsx', status: 'error' }));
      }
      return;
    }
    if (result.fileId) setFileId(result.fileId);
    setSourceVersion(result.sourceVersion ?? result.metadata?.sourceVersion ?? '');
    if (operation === 'sync') setLastSuccessfulSync(result.lastSuccessfulSync ?? new Date().toISOString());
    setConnectionStatus(result.status ?? 'Connected');
    if (operation === 'sync' && result.snapshot) {
      const previousEventIds = new Set(events.map((event) => event.id));
      setEvents(result.snapshot.events);
      const requestedDate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
      const selected = result.snapshot.events.find((event) => event.id === selectedEventId)
        ?? result.snapshot.events.find((event) => event.checklistDate === monitoringDate)
        ?? result.snapshot.events.find((event) => event.checklistDate === requestedDate)
        ?? result.snapshot.events[0];
      if (selected) {
        setMonitoringDate(selected.checklistDate);
        setSelectedEventId(selected.id);
      }
      const worksheets = new Set(result.snapshot.events.map((event) => event.sourceCoordinates[0]?.worksheet).filter(Boolean));
      setEventCount(result.snapshot.events.length);
      setWorksheetCount(worksheets.size);
      setSourceStatus({
        type: 'google-drive-xlsx',
        status: 'connected',
        lastSuccessfulSync: result.lastSuccessfulSync,
        lastAttempt: attemptedAt,
        eventCount: result.snapshot.events.length,
        worksheetCount: worksheets.size,
        sourceVersion: result.sourceVersion,
      });
      if (result.snapshot.events.every((event) => previousEventIds.has(event.id))) {
        setStatus(`Google Drive sync hoàn tất, Event identity được giữ.`);
      } else {
        setStatus(`Google Drive sync ${result.eventCount ?? result.snapshot.events.length} Event.`);
      }
    }
  };

  const syncFile = useCallback(async (file: File) => {
    const startedAt = new Date();
    setStatus('Đang đọc XLSX cục bộ…');
    const provider = new LocalXlsxEventProvider(await file.arrayBuffer(), {
      sourceId: file.name,
      selectedMonth: Number(month),
      selectedYear: Number(year),
    });
    const snapshot = await provider.loadEvents();
    setEvents(snapshot.events);
    const requestedDate = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    const dates = new Set(snapshot.events.map((event) => event.checklistDate));
    const nextDate = dates.has(requestedDate) ? requestedDate : [...dates].sort()[0] ?? monitoringDate;
    setMonitoringDate(nextDate);
    const selected = snapshot.events.find((event) => event.checklistDate === nextDate);
    if (selected) setSelectedEventId(selected.id);
    setStatus(`Đồng bộ ${snapshot.events.length} Event; Checklist hiện tại ${nextDate.split('-').reverse().join('/')}`);
    setSyncHistory((items) => [`${startedAt.toLocaleString('vi-VN')} · ${snapshot.events.length} Event`, ...items].slice(0, 8));
    window.localStorage.setItem(sourceKey, JSON.stringify({ sourceUrl, fileId, month, year, day, sourceType, lastSync: startedAt.toISOString() } satisfies PersistedSourceSettings));
    setLastFile(file);
    setSourceStatus({
      type: 'local-xlsx',
      status: 'connected',
      lastSuccessfulSync: startedAt.toISOString(),
      lastAttempt: startedAt.toISOString(),
      eventCount: snapshot.events.length,
      worksheetCount: new Set(snapshot.events.map((event) => event.sourceCoordinates[0]?.worksheet).filter(Boolean)).size,
    });
  }, [day, fileId, month, monitoringDate, setEvents, setMonitoringDate, setSelectedEventId, setSourceStatus, sourceType, sourceUrl, year]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!lastFile) return;
      const now = new Date();
      const currentDay = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const hour = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hour12: false });
      if (hour === '05' && lastAutoSyncDay.current !== currentDay) {
        lastAutoSyncDay.current = currentDay;
        void syncFile(lastFile);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [lastFile, syncFile]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <div className="mb-2 flex items-center gap-2">
          <TopologyBackButton />
          <p className="text-xs text-muted-foreground">Live Event Topology</p>
        </div>
        <h1 className="text-xl font-semibold">Checklist Source & Simulation</h1>
        <p className="mt-1 text-xs text-muted-foreground">Workspace: <b>{workspaceSyncStatus}</b>{workspaceUpdatedAt ? ` · revision ${workspaceRevision} · ${workspaceUpdatedAt}` : ''}</p>
      </div>
      <section className="grid gap-4 rounded-lg border bg-card/50 p-4 lg:grid-cols-2">
        <div className="space-y-3">
          {!internalRole ? (
            <div className="rounded border border-amber-500/30 bg-amber-500/5 p-3">
              <Label htmlFor="internal-passphrase">Đăng nhập nội bộ</Label>
              <div className="mt-2 flex gap-2">
                <Input id="internal-passphrase" type="password" value={passphrase} onChange={(event) => setPassphrase(event.target.value)} placeholder="Passphrase của role được cấp" />
                <Button onClick={() => void login()} disabled={!passphrase}>Đăng nhập</Button>
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">Session được ký phía server và lưu trong HttpOnly cookie; không dùng LocalStorage.</p>
            </div>
          ) : (
            <p className="rounded border bg-background/50 p-3 text-xs">Đã xác thực: <b className="uppercase">{internalRole}</b></p>
          )}
          {authMessage && <p className="text-xs text-muted-foreground">{authMessage}</p>}
          <div>
            <Label>Checklist Source Type</Label>
            <Select value={sourceType} onValueChange={(value) => {
              const next = value as typeof sourceType;
              if (next !== sourceType && events.length > 0 && !window.confirm('Chuyển nguồn Checklist sẽ thay Event snapshot hiện tại. Lifecycle và override chỉ áp dụng lại khi identity tương thích. Tiếp tục?')) return;
              setSourceType(next);
            }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="local-xlsx">Local XLSX</SelectItem>
                <SelectItem value="google-drive-xlsx">Google Drive XLSX</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Label htmlFor="source-url">Link Checklist</Label>
          <Input id="source-url" value={sourceUrl} disabled={sourceType === 'google-drive-xlsx' && internalRole !== 'admin'} onChange={(event) => setSourceUrl(event.target.value)} placeholder="Google Drive link (server-controlled allowlist)" />
          {sourceType === 'google-drive-xlsx' && (
            <div>
              <Label htmlFor="drive-file-id">File ID</Label>
              <Input id="drive-file-id" value={fileId} disabled={internalRole !== 'admin'} onChange={(event) => setFileId(event.target.value)} placeholder="Có thể để trống khi dùng URL" />
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div><Label>Tháng</Label><Input value={month} onChange={(event) => setMonth(event.target.value)} /></div>
            <div><Label>Năm</Label><Input value={year} onChange={(event) => setYear(event.target.value)} /></div>
            <div><Label>Ngày</Label><Input value={day} onChange={(event) => setDay(event.target.value)} /></div>
          </div>
          <div>
            <Label htmlFor="operational-cutoff">Operational Day Cutoff</Label>
            <Input id="operational-cutoff" type="time" value={operationalCutoff} onChange={(event) => setOperationalCutoff(event.target.value)} />
            <p className="mt-1 text-[10px] text-muted-foreground">Asia/Ho_Chi_Minh · chỉ chọn ngày vận hành mặc định, không đổi checklistDate.</p>
          </div>
          <div className="flex gap-2">
            {sourceType === 'google-drive-xlsx' ? (
              <>
                <Button variant="outline" disabled={!internalRole} onClick={() => void driveRequest('test')}><CheckCircle2 className="mr-2 size-4" />Test Connection</Button>
                <Button variant="outline" disabled={!internalRole || internalRole === 'viewer'} onClick={() => void driveRequest('sync')}><RefreshCw className="mr-2 size-4" />Sync Now</Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setStatus(sourceUrl ? 'Chưa dùng Google Drive. Chọn source Google Drive XLSX.' : 'Chưa có link Checklist.')}><CheckCircle2 className="mr-2 size-4" />Kiểm tra</Button>
                <Button variant="outline" disabled={!lastFile} onClick={() => lastFile && void syncFile(lastFile)}><RefreshCw className="mr-2 size-4" />Đồng bộ ngay</Button>
                <Button asChild><label className="cursor-pointer"><FileUp className="mr-2 size-4" />Import XLSX<input className="hidden" type="file" accept=".xlsx" onChange={(event) => { const file = event.target.files?.[0]; if (file) void syncFile(file); }} /></label></Button>
              </>
            )}
          </div>
          {sourceType === 'google-drive-xlsx' && (
            <div className="grid gap-2 rounded border bg-background/50 p-3 text-xs sm:grid-cols-2">
              <p>Status<br /><b>{connectionStatus}</b></p>
              <p>Source Version<br /><b className="break-all font-mono">{sourceVersion || '—'}</b></p>
              <p>Last Attempt<br /><b>{lastAttempt || '—'}</b></p>
              <p>Last Successful Sync<br /><b>{lastSuccessfulSync || '—'}</b></p>
              <p>Next Sync<br /><b>{sourceStatus.nextSync || '—'}</b></p>
              <p>Stale<br /><b>{sourceStatus.stale ? 'Yes' : 'No'}</b></p>
              <p>Event Count<br /><b>{eventCount || sourceStatus.eventCount || 0}</b></p>
              <p>Worksheet Count<br /><b>{worksheetCount || sourceStatus.worksheetCount || 0}</b></p>
            </div>
          )}
          {errorMessage && <p className="rounded border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-500">{errorMessage}</p>}
          <p className="rounded border bg-background/50 p-3 text-xs text-muted-foreground">{status}</p>
          <p className="text-[10px] text-muted-foreground">Workbook được xử lý trong trình duyệt, không upload server, không copy vào repository/public và không lưu raw bytes vào LocalStorage.</p>
          {sourceType === 'google-drive-xlsx' && <p className="text-[10px] text-muted-foreground">Scheduler chạy trong server. Snapshot chỉ nằm trong RAM; restart sẽ tự resync và hiển thị No Data cho tới khi có snapshot tốt.</p>}
          <Button variant="outline" size="sm" disabled={workspaceSyncStatus !== 'ready'} onClick={() => void importLocalWorkspace()}>Import Local Lifecycle</Button>
        </div>
        <div className="space-y-3">
          <p className="text-sm font-semibold">Lịch sử đồng bộ</p>
          <div className="min-h-40 rounded border bg-background/50 p-3 text-xs">
            {syncHistory.length ? syncHistory.map((item) => <p key={item} className="border-b py-2 last:border-0">{item}</p>) : <p className="text-muted-foreground">Chưa có lần đồng bộ cục bộ.</p>}
          </div>
          <p className="text-xs text-muted-foreground">Google Drive được kiểm tra nền mỗi 5 phút theo cấu hình server. Local XLSX vẫn cần trang mở và chỉ là fallback vận hành.</p>
        </div>
      </section>
      <section className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div><h2 className="font-semibold">Simulation Lab</h2><p className="text-xs text-muted-foreground">Chỉ tác động UI; không gọi thiết bị thật.</p></div>
          <Select value={scenario} onValueChange={(value) => setScenario(value as SimulationScenario)}>
            <SelectTrigger className="ml-auto w-64"><SelectValue /></SelectTrigger>
            <SelectContent>
              {['normal', 'cpu-anomaly', 'device-offline', 'input-loss', 'job-error', 'nea-live-warning', 'shared-device-failure', 'recovery'].map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </section>
      <section className="rounded-lg border bg-card/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold">Monitoring Engine</h2>
            <p className="text-xs text-muted-foreground">Read-only status. Real provider polling remains disabled.</p>
          </div>
          <span className="text-xs">{monitoring.status} · {monitoring.lastUpdatedAt ?? 'No update'}</span>
        </div>
        <div className="mt-3 grid gap-2 text-xs sm:grid-cols-4">
          <EngineMetric label="Engine running" value={String(monitoring.engine?.running ?? false)} />
          <EngineMetric label="Real polling" value={String(monitoring.engine?.realPollingEnabled ?? false)} />
          <EngineMetric label="Providers" value={monitoring.engine?.providerCount ?? 0} />
          <EngineMetric label="Planned tasks" value={monitoring.engine?.taskCount ?? 0} />
          <EngineMetric label="Executable tasks" value={monitoring.engine?.realPollingEnabled ? monitoring.engine?.taskCount ?? 0 : 0} />
          <EngineMetric label="Continuous" value={monitoring.engine?.policies?.continuous ?? 0} />
          <EngineMetric label="Event-driven active" value={monitoring.engine?.policies?.eventDriven ?? 0} />
          <EngineMetric label="Not monitored / cache" value={`${monitoring.engine?.policies?.notMonitored ?? 0} / ${monitoring.engine?.state.length ?? 0}`} />
        </div>
      </section>
      <section className="rounded-lg border bg-card/50 p-4">
        <div className="mb-3 flex items-center gap-2"><Trash2 className="size-4" /><h2 className="font-semibold">Event đã xóa / Lifecycle</h2></div>
        {Object.values(lifecycleOverrides).some((override) => override.status !== 'active') ? (
          <div className="space-y-2">
            {events.filter((event) => lifecycleOverrides[event.id] && lifecycleOverrides[event.id].status !== 'active').map((event) => (
              <div key={event.id} className="flex flex-wrap items-center gap-2 rounded border p-3 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{event.title}</p>
                  <p className="text-muted-foreground">{event.id} · {lifecycleOverrides[event.id].status}</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => {
                  setEventDeleted(event.id, false);
                  setEventEnded(event.id, false);
                }}><RotateCcw className="mr-2 size-4" />Khôi phục</Button>
              </div>
            ))}
            {Object.values(lifecycleOverrides)
              .filter((override) => override.status !== 'active' && !events.some((event) => event.id === override.eventId))
              .map((override) => (
                <div key={override.eventId} className="flex flex-wrap items-center gap-2 rounded border p-3 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">Event chưa nạp lại từ Checklist</p>
                    <p className="text-muted-foreground">{override.eventId} · {override.status}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => {
                    setEventDeleted(override.eventId, false);
                    setEventEnded(override.eventId, false);
                  }}><RotateCcw className="mr-2 size-4" />Khôi phục</Button>
                </div>
              ))}
          </div>
        ) : <p className="text-xs text-muted-foreground">Không có Event đã kết thúc hoặc đã xóa trong phiên hiện tại.</p>}
        <p className="mt-3 text-[10px] text-muted-foreground">Khôi phục một Event không sửa Checklist nguồn. Sau reload, hãy import lại cùng file để hiện tên Event; lifecycle metadata vẫn được giữ theo Event ID.</p>
      </section>
    </div>
  );
}

function EngineMetric({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded border p-3"><p className="text-muted-foreground">{label}</p><b className="mt-1 block">{value}</b></div>;
}
