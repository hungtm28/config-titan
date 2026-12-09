"use client";

import * as React from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  FileJson,
  MapPin,
  Network,
  Image as ImageIcon,
  Move,
  Download,
  Loader2,
  Send,
  ShieldCheck,
  ShieldQuestion,
  TriangleAlert,
} from 'lucide-react';

import { ConfiguratorSchema, type ConfiguratorValues } from '@/lib/definitions';
import {
  IP_OUTPUT_DRM_OPTIONS as ipOutputsDRM,
  IP_OUTPUT_NON_DRM_OPTIONS as ipOutputsNonDRM,
  IP_TYPE_OPTIONS as ipTypes,
  LOGO_OPTIONS as logos,
  LOGO_POSITION_OPTIONS as logoPositions,
  SITE_OPTIONS as sites,
  buildConfiguratorFilename,
} from '@/lib/configurator-options';
import { generateJson, getTemplateOptions } from '@/lib/actions';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { TitanConfigurationDeviceDto } from '@/modules/titan-configuration/domain/deployment';
import { useToast } from '@/hooks/use-toast';
import { Progress } from './ui/progress';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import {
  createGeneratedImportCandidate,
  isImportCandidateCurrent,
  type GeneratedImportCandidate,
} from '@/modules/titan-configuration/application/import-workflow';

const requiredFields: (keyof Pick<ConfiguratorValues, 'template' | 'site' | 'ipType' | 'ipOutput'>)[] = [
  'template',
  'site',
  'ipType',
  'ipOutput',
];

function getOptionLabel(
  options: { value: string; label: string }[],
  value: string | undefined,
) {
  if (!value) return '';
  return options.find((option) => option.value === value)?.label ?? value;
}

export function ConfiguratorForm() {
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [templates, setTemplates] = React.useState<{value: string, label: string}[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = React.useState(true);
  const [devices, setDevices] = React.useState<TitanConfigurationDeviceDto[]>([]);
  const [isLoadingDevices, setIsLoadingDevices] = React.useState(true);
  const [targetDeviceId, setTargetDeviceId] = React.useState('');
  const [generatedCandidate, setGeneratedCandidate] = React.useState<GeneratedImportCandidate | null>(null);
  const [isImporting, setIsImporting] = React.useState(false);
  const [validationMessage, setValidationMessage] = React.useState('');
  const [approvalId, setApprovalId] = React.useState('');
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [currentIpList, setCurrentIpList] = React.useState<{value: string, label: string}[]>([]);
  const { toast } = useToast();

  const form = useForm<ConfiguratorValues>({
    resolver: zodResolver(ConfiguratorSchema),
    defaultValues: {
        template: '',
        site: '',
        ipType: '',
        ipOutput: '',
        logo: '',
        logoPosition: ''
    },
  });

  const ipType = useWatch({ control: form.control, name: 'ipType' });
  const watchedValues = useWatch({ control: form.control });
  const validation = ConfiguratorSchema.safeParse(watchedValues);
  const validationIssues = validation.success ? [] : validation.error.issues;
  const completedRequiredFields = requiredFields.filter(
    (field) => !validationIssues.some((issue) => issue.path[0] === field),
  ).length;
  const completionPercent = Math.round((completedRequiredFields / requiredFields.length) * 100);
  const formSignature = JSON.stringify(watchedValues);
  const candidateIsCurrent = isImportCandidateCurrent(generatedCandidate, formSignature, targetDeviceId);
  const selectedTarget = devices.find((device) => device.id === targetDeviceId);

  React.useEffect(() => {
    if (ipType === 'DRM') {
      setCurrentIpList(ipOutputsDRM);
    } else if (ipType === 'NonDRM') {
      setCurrentIpList(ipOutputsNonDRM);
    } else {
      setCurrentIpList([]);
    }
    form.resetField('ipOutput');
  }, [ipType, form]);

  React.useEffect(() => {
    let active = true;
    async function fetchTemplates() {
      try {
        const options = await getTemplateOptions();
        if (active) setTemplates(options);
      } catch (error) {
        if (active) {
          toast({
            title: 'Template catalog unavailable',
            description: error instanceof Error ? error.message : 'Unable to load the catalog.',
            variant: 'destructive',
          });
        }
      } finally {
        if (active) setIsLoadingTemplates(false);
      }
    }
    void fetchTemplates();
    return () => {
      active = false;
    };
  }, [toast]);

  React.useEffect(() => {
    let active = true;
    async function fetchDevices() {
      try {
        const response = await fetch('/api/titan-configuration/devices', { cache: 'no-store' });
        const data = await response.json() as {
          devices?: TitanConfigurationDeviceDto[];
          message?: string;
          code?: string;
        };
        if (!response.ok) throw new Error(data.message ?? data.code ?? 'TITAN configuration is unavailable.');
        if (active) setDevices(data.devices ?? []);
      } catch (error) {
        if (active) {
          setValidationMessage(error instanceof Error ? error.message : 'TITAN targets are unavailable.');
        }
      } finally {
        if (active) setIsLoadingDevices(false);
      }
    }
    void fetchDevices();
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    setApprovalId('');
    setReviewOpen(false);
    setGeneratedCandidate(null);
    setValidationMessage((current) => current.startsWith('Validated') ? '' : current);
  }, [targetDeviceId]);

  React.useEffect(() => {
    setApprovalId('');
    setReviewOpen(false);
    setGeneratedCandidate(null);
  }, [formSignature]);

  React.useEffect(() => {
    let timer: NodeJS.Timeout;
    if (isGenerating && progress < 90) {
      timer = setTimeout(() => {
        setProgress((prev) => Math.min(prev + Math.random() * 20, 90));
      }, 300);
    }
    return () => clearTimeout(timer);
  }, [isGenerating, progress]);

  async function onSubmit(data: ConfiguratorValues) {
    setIsGenerating(true);
    setProgress(10);

    try {
      const jsonString = await generateJson(data);
      setProgress(100);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      
      const downloadName = buildConfiguratorFilename(data);

      a.download = downloadName;
      document.body.appendChild(a);
a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      toast({
        title: 'Success!',
        description: 'Your JSON file has been generated and downloaded.',
        variant: 'default',
        className: 'bg-accent text-accent-foreground border-green-300'
      });

    } catch (error) {
      console.error(error);
      toast({
        title: 'Error Generating File',
        description:
          error instanceof Error ? error.message : 'An unknown error occurred.',
        variant: 'destructive',
      });
    } finally {
      setTimeout(() => {
        setIsGenerating(false);
        setTimeout(() => setProgress(0), 500);
      }, 500);
    }
  }

  async function preflightImport(data: ConfiguratorValues) {
    if (isImporting || !selectedTarget) return;
    setIsImporting(true);
    setApprovalId('');
    setReviewOpen(false);
    try {
      const json = await generateJson(data);
      const candidate = createGeneratedImportCandidate(
        json,
        JSON.stringify(data),
        selectedTarget.id,
      );
      setGeneratedCandidate(candidate);
      const valid = await validateImportCandidate(candidate);
      if (valid) setReviewOpen(true);
    } catch (error) {
      setGeneratedCandidate(null);
      setValidationMessage(error instanceof Error ? error.message : 'Generation or preflight failed.');
    } finally {
      setIsImporting(false);
    }
  }

  async function validateImportCandidate(candidate: GeneratedImportCandidate) {
      if (!isImportCandidateCurrent(candidate, JSON.stringify(watchedValues), targetDeviceId)) return false;
      try {
        const response = await fetch('/api/titan-configuration/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            operation: 'validate',
            deviceId: candidate.targetDeviceId,
            configuration: candidate.json,
            configurationSite: candidate.site,
            templateName: candidate.templateName,
          }),
        });
        const data = await response.json() as {
          ok?: boolean;
          message?: string;
          validation?: { issues?: Array<{ message: string }> };
          vendorErrors?: Array<{ message: string; path?: string }>;
          diagnostic?: {
            stage: string;
            method: string;
            endpointPath: string;
            status: number | null;
            contentType: string | null;
            responseBodyLength: number | null;
            durationMs: number;
            reason: string;
            sanitizedVendorError?: string;
          };
        };
        if (!response.ok) {
          const issues = data.validation?.issues?.map((issue) => issue.message).join(' ');
          const vendor = data.vendorErrors
            ?.map((issue) => `${issue.path ? `${issue.path}: ` : ''}${issue.message}`)
            .join(' ');
          const diagnostic = data.diagnostic
            ? `${data.diagnostic.reason} ${data.diagnostic.method} ${data.diagnostic.endpointPath}; status=${data.diagnostic.status ?? 'none'}; content-type=${data.diagnostic.contentType ?? 'none'}; body=${data.diagnostic.responseBodyLength ?? 'none'} bytes; duration=${data.diagnostic.durationMs} ms${data.diagnostic.sanitizedVendorError ? `; vendor=${data.diagnostic.sanitizedVendorError}` : ''}`
            : '';
          throw new Error(diagnostic || vendor || issues || data.message || 'Import validation failed.');
        }
        setValidationMessage('Validated for simulated create-only import.');
        return true;
      } catch (error) {
        setValidationMessage(error instanceof Error ? error.message : 'Validation failed.');
        return false;
      }
  }

  async function authorizeImport() {
      if (isImporting || !candidateIsCurrent || !generatedCandidate || !selectedTarget) return;
      setIsImporting(true);
      try {
        const response = await fetch('/api/titan-configuration/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            operation: 'approve',
            deviceId: selectedTarget.id,
            configuration: generatedCandidate.json,
            configurationSite: generatedCandidate.site,
            templateName: generatedCandidate.templateName,
          }),
        });
        const data = await response.json() as { ok?: boolean; approval?: { id: string }; message?: string };
        if (!response.ok || !data.approval) throw new Error(data.message ?? 'Authorization failed.');
        setApprovalId(data.approval.id);
        setValidationMessage('Explicit Admin approval confirmed for one simulated import.');
      } catch (error) {
        setValidationMessage(error instanceof Error ? error.message : 'Authorization failed.');
      } finally {
        setIsImporting(false);
      }
  }

  async function importNewJob() {
      if (!candidateIsCurrent || !generatedCandidate || !selectedTarget || !approvalId) return;
      setIsImporting(true);
      try {
        const response = await fetch('/api/titan-configuration/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            operation: 'deploy',
            deviceId: selectedTarget.id,
            configuration: generatedCandidate.json,
            configurationSite: generatedCandidate.site,
            templateName: generatedCandidate.templateName,
            approvalId,
          }),
        });
        const data = await response.json() as {
          ok?: boolean;
          mode?: 'mock' | 'real-lab';
          outcome?: 'simulated' | 'verified' | 'rejected' | 'uncertain';
          message?: string;
          attemptId?: string;
        };
        if (!response.ok || !data.ok) throw new Error(data.message ?? 'Simulated import failed.');
        setApprovalId('');
        setValidationMessage(`${data.message} Audit attempt: ${data.attemptId}`);
        toast({
          title: data.mode === 'real-lab' ? 'Real lab import verified' : 'Simulated import complete',
          description: data.message ?? 'No TITAN device was contacted.',
        });
      } catch (error) {
        setApprovalId('');
        setValidationMessage(error instanceof Error ? error.message : 'Simulated import failed.');
      } finally {
        setIsImporting(false);
    }
  }

  return (
    <Form {...form}>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(18rem,1fr)]">
      <form onSubmit={form.handleSubmit(onSubmit)} className="min-w-0 space-y-3">
        <section aria-labelledby="config-source-heading" className="space-y-3 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
          <div>
            <h2 id="config-source-heading" className="text-sm font-semibold">Configuration source</h2>
            <p className="mt-1 text-xs text-muted-foreground">Select a template and target site.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <FormField
              control={form.control}
              name="template"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2">
                    <FileJson aria-hidden="true" className="size-4" />
                    Template <span aria-label="Required" className="text-primary">*</span>
                  </FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value} disabled={isLoadingTemplates || templates.length === 0}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue
                          placeholder={
                            isLoadingTemplates
                              ? 'Loading templates...'
                              : templates.length
                                ? 'Select a template...'
                                : 'No available templates'
                          }
                        />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {templates.map((template) => (
                        <SelectItem key={template.value} value={template.value}>{template.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="site"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2">
                    <MapPin aria-hidden="true" className="size-4" />
                    Site <span aria-label="Required" className="text-primary">*</span>
                  </FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger><SelectValue placeholder="Select a site..." /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {sites.map((site) => (
                        <SelectItem key={site.value} value={site.value}>{site.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </section>

        <section aria-labelledby="config-network-heading" className="space-y-3 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
          <div>
            <h2 id="config-network-heading" className="text-sm font-semibold">Network output selection</h2>
            <p className="mt-1 text-xs text-muted-foreground">Output values remain governed by the existing mapping rules.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <FormField
              control={form.control}
              name="ipType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2">
                    <ShieldQuestion aria-hidden="true" className="size-4" />
                    IP Type <span aria-label="Required" className="text-primary">*</span>
                  </FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger><SelectValue placeholder="Select an IP type..." /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {ipTypes.map((type) => (
                        <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="ipOutput"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2">
                    <Network aria-hidden="true" className="size-4" />
                    IP Output (x) <span aria-label="Required" className="text-primary">*</span>
                  </FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value} disabled={!ipType}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder={!ipType ? 'Select an IP type first' : 'Select an IP output...'} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {currentIpList.map((ip) => (
                        <SelectItem key={ip.value} value={ip.value}>{ip.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </section>

        <section aria-labelledby="config-logo-heading" className="space-y-3 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
          <div>
            <h2 id="config-logo-heading" className="text-sm font-semibold">Logo customization</h2>
            <p className="mt-1 text-xs text-muted-foreground">Logo settings are optional.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            <FormField
              control={form.control}
              name="logo"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2">
                    <ImageIcon aria-hidden="true" className="size-4" />
                    Logo
                  </FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger><SelectValue placeholder="Select a logo..." /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {logos.map((logo) => (
                        <SelectItem key={logo.value} value={logo.value}>{logo.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="logoPosition"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="flex items-center gap-2">
                    <Move aria-hidden="true" className="size-4" />
                    Logo Position
                  </FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger><SelectValue placeholder="Select a position..." /></SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {logoPositions.map((position) => (
                        <SelectItem key={position.value} value={position.value}>{position.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </section>

        {isGenerating && (
          <div aria-live="polite" className="space-y-2 px-1 pt-2">
            <Progress value={progress} className="w-full" />
            <p className="text-center text-xs text-muted-foreground">Generating your file...</p>
          </div>
        )}

        <div className="flex justify-end border-t border-border pt-3">
          <Button type="submit" size="lg" className="h-10 w-full sm:w-auto" disabled={isGenerating}>
            {isGenerating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <Download className="mr-2 h-4 w-4" />
                Generate & Download
              </>
            )}
          </Button>
        </div>
        <section className="space-y-3 rounded-lg border border-primary/25 bg-primary/5 p-3 sm:p-4" aria-labelledby="import-new-job-heading">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="import-new-job-heading" className="text-sm font-semibold">Import New Job</h2>
              <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-200">
                Simulated only
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Create-only mock contract. No TITAN device is contacted and no Job is started, stopped, deleted or overwritten.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
            <div className="space-y-1.5">
              <label htmlFor="target-titan" className="text-xs font-medium">Target TITAN</label>
              <Select value={targetDeviceId} onValueChange={setTargetDeviceId} disabled={isLoadingDevices || devices.length === 0}>
                <SelectTrigger id="target-titan" className="h-10">
                  <SelectValue placeholder={isLoadingDevices ? 'Loading TITAN devices...' : devices.length ? 'Select target TITAN...' : 'Unavailable'} />
                </SelectTrigger>
                <SelectContent>
                  {(['HN', 'HCM'] as const).map((site) => {
                    const siteDevices = devices.filter((device) => device.site === site);
                    return siteDevices.length ? (
                      <SelectGroup key={site}>
                        <SelectLabel>{site}</SelectLabel>
                        {siteDevices.map((device) => (
                          <SelectItem key={device.id} value={device.id}>{device.displayName}</SelectItem>
                        ))}
                      </SelectGroup>
                    ) : null;
                  })}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              className="h-10"
              onClick={() => void form.handleSubmit(preflightImport)()}
              disabled={!selectedTarget || isGenerating || isImporting}
            >
              {isImporting ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Send className="mr-2 size-4" />}
              Generate &amp; Import
            </Button>
          </div>
          {candidateIsCurrent && generatedCandidate ? (
            <div className="grid gap-2 rounded-md border border-border/70 bg-background/60 p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <SummaryRow label="Job" value={generatedCandidate.jobName} />
              <SummaryRow label="Service UID" value={generatedCandidate.jobUid} />
              <SummaryRow label="Template UID" value={generatedCandidate.templateUid} />
              <SummaryRow label="Template" value={generatedCandidate.templateName} />
              <SummaryRow label="Configuration Site" value={generatedCandidate.site} />
              <SummaryRow label="Target Site" value={selectedTarget?.site ?? 'Select target'} />
            </div>
          ) : (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <TriangleAlert className="size-4" />
              Select a target and use Generate &amp; Import to create a fresh validated candidate.
            </p>
          )}
          {!candidateIsCurrent && generatedCandidate && (
            <p role="alert" className="text-xs text-amber-700 dark:text-amber-200">
              Configuration changed. Generate again before validation or import.
            </p>
          )}
          {validationMessage && (
            <p className="break-words rounded-md border border-border/70 bg-background/60 px-3 py-2 text-xs">
              {validationMessage}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              onClick={() => void authorizeImport()}
              disabled={!candidateIsCurrent || isImporting || !selectedTarget}
              variant="outline"
            >
              <ShieldCheck className="mr-2 size-4" />
              Authorize Reviewed Candidate
            </Button>
            <Button
              type="button"
              onClick={() => void importNewJob()}
              disabled={!approvalId || !candidateIsCurrent || isImporting}
            >
              <Send className="mr-2 size-4" />
              Run Approved Import
            </Button>
          </div>
        </section>
        <AlertDialog open={reviewOpen} onOpenChange={setReviewOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Review simulated Job import</AlertDialogTitle>
              <AlertDialogDescription>
                A fresh configuration was generated and passed preflight validation. Confirm only if this create-only simulated operation is authorized.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {generatedCandidate && selectedTarget && (
              <dl className="space-y-1 rounded-md border bg-muted/30 p-3 text-xs">
                <SummaryRow label="TITAN" value={`${selectedTarget.site} · ${selectedTarget.displayName}`} />
                <SummaryRow label="Job" value={generatedCandidate.jobName} />
                <SummaryRow label="Service UID" value={generatedCandidate.jobUid} />
                <SummaryRow label="Template UID" value={generatedCandidate.templateUid} />
                <SummaryRow label="Template" value={generatedCandidate.templateName} />
                <SummaryRow label="Site" value={generatedCandidate.site} />
              </dl>
            )}
            <p className="text-xs font-medium text-amber-700 dark:text-amber-200">
              This action is simulated by default. A real Control lab import requires explicit server activation and lab approval, and never starts the Job automatically.
            </p>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isImporting}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={(event) => {
                  event.preventDefault();
                  void authorizeImport();
                  setReviewOpen(false);
                }}
                disabled={isImporting}
              >
                Authorize simulation
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </form>
      <aside className="min-w-0 xl:sticky xl:top-4">
        <Card className="border-border/80 bg-card/70">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-base">Configuration Summary</CardTitle>
            <p className="text-xs text-muted-foreground">
              Current selections only; no template configuration data is shown.
            </p>
          </CardHeader>
          <CardContent className="space-y-4 p-4 pt-2">
            <div className="space-y-2" aria-label="Required field completion">
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-medium text-foreground">Required fields</span>
                <span className="tabular-nums text-muted-foreground">
                  {completedRequiredFields} of {requiredFields.length}
                </span>
              </div>
              <Progress
                aria-label={`${completionPercent}% of required fields complete`}
                value={completionPercent}
                className="h-2"
              />
            </div>
            <dl className="divide-y divide-border/70">
              <SummaryRow label="Template" value={getOptionLabel(templates, watchedValues.template)} />
              <SummaryRow label="Site" value={getOptionLabel(sites, watchedValues.site)} />
              <SummaryRow label="IP Type" value={getOptionLabel(ipTypes, watchedValues.ipType)} />
              <SummaryRow label="IP Output" value={getOptionLabel(currentIpList, watchedValues.ipOutput)} />
              <SummaryRow label="Logo" value={getOptionLabel(logos, watchedValues.logo)} />
              <SummaryRow label="Logo Position" value={getOptionLabel(logoPositions, watchedValues.logoPosition)} />
            </dl>
          </CardContent>
        </Card>
      </aside>
      </div>
    </Form>
  );
}
function SummaryRow({ label, value }: { label: string; value: string }) {
  if (!value) return null;

  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-xs">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}
