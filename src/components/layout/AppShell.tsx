import type { ReactNode } from 'react';
import { FloatingDock } from '@/components/layout/FloatingDock';
import type { ModuleId } from '@/types/schemas';

interface AppShellProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  onOpenVersionHistory?: () => void;
  children: ReactNode;
}

export function AppShell({
  activeModule,
  onSelectModule,
  onOpenVersionHistory,
  children,
}: AppShellProps) {
  return (
    <div className="app-shell">
      <FloatingDock
        activeModule={activeModule}
        onSelectModule={onSelectModule}
        onOpenVersionHistory={onOpenVersionHistory}
      />
      <main className="app-main" id="main-content">
        {children}
      </main>
    </div>
  );
}
