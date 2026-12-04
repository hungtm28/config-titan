import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { synchronizeTemplateCatalog } from './template-catalog.mjs';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

try {
  const { summary } = await synchronizeTemplateCatalog({
    templatesDirectory: path.join(projectRoot, 'public', 'templates'),
    settingsPath: path.join(projectRoot, 'config', 'template-catalog.settings.json'),
    statePath: path.join(projectRoot, 'config', 'template-catalog.state.json'),
    indexPath: path.join(projectRoot, 'public', 'templates', 'index.json'),
  });
  console.log(summary);
} catch (error) {
  console.error(
    `Template catalog synchronization failed: ${
      error instanceof Error ? error.message : 'Unknown error.'
    }`,
  );
  process.exitCode = 1;
}
