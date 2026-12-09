'use client';

import * as React from 'react';
import {
  ArrowLeftRight,
  FileJson2,
  FileUp,
  GitCompareArrows,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  X,
} from 'lucide-react';
import { ComparisonResults } from '@/components/compare/comparison-results';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import {
  applyIgnoreRules,
  compareJson,
  selectLegacyArrayRoot,
} from '@/lib/comparison/diff-engine';
import { compareTitanJobs, extractTitanJobs } from '@/lib/comparison/job-matching';
import {
  JsonInputError,
  MAX_JSON_FILE_BYTES,
  parseJsonDocument,
  validateIgnorePath,
  wildcardArrayIndexes,
} from '@/lib/comparison/json-utils';
import type {
  ComparisonMode,
  ComparisonStrategy,
  JsonValue,
  ManualJobMapping,
} from '@/lib/comparison/types';
import {
  getAvailableTemplateEntries,
  parseTemplateCatalog,
  type TemplateCatalogEntry,
} from '@/lib/template-catalog';
import { PageHeader } from '@/components/page-header';
import {
  DEFAULT_IGNORED_PATHS,
  IGNORE_PRESETS,
  resetDefaultIgnoredPaths,
} from '@/lib/comparison/ignore-presets';
import {
  getTitanConfigurationJob,
  getTitanConfigurationReadMode,
  listTitanConfigurationDevices,
  listTitanConfigurationJobs,
} from '@/modules/titan-configuration/server/actions';
import type {
  TitanDeviceSummary,
  TitanJobSummary,
} from '@/modules/titan-configuration/domain/models';

type SideSelection =
  | { kind: 'file'; file?: File }
  | { kind: 'template'; templateName?: string }
  | { kind: 'job'; deviceUid?: string; jobUid?: string; jobName?: string; deviceName?: string };

type LoadedSide = {
  value: JsonValue;
  label: string;
};

type CompletedComparison = {
  mode: ComparisonMode;
  source: LoadedSide;
  reference: LoadedSide;
};

const EMPTY_FILE: SideSelection = { kind: 'file' };
const EMPTY_TEMPLATE: SideSelection = { kind: 'template' };
const EMPTY_JOB: SideSelection = { kind: 'job' };

function getDefaultSelections(mode: ComparisonMode): [SideSelection, SideSelection] {
  if (mode === 'file-file') return [{ ...EMPTY_FILE }, { ...EMPTY_FILE }];
  if (mode === 'template-template') return [{ ...EMPTY_TEMPLATE }, { ...EMPTY_TEMPLATE }];
  if (mode === 'titan-job-template') return [{ ...EMPTY_JOB }, { ...EMPTY_TEMPLATE }];
  return [{ ...EMPTY_FILE }, { ...EMPTY_TEMPLATE }];
}

async function loadSide(
  selection: SideSelection,
  templates: TemplateCatalogEntry[],
): Promise<LoadedSide> {
  if (selection.kind === 'job') {
    if (!selection.deviceUid || !selection.jobUid) {
      throw new Error('Select a TITAN device and Job.');
    }
    const job = await getTitanConfigurationJob(selection.deviceUid, selection.jobUid);
    return {
      value: job.value as JsonValue,
      label: `${selection.deviceName ?? selection.deviceUid} · ${job.name}`,
    };
  }

  if (selection.kind === 'file') {
    if (!selection.file) throw new Error('Select a JSON file for each file input.');
    if (selection.file.size > MAX_JSON_FILE_BYTES) {
      throw new JsonInputError(
        `File "${selection.file.name}" is larger than the ${MAX_JSON_FILE_BYTES / (1024 * 1024)} MB limit.`,
        'file-too-large',
      );
    }
    return {
      value: parseJsonDocument(await selection.file.text()),
      label: selection.file.name,
    };
  }

  if (!selection.templateName) throw new Error('Select a template for each template input.');
  const templatePath = selection.templateName.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(`/templates/${templatePath}`, {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(`Could not load template "${selection.templateName}" (${response.status}).`);
  }
  const content = await response.text();
  return {
    value: parseJsonDocument(content),
    label:
      templates.find((template) => template.filename === selection.templateName)?.displayName ??
      selection.templateName,
  };
}

function TitanJobInputSelection({
  selection,
  onChange,
}: {
  selection: Extract<SideSelection, { kind: 'job' }>;
  onChange: (selection: SideSelection) => void;
}) {
  const [devices, setDevices] = React.useState<TitanDeviceSummary[]>([]);
  const [jobs, setJobs] = React.useState<TitanJobSummary[]>([]);
  const [isLoadingDevices, setIsLoadingDevices] = React.useState(true);
  const [isLoadingJobs, setIsLoadingJobs] = React.useState(false);
  const [refreshVersion, setRefreshVersion] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const [readMode, setReadMode] = React.useState<'synthetic' | 'real-read-only' | null>(null);
  const requestVersion = React.useRef(0);
  const onChangeRef = React.useRef(onChange);
  const selectionRef = React.useRef(selection);
  onChangeRef.current = onChange;
  selectionRef.current = selection;

  React.useEffect(() => {
    let active = true;
    void getTitanConfigurationReadMode()
      .then((mode) => {
        if (active) setReadMode(mode);
      })
      .catch(() => {
        if (active) setReadMode(null);
      });
    void listTitanConfigurationDevices()
      .then((nextDevices) => {
        if (active) {
          setDevices(nextDevices);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'TITAN inventory unavailable.');
      })
      .finally(() => {
        if (active) setIsLoadingDevices(false);
      });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    const request = ++requestVersion.current;
    setJobs([]);
    if (!selection.deviceUid) {
      setIsLoadingJobs(false);
      return;
    }
    setIsLoadingJobs(true);
    void listTitanConfigurationJobs(selection.deviceUid)
      .then((nextJobs) => {
        if (request === requestVersion.current) {
          setJobs(nextJobs);
          if (
            selectionRef.current.jobUid
            && !nextJobs.some((job) => job.uid === selectionRef.current.jobUid)
          ) {
            onChangeRef.current({
              kind: 'job',
              deviceUid: selection.deviceUid,
              deviceName: selectionRef.current.deviceName,
            });
          }
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (request === requestVersion.current) {
          setError(cause instanceof Error ? cause.message : 'Could not load TITAN Jobs.');
        }
      })
      .finally(() => {
        if (request === requestVersion.current) setIsLoadingJobs(false);
      });
  }, [refreshVersion, selection.deviceUid]);

  const changeDevice = (deviceUid: string) => {
    requestVersion.current += 1;
    const device = devices.find((candidate) => candidate.uid === deviceUid);
    setJobs([]);
    onChangeRef.current({
      kind: 'job',
      deviceUid,
      deviceName: device?.name,
    });
  };

  const changeJob = (jobUid: string) => {
    const job = jobs.find((candidate) => candidate.uid === jobUid);
    onChangeRef.current({
      ...selection,
      jobUid,
      jobName: job?.name,
    });
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor="titan-device" className="text-xs font-medium text-foreground">TITAN device</label>
        <Select value={selection.deviceUid ?? ''} onValueChange={changeDevice} disabled={isLoadingDevices || devices.length === 0}>
          <SelectTrigger id="titan-device" className="h-10">
            <SelectValue placeholder={isLoadingDevices ? 'Loading inventory...' : 'Select an HN/HCM TITAN...'} />
          </SelectTrigger>
          <SelectContent>
            {(['HN', 'HCM'] as const).map((site) => {
              const siteDevices = devices.filter((device) => device.site === site);
              return siteDevices.length ? (
                <SelectGroup key={site}>
                  <SelectLabel>{site}</SelectLabel>
                  {siteDevices.map((device) => (
                    <SelectItem key={device.uid} value={device.uid}>{device.name}</SelectItem>
                  ))}
                </SelectGroup>
              ) : null;
            })}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="titan-job" className="text-xs font-medium text-foreground">TITAN Job</label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[11px]"
            disabled={!selection.deviceUid || isLoadingJobs}
            onClick={() => setRefreshVersion((version) => version + 1)}
          >
            <RefreshCw className={`mr-1 size-3 ${isLoadingJobs ? 'animate-spin' : ''}`} />
            Refresh Jobs
          </Button>
        </div>
        <Select value={selection.jobUid ?? ''} onValueChange={changeJob} disabled={!selection.deviceUid || isLoadingJobs || jobs.length === 0}>
          <SelectTrigger id="titan-job" className="h-10">
            <SelectValue placeholder={isLoadingJobs ? 'Loading Jobs...' : 'Select a Job...'} />
          </SelectTrigger>
          <SelectContent>
            {jobs.map((job) => (
              <SelectItem key={job.uid} value={job.uid}>
                <span className="flex items-center gap-2">
                  <span>{job.name}</span>
                  <span className={job.state === 'Running' ? 'text-emerald-500' : 'text-muted-foreground'}>
                    {job.state}
                  </span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
      <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
        <Server className="size-3" />
        {readMode === 'real-read-only'
          ? 'Authorized Control read-only mode. Complete Job JSON is loaded only when Compare runs.'
          : 'Synthetic development mode. No device is contacted.'}
      </p>
    </div>
  );
}

function InputSelection({
  side,
  selection,
  templates,
  onChange,
  onFileTooLarge,
}: {
  side: 'Source' | 'Reference';
  selection: SideSelection;
  templates: TemplateCatalogEntry[];
  onChange: (selection: SideSelection) => void;
  onFileTooLarge: (fileName: string) => void;
}) {
  if (selection.kind === 'job') {
    return <TitanJobInputSelection selection={selection} onChange={onChange} />;
  }

  if (selection.kind === 'file') {
    return (
      <div className="space-y-2">
        <label htmlFor={`${side.toLowerCase()}-json-file`} className="text-xs font-medium text-foreground">
          {side} JSON file
        </label>
        <Input
          id={`${side.toLowerCase()}-json-file`}
          type="file"
          accept=".json,application/json"
          className="h-10 text-sm"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) {
              onChange({ kind: 'file' });
              return;
            }

            if (file.size > MAX_JSON_FILE_BYTES) {
              onChange({ kind: 'file' });
              onFileTooLarge(file.name);
              event.target.value = '';
              return;
            }
            onChange({ kind: 'file', file });
          }}
        />
        <div className="min-h-4 truncate text-[11px] text-muted-foreground" title={selection.file?.name}>
          {selection.file ? `${selection.file.name} · ${(selection.file.size / 1024).toFixed(1)} KB` : 'No file selected'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <label htmlFor={`${side.toLowerCase()}-template`} className="text-xs font-medium text-foreground">
        {side} template
      </label>
      <Select
        value={selection.templateName ?? ''}
        onValueChange={(templateName) => onChange({ kind: 'template', templateName })}
        disabled={templates.length === 0}
      >
        <SelectTrigger id={`${side.toLowerCase()}-template`} className="h-10">
          <SelectValue placeholder={templates.length ? 'Select a template...' : 'Loading catalog...'} />
        </SelectTrigger>
        <SelectContent>
          {templates.map((template) => (
            <SelectItem key={template.filename} value={template.filename}>
              {template.displayName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export default function ComparePage() {
  const [mode, setMode] = React.useState<ComparisonMode>('file-template');
  const [strategy, setStrategy] = React.useState<ComparisonStrategy>('full-json');
  const [source, setSource] = React.useState<SideSelection>({ kind: 'file' });
  const [reference, setReference] = React.useState<SideSelection>({ kind: 'template' });
  const [templates, setTemplates] = React.useState<TemplateCatalogEntry[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = React.useState(true);
  const [isComparing, setIsComparing] = React.useState(false);
  const [comparison, setComparison] = React.useState<CompletedComparison | null>(null);
  const [ignoreInput, setIgnoreInput] = React.useState('');
  const [ignoreInputMode, setIgnoreInputMode] = React.useState<'exact' | 'wildcard'>('exact');
  const [ignoredPaths, setIgnoredPaths] = React.useState<string[]>([...DEFAULT_IGNORED_PATHS]);
  const [ignoreRulesEnabled, setIgnoreRulesEnabled] = React.useState(true);
  const [ignoreRulesOpen, setIgnoreRulesOpen] = React.useState(false);
  const [manualMappings, setManualMappings] = React.useState<ManualJobMapping[]>([]);
  const [manualSourceIndex, setManualSourceIndex] = React.useState('');
  const [manualReferenceIndex, setManualReferenceIndex] = React.useState('');
  const compareRequestVersion = React.useRef(0);
  const { toast } = useToast();

  React.useEffect(() => {
    let active = true;
    async function fetchTemplateCatalog() {
      try {
        const response = await fetch('/templates/index.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
        const catalog = parseTemplateCatalog(await response.json());
        if (active) setTemplates(getAvailableTemplateEntries(catalog));
      } catch (error) {
        if (active) {
          toast({
            title: 'Template catalog unavailable',
            description: error instanceof Error ? error.message : 'Unable to load the catalog.',
            variant: 'destructive',
          });
        }
      } finally {
        if (active) setIsLoadingCatalog(false);
      }
    }
    void fetchTemplateCatalog();
    return () => {
      active = false;
    };
  }, [toast]);

  const clearComparison = React.useCallback(() => {
    compareRequestVersion.current += 1;
    setIsComparing(false);
    setComparison(null);
    setManualMappings([]);
    setManualSourceIndex('');
    setManualReferenceIndex('');
    setIgnoreInput('');
    setIgnoreRulesEnabled(true);
  }, []);

  const updateSource = (selection: SideSelection) => {
    setSource(selection);
    clearComparison();
  };

  const updateReference = (selection: SideSelection) => {
    setReference(selection);
    clearComparison();
  };

  const changeMode = (nextMode: ComparisonMode) => {
    const [nextSource, nextReference] = getDefaultSelections(nextMode);
    setMode(nextMode);
    setSource(nextSource);
    setReference(nextReference);
    clearComparison();
  };

  const swapSides = () => {
    setSource(reference);
    setReference(source);
    clearComparison();
  };

  const handleCompare = async () => {
    const request = ++compareRequestVersion.current;
    setIsComparing(true);
    try {
      const [sourceSide, referenceSide] = await Promise.all([
        loadSide(source, templates),
        loadSide(reference, templates),
      ]);
      if (request === compareRequestVersion.current) {
        setComparison({ mode, source: sourceSide, reference: referenceSide });
        if (!ignoredPaths.length) setIgnoreRulesEnabled(true);
        toast({
          title: 'Inputs loaded',
          description: `${sourceSide.label} and ${referenceSide.label} are ready for review.`,
        });
      }
    } catch (error) {
      if (request === compareRequestVersion.current) {
        toast({
          title: error instanceof JsonInputError && error.code === 'file-too-large'
            ? 'File is too large'
            : error instanceof JsonInputError && error.code === 'invalid-json'
              ? 'Invalid JSON'
              : 'Could not compare inputs',
          description: error instanceof Error ? error.message : 'An unexpected error occurred.',
          variant: 'destructive',
        });
      }
    } finally {
      if (request === compareRequestVersion.current) setIsComparing(false);
    }
  };

  const addIgnoreRule = React.useCallback((candidate: string, allowWildcard: boolean): boolean => {
    try {
      const path = validateIgnorePath(candidate, allowWildcard);
      if (ignoredPaths.includes(path)) {
        toast({ title: 'Path already ignored', description: path });
        return false;
      }
      setIgnoredPaths((current) => [...current, path]);
      if (candidate === ignoreInput) setIgnoreInput('');
      return true;
    } catch (error) {
      toast({
        title: 'Invalid ignore path',
        description: error instanceof Error ? error.message : 'Enter a valid JSON Path.',
        variant: 'destructive',
      });
      return false;
    }
  }, [ignoreInput, ignoredPaths, toast]);

  const addIgnoredPath = React.useCallback(() => {
    addIgnoreRule(ignoreInput, ignoreInputMode === 'wildcard');
  }, [addIgnoreRule, ignoreInput, ignoreInputMode]);

  const ignoreResultPath = React.useCallback((path: string) => {
    addIgnoreRule(path, false);
  }, [addIgnoreRule]);

  const ignoreAcrossJobsAndProfiles = React.useCallback((path: string) => {
    const wildcardPath = wildcardArrayIndexes(path);
    if (addIgnoreRule(wildcardPath, true)) {
      toast({ title: 'Wildcard rule added', description: wildcardPath });
    }
  }, [addIgnoreRule, toast]);

  const addManualJobMapping = () => {
    if (manualSourceIndex === '' || manualReferenceIndex === '') {
      toast({
        title: 'Select both Jobs',
        description: 'Choose one Source Job and one Reference Job to create a manual mapping.',
        variant: 'destructive',
      });
      return;
    }
    const sourceNumber = Number(manualSourceIndex);
    const referenceNumber = Number(manualReferenceIndex);
    if (
      !Number.isInteger(sourceNumber) ||
      !Number.isInteger(referenceNumber) ||
      sourceNumber < 1 ||
      sourceNumber > sourceJobOptions.length ||
      referenceNumber < 1 ||
      referenceNumber > referenceJobOptions.length
    ) {
      toast({
        title: 'Invalid Job selection',
        description: 'Enter a valid Source and Reference Job number from the overview.',
        variant: 'destructive',
      });
      return;
    }
    const sourceIndex = sourceNumber - 1;
    const referenceIndex = referenceNumber - 1;
    setManualMappings((current) => [
      ...current.filter(
        (mapping) => mapping.sourceIndex !== sourceIndex && mapping.referenceIndex !== referenceIndex,
      ),
      { sourceIndex, referenceIndex },
    ]);
    setManualSourceIndex('');
    setManualReferenceIndex('');
  };

  const sourceJobOptions = React.useMemo(
    () => comparison ? extractTitanJobs(comparison.source.value) : [],
    [comparison],
  );
  const referenceJobOptions = React.useMemo(
    () => comparison ? extractTitanJobs(comparison.reference.value) : [],
    [comparison],
  );

  const rawResult = React.useMemo(
    () => {
      if (!comparison) return null;
      if (strategy === 'titan-job-aware') {
        return compareTitanJobs(
          comparison.source.value,
          comparison.reference.value,
          [],
          manualMappings,
        );
      }
      if (strategy === 'legacy-first-job') {
        if (
          (Array.isArray(comparison.source.value) && comparison.source.value.length === 0) ||
          (Array.isArray(comparison.reference.value) && comparison.reference.value.length === 0)
        ) {
          return null;
        }
        return compareJson(
          selectLegacyArrayRoot(comparison.source.value),
          selectLegacyArrayRoot(comparison.reference.value),
          [],
        );
      }
      return compareJson(comparison.source.value, comparison.reference.value);
    },
    [comparison, manualMappings, strategy],
  );
  const result = React.useMemo(
    () => rawResult
      ? applyIgnoreRules(rawResult, ignoreRulesEnabled ? ignoredPaths : [])
      : null,
    [ignoreRulesEnabled, ignoredPaths, rawResult],
  );

  const canCompare = !isComparing &&
    (source.kind === 'file'
      ? Boolean(source.file)
      : source.kind === 'job'
        ? Boolean(source.deviceUid && source.jobUid)
        : Boolean(source.templateName)) &&
    (reference.kind === 'file'
      ? Boolean(reference.file)
      : reference.kind === 'job'
        ? Boolean(reference.deviceUid && reference.jobUid)
        : Boolean(reference.templateName));

  return (
    <div className="w-full space-y-4">
      <PageHeader
        eyebrow="Configuration / Validation"
        title="Advanced JSON Compare"
        description="Compare configuration files and catalog templates locally in your browser."
      />

      <Card className="w-full border-border/80">
        <CardHeader className="p-4 pb-2 sm:px-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <GitCompareArrows aria-hidden="true" className="size-4 text-primary" />
                Comparison workspace
              </CardTitle>
              <CardDescription className="mt-1 text-xs">
                JSON files are read and compared in this browser; file contents are not sent to a server.
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-[11px]">
              {isLoadingCatalog ? 'Loading templates...' : `${templates.length} templates`}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 p-4 pt-3 sm:p-5 sm:pt-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-full max-w-xs space-y-1.5">
              <label htmlFor="comparison-mode" className="text-xs font-medium text-foreground">
                Comparison mode
              </label>
              <Select value={mode} onValueChange={(value) => changeMode(value as ComparisonMode)}>
                <SelectTrigger id="comparison-mode" className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="file-template">File vs Template</SelectItem>
                  <SelectItem value="file-file">File vs File</SelectItem>
                  <SelectItem value="template-template">Template vs Template</SelectItem>
                  <SelectItem value="titan-job-template">TITAN Job vs Template</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="pb-2 text-[11px] text-muted-foreground">
              Maximum input size: {MAX_JSON_FILE_BYTES / (1024 * 1024)} MB per file.
            </p>
          </div>
          <details className="rounded-md border border-border/70 bg-background/30 px-3 py-2">
            <summary className="cursor-pointer text-xs font-medium text-foreground">
              Advanced Options
            </summary>
            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(12rem,18rem)_minmax(0,1fr)] sm:items-end">
              <div className="space-y-1.5">
                <label htmlFor="comparison-strategy" className="text-xs font-medium text-foreground">
                  Comparison strategy
                </label>
                <Select
                  value={strategy}
                  onValueChange={(value) => setStrategy(value as ComparisonStrategy)}
                >
                  <SelectTrigger id="comparison-strategy" className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="full-json">Full JSON Structural</SelectItem>
                    <SelectItem value="titan-job-aware">TITAN Job-Aware</SelectItem>
                    <SelectItem value="legacy-first-job">Legacy First Job Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-[11px] leading-4 text-muted-foreground">
                {strategy === 'titan-job-aware'
                  ? 'Pairs Jobs by unique identity and verified technical structure; use when Job order or identifiers differ. Uncertain pairs remain ambiguous or unmatched.'
                  : strategy === 'legacy-first-job'
                    ? 'Compatibility mode: compares only the first item of a root array. Remaining Jobs are excluded.'
                    : 'Default: compares the complete JSON root and preserves array order. No Job or codec is excluded.'}
              </p>
            </div>
          </details>

          <div className="grid items-center gap-3 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <section className="min-w-0 space-y-3 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <FileUp aria-hidden="true" className="size-4 text-primary" />
                Source
                <Badge variant="secondary" className="text-[10px] normal-case">{source.kind}</Badge>
              </div>
              <InputSelection
                side="Source"
                selection={source}
                templates={templates}
                onChange={updateSource}
                onFileTooLarge={(fileName) => toast({
                  title: 'File is too large',
                  description: `"${fileName}" exceeds the ${MAX_JSON_FILE_BYTES / (1024 * 1024)} MB limit.`,
                  variant: 'destructive',
                })}
              />
            </section>

            <Button
              type="button"
              variant="outline"
              size="icon"
              className="mx-auto size-9 rotate-90 lg:rotate-0"
              onClick={swapSides}
              disabled={mode === 'titan-job-template'}
              aria-label="Swap Source and Reference"
              title="Swap Source and Reference"
            >
              <ArrowLeftRight className="size-4" />
            </Button>

            <section className="min-w-0 space-y-3 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <FileJson2 aria-hidden="true" className="size-4 text-primary" />
                Reference
                <Badge variant="secondary" className="text-[10px] normal-case">{reference.kind}</Badge>
              </div>
              <InputSelection
                side="Reference"
                selection={reference}
                templates={templates}
                onChange={updateReference}
                onFileTooLarge={(fileName) => toast({
                  title: 'File is too large',
                  description: `"${fileName}" exceeds the ${MAX_JSON_FILE_BYTES / (1024 * 1024)} MB limit.`,
                  variant: 'destructive',
                })}
              />
            </section>
          </div>

          <div className="flex flex-col gap-3 border-t border-border pt-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <Popover open={ignoreRulesOpen} onOpenChange={setIgnoreRulesOpen}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="outline" className="h-9">
                    Ignore Rules
                    <Badge variant="secondary" className="ml-1">{ignoredPaths.length}</Badge>
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[min(22rem,calc(100vw-2rem))] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold">Ignore Rules</div>
                      <p className="text-[11px] text-muted-foreground">Rules filter diff rows; Job coverage is unchanged.</p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[10px]"
                        onClick={() => setIgnoredPaths((current) => [
                          ...new Set([...current, ...IGNORE_PRESETS.map((preset) => preset.path)]),
                        ])}
                      >
                        Select All
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[10px]"
                        onClick={() => setIgnoredPaths([])}
                      >
                        Clear All
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[10px]"
                        onClick={() => setIgnoredPaths((current) => resetDefaultIgnoredPaths(current))}
                      >
                        Reset Default
                      </Button>
                    </div>
                  </div>
                  {(['Runtime', 'Identity', 'Input', 'Output', 'Optional'] as const).map((group) => (
                    <fieldset key={group} className="space-y-1">
                      <legend className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {group}
                      </legend>
                      {IGNORE_PRESETS.filter((preset) => preset.group === group).map((preset) => (
                        <label key={preset.path} className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 hover:bg-muted/50">
                          <Checkbox
                            checked={ignoredPaths.includes(preset.path)}
                            onCheckedChange={(checked) => {
                              setIgnoredPaths((current) => checked === true
                                ? [...new Set([...current, preset.path])]
                                : current.filter((path) => path !== preset.path));
                            }}
                            aria-label={`Ignore ${preset.label}`}
                            className="mt-0.5"
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-medium">{preset.label}</span>
                            <code className="block break-all text-[10px] text-muted-foreground">{preset.path}</code>
                          </span>
                        </label>
                      ))}
                    </fieldset>
                  ))}
                  <p className="border-t border-border pt-2 text-[10px] leading-4 text-muted-foreground">
                    Root array wildcards also match a root object where the outer Job array is absent.
                    {mode === 'titan-job-template'
                      ? ' Runtime Job UID is selected by default; Job configuration fields remain compared.'
                      : ''}
                  </p>
                </PopoverContent>
              </Popover>
              <div className="flex min-w-[17rem] flex-1 items-center gap-2">
                <Select
                  value={ignoreInputMode}
                  onValueChange={(value) => setIgnoreInputMode(value as 'exact' | 'wildcard')}
                >
                  <SelectTrigger className="h-9 w-36" aria-label="Custom ignore path type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="exact">Exact Path</SelectItem>
                    <SelectItem value="wildcard">Wildcard Path</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  value={ignoreInput}
                  onChange={(event) => setIgnoreInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addIgnoredPath();
                    }
                  }}
                  placeholder={ignoreInputMode === 'exact' ? 'Exact path, e.g. $.Input[0].Url' : 'Wildcard path, e.g. $[*].Name'}
                  aria-label={`Custom ${ignoreInputMode} JSON Path to ignore`}
                  className="h-9"
                />
                <Button type="button" variant="outline" size="sm" className="h-9" onClick={addIgnoredPath}>
                  <Plus className="size-4" />
                  Add Rule
                </Button>
              </div>
              <label className="flex h-9 items-center gap-2 rounded-md border border-input px-2.5 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={ignoreRulesEnabled}
                  onChange={(event) => setIgnoreRulesEnabled(event.target.checked)}
                  className="size-4 accent-primary"
                />
                Apply ignore rules
              </label>
              <div className="flex max-w-full flex-wrap gap-1">
                {ignoredPaths.map((path) => (
                  <Badge key={path} variant="outline" className="max-w-full gap-1 font-mono text-[10px]">
                    <span className="max-w-56 truncate" title={path}>{path}</span>
                    <button
                      type="button"
                      aria-label={`Remove ignore rule ${path}`}
                      className="rounded-sm hover:text-destructive"
                      onClick={() => setIgnoredPaths((current) => current.filter((entry) => entry !== path))}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>
            <Button
              type="button"
              size="lg"
              className="h-10 w-full shrink-0 xl:w-auto"
              onClick={() => void handleCompare()}
              disabled={!canCompare}
            >
              {isComparing ? <Loader2 className="size-4 animate-spin" /> : <GitCompareArrows className="size-4" />}
              {isComparing ? 'Comparing...' : 'Compare'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {!comparison && (
        <div className="flex min-h-36 items-center justify-center rounded-lg border border-dashed border-border bg-card/30 px-5 py-7 text-center">
          <div className="max-w-md space-y-2">
            <GitCompareArrows aria-hidden="true" className="mx-auto size-5 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Ready to compare</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Select a comparison mode and both inputs. Results include matching and differing values.
            </p>
          </div>
        </div>
      )}

      {comparison && strategy === 'legacy-first-job' && !result && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          Legacy First Job Only cannot compare an empty root array because it has no first Job.
        </div>
      )}

      {comparison && result && (
        <>
          {strategy === 'legacy-first-job' && (
            <div role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
              Legacy First Job Only compares only the first item when an input root is an array. Remaining array Jobs are not included.
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Source:</span>
            <span className="max-w-64 truncate" title={comparison.source.label}>{comparison.source.label}</span>
            <span aria-hidden="true">→</span>
            <span className="font-medium text-foreground">Reference:</span>
            <span className="max-w-64 truncate" title={comparison.reference.label}>{comparison.reference.label}</span>
          </div>
          {strategy === 'titan-job-aware' && result.jobOverview && (
            <section className="space-y-3 rounded-lg border border-border/80 bg-card/40 p-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
                {[
                  ['Source Jobs', result.jobOverview.totalSourceJobs],
                  ['Reference Jobs', result.jobOverview.totalReferenceJobs],
                  ['Paired Jobs', result.jobOverview.pairedJobs],
                  ['Unmatched Source', result.jobOverview.unmatchedSourceJobs],
                  ['Unmatched Reference', result.jobOverview.unmatchedReferenceJobs],
                  ['Ambiguous Jobs', result.jobOverview.ambiguousJobs],
                  ['Coverage', `${result.jobOverview.comparisonCoverage}%`],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-md border border-border/70 bg-background/50 px-2.5 py-2">
                    <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
                    <div className="mt-1 text-sm font-semibold tabular-nums text-foreground">{value}</div>
                  </div>
                ))}
              </div>
              {result.jobOverview.comparisonCoverage < 100 && (
                <p role="status" className="text-xs font-medium text-amber-700 dark:text-amber-300">
                  Comparison coverage is incomplete. Resolve every ambiguous or unmatched Job before treating this as a complete comparison.
                </p>
              )}
              <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <Input
                  type="number"
                  min={1}
                  max={sourceJobOptions.length}
                  step={1}
                  value={manualSourceIndex}
                  onChange={(event) => setManualSourceIndex(event.target.value)}
                  aria-label="Source Job number for manual mapping"
                  placeholder={`Source Job number (1–${sourceJobOptions.length})`}
                  className="h-9"
                />
                <Input
                  type="number"
                  min={1}
                  max={referenceJobOptions.length}
                  step={1}
                  value={manualReferenceIndex}
                  onChange={(event) => setManualReferenceIndex(event.target.value)}
                  aria-label="Reference Job number for manual mapping"
                  placeholder={`Reference Job number (1–${referenceJobOptions.length})`}
                  className="h-9"
                />
                <Button type="button" variant="outline" className="h-9" onClick={addManualJobMapping}>
                  Map Jobs
                </Button>
              </div>
              <p className="text-[10px] text-muted-foreground">
                Enter the Job numbers shown in the overview above; manual mapping may intentionally pair different identifiers.
              </p>
              {manualMappings.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {manualMappings.map((mapping) => (
                    <Badge key={`${mapping.sourceIndex}:${mapping.referenceIndex}`} variant="outline" className="gap-1 text-[10px]">
                      Manual: Source {mapping.sourceIndex + 1} ↔ Reference {mapping.referenceIndex + 1}
                      <button
                        type="button"
                        aria-label={`Remove manual mapping Source ${mapping.sourceIndex + 1} and Reference ${mapping.referenceIndex + 1}`}
                        className="rounded-sm hover:text-destructive"
                        onClick={() => setManualMappings((current) => current.filter((entry) => entry !== mapping))}
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </section>
          )}
          <ComparisonResults
            result={result}
            mode={comparison.mode}
            strategy={strategy}
            sourceLabel={comparison.source.label}
            referenceLabel={comparison.reference.label}
            ignoredPaths={ignoreRulesEnabled ? ignoredPaths : []}
            onIgnoreExactPath={ignoreResultPath}
            onIgnoreWildcardPath={ignoreAcrossJobsAndProfiles}
          />
        </>
      )}
    </div>
  );
}
