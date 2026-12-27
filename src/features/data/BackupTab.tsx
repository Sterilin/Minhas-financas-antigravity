import { useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { ensureAccountsFromSettings } from '@/services/accounts/accountRegistry';
import {
  validateAndParseBackupJson,
  type BackupImportPreview,
} from '@/services/backup/backupService';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';

export function BackupTab() {
  const { settings } = useSettings();
  const {
    categoryRules,
    manualOverrides,
    goals,
    portfolio,
    homePlan,
    exportSafeBackup,
    importSafeBackup,
  } = useFinanceData();
  const activePortfolioCount = portfolio.assets.filter((a) => !a.deletedAt).length;
  const activeHomeCount = homePlan.scenarios.filter((s) => !s.deletedAt).length;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<BackupImportPreview | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const accounts = ensureAccountsFromSettings(settings);

  const handleExport = () => {
    const payload = exportSafeBackup();
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    anchor.href = url;
    anchor.download = `minhas-financas-backup-${dateStamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setErrorMsg(null);
    setStatusMsg('Backup seguro exportado (sem tokens, sem e-mail autorizado e sem extratos brutos).');
  };

  const handleSelectFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setStatusMsg(null);
    setErrorMsg(null);
    setPreview(null);

    try {
      const text = await file.text();
      const result = validateAndParseBackupJson(text);
      if (!result.ok) {
        setErrorMsg(result.error);
        return;
      }
      setPreview(result.preview);
    } catch {
      setErrorMsg('Não foi possível ler o arquivo selecionado.');
    }
  };

  const handleApplyImport = () => {
    if (!preview) return;
    importSafeBackup(preview.payload, importMode);
    setStatusMsg(
      importMode === 'merge'
        ? 'Backup mesclado com segurança! Seu e-mail autorizado local foi preservado.'
        : 'Backup aplicado (substituição segura)! Seu e-mail autorizado local foi preservado.',
    );
    setPreview(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        className="glass-surface"
        style={{
          padding: '14px 18px',
          borderRadius: 'var(--radius-md)',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 10,
        }}
      >
        <ShieldCheck size={18} style={{ flexShrink: 0, color: 'var(--color-income)', marginTop: 2 }} />
        <p className="section-caption" style={{ margin: 0, lineHeight: 1.5 }}>
          <strong>Backup JSON Seguro (espelho de <code>minhas-financas-sync.json</code>):</strong>{' '}
          exporta e importa apenas suas <strong>contas/cartões</strong>, <strong>preferências</strong>,{' '}
          <strong>regras de categoria</strong>, <strong>ajustes manuais</strong>,{' '}
          <strong>metas</strong>, <strong>carteira</strong> e <strong>casa própria</strong>. Seus extratos ficam sempre protegidos no Google Drive — e este
          arquivo <strong>nunca</strong> inclui tokens de login, senhas, CPF, número completo de
          cartão ou <code>allowedEmail</code>.
        </p>
      </div>

      {statusMsg && (
        <div
          className="glass-pill glass-pill-income"
          role="status"
          style={{ alignSelf: 'flex-start', borderRadius: 'var(--radius-sm)' }}
        >
          <CheckCircle2 size={14} />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="sync-error-box" role="alert">
          {errorMsg}
        </div>
      )}

      <div className="backup-grid">
        {/* Exportar */}
        <section className="glass-card backup-card" aria-labelledby="backup-export-title">
          <div>
            <h2 id="backup-export-title" className="section-heading">
              Exportar Backup JSON
            </h2>
            <p className="section-caption">
              Salve uma cópia local leve das suas configurações, metas, carteira e cenários de casa
              própria antes de fazer grandes mudanças.
            </p>
          </div>

          <div className="backup-stats-grid">
            <div className="backup-stat-cell">
              <span className="section-caption">Contas</span>
              <strong className="tabular-nums">{accounts.length}</strong>
            </div>
            <div className="backup-stat-cell">
              <span className="section-caption">Regras</span>
              <strong className="tabular-nums">{categoryRules.length}</strong>
            </div>
            <div className="backup-stat-cell">
              <span className="section-caption">Ajustes</span>
              <strong className="tabular-nums">{Object.keys(manualOverrides).length}</strong>
            </div>
            <div className="backup-stat-cell">
              <span className="section-caption">Metas</span>
              <strong className="tabular-nums">{goals.length}</strong>
            </div>
            <div className="backup-stat-cell">
              <span className="section-caption">Carteira</span>
              <strong className="tabular-nums">{activePortfolioCount}</strong>
            </div>
            <div className="backup-stat-cell">
              <span className="section-caption">Casa Própria</span>
              <strong className="tabular-nums">{activeHomeCount}</strong>
            </div>
          </div>

          <button
            id="btn-export-backup-json"
            type="button"
            className="glass-button-primary"
            style={{ alignSelf: 'flex-start', marginTop: 'auto' }}
            onClick={handleExport}
          >
            <Download size={15} />
            <span>Exportar Backup JSON</span>
          </button>
        </section>

        {/* Importar */}
        <section className="glass-card backup-card" aria-labelledby="backup-import-title">
          <div>
            <h2 id="backup-import-title" className="section-heading">
              Importar Backup JSON
            </h2>
            <p className="section-caption">
              Todo arquivo é validado e sanitizado antes de exibir a prévia. Nada é alterado até
              você confirmar.
            </p>
          </div>

          <input
            ref={fileInputRef}
            id="backup-import-input"
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => void handleSelectFile(e)}
          />

          <button
            id="btn-select-backup-json"
            type="button"
            className="glass-button"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} />
            <span>Escolher arquivo .json</span>
          </button>

          {preview && (
            <div id="backup-import-preview" className="backup-preview-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: '0.86rem' }}>Prévia do backup validado</strong>
                <span className="glass-pill">v{preview.payload.appVersion}</span>
              </div>

              <div className="backup-stats-grid">
                <div className="backup-stat-cell">
                  <span className="section-caption">Contas</span>
                  <strong className="tabular-nums">{preview.counts.accounts}</strong>
                </div>
                <div className="backup-stat-cell">
                  <span className="section-caption">Regras</span>
                  <strong className="tabular-nums">{preview.counts.categoryRules}</strong>
                </div>
                <div className="backup-stat-cell">
                  <span className="section-caption">Ajustes</span>
                  <strong className="tabular-nums">{preview.counts.manualOverrides}</strong>
                </div>
                <div className="backup-stat-cell">
                  <span className="section-caption">Metas</span>
                  <strong className="tabular-nums">{preview.counts.goals}</strong>
                </div>
                <div className="backup-stat-cell">
                  <span className="section-caption">Carteira</span>
                  <strong className="tabular-nums">{preview.counts.portfolioAssets}</strong>
                </div>
                <div className="backup-stat-cell">
                  <span className="section-caption">Casa Própria</span>
                  <strong className="tabular-nums">{preview.counts.homeScenarios}</strong>
                </div>
              </div>

              {preview.warnings.length > 0 && (
                <div className="backup-warning-box">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 4 }}>
                    <AlertTriangle size={14} />
                    <span>Avisos de segurança e sanitização</span>
                  </div>
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {preview.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="data-segmented" role="group" aria-label="Modo de importação">
                <button
                  id="backup-mode-merge"
                  type="button"
                  className="data-tab-btn"
                  aria-selected={importMode === 'merge'}
                  aria-pressed={importMode === 'merge'}
                  onClick={() => setImportMode('merge')}
                >
                  Mesclar (Seguro)
                </button>
                <button
                  id="backup-mode-replace"
                  type="button"
                  className="data-tab-btn"
                  aria-selected={importMode === 'replace'}
                  aria-pressed={importMode === 'replace'}
                  onClick={() => setImportMode('replace')}
                >
                  Substituir
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="glass-button"
                  onClick={() => setPreview(null)}
                >
                  Cancelar
                </button>
                <button
                  id="btn-apply-backup-import"
                  type="button"
                  className="glass-button-primary"
                  onClick={handleApplyImport}
                >
                  Aplicar Backup
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
