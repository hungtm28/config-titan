import catalogJson from '../../../public/templates/index.json';
import { StandardProfileLibrary } from '@/components/standard-profile-library';
import { getAvailableTemplateEntries, parseTemplateCatalog } from '@/lib/template-catalog';

export default function StandardProfileLibraryPage() {
  const catalog = parseTemplateCatalog(catalogJson);
  const availableEntries = getAvailableTemplateEntries(catalog);

  return <StandardProfileLibrary entries={catalog.entries} availableEntries={availableEntries} />;
}
