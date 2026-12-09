'use client';

import * as React from 'react';
import {
  ColumnDef,
  ColumnResizeMode,
  PaginationState,
  SortingState,
  flexRender,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  MoreHorizontal,
  FileJson2,
  FileSpreadsheet,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { createCsvDifferenceReport, createJsonDifferenceReport } from '@/lib/comparison/export';
import { extractConfigurationPatch } from '@/lib/comparison/patch';
import { formatJsonValue, getPathDepth } from '@/lib/comparison/json-utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type {
  ComparisonMode,
  ComparisonResult,
  ComparisonRow,
  ComparisonReportMetadata,
  DifferenceType,
  ComparisonStrategy,
  JsonValue,
} from '@/lib/comparison/types';

type ComparisonResultsProps = {
  result: ComparisonResult;
  mode: ComparisonMode;
  strategy: ComparisonStrategy;
  sourceLabel: string;
  referenceLabel: string;
  ignoredPaths: string[];
  onIgnoreExactPath: (path: string) => void;
  onIgnoreWildcardPath: (path: string) => void;
};

const DIFFERENCE_TYPES: DifferenceType[] = [
  'Matched',
  'Modified',
  'Added',
  'Removed',
  'Type Changed',
];

const STATUS_STYLES: Record<DifferenceType, string> = {
  Matched: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  Modified: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  Added: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  Removed: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  'Type Changed': 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
};

function getComparableValue(row: ComparisonRow, key: 'source' | 'reference'): string {
  return key === 'source'
    ? formatJsonValue(row.sourceValue, row.sourcePresent)
    : formatJsonValue(row.referenceValue, row.referencePresent);
}

function ValueCell({
  value,
  present,
  label,
  onCopy,
}: {
  value: JsonValue | undefined;
  present: boolean;
  label: string;
  onCopy: (value: string, label: string) => void;
}) {
  const formatted = formatJsonValue(value, present);
  const expandable = present && typeof value === 'object' && value !== null;
  const collectionLabel = Array.isArray(value)
    ? `Array (${value.length})`
    : value !== null && typeof value === 'object'
      ? `Object (${Object.keys(value).length})`
      : '';

  return (
    <div className="group flex min-w-0 items-start gap-1">
      {expandable ? (
        <details className="min-w-0 flex-1">
          <summary className="cursor-pointer select-none rounded px-1 py-0.5 font-mono text-[11px] text-muted-foreground hover:bg-muted">
            {collectionLabel}
          </summary>
          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/50 p-2 font-mono text-[11px] leading-4 text-foreground">
            {formatted}
          </pre>
        </details>
      ) : (
        <code className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[11px] leading-4 text-foreground">
          {formatted}
        </code>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 shrink-0 opacity-70 hover:opacity-100"
        aria-label={`Copy ${label}`}
        title={`Copy ${label}`}
        onClick={() => onCopy(formatted, label)}
      >
        <Copy className="size-3.5" />
      </Button>
    </div>
  );
}

function downloadReport(contents: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function getJobEntryLabel(entry: NonNullable<ComparisonResult['jobOverview']>['entries'][number]): string {
  const sourceLabel = entry.sourceName
    ? `Actual Job ${entry.sourceIndex === undefined ? '?' : entry.sourceIndex + 1}: ${entry.sourceName}`
    : '';
  const referenceLabel = entry.referenceName
    ? `Reference Job ${entry.referenceIndex === undefined ? '?' : entry.referenceIndex + 1}: ${entry.referenceName}`
    : '';
  return sourceLabel && referenceLabel
    ? `${sourceLabel} ↔ ${referenceLabel}`
    : sourceLabel || referenceLabel;
}

export function ComparisonResults({
  result,
  mode,
  strategy,
  sourceLabel,
  referenceLabel,
  ignoredPaths,
  onIgnoreExactPath,
  onIgnoreWildcardPath,
}: ComparisonResultsProps) {
  const { toast } = useToast();
  const [query, setQuery] = React.useState('');
  const [differenceFilter, setDifferenceFilter] = React.useState<DifferenceType | 'all'>('all');
  const [differencesOnly, setDifferencesOnly] = React.useState(true);
  const [view, setView] = React.useState<'table' | 'path'>('table');
  const [jobFilter, setJobFilter] = React.useState('all');
  const [showIgnoredRows, setShowIgnoredRows] = React.useState(false);
  const [jobPage, setJobPage] = React.useState(0);
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [pagination, setPagination] = React.useState<PaginationState>({ pageIndex: 0, pageSize: 100 });
  const columnResizeMode: ColumnResizeMode = 'onChange';
  const deferredQuery = React.useDeferredValue(query);
  const rowsForView = React.useMemo(
    () => showIgnoredRows ? [...result.rows, ...(result.ignoredRows ?? [])] : result.rows,
    [result.ignoredRows, result.rows, showIgnoredRows],
  );

  const filteredRows = React.useMemo(() => {
    const search = deferredQuery.trim().toLocaleLowerCase();
    return rowsForView.filter((row) => {
      if (jobFilter.startsWith('job:') && row.jobId !== jobFilter.slice(4)) return false;
      if (jobFilter === 'codec:h264' && !row.codec?.includes('H264')) return false;
      if (jobFilter === 'codec:h265' && !row.codec?.includes('H265')) return false;
      if (jobFilter === 'unmatched') return false;
      if (differencesOnly && row.differenceType === 'Matched') return false;
      if (differenceFilter !== 'all' && row.differenceType !== differenceFilter) return false;
      if (!search) return true;
      return [
        row.path,
        row.sourcePath,
        row.referencePath,
        row.parameterName,
        row.jobIdentifier ?? '',
        row.sourceJob ?? '',
        row.referenceJob ?? '',
        row.codec ?? '',
        getComparableValue(row, 'source'),
        getComparableValue(row, 'reference'),
        row.differenceType,
        row.valueType,
      ].some((value) => value.toLocaleLowerCase().includes(search));
    });
  }, [deferredQuery, differenceFilter, differencesOnly, jobFilter, rowsForView]);

  const columns = React.useMemo<ColumnDef<ComparisonRow>[]>(() => [
    ...(strategy === 'titan-job-aware' ? [{
      id: 'jobIdentifier',
      accessorKey: 'jobIdentifier',
      header: 'Job',
      size: 190,
      minSize: 140,
      cell: ({ row }: { row: { original: ComparisonRow } }) => (
        <div className="min-w-0">
          <div className="truncate text-xs font-medium text-foreground" title={row.original.jobIdentifier}>
            {row.original.jobIdentifier}
          </div>
          <div className="text-[10px] text-muted-foreground">{row.original.codec}</div>
        </div>
      ),
    } as ColumnDef<ComparisonRow>] : []),
    {
      accessorKey: 'path',
      header: strategy === 'titan-job-aware' ? 'Source / Reference JSON Path' : 'JSON Path',
      size: strategy === 'titan-job-aware' ? 320 : 260,
      minSize: strategy === 'titan-job-aware' ? 240 : 190,
      cell: ({ row }) => (
        <div className="flex min-w-0 items-start gap-1">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex min-w-0 items-start gap-1">
              <span className="shrink-0 text-[9px] uppercase text-muted-foreground">S</span>
              <code className="min-w-0 break-all font-mono text-[11px] text-foreground" title={row.original.sourcePath}>
                {row.original.sourcePath}
              </code>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6 shrink-0"
                aria-label={`Copy Source JSON Path ${row.original.sourcePath}`}
                title="Copy Source JSON Path"
                onClick={() => void copyToClipboard(row.original.sourcePath, 'Source JSON Path', toast)}
              >
                <Copy className="size-3" />
              </Button>
            </div>
            {row.original.referencePath !== row.original.sourcePath && (
              <div className="flex min-w-0 items-start gap-1">
                <span className="shrink-0 text-[9px] uppercase text-muted-foreground">R</span>
                <code className="min-w-0 break-all font-mono text-[11px] text-foreground" title={row.original.referencePath}>
                  {row.original.referencePath}
                </code>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-6 shrink-0"
                  aria-label={`Copy Reference JSON Path ${row.original.referencePath}`}
                  title="Copy Reference JSON Path"
                  onClick={() => void copyToClipboard(row.original.referencePath, 'Reference JSON Path', toast)}
                >
                  <Copy className="size-3" />
                </Button>
              </div>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 shrink-0"
                aria-label={`Actions for ${row.original.path}`}
                title="Comparison row actions"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void copyToClipboard(row.original.path, 'JSON Path', toast)}>
                Copy JSON Path
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={ignoredPaths.includes(row.original.path)}
                onSelect={() => onIgnoreExactPath(row.original.path)}
              >
                Ignore This Exact Path
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => onIgnoreWildcardPath(row.original.sourcePath)}>
                Ignore Across All Jobs and Profiles
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
    {
      accessorKey: 'parameterName',
      header: 'Parameter',
      size: 145,
      minSize: 100,
      cell: ({ getValue }) => (
        <span className="break-words font-mono text-xs text-foreground">{getValue<string>()}</span>
      ),
    },
    {
      id: 'sourceValue',
      accessorFn: (row) => getComparableValue(row, 'source'),
      header: 'Source Value',
      size: 300,
      minSize: 200,
      cell: ({ row }) => (
        <ValueCell
          value={row.original.sourceValue}
          present={row.original.sourcePresent}
          label="source value"
          onCopy={(value, label) => void copyToClipboard(value, label, toast)}
        />
      ),
    },
    {
      id: 'referenceValue',
      accessorFn: (row) => getComparableValue(row, 'reference'),
      header: 'Reference Value',
      size: 300,
      minSize: 200,
      cell: ({ row }) => (
        <ValueCell
          value={row.original.referenceValue}
          present={row.original.referencePresent}
          label="reference value"
          onCopy={(value, label) => void copyToClipboard(value, label, toast)}
        />
      ),
    },
    {
      accessorKey: 'differenceType',
      header: 'Difference Type',
      size: 150,
      minSize: 130,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          <Badge
            variant="outline"
            className={`whitespace-nowrap ${STATUS_STYLES[row.original.differenceType]}`}
          >
            {row.original.differenceType}
          </Badge>
          {row.original.ignoredByRule && (
            <Badge variant="outline" className="whitespace-nowrap">Ignored</Badge>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'valueType',
      header: 'Value Type',
      size: 135,
      minSize: 115,
      cell: ({ getValue }) => (
        <span className="break-words font-mono text-[11px] text-muted-foreground">{getValue<string>()}</span>
      ),
    },
  ], [ignoredPaths, onIgnoreExactPath, onIgnoreWildcardPath, strategy, toast]);

  const table = useReactTable({
    data: filteredRows,
    columns,
    columnResizeMode,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
  });
  const ignoredRows = result.ignoredRows ?? [];
  const exportRows = result.rows;
  const pageRows = table.getRowModel().rows.map((row) => row.original);
  const filteredRowCount = table.getPrePaginationRowModel().rows.length;
  const firstVisibleRow = filteredRowCount === 0 ? 0 : pagination.pageIndex * pagination.pageSize + 1;
  const lastVisibleRow = filteredRowCount === 0 ? 0 : Math.min(firstVisibleRow + pageRows.length - 1, filteredRowCount);
  const pageCount = Math.max(1, table.getPageCount());
  const differenceCount = result.summary.Modified +
    result.summary.Added +
    result.summary.Removed +
    result.summary['Type Changed'];

  const metadata: ComparisonReportMetadata = {
    mode,
    strategy,
    sourceLabel,
    referenceLabel,
    ignoredPaths,
    search: query || undefined,
    differenceFilter,
    differencesOnly,
    jobOverview: result.jobOverview,
  };

  const exportCsv = () => {
    try {
      downloadReport(
        createCsvDifferenceReport(exportRows, result.jobOverview, ignoredPaths, ignoredRows),
        'comparison-differences.csv',
        'text/csv;charset=utf-8',
      );
    } catch (error) {
      toast({
        title: 'CSV export failed',
        description: error instanceof Error ? error.message : 'Unable to create the report.',
        variant: 'destructive',
      });
    }
  };

  const exportJson = () => {
    try {
      const report = createJsonDifferenceReport(result.rows, metadata, ignoredRows, result.ignoredValueCount);
      downloadReport(
        `${JSON.stringify(report, null, 2)}\n`,
        'comparison-differences.json',
        'application/json;charset=utf-8',
      );
    } catch (error) {
      toast({
        title: 'JSON export failed',
        description: error instanceof Error ? error.message : 'Unable to create the report.',
        variant: 'destructive',
      });
    }
  };

  const exportPatch = () => {
    try {
      const patch = extractConfigurationPatch(result.rows);
      downloadReport(
        `${JSON.stringify({
          sourceLabel,
          referenceLabel,
          generatedFromActiveFilters: true,
          operations: patch,
        }, null, 2)}\n`,
        'configuration-patch.json',
        'application/json;charset=utf-8',
      );
    } catch (error) {
      toast({
        title: 'Patch export failed',
        description: error instanceof Error ? error.message : 'Unable to extract a configuration patch.',
        variant: 'destructive',
      });
    }
  };

  const summaryItems: Array<{ label: string; value: number; type?: DifferenceType }> = [
    { label: 'Total compared', value: result.summary.totalCompared },
    ...DIFFERENCE_TYPES.map((type) => ({
      label: type,
      value: result.summary[type],
      type,
    })),
    { label: 'Ignored values', value: result.ignoredValueCount },
  ];
  const jobFilterOptions = result.jobOverview
    ? [
      { value: 'all', label: 'All Jobs' },
      ...result.jobOverview.entries
        .filter((entry) => entry.status === 'paired')
        .map((entry) => ({
          value: `job:${entry.id}`,
          label: `Job: ${entry.sourceName} ↔ ${entry.referenceName}`,
        })),
      { value: 'codec:h264', label: 'AVC/H264' },
      { value: 'codec:h265', label: 'HEVC/H265' },
      { value: 'unmatched', label: 'Unmatched Jobs' },
    ]
    : [];
  const visibleJobEntries = result.jobOverview?.entries.filter((entry) => {
    if (jobFilter === 'unmatched') return entry.status !== 'paired';
    if (jobFilter.startsWith('job:')) return entry.id === jobFilter.slice(4);
    if (jobFilter === 'codec:h264') return entry.codec.includes('H264');
    if (jobFilter === 'codec:h265') return entry.codec.includes('H265');
    return true;
  }) ?? [];
  const jobPageSize = 50;
  const jobPageCount = Math.max(1, Math.ceil(visibleJobEntries.length / jobPageSize));
  const paginatedJobEntries = visibleJobEntries.slice(
    jobPage * jobPageSize,
    (jobPage + 1) * jobPageSize,
  );
  const hasExportContent = exportRows.length > 0 ||
    ignoredRows.length > 0 ||
    Boolean(result.jobOverview?.entries.length);

  React.useEffect(() => {
    setJobPage(0);
  }, [jobFilter]);

  return (
    <section className="min-w-0 space-y-3" aria-live="polite">
      {result.jobOverview && (
        <div className="space-y-2 rounded-lg border border-border/80 bg-card/30 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Job comparison overview</h2>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Filter Jobs</span>
              <Select value={jobFilter} onValueChange={setJobFilter}>
                <SelectTrigger className="h-8 min-w-44" aria-label="Filter Jobs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {jobFilterOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>
          {visibleJobEntries.length === 0 ? (
            <p className="rounded-md border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
              No Jobs match this filter.
            </p>
          ) : (
            <div className="grid gap-2 xl:grid-cols-2">
              {paginatedJobEntries.map((entry) => (
                <article key={entry.id} className="min-w-0 rounded-md border border-border/70 bg-background/50 px-3 py-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-foreground" title={getJobEntryLabel(entry)}>
                        {getJobEntryLabel(entry)}
                      </div>
                      <div className="mt-1 text-[10px] text-muted-foreground">
                            Actual: {entry.sourceCodec ?? '—'} · Reference: {entry.referenceCodec ?? '—'}
                          </div>
                          <div className="mt-1 text-[10px] text-muted-foreground">
                            Profiles: {entry.sourceProfileCount ?? '—'} actual / {entry.referenceProfileCount ?? '—'} reference
                            {' · '}{entry.matchMethod} · {entry.status}
                      </div>
                    </div>
                    <Badge variant={entry.status === 'paired' ? 'secondary' : 'outline'}>
                      {entry.status === 'paired' ? 'Compared' : entry.status}
                    </Badge>
                  </div>
                  {entry.status === 'paired' ? (
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                      {[
                        ['Total', entry.summary.totalCompared],
                        ['Matched', entry.summary.Matched],
                        ['Modified', entry.summary.Modified],
                        ['Added', entry.summary.Added],
                        ['Removed', entry.summary.Removed],
                        ['Type Changed', entry.summary['Type Changed']],
                      ].map(([label, count]) => (
                        <span key={String(label)}>{label}: <strong className="text-foreground">{count}</strong></span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-[10px] text-amber-700 dark:text-amber-300">
                      {entry.matchReason ?? 'This Job is not included in the paired comparison.'}
                    </p>
                  )}
                  {entry.status === 'paired' && entry.matchReason && (
                    <p className="mt-2 text-[10px] text-muted-foreground">{entry.matchReason}</p>
                  )}
                </article>
              ))}
            </div>
          )}
          {visibleJobEntries.length > jobPageSize && (
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Jobs {jobPage * jobPageSize + 1}–{Math.min((jobPage + 1) * jobPageSize, visibleJobEntries.length)} of {visibleJobEntries.length}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7"
                  disabled={jobPage === 0}
                  onClick={() => setJobPage((page) => Math.max(0, page - 1))}
                >
                  Previous Jobs
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7"
                  disabled={jobPage + 1 >= jobPageCount}
                  onClick={() => setJobPage((page) => Math.min(jobPageCount - 1, page + 1))}
                >
                  Next Jobs
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {summaryItems.map((item) => (
          <div key={item.label} className="min-w-0 rounded-md border border-border/70 bg-card/60 px-3 py-2">
            <div className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              {item.label}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="text-lg font-semibold tabular-nums text-foreground">{item.value}</span>
              {item.type && (
                <span className={`size-2 rounded-full ${STATUS_DOT_STYLES[item.type]}`} aria-hidden="true" />
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-card/50 p-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search paths and values..."
              aria-label="Search comparison results"
              className="h-9 pl-9"
            />
          </div>
          {result.jobOverview && (
            <Select value={jobFilter} onValueChange={setJobFilter}>
              <SelectTrigger className="h-9 min-w-[10rem]" aria-label="Filter results by Job">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {jobFilterOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select
            value={differenceFilter}
            onValueChange={(value) => setDifferenceFilter(value as DifferenceType | 'all')}
          >
            <SelectTrigger className="h-9 w-[10.5rem]" aria-label="Filter by difference type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {DIFFERENCE_TYPES.map((type) => (
                <SelectItem key={type} value={type}>{type}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="flex h-9 items-center gap-2 rounded-md border border-input px-2.5 text-xs text-foreground">
            <Checkbox
              checked={differencesOnly}
              onCheckedChange={(checked) => setDifferencesOnly(checked === true)}
              aria-label="Show differences only"
            />
            Differences only
          </label>
          {ignoredRows.length > 0 && (
            <label className="flex h-9 items-center gap-2 rounded-md border border-input px-2.5 text-xs text-foreground">
              <Checkbox
                checked={showIgnoredRows}
                onCheckedChange={(checked) => setShowIgnoredRows(checked === true)}
                aria-label="Show ignored values"
              />
              Show ignored values
            </label>
          )}
          <div className="flex items-center gap-1 rounded-md border border-input p-0.5" aria-label="Result view">
            <Button
              type="button"
              size="sm"
              variant={view === 'table' ? 'secondary' : 'ghost'}
              className="h-7 px-2 text-xs"
              onClick={() => setView('table')}
            >
              Table View
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === 'path' ? 'secondary' : 'ghost'}
              className="h-7 px-2 text-xs"
              onClick={() => setView('path')}
            >
              JSON Path View
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {result.ignoredValueCount} value(s) ignored · {ignoredPaths.length} rule(s) applied
          </span>
          <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={!hasExportContent}>
            <FileSpreadsheet className="size-4" />
            Export CSV
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={exportJson} disabled={!hasExportContent}>
            <FileJson2 className="size-4" />
            Export JSON
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={exportPatch} disabled={!differenceCount}>
            Extract Patch
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <SlidersHorizontal className="size-3.5" />
        Showing {firstVisibleRow.toLocaleString()}–{lastVisibleRow.toLocaleString()} of {filteredRowCount.toLocaleString()} filtered values ({result.rows.length.toLocaleString()} compared).
        {ignoredPaths.length > 0 && <span>Ignore rules: {ignoredPaths.length}.</span>}
      </div>

      {filteredRowCount === 0 ? (
        <div role="status" className="flex min-h-40 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card/30 px-5 py-7 text-center">
          {result.jobOverview && result.jobOverview.comparisonCoverage < 100 ? (
            <>
              <h3 className="text-sm font-semibold">Comparison coverage is incomplete</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                No rows match this view. Unmatched or ambiguous Jobs remain listed above and were not treated as compared.
              </p>
            </>
          ) : differenceCount === 0 ? (
            <>
              <h3 className="text-sm font-semibold">No differences found</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Every compared value matches{result.ignoredValueCount > 0 ? ', or all differing paths are ignored.' : '.'}
              </p>
            </>
          ) : (
            <>
              <h3 className="text-sm font-semibold">No results match these filters</h3>
              <p className="mt-1 text-xs text-muted-foreground">Adjust the search or filters to see comparison values.</p>
            </>
          )}
        </div>
      ) : view === 'table' ? (
        <div className="min-w-0 overflow-auto rounded-lg border border-border/80">
          <Table
            className="w-full table-fixed"
            containerClassName="max-h-[calc(100svh-25rem)] min-h-56"
            style={{ width: table.getTotalSize(), minWidth: '100%' }}
          >
            <TableHeader className="sticky top-0 z-10 bg-card">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-card">
                  {headerGroup.headers.map((header) => (
                    <TableHead
                      key={header.id}
                      style={{ width: header.getSize() }}
                      className="relative h-10 border-r border-border/70 bg-card px-2 py-1.5 text-[11px] font-semibold text-foreground last:border-r-0"
                    >
                      <button
                        type="button"
                        className="w-full truncate text-left"
                        onClick={header.column.getToggleSortingHandler()}
                        title={`Sort by ${String(header.column.columnDef.header)}`}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {{ asc: ' ↑', desc: ' ↓' }[header.column.getIsSorted() as string] ?? ''}
                      </button>
                      <div
                        title={`Resize ${String(header.column.columnDef.header)} column`}
                        onMouseDown={header.getResizeHandler()}
                        onTouchStart={header.getResizeHandler()}
                        className={`resizer ${header.column.getIsResizing() ? 'isResizing' : ''}`}
                      />
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className="align-top">
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      style={{ width: cell.column.getSize() }}
                      className="border-r border-border/40 px-2 py-2 align-top last:border-r-0"
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="max-h-[calc(100svh-25rem)] min-h-56 overflow-auto rounded-lg border border-border/80 bg-card/30 p-2">
          <div role="tree" aria-label="Comparison values grouped by JSON Path" className="space-y-1">
            {pageRows.map((row) => (
              <div
                key={row.id}
                role="treeitem"
                aria-level={getPathDepth(row.path) + 1}
                aria-selected={false}
                className="grid min-w-0 grid-cols-1 gap-1 rounded-md border border-border/50 bg-background/50 p-2 lg:grid-cols-[minmax(14rem,0.8fr)_minmax(0,1fr)_minmax(0,1fr)]"
                style={{ marginInlineStart: Math.min(getPathDepth(row.path), 8) * 12 }}
              >
                <div className="flex min-w-0 items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    {row.jobIdentifier && (
                      <div className="truncate text-[10px] font-medium text-muted-foreground" title={row.jobIdentifier}>
                        {row.jobIdentifier} · {row.codec}
                      </div>
                    )}
                    <div className="flex min-w-0 items-start gap-1">
                      <span className="shrink-0 text-[9px] uppercase text-muted-foreground">Source</span>
                      <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-foreground">{row.sourcePath}</code>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-6 shrink-0"
                        aria-label={`Copy Source JSON Path ${row.sourcePath}`}
                        onClick={() => void copyToClipboard(row.sourcePath, 'Source JSON Path', toast)}
                      >
                        <Copy className="size-3" />
                      </Button>
                    </div>
                    {(strategy === 'titan-job-aware' || row.referencePath !== row.sourcePath) && (
                      <div className="flex min-w-0 items-start gap-1">
                        <span className="shrink-0 text-[9px] uppercase text-muted-foreground">Reference</span>
                        <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-foreground">{row.referencePath}</code>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-6 shrink-0"
                          aria-label={`Copy Reference JSON Path ${row.referencePath}`}
                          onClick={() => void copyToClipboard(row.referencePath, 'Reference JSON Path', toast)}
                        >
                          <Copy className="size-3" />
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge variant="outline" className={`text-[10px] ${STATUS_STYLES[row.differenceType]}`}>
                      {row.differenceType}
                    </Badge>
                    {row.ignoredByRule && (
                      <Badge variant="outline" className="text-[10px]">Ignored</Badge>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-6"
                          aria-label={`Actions for ${row.path}`}
                          title="Comparison row actions"
                        >
                          <MoreHorizontal className="size-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => void copyToClipboard(row.path, 'JSON Path', toast)}>
                          Copy JSON Path
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={ignoredPaths.includes(row.path)}
                          onSelect={() => onIgnoreExactPath(row.path)}
                        >
                          Ignore This Exact Path
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => onIgnoreWildcardPath(row.sourcePath)}>
                          Ignore Across All Jobs and Profiles
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">Source</div>
                  <ValueCell
                    value={row.sourceValue}
                    present={row.sourcePresent}
                    label="source value"
                    onCopy={(value, label) => void copyToClipboard(value, label, toast)}
                  />
                </div>
                <div className="min-w-0">
                  <div className="mb-1 text-[10px] font-medium uppercase text-muted-foreground">Reference</div>
                  <ValueCell
                    value={row.referenceValue}
                    present={row.referencePresent}
                    label="reference value"
                    onCopy={(value, label) => void copyToClipboard(value, label, toast)}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {filteredRowCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-card/50 px-3 py-2">
          <span className="text-xs text-muted-foreground">
            Page {pagination.pageIndex + 1} of {pageCount} · {pagination.pageSize} rows per page
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              <ChevronLeft className="size-4" />
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              Next
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

const STATUS_DOT_STYLES: Record<DifferenceType, string> = {
  Matched: 'bg-emerald-500',
  Modified: 'bg-amber-500',
  Added: 'bg-sky-500',
  Removed: 'bg-rose-500',
  'Type Changed': 'bg-violet-500',
};

async function copyToClipboard(
  value: string,
  label: string,
  toast: ReturnType<typeof useToast>['toast'],
) {
  try {
    await navigator.clipboard.writeText(value);
    toast({ title: `${label} copied` });
  } catch {
    toast({
      title: `Could not copy ${label.toLocaleLowerCase()}`,
      description: 'Clipboard access is unavailable in this browser context.',
      variant: 'destructive',
    });
  }
}
