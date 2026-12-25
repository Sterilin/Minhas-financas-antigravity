import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArchiveRestore,
  CreditCard,
  Edit3,
  FolderPlus,
  Landmark,
  PiggyBank,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ACCOUNTS_SUBFOLDER_NAME } from '@/config/appConfig';
import {
  ACCOUNT_COLOR_OPTIONS,
  ACCOUNT_KIND_LABELS,
  ACCOUNT_PARSER_LABELS,
  DEFAULT_ACCOUNT_IDS,
  INSTITUTION_PRESETS,
  ensureAccountsFromSettings,
  extractDriveFolderId,
  getAccountDotCssVar,
  sanitizeCardLast4,
  suggestParserForAccount,
} from '@/services/accounts/accountRegistry';
import { findOrCreateSubfolder, findOrCreateSyncFolder } from '@/services/drive/driveClient';
import { useAuth } from '@/state/AuthContext';
import { useSettings } from '@/state/SettingsContext';
import type {
  AccountColorToken,
  AccountKind,
  AccountParserId,
  FinancialAccount,
} from '@/types/schemas';
import './AccountsManager.css';

function renderKindIcon(kind: AccountKind) {
  if (kind === 'credit_card') return <CreditCard size={14} />;
  if (kind === 'investment') return <PiggyBank size={14} />;
  return <Landmark size={14} />;
}

export function AccountsManager() {
  const { settings, saveAccount, toggleArchiveAccount, deleteAccount } = useSettings();
  const { accessToken, isDevPreview } = useAuth();

  const accounts = useMemo(() => ensureAccountsFromSettings(settings), [settings]);
  const [showArchived, setShowArchived] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinancialAccount | null>(null);

  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('Nubank');
  const [customInstitution, setCustomInstitution] = useState('');
  const [kind, setKind] = useState<AccountKind>('credit_card');
  const [parser, setParser] = useState<AccountParserId>('ofx_csv_generic');
  const [driveFolderInput, setDriveFolderInput] = useState('');
  const [includeInRealBalance, setIncludeInRealBalance] = useState(false);
  const [cardLast4, setCardLast4] = useState('');
  const [colorToken, setColorToken] = useState<AccountColorToken>('balance');

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formTip, setFormTip] = useState<string | null>(null);

  const visibleAccounts = showArchived ? accounts : accounts.filter((a) => !a.archived);
  const archivedCount = accounts.filter((a) => a.archived).length;

  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isModalOpen]);

  const openNewModal = () => {
    setEditingAccount(null);
    setName('');
    setInstitution('Nubank');
    setCustomInstitution('');
    setKind('credit_card');
    setParser('ofx_csv_generic');
    setDriveFolderInput('');
    setIncludeInRealBalance(false);
    setCardLast4('');
    setColorToken('warning');
    setFormError(null);
    setFormTip(null);
    setIsModalOpen(true);
  };

  const openEditModal = (acc: FinancialAccount) => {
    setEditingAccount(acc);
    setName(acc.name);
    const isPreset = (INSTITUTION_PRESETS as readonly string[]).includes(acc.institution);
    setInstitution(isPreset ? acc.institution : 'Outra');
    setCustomInstitution(isPreset ? '' : acc.institution);
    setKind(acc.kind);
    setParser(acc.parser);
    setDriveFolderInput(acc.driveFolderId ?? '');
    setIncludeInRealBalance(acc.includeInRealBalance);
    setCardLast4(acc.cardLast4 ?? '');
    setColorToken(acc.colorToken ?? 'balance');
    setFormError(null);
    setFormTip(null);
    setIsModalOpen(true);
  };

  const handleKindOrInstitutionChange = (nextInst: string, nextKind: AccountKind) => {
    setInstitution(nextInst);
    setKind(nextKind);
    if (nextKind === 'credit_card') setIncludeInRealBalance(false);
    if (!editingAccount) {
      const resolvedInst = nextInst === 'Outra' ? customInstitution : nextInst;
      setParser(suggestParserForAccount(resolvedInst, nextKind));
    }
  };

  const handleCreateDriveFolder = async () => {
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Informe um apelido para a conta antes de criar a pasta no Drive.');
      return;
    }
    if (isDevPreview || !accessToken) {
      setFormTip(
        'No modo local DEV não criamos pastas reais no Drive. No site publicado (Login Google), este botão cria automaticamente a subpasta privada.',
      );
      return;
    }

    setCreatingFolder(true);
    setFormError(null);
    try {
      const rootSyncId = await findOrCreateSyncFolder(accessToken, settings.syncFolderName);
      const accountsRootId = await findOrCreateSubfolder(
        accessToken,
        rootSyncId,
        ACCOUNTS_SUBFOLDER_NAME,
      );
      const newFolderId = await findOrCreateSubfolder(accessToken, accountsRootId, cleanName);
      setDriveFolderInput(newFolderId);
      setFormTip(`Pasta "${ACCOUNTS_SUBFOLDER_NAME}/${cleanName}" pronta no seu Google Drive!`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Falha ao criar pasta no Drive.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const finalInstitution =
      institution === 'Outra' ? customInstitution.trim() || 'Banco' : institution;

    if (!cleanName) {
      setFormError('Informe um nome/apelido para a conta ou cartão.');
      return;
    }

    const rawLast4 = cardLast4.trim();
    if (kind === 'credit_card' && rawLast4 && !sanitizeCardLast4(rawLast4)) {
      setFormError(
        'Por segurança, informe exatamente os 4 últimos dígitos numéricos do cartão (ou deixe em branco). Nunca digite o número completo ou CVV.',
      );
      return;
    }

    const rawDrive = driveFolderInput.trim();
    const extractedFolderId = rawDrive ? extractDriveFolderId(rawDrive) : '';
    if (rawDrive && !extractedFolderId) {
      setFormError('Link ou ID da pasta do Google Drive inválido.');
      return;
    }

    const id =
      editingAccount?.id ??
      `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    saveAccount({
      id,
      name: cleanName,
      institution: finalInstitution,
      kind,
      parser,
      driveFolderId: extractedFolderId || undefined,
      includeInRealBalance: kind === 'credit_card' ? false : includeInRealBalance,
      cardLast4: kind === 'credit_card' ? sanitizeCardLast4(rawLast4) : undefined,
      archived: editingAccount?.archived ?? false,
      colorToken,
      createdAt: editingAccount?.createdAt,
    });

    setIsModalOpen(false);
    setEditingAccount(null);
  };

  return (
    <section
      id="settings-accounts-section"
      className="glass-card settings-card settings-card-full"
      aria-labelledby="settings-accounts-title"
    >
      <div className="settings-card-head">
        <div>
          <h2 id="settings-accounts-title" className="section-heading">
            Contas &amp; Cartões ({accounts.filter((a) => !a.archived).length} ativos)
          </h2>
          <p className="section-caption">
            Gerencie suas contas correntes, investimentos e cartões de crédito. Adicione novos
            bancos (via OFX/CSV) ou mais cartões do mesmo banco (pasta própria ou mesmo PDF por
            final <code>cardLast4</code>).
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {archivedCount > 0 && (
            <button
              id="btn-toggle-archived-accounts"
              type="button"
              className="glass-button"
              aria-pressed={showArchived}
              onClick={() => setShowArchived((prev) => !prev)}
            >
              <span>
                {showArchived ? 'Ocultar arquivadas' : `Arquivadas (${archivedCount})`}
              </span>
            </button>
          )}
          <button
            id="btn-add-account"
            type="button"
            className="glass-button-primary"
            onClick={openNewModal}
          >
            <Plus size={15} />
            <span>Adicionar Conta ou Cartão</span>
          </button>
        </div>
      </div>

      <div className="accounts-list">
        {visibleAccounts.map((acc) => {
          const isBuiltIn = DEFAULT_ACCOUNT_IDS.has(acc.id);
          return (
            <article
              key={acc.id}
              id={`account-card-${acc.id}`}
              className={`account-card ${acc.archived ? 'account-card-archived' : ''}`}
            >
              <div className="account-card-top">
                <div className="account-title-wrap">
                  <span
                    className="account-dot"
                    style={{ backgroundColor: getAccountDotCssVar(acc.colorToken) }}
                    aria-hidden="true"
                  />
                  <div style={{ minWidth: 0 }}>
                    <div className="account-name">
                      {acc.name}
                      {acc.cardLast4 ? ` ••${acc.cardLast4}` : ''}
                    </div>
                    <div className="section-caption">{acc.institution}</div>
                  </div>
                </div>

                <div className="account-card-actions">
                  <button
                    id={`btn-edit-account-${acc.id}`}
                    type="button"
                    className="glass-icon-btn"
                    title="Editar conta"
                    aria-label={`Editar ${acc.name}`}
                    onClick={() => openEditModal(acc)}
                  >
                    <Edit3 size={15} />
                  </button>
                  <button
                    id={`btn-archive-account-${acc.id}`}
                    type="button"
                    className="glass-icon-btn"
                    title={acc.archived ? 'Reativar conta' : 'Arquivar (preserva histórico)'}
                    aria-label={acc.archived ? `Reativar ${acc.name}` : `Arquivar ${acc.name}`}
                    onClick={() => toggleArchiveAccount(acc.id)}
                  >
                    {acc.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                  </button>
                  {!isBuiltIn && (
                    <button
                      id={`btn-delete-account-${acc.id}`}
                      type="button"
                      className="glass-icon-btn"
                      title="Remover conta personalizada"
                      aria-label={`Remover ${acc.name}`}
                      onClick={() => deleteAccount(acc.id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </div>

              <div className="account-meta-pills">
                <span className="glass-pill">
                  {renderKindIcon(acc.kind)}
                  <span>{ACCOUNT_KIND_LABELS[acc.kind]}</span>
                </span>
                <span className="glass-pill">{ACCOUNT_PARSER_LABELS[acc.parser]}</span>
                {acc.kind !== 'credit_card' && (
                  <span
                    className={`glass-pill ${
                      acc.includeInRealBalance ? 'glass-pill-income' : ''
                    }`}
                  >
                    {acc.includeInRealBalance ? 'No Saldo Real' : 'Fora do Saldo Real'}
                  </span>
                )}
                {acc.archived && <span className="glass-pill glass-pill-warning">Arquivada</span>}
              </div>

              <div className="account-folder-line">
                Pasta Drive:{' '}
                <code className="meta-mono">
                  {acc.driveFolderId ? acc.driveFolderId : 'Não configurada (importação manual)'}
                </code>
              </div>
            </article>
          );
        })}
      </div>

      <span className="section-caption" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <ShieldCheck size={14} style={{ flexShrink: 0 }} />
        <span>
          Privacidade garantida: armazenamos apenas apelido, pasta do Drive e os 4 últimos dígitos
          opcionais do cartão — nunca número completo, CVV, agência ou senha bancária.
        </span>
      </span>

      {isModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="account-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false);
          }}
        >
          <div className="glass-card account-modal-panel">
            <div className="account-modal-head">
              <h3 id="account-modal-title" className="section-heading">
                {editingAccount ? 'Editar Conta / Cartão' : 'Adicionar Conta ou Cartão'}
              </h3>
              <button
                type="button"
                className="glass-icon-btn"
                aria-label="Fechar modal de conta"
                onClick={() => setIsModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <form
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              onSubmit={handleSubmit}
            >
              <label className="settings-field">
                <span className="settings-label">Nome / apelido</span>
                <input
                  id="account-name-input"
                  type="text"
                  className="glass-input"
                  maxLength={80}
                  placeholder="Ex.: Cartão Nubank, Itaú Investimentos, Santander Black..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </label>

              <div className="account-form-grid">
                <label className="settings-field">
                  <span className="settings-label">Instituição</span>
                  <select
                    id="account-institution-select"
                    className="glass-input"
                    value={institution}
                    onChange={(e) => handleKindOrInstitutionChange(e.target.value, kind)}
                  >
                    {INSTITUTION_PRESETS.map((inst) => (
                      <option key={inst} value={inst}>
                        {inst}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="settings-field">
                  <span className="settings-label">Tipo</span>
                  <select
                    id="account-kind-select"
                    className="glass-input"
                    value={kind}
                    onChange={(e) =>
                      handleKindOrInstitutionChange(institution, e.target.value as AccountKind)
                    }
                  >
                    <option value="checking">Conta Corrente</option>
                    <option value="credit_card">Cartão de Crédito</option>
                    <option value="investment">Poupança / Investimento</option>
                  </select>
                </label>
              </div>

              {institution === 'Outra' && (
                <label className="settings-field">
                  <span className="settings-label">Qual banco / emissor?</span>
                  <input
                    id="account-custom-institution-input"
                    type="text"
                    className="glass-input"
                    maxLength={60}
                    placeholder="Ex.: Mercado Pago, Sicredi..."
                    value={customInstitution}
                    onChange={(e) => setCustomInstitution(e.target.value)}
                  />
                </label>
              )}

              <div className="account-form-grid">
                <label className="settings-field">
                  <span className="settings-label">Motor de leitura</span>
                  <select
                    id="account-parser-select"
                    className="glass-input"
                    value={parser}
                    onChange={(e) => setParser(e.target.value as AccountParserId)}
                  >
                    {Object.entries(ACCOUNT_PARSER_LABELS).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                {kind === 'credit_card' ? (
                  <label className="settings-field">
                    <span className="settings-label">4 últimos dígitos (opcional)</span>
                    <input
                      id="account-last4-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      placeholder="Ex.: 4953"
                      className="glass-input tabular-nums"
                      value={cardLast4}
                      onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    />
                  </label>
                ) : (
                  <div className="toggle-row" style={{ alignSelf: 'end', marginTop: 0 }}>
                    <div>
                      <div className="settings-label" style={{ fontSize: '0.78rem' }}>
                        Incluir no Saldo Real
                      </div>
                      <div className="settings-help" style={{ fontSize: '0.7rem' }}>
                        Soma no Resumo e Runway.
                      </div>
                    </div>
                    <button
                      id="account-include-balance-switch"
                      type="button"
                      role="switch"
                      aria-checked={includeInRealBalance}
                      aria-label="Incluir no Saldo Real"
                      className="switch-btn"
                      onClick={() => setIncludeInRealBalance((prev) => !prev)}
                    >
                      <span className="switch-thumb" />
                    </button>
                  </div>
                )}
              </div>

              <div className="settings-field">
                <span className="settings-label">Pasta no Google Drive (link completo ou ID)</span>
                <div className="account-drive-row">
                  <input
                    id="account-drive-folder-input"
                    type="text"
                    className="glass-input meta-mono"
                    placeholder="Cole o link da pasta ou o ID (ou crie ao lado)"
                    value={driveFolderInput}
                    onChange={(e) => setDriveFolderInput(e.target.value)}
                  />
                  <button
                    id="btn-create-account-drive-folder"
                    type="button"
                    className="glass-button"
                    disabled={creatingFolder}
                    onClick={() => void handleCreateDriveFolder()}
                  >
                    <FolderPlus size={15} />
                    <span>{creatingFolder ? 'Criando...' : 'Criar pasta'}</span>
                  </button>
                </div>
                <span className="settings-help">
                  Para 2 cartões do mesmo banco no mesmo PDF, você pode usar o mesmo ID de pasta e
                  diferenciar cada cartão pelos 4 últimos dígitos acima.
                </span>
              </div>

              <div className="settings-field">
                <span className="settings-label">Cor indicadora</span>
                <div className="account-color-row" role="group" aria-label="Escolher cor da conta">
                  {ACCOUNT_COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.token}
                      type="button"
                      className="account-color-btn"
                      aria-pressed={colorToken === opt.token}
                      onClick={() => setColorToken(opt.token)}
                    >
                      <span
                        className="account-dot"
                        style={{ backgroundColor: opt.cssVar }}
                        aria-hidden="true"
                      />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {formTip && (
                <div className="glass-pill glass-pill-balance" style={{ borderRadius: 'var(--radius-sm)' }}>
                  <span>{formTip}</span>
                </div>
              )}

              {formError && (
                <div className="sync-error-box" role="alert">
                  {formError}
                </div>
              )}

              <div className="account-modal-actions">
                <button
                  type="button"
                  className="glass-button"
                  onClick={() => setIsModalOpen(false)}
                >
                  Cancelar
                </button>
                <button id="btn-save-account" type="submit" className="glass-button-primary">
                  {editingAccount ? 'Salvar alterações' : 'Adicionar'}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body,
        )}
    </section>
  );
}
