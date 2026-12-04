'use client';

import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { ThemePreferenceSelect } from '@/components/theme-preference-select';
import { navigationSections } from '@/lib/navigation';
import { usePathname } from 'next/navigation';

export function AppHeader() {
  const pathname = usePathname();
  const currentSection = navigationSections.find((section) =>
    section.items.some((item) => item.href === pathname),
  );
  const currentItem = currentSection?.items.find((item) => item.href === pathname);
  const pageTitle = currentItem?.label ?? 'Workspace';

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-background/95 px-3 backdrop-blur sm:px-5 lg:px-7">
      <div className="flex min-w-0 items-center gap-3">
        <SidebarTrigger
          aria-label="Toggle navigation sidebar"
          title="Toggle navigation sidebar"
          className="size-9"
        />
        <Separator orientation="vertical" className="h-7" />
        <div className="min-w-0">
          <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {currentSection?.title ?? 'Headend Studio'}
          </p>
          <p className="truncate text-sm font-medium text-foreground">{pageTitle}</p>
        </div>
      </div>
      <ThemePreferenceSelect compact />
    </header>
  );
}
