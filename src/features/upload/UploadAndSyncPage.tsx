import { useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileText,
  FileUp,
  FolderSync,
  Landmark,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { APP_VERSION, MONTHS_SHORT_PT } from '@/config/appConfig';
import {
  defaultSourceForAccount,
  ensureAccountsFromSettings,
  getAccountDotCssVar,
  getAccountLabel,
} from '@/services/accounts/accountRegistry';
import { doesRuleMatch } from '@/services/categorizer/categorizer';
import { KNOWN_CATEGORIES } from '@/services/categorizer/defaultRules';
import {
  detectStatementFileType,
  parseCsvText,
  parseOfxText,
} from '@/services/importers/ofxCsvParser';
import {
  buildSuggestedFileName,
  extractPdfPages,
  parsePdfPages,
  type ParsedPdfResult,
  type PdfPageData,
} from '@/services/pdf';
import { useAuth } from '@/state/AuthContext';
import { useFinanceData } from '@/state/FinanceDataContext';
import { useSettings } from '@/state/SettingsContext';
import type {
  CategoryRule,
  DataOrigin,
  FinancialAccount,
  ModuleId,
} from '@/types/schemas';
import './UploadAndSyncPage.css';

type UploadTab = 'rules' | 'files';

interface QueueItem {
  queueId: string;
  file: File;
  fileType: 'pdf' | 'ofx' | 'csv';
  mimeType: string;
  pages: PdfPageData[] | null;
  accountId: string;
  suggestedName: string;
  parsed: ParsedPdfResult | null;
  error: string | null;
  uploading: boolean;
  uploaded: boolean;
}

interface UploadAndSyncPageProps {
  onNavigate?: (moduleId: ModuleId) => void;
}

function formatBillingMonthLabel(bm: string): string {
  const [y, m] = bm.split('-').map(Number);
  if (!y || !m) return bm;
  return `${MONTHS_SHORT_PT[m - 1] ?? m}/${String(y).slice(-2)}`;
}

function formatTimestampPt(iso: string | null): string {
  if (!iso) return 'Ainda não sincronizado';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function UploadAndSyncPage({ onNavigate }: UploadAndSyncPageProps) {
  const { isDevPreview } = useAuth();
  const { settings } = useSettings();
  const {
    parsedFiles,
    pdfFileCount,
    legacyFileCount,
    transactions,
    categoryRules,
    syncStatus,
    syncProgress,
    syncErrors,
    lastSyncedAt,
    backupUpdatedAt,
    syncDrive,
    uploadStatementFile,
    addCategoryRule,
    toggleCategoryRule,
    deleteCategoryRule,
    resetCategoryRules,
  } = useFinanceData();

  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archived), [accounts]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<UploadTab>('rules');
  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  const [defaultTargetAccountId, setDefaultTargetAccountId] = useState<string>(
    () => activeAccounts[0]?.id ?? 'santander_card',
  );

  // Formulário de nova regra
  const [rulePattern, setRulePattern] = useState('');
  const [ruleMatchType, setRuleMatchType] = useState<CategoryRule['matchType']>('contains');
  const [ruleCategory, setRuleCategory] = useState<string>('Restaurante');
  const [rulePriority, setRulePriority] = useState<number>(85);

  const auditPendingCount = useMemo(
    () => transactions.filter((tx) => tx.quarantined).length,
    [transactions],
  );

  const statementFiles = useMemo(
    () => parsedFiles.filter((f) => f.origin !== 'legacy_sheet'),
    [parsedFiles],
  );
  const legacyFiles = useMemo(
    () => parsedFiles.filter((f) => f.origin === 'legacy_sheet'),
    [parsedFiles],
  );

  const existingFileNames = useMemo(
    () => new Set(statementFiles.map((f) => f.fileName.trim().toLowerCase())),
    [statementFiles],
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>(KNOWN_CATEGORIES);
    for (const r of categoryRules) set.add(r.category);
    for (const t of transactions) set.add(t.category);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [categoryRules, transactions]);

  const newRulePreviewCount = useMemo(() => {
    if (!rulePattern.trim()) return 0;
    const tempRule: CategoryRule = {
      id: 'preview',
      pattern: rulePattern.trim(),
      matchType: ruleMatchType,
      category: ruleCategory,
      priority: rulePriority,
      enabled: true,
    };
    return transactions.filter((tx) => doesRuleMatch(tx.description, tempRule)).length;
  }, [transactions, rulePattern, ruleMatchType, ruleCategory, rulePriority]);

  const findAccountById = (id: string): FinancialAccount =>
    activeAccounts.find((a) => a.id === id) ?? activeAccounts[0] ?? accounts[0];

  const parseFileForAccount = async (
    file: File,
    fileType: 'pdf' | 'ofx' | 'csv',
    account: FinancialAccount,
    cachedPages: PdfPageData[] | null,
  ): Promise<{ parsed: ParsedPdfResult; pages: PdfPageData[] | null }> => {
    if (fileType === 'pdf') {
      const pages = cachedPages ?? (await extractPdfPages(await file.arrayBuffer()));
      const source =
        account.parser === 'ofx_csv_generic' ? undefined : defaultSourceForAccount(account);
      const parsed = parsePdfPages(pages, source);
      return { parsed, pages };
    }
    const text = await file.text();
    const parsed =
      fileType === 'ofx' ? parseOfxText(text, account) : parseCsvText(text, account);
    return { parsed, pages: null };
  };

  const processSelectedFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => detectStatementFileType(f.name, f.type) !== 'unknown',
    );
    if (files.length === 0) return;

    setQueueMessage(null);
    const additions: QueueItem[] = [];

    for (const file of files) {
      const queueId = `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const fileType = detectStatementFileType(file.name, file.type);
      if (fileType === 'unknown') continue;

      const mimeType =
        fileType === 'pdf'
          ? 'application/pdf'
          : fileType === 'ofx'
            ? 'application/x-ofx'
            : 'text/csv';

      let targetAcc = findAccountById(defaultTargetAccountId);

      try {
        const { parsed, pages } = await parseFileForAccount(file, fileType, targetAcc, null);

        // Para PDFs, se o detector reconhecer uma das 3 contas canônicas, já pré-seleciona
        if (fileType === 'pdf') {
          const detectedAcc = activeAccounts.find((a) => defaultSourceForAccount(a) === parsed.source);
          if (detectedAcc) targetAcc = detectedAcc;
        }

        const suggestedName = buildSuggestedFileName(
          parsed.source,
          parsed.referenceYear,
          parsed.referenceMonth,
          targetAcc.name,
          fileType,
        );

        additions.push({
          queueId,
          file,
          fileType,
          mimeType,
          pages,
          accountId: targetAcc.id,
          suggestedName,
          parsed,
          error: null,
          uploading: false,
          uploaded: false,
        });
      } catch (err) {
        additions.push({
          queueId,
          file,
          fileType,
          mimeType,
          pages: null,
          accountId: targetAcc.id,
          suggestedName: file.name,
          parsed: null,
          error:
            err instanceof Error
              ? err.message
              : 'Não foi possível ler este arquivo automaticamente.',
          uploading: false,
          uploaded: false,
        });
      }
    }

    setQueue((prev) => [...prev, ...additions]);
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      void processSelectedFiles(event.target.files);
    }
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files.length > 0) {
      void processSelectedFiles(event.dataTransfer.files);
    }
  };

  const handleRemoveQueueItem = (queueId: string) => {
    setQueue((prev) => prev.filter((item) => item.queueId !== queueId));
  };

  const handleChangeQueueAccount = async (queueId: string, nextAccountId: string) => {
    const targetAcc = findAccountById(nextAccountId);
    const currentItem = queue.find((q) => q.queueId === queueId);
    if (!currentItem) return;

    try {
      const { parsed, pages } = await parseFileForAccount(
        currentItem.file,
        currentItem.fileType,
        targetAcc,
        currentItem.pages,
      );
      const suggestedName = buildSuggestedFileName(
        parsed.source,
        parsed.referenceYear,
        parsed.referenceMonth,
        targetAcc.name,
        currentItem.fileType,
      );
      setQueue((prev) =>
        prev.map((q) =>
          q.queueId === queueId
            ? { ...q, accountId: nextAccountId, parsed, pages, suggestedName, error: null }
            : q,
        ),
      );
    } catch (err) {
      setQueue((prev) =>
        prev.map((q) =>
          q.queueId === queueId
            ? {
                ...q,
                accountId: nextAccountId,
                error: err instanceof Error ? err.message : 'Erro ao reler para esta conta.',
              }
            : q,
        ),
      );
    }
  };

  const handleChangeQueueName = (queueId: string, nextName: string) => {
    setQueue((prev) =>
      prev.map((item) => (item.queueId === queueId ? { ...item, suggestedName: nextName } : item)),
    );
  };

  const handleUploadAll = async () => {
    let successCount = 0;
    for (const item of queue) {
      if (!item.parsed || item.uploaded || item.uploading) continue;
      setQueue((prev) =>
        prev.map((q) => (q.queueId === item.queueId ? { ...q, uploading: true, error: null } : q)),
      );
      try {
        const targetAcc = findAccountById(item.accountId);
        const origin: DataOrigin = item.fileType;
        await uploadStatementFile(
          targetAcc,
          item.suggestedName.trim() || item.file.name,
          item.file,
          item.parsed,
          origin,
          item.mimeType,
        );
        successCount += 1;
        setQueue((prev) =>
          prev.map((q) =>
            q.queueId === item.queueId ? { ...q, uploading: false, uploaded: true } : q,
          ),
        );
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.queueId === item.queueId
              ? {
                  ...q,
                  uploading: false,
                  error: err instanceof Error ? err.message : 'Erro ao enviar arquivo.',
                }
              : q,
          ),
        );
      }
    }
    if (successCount > 0) {
      setQueueMessage(
        `${successCount} arquivo(s) importado(s)${
          isDevPreview ? ' localmente (Modo DEV).' : ' e salvo(s) na pasta da conta no Google Drive!'
        }`,
      );
    }
  };

  const handleCreateRuleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!rulePattern.trim()) return;
    addCategoryRule({
      pattern: rulePattern.trim(),
      matchType: ruleMatchType,
      category: ruleCategory,
      priority: Number(rulePriority) || 80,
      enabled: true,
    });
    setRulePattern('');
  };

  const syncPct =
    syncProgress.total > 0 ? Math.min(100, Math.round((syncProgress.current / syncProgress.total) * 100)) : 0;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="glass-pill glass-pill-balance" style={{ marginBottom: 12 }}>
            <FileUp size={12} />
            v{APP_VERSION} · PDF, OFX &amp; CSV
          </span>
          <h1 className="page-title">Enviar Extratos &amp; Sync</h1>
          <p className="page-subtitle">
            Sincronize suas pastas do Google Drive, envie novos extratos em <strong>PDF</strong>,{' '}
            <strong>OFX</strong> ou <strong>CSV</strong> (qualquer banco) e gerencie suas regras de
            categorização automática.
          </p>
        </div>

        {onNavigate && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button
              id="btn-upload-open-data"
              type="button"
              className="glass-button"
              onClick={() => onNavigate('data')}
            >
              <Database size={15} />
              <span>
                Dados &amp; Auditoria{auditPendingCount > 0 ? ` (${auditPendingCount})` : ''}
              </span>
            </button>
            <button
              id="btn-upload-manage-accounts"
              type="button"
              className="glass-button"
              onClick={() => onNavigate('settings')}
            >
              <Landmark size={15} />
              <span>Contas &amp; Cartões</span>
            </button>
          </div>
        )}
      </header>

      <div className="upload-stack">
        {/* Card 1: Status & Sincronização Google Drive */}
        <section className="glass-card sync-card" aria-labelledby="sync-status-heading">
          <div className="sync-card-top">
            <div>
              <h2 id="sync-status-heading" className="section-heading">
                Sincronização com Google Drive
              </h2>
              <p className="section-caption">
                {isDevPreview
                  ? 'Modo DEV: conectado apenas a dados locais de teste (sem acessar seu Drive real).'
                  : 'Lê automaticamente as pastas das suas contas ativas (reaproveitando o cache local).'}
              </p>
            </div>

            <div className="sync-actions">
              <button
                id="btn-sync-drive"
                type="button"
                className="glass-button-primary"
                disabled={isDevPreview || syncStatus === 'syncing'}
                onClick={() => void syncDrive()}
              >
                <FolderSync size={15} className={syncStatus === 'syncing' ? 'spin-icon' : ''} />
                <span>Sincronizar Drive</span>
              </button>
              <button
                id="btn-reprocess-drive"
                type="button"
                className="glass-button"
                disabled={isDevPreview || syncStatus === 'syncing'}
                onClick={() => void syncDrive({ forceReprocess: true })}
              >
                <RefreshCw size={14} />
                <span>Reprocessar tudo</span>
              </button>
            </div>
          </div>

          <div className="sync-stats-row">
            {activeAccounts.map((acc) => {
              const count = statementFiles.filter(
                (f) => (f.accountId ?? f.source) === acc.id,
              ).length;
              return (
                <div key={acc.id} className="sync-stat">
                  <span className="sync-stat-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span
                      style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        backgroundColor: getAccountDotCssVar(acc.colorToken),
                      }}
                    />
                    {acc.name}
                  </span>
                  <span className="sync-stat-value tabular-nums">{count} arq.</span>
                </div>
              );
            })}
            <div className="sync-stat">
              <span className="sync-stat-label">Histórico 2019–2025</span>
              <span className="sync-stat-value tabular-nums">
                {legacyFileCount > 0 ? `${legacyFileCount} abas` : 'Pendente'}
              </span>
            </div>
            <div className="sync-stat">
              <span className="sync-stat-label">Transações lidas</span>
              <span className="sync-stat-value tabular-nums">{transactions.length}</span>
            </div>
          </div>

          {syncStatus === 'syncing' && (
            <div className="sync-progress-wrap" role="status">
              <span className="section-caption">{syncProgress.message}</span>
              <div className="sync-progress-track">
                <div className="sync-progress-bar" style={{ width: `${syncPct}%` }} />
              </div>
            </div>
          )}

          {syncErrors.length > 0 && (
            <div className="sync-error-box" role="alert">
              {syncErrors.map((err, idx) => (
                <div key={`${err.fileName}-${idx}`}>
                  <strong>{err.fileName}:</strong> {err.message}
                </div>
              ))}
            </div>
          )}

          <div className="sync-meta-line">
            <span>Última leitura: {formatTimestampPt(lastSyncedAt)}</span>
            <span>
              Backup ({settings.syncFolderName}):{' '}
              {backupUpdatedAt ? formatTimestampPt(backupUpdatedAt) : 'será criado no 1º ajuste'}
            </span>
          </div>
        </section>

        {/* Card 2: Dropzone Multi-Formato (PDF, OFX, CSV) */}
        <section className="glass-card dropzone-card" aria-labelledby="upload-dropzone-heading">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'flex-end' }}>
            <div>
              <h2 id="upload-dropzone-heading" className="section-heading">
                Enviar novos extratos (PDF, OFX ou CSV)
              </h2>
              <p className="section-caption">
                Aceita PDFs nativos (Bradesco/Santander) e arquivos universais{' '}
                <strong>OFX / CSV</strong> de Nubank, Itaú, Inter, C6, BTG e outros bancos.
              </p>
            </div>

            <label className="settings-field" style={{ minWidth: 220 }}>
              <span className="section-caption">Conta / Cartão padrão (OFX/CSV)</span>
              <select
                id="upload-default-account-select"
                className="glass-input"
                value={defaultTargetAccountId}
                onChange={(e) => setDefaultTargetAccountId(e.target.value)}
              >
                {activeAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {getAccountLabel(acc.id, accounts)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <input
            ref={fileInputRef}
            id="pdf-file-input"
            type="file"
            accept="application/pdf,.pdf,.ofx,.OFX,.qfx,.QFX,.csv,.CSV,text/csv"
            multiple
            className="sr-only"
            onChange={handleFileInputChange}
          />

          <div
            role="button"
            tabIndex={0}
            className={`dropzone-area ${isDragging ? 'dropzone-area-active' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            <span className="dropzone-icon" aria-hidden="true">
              <FileUp size={20} />
            </span>
            <strong style={{ fontSize: '0.95rem' }}>
              Toque para selecionar arquivos ou arraste aqui
            </strong>
            <span className="section-caption">
              PDF (Bradesco Celular, Santander Conta, Fatura Santander) · OFX · CSV
            </span>
          </div>

          {queueMessage && (
            <div className="glass-pill glass-pill-income" style={{ alignSelf: 'flex-start' }}>
              <CheckCircle2 size={14} />
              <span>{queueMessage}</span>
            </div>
          )}

          {queue.length > 0 && (
            <div className="queue-list">
              {queue.map((item) => {
                const isDuplicate = existingFileNames.has(
                  item.suggestedName.trim().toLowerCase(),
                );
                return (
                  <article key={item.queueId} className="queue-item">
                    <div className="queue-item-top">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <FileText size={16} />
                        <strong style={{ fontSize: '0.88rem' }}>{item.file.name}</strong>
                        <span className="glass-pill" style={{ textTransform: 'uppercase' }}>
                          {item.fileType}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="glass-icon-btn"
                        aria-label={`Remover ${item.file.name} da fila`}
                        onClick={() => handleRemoveQueueItem(item.queueId)}
                      >
                        <X size={15} />
                      </button>
                    </div>

                    <div className="queue-fields">
                      <label className="settings-field">
                        <span className="section-caption">Conta / Cartão de destino</span>
                        <select
                          className="glass-input"
                          value={item.accountId}
                          disabled={item.uploading || item.uploaded}
                          onChange={(e) =>
                            void handleChangeQueueAccount(item.queueId, e.target.value)
                          }
                        >
                          {activeAccounts.map((acc) => (
                            <option key={acc.id} value={acc.id}>
                              {getAccountLabel(acc.id, accounts)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="settings-field">
                        <span className="section-caption">Nome sugerido no Drive</span>
                        <input
                          type="text"
                          className="glass-input"
                          value={item.suggestedName}
                          disabled={item.uploading || item.uploaded}
                          onChange={(e) => handleChangeQueueName(item.queueId, e.target.value)}
                        />
                      </label>
                    </div>

                    {item.parsed && (
                      <div className="queue-meta-badges">
                        <span className="glass-pill">
                          {formatBillingMonthLabel(item.parsed.billingMonth)}
                        </span>
                        <span className="glass-pill">
                          {item.parsed.transactions.length} transações
                        </span>
                        <span
                          className={`glass-pill ${
                            item.parsed.checksum.matched
                              ? 'glass-pill-income'
                              : 'glass-pill-warning'
                          }`}
                        >
                          {item.parsed.checksum.matched ? (
                            <CheckCircle2 size={13} />
                          ) : (
                            <AlertTriangle size={13} />
                          )}
                          <span>
                            {item.parsed.checksum.matched
                              ? 'Validado'
                              : 'Conferir totais'}
                          </span>
                        </span>
                        {isDuplicate && !item.uploaded && (
                          <span className="glass-pill glass-pill-warning">
                            <AlertTriangle size={13} />
                            <span>Já existe arquivo com esse nome</span>
                          </span>
                        )}
                        {item.uploaded && (
                          <span className="glass-pill glass-pill-income">Enviado!</span>
                        )}
                      </div>
                    )}

                    {item.error && (
                      <div className="sync-error-box" role="alert">
                        {item.error}
                      </div>
                    )}
                  </article>
                );
              })}

              <div className="queue-footer">
                <button
                  type="button"
                  className="glass-button"
                  onClick={() => setQueue([])}
                >
                  Limpar fila
                </button>
                <button
                  id="btn-confirm-upload-pdfs"
                  type="button"
                  className="glass-button-primary"
                  disabled={queue.every((q) => !q.parsed || q.uploaded || q.uploading)}
                  onClick={() => void handleUploadAll()}
                >
                  <FileUp size={15} />
                  <span>
                    {isDevPreview
                      ? 'Importar localmente (Modo DEV)'
                      : 'Enviar para o Drive e Importar'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Sub-abas enxutas: Regras de Categorização | Arquivos no Drive */}
        <nav className="upload-subtabs" role="tablist" aria-label="Regras e arquivos sincronizados">
          <button
            id="upload-tab-rules"
            type="button"
            role="tab"
            aria-selected={activeTab === 'rules'}
            className="segmented-btn"
            aria-pressed={activeTab === 'rules'}
            onClick={() => setActiveTab('rules')}
          >
            Regras de Categorização ({categoryRules.length})
          </button>
          <button
            id="upload-tab-files"
            type="button"
            role="tab"
            aria-selected={activeTab === 'files'}
            className="segmented-btn"
            aria-pressed={activeTab === 'files'}
            onClick={() => setActiveTab('files')}
          >
            Arquivos no Drive ({pdfFileCount}
            {legacyFileCount > 0 ? ` + ${legacyFileCount} hist.` : ''})
          </button>
        </nav>

        {/* Painel 1: Regras de Categorização */}
        {activeTab === 'rules' && (
          <section className="glass-card upload-panel" aria-label="Regras de categorização">
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 }}>
              <div>
                <h2 className="section-heading">Regras automáticas</h2>
                <p className="section-caption">
                  Regras de maior prioridade vencem primeiro. Toda alteração sincroniza no seu Drive.
                </p>
              </div>
              <button type="button" className="glass-button" onClick={resetCategoryRules}>
                <RotateCcw size={14} />
                <span>Restaurar padrão</span>
              </button>
            </div>

            <form className="rule-form" onSubmit={handleCreateRuleSubmit}>
              <input
                id="rule-pattern-input"
                type="text"
                className="glass-input"
                placeholder="Palavra-chave (ex.: drogas, uber, padaria)"
                value={rulePattern}
                onChange={(e) => setRulePattern(e.target.value)}
              />
              <select
                id="rule-match-select"
                className="glass-input"
                value={ruleMatchType}
                onChange={(e) =>
                  setRuleMatchType(e.target.value as CategoryRule['matchType'])
                }
              >
                <option value="contains">Contém</option>
                <option value="startsWith">Começa com</option>
                <option value="regex">Regex</option>
              </select>
              <select
                id="rule-category-select"
                className="glass-input"
                value={ruleCategory}
                onChange={(e) => setRuleCategory(e.target.value)}
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <input
                id="rule-priority-input"
                type="number"
                className="glass-input tabular-nums"
                min={0}
                max={999}
                value={rulePriority}
                onChange={(e) => setRulePriority(Number(e.target.value))}
                aria-label="Prioridade"
              />
              <button id="btn-add-rule" type="submit" className="glass-button-primary">
                <Plus size={15} />
                <span>Adicionar</span>
              </button>
            </form>

            {rulePattern.trim() && (
              <span className="section-caption">
                Prévia: esta regra combina com <strong>{newRulePreviewCount}</strong> transação(ões)
                atualmente carregada(s).
              </span>
            )}

            <div className="rule-list">
              {categoryRules.map((rule) => (
                <div
                  key={rule.id}
                  className={`rule-row ${rule.enabled ? '' : 'rule-row-disabled'}`}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                    <span className="rule-pattern">&ldquo;{rule.pattern}&rdquo;</span>
                    <span className="glass-pill">{rule.matchType}</span>
                    <span className="glass-pill glass-pill-balance">{rule.category}</span>
                    <span className="section-caption tabular-nums">P{rule.priority}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="glass-button"
                      style={{ padding: '6px 10px', fontSize: '0.75rem' }}
                      onClick={() => toggleCategoryRule(rule.id)}
                    >
                      {rule.enabled ? 'Ativa' : 'Pausada'}
                    </button>
                    <button
                      type="button"
                      className="glass-icon-btn"
                      aria-label={`Excluir regra ${rule.pattern}`}
                      onClick={() => deleteCategoryRule(rule.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Painel 2: Arquivos no Drive & Histórico Legado */}
        {activeTab === 'files' && (
          <section className="glass-card upload-panel" aria-label="Arquivos sincronizados">
            {statementFiles.length === 0 && legacyFiles.length === 0 ? (
              <div className="empty-state">
                Nenhum arquivo listado ainda. Clique em <strong>Sincronizar Drive</strong> para ler
                as pastas das suas contas e a planilha de histórico legado.
              </div>
            ) : (
              <>
                {legacyFiles.length > 0 && (
                  <div className="pdf-group">
                    <h3 className="section-heading">
                      Histórico Legado 2019–2025 ({legacyFiles.length} abas)
                    </h3>
                    {legacyFiles.map((file) => (
                      <div key={file.fileId} className="pdf-file-row">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <FileText size={15} />
                          <div>
                            <div style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                              {file.fileName}
                            </div>
                            <div className="section-caption">
                              {getAccountLabel(file.accountId ?? file.source, accounts)} ·{' '}
                              {file.transactions.length} registros (extratos oficiais têm prioridade)
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {file.closingBalance !== undefined && (
                            <span
                              className="tabular-nums privacy-value"
                              style={{ fontSize: '0.83rem', fontWeight: 600 }}
                            >
                              {currencyFmt.format(file.closingBalance)}
                            </span>
                          )}
                          <span className="glass-pill glass-pill-balance">Histórico</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {accounts.map((acc) => {
                  const files = statementFiles
                    .filter((f) => (f.accountId ?? f.source) === acc.id)
                    .sort((a, b) => b.billingMonth.localeCompare(a.billingMonth));
                  if (files.length === 0 && acc.archived) return null;
                  return (
                    <div key={acc.id} className="pdf-group">
                      <h3 className="section-heading">
                        {getAccountLabel(acc.id, accounts)} ({files.length})
                      </h3>
                      {files.length === 0 ? (
                        <span className="section-caption">Nenhum arquivo neste grupo.</span>
                      ) : (
                        files.map((file) => (
                          <div key={file.fileId} className="pdf-file-row">
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <FileText size={15} />
                              <div>
                                <div style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                                  {file.fileName}
                                </div>
                                <div className="section-caption">
                                  {formatBillingMonthLabel(file.billingMonth)} ·{' '}
                                  {(file.origin ?? 'pdf').toUpperCase()} ·{' '}
                                  {file.transactions.length} transações
                                </div>
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {file.closingBalance !== undefined && (
                                <span
                                  className="tabular-nums privacy-value"
                                  style={{ fontSize: '0.83rem', fontWeight: 600 }}
                                >
                                  {currencyFmt.format(file.closingBalance)}
                                </span>
                              )}
                              <span
                                className={`glass-pill ${
                                  file.checksum.matched
                                    ? 'glass-pill-income'
                                    : 'glass-pill-warning'
                                }`}
                              >
                                {file.checksum.matched ? 'OK' : 'Conferir'}
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
