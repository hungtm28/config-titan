import catalogJson from '../../../public/templates/index.json';
import { PageHeader } from '@/components/page-header';
import { TemplateLibraryTable } from '@/components/template-library-table';
import { parseTemplateCatalog } from '@/lib/template-catalog';

export default function TemplateLibraryPage() {
  const catalog = parseTemplateCatalog(catalogJson);

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Configuration / Catalog"
        title="Template Library"
        description="Browse template metadata and validation results. Catalog changes are managed in source control."
      />
      <TemplateLibraryTable entries={catalog.entries} />
    </div>
  );
}
