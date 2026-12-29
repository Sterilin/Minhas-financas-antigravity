import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { ImagePlus, Link2, Smile, Trash2, X } from 'lucide-react';
import { HelpTip } from '@/components/ui/HelpTip';
import { GOAL_ICON_MAP } from '@/features/goals/GoalCoverImage';
import { PORTFOLIO_BUCKET_LABELS } from '@/services/analytics/portfolioStats';
import type { RunwayAccountBalance } from '@/services/analytics/goalStats';
import { GOAL_ICON_OPTIONS } from '@/services/goals/goalImages';
import type { GoalUpsertInput } from '@/state/FinanceDataContext';
import type {
  FinancialGoal,
  GoalAllocationMode,
  GoalPriority,
  PortfolioBucketId,
} from '@/types/schemas';

type CoverTab = 'upload' | 'url' | 'icon';

interface GoalFormModalProps {
  isOpen: boolean;
  editingGoal: FinancialGoal | null;
  prefill?: Partial<GoalUpsertInput> | null;
  realBalance: number;
  surplusAboveRunway?: number;
  accountBalances?: RunwayAccountBalance[];
  portfolioBucketTotals?: Record<PortfolioBucketId, number>;
  onClose: () => void;
  onSave: (
    input: GoalUpsertInput,
    newImageFile: File | null,
    removeImage: boolean,
  ) => Promise<void>;
}

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function GoalFormModal({
  isOpen,
  editingGoal,
  prefill,
  realBalance,
  surplusAboveRunway = 0,
  accountBalances = [],
  portfolioBucketTotals,
  onClose,
  onSave,
}: GoalFormModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('0');
  const [monthlyContribution, setMonthlyContribution] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [annualYieldPct, setAnnualYieldPct] = useState('');
  const [priority, setPriority] = useState<GoalPriority>('media');
  const [allocationMode, setAllocationMode] = useState<GoalAllocationMode>('manual');
  const [linkedAccountId, setLinkedAccountId] = useState('');
  const [linkedBucket, setLinkedBucket] = useState<PortfolioBucketId>('housing');
  const [notes, setNotes] = useState('');

  const [coverTab, setCoverTab] = useState<CoverTab>('icon');
  const [icon, setIcon] = useState('target');
  const [imageUrl, setImageUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingDriveImage, setRemoveExistingDriveImage] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const base = editingGoal ?? prefill;
    setTitle(base?.title ?? '');
    setTargetAmount(base?.targetAmount !== undefined ? String(base.targetAmount) : '');
    setCurrentAmount(base?.currentAmount !== undefined ? String(base.currentAmount) : '0');
    setMonthlyContribution(
      base?.monthlyContribution !== undefined ? String(base.monthlyContribution) : '',
    );
    setTargetDate(base?.targetDate ?? '');
    setAnnualYieldPct(base?.annualYieldPct !== undefined ? String(base.annualYieldPct) : '');
    setPriority(base?.priority ?? 'media');
    const resolvedMode: GoalAllocationMode =
      base?.allocationMode ?? (base?.trackRealBalance ? 'runway_surplus' : 'manual');
    setAllocationMode(resolvedMode);
    setLinkedAccountId(base?.linkedAccountId ?? accountBalances[0]?.accountId ?? '');
    setLinkedBucket(base?.linkedBucket ?? 'housing');
    setNotes(base?.notes ?? '');
    setIcon(base?.icon ?? 'target');
    setImageUrl(base?.imageUrl ?? '');
    setSelectedFile(null);
    setRemoveExistingDriveImage(false);
    setErrorMsg(null);
    setSubmitting(false);

    if (editingGoal?.imageDriveFileId) {
      setCoverTab('upload');
    } else if (base?.imageUrl) {
      setCoverTab('url');
    } else {
      setCoverTab('icon');
    }
  }, [isOpen, editingGoal, prefill, accountBalances]);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Escolha um arquivo de imagem válido (JPG, PNG ou WebP).');
      return;
    }
    setErrorMsg(null);
    setSelectedFile(file);
    setRemoveExistingDriveImage(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const targetVal = Number(targetAmount);
    const currentVal = Number(currentAmount || 0);

    if (!cleanTitle) {
      setErrorMsg('Informe um nome para a meta.');
      return;
    }
    if (!Number.isFinite(targetVal) || targetVal <= 0) {
      setErrorMsg('O valor total da meta deve ser maior que zero.');
      return;
    }
    if (allocationMode === 'manual' && (!Number.isFinite(currentVal) || currentVal < 0)) {
      setErrorMsg('O valor já acumulado não pode ser negativo.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      await onSave(
        {
          id: editingGoal?.id,
          title: cleanTitle,
          targetAmount: targetVal,
          currentAmount: allocationMode === 'manual' ? currentVal : 0,
          monthlyContribution: monthlyContribution ? Number(monthlyContribution) : undefined,
          targetDate: targetDate || undefined,
          annualYieldPct: annualYieldPct ? Number(annualYieldPct) : undefined,
          priority,
          icon,
          trackRealBalance: allocationMode === 'runway_surplus',
          allocationMode,
          linkedAccountId: allocationMode === 'account' ? linkedAccountId || undefined : undefined,
          linkedBucket: allocationMode === 'portfolio_bucket' ? linkedBucket : undefined,
          notes: notes.trim() || undefined,
          imageUrl: coverTab === 'url' ? imageUrl.trim() || undefined : undefined,
          imageDriveFileId:
            coverTab === 'upload' && !removeExistingDriveImage
              ? editingGoal?.imageDriveFileId
              : undefined,
        },
        coverTab === 'upload' ? selectedFile : null,
        removeExistingDriveImage || (coverTab !== 'upload' && Boolean(editingGoal?.imageDriveFileId)),
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Falha ao salvar a meta.');
    } finally {
      setSubmitting(false);
    }
  };

  if (typeof document === 'undefined') return null;

  const selectedAccountBal =
    accountBalances.find((a) => a.accountId === linkedAccountId)?.balance ?? 0;
  const selectedBucketBal = portfolioBucketTotals?.[linkedBucket] ?? 0;

  return createPortal(
    <div
      className="goal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-card goal-modal-panel">
        <div className="goal-modal-head">
          <h2 id="goal-modal-title" className="section-heading">
            {editingGoal ? 'Editar Meta' : 'Nova Meta Financeira'}
          </h2>
          <button
            type="button"
            className="glass-icon-btn"
            aria-label="Fechar modal"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <form className="goal-form" onSubmit={(e) => void handleSubmit(e)}>
          <div className="goal-form-field">
            <label htmlFor="goal-title-input" className="goal-field-label">
              Título da meta
            </label>
            <input
              id="goal-title-input"
              type="text"
              className="glass-input"
              placeholder="Ex.: Reserva de Emergência, Viagem, Casa Própria..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>

          <div className="goal-form-field">
            <span className="goal-field-label title-with-help">
              <span>Origem do valor</span>
              <HelpTip label="Origem do valor">
                <p>
                  <strong>Balde Manual:</strong> você controla manualmente o valor separado.
                </p>
                <p>
                  <strong>Conta Específica:</strong> espelha o saldo da conta escolhida (dividido se
                  mais de uma meta usar a mesma conta).
                </p>
                <p>
                  <strong>Excedente Runway:</strong> usa apenas o que excede o piso da sua Reserva
                  de Emergência.
                </p>
                <p>
                  <strong>Balde da Carteira:</strong> espelha um balde da sua Carteira sem descontar
                  do caixa bancário.
                </p>
              </HelpTip>
            </span>
            <div className="goals-segmented" role="group" aria-label="Modo de alocação da meta" style={{ flexWrap: 'wrap' }}>
              <button
                id="goal-alloc-manual"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={allocationMode === 'manual'}
                onClick={() => setAllocationMode('manual')}
              >
                Balde Manual
              </button>
              <button
                id="goal-alloc-account"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={allocationMode === 'account'}
                onClick={() => setAllocationMode('account')}
              >
                Conta Específica
              </button>
              <button
                id="goal-alloc-surplus"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={allocationMode === 'runway_surplus'}
                onClick={() => setAllocationMode('runway_surplus')}
              >
                Excedente Runway
              </button>
              <button
                id="goal-alloc-bucket"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={allocationMode === 'portfolio_bucket'}
                onClick={() => setAllocationMode('portfolio_bucket')}
              >
                Balde da Carteira
              </button>
            </div>
            {allocationMode !== 'manual' && (
              <span className="section-caption">
                {allocationMode === 'account' &&
                  `Saldo atual da conta: ${currencyFmt.format(Math.max(0, selectedAccountBal))}.`}
                {allocationMode === 'runway_surplus' &&
                  `Excedente acima do piso: ${currencyFmt.format(Math.max(0, surplusAboveRunway))} (Saldo Real: ${currencyFmt.format(Math.max(0, realBalance))}).`}
                {allocationMode === 'portfolio_bucket' &&
                  `Saldo do balde selecionado: ${currencyFmt.format(Math.max(0, selectedBucketBal))}.`}
              </span>
            )}
          </div>

          {allocationMode === 'account' && (
            <div className="goal-form-field">
              <label htmlFor="goal-linked-account-select" className="goal-field-label">
                Conta vinculada
              </label>
              <select
                id="goal-linked-account-select"
                className="glass-input"
                value={linkedAccountId}
                onChange={(e) => setLinkedAccountId(e.target.value)}
              >
                {accountBalances.length === 0 ? (
                  <option value="">Nenhuma conta no Saldo Real</option>
                ) : (
                  accountBalances.map((acc) => (
                    <option key={acc.accountId} value={acc.accountId}>
                      {acc.name} ({currencyFmt.format(acc.balance)})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {allocationMode === 'portfolio_bucket' && (
            <div className="goal-form-field">
              <label htmlFor="goal-linked-bucket-select" className="goal-field-label">
                Balde da Carteira vinculado
              </label>
              <select
                id="goal-linked-bucket-select"
                className="glass-input"
                value={linkedBucket}
                onChange={(e) => setLinkedBucket(e.target.value as PortfolioBucketId)}
              >
                {(['reserve', 'housing', 'long_term'] as PortfolioBucketId[]).map((b) => (
                  <option key={b} value={b}>
                    {PORTFOLIO_BUCKET_LABELS[b]} ({currencyFmt.format(portfolioBucketTotals?.[b] ?? 0)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="goal-form-row">
            <div className="goal-form-field">
              <label htmlFor="goal-target-input" className="goal-field-label">
                Valor alvo (R$)
              </label>
              <input
                id="goal-target-input"
                type="number"
                min="0.01"
                step="0.01"
                className="glass-input tabular-nums"
                placeholder="15000"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                required
              />
            </div>

            <div className="goal-form-field">
              <label htmlFor="goal-current-input" className="goal-field-label">
                Já acumulado (R$)
              </label>
              <input
                id="goal-current-input"
                type="number"
                min="0"
                step="0.01"
                disabled={allocationMode !== 'manual'}
                className="glass-input tabular-nums"
                value={
                  allocationMode === 'manual'
                    ? currentAmount
                    : allocationMode === 'account'
                      ? String(Math.max(0, selectedAccountBal))
                      : allocationMode === 'portfolio_bucket'
                        ? String(Math.max(0, selectedBucketBal))
                        : String(Math.max(0, surplusAboveRunway))
                }
                onChange={(e) => setCurrentAmount(e.target.value)}
              />
            </div>
          </div>

          <div className="goal-form-row">
            <div className="goal-form-field">
              <label htmlFor="goal-monthly-input" className="goal-field-label">
                Aporte mensal (R$)
              </label>
              <input
                id="goal-monthly-input"
                type="number"
                min="0"
                step="0.01"
                className="glass-input tabular-nums"
                placeholder="Ex.: 1000"
                value={monthlyContribution}
                onChange={(e) => setMonthlyContribution(e.target.value)}
              />
            </div>

            <div className="goal-form-field">
              <label htmlFor="goal-yield-input" className="goal-field-label">
                Rendimento est. (% a.a.)
              </label>
              <input
                id="goal-yield-input"
                type="number"
                min="0"
                max="100"
                step="0.1"
                className="glass-input tabular-nums"
                placeholder="Ex.: 10"
                value={annualYieldPct}
                onChange={(e) => setAnnualYieldPct(e.target.value)}
              />
            </div>
          </div>

          <div className="goal-form-row">
            <div className="goal-form-field">
              <label htmlFor="goal-date-input" className="goal-field-label">
                Prazo desejado (opcional)
              </label>
              <input
                id="goal-date-input"
                type="date"
                className="glass-input"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
              />
            </div>

            <div className="goal-form-field">
              <label htmlFor="goal-priority-select" className="goal-field-label">
                Prioridade
              </label>
              <select
                id="goal-priority-select"
                className="glass-input"
                value={priority}
                onChange={(e) => setPriority(e.target.value as GoalPriority)}
              >
                <option value="alta">Alta</option>
                <option value="media">Média</option>
                <option value="baixa">Baixa</option>
              </select>
            </div>
          </div>

          {/* Seletor de Capa (Upload privado no Drive | Link | Ícone) */}
          <div className="goal-form-field">
            <span className="goal-field-label">Imagem ou ícone da meta</span>
            <div className="goals-segmented" role="group" aria-label="Tipo de capa">
              <button
                id="goal-cover-tab-upload"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={coverTab === 'upload'}
                onClick={() => setCoverTab('upload')}
              >
                <ImagePlus size={14} />
                <span>Enviar Foto</span>
              </button>
              <button
                id="goal-cover-tab-url"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={coverTab === 'url'}
                onClick={() => setCoverTab('url')}
              >
                <Link2 size={14} />
                <span>Link</span>
              </button>
              <button
                id="goal-cover-tab-icon"
                type="button"
                className="goals-segmented-btn"
                aria-pressed={coverTab === 'icon'}
                onClick={() => setCoverTab('icon')}
              >
                <Smile size={14} />
                <span>Ícone</span>
              </button>
            </div>

            {coverTab === 'upload' && (
              <div className="goal-upload-box">
                <input
                  ref={fileInputRef}
                  id="goal-image-file-input"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleFileChange}
                />
                {previewUrl ? (
                  <div className="goal-upload-preview-wrap">
                    <img src={previewUrl} alt="Prévia da foto" className="goal-upload-preview" />
                    <button
                      type="button"
                      className="glass-button"
                      onClick={() => {
                        setSelectedFile(null);
                        setRemoveExistingDriveImage(true);
                      }}
                    >
                      <Trash2 size={14} />
                      <span>Remover foto</span>
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="glass-button"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <ImagePlus size={15} />
                      <span>
                        {editingGoal?.imageDriveFileId && !removeExistingDriveImage
                          ? 'Trocar foto salva'
                          : 'Escolher imagem'}
                      </span>
                    </button>
                    {editingGoal?.imageDriveFileId && !removeExistingDriveImage && (
                      <button
                        type="button"
                        className="glass-button"
                        onClick={() => setRemoveExistingDriveImage(true)}
                      >
                        <Trash2 size={14} />
                        <span>Remover</span>
                      </button>
                    )}
                  </div>
                )}
                <span className="section-caption">
                  Foto salva com privacidade no seu Google Drive.
                </span>
              </div>
            )}

            {coverTab === 'url' && (
              <input
                id="goal-image-url-input"
                type="url"
                className="glass-input"
                placeholder="https://exemplo.com/foto.jpg"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
              />
            )}

            {coverTab === 'icon' && (
              <div className="goal-icon-grid" role="group" aria-label="Escolher ícone">
                {GOAL_ICON_OPTIONS.map((opt) => {
                  const IconComp = GOAL_ICON_MAP[opt.id];
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className="goal-icon-choice"
                      aria-pressed={icon === opt.id}
                      title={opt.label}
                      onClick={() => setIcon(opt.id)}
                    >
                      <IconComp size={18} />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="goal-form-field">
            <label htmlFor="goal-notes-input" className="goal-field-label">
              Observações (opcional)
            </label>
            <textarea
              id="goal-notes-input"
              rows={2}
              className="glass-input"
              placeholder="Detalhes, onde o dinheiro está aplicado, etc."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {errorMsg && (
            <div className="goal-error-box" role="alert">
              {errorMsg}
            </div>
          )}

          <div className="goal-modal-actions">
            <button type="button" className="glass-button" onClick={onClose}>
              Cancelar
            </button>
            <button
              id="btn-save-goal"
              type="submit"
              className="glass-button-primary"
              disabled={submitting}
            >
              {submitting ? 'Salvando...' : editingGoal ? 'Salvar alterações' : 'Criar Meta'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
