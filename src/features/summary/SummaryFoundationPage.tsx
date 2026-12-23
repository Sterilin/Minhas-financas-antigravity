import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  CreditCard,
  Droplets,
  FileUp,
  Landmark,
  SlidersHorizontal,
} from 'lucide-react';
import { APP_VERSION } from '@/config/appConfig';
import { ROADMAP_MILESTONES } from '@/config/moduleRegistry';
import { formatFiscalPeriodLabel } from '@/services/theme/glassTokens';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type { ModuleId } from '@/types/schemas';
import './SummaryFoundationPage.css';

interface SummaryFoundationPageProps {
  onNavigate: (id: ModuleId) => void;
}

export function SummaryFoundationPage({ onNavigate }: SummaryFoundationPageProps) {
  const { settings } = useSettings();
  const { parsedFiles, transactions } = useFinanceData();
  const fiscalLabel = formatFiscalPeriodLabel(new Date(), settings.fiscalStartDay);

  const kpis = [
    {
      id: 'kpi-real-balance',
      label: 'Saldo Real',
      value: 'R$ —',
      note: 'Bradesco + Santander · v0.3.0',
      tone: 'balance' as const,
      icon: Landmark,
    },
    {
      id: 'kpi-open-invoice',
      label: 'Fatura Aberta',
      value: 'R$ —',
      note: 'Cartão Santander · v0.3.0',
      tone: 'expense' as const,
      icon: CreditCard,
    },
    {
      id: 'kpi-predicted-income',
      label: 'Receita Prevista',
      value: 'R$ —',
      note: 'Média 3 últimos meses · v0.3.0',
      tone: 'income' as const,
      icon: ArrowUpRight,
    },
    {
      id: 'kpi-disposable-rate',
      label: 'Renda Disponível',
      value: '— %',
      note: 'Margem pós-custos fixos · v0.3.0',
      tone: 'neutral' as const,
      icon: Droplets,
    },
  ];

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            <span className="glass-pill glass-pill-balance">
              <Calendar size={12} />
              Período fiscal: {fiscalLabel}
            </span>
            <span className="glass-pill">Checkpoint v{APP_VERSION}</span>
            <span className={`glass-pill ${parsedFiles.length > 0 ? 'glass-pill-income' : ''}`}>
              {parsedFiles.length} PDFs · {transactions.length} transações
            </span>
          </div>
          <h1 className="page-title">Resumo Financeiro</h1>
          <p className="page-subtitle">
            {parsedFiles.length > 0
              ? 'Seus extratos já estão lidos e prontos no cache local! Na próxima etapa (v0.3.0) estes indicadores passam a exibir seus números reais e gráficos completos.'
              : 'Leitor de PDFs e sincronização com Google Drive já ativos em Enviar PDF. Na próxima etapa (v0.3.0) estes indicadores exibem seus números reais e gráficos.'}
          </p>
        </div>

        <div className="summary-actions">
          <button
            id="summary-open-settings"
            type="button"
            className="glass-button"
            onClick={() => onNavigate('settings')}
          >
            <SlidersHorizontal size={15} />
            <span>Ajustar Vidro</span>
          </button>
          <button
            id="summary-open-upload"
            type="button"
            className="glass-button-primary"
            onClick={() => onNavigate('upload')}
          >
            <FileUp size={15} />
            <span>Abrir Enviar PDF & Sync</span>
          </button>
        </div>
      </header>

      <section className="summary-kpi-grid" aria-label="Indicadores principais">
        {kpis.map(({ id, label, value, note, tone, icon: Icon }) => (
          <article key={id} id={id} className="glass-card glass-card-interactive summary-kpi-card">
            <div className="summary-kpi-top">
              <span className="summary-kpi-label">{label}</span>
              <span className={`summary-kpi-icon kpi-tone-${tone}`} aria-hidden="true">
                <Icon size={16} />
              </span>
            </div>
            <div className="summary-kpi-value tabular-nums privacy-value">{value}</div>
            <div className="summary-kpi-note">{note}</div>
          </article>
        ))}
      </section>

      <section className="glass-card roadmap-card" aria-labelledby="roadmap-heading">
        <div className="roadmap-header">
          <div>
            <h2 id="roadmap-heading" className="section-heading">
              Mapa de Evolução (v0.1.0 → v1.0.0)
            </h2>
            <p className="section-caption">
              Clique em qualquer etapa para inspecionar o plano do módulo e o schema correspondente.
            </p>
          </div>
          <span className="glass-pill glass-pill-income">2 / 7 concluídas</span>
        </div>

        <div className="roadmap-list">
          {ROADMAP_MILESTONES.map((milestone) => {
            const badgeClass =
              milestone.state === 'done'
                ? 'glass-pill-income'
                : milestone.state === 'next'
                  ? 'glass-pill-balance'
                  : '';
            const badgeLabel =
              milestone.state === 'done'
                ? 'Concluída'
                : milestone.state === 'next'
                  ? 'Próxima'
                  : 'Planejada';

            return (
              <button
                key={milestone.version}
                id={`roadmap-card-${milestone.version}`}
                type="button"
                className="roadmap-item"
                onClick={() => onNavigate(milestone.targetModule)}
              >
                <div className="roadmap-item-top">
                  <span className="roadmap-version">{milestone.version}</span>
                  <span className={`glass-pill ${badgeClass}`}>{badgeLabel}</span>
                </div>
                <span className="roadmap-title">{milestone.title}</span>
                <span className="roadmap-desc">{milestone.summary}</span>
                <span className="roadmap-link">
                  Abrir módulo <ArrowRight size={13} />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
