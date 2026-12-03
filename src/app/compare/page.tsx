'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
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
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Files, Upload, GitCompare, Loader2 } from 'lucide-react';
import { getTemplateFileNames } from '@/lib/actions';
import { compareFiles } from '@/lib/compare-actions';
import { PageHeader } from '@/components/page-header';


const CompareSchema = z.object({
  userFile: z
    .any()
    .refine((files) => files?.length === 1, 'Please upload one file.'),
  templateFile: z.string({ required_error: 'Please select a template.' }),
});

type CompareFormValues = z.infer<typeof CompareSchema>;

export default function ComparePage() {
  const [isComparing, setIsComparing] = React.useState(false);
  const [differences, setDifferences] = React.useState<string[]>([]);
  const [hasCompared, setHasCompared] = React.useState(false);
  const [templates, setTemplates] = React.useState<{value: string, label: string}[]>([]);
  const { toast } = useToast();

  const form = useForm<CompareFormValues>({
    resolver: zodResolver(CompareSchema),
  });
  
  React.useEffect(() => {
    async function fetchTemplates() {
      const templateNames = await getTemplateFileNames();
      const formattedTemplates = templateNames.map(name => ({
        value: name,
        label: name.replace('.JSON', ''),
      }));
      setTemplates(formattedTemplates);
    }
    fetchTemplates();
  }, []);

  const fileRef = form.register("userFile");

  async function onSubmit(data: CompareFormValues) {
    setIsComparing(true);
    setDifferences([]);
    setHasCompared(false);

    const file = data.userFile[0];
    if (!file) {
      toast({ title: 'Error', description: 'No file selected.', variant: 'destructive' });
      setIsComparing(false);
      return;
    }

    const fileContent = await file.text();

    try {
      const result = await compareFiles(fileContent, data.templateFile);
      setDifferences(result);
      setHasCompared(true);
      if (result.length === 0) {
        toast({ title: 'No Differences Found', description: 'The two files are identical.' });
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'An unknown error occurred.';
      toast({
        title: 'Error Comparing Files',
        description: errorMessage,
        variant: 'destructive',
      });
    } finally {
      setIsComparing(false);
    }
  }

  return (
    <div className="w-full space-y-4">
      <PageHeader
        eyebrow="Configuration / Validation"
        title="Compare JSON"
        description="Compare a selected JSON file with a template from the current catalog."
      />
      <Card className="w-full border-border/80">
        <CardHeader className="p-4 pb-2 sm:px-5">
          <CardTitle className="flex items-center gap-2 text-base">
            <Files aria-hidden="true" className="size-4 text-primary" />
            Comparison inputs
          </CardTitle>
          <CardDescription className="text-xs">
            Choose the source file and the template to compare against.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 pt-3 sm:p-5 sm:pt-3">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <section className="min-w-0 space-y-2 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <Upload aria-hidden="true" className="size-4 text-primary" />
                    Source file
                  </div>
                  <FormField
                    control={form.control}
                    name="userFile"
                    render={() => (
                      <FormItem>
                        <FormLabel>Source JSON File</FormLabel>
                        <FormControl>
                          <Input type="file" accept=".json" {...fileRef} className="h-10 text-sm" />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </section>
                <section className="min-w-0 space-y-2 rounded-lg border border-border/80 bg-background/35 p-3 sm:p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    <GitCompare aria-hidden="true" className="size-4 text-primary" />
                    Reference template
                  </div>
                  <FormField
                    control={form.control}
                    name="templateFile"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Reference Template</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select a template..." />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {templates.map((template) => (
                              <SelectItem key={template.value} value={template.value}>
                                {template.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </section>
              </div>
              <div className="flex justify-end border-t border-border pt-3">
                <Button type="submit" size="lg" className="h-10 w-full sm:w-auto" disabled={isComparing}>
                  {isComparing ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Comparing...
                    </>
                  ) : (
                    <>
                      <GitCompare className="mr-2 h-4 w-4" />
                      Compare Files
                    </>
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>

      {!hasCompared && (
        <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-border bg-card/30 px-5 py-7 text-center">
          <div className="max-w-md space-y-2">
            <Files aria-hidden="true" className="mx-auto size-5 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Ready to compare</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Choose a source JSON file and a catalog template, then run the comparison to see its existing results here.
            </p>
          </div>
        </div>
      )}

      {hasCompared && differences.length === 0 && (
        <div role="status" className="flex min-h-28 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-5 py-6 text-center">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">No differences found</h2>
            <p className="text-xs text-muted-foreground">The two files are identical.</p>
          </div>
        </div>
      )}

      {hasCompared && differences.length > 0 && (
        <section aria-live="polite" className="min-w-0 space-y-3">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-primary" />
            <h2 className="text-sm font-semibold">Differences Found</h2>
          </div>
          <Card className="max-h-[calc(100svh-19rem)] min-h-48 min-w-0 overflow-auto border-border/80 bg-card/70">
            <pre className="whitespace-pre-wrap break-words p-4 font-mono text-xs leading-5 text-foreground sm:p-5 sm:text-[13px]">
              {differences.join('\n')}
            </pre>
          </Card>
        </section>
      )}
    </div>
  );
}
