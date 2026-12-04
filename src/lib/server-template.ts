import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  getConfiguratorTemplateEntries,
  parseTemplateCatalog,
} from './template-catalog';

type TemplateUse = 'configurator' | 'compare';

function getTrustedBaseUrl(): string {
  const projectProductionHost = process.env.VERCEL_ENV === 'production'
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL
    : undefined;
  const deploymentHost = projectProductionHost || process.env.VERCEL_URL;
  if (deploymentHost) {
    if (!/^[a-z0-9.-]+$/i.test(deploymentHost)) {
      throw new Error('Invalid deployment host configuration.');
    }
    return `https://${deploymentHost}`;
  }

  const port = Number(process.env.PORT);
  return `http://localhost:${Number.isInteger(port) && port > 0 && port <= 65535 ? port : 3000}`;
}

export async function fetchTemplateFile(
  filename: string,
  use: TemplateUse,
): Promise<unknown> {
  if (!filename || filename.includes('\\')) {
    throw new Error('Template file is not available.');
  }

  const catalogPath = path.join(process.cwd(), 'public', 'templates', 'index.json');
  const catalogJson: unknown = JSON.parse(await readFile(catalogPath, 'utf8'));
  const catalog = parseTemplateCatalog(catalogJson);
  const permittedEntries = use === 'configurator'
    ? getConfiguratorTemplateEntries(catalog)
    : catalog.entries.filter((entry) => entry.validationStatus === 'valid');
  const entry = permittedEntries.find((item) => item.filename === filename);

  if (!entry || filename.split('/').some((segment) => !segment || segment === '.' || segment === '..')) {
    throw new Error('Template file is not available.');
  }

  const encodedPath = entry.filename.split('/').map(encodeURIComponent).join('/');
  const url = new URL(`/templates/${encodedPath}`, getTrustedBaseUrl());
  const response = await fetch(url, { cache: 'no-store' });

  if (!response.ok) throw new Error('Template file is not available.');
  return response.json();
}
