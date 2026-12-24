import { useState } from 'react';
import { LoginGate } from '@/components/auth/LoginGate';
import { AppShell } from '@/components/layout/AppShell';
import { ComparePage } from '@/features/compare/ComparePage';
import { GoalsPage } from '@/features/goals/GoalsPage';
import { InstallmentsPage } from '@/features/installments/InstallmentsPage';
import { PlannedModulePage } from '@/features/planned/PlannedModulePage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { SummaryPage } from '@/features/summary/SummaryPage';
import { UploadAndSyncPage } from '@/features/upload/UploadAndSyncPage';
import { AuthProvider, useAuth } from '@/state/AuthContext';
import { FinanceDataProvider } from '@/state/FinanceDataContext';
import { SettingsProvider } from '@/state/SettingsContext';
import type { ModuleId } from '@/types/schemas';

function AppRouter() {
  const { status } = useAuth();
  const [activeModule, setActiveModule] = useState<ModuleId>('summary');

  if (status !== 'authenticated') {
    return <LoginGate />;
  }

  return (
    <AppShell activeModule={activeModule} onSelectModule={setActiveModule}>
      {activeModule === 'summary' && <SummaryPage onNavigate={setActiveModule} />}
      {activeModule === 'reports' && <ReportsPage onNavigate={setActiveModule} />}
      {activeModule === 'compare' && <ComparePage onNavigate={setActiveModule} />}
      {activeModule === 'installments' && <InstallmentsPage onNavigate={setActiveModule} />}
      {activeModule === 'goals' && <GoalsPage onNavigate={setActiveModule} />}
      {activeModule === 'upload' && <UploadAndSyncPage />}
      {activeModule === 'settings' && <SettingsPage />}
      {activeModule !== 'summary' &&
        activeModule !== 'reports' &&
        activeModule !== 'compare' &&
        activeModule !== 'installments' &&
        activeModule !== 'goals' &&
        activeModule !== 'upload' &&
        activeModule !== 'settings' && (
          <PlannedModulePage moduleId={activeModule} onNavigate={setActiveModule} />
        )}
    </AppShell>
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
