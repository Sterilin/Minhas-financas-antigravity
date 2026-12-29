import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { HelpTip } from '@/components/ui/HelpTip';
import {
  ASSET_CLASS_META,
  ASSET_CLASS_ORDER,
  LIQUIDITY_LABELS,
  PORTFOLIO_BUCKET_LABELS,
} from '@/services/analytics/portfolioStats';
import type { PortfolioAssetUpsertInput } from '@/state/FinanceDataContext';
import type {
  AssetClassId,
  AssetLiquidity,
  PortfolioAsset,
  PortfolioBucketId,
} from '@/types/schemas';

interface PortfolioAssetModalProps {
  isOpen: boolean;
  editingAsset: PortfolioAsset | null;
  onClose: () => void;
  onSave: (input: PortfolioAssetUpsertInput) => void;
}

const BUCKET_OPTIONS: PortfolioBucketId[] = ['reserve', 'housing', 'long_term'];
const LIQUIDITY_OPTIONS: AssetLiquidity[] = ['d0', 'd1', 'd30', 'maturity'];

export function PortfolioAssetModal({
  isOpen,
  editingAsset,
  onClose,
  onSave,
}: PortfolioAssetModalProps) {
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [assetClass, setAssetClass] = useState<AssetClassId>('rf_pos');
  const [bucket, setBucket] = useState<PortfolioBucketId>('housing');
  const [liquidity, setLiquidity] = useState<AssetLiquidity>('d1');
  const [maturityDate, setMaturityDate] = useState('');
  const [investedAmount, setInvestedAmount] = useState('');
  const [currentValue, setCurrentValue] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setName(editingAsset?.name ?? '');
    setInstitution(editingAsset?.institution ?? '');
    setAssetClass(editingAsset?.assetClass ?? 'rf_pos');
    setBucket(editingAsset?.bucket ?? 'housing');
    setLiquidity(editingAsset?.liquidity ?? 'd1');
    setMaturityDate(editingAsset?.maturityDate ?? '');
    setInvestedAmount(
      editingAsset ? String(editingAsset.investedAmount) : '',
    );
    setCurrentValue(
      editingAsset ? String(editingAsset.currentValue) : '',
    );
    setNotes(editingAsset?.notes ?? '');
    setErrorMsg(null);
  }, [isOpen, editingAsset]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setErrorMsg('Informe o nome do ativo ou posição.');
      return;
    }
    const inv = Number(investedAmount || 0);
    const cur = currentValue === '' ? inv : Number(currentValue);
    if (!Number.isFinite(inv) || inv < 0 || !Number.isFinite(cur) || cur < 0) {
      setErrorMsg('Os valores devem ser números iguais ou maiores que zero.');
      return;
    }

    onSave({
      id: editingAsset?.id,
      name: cleanName,
      institution: institution.trim() || 'Corretora',
      assetClass,
      bucket,
      liquidity,
      maturityDate: maturityDate.trim() || undefined,
      investedAmount: inv,
      currentValue: cur,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return createPortal(
    <div
      className="goal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portfolio-asset-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-card goal-modal-panel">
        <div className="goal-modal-head">
          <h2 id="portfolio-asset-modal-title" className="section-heading">
            {editingAsset ? 'Editar Posição' : 'Nova Posição na Carteira'}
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

        <form className="goal-form" onSubmit={handleSubmit}>
          <div className="goal-form-row">
            <div className="goal-form-field">
              <label htmlFor="asset-name-input" className="goal-field-label">
                Nome do ativo
              </label>
              <input
                id="asset-name-input"
                type="text"
                className="glass-input"
                placeholder="Ex.: Tesouro Selic 2029, CDB 105% CDI..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="goal-form-field">
              <label htmlFor="asset-institution-input" className="goal-field-label">
                Instituição / Corretora
              </label>
              <input
                id="asset-institution-input"
                type="text"
                className="glass-input"
                placeholder="Ex.: Corretora, Banco..."
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
              />
            </div>
          </div>

          <div className="goal-form-row">
            <div className="goal-form-field">
              <label htmlFor="asset-class-select" className="goal-field-label">
                Classe de ativo
              </label>
              <select
                id="asset-class-select"
                className="glass-input"
                value={assetClass}
                onChange={(e) => setAssetClass(e.target.value as AssetClassId)}
              >
                {ASSET_CLASS_ORDER.map((cls) => (
                  <option key={cls} value={cls}>
                    {ASSET_CLASS_META[cls].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="goal-form-field">
              <label htmlFor="asset-bucket-select" className="goal-field-label">
                Balde / Objetivo
              </label>
              <select
                id="asset-bucket-select"
                className="glass-input"
                value={bucket}
                onChange={(e) => setBucket(e.target.value as PortfolioBucketId)}
              >
                {BUCKET_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {PORTFOLIO_BUCKET_LABELS[b]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="goal-form-row">
            <div className="goal-form-field">
              <div className="title-with-help">
                <label htmlFor="asset-liquidity-select" className="goal-field-label">
                  Liquidez
                </label>
                <HelpTip label="Liquidez">
                  Apenas ativos com liquidez <strong>D+0</strong> entram no cálculo de cobertura da
                  Reserva de Emergência (Runway).
                </HelpTip>
              </div>
              <select
                id="asset-liquidity-select"
                className="glass-input"
                value={liquidity}
                onChange={(e) => setLiquidity(e.target.value as AssetLiquidity)}
              >
                {LIQUIDITY_OPTIONS.map((liq) => (
                  <option key={liq} value={liq}>
                    {LIQUIDITY_LABELS[liq]}
                  </option>
                ))}
              </select>
            </div>

            <div className="goal-form-field">
              <label htmlFor="asset-maturity-input" className="goal-field-label">
                Data de vencimento (opcional)
              </label>
              <input
                id="asset-maturity-input"
                type="date"
                className="glass-input"
                value={maturityDate}
                onChange={(e) => setMaturityDate(e.target.value)}
              />
            </div>
          </div>

          <div className="goal-form-row">
            <div className="goal-form-field">
              <label htmlFor="asset-invested-input" className="goal-field-label">
                Valor aportado (R$)
              </label>
              <input
                id="asset-invested-input"
                type="number"
                min="0"
                step="0.01"
                className="glass-input tabular-nums"
                placeholder="10000"
                value={investedAmount}
                onChange={(e) => setInvestedAmount(e.target.value)}
                required
              />
            </div>

            <div className="goal-form-field">
              <label htmlFor="asset-current-input" className="goal-field-label">
                Valor atual (R$)
              </label>
              <input
                id="asset-current-input"
                type="number"
                min="0"
                step="0.01"
                className="glass-input tabular-nums"
                placeholder="10850"
                value={currentValue}
                onChange={(e) => setCurrentValue(e.target.value)}
              />
            </div>
          </div>

          <div className="goal-form-field">
            <label htmlFor="asset-notes-input" className="goal-field-label">
              Observações (opcional)
            </label>
            <textarea
              id="asset-notes-input"
              rows={2}
              className="glass-input"
              placeholder="Ex.: Liquidez para entrada da casa própria, sem taxa de custódia..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {errorMsg && (
            <div className="sync-error-box" role="alert">
              {errorMsg}
            </div>
          )}

          <div className="goal-modal-foot">
            <button type="button" className="glass-button" onClick={onClose}>
              Cancelar
            </button>
            <button id="btn-save-portfolio-asset" type="submit" className="glass-button-primary">
              {editingAsset ? 'Salvar alterações' : 'Adicionar posição'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
