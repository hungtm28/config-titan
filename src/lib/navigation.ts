import {
  Activity,
  Atom,
  BookOpen,
  Boxes,
  ClipboardCheck,
  FileCode2,
  FileSearch,
  Files,
  Film,
  Gauge,
  GitCompare,
  HardDrive,
  History,
  Info,
  Layers,
  Library,
  ListChecks,
  Network,
  Radio,
  Settings,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

export const moduleVisibility = {
  titanConfigurator: true,
  batchConfiguration: true,
  compareJson: true,
  auditProfile: true,
  templateLibrary: false,
  standardProfileLibrary: false,
  atemeEditor: false,
  checklist: true,
  liveEventTopology: true,
  deviceInventory: true,
} as const;

export type ModuleVisibilityKey = keyof typeof moduleVisibility;

export type NavigationKind = 'route' | 'external' | 'planned' | 'legacy';

export type NavigationItem = {
  label: string;
  href?: string;
  kind: NavigationKind;
  icon: LucideIcon;
  description?: string;
  showOnDashboard?: boolean;
  visibilityKey?: ModuleVisibilityKey;
};

export type NavigationSection = {
  title: string;
  items: NavigationItem[];
};

const dashboardItem: NavigationItem = {
  label: 'Dashboard',
  href: '/',
  kind: 'route',
  icon: Gauge,
};

const configuratorItem: NavigationItem = {
  label: 'TITAN Configurator',
  href: '/configurator',
  kind: 'route',
  icon: Atom,
  description: 'Create a device configuration from an approved template.',
  showOnDashboard: true,
  visibilityKey: 'titanConfigurator',
};

const batchConfigurationItem: NavigationItem = {
  label: 'Batch Configuration',
  href: '/batch',
  kind: 'route',
  icon: Layers,
  description: 'Generate every configuration for a template, IP type and site as one ZIP.',
  showOnDashboard: true,
  visibilityKey: 'batchConfiguration',
};

const compareItem: NavigationItem = {
  label: 'Compare JSON',
  href: '/compare',
  kind: 'route',
  icon: GitCompare,
  description: 'Compare a JSON file with a catalog template.',
  showOnDashboard: true,
  visibilityKey: 'compareJson',
};

const auditItem: NavigationItem = {
  label: 'Audit Profile',
  href: '/audit',
  kind: 'route',
  icon: ClipboardCheck,
  description: 'Inspect encoding profiles and export an audit CSV.',
  showOnDashboard: true,
  visibilityKey: 'auditProfile',
};

const templateLibraryItem: NavigationItem = {
  label: 'Template Library',
  href: '/template-library',
  kind: 'route',
  icon: Library,
  description: 'Browse the synchronized, read-only template catalog.',
  showOnDashboard: true,
  visibilityKey: 'templateLibrary',
};

const standardProfileLibraryItem: NavigationItem = {
  label: 'Standard Profile Library',
  href: '/standard-profile-library',
  kind: 'route',
  icon: Boxes,
  description: 'Extract, compare and manage personal technical profile snapshots.',
  showOnDashboard: true,
  visibilityKey: 'standardProfileLibrary',
};

const liveEventTopologyItem: NavigationItem = {
  label: 'Live Event Topology',
  href: '/topology',
  kind: 'route',
  icon: Network,
  description: 'Monitor event signal topology, alarms and simulation scenarios.',
  showOnDashboard: true,
  visibilityKey: 'liveEventTopology',
};

const deviceInventoryItem: NavigationItem = {
  label: 'Device Inventory',
  href: '/device-inventory',
  kind: 'route',
  icon: HardDrive,
  description: 'Resolve Checklist allocations against the internal physical device inventory.',
  showOnDashboard: true,
  visibilityKey: 'deviceInventory',
};

const plannedItems: NavigationItem[] = [
  { label: 'Debug Package Analyzer', kind: 'planned', icon: FileSearch },
  { label: 'Log Analyzer', kind: 'planned', icon: Activity },
  { label: 'MPEG-TS Inspector', kind: 'planned', icon: Film },
  { label: 'Manifest Inspector', kind: 'planned', icon: FileCode2 },
  { label: 'IP & Multicast Manager', kind: 'planned', icon: Network },
  { label: 'Dual Site Auditor', kind: 'planned', icon: Radio },
  { label: 'Signal Flow Mapper', kind: 'planned', icon: Workflow },
  { label: 'SOP Manager', kind: 'planned', icon: ListChecks },
  { label: 'Incident History', kind: 'planned', icon: History },
  { label: 'Knowledge Base', kind: 'planned', icon: BookOpen },
];

export const moduleNavigationSections: NavigationSection[] = [
  {
    title: 'Overview',
    items: [dashboardItem],
  },
  {
    title: 'Configuration',
    items: [
      configuratorItem,
      batchConfigurationItem,
      compareItem,
      auditItem,
      templateLibraryItem,
      standardProfileLibraryItem,
      plannedItems[0],
      {
        label: 'Ateme Editor (Legacy)',
        href: '/ateme',
        kind: 'legacy',
        icon: FileCode2,
        visibilityKey: 'atemeEditor',
      },
    ],
  },
  {
    title: 'Diagnostics',
    items: plannedItems.slice(1, 5),
  },
  {
    title: 'Infrastructure',
    items: [deviceInventoryItem, ...plannedItems.slice(5, 8)],
  },
  {
    title: 'Operations',
    items: [
      liveEventTopologyItem,
      {
        label: 'Checklist',
        href: 'https://docs.google.com/spreadsheets/d/1Mo2DWSS1_Av0M-4y6fEiuJW28_rEhL8stT5RWJCDN18/edit?gid=113131217#gid=113131217',
        kind: 'external',
        icon: ListChecks,
        visibilityKey: 'checklist',
      },
      ...plannedItems.slice(8),
    ],
  },
  {
    title: 'System',
    items: [
      {
        label: 'Settings',
        href: '/settings',
        kind: 'route',
        icon: Settings,
      },
      {
        label: 'About',
        href: '/about',
        kind: 'route',
        icon: Info,
      },
    ],
  },
];

export function getVisibleNavigationSections(
  sections: NavigationSection[],
  visibility: Partial<Record<ModuleVisibilityKey, boolean>> = moduleVisibility,
): NavigationSection[] {
  return sections
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (item) => !item.visibilityKey || visibility[item.visibilityKey] !== false,
      ),
    }))
    .filter((section) => section.items.length > 0);
}

export const navigationSections = getVisibleNavigationSections(moduleNavigationSections);

export const dashboardModules = navigationSections.flatMap((section) =>
  section.items.filter((item) => item.showOnDashboard),
);

export const comingSoonModules = plannedItems;
