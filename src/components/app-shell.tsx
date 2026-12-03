import type { ReactNode } from 'react';
import {
  SidebarInset,
  SidebarProvider,
} from '@/components/ui/sidebar';
import { AppHeader } from '@/components/app-header';
import { AppSidebar } from '@/components/app-sidebar';
import { AppStatusBar } from '@/components/app-status-bar';

export function AppShell({
  children,
  sidebarDefaultOpen,
}: {
  children: ReactNode;
  sidebarDefaultOpen: boolean;
}) {
  return (
    <SidebarProvider defaultOpen={sidebarDefaultOpen}>
      <AppSidebar />
      <SidebarInset className="min-w-0 bg-background">
        <AppHeader />
        <main className="engineering-scrollbar flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-4 py-4 sm:px-6 sm:py-5 lg:px-8 2xl:px-10">
          {children}
        </main>
        <AppStatusBar />
      </SidebarInset>
    </SidebarProvider>
  );
}
