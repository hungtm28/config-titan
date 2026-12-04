import { ConfiguratorForm } from '@/components/configurator-form';
import { PageHeader } from '@/components/page-header';

export default function ConfiguratorPage() {
  return (
    <div className="w-full space-y-4">
      <PageHeader
        eyebrow="Configuration / Generator"
        title="TITAN Configurator"
        description="Build a JSON configuration from the approved device template catalog."
      />
      <ConfiguratorForm />
    </div>
  );
}
