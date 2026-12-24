import { useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  FolderSync,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { APP_VERSION, MONTHS_SHORT_PT, SOURCE_LABELS } from '@/config/appConfig';
import {
  doesRuleMatch,
  normalizeText,
  suggestMerchantPattern,
} from '@/services/categorizer/categorizer';
import { KNOWN_CATEGORIES } from '@/services/categorizer/defaultRules';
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
import type { CategoryRule, Transaction, TransactionSource } from '@/types/schemas';
import { AuditPanel } from './AuditPanel';
import './UploadAndSyncPage.css';

type UploadTab = 'transactions' | 'rules' | 'files' | 'audit';

interface QueueItem {
  queueId: string;
  file: File;
  pages: PdfPageData[] | null;
  source: TransactionSource;
  suggestedName: string;
  parsed: ParsedPdfResult | null;
  error: string | null;
  uploading: boolean;
  uploaded: boolean;
}

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

function formatDatePt(iso: string): string {
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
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

export function UploadAndSyncPage() {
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
    uploadPdfToDrive,
    addCategoryRule,
    toggleCategoryRule,
    deleteCategoryRule,
    resetCategoryRules,
    setTransactionCategory,
    setTransactionIgnored,
  } = useFinanceData();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<UploadTab>('transactions');
  const [isDragging, setIsDragging] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);

  // Filtros de Transações Lidas
  const [txSearch, setTxSearch] = useState('');
  const [txSourceFilter, setTxSourceFilter] = useState<'all' | TransactionSource>('all');
  const [txCategoryFilter, setTxCategoryFilter] = useState<string>('all');
  const [showIgnored, setShowIgnored] = useState(false);
  const [recentRuleTip, setRecentRuleTip] = useState<string | null>(null);

  // Formulário de nova regra
  const [rulePattern, setRulePattern] = useState('');
  const [ruleMatchType, setRuleMatchType] = useState<CategoryRule['matchType']>('contains');
  const [ruleCategory, setRuleCategory] = useState<string>('Restaurante');
  const [rulePriority, setRulePriority] = useState<number>(85);

  const auditPendingCount = useMemo(
    () => transactions.filter((tx) => tx.quarantined).length,
    [transactions],
  );

  const pdfFiles = useMemo(
    () => parsedFiles.filter((f) => f.origin !== 'legacy_sheet'),
    [parsedFiles],
  );
  const legacyFiles = useMemo(
    () => parsedFiles.filter((f) => f.origin === 'legacy_sheet'),
    [parsedFiles],
  );

  const countsBySource = useMemo(() => {
    return {
      bradesco: pdfFiles.filter((f) => f.source === 'bradesco').length,
      santander_account: pdfFiles.filter((f) => f.source === 'santander_account').length,
      santander_card: pdfFiles.filter((f) => f.source === 'santander_card').length,
    };
  }, [pdfFiles]);

  const existingFileNames = useMemo(
    () => new Set(pdfFiles.map((f) => f.fileName.trim().toLowerCase())),
    [pdfFiles],
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>(KNOWN_CATEGORIES);
    for (const r of categoryRules) set.add(r.category);
    for (const t of transactions) set.add(t.category);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [categoryRules, transactions]);

  const filteredTransactions = useMemo(() => {
    const query = normalizeText(txSearch);
    return transactions.filter((tx) => {
      if (!showIgnored && tx.isIgnored) return false;
      if (txSourceFilter !== 'all' && tx.source !== txSourceFilter) return false;
      if (txCategoryFilter !== 'all' && tx.category !== txCategoryFilter) return false;
      if (query) {
        const hay = normalizeText(`${tx.description} ${tx.category} ${tx.sourceFileName ?? ''}`);
        if (!hay.includes(query)) return false;
      }
      return true;
    });
  }, [transactions, txSearch, txSourceFilter, txCategoryFilter, showIgnored]);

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

  const processSelectedFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
    );
    if (files.length === 0) return;

    setQueueMessage(null);
    const additions: QueueItem[] = [];

    for (const file of files) {
      const queueId = `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      try {
        const buffer = await file.arrayBuffer();
        const pages = await extractPdfPages(buffer);
        const parsed = parsePdfPages(pages);
        const suggestedName = buildSuggestedFileName(
          parsed.source,
          parsed.referenceYear,
          parsed.referenceMonth,
        );
        additions.push({
          queueId,
          file,
          pages,
          source: parsed.source,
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
          pages: null,
          source: 'santander_card',
          suggestedName: file.name,
          parsed: null,
          error:
            err instanceof Error
              ? err.message
              : 'Não foi possível ler este PDF automaticamente.',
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

  const handleChangeQueueSource = (queueId: string, nextSource: TransactionSource) => {
    setQueue((prev) =>
      prev.map((item) => {
        if (item.queueId !== queueId) return item;
        if (!item.pages) {
          return { ...item, source: nextSource };
        }
        try {
          const reparsed = parsePdfPages(item.pages, nextSource);
          return {
            ...item,
            source: nextSource,
            parsed: reparsed,
            suggestedName: buildSuggestedFileName(
              nextSource,
              reparsed.referenceYear,
              reparsed.referenceMonth,
            ),
            error: null,
          };
        } catch (err) {
          return {
            ...item,
            source: nextSource,
            parsed: null,
            error: err instanceof Error ? err.message : 'Erro ao reprocessar PDF.',
          };
        }
      }),
    );
  };

  const handleChangeQueueName = (queueId: string, suggestedName: string) => {
    setQueue((prev) =>
      prev.map((item) => (item.queueId === queueId ? { ...item, suggestedName } : item)),
    );
  };

  const handleRemoveQueueItem = (queueId: string) => {
    setQueue((prev) => prev.filter((item) => item.queueId !== queueId));
  };

  const handleUploadAll = async () => {
    const pending = queue.filter((item) => item.parsed && !item.uploaded);
    if (pending.length === 0) return;

    let okCount = 0;
    for (const item of pending) {
      if (!item.parsed) continue;
      setQueue((prev) =>
        prev.map((q) => (q.queueId === item.queueId ? { ...q, uploading: true, error: null } : q)),
      );
      try {
        const finalName = item.suggestedName.trim().toLowerCase().endsWith('.pdf')
          ? item.suggestedName.trim()
          : `${item.suggestedName.trim()}.pdf`;
        await uploadPdfToDrive(finalName, item.file, item.parsed);
        okCount += 1;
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
                  error: err instanceof Error ? err.message : 'Falha ao enviar PDF.',
                }
              : q,
          ),
        );
      }
    }

    if (okCount > 0) {
      setQueueMessage(
        isDevPreview
          ? `${okCount} PDF(s) importado(s) localmente no cache do navegador (Modo DEV).`
          : `${okCount} PDF(s) enviado(s) para o Google Drive e importado(s) com sucesso!`,
      );
    }
  };

  const handleQuickCreateRuleFromTx = (tx: Transaction) => {
    const pattern = suggestMerchantPattern(tx.description);
    if (!pattern) return;
    addCategoryRule({
      pattern,
      matchType: 'contains',
      category: tx.category,
      priority: 88,
      enabled: true,
    });
    setRecentRuleTip(`Regra memorizada: "${pattern}" → ${tx.category}`);
    window.setTimeout(() => setRecentRuleTip(null), 3200);
  };

  const handleCreateRuleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!rulePattern.trim() || !ruleCategory.trim()) return;
    addCategoryRule({
      pattern: rulePattern.trim(),
      matchType: ruleMatchType,
      category: ruleCategory.trim(),
      priority: rulePriority,
      enabled: true,
    });
    setRulePattern('');
  };

  const syncPct =
    syncProgress.total > 0 ? Math.round((syncProgress.current / syncProgress.total) * 100) : 0;

  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <span className="glass-pill glass-pill-income" style={{ marginBottom: 12 }}>
            Ativo na v{APP_VERSION}
          </span>
          <h1 className="page-title">Enviar PDF & Sincronização</h1>
          <p className="page-subtitle">
            Lê automaticamente seus extratos do <strong>Bradesco</strong>,{' '}
            <strong>Santander Conta</strong> e <strong>Cartão Santander</strong> direto no seu
            Google Drive, com conferência centavo a centavo.
          </p>
        </div>
      </header>

      <div className="upload-grid">
        {/* Card 1: Status da Sincronização Incremental */}
        <section className="glass-card sync-card" aria-labelledby="sync-status-heading">
          <div className="sync-card-top">
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <h2 id="sync-status-heading" className="section-heading">
                  Google Drive
                </h2>
                <span
                  className={`glass-pill ${
                    syncStatus === 'syncing'
                      ? 'glass-pill-balance'
                      : syncStatus === 'error'
                        ? 'glass-pill-expense'
                        : isDevPreview
                          ? 'glass-pill-warning'
                          : 'glass-pill-income'
                  }`}
                >
                  {isDevPreview
                    ? 'Modo DEV (cache local)'
                    : syncStatus === 'syncing'
                      ? 'Sincronizando...'
                      : syncStatus === 'error'
                        ? 'Atenção'
                        : 'Conectado'}
                </span>
              </div>
              <p className="section-caption" style={{ marginTop: 4 }}>
                Lê apenas PDFs novos ou alterados; os já processados ficam em cache local
                instantâneo.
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
            <div className="sync-stat">
              <span className="sync-stat-label">Bradesco</span>
              <span className="sync-stat-value tabular-nums">{countsBySource.bradesco} PDFs</span>
            </div>
            <div className="sync-stat">
              <span className="sync-stat-label">Santander Conta</span>
              <span className="sync-stat-value tabular-nums">
                {countsBySource.santander_account} PDFs
              </span>
            </div>
            <div className="sync-stat">
              <span className="sync-stat-label">Cartão Santander</span>
              <span className="sync-stat-value tabular-nums">
                {countsBySource.santander_card} PDFs
              </span>
            </div>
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

        {/* Card 2: Dropzone + Prévia Inteligente */}
        <section className="glass-card dropzone-card" aria-labelledby="upload-dropzone-heading">
          <div>
            <h2 id="upload-dropzone-heading" className="section-heading">
              Enviar novos PDFs
            </h2>
            <p className="section-caption">
              Escolha um ou mais PDFs no celular ou computador. O site identifica o banco, confere o
              total contra o PDF e salva na pasta certa do Drive.
            </p>
          </div>

          <input
            ref={fileInputRef}
            id="pdf-file-input"
            type="file"
            accept="application/pdf,.pdf"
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
              Toque para selecionar PDFs ou arraste aqui
            </strong>
            <span className="section-caption">
              Suporta Bradesco Celular, Santander Extrato Consolidado e Fatura Cartão Santander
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
                        <span className="section-caption">Banco / Cartão</span>
                        <select
                          className="glass-input"
                          value={item.source}
                          disabled={item.uploading || item.uploaded}
                          onChange={(e) =>
                            handleChangeQueueSource(
                              item.queueId,
                              e.target.value as TransactionSource,
                            )
                          }
                        >
                          <option value="bradesco">Banco Bradesco</option>
                          <option value="santander_account">Santander Conta</option>
                          <option value="santander_card">Cartão Santander</option>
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
                              ? 'Bateu 100% com o PDF'
                              : 'Conferir totais'}
                          </span>
                        </span>
                        {isDuplicate && !item.uploaded && (
                          <span className="glass-pill glass-pill-warning">
                            <AlertTriangle size={13} />
                            <span>Já existe arquivo com esse nome no Drive</span>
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

        {/* Sub-abas: Transações Lidas | Regras | PDFs no Drive */}
        <nav className="upload-subtabs" aria-label="Visualização dos dados importados">
          <button
            id="upload-tab-transactions"
            type="button"
            className="segmented-btn"
            aria-pressed={activeTab === 'transactions'}
            onClick={() => setActiveTab('transactions')}
          >
            Transações Lidas ({filteredTransactions.length})
          </button>
          <button
            id="upload-tab-rules"
            type="button"
            className="segmented-btn"
            aria-pressed={activeTab === 'rules'}
            onClick={() => setActiveTab('rules')}
          >
            Regras de Categorização ({categoryRules.length})
          </button>
          <button
            id="upload-tab-files"
            type="button"
            className="segmented-btn"
            aria-pressed={activeTab === 'files'}
            onClick={() => setActiveTab('files')}
          >
            PDFs no Drive ({pdfFileCount}
            {legacyFileCount > 0 ? ` + ${legacyFileCount} hist.` : ''})
          </button>
          <button
            id="upload-tab-audit"
            type="button"
            className="segmented-btn"
            aria-pressed={activeTab === 'audit'}
            onClick={() => setActiveTab('audit')}
          >
            Auditoria
            {auditPendingCount > 0 ? ` (${auditPendingCount})` : ''}
          </button>
        </nav>

        {/* Painel 1: Transações Lidas */}
        {activeTab === 'transactions' && (
          <section className="glass-card upload-panel" aria-label="Transações lidas">
            <div className="tx-filters">
              <div style={{ position: 'relative' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-tertiary)',
                  }}
                />
                <input
                  id="tx-search-input"
                  type="search"
                  className="glass-input"
                  style={{ paddingLeft: 34 }}
                  placeholder="Buscar estabelecimento, categoria ou PDF..."
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                />
              </div>

              <select
                id="tx-filter-source"
                className="glass-input"
                aria-label="Filtrar por banco"
                value={txSourceFilter}
                onChange={(e) => setTxSourceFilter(e.target.value as 'all' | TransactionSource)}
              >
                <option value="all">Todos os bancos</option>
                <option value="bradesco">Banco Bradesco</option>
                <option value="santander_account">Santander Conta</option>
                <option value="santander_card">Cartão Santander</option>
              </select>

              <select
                id="tx-filter-category"
                className="glass-input"
                aria-label="Filtrar por categoria"
                value={txCategoryFilter}
                onChange={(e) => setTxCategoryFilter(e.target.value)}
              >
                <option value="all">Todas as categorias</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                id="tx-toggle-ignored"
                type="button"
                className="glass-button"
                aria-pressed={showIgnored}
                onClick={() => setShowIgnored((prev) => !prev)}
              >
                {showIgnored ? <Eye size={14} /> : <EyeOff size={14} />}
                <span>{showIgnored ? 'Ocultar ignorados' : 'Mostrar ignorados'}</span>
              </button>
            </div>

            {recentRuleTip && (
              <div className="glass-pill glass-pill-income" style={{ alignSelf: 'flex-start' }}>
                <CheckCircle2 size={14} />
                <span>{recentRuleTip}</span>
              </div>
            )}

            {filteredTransactions.length === 0 ? (
              <div className="empty-state">
                {transactions.length === 0
                  ? 'Nenhuma transação em cache ainda. Clique em "Sincronizar Drive" (no site real) ou envie PDFs acima para começar.'
                  : 'Nenhuma transação corresponde aos filtros atuais.'}
              </div>
            ) : (
              <div className="tx-table-wrap">
                <table className="tx-table">
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Descrição</th>
                      <th>Categoria</th>
                      <th style={{ textAlign: 'right' }}>Valor</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransactions.slice(0, 150).map((tx) => (
                      <tr key={tx.id} className={tx.isIgnored ? 'tx-row-ignored' : ''}>
                        <td className="tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                          {formatDatePt(tx.date)}
                        </td>
                        <td>
                          <div className="tx-desc" title={tx.description}>
                            {tx.description}
                          </div>
                          <div className="tx-submeta">
                            <span>{SOURCE_LABELS[tx.source]}</span>
                            {tx.billingMonth && (
                              <span>· Fatura/Ref {formatBillingMonthLabel(tx.billingMonth)}</span>
                            )}
                            {tx.installment && (
                              <span className="glass-pill glass-pill-balance" style={{ padding: '1px 7px', fontSize: '0.68rem' }}>
                                {String(tx.installment.current).padStart(2, '0')}/
                                {String(tx.installment.total).padStart(2, '0')}
                              </span>
                            )}
                            {tx.isIgnored && <span>· Ignorada</span>}
                          </div>
                        </td>
                        <td>
                          <div className="tx-cat-cell">
                            <select
                              className="glass-input tx-cat-select"
                              aria-label={`Categoria de ${tx.description}`}
                              value={tx.category}
                              onChange={(e) => setTransactionCategory(tx.id, e.target.value)}
                            >
                              {availableCategories.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                            {tx.categorySource === 'manual' && (
                              <button
                                type="button"
                                className="glass-icon-btn"
                                title="Memorizar regra para este estabelecimento"
                                aria-label="Memorizar regra para este estabelecimento"
                                onClick={() => handleQuickCreateRuleFromTx(tx)}
                              >
                                <BookmarkPlus size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                        <td
                          className={`tx-amount tabular-nums privacy-value ${
                            tx.type === 'income' ? 'tx-amount-income' : 'tx-amount-expense'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {currencyFmt.format(tx.amount)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="glass-icon-btn"
                            title={tx.isIgnored ? 'Voltar a contabilizar' : 'Ignorar transação'}
                            aria-label={
                              tx.isIgnored ? 'Voltar a contabilizar' : 'Ignorar transação'
                            }
                            onClick={() => setTransactionIgnored(tx.id, !tx.isIgnored)}
                          >
                            {tx.isIgnored ? <Eye size={15} /> : <EyeOff size={15} />}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Painel 2: Regras de Categorização */}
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
                    <span className="rule-pattern">"{rule.pattern}"</span>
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

        {activeTab === 'audit' && <AuditPanel />}

        {/* Painel 3: PDFs no Drive & Histórico Legado */}
        {activeTab === 'files' && (
          <section className="glass-card upload-panel" aria-label="Arquivos sincronizados">
            {pdfFiles.length === 0 && legacyFiles.length === 0 ? (
              <div className="empty-state">
                Nenhum arquivo listado ainda. Clique em <strong>Sincronizar Drive</strong> para ler
                suas 3 pastas existentes e a planilha de histórico legado no Google Drive.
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
                              {SOURCE_LABELS[file.source]} · {file.transactions.length} registros
                              (PDFs têm prioridade)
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

                {(['bradesco', 'santander_account', 'santander_card'] as TransactionSource[]).map(
                  (sourceKey) => {
                    const files = pdfFiles
                      .filter((f) => f.source === sourceKey)
                      .sort((a, b) => b.billingMonth.localeCompare(a.billingMonth));
                    return (
                      <div key={sourceKey} className="pdf-group">
                        <h3 className="section-heading">
                          {SOURCE_LABELS[sourceKey]} ({files.length})
                        </h3>
                        {files.length === 0 ? (
                          <span className="section-caption">Nenhum PDF neste grupo.</span>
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
                  },
                )}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
