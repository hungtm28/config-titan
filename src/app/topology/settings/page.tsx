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

const sourceKey = 'headend-studio:topology:source-settings:v1';

export default function TopologySettingsPage() {
  const { events, setEvents, setSelectedEventId, scenario, setScenario, lifecycleOverrides, setEventEnded, setEventDeleted, monitoringDate, setMonitoringDate, operationalCutoff, setOperationalCutoff } = useTopologyWorkspace();
  const [sourceUrl, setSourceUrl] = useState('');
  const [month, setMonth] = useState('12');
  const [year, setYear] = useState('2026');
  const [status, setStatus] = useState('Chưa kết nối nguồn');
  const [day, setDay] = useState('05');
  const [syncHistory, setSyncHistory] = useState<string[]>([]);
  const [lastFile, setLastFile] = useState<File>();
  const [sourceType, setSourceType] = useState<'local-xlsx' | 'google-drive-xlsx'>('local-xlsx');
  const [fileId, setFileId] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('Not Configured');
  const [lastAttempt, setLastAttempt] = useState('');
  const [lastSuccessfulSync, setLastSuccessfulSync] = useState('');
  const [sourceVersion, setSourceVersion] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const lastAutoSyncDay = useRef('');

  useEffect(() => {
    void fetch('/api/topology/drive/status')
      .then((response) => response.json() as Promise<{ status: string; message: string }>)
      .then((result) => {
        setConnectionStatus(result.status === 'not-configured' ? 'Not Configured' : 'Protected');
        setErrorMessage(result.message);
      })
      .catch(() => {
        setConnectionStatus('Not Configured');
        setErrorMessage('Không xác định được trạng thái backend Drive.');
      });
  }, []);

  const driveRequest = async (operation: 'test' | 'sync') => {
    setLastAttempt(new Date().toISOString());
    setConnectionStatus('Testing');
    setErrorMessage('');
    const response = await fetch(`/api/topology/drive/${operation}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileUrl: sourceUrl, fileId, month: Number(month), year: Number(year) }),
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
      return;
    }
    if (result.fileId) setFileId(result.fileId);
    setSourceVersion(result.sourceVersion ?? result.metadata?.sourceVersion ?? '');
    if (operation === 'sync') setLastSuccessfulSync(result.lastSuccessfulSync ?? new Date().toISOString());
    setConnectionStatus(result.status ?? 'Connected');
    if (operation === 'sync' && result.snapshot) {
      setEvents(result.snapshot.events);
      const selected = result.snapshot.events.find((event) => event.checklistDate === monitoringDate) ?? result.snapshot.events[0];
      if (selected) {
        setMonitoringDate(selected.checklistDate);
        setSelectedEventId(selected.id);
      }
      setStatus(`Google Drive sync ${result.eventCount ?? result.snapshot.events.length} Event.`);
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
    window.localStorage.setItem(sourceKey, JSON.stringify({ sourceUrl, month, year, day, lastSync: startedAt.toISOString() }));
    setLastFile(file);
  }, [day, month, monitoringDate, setEvents, setMonitoringDate, setSelectedEventId, sourceUrl, year]);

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
      </div>
      <section className="grid gap-4 rounded-lg border bg-card/50 p-4 lg:grid-cols-2">
        <div className="space-y-3">
          <div>
            <Label>Checklist Source Type</Label>
            <Select value={sourceType} onValueChange={(value) => setSourceType(value as typeof sourceType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="local-xlsx">Local XLSX</SelectItem>
                <SelectItem value="google-drive-xlsx">Google Drive XLSX</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Label htmlFor="source-url">Link Checklist</Label>
          <Input id="source-url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="Google Drive link (chỉ lưu cấu hình local)" />
          {sourceType === 'google-drive-xlsx' && (
            <div>
              <Label htmlFor="drive-file-id">File ID</Label>
              <Input id="drive-file-id" value={fileId} onChange={(event) => setFileId(event.target.value)} placeholder="Có thể để trống khi dùng URL" />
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
                <Button variant="outline" onClick={() => void driveRequest('test')}><CheckCircle2 className="mr-2 size-4" />Test Connection</Button>
                <Button variant="outline" onClick={() => void driveRequest('sync')}><RefreshCw className="mr-2 size-4" />Sync Now</Button>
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
            </div>
          )}
          {errorMessage && <p className="rounded border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-500">{errorMessage}</p>}
          <p className="rounded border bg-background/50 p-3 text-xs text-muted-foreground">{status}</p>
          <p className="text-[10px] text-muted-foreground">Workbook được xử lý trong trình duyệt, không upload server, không copy vào repository/public và không lưu raw bytes vào LocalStorage.</p>
        </div>
        <div className="space-y-3">
          <p className="text-sm font-semibold">Lịch sử đồng bộ</p>
          <div className="min-h-40 rounded border bg-background/50 p-3 text-xs">
            {syncHistory.length ? syncHistory.map((item) => <p key={item} className="border-b py-2 last:border-0">{item}</p>) : <p className="text-muted-foreground">Chưa có lần đồng bộ cục bộ.</p>}
          </div>
          <p className="text-xs text-muted-foreground">Khi file đã được import và trang còn mở, hệ thống tự đồng bộ lại lúc 05:00 (Asia/Ho_Chi_Minh). Đồng bộ nền sau khi đóng tab cần server job trong Phase sau.</p>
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
