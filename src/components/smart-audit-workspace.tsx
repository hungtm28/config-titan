'use client';

import * as React from 'react';
import {
  ColumnDef,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  SortingState,
  useReactTable,
} from '@tanstack/react-table';
import { Download, FileJson2, Play, Search, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/page-header';
import { parseJsonDocument } from '@/lib/comparison/json-utils';
import { detectTemplateDrift, getDriftLabel } from '@/lib/standard-profiles/drift';
import { extractStandardProfileJobs } from '@/lib/standard-profiles/extractor';
import { listStandardProfiles } from '@/lib/standard-profiles/repository';
import { runSmartAudit } from '@/lib/smart-audit/engine';
import {
  exportAuditReportCsv,
  exportAuditReportJson,
  exportFullProfileCsv,
  exportLegacyAuditCsv,
  exportMismatchCsv,
} from '@/lib/smart-audit/export';
import type {
  AuditCategories,
  AuditEntityType,
  AuditReport,
  AuditRow,
  AuditStatus,
  ManualAuditMapping,
} from '@/lib/smart-audit/types';
import type { StandardProfileJob, StandardProfileSet } from '@/lib/standard-profiles/types';
import type { TemplateCatalogEntry } from '@/lib/template-catalog';

type DisplayRow = {
  id: string;
  file: string;
  jobName: string;
  referenceJobName: string;
  codec: string;
  track: string;
  variant: string;
  profile: string;
  category: string;
  parameter: string;
  expected: string;
  actual: string;
  status: AuditStatus;
  baseResolution: string;
  bitrate: string;
  frameRate: string;
  gop: string;
  frameType: string;
  quality: string;
  logoVariant: string;
  logoTrack: string;
  output: string;
  details: string;
};

type Mode = 'inspect' | 'current-template' | 'saved-standard';

const INITIAL_CATEGORIES: AuditCategories = {
  video: true,
  audio: true,
  output: true,
  other: true,
};

const columns: ColumnDef<DisplayRow>[] = [
  { accessorKey: 'file', header: 'File', size: 170, minSize: 140 },
  { accessorKey: 'jobName', header: 'Job Name', size: 190, minSize: 150 },
  { accessorKey: 'referenceJobName', header: 'Reference Job', size: 190, minSize: 150 },
  { accessorKey: 'track', header: 'Track', size: 160, minSize: 130 },
  { accessorKey: 'variant', header: 'Variant Index', size: 120, minSize: 100 },
  { accessorKey: 'profile', header: 'Profile', size: 190, minSize: 150 },
  { accessorKey: 'parameter', header: 'Parameter', size: 190, minSize: 140 },
  { accessorKey: 'expected', header: 'Expected Value', size: 210, minSize: 160 },
  { accessorKey: 'actual', header: 'Actual Value', size: 210, minSize: 160 },
  { accessorKey: 'status', header: 'Status', size: 120, minSize: 110 },
  { accessorKey: 'baseResolution', header: 'Base Resolution', size: 150, minSize: 130 },
  { accessorKey: 'codec', header: 'Codec', size: 110, minSize: 100 },
  { accessorKey: 'bitrate', header: 'Bitrate', size: 120, minSize: 110 },
  { accessorKey: 'frameRate', header: 'Frame Rate', size: 120, minSize: 110 },
  { accessorKey: 'gop', header: 'GOP Size', size: 110, minSize: 100 },
  { accessorKey: 'frameType', header: 'Frame Type', size: 130, minSize: 115 },
  { accessorKey: 'quality', header: 'Quality / CPU Tuning', size: 180, minSize: 160 },
  { accessorKey: 'logoVariant', header: 'Enabled Logos (Variant)', size: 190, minSize: 165 },
  { accessorKey: 'logoTrack', header: 'Enabled Logos (Track)', size: 190, minSize: 165 },
  { accessorKey: 'output', header: 'Output / Type', size: 160, minSize: 130 },
  { accessorKey: 'details', header: 'Details', size: 110, minSize: 100 },
];

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Unexpected audit error.';
}

function fieldText(field: AuditRow['actual']): string {
  if (field.status === 'known') {
    return typeof field.value === 'string' ? field.value : JSON.stringify(field.value);
  }
  if (field.status === 'unknown') return `Unknown: ${field.reason}`;
  if (field.status === 'not-applicable') return 'Not applicable';
  return 'Missing';
}

function valueForParameter(row: AuditRow, names: string[]): string {
  return names.includes(row.parameter) ? fieldText(row.actual) : '';
}

function toDisplayRows(
  report: AuditReport,
  fileName: string,
  actualJobs: StandardProfileJob[],
): DisplayRow[] {
  return report.rows.map((row) => {
    const job = actualJobs.find((candidate) => candidate.index === row.jobIndex);
    const codec = row.parameter === 'codec'
      ? fieldText(row.actual)
      : job?.codecs.join(', ') ?? '';
    const details = [
      row.expected.status === 'known' ? `Reference path: ${row.expected.sourcePath}` : '',
      row.actual.status === 'known' ? `Actual path: ${row.actual.sourcePath}` : '',
      row.expected.status === 'unknown' ? `Reference: ${row.expected.reason}` : '',
      row.actual.status === 'unknown' ? `Actual: ${row.actual.reason}` : '',
      row.detail ?? '',
    ].filter(Boolean).join('\n');
    return {
      id: row.id,
      file: fileName,
      jobName: row.jobName,
      referenceJobName: row.referenceJobName ?? '',
      codec,
      track: row.track,
      variant: row.variant,
      profile: row.profile,
      category: row.category,
      parameter: row.parameter,
      expected: fieldText(row.expected),
      actual: fieldText(row.actual),
      status: row.status,
      baseResolution: valueForParameter(row, ['baseResolution', 'resolution']),
      bitrate: valueForParameter(row, [
        'bitrate',
        'AACParameters.BitRate',
        'AACParameters.Bitrates',
        'DolbyParameters.BitRate',
        'DolbyParameters.Bitrates',
        'MPEGL2Parameters.BitRate',
        'MPEGL2Parameters.Bitrates',
        'MPEGHParameters.BitRate',
      ]),
      frameRate: valueForParameter(row, ['frameRate', 'frameRateNumerator', 'frameRateDenominator']),
      gop: valueForParameter(row, ['gopSize']),
      frameType: valueForParameter(row, ['frameType']),
      quality: valueForParameter(row, ['videoQuality', 'cpuTuning']),
      logoVariant: row.entityType === 'video-variant' ? valueForParameter(row, ['logoEnabled']) : '',
      logoTrack: row.entityType === 'video-track' ? valueForParameter(row, ['logoEnabled']) : '',
      output: valueForParameter(row, ['outputType', 'formatConfigurationType']),
      details,
    };
  });
}

function downloadFile(filename: string, content: string, contentType: string): void {
  const blob = new Blob([content], { type: contentType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function templateUrl(filename: string): string {
  return `/templates/${filename.split('/').map(encodeURIComponent).join('/')}`;
}

function statusClass(status: AuditStatus): string {
  if (status === 'PASS' || status === 'INSPECTED') return 'border-emerald-500/30 text-emerald-700 dark:text-emerald-300';
  if (status === 'MISMATCH' || status === 'EXTRA') return 'border-destructive/40 text-destructive';
  if (status === 'MISSING' || status === 'UNKNOWN' || status === 'UNMATCHED' || status === 'AMBIGUOUS') {
    return 'border-amber-500/40 text-amber-700 dark:text-amber-300';
  }
  return 'border-border text-muted-foreground';
}

function jobName(job: StandardProfileJob): string {
  if (job.name.status === 'known') return String(job.name.value);
  if (job.templateName.status === 'known') return String(job.templateName.value);
  return `Job ${job.index + 1}`;
}

type ManualChoice = { id: string; label: string; parentId?: string };

function manualParentChoices(
  job: StandardProfileJob | undefined,
  entityType: AuditEntityType,
): ManualChoice[] {
  if (!job) return [];
  const tracks = entityType === 'video-variant' ? job.videoTracks
    : entityType === 'audio-variant' ? job.audioTracks : [];
  return tracks.map((track) => ({
    id: `${job.id}/${track.id}`,
    label: `${entityType === 'video-variant' ? 'Video' : 'Audio'} Track ${track.index + 1}`,
  }));
}

function manualEntityChoices(
  job: StandardProfileJob | undefined,
  entityType: AuditEntityType,
  parentId: string,
): ManualChoice[] {
  if (!job) return [];
  if (entityType === 'job') return [{ id: job.id, label: jobName(job) }];
  if (entityType === 'video-track' || entityType === 'audio-track') {
    const tracks = entityType === 'video-track' ? job.videoTracks : job.audioTracks;
    return tracks.map((track) => ({
      id: `${job.id}/${track.id}`,
      label: `${entityType === 'video-track' ? 'Video' : 'Audio'} Track ${track.index + 1}`,
    }));
  }
  if (entityType === 'video-variant' || entityType === 'audio-variant') {
    const tracks = entityType === 'video-variant' ? job.videoTracks : job.audioTracks;
    const track = tracks.find((candidate) => `${job.id}/${candidate.id}` === parentId);
    return (track?.variants ?? []).map((variant) => ({
      id: `${parentId}/${variant.id}`,
      label: `Variant ${variant.index + 1}`,
    }));
  }
  if (entityType === 'format-configuration') {
    return (job.formatConfigurations ?? []).map((configuration) => ({
      id: `${job.id}/${configuration.id}`,
      label: `Format Configuration ${configuration.index + 1}`,
    }));
  }
  return job.profiles.map((profile) => ({
    id: `${job.id}/${profile.id}`,
    label: `Format ${profile.formatIndex + 1} / Muxer Profile ${profile.index + 1}`,
  }));
}

export function SmartAuditWorkspace({
  catalogEntries,
  availableTemplates,
}: {
  catalogEntries: TemplateCatalogEntry[];
  availableTemplates: TemplateCatalogEntry[];
}) {
  const manualEntityLabels: Record<AuditEntityType, string> = {
    job: 'Job',
    'video-track': 'Video Track',
    'audio-track': 'Audio Track',
    'video-variant': 'Video Variant',
    'audio-variant': 'Audio Variant',
    'format-configuration': 'Format Configuration',
    'muxer-profile': 'Muxer Profile',
  };
  const [mode, setMode] = React.useState<Mode>('current-template');
  const [fileName, setFileName] = React.useState('');
  const [actualJobs, setActualJobs] = React.useState<StandardProfileJob[]>([]);
  const [referenceJobs, setReferenceJobs] = React.useState<StandardProfileJob[]>([]);
  const [selectedTemplate, setSelectedTemplate] = React.useState(availableTemplates[0]?.filename ?? '');
  const [profiles, setProfiles] = React.useState<StandardProfileSet[]>([]);
  const [selectedStandardId, setSelectedStandardId] = React.useState('');
  const [referenceInfo, setReferenceInfo] = React.useState<AuditReport['reference']>(null);
  const [report, setReport] = React.useState<AuditReport | null>(null);
  const [categories, setCategories] = React.useState<AuditCategories>(INITIAL_CATEGORIES);
  const [manualMappings, setManualMappings] = React.useState<ManualAuditMapping[]>([]);
  const [manualEntityType, setManualEntityType] = React.useState<AuditEntityType>('job');
  const [manualSourceJob, setManualSourceJob] = React.useState('');
  const [manualReferenceJob, setManualReferenceJob] = React.useState('');
  const [manualSourceParentId, setManualSourceParentId] = React.useState('');
  const [manualReferenceParentId, setManualReferenceParentId] = React.useState('');
  const [manualSourceEntityId, setManualSourceEntityId] = React.useState('');
  const [manualReferenceEntityId, setManualReferenceEntityId] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [jobFilter, setJobFilter] = React.useState('all');
  const [codecFilter, setCodecFilter] = React.useState('all');
  const [profileFilter, setProfileFilter] = React.useState('all');
  const [categoryFilter, setCategoryFilter] = React.useState('all');
  const [mismatchOnly, setMismatchOnly] = React.useState(false);
  const [fullResults, setFullResults] = React.useState(true);
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [expandedRows, setExpandedRows] = React.useState<Set<string>>(new Set());
  const [error, setError] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    listStandardProfiles()
      .then((items) => {
        if (active) setProfiles(items);
      })
      .catch((loadError: unknown) => {
        if (active) setError(`Unable to load Saved Standards from this browser: ${errorText(loadError)}`);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedStandard = profiles.find((profile) => profile.standardId === selectedStandardId) ?? null;
  const selectedDrift = selectedStandard
    ? detectTemplateDrift(selectedStandard, catalogEntries)
    : null;

  const onFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError('');
    setMessage('');
    setReport(null);
    try {
      const parsed = parseJsonDocument(await file.text());
      const jobs = extractStandardProfileJobs(parsed);
      setFileName(file.name);
      setActualJobs(jobs);
      setReferenceJobs([]);
      setManualMappings([]);
      setMessage(`Loaded ${jobs.length} Job(s) and extracted all supported tracks and profiles.`);
      if (mode === 'inspect') {
        setReport(runSmartAudit({
          mode: 'inspect',
          actualJobs: jobs,
          reference: null,
          categories,
        }));
      }
    } catch (parseError) {
      setFileName('');
      setActualJobs([]);
      setReport(null);
      setError(`Invalid or unsupported JSON: ${errorText(parseError)}`);
    } finally {
      setBusy(false);
    }
  };

  const runAudit = async () => {
    if (actualJobs.length === 0) {
      setError('Upload a supported JSON configuration before running the audit.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (mode === 'inspect') {
        const inspection = runSmartAudit({
          mode,
          actualJobs,
          reference: null,
          categories,
        });
        setReferenceJobs([]);
        setReferenceInfo(null);
        setReport(inspection);
        setMessage('Profile inspection completed.');
        return;
      }
      let nextReferenceJobs: StandardProfileJob[];
      let nextReference: AuditReport['reference'];
      if (mode === 'current-template') {
        const entry = availableTemplates.find((item) => item.filename === selectedTemplate);
        if (!entry) throw new Error('Choose a valid, enabled template from the shared catalog.');
        const response = await fetch(templateUrl(entry.filename), { cache: 'no-store' });
        if (!response.ok) throw new Error(`Template file request failed (${response.status}).`);
        nextReferenceJobs = extractStandardProfileJobs(await response.json());
        nextReference = {
          label: entry.displayName,
          filename: entry.filename,
          contentHash: entry.contentHash,
          templateRevision: entry.templateRevision,
          driftStatus: 'current-template',
        };
      } else {
        const profile = profiles.find((item) => item.standardId === selectedStandardId);
        if (!profile) throw new Error('Choose a Saved Standard from this browser.');
        nextReferenceJobs = profile.jobs;
        const drift = detectTemplateDrift(profile, catalogEntries);
        nextReference = {
          label: profile.standardName,
          filename: profile.templateSource.filename,
          contentHash: profile.templateSource.contentHash,
          templateRevision: profile.templateSource.templateRevision,
          driftStatus: getDriftLabel(drift.status),
        };
      }
      setReferenceJobs(nextReferenceJobs);
      setReferenceInfo(nextReference);
      const nextReport = runSmartAudit({
        mode,
        actualJobs,
        referenceJobs: nextReferenceJobs,
        reference: nextReference,
        categories,
        manualMappings,
      });
      setReport(nextReport);
      setMessage('Audit completed. Review coverage and unresolved entities before interpreting PASS values.');
    } catch (auditError) {
      setReport(null);
      setError(errorText(auditError));
    } finally {
      setBusy(false);
    }
  };

  const manualSourceJobObject = actualJobs.find((job) => job.index === Number(manualSourceJob));
  const manualReferenceJobObject = referenceJobs.find((job) => job.index === Number(manualReferenceJob));
  const sourceParentChoices = manualParentChoices(manualSourceJobObject, manualEntityType);
  const referenceParentChoices = manualParentChoices(manualReferenceJobObject, manualEntityType);
  const sourceManualChoices = manualEntityChoices(
    manualSourceJobObject,
    manualEntityType,
    manualSourceParentId,
  );
  const referenceManualChoices = manualEntityChoices(
    manualReferenceJobObject,
    manualEntityType,
    manualReferenceParentId,
  );

  const addManualMapping = () => {
    if (!manualSourceJob || !manualReferenceJob) {
      setError('Select both an actual Job and a reference Job before adding a manual mapping.');
      return;
    }
    const sourceIndex = Number(manualSourceJob);
    const referenceIndex = Number(manualReferenceJob);
    const sourceEntityId = manualEntityType === 'job'
      ? manualSourceJobObject?.id ?? ''
      : manualSourceEntityId;
    const referenceEntityId = manualEntityType === 'job'
      ? manualReferenceJobObject?.id ?? ''
      : manualReferenceEntityId;
    const isVariant = manualEntityType === 'video-variant' || manualEntityType === 'audio-variant';
    if (
      !Number.isInteger(sourceIndex) ||
      !Number.isInteger(referenceIndex) ||
      !sourceEntityId ||
      !referenceEntityId ||
      (isVariant && (!manualSourceParentId || !manualReferenceParentId))
    ) {
      setError('Select an actual and reference entity at the same hierarchy level.');
      return;
    }
    if (manualMappings.some((mapping) =>
      mapping.entityType === manualEntityType &&
      mapping.sourceJobIndex === sourceIndex &&
      mapping.referenceJobIndex === referenceIndex &&
      mapping.sourceParentId === (isVariant ? manualSourceParentId : undefined) &&
      mapping.referenceParentId === (isVariant ? manualReferenceParentId : undefined) &&
      (mapping.sourceEntityId === sourceEntityId || mapping.referenceEntityId === referenceEntityId))) {
      setError('That manual mapping would reuse an entity already mapped at this level.');
      return;
    }
    setManualMappings((current) => [
      ...current,
      {
        entityType: manualEntityType,
        sourceJobIndex: sourceIndex,
        referenceJobIndex: referenceIndex,
        sourceEntityId,
        referenceEntityId,
        ...(isVariant
          ? {
            sourceParentId: manualSourceParentId,
            referenceParentId: manualReferenceParentId,
          }
          : {}),
      },
    ]);
    setError('');
    setMessage('Manual mapping added. Run the audit again to apply it.');
  };

  const removeManualMapping = (target: ManualAuditMapping) => {
    setManualMappings((current) => current.filter((mapping) =>
      mapping !== target));
  };

  const clearAudit = () => {
    setFileName('');
    setActualJobs([]);
    setReferenceJobs([]);
    setReferenceInfo(null);
    setReport(null);
    setManualMappings([]);
    setError('');
    setMessage('');
  };

  const allRows = React.useMemo(
    () => report ? toDisplayRows(report, fileName, actualJobs) : [],
    [actualJobs, fileName, report],
  );
  const codecOptions = [...new Set(allRows.map((row) => row.codec).filter(Boolean))].sort();
  const profileOptions = [...new Set(allRows.map((row) => row.profile).filter(Boolean))].sort();
  const jobOptions = [...new Set(allRows.map((row) => row.jobName).filter(Boolean))].sort();
  const visibleRows = allRows.filter((row) => {
    if (jobFilter !== 'all' && row.jobName !== jobFilter) return false;
    if (codecFilter !== 'all' && row.codec !== codecFilter) return false;
    if (profileFilter !== 'all' && row.profile !== profileFilter) return false;
    if (categoryFilter !== 'all' && row.category !== categoryFilter) return false;
    if (mismatchOnly && row.status !== 'MISMATCH') return false;
    if (!fullResults && ['PASS', 'INSPECTED', 'NOT APPLICABLE'].includes(row.status)) return false;
    const searchText = [
      row.file, row.jobName, row.track, row.variant, row.profile, row.category,
      row.referenceJobName, row.parameter, row.expected, row.actual, row.status,
    ].join(' ').toLocaleLowerCase();
    return !search.trim() || searchText.includes(search.trim().toLocaleLowerCase());
  });

  const table = useReactTable({
    data: visibleRows,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    columnResizeMode: 'onChange',
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageIndex: 0, pageSize: 50 } },
  });

  React.useEffect(() => {
    table.setPageIndex(0);
  }, [categoryFilter, codecFilter, fullResults, jobFilter, mismatchOnly, profileFilter, search, table]);

  const categoryControls: Array<{ key: keyof AuditCategories; label: string }> = [
    { key: 'video', label: 'Video' },
    { key: 'audio', label: 'Audio' },
    { key: 'output', label: 'Output' },
    { key: 'other', label: 'Other' },
  ];

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
      <PageHeader
        eyebrow="Configuration / Analysis"
        title="Smart Audit Profile"
        description="Inspect full TITAN profiles or compare an uploaded configuration against a current template or personal Standard snapshot."
      />

      <Card>
        <CardHeader className="gap-3 p-3 sm:px-4">
          <CardTitle className="text-sm">Audit setup</CardTitle>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Audit Mode
              <select
                aria-label="Audit Mode"
                value={mode}
                onChange={(event) => {
                  setMode(event.target.value as Mode);
                  setReport(null);
                  setError('');
                  setMessage('');
                }}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="inspect">Inspect Profiles</option>
                <option value="current-template">Audit against Current Template</option>
                <option value="saved-standard">Audit against Saved Standard</option>
              </select>
            </label>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Actual Configuration File
              <Input
                type="file"
                accept=".json,application/json"
                aria-label="Actual Configuration File"
                onChange={onFileChange}
                onClick={(event) => {
                  event.currentTarget.value = '';
                }}
                className="h-9 text-sm"
              />
            </label>
            {mode === 'current-template' && (
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                Current Template Reference
                <select
                  aria-label="Current Template Reference"
                  value={selectedTemplate}
                  onChange={(event) => setSelectedTemplate(event.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                >
                  {availableTemplates.map((entry) => (
                    <option key={entry.filename} value={entry.filename}>
                      {entry.displayName} — {entry.filename}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mode === 'saved-standard' && (
              <label className="grid gap-1 text-xs font-medium text-muted-foreground">
                Saved Standard Reference
                <select
                  aria-label="Saved Standard Reference"
                  value={selectedStandardId}
                  onChange={(event) => setSelectedStandardId(event.target.value)}
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                >
                  <option value="">Select a personal Standard</option>
                  {profiles.map((profile) => (
                    <option key={profile.standardId} value={profile.standardId}>
                      {profile.standardName} — {profile.templateSource.filename}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {mode !== 'inspect' && (
            <div className="grid gap-2 rounded-md border border-border/70 bg-muted/20 p-3">
              <p className="text-xs font-semibold text-foreground">Technical check groups</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {categoryControls.map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={categories[key]}
                      onChange={(event) => setCategories((current) => ({
                        ...current,
                        [key]: event.target.checked,
                      }))}
                      aria-label={`${label} check group`}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void runAudit()} disabled={busy || actualJobs.length === 0} className="h-9">
              <Play aria-hidden="true" className="mr-2 size-4" />
              {busy ? 'Working…' : mode === 'inspect' ? 'Inspect Profiles' : 'Run Audit'}
            </Button>
            <Button onClick={clearAudit} disabled={actualJobs.length === 0 && !report} variant="outline" className="h-9">
              <Trash2 aria-hidden="true" className="mr-2 size-4" />
              Clear
            </Button>
            <Button
              onClick={() => downloadFile(`${fileName.replace(/\.json$/i, '') || 'profiles'}_full_profiles.csv`, exportFullProfileCsv(actualJobs), 'text/csv;charset=utf-8')}
              disabled={actualJobs.length === 0}
              variant="outline"
              className="h-9"
            >
              <Download aria-hidden="true" className="mr-2 size-4" />
              Full Profile CSV
            </Button>
            <Button
              onClick={() => downloadFile(`${fileName.replace(/\.json$/i, '') || 'profiles'}_legacy_audit.csv`, exportLegacyAuditCsv(fileName, actualJobs), 'text/csv;charset=utf-8')}
              disabled={actualJobs.length === 0}
              variant="outline"
              className="h-9"
            >
              Legacy-Compatible CSV
            </Button>
            {report && (
              <>
                <Button
                  onClick={() => downloadFile(`${fileName.replace(/\.json$/i, '') || 'audit'}_audit_report.csv`, exportAuditReportCsv(report), 'text/csv;charset=utf-8')}
                  variant="outline"
                  className="h-9"
                >
                  Audit Report CSV
                </Button>
                <Button
                  onClick={() => downloadFile(`${fileName.replace(/\.json$/i, '') || 'audit'}_mismatches.csv`, exportMismatchCsv(report), 'text/csv;charset=utf-8')}
                  variant="outline"
                  className="h-9"
                >
                  Mismatch CSV
                </Button>
                <Button
                  onClick={() => downloadFile(`${fileName.replace(/\.json$/i, '') || 'audit'}_audit_report.json`, exportAuditReportJson(report), 'application/json;charset=utf-8')}
                  variant="outline"
                  className="h-9"
                >
                  <FileJson2 aria-hidden="true" className="mr-2 size-4" />
                  Audit Report JSON
                </Button>
              </>
            )}
          </div>
          {fileName && (
            <p className="text-xs text-muted-foreground">
              Actual: <span className="font-medium text-foreground">{fileName}</span>
              {' · '}{actualJobs.length} Job(s)
              {referenceInfo && <> · Reference: <span className="font-medium text-foreground">{referenceInfo.label}</span></>}
              {selectedDrift && mode === 'saved-standard' && (
                <> · Source: <Badge variant="outline">{getDriftLabel(selectedDrift.status)}</Badge></>
              )}
            </p>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
          {mode === 'saved-standard' && profiles.length === 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              No personal Saved Standards are available in this browser. You can still use Inspect Profiles or Current Template.
            </p>
          )}
          {mode === 'current-template' && availableTemplates.length === 0 && (
            <p className="text-xs text-destructive">The shared catalog has no valid, enabled templates available for reference.</p>
          )}
        </CardHeader>
      </Card>

      {report && mode !== 'inspect' && referenceJobs.length > 0 && (
        <Card>
          <CardHeader className="p-3 sm:px-4">
            <CardTitle className="text-sm">Manual Entity Mapping</CardTitle>
            <p className="text-xs text-muted-foreground">
              Use only when automatic identity is ambiguous or unmatched. Choose the corresponding entities at the same hierarchy level; this does not change either JSON source.
            </p>
          </CardHeader>
          <CardContent className="grid gap-2 px-3 pb-3 sm:grid-cols-2 lg:grid-cols-4 sm:px-4">
            <label className="grid gap-1 text-xs text-muted-foreground">
              Entity Type
              <select
                aria-label="Manual entity type"
                value={manualEntityType}
                onChange={(event) => {
                  setManualEntityType(event.target.value as AuditEntityType);
                  setManualSourceParentId('');
                  setManualReferenceParentId('');
                  setManualSourceEntityId('');
                  setManualReferenceEntityId('');
                }}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                {Object.entries(manualEntityLabels).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <label className="grid min-w-[12rem] gap-1 text-xs text-muted-foreground">
              Actual Job
              <select
                aria-label="Manual actual Job"
                value={manualSourceJob}
                onChange={(event) => {
                  setManualSourceJob(event.target.value);
                  setManualSourceParentId('');
                  setManualSourceEntityId('');
                }}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="">Select actual Job</option>
                {actualJobs.map((job) => (
                  <option key={job.id} value={job.index}>{jobName(job)}</option>
                ))}
              </select>
            </label>
            <label className="grid min-w-[12rem] gap-1 text-xs text-muted-foreground">
              Reference Job
              <select
                aria-label="Manual reference Job"
                value={manualReferenceJob}
                onChange={(event) => {
                  setManualReferenceJob(event.target.value);
                  setManualReferenceParentId('');
                  setManualReferenceEntityId('');
                }}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
              >
                <option value="">Select reference Job</option>
                {referenceJobs.map((job) => (
                  <option key={job.id} value={job.index}>{jobName(job)}</option>
                ))}
              </select>
            </label>
            {(manualEntityType === 'video-variant' || manualEntityType === 'audio-variant') && (
              <>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Actual Parent Track
                  <select
                    aria-label="Manual actual parent track"
                    value={manualSourceParentId}
                    onChange={(event) => {
                      setManualSourceParentId(event.target.value);
                      setManualSourceEntityId('');
                    }}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  >
                    <option value="">Select actual track</option>
                    {sourceParentChoices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Reference Parent Track
                  <select
                    aria-label="Manual reference parent track"
                    value={manualReferenceParentId}
                    onChange={(event) => {
                      setManualReferenceParentId(event.target.value);
                      setManualReferenceEntityId('');
                    }}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  >
                    <option value="">Select reference track</option>
                    {referenceParentChoices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
                  </select>
                </label>
              </>
            )}
            {manualEntityType !== 'job' && (
              <>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Actual {manualEntityLabels[manualEntityType]}
                  <select
                    aria-label="Manual actual entity"
                    value={manualSourceEntityId}
                    onChange={(event) => setManualSourceEntityId(event.target.value)}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  >
                    <option value="">Select actual entity</option>
                    {sourceManualChoices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  Reference {manualEntityLabels[manualEntityType]}
                  <select
                    aria-label="Manual reference entity"
                    value={manualReferenceEntityId}
                    onChange={(event) => setManualReferenceEntityId(event.target.value)}
                    className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground"
                  >
                    <option value="">Select reference entity</option>
                    {referenceManualChoices.map((choice) => <option key={choice.id} value={choice.id}>{choice.label}</option>)}
                  </select>
                </label>
              </>
            )}
            <Button onClick={addManualMapping} variant="outline" className="h-9">Add Mapping</Button>
            <Button onClick={() => void runAudit()} disabled={busy} className="h-9">Apply Mapping</Button>
            {manualMappings.map((mapping) => (
              <Badge
                key={`${mapping.entityType}:${mapping.sourceEntityId}:${mapping.referenceEntityId}`}
                variant="secondary"
                className="w-fit gap-2"
              >
                {manualEntityLabels[mapping.entityType]} · Job {mapping.sourceJobIndex + 1} ↔ Job {mapping.referenceJobIndex + 1}
                <button
                  type="button"
                  aria-label={`Remove manual ${manualEntityLabels[mapping.entityType]} mapping`}
                  onClick={() => removeManualMapping(mapping)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  ×
                </button>
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Job Coverage', value: report.coverage.jobs },
              { label: 'Profile Coverage', value: report.coverage.profiles },
              { label: 'Parameter Coverage', value: report.coverage.parameters },
            ].map(({ label, value }) => (
              <Card key={label}>
                <CardContent className="p-3">
                  <p className="text-xs text-muted-foreground">{label}</p>
                  <p className="mt-1 text-xl font-semibold text-foreground">{value.percentage}%</p>
                  <p className="text-[11px] text-muted-foreground">
                    {value.matched} matched · {value.actual} actual · {value.expected} reference
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
          <Card>
            <CardContent className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 lg:grid-cols-8">
              {(['PASS', 'MISMATCH', 'MISSING', 'EXTRA', 'UNKNOWN', 'NOT APPLICABLE', 'UNMATCHED', 'AMBIGUOUS'] as const).map((status) => (
                <div key={status} className="rounded-md border border-border/70 px-2 py-2">
                  <Badge variant="outline" className={statusClass(status)}>{status}</Badge>
                  <p className="mt-2 text-lg font-semibold">{report.summary[status]}</p>
                </div>
              ))}
            </CardContent>
          </Card>
          <Card className="flex min-h-0 flex-1 flex-col">
            <CardHeader className="gap-3 p-3 sm:px-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm">Profile Coverage & Parameter Results</CardTitle>
                <span className="text-xs text-muted-foreground">{visibleRows.length} matching rows</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <div className="relative">
                  <Search aria-hidden="true" className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                  <Input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search audit results" placeholder="Search..." className="h-9 pl-8" />
                </div>
                <select aria-label="Job Filter" value={jobFilter} onChange={(event) => setJobFilter(event.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="all">All Jobs</option>
                  {jobOptions.map((option) => <option key={option}>{option}</option>)}
                </select>
                <select aria-label="Codec Filter" value={codecFilter} onChange={(event) => setCodecFilter(event.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="all">All Codecs</option>
                  {codecOptions.map((option) => <option key={option}>{option}</option>)}
                </select>
                <select aria-label="Profile Filter" value={profileFilter} onChange={(event) => setProfileFilter(event.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="all">All Profiles</option>
                  {profileOptions.map((option) => <option key={option}>{option}</option>)}
                </select>
                <select aria-label="Technical Category Filter" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                  <option value="all">All Categories</option>
                  {categoryControls.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
                </select>
                <label className="flex h-9 items-center gap-2 rounded-md border border-input px-2 text-xs">
                  <input type="checkbox" checked={mismatchOnly} onChange={(event) => setMismatchOnly(event.target.checked)} />
                  Mismatch Only
                </label>
                <label className="flex h-9 items-center gap-2 rounded-md border border-input px-2 text-xs">
                  <input type="checkbox" checked={fullResults} onChange={(event) => setFullResults(event.target.checked)} />
                  Full Results
                </label>
                <select
                  aria-label="Rows per page"
                  value={table.getState().pagination.pageSize}
                  onChange={(event) => table.setPageSize(Number(event.target.value))}
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                >
                  {[25, 50, 100].map((size) => <option key={size} value={size}>{size} rows</option>)}
                </select>
              </div>
            </CardHeader>
            <CardContent className="flex min-h-0 flex-1 flex-col px-3 pb-3 sm:px-4">
              <div className="engineering-scrollbar min-h-0 flex-1 overflow-auto rounded-md border border-border/80">
                <table
                  aria-label="Smart Audit results"
                  className="table-fixed text-left text-xs"
                  style={{ width: table.getTotalSize() }}
                >
                  <thead>
                    {table.getHeaderGroups().map((group) => (
                      <tr key={group.id}>
                        {group.headers.map((header) => (
                          <th
                            key={header.id}
                            style={{ width: header.getSize() }}
                            className="sticky top-0 z-20 border-b border-r border-border/70 bg-card px-2 py-2 align-top last:border-r-0"
                          >
                            <button
                              type="button"
                              onClick={header.column.getToggleSortingHandler()}
                              className="whitespace-normal text-left font-semibold text-foreground"
                            >
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {{ asc: ' ▲', desc: ' ▼' }[header.column.getIsSorted() as string] ?? ''}
                            </button>
                            <div
                              aria-label={`Resize ${String(header.column.columnDef.header)} column`}
                              onMouseDown={header.getResizeHandler()}
                              onTouchStart={header.getResizeHandler()}
                              className={`resizer ${header.column.getIsResizing() ? 'isResizing' : ''}`}
                            />
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {table.getRowModel().rows.map((row) => (
                      <React.Fragment key={row.id}>
                        <tr className="odd:bg-muted/20">
                          {row.getVisibleCells().map((cell) => (
                            <td
                              key={cell.id}
                              style={{ width: cell.column.getSize() }}
                              className="border-b border-r border-border/40 px-2 py-2 align-top font-mono text-foreground last:border-r-0"
                            >
                              {cell.column.id === 'status'
                                ? <Badge variant="outline" className={statusClass(row.original.status)}>{row.original.status}</Badge>
                                : cell.column.id === 'details'
                                  ? <button
                                    type="button"
                                    aria-expanded={expandedRows.has(row.id)}
                                    onClick={() => setExpandedRows((current) => {
                                      const next = new Set(current);
                                      if (next.has(row.id)) next.delete(row.id);
                                      else next.add(row.id);
                                      return next;
                                    })}
                                    className="text-primary underline-offset-2 hover:underline"
                                  >
                                    {expandedRows.has(row.id) ? 'Hide Details' : 'View Details'}
                                  </button>
                                  : <span className="break-words [overflow-wrap:anywhere]">{flexRender(cell.column.columnDef.cell, cell.getContext()) || '—'}</span>}
                            </td>
                          ))}
                        </tr>
                        {expandedRows.has(row.id) && (
                          <tr>
                            <td colSpan={columns.length} className="border-b border-border/40 bg-muted/20 px-4 py-3">
                              <pre className="whitespace-pre-wrap break-words font-mono text-xs text-muted-foreground">
                                {row.original.details || 'No additional source-path details for this result.'}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                    {table.getRowModel().rows.length === 0 && (
                      <tr>
                        <td colSpan={columns.length} className="p-8 text-center text-sm text-muted-foreground">
                          No rows match the current filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-muted-foreground">
                <span>
                  Page {table.getState().pagination.pageIndex + 1} of {Math.max(table.getPageCount(), 1)} · {visibleRows.length} rows
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>Previous</Button>
                  <Button variant="outline" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>Next</Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
