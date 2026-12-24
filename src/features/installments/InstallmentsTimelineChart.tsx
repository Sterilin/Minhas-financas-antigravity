import { useEffect, useRef } from 'react';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  LinearScale,
  Tooltip,
  type TooltipItem,
} from 'chart.js';
import {
  createYearSeparatorPlugin,
  generateYearAxisLabels,
} from '@/features/reports/chartPlugins';
import type { InstallmentMonthCommitment } from '@/services/analytics/installmentStats';
import type { ResolvedTheme } from '@/types/schemas';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

interface InstallmentsTimelineChartProps {
  timeline: InstallmentMonthCommitment[];
  theme: ResolvedTheme;
}

export function InstallmentsTimelineChart({ timeline, theme }: InstallmentsTimelineChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'bar'> | null>(null);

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
    const strongText = isDark ? '#f5f7fa' : '#0b0d12';
    const currentBarColor = isDark ? '#64748b' : '#475569';
    const futureBarColor = isDark ? '#0a84ff' : '#007aff';

    const years = timeline.map((pt) => pt.year);
    const labels = timeline.map((pt) => pt.label.split('/')[0]);

    chartRef.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            label: 'Total comprometido',
            data: timeline.map((pt) => pt.totalAmount),
            backgroundColor: timeline.map((pt) =>
              pt.isCurrentReference ? currentBarColor : futureBarColor,
            ),
            borderRadius: 6,
            maxBarThickness: 42,
          },
        ],
      },
      plugins: [createYearSeparatorPlugin(years, theme)],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: isDark ? 'rgba(17, 19, 24, 0.95)' : 'rgba(255, 255, 255, 0.97)',
            titleColor: strongText,
            bodyColor: isDark ? '#d1d5db' : '#374151',
            footerColor: strongText,
            borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.1)',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 12,
            callbacks: {
              title: (items: TooltipItem<'bar'>[]) => {
                const idx = items[0]?.dataIndex ?? 0;
                const pt = timeline[idx];
                if (!pt) return '';
                return pt.isCurrentReference ? `${pt.label} (Fatura atual)` : pt.label;
              },
              label: (ctx: TooltipItem<'bar'>) => {
                const pt = timeline[ctx.dataIndex];
                const countText = pt ? ` (${pt.planCount} parcela${pt.planCount === 1 ? '' : 's'})` : '';
                return ` ${currencyFmt.format(ctx.parsed.y ?? 0)}${countText}`;
              },
              afterBody: (items: TooltipItem<'bar'>[]) => {
                const idx = items[0]?.dataIndex ?? 0;
                const pt = timeline[idx];
                if (!pt || pt.finishingMerchants.length === 0) return [];
                return [
                  '',
                  'Última parcela neste mês:',
                  ...pt.finishingMerchants.slice(0, 4).map((m) => `• ${m}`),
                ];
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            border: { display: false },
            grid: { color: gridColor },
            ticks: {
              color: textColor,
              font: { size: 11, family: 'Inter, -apple-system, sans-serif' },
              callback: (value) => {
                const n = Number(value);
                if (Math.abs(n) >= 1000) {
                  return `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
                }
                return `${n}`;
              },
            },
          },
          x: {
            grid: { display: false },
            ticks: {
              color: textColor,
              font: { size: 11, family: 'Inter, -apple-system, sans-serif' },
              autoSkip: false,
            },
          },
          x2: {
            type: 'category',
            labels: generateYearAxisLabels(years),
            offset: true,
            position: 'bottom',
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: strongText,
              font: { size: 11, weight: 'bold', family: 'Inter, -apple-system, sans-serif' },
              autoSkip: false,
            },
          },
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [timeline, theme]);

  const innerMinWidth = timeline.length > 10 ? `${timeline.length * 48}px` : '100%';
  const isDark = theme === 'dark';

  return (
    <div className="inst-chart-wrap">
      <div className="inst-chart-scroll privacy-value">
        <div className="inst-chart-inner" style={{ minWidth: innerMinWidth, height: 270 }}>
          <canvas ref={canvasRef} aria-label="Gráfico de projeção de parcelas comprometidas" />
        </div>
      </div>
      <div className="inst-chart-legend" aria-label="Legenda das parcelas">
        <span className="inst-legend-item">
          <span
            className="inst-legend-dot"
            style={{ backgroundColor: isDark ? '#64748b' : '#475569' }}
          />
          Fatura atual
        </span>
        <span className="inst-legend-item">
          <span
            className="inst-legend-dot"
            style={{ backgroundColor: isDark ? '#0a84ff' : '#007aff' }}
          />
          Meses futuros comprometidos
        </span>
      </div>
    </div>
  );
}
