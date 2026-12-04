import { PageHeader } from '@/components/page-header';
import { ThemePreferenceSelect } from '@/components/theme-preference-select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System / Preferences"
        title="Settings"
        description="Manage the appearance preferences available in this workspace."
      />
      <Card className="max-w-3xl border-border/80">
        <CardHeader className="p-5 pb-3">
          <CardTitle className="text-base">Appearance</CardTitle>
          <p className="text-sm text-muted-foreground">
            Choose a fixed theme or follow your operating system preference.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 p-5 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium">Color theme</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Your choice is saved in a same-site preference cookie.
            </p>
          </div>
          <ThemePreferenceSelect />
        </CardContent>
      </Card>
    </div>
  );
}
