'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown, Clock3, Layers3, RadioTower } from 'lucide-react';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar';
import { navigationSections, type NavigationItem } from '@/lib/navigation';

const SECTION_COOKIE = 'sidebar_sections';
const SECTION_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function isActiveRoute(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

function getDefaultExpandedSections(pathname: string) {
  const sections: Record<string, boolean> = {};

  for (const section of navigationSections) {
    const hasActiveRoute = section.items.some(
      (item) => item.href && item.kind !== 'external' && isActiveRoute(pathname, item.href),
    );
    sections[section.title] =
      section.title === 'Configuration' ||
      section.title === 'Operations' ||
      section.title === 'System' ||
      hasActiveRoute;

    if (section.items.some((item) => item.kind === 'planned') &&
        section.items.some((item) => item.kind !== 'planned')) {
      sections[`${section.title}:planned`] = false;
    }
  }

  return sections;
}

function readSavedSections() {
  const cookie = document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${SECTION_COOKIE}=`))
    ?.slice(SECTION_COOKIE.length + 1);

  if (!cookie) return null;

  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(cookie));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    const allowedKeys = navigationSections.flatMap((section) => [
      section.title,
      `${section.title}:planned`,
    ]);
    const saved: Record<string, boolean> = {};

    for (const key of allowedKeys) {
      const value = (parsed as Record<string, unknown>)[key];
      if (typeof value === 'boolean') saved[key] = value;
    }

    return saved;
  } catch {
    return null;
  }
}

function saveSections(sections: Record<string, boolean>) {
  document.cookie = `${SECTION_COOKIE}=${encodeURIComponent(JSON.stringify(sections))}; path=/; max-age=${SECTION_COOKIE_MAX_AGE}; samesite=lax`;
}

export function AppSidebar() {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const defaults = React.useMemo(() => getDefaultExpandedSections(pathname), [pathname]);
  const [expandedSections, setExpandedSections] = React.useState(defaults);

  React.useEffect(() => {
    const saved = readSavedSections();
    const activeSection = navigationSections.find((section) =>
      section.items.some(
        (item) => item.href && item.kind !== 'external' && isActiveRoute(pathname, item.href),
      ),
    );
    const next = {
      ...defaults,
      ...saved,
      ...(activeSection ? { [activeSection.title]: true } : {}),
    };
    setExpandedSections(next);
  }, [defaults, pathname]);

  const closeMobileSidebar = () => {
    if (isMobile) setOpenMobile(false);
  };

  const setSectionExpanded = (key: string, open: boolean) => {
    const next = { ...expandedSections, [key]: open };
    setExpandedSections(next);
    saveSections(next);
  };

  const renderNavigationItem = (item: NavigationItem) => {
    const Icon = item.icon;
    const active = item.href && item.kind !== 'external'
      ? isActiveRoute(pathname, item.href)
      : false;

    return (
      <SidebarMenuItem key={item.label}>
        {item.kind === 'planned' ? (
          <SidebarMenuButton
            type="button"
            aria-disabled="true"
            title={`${item.label} — Coming Soon`}
            tooltip={`${item.label} — Coming Soon`}
            className="h-7 cursor-default text-xs text-sidebar-foreground/65 hover:bg-transparent hover:text-sidebar-foreground/65"
          >
            <Icon aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            <span className="rounded border border-sidebar-border px-1 py-px text-[9px] uppercase tracking-wide text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
              Soon
            </span>
          </SidebarMenuButton>
        ) : item.kind === 'external' && item.href ? (
          <SidebarMenuButton asChild title={item.label} tooltip={item.label}>
            <a
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={closeMobileSidebar}
              title={item.label}
            >
              <Icon aria-hidden="true" />
              <span>{item.label}</span>
            </a>
          </SidebarMenuButton>
        ) : item.href ? (
          <SidebarMenuButton
            asChild
            isActive={active}
            title={item.label}
            tooltip={item.label}
          >
            <Link
              href={item.href}
              aria-current={active ? 'page' : undefined}
              onClick={closeMobileSidebar}
              title={item.label}
            >
              <Icon aria-hidden="true" />
              <span>{item.label}</span>
              {item.kind === 'legacy' && (
                <span className="ml-auto rounded border border-sidebar-border px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
                  Legacy
                </span>
              )}
            </Link>
          </SidebarMenuButton>
        ) : null}
      </SidebarMenuItem>
    );
  };

  return (
    <Sidebar collapsible="icon" className="border-sidebar-border">
      <SidebarHeader className="px-3 py-3">
        <Link
          href="/"
          onClick={closeMobileSidebar}
          className="flex min-w-0 items-center gap-3 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary">
            <RadioTower aria-hidden="true" className="size-5" />
          </span>
          <span className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block truncate text-xs font-bold tracking-[0.16em] text-sidebar-foreground">
              HEADEND STUDIO
            </span>
            <span className="mt-1 block truncate text-[10px] uppercase tracking-[0.12em] text-sidebar-foreground/70">
              Engineering Workspace
            </span>
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent className="engineering-scrollbar gap-0 px-1 py-1">
        {navigationSections.map((section) => {
          const plannedItems = section.items.filter((item) => item.kind === 'planned');
          const activeItems = section.items.filter((item) => item.kind !== 'planned');
          const sectionOpen = expandedSections[section.title] ?? false;
          const plannedKey = `${section.title}:planned`;
          const plannedOpen = expandedSections[plannedKey] ?? false;
          const SectionIcon = section.items[0]?.icon ?? Layers3;

          return (
            <Collapsible
              key={section.title}
              open={sectionOpen}
              onOpenChange={(open) => setSectionExpanded(section.title, open)}
            >
              <SidebarGroup className="px-1 py-0.5">
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    aria-label={`${section.title} navigation group`}
                    aria-expanded={sectionOpen}
                    title={section.title}
                    className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[10px] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/75 outline-none hover:bg-sidebar-accent/70 focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
                  >
                    <SectionIcon aria-hidden="true" className="hidden size-4 shrink-0 group-data-[collapsible=icon]:inline-flex" />
                    <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">
                      {section.title}
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={`ml-auto size-3.5 shrink-0 transition-transform group-data-[collapsible=icon]:hidden ${sectionOpen ? '' : '-rotate-90'}`}
                    />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="pt-0.5">
                  <SidebarMenu className="gap-0.5">
                    {activeItems.map(renderNavigationItem)}
                    {plannedItems.length > 0 && activeItems.length === 0 &&
                      plannedItems.map(renderNavigationItem)}
                    {plannedItems.length > 0 && activeItems.length > 0 && (
                      <SidebarMenuItem>
                        <Collapsible
                          open={plannedOpen}
                          onOpenChange={(open) => setSectionExpanded(plannedKey, open)}
                        >
                          <CollapsibleTrigger asChild>
                            <SidebarMenuButton
                              type="button"
                              aria-expanded={plannedOpen}
                              title={`Coming Soon (${plannedItems.length})`}
                              tooltip={`Coming Soon (${plannedItems.length})`}
                              className="h-7 text-xs text-sidebar-foreground/65"
                            >
                              <Clock3 aria-hidden="true" />
                              <span className="min-w-0 flex-1 truncate">
                                Coming Soon
                              </span>
                              <span className="rounded border border-sidebar-border px-1 py-px text-[9px] tabular-nums text-sidebar-foreground/60 group-data-[collapsible=icon]:hidden">
                                {plannedItems.length}
                              </span>
                              <ChevronDown
                                aria-hidden="true"
                                className={`ml-auto size-3.5 shrink-0 transition-transform group-data-[collapsible=icon]:hidden ${plannedOpen ? '' : '-rotate-90'}`}
                              />
                            </SidebarMenuButton>
                          </CollapsibleTrigger>
                          <CollapsibleContent className="pt-0.5">
                            <SidebarMenu className="ml-3 gap-0.5 border-l border-sidebar-border pl-2">
                              {plannedItems.map(renderNavigationItem)}
                            </SidebarMenu>
                          </CollapsibleContent>
                        </Collapsible>
                      </SidebarMenuItem>
                    )}
                  </SidebarMenu>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="px-3 py-2 group-data-[collapsible=icon]:hidden">
        <p className="text-[10px] leading-relaxed text-sidebar-foreground/60">
          Configuration tools for engineering workflows.
        </p>
      </SidebarFooter>
    </Sidebar>
  );
}
