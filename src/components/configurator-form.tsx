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
  ShieldQuestion,
} from 'lucide-react';

import { ConfiguratorSchema, type ConfiguratorValues } from '@/lib/definitions';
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
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { Progress } from './ui/progress';

const sites = [
  { value: 'HN', label: 'HN' },
  { value: 'HCM', label: 'HCM' },
];

const ipTypes = [
    { value: 'DRM', label: 'DRM' },
    { value: 'NonDRM', label: 'Non-DRM' },
]

// Based on the user's image
const ipOutputsNonDRM = [
  '17', '18', '48', '49', '50', '51', '52', '53', '54', '55', '56', '57', '58', '59', '203', '204'
].map((ip) => ({ value: ip, label: ip }));

// The rest of the IPs
const ipOutputsDRM = [
  '27', '28', '30', '31', '32', '33', '34', '35', '37', '38', 
  '100', '101', '5', '6', '73', '76', '77',
].map((ip) => ({ value: ip, label: ip }));


const logos = [
  { value: 'Fplay_TT_EPL.png', label: 'Fplay_TT_EPL.png' },
  { value: 'Fplay_TTDQ.png', label: 'Fplay_TTDQ.png' },
  { value: 'Fplay_TT.png', label: 'Fplay_TT.png' },
];

const logoPositions = [
  { value: 'top-right', label: 'Top Right' },
  { value: 'bottom-right', label: 'Bottom Right' },
  { value: 'top-left', label: 'Top Left' },
  { value: 'bottom-left', label: 'Bottom Left' },
  { value: 'epl', label: 'EPL' },
];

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
      
      const templateNameWithoutExt = data.template.replace(/\.JSON/i, '');
      const eplPrefix = data.template.toUpperCase().startsWith('EPL_') ? 'EPL_' : '';
      const downloadName = `${eplPrefix}${data.site}_${templateNameWithoutExt}_${data.ipOutput}`;

      a.download = `${downloadName}.json`;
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
