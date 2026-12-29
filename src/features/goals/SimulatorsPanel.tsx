import { useMemo, useState } from 'react';
import { Check, Copy, Flame, Plane, PlusCircle } from 'lucide-react';
import { HelpTip } from '@/components/ui/HelpTip';
import {
  computeFireSimulation,
  computeTravelSimulation,
  type RunwayStats,
} from '@/services/analytics/goalStats';
import type { GoalUpsertInput } from '@/state/FinanceDataContext';

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

interface SimulatorsPanelProps {
  runway: RunwayStats;
  portfolioTotalValue?: number;
  onCreateGoalFromSim: (prefill: Partial<GoalUpsertInput>) => void;
}

export function SimulatorsPanel({
  runway,
  portfolioTotalValue = 0,
  onCreateGoalFromSim,
}: SimulatorsPanelProps) {
  // Simulador de Viagem
  const [days, setDays] = useState(5);
  const [people, setPeople] = useState(2);
  const [stay, setStay] = useState(1800);
  const [foodPerMeal, setFoodPerMeal] = useState(45);
  const [transportPerDay, setTransportPerDay] = useState(90);
  const [cleaningAndFees, setCleaningAndFees] = useState(180);
  const [tolls, setTolls] = useState(120);
  const [extras, setExtras] = useState(400);
  const [safetyMarginPct, setSafetyMarginPct] = useState(15);
  const [planMode, setPlanMode] = useState<'contribution' | 'time'>('contribution');
  const [travelMonthly, setTravelMonthly] = useState(700);
  const [travelMonths, setTravelMonths] = useState(8);
  const [copied, setCopied] = useState(false);

  // Calculadora FIRE (pré-preenchida com dados reais editáveis; prioriza total da Carteira)
  const initialFireExpense = runway.avgExpense6m > 0 ? Math.round(runway.avgExpense6m) : 5000;
  const initialFireContrib =
    runway.avgIncome3m > runway.avgExpense6m
      ? Math.round(runway.avgIncome3m - runway.avgExpense6m)
      : 1500;
  const initialFireCurrent =
    portfolioTotalValue > 0
      ? Math.round(portfolioTotalValue)
      : Math.max(0, Math.round(runway.realBalance));

  const [fireExpenses, setFireExpenses] = useState(initialFireExpense);
  const [fireCurrent, setFireCurrent] = useState(initialFireCurrent);
  const [fireMonthly, setFireMonthly] = useState(Math.max(0, initialFireContrib));
  const [fireSwr, setFireSwr] = useState(4);
  const [fireReturn, setFireReturn] = useState(6);

  const travelRes = useMemo(
    () =>
      computeTravelSimulation({
        days,
        people,
        stay,
        foodPerMeal,
        transportPerDay,
        cleaningAndFees,
        tolls,
        extras,
        safetyMarginPct,
        planMode,
        monthlyContribution: travelMonthly,
        targetMonths: travelMonths,
      }),
    [
      days,
      people,
      stay,
      foodPerMeal,
      transportPerDay,
      cleaningAndFees,
      tolls,
      extras,
      safetyMarginPct,
      planMode,
      travelMonthly,
      travelMonths,
    ],
  );

  const fireRes = useMemo(
    () =>
      computeFireSimulation({
        monthlyExpenses: fireExpenses,
        currentInvested: fireCurrent,
        monthlyContribution: fireMonthly,
        safeWithdrawalRatePct: fireSwr,
        realAnnualReturnPct: fireReturn,
      }),
    [fireExpenses, fireCurrent, fireMonthly, fireSwr, fireReturn],
  );

  const handleCopyTravelTotal = () => {
    const formatted = travelRes.total.toFixed(2).replace('.', ',');
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(formatted).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleCreateTravelGoal = () => {
    const suggestedMonthly =
      planMode === 'time' ? (travelRes.monthlyNeeded ?? 0) : travelMonthly;
    onCreateGoalFromSim({
      title: `Viagem (${days} dias · ${people} ${people === 1 ? 'pessoa' : 'pessoas'})`,
      targetAmount: travelRes.total,
      currentAmount: 0,
      monthlyContribution: suggestedMonthly > 0 ? suggestedMonthly : undefined,
      priority: 'media',
      icon: 'plane',
      notes: `Simulação com margem de ${safetyMarginPct}% (hospedagem, 3 refeições/dia, transporte e extras).`,
    });
  };

  const handleCreateFireGoal = () => {
    onCreateGoalFromSim({
      title: 'Independência Financeira (FIRE)',
      targetAmount: fireRes.fireTarget,
      currentAmount: fireCurrent,
      monthlyContribution: fireMonthly > 0 ? fireMonthly : undefined,
      annualYieldPct: fireReturn > 0 ? fireReturn : undefined,
      priority: 'alta',
      icon: 'flame',
      trackRealBalance: false,
      notes: `Regra de retirada segura de ${fireSwr}% a.a. para cobrir ${currencyFmt.format(fireExpenses)}/mês.`,
    });
  };

  return (
    <div className="simulators-grid">
      {/* Simulador de Viagem */}
      <article id="sim-travel-card" className="glass-card sim-card">
        <div className="sim-head">
          <div className="sim-icon sim-icon-income" aria-hidden="true">
            <Plane size={18} />
          </div>
          <div>
            <h3 className="section-heading title-with-help">
              <span>Simulador de Viagem</span>
              <HelpTip label="Simulador de Viagem">
                Estima hospedagem, alimentação (3 refeições por dia), transporte e margem de
                segurança para calcular o total da viagem.
              </HelpTip>
            </h3>
          </div>
        </div>

        <div className="sim-inputs-grid">
          <label className="goal-form-field">
            <span className="goal-field-label">Dias</span>
            <input
              id="sim-travel-days"
              type="number"
              min={1}
              className="glass-input tabular-nums"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Pessoas</span>
            <input
              id="sim-travel-people"
              type="number"
              min={1}
              className="glass-input tabular-nums"
              value={people}
              onChange={(e) => setPeople(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Hospedagem (R$)</span>
            <input
              id="sim-travel-stay"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={stay}
              onChange={(e) => setStay(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Refeição/pessoa (R$)</span>
            <input
              id="sim-travel-food"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={foodPerMeal}
              onChange={(e) => setFoodPerMeal(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Transporte/dia (R$)</span>
            <input
              id="sim-travel-transport"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={transportPerDay}
              onChange={(e) => setTransportPerDay(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Taxas/limpeza (R$)</span>
            <input
              id="sim-travel-cleaning"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={cleaningAndFees}
              onChange={(e) => setCleaningAndFees(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Pedágios (R$)</span>
            <input
              id="sim-travel-tolls"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={tolls}
              onChange={(e) => setTolls(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Extras/passeios (R$)</span>
            <input
              id="sim-travel-extras"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={extras}
              onChange={(e) => setExtras(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="goal-form-field">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
            <span className="goal-field-label">Margem de segurança</span>
            <strong id="sim-travel-margin-val" className="tabular-nums">
              {safetyMarginPct}%
            </strong>
          </div>
          <input
            id="sim-travel-margin"
            type="range"
            min={0}
            max={50}
            step={5}
            value={safetyMarginPct}
            aria-label="Margem de segurança da viagem"
            className="goal-range"
            onChange={(e) => setSafetyMarginPct(Number(e.target.value))}
          />
        </div>

        <div className="goals-segmented" role="group" aria-label="Modo de planejamento da viagem">
          <button
            id="sim-travel-mode-contrib"
            type="button"
            className="goals-segmented-btn"
            aria-pressed={planMode === 'contribution'}
            onClick={() => setPlanMode('contribution')}
          >
            Por aporte mensal
          </button>
          <button
            id="sim-travel-mode-time"
            type="button"
            className="goals-segmented-btn"
            aria-pressed={planMode === 'time'}
            onClick={() => setPlanMode('time')}
          >
            Por prazo (meses)
          </button>
        </div>

        {planMode === 'contribution' ? (
          <label className="goal-form-field">
            <span className="goal-field-label">Quanto posso guardar por mês (R$)</span>
            <input
              id="sim-travel-monthly-input"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={travelMonthly}
              onChange={(e) => setTravelMonthly(Number(e.target.value))}
            />
          </label>
        ) : (
          <label className="goal-form-field">
            <span className="goal-field-label">Em quantos meses quero viajar</span>
            <input
              id="sim-travel-months-input"
              type="number"
              min={1}
              className="glass-input tabular-nums"
              value={travelMonths}
              onChange={(e) => setTravelMonths(Number(e.target.value))}
            />
          </label>
        )}

        <div className="sim-result-box">
          <div className="sim-result-main">
            <span className="section-caption">Custo total estimado</span>
            <strong id="sim-travel-total" className="sim-result-val tabular-nums privacy-value">
              {currencyFmt.format(travelRes.total)}
            </strong>
          </div>
          <p className="section-caption">
            {planMode === 'contribution'
              ? travelRes.monthsNeeded !== null
                ? `Guardando ${currencyFmt.format(travelMonthly)}/mês, você atinge a meta em ${travelRes.monthsNeeded} ${travelRes.monthsNeeded === 1 ? 'mês' : 'meses'}.`
                : 'Informe um aporte mensal maior que zero.'
              : travelRes.monthlyNeeded !== null
                ? `Para viajar em ${travelMonths} ${travelMonths === 1 ? 'mês' : 'meses'}, guarde ${currencyFmt.format(travelRes.monthlyNeeded)}/mês.`
                : 'Informe um prazo válido.'}
          </p>
        </div>

        <div className="sim-actions">
          <button type="button" className="glass-button" onClick={handleCopyTravelTotal}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Copiado!' : 'Copiar total'}</span>
          </button>
          <button
            id="btn-travel-to-goal"
            type="button"
            className="glass-button-primary"
            onClick={handleCreateTravelGoal}
          >
            <PlusCircle size={15} />
            <span>Criar Meta</span>
          </button>
        </div>
      </article>

      {/* Calculadora FIRE */}
      <article id="sim-fire-card" className="glass-card sim-card">
        <div className="sim-head">
          <div className="sim-icon sim-icon-balance" aria-hidden="true">
            <Flame size={18} />
          </div>
          <div>
            <h3 className="section-heading title-with-help">
              <span>Calculadora FIRE</span>
              <HelpTip label="FIRE (Independência Financeira)">
                Calcula o patrimônio necessário para viver de renda passiva usando a taxa de
                retirada segura acima da inflação (ex.: regra dos 4% ao ano).
              </HelpTip>
            </h3>
          </div>
        </div>

        <div className="sim-inputs-grid">
          <label className="goal-form-field">
            <span className="goal-field-label">Custo mensal (R$)</span>
            <input
              id="sim-fire-expenses"
              type="number"
              min={100}
              className="glass-input tabular-nums"
              value={fireExpenses}
              onChange={(e) => setFireExpenses(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Patrimônio atual (R$)</span>
            <input
              id="sim-fire-current"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={fireCurrent}
              onChange={(e) => setFireCurrent(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Aporte mensal (R$)</span>
            <input
              id="sim-fire-monthly"
              type="number"
              min={0}
              className="glass-input tabular-nums"
              value={fireMonthly}
              onChange={(e) => setFireMonthly(Number(e.target.value))}
            />
          </label>
          <label className="goal-form-field">
            <span className="goal-field-label">Retirada segura (% a.a.)</span>
            <input
              id="sim-fire-swr"
              type="number"
              min={0.5}
              max={12}
              step={0.5}
              className="glass-input tabular-nums"
              value={fireSwr}
              onChange={(e) => setFireSwr(Number(e.target.value))}
            />
          </label>
        </div>

        <div className="goal-form-field">
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem' }}>
            <span className="goal-field-label">Rendimento real acima da inflação</span>
            <strong className="tabular-nums">{fireReturn}% a.a.</strong>
          </div>
          <input
            id="sim-fire-return"
            type="range"
            min={0}
            max={15}
            step={0.5}
            value={fireReturn}
            aria-label="Rendimento real anual"
            className="goal-range"
            onChange={(e) => setFireReturn(Number(e.target.value))}
          />
        </div>

        <div className="sim-result-box">
          <div className="sim-result-main">
            <span className="section-caption">Patrimônio FIRE alvo</span>
            <strong id="sim-fire-target" className="sim-result-val tabular-nums privacy-value">
              {currencyFmt.format(fireRes.fireTarget)}
            </strong>
          </div>

          <div className="sim-fire-metrics">
            <span>
              Progresso hoje: <strong className="tabular-nums">{fireRes.progressPct.toFixed(1)}%</strong>
            </span>
            <span>
              Renda passiva atual:{' '}
              <strong className="tabular-nums privacy-value">
                {currencyFmt.format(fireRes.passiveIncomeToday)}/mês
              </strong>
            </span>
          </div>

          <div className="goal-progress-track" style={{ marginTop: 4 }}>
            <div
              className="goal-progress-fill goal-progress-blue"
              style={{ width: `${Math.min(100, Math.max(2, fireRes.progressPct))}%` }}
            />
          </div>

          <p className="section-caption">
            {fireRes.isAchieved
              ? 'Parabéns! Seu patrimônio atual já cobre seu custo mensal pela regra selecionada.'
              : fireRes.monthsToFire !== null
                ? `Estimativa: ${fireRes.remainingYears}a ${fireRes.remainingMonths}m (ano provável: ${fireRes.projectedYear}).`
                : 'Aumente o aporte mensal ou o rendimento real para alcançar a meta em até 50 anos.'}
          </p>
        </div>

        <div className="sim-actions" style={{ justifyContent: 'flex-end' }}>
          <button
            id="btn-fire-to-goal"
            type="button"
            className="glass-button-primary"
            onClick={handleCreateFireGoal}
          >
            <PlusCircle size={15} />
            <span>Criar Meta FIRE</span>
          </button>
        </div>
      </article>
    </div>
  );
}
