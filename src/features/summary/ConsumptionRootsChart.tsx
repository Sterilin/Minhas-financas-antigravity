import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  Tooltip,
  type TooltipItem,
} from 'chart.js';
import { ArrowRight } from 'lucide-react';
import {
  getCategoryColor,
  getGroupColor,
} from '@/services/analytics/categoryColors';
import type { ConsumptionRootsData } from '@/services/analytics/dashboardStats';
import {
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_ORDER,
} from '@/services/categorizer/categorizer';
import type {
  CategoryDefinition,
  CategoryGroup,
  PaymentMethod,
  ResolvedTheme,
} from '@/types/schemas';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export type RootsViewMode = 'category' | 'group';

interface ConsumptionRootsChartProps {
  data: ConsumptionRootsData;
  theme: ResolvedTheme;
  viewMode: RootsViewMode;
  categoryGroups: CategoryGroup[];
  categoryDefinitions: CategoryDefinition[];
  paymentMethodFilter: PaymentMethod | 'all';
  onSelectPaymentMethod: (method: PaymentMethod | 'all') => void;
  onOpenUncategorized?: () => void;
}

export function ConsumptionRootsChart({
  data,
  theme,
  viewMode,
  categoryGroups,
  categoryDefinitions,
  paymentMethodFilter,
  onSelectPaymentMethod,
  onOpenUncategorized,
}: ConsumptionRootsChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'bar'> | null>(null);
  const [hiddenKeys, setHiddenKeys] = useState<Set<string>>(() => new Set());

  // Limpa filtros internos de legenda ao alternar entre Por Categoria e Por Grupo
  useEffect(() => {
    setHiddenKeys(new Set());
  }, [viewMode]);

  const methodEntries = useMemo(() => {
    const grand = PAYMENT_METHOD_ORDER.reduce(
      (sum, m) => sum + (data.methodTotals[m] ?? 0),
      0,
    );
    return PAYMENT_METHOD_ORDER.filter((m) => (data.methodTotals[m] ?? 0) > 0).map((m) => ({
      method: m,
      label: PAYMENT_METHOD_LABELS[m],
      total: data.methodTotals[m],
      pct: grand > 0 ? Math.round((data.methodTotals[m] / grand) * 100) : 0,
    }));
  }, [data.methodTotals]);

  const toggleLegendKey = (key: string) => {
    setHiddenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const isDark = theme === 'dark';
    const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';
    const textColor = isDark ? '#98a0ae' : '#525a6a';

    const datasets =
      viewMode === 'group'
        ? data.byGroup.groups
            .filter((g) => !hiddenKeys.has(g.id))
            .map((g) => ({
              label: g.name,
              data: data.byGroup.series[g.id] ?? [],
              backgroundColor: getGroupColor(g.id, categoryGroups, theme),
              borderRadius: 6,
              borderSkipped: false as const,
              maxBarThickness: 42,
              metaKey: g.id,
            }))
        : data.categories
            .filter((cat) => !hiddenKeys.has(cat))
            .map((cat) => ({
              label: cat,
              data: data.series[cat] ?? [],
              backgroundColor: getCategoryColor(cat, theme, categoryDefinitions),
              borderRadius: 4,
              borderSkipped: false as const,
              maxBarThickness: 38,
              metaKey: cat,
            }));

    chartRef.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: data.labels,
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: {
              color: textColor,
              font: { size: 11, family: 'Inter, -apple-system, sans-serif' },
            },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            grid: { color: gridColor },
            border: { display: false },
            ticks: {
              color: textColor,
              font: { size: 11, family: 'Inter, -apple-system, sans-serif' },
              callback: (value) => {
                const n = Number(value);
                if (n >= 1000) return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
                return `${n}`;
              },
            },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: isDark ? 'rgba(17, 19, 24, 0.96)' : 'rgba(255, 255, 255, 0.98)',
            titleColor: isDark ? '#f5f7fa' : '#0b0d12',
            bodyColor: isDark ? '#d1d5db' : '#374151',
            footerColor: isDark ? '#f5f7fa' : '#0b0d12',
            borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 12,
            itemSort: (a: TooltipItem<'bar'>, b: TooltipItem<'bar'>) =>
              (b.parsed.y ?? 0) - (a.parsed.y ?? 0),
            filter: (item: TooltipItem<'bar'>) => (item.parsed.y ?? 0) > 0,
            callbacks: {
              label: (ctx: TooltipItem<'bar'>) => {
                const base = ` ${ctx.dataset.label}: ${currencyFmt.format(ctx.parsed.y ?? 0)}`;
                if (viewMode !== 'group') return base;
                const ds = ctx.dataset as { metaKey?: string };
                const monthChildren = ds.metaKey
                  ? data.byGroup.childSeriesByMonth[ctx.dataIndex]?.[ds.metaKey] ?? []
                  : [];
                if (monthChildren.length === 0) return base;
                const topChildren = monthChildren
                  .slice(0, 4)
                  .map((c) => `${c.category} ${currencyFmt.format(c.amount)}`)
                  .join(' · ');
                return [base, `    ↳ ${topChildren}`];
              },
              footer: (items: TooltipItem<'bar'>[]) => {
                if (items.length === 0) return '';
                const total = items.reduce((acc, item) => acc + (item.parsed.y ?? 0), 0);
                const monthIdx = items[0].dataIndex;
                const mTotals = data.methodByMonth[monthIdx];
                const lines = [`Total: ${currencyFmt.format(total)}`];
                if (mTotals) {
                  const parts = PAYMENT_METHOD_ORDER.filter((m) => (mTotals[m] ?? 0) > 0).map(
                    (m) => `${PAYMENT_METHOD_LABELS[m]} ${currencyFmt.format(mTotals[m])}`,
                  );
                  if (parts.length > 0) {
                    lines.push(`Métodos: ${parts.join(' · ')}`);
                  }
                }
                return lines;
              },
            },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [data, theme, viewMode, categoryGroups, categoryDefinitions, hiddenKeys]);

  // Exibe TODAS as categorias ativas no período (sem truncamento em 8)
  const categoryLegend = useMemo(
    () =>
      data.categories
        .map((cat) => ({
          cat,
          sum: (data.series[cat] ?? []).reduce((a, b) => a + b, 0),
        }))
        .filter((entry) => entry.sum > 0),
    [data.categories, data.series],
  );

  return (
    <div className="roots-chart-wrap">
      {/* Faixa sutil de método de pagamento + atalho para Sem Categoria */}
      <div className="roots-meta-strip">
        {methodEntries.length > 0 && (
          <div className="roots-method-pills" role="group" aria-label="Filtrar por método de pagamento">
            <button
              id="roots-method-all"
              type="button"
              className="roots-method-pill"
              aria-pressed={paymentMethodFilter === 'all'}
              onClick={() => onSelectPaymentMethod('all')}
            >
              Todos
            </button>
            {methodEntries.map(({ method, label, pct }) => (
              <button
                key={method}
                id={`roots-method-${method}`}
                type="button"
                className="roots-method-pill tabular-nums"
                aria-pressed={paymentMethodFilter === method}
                onClick={() =>
                  onSelectPaymentMethod(paymentMethodFilter === method ? 'all' : method)
                }
              >
                {label} <span className="roots-method-pct">{pct}%</span>
              </button>
            ))}
          </div>
        )}

        {data.uncategorizedCount > 0 && onOpenUncategorized && (
          <button
            id="roots-open-uncategorized"
            type="button"
            className="roots-uncat-link tabular-nums"
            onClick={onOpenUncategorized}
          >
            <span>
              {data.uncategorizedCount} sem categoria · Categorizar
            </span>
            <ArrowRight size={12} />
          </button>
        )}
      </div>

      <div className="roots-canvas-box privacy-value">
        <canvas
          ref={canvasRef}
          aria-label={
            viewMode === 'group'
              ? 'Gráfico empilhado Raízes do Consumo por grupo (12 meses)'
              : 'Gráfico empilhado Raízes do Consumo por categoria (12 meses)'
          }
        />
      </div>

      {hiddenKeys.size > 0 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            className="roots-reset-legend-btn"
            onClick={() => setHiddenKeys(new Set())}
          >
            Mostrar {viewMode === 'group' ? 'todos os grupos' : 'todas as categorias'}
          </button>
        </div>
      )}

      {/* Legenda completa interativa */}
      {viewMode === 'category' && categoryLegend.length > 0 && (
        <div className="roots-legend" aria-label="Todas as categorias no período">
          {categoryLegend.map(({ cat }) => {
            const isHidden = hiddenKeys.has(cat);
            return (
              <button
                key={cat}
                type="button"
                className={`roots-legend-item roots-legend-btn ${isHidden ? 'roots-legend-hidden' : ''}`}
                aria-pressed={!isHidden}
                onClick={() => toggleLegendKey(cat)}
              >
                <span
                  className="roots-legend-dot"
                  style={{ backgroundColor: getCategoryColor(cat, theme, categoryDefinitions) }}
                />
                <span>{cat}</span>
              </button>
            );
          })}
        </div>
      )}

      {viewMode === 'group' && data.byGroup.groups.length > 0 && (
        <div className="roots-group-legend" aria-label="Blocos por grupo de categorias">
          {data.byGroup.groups.map((grp) => {
            const isHidden = hiddenKeys.has(grp.id);
            const gColor = getGroupColor(grp.id, categoryGroups, theme);
            return (
              <div
                key={grp.id}
                className={`roots-group-block ${isHidden ? 'roots-legend-hidden' : ''}`}
                style={{ borderLeftColor: gColor }}
              >
                <button
                  type="button"
                  className="roots-group-block-head"
                  aria-pressed={!isHidden}
                  onClick={() => toggleLegendKey(grp.id)}
                >
                  <span
                    className="roots-legend-dot"
                    style={{ backgroundColor: gColor }}
                  />
                  <span>{grp.name}</span>
                </button>
                <div className="roots-group-children">
                  {grp.childCategories.map((child) => (
                    <span key={child} className="roots-group-child-chip">
                      <span
                        className="roots-group-child-dot"
                        style={{
                          backgroundColor: getCategoryColor(child, theme, categoryDefinitions),
                        }}
                      />
                      {child}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
