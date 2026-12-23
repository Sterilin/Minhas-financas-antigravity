import { ArrowLeft, CheckCircle2, FileCode2, SlidersHorizontal } from 'lucide-react';
import { getModuleDefinition } from '@/config/moduleRegistry';
import type { ModuleId } from '@/types/schemas';
import './PlannedModulePage.css';

interface PlannedModulePageProps {
  moduleId: ModuleId;
  onNavigate: (id: ModuleId) => void;
}

export function PlannedModulePage({ moduleId, onNavigate }: PlannedModulePageProps) {
  const def = getModuleDefinition(moduleId);

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="glass-pill glass-pill-balance" style={{ marginBottom: 12 }}>
            Previsto para {def.plannedVersion}
          </span>
          <h1 className="page-title">{def.label}</h1>
          <p className="page-subtitle">{def.description}</p>
        </div>

        <button
          type="button"
          className="glass-button"
          onClick={() => onNavigate('summary')}
        >
          <ArrowLeft size={15} />
          <span>Voltar ao Resumo</span>
        </button>
      </header>

      <section className="glass-card planned-card" aria-labelledby="planned-features-heading">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
          <h2 id="planned-features-heading" className="section-heading">
            Escopo planejado para este módulo
          </h2>
          <span className="glass-pill">
            <FileCode2 size={13} />
            {def.schema}
          </span>
        </div>

        <ul className="planned-checklist">
          {def.features.map((feature) => (
            <li key={feature} className="planned-item">
              <CheckCircle2 size={16} />
              <span>{feature}</span>
            </li>
          ))}
        </ul>

        <div className="planned-footer">
          <span className="section-caption">
            Na entrega <strong>{def.plannedVersion}</strong> este módulo será ativado com seus
            dados reais do Google Drive.
          </span>
          <button
            type="button"
            className="glass-button"
            onClick={() => onNavigate('settings')}
          >
            <SlidersHorizontal size={15} />
            <span>Ir para Configurações</span>
          </button>
        </div>
      </section>
    </div>
  );
}
