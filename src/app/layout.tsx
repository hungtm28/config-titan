import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import './globals.css';
import { Toaster } from '@/components/ui/toaster';
import { AppShell } from '@/components/app-shell';
import { ThemeProvider, type ThemePreference } from '@/components/theme-provider';
import { MonitoringClientProvider } from '@/modules/monitoring-core/ui/monitoring-provider';

export const metadata: Metadata = {
  title: {
    default: 'Headend Studio',
    template: '%s | Headend Studio',
  },
  description: 'Engineering workspace for Headend configuration and diagnostics.',
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const savedTheme = cookieStore.get('theme')?.value;
  const initialTheme: ThemePreference =
    savedTheme === 'light' || savedTheme === 'system' ? savedTheme : 'dark';
  const sidebarDefaultOpen = cookieStore.get('sidebar_state')?.value !== 'false';

  return (
    <html
      lang="vi"
      data-theme={initialTheme}
      className={initialTheme === 'dark' ? 'dark' : undefined}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-background font-body antialiased" suppressHydrationWarning>
        <ThemeProvider initialTheme={initialTheme}>
          <MonitoringClientProvider>
            <AppShell sidebarDefaultOpen={sidebarDefaultOpen}>{children}</AppShell>
          </MonitoringClientProvider>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
