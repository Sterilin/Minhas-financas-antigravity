import { Suspense, lazy, useState } from 'react';
import { LoginGate } from '@/components/auth/LoginGate';
import { AppShell } from '@/components/layout/AppShell';
import { VersionHistoryModal } from '@/components/ui/VersionHistoryModal';
import { AuthProvider, useAuth } from '@/state/AuthContext';
import { FinanceDataProvider } from '@/state/FinanceDataContext';
import { SettingsProvider } from '@/state/SettingsContext';
import type { ModuleId } from '@/types/schemas';

const SummaryPage = lazy(() =>
  import('@/features/summary/SummaryPage').then((m) => ({ default: m.SummaryPage })),
);
const ReportsPage = lazy(() =>
  import('@/features/reports/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const ComparePage = lazy(() =>
  import('@/features/compare/ComparePage').then((m) => ({ default: m.ComparePage })),
);
const InstallmentsPage = lazy(() =>
  import('@/features/installments/InstallmentsPage').then((m) => ({
    default: m.InstallmentsPage,
  })),
);
const GoalsPage = lazy(() =>
  import('@/features/goals/GoalsPage').then((m) => ({ default: m.GoalsPage })),
);
const DataPage = lazy(() =>
  import('@/features/data/DataPage').then((m) => ({ default: m.DataPage })),
);
const UploadAndSyncPage = lazy(() =>
  import('@/features/upload/UploadAndSyncPage').then((m) => ({ default: m.UploadAndSyncPage })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

function PageLoadingFallback() {
  return (
    <div
      className="glass-card"
      role="status"
      aria-live="polite"
      style={{
        padding: '32px 24px',
        textAlign: 'center',
        color: 'var(--text-secondary)',
        fontSize: '0.9rem',
      }}
    >
      Carregando...
    </div>
  );
}

function AppRouter() {
  const { status } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleId>('summary');
  const [versionHistoryOpen, setVersionHistoryOpen] = useState(false);

  if (status !== 'authenticated') {
    return <LoginGate />;
  }

  const openVersionHistory = () => setVersionHistoryOpen(true);

  return (
    <>
      <AppShell
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        onOpenVersionHistory={openVersionHistory}
      >
        <Suspense fallback={<PageLoadingFallback />}>
          {activeModule === 'summary' && <SummaryPage onNavigate={setActiveModule} />}
          {activeModule === 'reports' && <ReportsPage onNavigate={setActiveModule} />}
          {activeModule === 'compare' && <ComparePage onNavigate={setActiveModule} />}
          {activeModule === 'installments' && <InstallmentsPage onNavigate={setActiveModule} />}
          {activeModule === 'goals' && <GoalsPage onNavigate={setActiveModule} />}
          {activeModule === 'data' && <DataPage onNavigate={setActiveModule} />}
          {activeModule === 'upload' && <UploadAndSyncPage onNavigate={setActiveModule} />}
          {activeModule === 'settings' && (
            <SettingsPage onOpenVersionHistory={openVersionHistory} />
          )}
        </Suspense>
      </AppShell>
      <VersionHistoryModal
        open={versionHistoryOpen}
        onClose={() => setVersionHistoryOpen(false)}
      />
    </>
  );
}

export function App() {
  return (
    <SettingsProvider>
      <AuthProvider>
        <FinanceDataProvider>
          <div className="ambient-canvas">
            <AppRouter />
          </div>
        </FinanceDataProvider>
      </AuthProvider>
    </SettingsProvider>
  );
}

export default App;
