'use client';

import * as React from 'react';
import { ArrowDownUp, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { TemplateCatalogEntry } from '@/lib/template-catalog';

type SortKey =
  | 'filename'
  | 'displayName'
  | 'enabled'
  | 'displayOrder'
  | 'fileSize'
  | 'contentHash'
  | 'jobCount'
  | 'detectedCodecs'
  | 'validationStatus'
  | 'templateRevision';

type SortState = { key: SortKey; direction: 'asc' | 'desc' };

const INITIAL_SORT: SortState = { key: 'displayOrder', direction: 'asc' };

export function TemplateLibraryTable({ entries }: { entries: TemplateCatalogEntry[] }) {
  const [query, setQuery] = React.useState('');
  const [enabledFilter, setEnabledFilter] = React.useState('all');
  const [validationFilter, setValidationFilter] = React.useState('all');
  const [codecFilter, setCodecFilter] = React.useState('all');
  const [sort, setSort] = React.useState<SortState>(INITIAL_SORT);
  const [selected, setSelected] = React.useState<TemplateCatalogEntry | null>(null);

  const visibleEntries = React.useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return entries
      .filter((entry) => {
        if (enabledFilter !== 'all' && String(entry.enabled) !== enabledFilter) return false;
        if (validationFilter !== 'all' && entry.validationStatus !== validationFilter) return false;
        if (codecFilter !== 'all' && !entry.detectedCodecs.includes(codecFilter)) return false;
        if (!normalizedQuery) return true;
        const searchable = [
          entry.filename,
          entry.displayName,
          entry.contentHash,
          entry.validationMessage ?? '',
          entry.detectedCodecs.join(' '),
          String(entry.displayOrder),
          String(entry.fileSize),
          String(entry.jobCount),
          String(entry.templateRevision),
        ].join(' ').toLowerCase();
        return searchable.includes(normalizedQuery);
      })
      .sort((left, right) => compareEntries(left, right, sort));
  }, [codecFilter, enabledFilter, entries, query, sort, validationFilter]);

  const toggleSort = (key: SortKey) => {
    setSort((current) => ({
      key,
      direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const sortButton = (label: string, key: SortKey) => (
    <button
      type="button"
      onClick={() => toggleSort(key)}
      aria-label={`Sort by ${label}`}
      className="inline-flex items-center gap-1.5 whitespace-nowrap text-left hover:text-foreground"
    >
      {label}
      <ArrowDownUp aria-hidden="true" className="size-3.5" />
    </button>
  );

  return (
    <div className="space-y-4">
      <Card className="border-border/80">
        <CardContent className="space-y-3 p-3 sm:p-4">
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search templates"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search filename, display name, hash, codec..."
              className="pl-9"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <FilterSelect
              label="Enabled status"
              value={enabledFilter}
              onChange={setEnabledFilter}
              options={[
                ['all', 'All statuses'],
                ['true', 'Enabled'],
                ['false', 'Disabled'],
              ]}
            />
            <FilterSelect
              label="Validation status"
              value={validationFilter}
              onChange={setValidationFilter}
              options={[
                ['all', 'All validation'],
                ['valid', 'Valid'],
                ['invalid', 'Invalid'],
              ]}
            />
            <FilterSelect
              label="Detected codec"
              value={codecFilter}
              onChange={setCodecFilter}
              options={[
                ['all', 'All codecs'],
                ['H264', 'H264 / AVC'],
                ['H265', 'H265 / HEVC'],
              ]}
            />
          </div>
          <p aria-live="polite" className="text-xs text-muted-foreground">
            Showing {visibleEntries.length} of {entries.length} discovered template files.
          </p>
        </CardContent>
      </Card>

      <div className="overflow-hidden rounded-lg border border-border/80 bg-card/60">
        <Table containerClassName="max-h-[calc(100vh-19rem)] overflow-auto">
          <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
            <TableRow>
              <TableHead>{sortButton('Filename', 'filename')}</TableHead>
              <TableHead>{sortButton('Display Name', 'displayName')}</TableHead>
              <TableHead>{sortButton('Enabled', 'enabled')}</TableHead>
              <TableHead>{sortButton('Order', 'displayOrder')}</TableHead>
              <TableHead>{sortButton('Size', 'fileSize')}</TableHead>
              <TableHead>{sortButton('Hash', 'contentHash')}</TableHead>
              <TableHead>{sortButton('Jobs', 'jobCount')}</TableHead>
              <TableHead>{sortButton('Codecs', 'detectedCodecs')}</TableHead>
              <TableHead>{sortButton('Validation', 'validationStatus')}</TableHead>
              <TableHead>{sortButton('Revision', 'templateRevision')}</TableHead>
              <TableHead><span className="sr-only">Details</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visibleEntries.map((entry) => (
              <TableRow key={entry.filename}>
                <TableCell className="min-w-52 font-mono text-xs">{entry.filename}</TableCell>
                <TableCell className="min-w-40">{entry.displayName}</TableCell>
                <TableCell>{entry.enabled ? 'Enabled' : 'Disabled'}</TableCell>
                <TableCell className="tabular-nums">{entry.displayOrder}</TableCell>
                <TableCell className="whitespace-nowrap">{formatBytes(entry.fileSize)}</TableCell>
                <TableCell className="font-mono text-xs" title={entry.contentHash}>
                  {entry.contentHash.slice(0, 12)}…
                </TableCell>
                <TableCell className="tabular-nums">{entry.jobCount}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {entry.detectedCodecs.length ? entry.detectedCodecs.join(', ') : '—'}
                </TableCell>
                <TableCell>
                  <Badge variant={entry.validationStatus === 'valid' ? 'secondary' : 'destructive'}>
                    {entry.validationStatus}
                  </Badge>
                </TableCell>
                <TableCell className="tabular-nums">r{entry.templateRevision}</TableCell>
                <TableCell>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`View details for ${entry.filename}`}
                    onClick={() => setSelected(entry)}
                  >
                    Details
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {visibleEntries.length === 0 && (
              <TableRow>
                <TableCell colSpan={11} className="h-24 text-center text-sm text-muted-foreground">
                  No templates match the current search and filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {selected && (
        <Card aria-labelledby="template-details-title" className="border-border/80">
          <CardContent className="space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="template-details-title" className="text-base font-semibold">
                  Template details
                </h2>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{selected.filename}</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setSelected(null)}>
                Close details
              </Button>
            </div>
            <dl className="grid gap-x-6 gap-y-3 border-t border-border/70 pt-3 sm:grid-cols-2 xl:grid-cols-3">
              <Detail label="Display Name" value={selected.displayName} />
              <Detail label="Enabled" value={selected.enabled ? 'Enabled' : 'Disabled'} />
              <Detail label="Display Order" value={String(selected.displayOrder)} />
              <Detail label="File Size" value={`${selected.fileSize.toLocaleString()} bytes (${formatBytes(selected.fileSize)})`} />
              <Detail label="Content Hash (SHA-256)" value={selected.contentHash} mono />
              <Detail label="Job Count" value={String(selected.jobCount)} />
              <Detail label="Detected Codecs" value={selected.detectedCodecs.join(', ') || 'None detected'} />
              <Detail label="Validation Status" value={selected.validationStatus} />
              <Detail label="Configurator Compatible" value={selected.configuratorCompatible ? 'Yes' : 'No'} />
              <Detail label="Template Revision" value={String(selected.templateRevision)} />
              {selected.validationMessage && (
                <Detail label="Validation Details" value={selected.validationMessage} />
              )}
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  const id = `template-filter-${label.toLowerCase().replace(/ /g, '-')}`;
  return (
    <label htmlFor={id} className="grid gap-1.5 text-xs font-medium text-muted-foreground">
      {label}
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>{optionLabel}</option>
        ))}
      </select>
    </label>
  );
}

function Detail({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={`mt-1 break-all text-sm text-foreground ${mono ? 'font-mono text-xs' : ''}`}>
        {value}
      </dd>
    </div>
  );
}

function compareEntries(left: TemplateCatalogEntry, right: TemplateCatalogEntry, sort: SortState) {
  const leftValue = left[sort.key];
  const rightValue = right[sort.key];
  const result =
    typeof leftValue === 'number' && typeof rightValue === 'number'
      ? leftValue - rightValue
      : String(Array.isArray(leftValue) ? leftValue.join(',') : leftValue).localeCompare(
          String(Array.isArray(rightValue) ? rightValue.join(',') : rightValue),
        );
  return sort.direction === 'asc' ? result : -result;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
