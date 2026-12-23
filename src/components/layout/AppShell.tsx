import type { ReactNode } from 'react';
import { FloatingDock } from '@/components/layout/FloatingDock';
import type { ModuleId } from '@/types/schemas';

interface AppShellProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  children: ReactNode;
}

export function AppShell({ activeModule, onSelectModule, children }: AppShellProps) {
  return (
    <div className="app-shell">
      <FloatingDock activeModule={activeModule} onSelectModule={onSelectModule} />
      <main className="app-main" id="main-content">
        {children}
      </main>
    </div>
  );
}
