'use client';
import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/page-header';
import {
  getAvailableTemplateEntries,
  parseTemplateCatalog,
  type TemplateCatalogEntry,
} from '@/lib/template-catalog';
import { useToast } from '@/hooks/use-toast';

// Define the type for your template data
type TemplateData = {
  [key: string]: any;
};

export default function AtemeConfigurator() {
  const [templates, setTemplates] = useState<TemplateCatalogEntry[]>([]);
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [templateData, setTemplateData] = useState<TemplateData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  // Fetch the list of templates on component mount
  useEffect(() => {
    let active = true;
    fetch('/templates/index.json', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
        return response.json();
      })
      .then((data: unknown) => {
        if (active) setTemplates(getAvailableTemplateEntries(parseTemplateCatalog(data)));
      })
      .catch((error: unknown) => {
        if (active) {
          toast({
            title: 'Template catalog unavailable',
            description: error instanceof Error ? error.message : 'Unable to load the catalog.',
            variant: 'destructive',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [toast]);

  // Fetch the data for the selected template
  useEffect(() => {
    if (selectedTemplate) {
      setIsLoading(true);
      const templatePath = selectedTemplate.split('/').map(encodeURIComponent).join('/');
      fetch(`/templates/${templatePath}`)
        .then((res) => res.json())
        .then((data) => {
          setTemplateData(data);
          setIsLoading(false);
        })
        .catch((error: unknown) => {
          setIsLoading(false);
          toast({
            title: 'Template could not be loaded',
            description: error instanceof Error ? error.message : 'Unable to load the template.',
            variant: 'destructive',
          });
        });
    }
  }, [selectedTemplate, toast]);

  // Handle changes to the form data
  const handleDataChange = (path: string, value: any) => {
    if (templateData) {
      const newTemplateData = { ...templateData };
      let current: any = newTemplateData;
      const keys = path.split('.');
      for (let i = 0; i < keys.length - 1; i++) {
        if (current[keys[i]] === undefined) {
          current[keys[i]] = {};
        }
        current = current[keys[i]];
      }
      current[keys[keys.length - 1]] = value;
      setTemplateData(newTemplateData);
    }
  };

  // Render the form recursively
  const renderForm = (data: TemplateData, path = '') => {
    return Object.entries(data).map(([key, value]) => {
      const currentPath = path ? `${path}.${key}` : key;
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        return (
          <section
            key={currentPath}
            aria-labelledby={`${currentPath}-heading`}
            className="space-y-2 border-l border-border/70 pl-3 sm:pl-4"
          >
            <h3
              id={`${currentPath}-heading`}
              className="border-b border-border/60 py-2 text-sm font-semibold capitalize text-foreground"
            >
              {key.replace(/_/g, ' ')}
            </h3>
            <div className="space-y-1">{renderForm(value, currentPath)}</div>
          </section>
        );
      } else if (typeof value !== 'object') {
        return (
          <div key={currentPath} className="grid gap-1.5 border-b border-border/40 py-2 last:border-b-0 sm:grid-cols-[minmax(12rem,0.4fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
            <Label htmlFor={currentPath} className="capitalize text-muted-foreground">{key.replace(/_/g, ' ')}</Label>
            <Input
              id={currentPath}
              type="text"
              value={value}
              onChange={(e) => handleDataChange(currentPath, e.target.value)}
              className="h-9 min-w-0"
            />
          </div>
        );
      }
      return null;
    });
  };

  // Export the current data as a JSON file
  const exportJson = () => {
    if (templateData) {
      const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
        JSON.stringify(templateData, null, 2)
      )}`;
      const link = document.createElement('a');
      link.href = jsonString;
      link.download = selectedTemplate || 'custom-template.json';
      link.click();
    }
  };

  return (
    <div className="w-full space-y-4">
      <PageHeader
        eyebrow="Legacy tool / Editor"
        title="Ateme Titan Live Configurator"
        description="Edit a catalog template and export the edited JSON configuration."
      />

      <Card className="border-border/80">
        <CardHeader className="p-3 pb-2 sm:px-4">
          <CardTitle className="text-base">Template selection</CardTitle>
        </CardHeader>
        <CardContent className="p-3 pt-2 sm:px-4">
          <div className="grid gap-2 sm:grid-cols-[minmax(12rem,0.35fr)_minmax(0,1fr)] sm:items-center sm:gap-4">
            <Label htmlFor="template-select" className="text-muted-foreground">Select a template</Label>
            <Select onValueChange={setSelectedTemplate} value={selectedTemplate}>
              <SelectTrigger id="template-select">
                <SelectValue placeholder="--Please choose a template--" />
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
        </CardContent>
      </Card>

      {isLoading && (
        <p role="status" className="rounded-md border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          Loading template...
        </p>
      )}

      {templateData && !isLoading && (
        <section className="min-w-0 space-y-3">
          <div className="flex flex-col gap-3 border-b border-border pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Editing template</p>
              <h2 className="truncate font-mono text-sm font-semibold">{selectedTemplate}</h2>
            </div>
            <Button onClick={exportJson} className="w-full sm:w-auto">Export JSON</Button>
          </div>
          <div className="min-w-0">{renderForm(templateData)}</div>
        </section>
      )}
    </div>
  );
}
