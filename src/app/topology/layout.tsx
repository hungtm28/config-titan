import { TopologyWorkspaceProvider } from '@/modules/live-event-topology/ui/topology-provider';

export default function TopologyLayout({ children }: { children: React.ReactNode }) {
  return <TopologyWorkspaceProvider>{children}</TopologyWorkspaceProvider>;
}
