'use client';

import * as React from 'react';
import {
  ColumnDef,
  ColumnResizeMode,
  SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { FileJson2, FileSpreadsheet, Search, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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
import { parseJsonDocument } from '@/lib/comparison/json-utils';
import {
  AUDIT_DISPLAY_CSV_COLUMNS,
  createAuditDisplayCsv,
  extractAuditDisplayRows,
  type AuditDisplayRow,
} from '@/lib/standard-profiles/audit-display';

const columns: ColumnDef<AuditDisplayRow>[] = AUDIT_DISPLAY_CSV_COLUMNS.map(({ key, header }) => ({
  accessorKey: key,
  header,
  size: key === 'output' || key === 'audio' || key.startsWith('enabled_logos')
    ? 260
    : key === 'job_name' || key === 'muxer_profile' || key === 'format_configuration'
      ? 190
      : 120,
  minSize: 90,
}));

const columnResizeMode: ColumnResizeMode = 'onChange';

export function AuditProfileWorkspace() {
  const [rows, setRows] = React.useState<AuditDisplayRow[]>([]);
  const [fileName, setFileName] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [jobFilter, setJobFilter] = React.useState('all');
  const [codecFilter, setCodecFilter] = React.useState('all');
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const filteredRows = React.useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return rows.filter((row) => {
      if (jobFilter !== 'all' && row.job_name !== jobFilter) return false;
      if (codecFilter !== 'all' && row.codec !== codecFilter) return false;
      if (!query) return true;
      return Object.values(row).some((value) => value.toLocaleLowerCase().includes(query));
    });
  }, [codecFilter, jobFilter, rows, search]);

  const table = useReactTable({
    data: filteredRows,
    columns,
    columnResizeMode,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const jobOptions = React.useMemo(
    () => [...new Set(rows.map((row) => row.job_name))].sort((a, b) => a.localeCompare(b)),
    [rows],
  );
  const codecOptions = React.useMemo(
    () => [...new Set(rows.map((row) => row.codec).filter((codec) => codec !== 'N/A'))]
      .sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const document = parseJsonDocument(await file.text());
      const extractedRows = extractAuditDisplayRows(document, file.name);
      setRows(extractedRows);
      setFileName(file.name);
      setSearch('');
      setJobFilter('all');
      setCodecFilter('all');
      setSorting([]);
      toast({
        title: 'Profiles extracted',
        description: `${extractedRows.length.toLocaleString()} profile rows are ready to inspect.`,
      });
    } catch (error) {
      setRows([]);
      setFileName('');
      toast({
        title: 'Could not read configuration',
        description: error instanceof Error ? error.message : 'The selected JSON could not be inspected.',
        variant: 'destructive',
      });
    }
  };

  const clearTable = () => {
    setRows([]);
    setFileName('');
    setSearch('');
    setJobFilter('all');
    setCodecFilter('all');
    setSorting([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const exportCsv = () => {
    if (rows.length === 0) return;
    const content = createAuditDisplayCsv(rows);
    const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileName.replace(/\.json$/i, '') || 'profile'}_audit.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4">
      <PageHeader
        eyebrow="Configuration / Analysis"
        title="Audit Profile"
        description="Extract and review technical profiles from a JSON configuration in this browser."
      />
      <Card className="flex min-h-0 flex-1 flex-col">
        <CardHeader className="gap-3 p-3 sm:px-4">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <Input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Upload JSON file for profile audit"
              onChange={(event) => void handleFileUpload(event)}
              className="h-9 w-full text-sm sm:max-w-sm"
            />
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={exportCsv} disabled={rows.length === 0} className="h-9">
                <FileSpreadsheet className="size-4" />
                Export CSV
              </Button>
              <Button type="button" onClick={clearTable} disabled={rows.length === 0} variant="outline" className="h-9">
                <Trash2 className="size-4" />
                Clear Table
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/70 bg-background/40 p-2">
            <div className="relative min-w-[12rem] flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search profiles..."
                aria-label="Search Audit Profile results"
                className="h-9 pl-9"
                disabled={rows.length === 0}
              />
            </div>
            <Select value={jobFilter} onValueChange={setJobFilter} disabled={rows.length === 0}>
              <SelectTrigger className="h-9 min-w-44" aria-label="Filter by Job">
                <SelectValue placeholder="All Jobs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Jobs</SelectItem>
                {jobOptions.map((job) => <SelectItem key={job} value={job}>{job}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={codecFilter} onValueChange={setCodecFilter} disabled={codecOptions.length === 0}>
              <SelectTrigger className="h-9 min-w-36" aria-label="Filter by codec">
                <SelectValue placeholder="All codecs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All codecs</SelectItem>
                {codecOptions.map((codec) => <SelectItem key={codec} value={codec}>{codec}</SelectItem>)}
              </SelectContent>
            </Select>
            <Badge variant="outline" className="text-[11px]">
              {fileName || 'No file selected'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col px-3 pb-3 sm:px-4">
          <div className="engineering-scrollbar min-h-0 flex-1 overflow-auto rounded-md border border-border/80">
            <Table
              aria-label="Profile audit results"
              containerClassName="overflow-visible"
              style={{ tableLayout: 'fixed', width: table.getTotalSize() }}
              className="table-fixed"
            >
              <TableHeader>
                {table.getHeaderGroups().map((headerGroup) => (
                  <TableRow key={headerGroup.id} className="hover:bg-card">
                    {headerGroup.headers.map((header) => (
                      <TableHead
                        key={header.id}
                        style={{ width: header.getSize() }}
                        className="sticky top-0 z-20 h-auto border-r border-border/70 bg-card px-2 py-2 align-top last:border-r-0"
                      >
                        <button
                          type="button"
                          aria-label={`Sort by ${String(header.column.columnDef.header)}`}
                          onClick={header.column.getToggleSortingHandler()}
                          className="min-w-0 w-full whitespace-normal break-words text-left text-xs font-semibold leading-4 text-foreground"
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
                {table.getRowModel().rows.length > 0 ? (
                  table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id} className="odd:bg-muted/20">
                      {row.getVisibleCells().map((cell) => (
                        <TableCell
                          key={cell.id}
                          style={{ width: cell.column.getSize() }}
                          className="border-r border-border/40 px-3 py-2 align-top text-xs leading-5 text-foreground last:border-r-0"
                        >
                          <span className="break-words [overflow-wrap:anywhere]">
                            {String(cell.getValue() ?? '')}
                          </span>
                        </TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={columns.length} className="p-0">
                      <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                        <FileJson2 aria-hidden="true" className="size-5 text-muted-foreground" />
                        <p className="text-sm font-medium text-foreground">
                          {rows.length === 0 ? 'No profile data loaded' : 'No rows match the current filters'}
                        </p>
                        {rows.length === 0 && (
                          <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                            Upload a JSON file to inspect all supported Jobs, video variants, muxer profiles, audio and outputs.
                          </p>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div aria-live="polite" className="flex-shrink-0 py-2 text-xs text-muted-foreground">
            {table.getRowModel().rows.length.toLocaleString()} visible of {filteredRows.length.toLocaleString()} filtered rows · {rows.length.toLocaleString()} total profile rows
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
