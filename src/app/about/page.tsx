import { PageHeader } from '@/components/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { APP_VERSION, JSON_TEMPLATE_VERSION } from '@/lib/project-metadata';

export default function AboutPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="System / Product information"
        title="About Headend Studio"
        description="Application versioning is independent from device configuration template standards."
      />
      <div className="grid gap-3 md:grid-cols-2">
        <Card className="border-border/80">
          <CardHeader className="p-5 pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              Headend Studio App
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5 text-2xl font-semibold">v{APP_VERSION}</CardContent>
        </Card>
        <Card className="border-border/80">
          <CardHeader className="p-5 pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              JSON Template Standard
            </CardTitle>
          </CardHeader>
          <CardContent className="px-5 pb-5 text-2xl font-semibold">{JSON_TEMPLATE_VERSION}</CardContent>
        </Card>
      </div>
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
        {JSON_TEMPLATE_VERSION} identifies the project template standard. Device API version fields
        may differ between templates and are not application versions.
      </p>
    </div>
  );
}
