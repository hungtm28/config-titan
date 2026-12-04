"use client";

import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  FileJson,
  Layers,
  Loader2,
  MapPin,
  Network,
  RotateCcw,
  Search,
  ShieldQuestion,
} from 'lucide-react';

import {
  IP_TYPE_OPTIONS,
  LOGO_OPTIONS,
  LOGO_POSITION_OPTIONS,
  buildConfiguratorFilename,
  getIpOutputOptions,
} from '@/lib/configurator-options';
import { getTemplateOptions } from '@/lib/actions';
import { generateBatchChunk, validateBatch } from '@/lib/batch-actions';
import {
  TARGET_SITE_OPTIONS,
  buildCombinationRows,
  buildZipFileName,
  resolveIpOutputs,
  splitLogicalBatches,
  type TargetSites,
} from '@/lib/batch/combinations';
import { getBatchCounts } from '@/lib/batch/engine';
import { buildBatchZip } from '@/lib/batch/export';
import { BATCH_LIMITS } from '@/lib/batch/limits';
import type { BatchRowState, BatchState } from '@/lib/batch/types';
import {
  generatePendingRows,
  retryFailedRows,
  summarizePlan,
  validateRows,
  type BatchWorkflowDeps,
} from '@/lib/batch/workflow';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const workflowDeps: BatchWorkflowDeps = {
  validate: (rows) => validateBatch(rows),
  generate: (rows) => generateBatchChunk(rows),
};

type TemplateOption = { value: string; label: string };

function IpOutputMultiSelect({
  options,
  selected,
  disabled,
  onChange,
}: {
  options: Array<{ value: string; label: string }>;
  selected: string[];
  disabled: boolean;
  onChange: (values: string[]) => void;
}) {
  const [search, setSearch] = React.useState('');
  const visible = options.filter((option) => option.label.toLowerCase().includes(search.trim().toLowerCase()));
  const summary = selected.length === 0
    ? `All IP Outputs (${options.length})`
    : selected.length <= 4
      ? selected.join(', ')
      : `${selected.length} selected`;

  const toggle = (value: string, checked: boolean) => {
    const next = checked ? [...selected, value] : selected.filter((item) => item !== value);
    onChange(options.map((option) => option.value).filter((item) => next.includes(item)));
  };

  return (
    <Popover onOpenChange={(open) => !open && setSearch('')}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label="IP Output selection"
          className="h-10 w-full justify-between font-normal"
        >
          <span className="truncate">{disabled ? 'Select an IP type first' : summary}</span>
          <ChevronDown aria-hidden="true" className="ml-2 size-4 shrink-0 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 space-y-2 p-3" align="start">
        <div className="relative">
          <Search aria-hidden="true" className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search IP Output"
            aria-label="Search IP Output"
            className="pl-8"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => onChange(options.map((option) => option.value))}>
            Select All
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange([])}>
            Reset to All
          </Button>
        </div>
        <div role="group" aria-label="IP Outputs" className="max-h-56 space-y-1 overflow-y-auto pr-1">
          {visible.length === 0 && <p className="py-2 text-center text-xs text-muted-foreground">No matching IP Output</p>}
          {visible.map((option) => {
            const id = `batch-ip-output-${option.value}`;
            return (
              <div key={option.value} className="flex items-center gap-2 rounded-md px-1 py-1.5 hover:bg-muted/60">
                <Checkbox
                  id={id}
                  checked={selected.includes(option.value)}
                  onCheckedChange={(checked) => toggle(option.value, checked === true)}
                />
                <Label htmlFor={id} className="flex-1 cursor-pointer text-sm font-normal">{option.label}</Label>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          {selected.length === 0 ? 'No specific selection: every IP Output is used.' : `${selected.length} of ${options.length} selected.`}
        </p>
      </PopoverContent>
    </Popover>
  );
}

function statusBadge(row: BatchRowState) {
  const hasError = row.issues.some((issue) => issue.severity === 'error');
  if (row.status === 'success') return <Badge className="bg-green-600 text-white hover:bg-green-600">Success</Badge>;
  if (row.status === 'failed' || hasError) return <Badge variant="destructive">{row.status === 'failed' ? 'Failed' : 'Invalid'}</Badge>;
  return <Badge variant="secondary">{row.status === 'processing' ? 'Processing' : 'Pending'}</Badge>;
}

function downloadZip(state: BatchState, zipName: string) {
  const bytes = buildBatchZip(state, { groupBySite: true });
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = zipName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function BatchConfigurationWorkspace() {
  const { toast } = useToast();
  const [templates, setTemplates] = React.useState<TemplateOption[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = React.useState(true);
  const [template, setTemplate] = React.useState('');
  const [ipType, setIpType] = React.useState('');
  const [ipOutputs, setIpOutputs] = React.useState<string[]>([]);
  const [targetSites, setTargetSites] = React.useState<TargetSites>('both');
  const [logo, setLogo] = React.useState('');
  const [logoPosition, setLogoPosition] = React.useState('');
  const [plan, setPlan] = React.useState<BatchState | null>(null);
  const [planError, setPlanError] = React.useState('');
  const [isValidating, setIsValidating] = React.useState(false);
  const [run, setRun] = React.useState<BatchState | null>(null);
  const [isRunning, setIsRunning] = React.useState(false);
  const runVersion = React.useRef(0);

  const ipOutputOptions = React.useMemo(() => getIpOutputOptions(ipType), [ipType]);
  const rows = React.useMemo(
    () => (template && ipType
      ? buildCombinationRows({ template, ipType, ipOutputs, targetSites, logo, logoPosition })
      : []),
    [template, ipType, ipOutputs, targetSites, logo, logoPosition],
  );
  const state = run ?? plan;
  const planSummary = plan ? summarizePlan(plan) : null;
  const counts = state ? getBatchCounts(state) : null;
  const logicalBatchCount = splitLogicalBatches(rows).length;
  const templateLabel = templates.find((item) => item.value === template)?.label ?? template;
  const zipName = template && ipType ? buildZipFileName({ template, ipType, targetSites }) : '';

  React.useEffect(() => {
    let active = true;
    getTemplateOptions()
      .then((options) => active && setTemplates(options))
      .catch((error) => {
        if (active) {
          toast({
            title: 'Template catalog unavailable',
            description: error instanceof Error ? error.message : 'Unable to load the catalog.',
            variant: 'destructive',
          });
        }
      })
      .finally(() => active && setIsLoadingTemplates(false));
    return () => {
      active = false;
    };
  }, [toast]);

  // Any change to the selection invalidates earlier results and re-validates the combinations.
  React.useEffect(() => {
    runVersion.current += 1;
    setRun(null);
    setPlan(null);
    setPlanError('');
    if (rows.length === 0) {
      setIsValidating(false);
      return undefined;
    }
    let active = true;
    setIsValidating(true);
    const timer = setTimeout(() => {
      validateRows(rows, workflowDeps)
        .then((validated) => active && setPlan(validated))
        .catch((error) => {
          if (active) {
            setPlan(null);
            setPlanError(error instanceof Error ? error.message : 'Validation failed.');
          }
        })
        .finally(() => active && setIsValidating(false));
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [rows]);

  function handleIpTypeChange(value: string) {
    setIpType(value);
    setIpOutputs([]);
  }

  async function execute(start: () => Promise<BatchState>) {
    const version = runVersion.current;
    setIsRunning(true);
    try {
      const finished = await start();
      if (version !== runVersion.current) return;
      setRun(finished);
      const finalCounts = getBatchCounts(finished);
      if (finalCounts.failed === 0 && finalCounts.pending === 0) {
        downloadZip(finished, zipName);
        toast({ title: 'ZIP downloaded', description: `${finalCounts.success} of ${finalCounts.total} files generated.` });
      } else {
        toast({
          title: 'Partial result',
          description: `${finalCounts.success} of ${finalCounts.total} files generated. Review the failures before downloading.`,
          variant: 'destructive',
        });
      }
    } catch (error) {
      toast({
        title: 'Batch could not be processed',
        description: error instanceof Error ? error.message : 'An unknown error occurred.',
        variant: 'destructive',
      });
    } finally {
      setIsRunning(false);
    }
  }

  const generate = () => plan && execute(() => generatePendingRows(plan, workflowDeps, { onProgress: setRun }));
  const retry = () => run && execute(() => retryFailedRows(run, workflowDeps, { onProgress: setRun }));

  const processed = counts ? counts.success + counts.failed : 0;
  const percent = counts && counts.total > 0 ? Math.round((processed / counts.total) * 100) : 0;
  const isFinished = run !== null && !isRunning && counts !== null && counts.pending === 0;
  const isPartial = isFinished && counts !== null && counts.failed > 0;
  const invalidRows = (state?.rows ?? []).filter((row) => row.issues.some((issue) => issue.severity === 'error'));
  const canGenerate = Boolean(plan) && !isValidating && !isRunning && (planSummary?.validCombinations ?? 0) > 0 && !run;
  const siteGroups = TARGET_SITE_OPTIONS.find((option) => option.value === targetSites)?.sites ?? [];

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(20rem,1fr)]">
      <div className="min-w-0 space-y-3">
        <section aria-labelledby="batch-source-heading" className="space-y-3 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
          <div>
            <h2 id="batch-source-heading" className="text-sm font-semibold">Configuration source</h2>
            <p className="mt-1 text-xs text-muted-foreground">Choose a template and IP type; every combination is generated automatically.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <div className="space-y-2">
              <Label className="flex items-center gap-2"><FileJson aria-hidden="true" className="size-4" />Template <span aria-label="Required" className="text-primary">*</span></Label>
              <Select value={template} onValueChange={setTemplate} disabled={isLoadingTemplates || templates.length === 0 || isRunning}>
                <SelectTrigger aria-label="Template">
                  <SelectValue placeholder={isLoadingTemplates ? 'Loading templates...' : templates.length ? 'Select a template...' : 'No available templates'} />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-2"><ShieldQuestion aria-hidden="true" className="size-4" />IP Type <span aria-label="Required" className="text-primary">*</span></Label>
              <Select value={ipType} onValueChange={handleIpTypeChange} disabled={isRunning}>
                <SelectTrigger aria-label="IP Type"><SelectValue placeholder="Select an IP type..." /></SelectTrigger>
                <SelectContent>
                  {IP_TYPE_OPTIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>

        <section aria-labelledby="batch-output-heading" className="space-y-3 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
          <div>
            <h2 id="batch-output-heading" className="text-sm font-semibold">Outputs and sites</h2>
            <p className="mt-1 text-xs text-muted-foreground">Leave IP Output unselected to generate every IP Output of the IP type.</p>
          </div>
          <div className="space-y-2">
            <Label className="flex items-center gap-2"><Network aria-hidden="true" className="size-4" />IP Output (x)</Label>
            <IpOutputMultiSelect options={ipOutputOptions} selected={ipOutputs} disabled={!ipType || isRunning} onChange={setIpOutputs} />
          </div>
          <div className="space-y-2">
            <Label className="flex items-center gap-2"><MapPin aria-hidden="true" className="size-4" />Target Sites</Label>
            <RadioGroup
              value={targetSites}
              onValueChange={(value) => setTargetSites(value as TargetSites)}
              className="grid grid-cols-1 gap-2 sm:grid-cols-3"
              disabled={isRunning}
            >
              {TARGET_SITE_OPTIONS.map((option) => (
                <Label key={option.value} htmlFor={`target-site-${option.value}`} className={cn('flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-normal', targetSites === option.value && 'border-primary bg-primary/5')}>
                  <RadioGroupItem id={`target-site-${option.value}`} value={option.value} />
                  {option.label}
                </Label>
              ))}
            </RadioGroup>
          </div>
        </section>

        <Collapsible className="rounded-lg border border-border/80 bg-background/35">
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" className="flex h-auto w-full items-center justify-between px-4 py-3 text-sm font-semibold">
              Advanced Options (Logo)
              <ChevronDown aria-hidden="true" className="size-4 opacity-60" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-3 px-4 pb-4">
            <p className="text-xs text-muted-foreground">Optional. Applies to every generated file, as in the Configurator.</p>
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              <div className="space-y-2">
                <Label>Logo</Label>
                <Select value={logo} onValueChange={setLogo} disabled={isRunning}>
                  <SelectTrigger aria-label="Logo"><SelectValue placeholder="Select a logo..." /></SelectTrigger>
                  <SelectContent>{LOGO_OPTIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Logo Position</Label>
                <Select value={logoPosition} onValueChange={setLogoPosition} disabled={isRunning}>
                  <SelectTrigger aria-label="Logo Position"><SelectValue placeholder="Select a position..." /></SelectTrigger>
                  <SelectContent>{LOGO_POSITION_OPTIONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            {(logo || logoPosition) && (
              <Button type="button" variant="ghost" size="sm" onClick={() => { setLogo(''); setLogoPosition(''); }} disabled={isRunning}>
                <RotateCcw aria-hidden="true" className="mr-2 size-4" />Clear logo options
              </Button>
            )}
          </CollapsibleContent>
        </Collapsible>

        {(isRunning || (counts && run)) && counts && (
          <div aria-live="polite" className="space-y-2 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">{isRunning ? 'Generating...' : 'Generation finished'}</span>
              <span className="tabular-nums text-muted-foreground">{processed} of {counts.total} processed</span>
            </div>
            <Progress value={percent} aria-label={`${percent}% processed`} />
            <p className="text-xs text-muted-foreground">
              <span data-testid="success-count">{counts.success}</span> succeeded, <span data-testid="failed-count">{counts.failed}</span> failed
              {counts.pending > 0 ? `, ${counts.pending} pending` : ''}.
            </p>
          </div>
        )}

        {isPartial && counts && (
          <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" className="size-4" />
            <AlertTitle>Partial result</AlertTitle>
            <AlertDescription>
              {counts.failed} of {counts.total} files were not generated. A ZIP downloaded now contains only the {counts.success} successful files; batch-summary.csv lists the failures. The batch is not complete.
            </AlertDescription>
          </Alert>
        )}

        {isFinished && counts && counts.failed === 0 && (
          <Alert>
            <CheckCircle2 aria-hidden="true" className="size-4" />
            <AlertTitle>All files generated</AlertTitle>
            <AlertDescription>{counts.success} of {counts.total} files were generated and downloaded as {zipName}.</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
          {isFinished && counts && counts.failed > 0 && (
            <Button type="button" variant="outline" size="lg" className="h-10" onClick={retry}>
              <RotateCcw aria-hidden="true" className="mr-2 size-4" />Retry {counts.failed} failed
            </Button>
          )}
          {isFinished && counts && counts.success > 0 && (
            <Button type="button" variant="secondary" size="lg" className="h-10" onClick={() => state && downloadZip(state, zipName)}>
              <Download aria-hidden="true" className="mr-2 size-4" />
              {isPartial ? 'Download partial ZIP' : 'Download ZIP again'}
            </Button>
          )}
          {!run && (
            <Button type="button" size="lg" className="h-10 w-full sm:w-auto" disabled={!canGenerate} onClick={generate}>
              {isRunning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              {planSummary && planSummary.invalidCombinations > 0 ? 'Generate valid combinations & Download ZIP' : 'Generate & Download ZIP'}
            </Button>
          )}
          {run && isRunning && (
            <Button type="button" size="lg" className="h-10" disabled>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />Generating...
            </Button>
          )}
        </div>
      </div>

      <aside className="min-w-0 xl:sticky xl:top-4 xl:self-start">
        <Card className="border-border/80 bg-card/70">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Layers aria-hidden="true" className="size-4" />Generation Summary</CardTitle>
            <p className="text-xs text-muted-foreground">Calculated from the Configurator options and the current IP Mapping.</p>
          </CardHeader>
          <CardContent className="space-y-4 p-4 pt-2">
            <dl className="divide-y divide-border/70 text-xs">
              <SummaryRow label="Selected Template" value={templateLabel} />
              <SummaryRow label="IP Type" value={IP_TYPE_OPTIONS.find((item) => item.value === ipType)?.label ?? ''} />
              <SummaryRow label="Selected IP Output Count" value={ipType ? `${resolveIpOutputs(ipType, ipOutputs).length}${ipOutputs.length === 0 ? ' (all)' : ''}` : ''} />
              <SummaryRow label="Target Sites" value={TARGET_SITE_OPTIONS.find((item) => item.value === targetSites)?.label ?? ''} />
              <SummaryRow label="Expected JSON File Count" value={rows.length > 0 ? String(rows.length) : ''} testId="expected-count" />
              <SummaryRow label="Valid Combinations" value={planSummary ? String(planSummary.validCombinations) : isValidating ? 'Validating...' : ''} testId="valid-count" />
              <SummaryRow label="Invalid Combinations" value={planSummary ? String(planSummary.invalidCombinations) : ''} testId="invalid-count" />
              <SummaryRow label="Warning Count" value={planSummary ? String(planSummary.warningCount) : ''} testId="warning-count" />
              <SummaryRow label="ZIP Name" value={zipName} />
            </dl>
            {logicalBatchCount > 1 && (
              <p className="text-xs text-muted-foreground">
                {rows.length} combinations exceed {BATCH_LIMITS.maxRowsPerBatch} per logical batch and are processed as {logicalBatchCount} logical batches.
              </p>
            )}
            {planError && (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden="true" className="size-4" />
                <AlertTitle>Validation unavailable</AlertTitle>
                <AlertDescription>{planError}</AlertDescription>
              </Alert>
            )}
            {invalidRows.length > 0 && (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden="true" className="size-4" />
                <AlertTitle>{invalidRows.length} invalid combination(s)</AlertTitle>
                <AlertDescription>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {invalidRows.map((row) => (
                      <li key={row.rowId}>
                        {row.input.site} / IP Output {row.input.ipOutput}: {row.issues.filter((issue) => issue.severity === 'error').map((issue) => issue.message).join(' ')}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2">Invalid combinations are not generated. The valid combinations can still be generated.</p>
                </AlertDescription>
              </Alert>
            )}
            {rows.length > 0 && (
              <Collapsible>
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="w-full justify-between">
                    Preview File List ({rows.length})
                    <ChevronDown aria-hidden="true" className="size-4 opacity-60" />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-2 space-y-3">
                  {siteGroups.map((site) => {
                    const siteRows = (state?.rows ?? []).filter((row) => row.input.site === site);
                    const fallback = rows.filter((row) => row.site === site);
                    return (
                      <div key={site}>
                        <h3 className="mb-1 text-xs font-semibold">{site} ({siteRows.length || fallback.length})</h3>
                        <ul className="max-h-64 space-y-1 overflow-y-auto pr-1 text-xs" aria-label={`${site} files`}>
                          {(siteRows.length > 0 ? siteRows : []).map((row) => (
                            <li key={row.rowId} className="flex items-center justify-between gap-2 rounded px-1 py-0.5 hover:bg-muted/50">
                              <span className="min-w-0 break-all">{buildConfiguratorFilename(row.input)}</span>
                              {statusBadge(row)}
                            </li>
                          ))}
                          {siteRows.length === 0 && fallback.map((row) => (
                            <li key={row.rowId} className="break-all px-1 py-0.5">{buildConfiguratorFilename({ template: row.template, site: row.site, ipOutput: row.ipOutput })}</li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </CollapsibleContent>
              </Collapsible>
            )}
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}

function SummaryRow({ label, value, testId }: { label: string; value: string; testId?: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd data-testid={testId} className="min-w-0 break-words text-right font-medium text-foreground">{value || '—'}</dd>
    </div>
  );
}
