import { APP_VERSION, JSON_TEMPLATE_VERSION } from '@/lib/project-metadata';

export function AppStatusBar() {
  return (
    <footer
      aria-label="Application version information"
      className="flex min-h-8 shrink-0 items-center justify-between gap-3 overflow-x-auto border-t border-border bg-card/70 px-4 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground sm:px-6 lg:px-7"
    >
      <span className="whitespace-nowrap">Headend Studio · v{APP_VERSION}</span>
      <span className="whitespace-nowrap">JSON Template Standard · {JSON_TEMPLATE_VERSION}</span>
    </footer>
  );
}
