import { useMemo, useState } from 'react';
import {
  Database,
  FileSearch,
  Landmark,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Table2,
  UploadCloud,
} from 'lucide-react';
import { APP_VERSION } from '@/config/appConfig';
import { AccountTablesTab } from '@/features/data/AccountTablesTab';
import { BackupTab } from '@/features/data/BackupTab';
import { FiscalXrayTab } from '@/features/data/FiscalXrayTab';
import { AuditPanel } from '@/features/upload/AuditPanel';
import { useFinanceData } from '@/state/FinanceDataContext';
import type { ModuleId } from '@/types/schemas';
import '@/features/upload/UploadAndSyncPage.css';
import '@/features/summary/SummaryPage.css';
import './DataPage.css';

type DataTab = 'xray' | 'tables' | 'audit' | 'backup';

interface DataPageProps {
  onNavigate?: (moduleId: ModuleId) => void;
}

export function DataPage({ onNavigate }: DataPageProps) {
  const { transactions, loadDevSampleData } = useFinanceData();
  const [activeTab, setActiveTab] = useState<DataTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('mf_data_tab');
      if (saved === 'xray' || saved === 'tables' || saved === 'audit' || saved === 'backup') {
        window.sessionStorage.removeItem('mf_data_tab');
        return saved;
      }
    } catch {
      // ignora erro de sessionStorage
    }
    return 'xray';
  });

  const auditPendingCount = useMemo(
    () => transactions.filter((tx) => tx.quarantined).length,
    [transactions],
  );

  const isEmpty = transactions.length === 0;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <span className="glass-pill glass-pill-balance">
              <Database size={13} />
              <span>Dados &amp; Auditoria</span>
            </span>
            <span className="glass-pill">v{APP_VERSION}</span>
          </div>
          <h1 className="page-title">Dados &amp; Auditoria</h1>
          <p className="page-subtitle">
            Raio-X transparente do mês fiscal, tabelas por conta/cartão com edição rápida,
            auditoria contra saldos oficiais dos extratos e backup JSON seguro.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {import.meta.env.DEV && isEmpty && (
            <button
              id="btn-data-load-dev-sample"
              type="button"
              className="glass-button"
              onClick={loadDevSampleData}
            >
              <Sparkles size={15} />
              <span>Carregar dados fictícios (DEV)</span>
            </button>
          )}
          {onNavigate && (
            <button
              id="btn-data-manage-accounts"
              type="button"
              className="glass-button"
              onClick={() => {
                try {
                  window.sessionStorage.setItem('mf_settings_tab', 'accounts');
                } catch {
                  // ignora erro de sessionStorage
                }
                onNavigate('settings');
              }}
            >
              <Landmark size={15} />
              <span>Gerenciar Contas &amp; Cartões</span>
            </button>
          )}
        </div>
      </header>

      <div className="data-tabs-bar">
        <div className="data-segmented" role="tablist" aria-label="Seções de Dados e Auditoria">
          <button
            id="data-tab-xray"
            type="button"
            role="tab"
            aria-selected={activeTab === 'xray'}
            className="data-tab-btn"
            onClick={() => setActiveTab('xray')}
          >
            <FileSearch size={14} />
            <span>Raio-X Fiscal</span>
          </button>
          <button
            id="data-tab-tables"
            type="button"
            role="tab"
            aria-selected={activeTab === 'tables'}
            className="data-tab-btn"
            onClick={() => setActiveTab('tables')}
          >
            <Table2 size={14} />
            <span>Tabelas ({transactions.length})</span>
          </button>
          <button
            id="data-tab-audit"
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            className="data-tab-btn"
            onClick={() => setActiveTab('audit')}
          >
            <ShieldAlert size={14} />
            <span>
              Auditoria{auditPendingCount > 0 ? ` (${auditPendingCount})` : ''}
            </span>
          </button>
          <button
            id="data-tab-backup"
            type="button"
            role="tab"
            aria-selected={activeTab === 'backup'}
            className="data-tab-btn"
            onClick={() => setActiveTab('backup')}
          >
            <ShieldCheck size={14} />
            <span>Backup JSON</span>
          </button>
        </div>
      </div>

      {isEmpty && activeTab !== 'backup' ? (
        <section className="glass-card data-empty-card">
          <h2 className="section-heading">Nenhum dado sincronizado ainda</h2>
          <p className="section-caption">
            Sincronize seus extratos (PDF, OFX ou CSV) em <strong>Enviar PDF</strong> ou use a aba{' '}
            <strong>Backup JSON</strong> para restaurar suas contas, regras e metas.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {onNavigate && (
              <button
                type="button"
                className="glass-button-primary"
                onClick={() => onNavigate('upload')}
              >
                <UploadCloud size={15} />
                <span>Abrir Enviar PDF</span>
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {activeTab === 'xray' && <FiscalXrayTab />}
          {activeTab === 'tables' && <AccountTablesTab />}
          {activeTab === 'audit' && <AuditPanel />}
          {activeTab === 'backup' && <BackupTab />}
        </>
      )}
    </div>
  );
}
