import Link from 'next/link';
import { ArrowUpRight, Clock3, FileJson2 } from 'lucide-react';
import { PageHeader } from '@/components/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { comingSoonModules, dashboardModules } from '@/lib/navigation';
import templateCatalog from '../../public/templates/index.json';

export default function OverviewDashboard() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Overview / Engineering Workspace"
        title="Headend Studio"
        description="A focused workspace for Headend configuration, profile review, and engineering diagnostics."
      />

      <section
        aria-label="JSON template catalog"
        className="flex items-center gap-3 border-b border-border/70 pb-4"
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <FileJson2 aria-hidden="true" className="size-4" />
        </span>
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">
            {templateCatalog.templates.length}
          </span>{' '}
          JSON templates in the current catalog
        </p>
      </section>

      <section aria-labelledby="active-tools-heading" className="space-y-3">
        <div>
          <h2 id="active-tools-heading" className="text-base font-semibold">
            Active Tools
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Open an available engineering tool.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {dashboardModules.map((module) => {
            if (!module.href) return null;
            const Icon = module.icon;

            return (
              <Link
                key={module.href}
                href={module.href}
                aria-label={`Open ${module.label}`}
                className="group rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full border-border/80 bg-card/60 transition-colors group-hover:border-primary/50 group-hover:bg-accent/70">
                  <CardContent className="flex min-h-[5.5rem] items-center gap-3 p-4">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <Icon aria-hidden="true" className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">
                        {module.label}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                        {module.description}
                      </span>
                    </span>
                    <ArrowUpRight
                      aria-hidden="true"
                      className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                    />
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      <details className="group rounded-lg border border-border/80 bg-card/30">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <Clock3 aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Planned Modules</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Informational only — not available for navigation.
            </span>
          </span>
          <span className="rounded border border-border px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
            {comingSoonModules.length}
          </span>
          <span aria-hidden="true" className="text-xs text-muted-foreground group-open:hidden">
            Show
          </span>
          <span aria-hidden="true" className="hidden text-xs text-muted-foreground group-open:inline">
            Hide
          </span>
        </summary>
        <CardContent className="flex flex-wrap gap-2 border-t border-border/70 p-4">
          {comingSoonModules.map((module) => (
            <span
              key={module.label}
              className="inline-flex items-center gap-2 rounded-md border border-border/80 bg-background/60 px-2.5 py-1.5 text-xs text-muted-foreground"
            >
              <module.icon aria-hidden="true" className="size-3.5" />
              {module.label}
              <span className="rounded border border-border px-1 py-px text-[9px] uppercase tracking-wide">
                Coming Soon
              </span>
            </span>
          ))}
        </CardContent>
      </details>
    </div>
  );
}
