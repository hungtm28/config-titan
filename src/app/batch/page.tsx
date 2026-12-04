import { BatchConfigurationWorkspace } from '@/components/batch-configuration';
import { PageHeader } from '@/components/page-header';

export default function BatchConfigurationPage() {
  return (
    <div className="w-full space-y-4">
      <PageHeader
        eyebrow="Configuration / Batch"
        title="Batch Configuration"
        description="Generate every configuration for a template, IP type and target sites, packaged as one ZIP."
      />
      <BatchConfigurationWorkspace />
    </div>
  );
}
