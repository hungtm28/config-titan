import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  comingSoonModules,
  dashboardModules,
  getVisibleNavigationSections,
  moduleNavigationSections,
  moduleVisibility,
  navigationSections,
} = require('../../src/lib/navigation.ts');

const hiddenModules = [
  { key: 'templateLibrary', label: 'Template Library', href: '/template-library', route: 'template-library/page.tsx' },
  { key: 'standardProfileLibrary', label: 'Standard Profile Library', href: '/standard-profile-library', route: 'standard-profile-library/page.tsx' },
  { key: 'atemeEditor', label: 'Ateme Editor (Legacy)', href: '/ateme', route: 'ateme/page.tsx' },
];

test('Business: Hidden modules stay routable and can be re-enabled from source visibility configuration', () => {
  const visibleItems = navigationSections.flatMap((section) => section.items);
  const dashboardLabels = dashboardModules.map((item) => item.label);
  const plannedLabels = comingSoonModules.map((item) => item.label);

  for (const module of hiddenModules) {
    assert.equal(moduleVisibility[module.key], false);
    assert.equal(visibleItems.some((item) => item.label === module.label), false);
    assert.equal(dashboardLabels.includes(module.label), false);
    assert.equal(plannedLabels.includes(module.label), false);
    assert.equal(existsSync(resolve(process.cwd(), 'src/app', module.route)), true);
  }

  const reenabled = getVisibleNavigationSections(moduleNavigationSections, {
    ...moduleVisibility,
    templateLibrary: true,
    standardProfileLibrary: true,
    atemeEditor: true,
  });
  const reenabledItems = reenabled.flatMap((section) => section.items);

  for (const module of hiddenModules) {
    assert.equal(reenabledItems.some((item) => item.label === module.label && item.href === module.href), true);
  }

  assert.equal(moduleVisibility.checklist, true);
  assert.equal(
    visibleItems.some((item) => item.label === 'Checklist'),
    true,
  );
});
