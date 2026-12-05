'use client';

import { ArrowLeft } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

const navigationKey = 'headend-studio:topology:last-subtab';

export function rememberTopologyPath(path: string) {
  if (typeof window !== 'undefined' && path.startsWith('/topology')) {
    window.sessionStorage.setItem(navigationKey, path);
  }
}

export function TopologyBackButton({ confirmLeave }: { confirmLeave?: () => boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const goBack = () => {
    if (confirmLeave && !confirmLeave()) return;
    const previous = window.sessionStorage.getItem(navigationKey);
    const destination = previous && previous !== pathname ? previous : '/topology';
    router.push(destination);
    if (destination === '/topology') window.sessionStorage.removeItem(navigationKey);
  };
  return <Button size="sm" variant="outline" onClick={goBack}><ArrowLeft className="mr-2 size-4" />Quay lại</Button>;
}
