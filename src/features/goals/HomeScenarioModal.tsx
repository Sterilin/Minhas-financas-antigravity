import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { HomeScenarioUpsertInput } from '@/state/FinanceDataContext';
import type {
  ExtraAmortizationMode,
  FinancingSystem,
  HomePurchaseMode,
  HomeScenario,
} from '@/types/schemas';

interface HomeScenarioModalProps {
  isOpen: boolean;
  editingScenario: HomeScenario | null;
  defaultDraft: HomeScenarioUpsertInput;
  onClose: () => void;
  onSave: (input: HomeScenarioUpsertInput) => void;
}

export function HomeScenarioModal({
  isOpen,
  editingScenario,
  defaultDraft,
  onClose,
  onSave,
}: HomeScenarioModalProps) {
  const [name, setName] = useState('');
  const [mode, setMode] = useState<HomePurchaseMode>('ready');
  const [propertyPrice, setPropertyPrice] = useState('480000');
  const [downPaymentPct, setDownPaymentPct] = useState('20');
  const [closingCostsPct, setClosingCostsPct] = useState('4.5');
  const [renovationBudget, setRenovationBudget] = useState('30000');
  const [postPurchaseReserveMonths, setPostPurchaseReserveMonths] = useState('3');
  const [priceIndexAnnualPct, setPriceIndexAnnualPct] = useState('4.5');
  const [constructionMonths, setConstructionMonths] = useState('0');
  const [monthlyContribution, setMonthlyContribution] = useState('2000');
  const [investmentYieldAnnualPct, setInvestmentYieldAnnualPct] = useState('9.5');

  const [useFgtsInDownPayment, setUseFgtsInDownPayment] = useState(true);
  const [fgtsBalance, setFgtsBalance] = useState('0');
  const [fgtsMonthlyDeposit, setFgtsMonthlyDeposit] = useState('600');
  const [useFgtsEvery24Months, setUseFgtsEvery24Months] = useState(true);

  const [preferredSystem, setPreferredSystem] = useState<FinancingSystem>('sac');
  const [financingTermMonths, setFinancingTermMonths] = useState('360');
  const [interestRateAnnualPct, setInterestRateAnnualPct] = useState('10.5');
  const [trAnnualPct, setTrAnnualPct] = useState('1.5');
  const [monthlyInsuranceAndFees, setMonthlyInsuranceAndFees] = useState('160');
  const [extraMonthlyAmortization, setExtraMonthlyAmortization] = useState('0');
  const [extraAmortizationMode, setExtraAmortizationMode] =
    useState<ExtraAmortizationMode>('reduce_term');
  const [monthlyIncomeOverride, setMonthlyIncomeOverride] = useState('');

  const [currentRentMonthly, setCurrentRentMonthly] = useState('2000');
  const [rentIndexAnnualPct, setRentIndexAnnualPct] = useState('4.5');
  const [propertyAppreciationAnnualPct, setPropertyAppreciationAnnualPct] = useState('5.5');
  const [ownerExtraCostsMonthly, setOwnerExtraCostsMonthly] = useState('450');
  const [waitYears, setWaitYears] = useState('2');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const base = editingScenario ?? defaultDraft;
    setName(base.name);
    setMode(base.mode);
    setPropertyPrice(String(base.propertyPrice));
    setDownPaymentPct(String(base.downPaymentPct));
    setClosingCostsPct(String(base.closingCostsPct));
    setRenovationBudget(String(base.renovationBudget));
    setPostPurchaseReserveMonths(String(base.postPurchaseReserveMonths));
    setPriceIndexAnnualPct(String(base.priceIndexAnnualPct));
    setConstructionMonths(String(base.constructionMonths));
    setMonthlyContribution(String(base.monthlyContribution));
    setInvestmentYieldAnnualPct(String(base.investmentYieldAnnualPct));
    setUseFgtsInDownPayment(base.useFgtsInDownPayment);
    setFgtsBalance(String(base.fgtsBalance));
    setFgtsMonthlyDeposit(String(base.fgtsMonthlyDeposit));
    setUseFgtsEvery24Months(base.useFgtsEvery24Months);
    setPreferredSystem(base.preferredSystem);
    setFinancingTermMonths(String(base.financingTermMonths));
    setInterestRateAnnualPct(String(base.interestRateAnnualPct));
    setTrAnnualPct(String(base.trAnnualPct));
    setMonthlyInsuranceAndFees(String(base.monthlyInsuranceAndFees));
    setExtraMonthlyAmortization(String(base.extraMonthlyAmortization));
    setExtraAmortizationMode(base.extraAmortizationMode);
    setMonthlyIncomeOverride(
      base.monthlyIncomeOverride && base.monthlyIncomeOverride > 0
        ? String(base.monthlyIncomeOverride)
        : '',
    );
    setCurrentRentMonthly(String(base.currentRentMonthly));
    setRentIndexAnnualPct(String(base.rentIndexAnnualPct));
    setPropertyAppreciationAnnualPct(String(base.propertyAppreciationAnnualPct));
    setOwnerExtraCostsMonthly(String(base.ownerExtraCostsMonthly));
    setWaitYears(String(base.waitYears));
    setNotes(base.notes ?? '');
    setErrorMsg(null);
  }, [isOpen, editingScenario, defaultDraft]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const price = Number(propertyPrice);
    if (!cleanName) {
      setErrorMsg('Informe um nome para o cenário (ex.: Apto 450k).');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setErrorMsg('O valor do imóvel deve ser maior que zero.');
      return;
    }

    onSave({
      id: editingScenario?.id,
      name: cleanName,
      mode,
      propertyPrice: price,
      downPaymentPct: Math.max(0, Math.min(100, Number(downPaymentPct) || 20)),
      closingCostsPct: Math.max(0, Math.min(30, Number(closingCostsPct) || 4.5)),
      renovationBudget: Math.max(0, Number(renovationBudget) || 0),
      postPurchaseReserveMonths: Math.max(0, Math.min(24, Number(postPurchaseReserveMonths) || 0)),
      useFgtsInDownPayment,
      fgtsBalance: Math.max(0, Number(fgtsBalance) || 0),
      fgtsMonthlyDeposit: Math.max(0, Number(fgtsMonthlyDeposit) || 0),
      useFgtsEvery24Months,
      priceIndexAnnualPct: Math.max(-10, Math.min(40, Number(priceIndexAnnualPct) || 0)),
      constructionMonths:
        mode === 'off_plan' ? Math.max(0, Math.min(120, Math.round(Number(constructionMonths) || 0))) : 0,
      monthlyContribution: Math.max(0, Number(monthlyContribution) || 0),
      investmentYieldAnnualPct: Math.max(0, Math.min(40, Number(investmentYieldAnnualPct) || 0)),
      financingTermMonths: Math.max(12, Math.min(420, Math.round(Number(financingTermMonths) || 360))),
      interestRateAnnualPct: Math.max(0, Math.min(40, Number(interestRateAnnualPct) || 0)),
      trAnnualPct: Math.max(0, Math.min(15, Number(trAnnualPct) || 0)),
      monthlyInsuranceAndFees: Math.max(0, Number(monthlyInsuranceAndFees) || 0),
      extraMonthlyAmortization: Math.max(0, Number(extraMonthlyAmortization) || 0),
      extraAmortizationMode,
      preferredSystem,
      monthlyIncomeOverride:
        monthlyIncomeOverride && Number(monthlyIncomeOverride) > 0
          ? Number(monthlyIncomeOverride)
          : undefined,
      currentRentMonthly: Math.max(0, Number(currentRentMonthly) || 0),
      rentIndexAnnualPct: Math.max(-10, Math.min(40, Number(rentIndexAnnualPct) || 0)),
      propertyAppreciationAnnualPct: Math.max(-10, Math.min(40, Number(propertyAppreciationAnnualPct) || 0)),
      ownerExtraCostsMonthly: Math.max(0, Number(ownerExtraCostsMonthly) || 0),
      waitYears: Math.max(1, Math.min(10, Math.round(Number(waitYears) || 2))),
      linkedGoalId: editingScenario?.linkedGoalId,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return createPortal(
    <div
      className="goal-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="home-scenario-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-card goal-modal-panel" style={{ maxWidth: 680 }}>
        <div className="goal-modal-head">
          <h2 id="home-scenario-modal-title" className="section-heading">
            {editingScenario ? 'Editar Cenário de Imóvel' : 'Novo Cenário da Casa Própria'}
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
            <label className="goal-form-field" htmlFor="hs-name">
              <span className="goal-field-label">Nome do cenário</span>
              <input
                id="hs-name"
                type="text"
                className="glass-input"
                placeholder="Ex.: Apto 480k (Pronto)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </label>
            <label className="goal-form-field" htmlFor="hs-mode">
              <span className="goal-field-label">Tipo de compra</span>
              <select
                id="hs-mode"
                className="glass-input"
                value={mode}
                onChange={(e) => setMode(e.target.value as HomePurchaseMode)}
              >
                <option value="ready">Imóvel Pronto / Usado (IPCA)</option>
                <option value="off_plan">Imóvel na Planta (INCC)</option>
              </select>
            </label>
          </div>

          <span className="home-modal-section-title">1. Imóvel &amp; Meta em 4 Fases</span>
          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-price">
              <span className="goal-field-label">Valor do imóvel (R$)</span>
              <input id="hs-price" type="number" min="1" step="1000" className="glass-input tabular-nums" value={propertyPrice} onChange={(e) => setPropertyPrice(e.target.value)} required />
            </label>
            <label className="goal-form-field" htmlFor="hs-down-pct">
              <span className="goal-field-label">Entrada (%)</span>
              <input id="hs-down-pct" type="number" min="0" max="100" step="0.5" className="glass-input tabular-nums" value={downPaymentPct} onChange={(e) => setDownPaymentPct(e.target.value)} />
            </label>
          </div>

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-closing-pct">
              <span className="goal-field-label">ITBI + Escritura + Registro (%)</span>
              <input id="hs-closing-pct" type="number" min="0" max="30" step="0.1" className="glass-input tabular-nums" value={closingCostsPct} onChange={(e) => setClosingCostsPct(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-renovation">
              <span className="goal-field-label">Reforma / Mobília (R$)</span>
              <input id="hs-renovation" type="number" min="0" step="500" className="glass-input tabular-nums" value={renovationBudget} onChange={(e) => setRenovationBudget(e.target.value)} />
            </label>
          </div>

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-reserve-m">
              <span className="goal-field-label">Reserva Pós-Compra (meses)</span>
              <input id="hs-reserve-m" type="number" min="0" max="24" step="1" className="glass-input tabular-nums" value={postPurchaseReserveMonths} onChange={(e) => setPostPurchaseReserveMonths(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-index">
              <span className="goal-field-label">Reajuste {mode === 'off_plan' ? 'INCC' : 'IPCA'} (% a.a.)</span>
              <input id="hs-index" type="number" min="-10" max="40" step="0.1" className="glass-input tabular-nums" value={priceIndexAnnualPct} onChange={(e) => setPriceIndexAnnualPct(e.target.value)} />
            </label>
          </div>

          {mode === 'off_plan' && (
            <label className="goal-form-field" htmlFor="hs-construction">
              <span className="goal-field-label">Meses até entrega das chaves (INCC de obra)</span>
              <input id="hs-construction" type="number" min="0" max="120" step="1" className="glass-input tabular-nums" value={constructionMonths} onChange={(e) => setConstructionMonths(e.target.value)} />
            </label>
          )}

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-contrib">
              <span className="goal-field-label">Aporte mensal p/ Casa (R$)</span>
              <input id="hs-contrib" type="number" min="0" step="50" className="glass-input tabular-nums" value={monthlyContribution} onChange={(e) => setMonthlyContribution(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-yield">
              <span className="goal-field-label">Rendimento líquido carteira (% a.a.)</span>
              <input id="hs-yield" type="number" min="0" max="40" step="0.1" className="glass-input tabular-nums" value={investmentYieldAnnualPct} onChange={(e) => setInvestmentYieldAnnualPct(e.target.value)} />
            </label>
          </div>

          <span className="home-modal-section-title">2. FGTS &amp; Financiamento (SAC × PRICE)</span>
          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-fgts">
              <span className="goal-field-label">Saldo FGTS atual (R$)</span>
              <input id="hs-fgts" type="number" min="0" step="500" className="glass-input tabular-nums" value={fgtsBalance} onChange={(e) => setFgtsBalance(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-fgts-dep">
              <span className="goal-field-label">Depósito FGTS mensal (R$)</span>
              <input id="hs-fgts-dep" type="number" min="0" step="50" className="glass-input tabular-nums" value={fgtsMonthlyDeposit} onChange={(e) => setFgtsMonthlyDeposit(e.target.value)} />
            </label>
          </div>

          <div className="goal-form-row">
            <label className="home-checkbox-row">
              <input type="checkbox" checked={useFgtsInDownPayment} onChange={(e) => setUseFgtsInDownPayment(e.target.checked)} />
              <span>Usar FGTS para abater Entrada primeiro</span>
            </label>
            <label className="home-checkbox-row">
              <input type="checkbox" checked={useFgtsEvery24Months} onChange={(e) => setUseFgtsEvery24Months(e.target.checked)} />
              <span>Amortizar FGTS a cada 24 meses</span>
            </label>
          </div>

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-system">
              <span className="goal-field-label">Sistema principal</span>
              <select id="hs-system" className="glass-input" value={preferredSystem} onChange={(e) => setPreferredSystem(e.target.value as FinancingSystem)}>
                <option value="sac">SAC (parcelas decrescentes)</option>
                <option value="price">PRICE (parcelas fixas)</option>
              </select>
            </label>
            <label className="goal-form-field" htmlFor="hs-term">
              <span className="goal-field-label">Prazo (meses)</span>
              <input id="hs-term" type="number" min="12" max="420" step="12" className="glass-input tabular-nums" value={financingTermMonths} onChange={(e) => setFinancingTermMonths(e.target.value)} />
            </label>
          </div>

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-rate">
              <span className="goal-field-label">Juros / CET (% a.a.)</span>
              <input id="hs-rate" type="number" min="0" max="40" step="0.1" className="glass-input tabular-nums" value={interestRateAnnualPct} onChange={(e) => setInterestRateAnnualPct(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-tr">
              <span className="goal-field-label">TR estimada (% a.a.)</span>
              <input id="hs-tr" type="number" min="0" max="15" step="0.1" className="glass-input tabular-nums" value={trAnnualPct} onChange={(e) => setTrAnnualPct(e.target.value)} />
            </label>
          </div>

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-fees">
              <span className="goal-field-label">Seguros MIP/DFI + Taxa (R$/mês)</span>
              <input id="hs-fees" type="number" min="0" step="10" className="glass-input tabular-nums" value={monthlyInsuranceAndFees} onChange={(e) => setMonthlyInsuranceAndFees(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-extra">
              <span className="goal-field-label">Amortização extra mensal (R$)</span>
              <input id="hs-extra" type="number" min="0" step="50" className="glass-input tabular-nums" value={extraMonthlyAmortization} onChange={(e) => setExtraMonthlyAmortization(e.target.value)} />
            </label>
          </div>

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-extra-mode">
              <span className="goal-field-label">Efeito da amortização extra</span>
              <select id="hs-extra-mode" className="glass-input" value={extraAmortizationMode} onChange={(e) => setExtraAmortizationMode(e.target.value as ExtraAmortizationMode)}>
                <option value="reduce_term">Reduzir prazo (economiza mais juros)</option>
                <option value="reduce_installment">Reduzir parcela mensal</option>
              </select>
            </label>
            <label className="goal-form-field" htmlFor="hs-income">
              <span className="goal-field-label">Renda p/ Regra 30% (opcional)</span>
              <input id="hs-income" type="number" min="0" step="100" className="glass-input tabular-nums" placeholder="Automático dos extratos" value={monthlyIncomeOverride} onChange={(e) => setMonthlyIncomeOverride(e.target.value)} />
            </label>
          </div>

          <span className="home-modal-section-title">3. Alugar + Investir × Comprar</span>
          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-rent">
              <span className="goal-field-label">Aluguel atual (R$/mês)</span>
              <input id="hs-rent" type="number" min="0" step="50" className="glass-input tabular-nums" value={currentRentMonthly} onChange={(e) => setCurrentRentMonthly(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-rent-idx">
              <span className="goal-field-label">Reajuste anual aluguel (%)</span>
              <input id="hs-rent-idx" type="number" min="-10" max="40" step="0.1" className="glass-input tabular-nums" value={rentIndexAnnualPct} onChange={(e) => setRentIndexAnnualPct(e.target.value)} />
            </label>
          </div>

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-apprec">
              <span className="goal-field-label">Valorização anual imóvel (%)</span>
              <input id="hs-apprec" type="number" min="-10" max="40" step="0.1" className="glass-input tabular-nums" value={propertyAppreciationAnnualPct} onChange={(e) => setPropertyAppreciationAnnualPct(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-owner-costs">
              <span className="goal-field-label">Custos extras proprietário (R$/mês)</span>
              <input id="hs-owner-costs" type="number" min="0" step="50" className="glass-input tabular-nums" value={ownerExtraCostsMonthly} onChange={(e) => setOwnerExtraCostsMonthly(e.target.value)} />
            </label>
          </div>

          <div className="goal-form-row">
            <label className="goal-form-field" htmlFor="hs-wait">
              <span className="goal-field-label">Cenário "Esperar": quantos anos?</span>
              <input id="hs-wait" type="number" min="1" max="10" step="1" className="glass-input tabular-nums" value={waitYears} onChange={(e) => setWaitYears(e.target.value)} />
            </label>
            <label className="goal-form-field" htmlFor="hs-notes">
              <span className="goal-field-label">Observações (opcional)</span>
              <input id="hs-notes" type="text" className="glass-input" placeholder="Ex.: Próximo ao trabalho..." value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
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
            <button id="btn-save-home-scenario" type="submit" className="glass-button-primary">
              {editingScenario ? 'Salvar alterações' : 'Criar cenário'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
