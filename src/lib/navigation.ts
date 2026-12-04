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

export type NavigationKind = 'route' | 'external' | 'planned' | 'legacy';

export type NavigationItem = {
  label: string;
  href?: string;
  kind: NavigationKind;
  icon: LucideIcon;
  description?: string;
  showOnDashboard?: boolean;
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
};

const compareItem: NavigationItem = {
  label: 'Compare JSON',
  href: '/compare',
  kind: 'route',
  icon: GitCompare,
  description: 'Compare a JSON file with a catalog template.',
  showOnDashboard: true,
};

const auditItem: NavigationItem = {
  label: 'Audit Profile',
  href: '/audit',
  kind: 'route',
  icon: ClipboardCheck,
  description: 'Inspect encoding profiles and export an audit CSV.',
  showOnDashboard: true,
};

const templateLibraryItem: NavigationItem = {
  label: 'Template Library',
  href: '/template-library',
  kind: 'route',
  icon: Library,
  description: 'Browse the synchronized, read-only template catalog.',
  showOnDashboard: true,
};

const plannedItems: NavigationItem[] = [
  { label: 'Batch Configuration', kind: 'planned', icon: Layers },
  { label: 'Standard Profile Library', kind: 'planned', icon: Boxes },
  { label: 'Debug Package Analyzer', kind: 'planned', icon: FileSearch },
  { label: 'Log Analyzer', kind: 'planned', icon: Activity },
  { label: 'MPEG-TS Inspector', kind: 'planned', icon: Film },
  { label: 'Manifest Inspector', kind: 'planned', icon: FileCode2 },
  { label: 'IP & Multicast Manager', kind: 'planned', icon: Network },
  { label: 'Device Inventory', kind: 'planned', icon: HardDrive },
  { label: 'Dual Site Auditor', kind: 'planned', icon: Radio },
  { label: 'Signal Flow Mapper', kind: 'planned', icon: Workflow },
  { label: 'SOP Manager', kind: 'planned', icon: ListChecks },
  { label: 'Incident History', kind: 'planned', icon: History },
  { label: 'Knowledge Base', kind: 'planned', icon: BookOpen },
];

export const navigationSections: NavigationSection[] = [
  {
    title: 'Overview',
    items: [dashboardItem],
  },
  {
    title: 'Configuration',
    items: [
      configuratorItem,
      compareItem,
      auditItem,
      templateLibraryItem,
      plannedItems[0],
      plannedItems[1],
      {
        label: 'Ateme Editor (Legacy)',
        href: '/ateme',
        kind: 'legacy',
        icon: FileCode2,
      },
    ],
  },
  {
    title: 'Diagnostics',
    items: plannedItems.slice(2, 6),
  },
  {
    title: 'Infrastructure',
    items: plannedItems.slice(6, 10),
  },
  {
    title: 'Operations',
    items: [
      {
        label: 'Checklist',
        href: 'https://docs.google.com/spreadsheets/d/1Mo2DWSS1_Av0M-4y6fEiuJW28_rEhL8stT5RWJCDN18/edit?gid=113131217#gid=113131217',
        kind: 'external',
        icon: ListChecks,
      },
      ...plannedItems.slice(10),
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

export const dashboardModules = [configuratorItem, compareItem, auditItem, templateLibraryItem];

export const comingSoonModules = plannedItems;
