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
import type { PeriodTotals } from '@/services/analytics/compareStats';
import type { ResolvedTheme } from '@/types/schemas';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

interface DivergentFlowChartProps {
  periodA: PeriodTotals;
  periodB: PeriodTotals;
  theme: ResolvedTheme;
}

export function DivergentFlowChart({ periodA, periodB, theme }: DivergentFlowChartProps) {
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
    const zeroColor = isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(15, 23, 42, 0.32)';
    const textColor = isDark ? '#98a0ae' : '#525a6a';
    const strongText = isDark ? '#f5f7fa' : '#0b0d12';
    const incomeColor = isDark ? '#30d158' : '#0e9f6e';
    const expenseColor = isDark ? '#ff453a' : '#e03e52';

    const periods = [periodA, periodB];

    chartRef.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: [`Ref. (${periodA.label})`, `Comp. (${periodB.label})`],
        datasets: [
          {
            label: 'Receita',
            data: [periodA.income, periodB.income],
            backgroundColor: incomeColor,
            borderRadius: 6,
            stack: 'flow',
            maxBarThickness: 58,
          },
          {
            label: 'Gastos',
            data: [-periodA.expenses, -periodB.expenses],
            backgroundColor: expenseColor,
            borderRadius: 6,
            stack: 'flow',
            maxBarThickness: 58,
          },
        ],
      },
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
              label: (ctx: TooltipItem<'bar'>) => {
                const absVal = Math.abs(ctx.parsed.y ?? 0);
                return ` ${ctx.dataset.label}: ${currencyFmt.format(absVal)}`;
              },
              footer: (items: TooltipItem<'bar'>[]) => {
                const idx = items[0]?.dataIndex ?? 0;
                const pt = periods[idx];
                if (!pt) return '';
                const sign = pt.netBalance >= 0 ? '+' : '';
                return `Fluxo Líquido: ${sign}${currencyFmt.format(pt.netBalance)}`;
              },
            },
          },
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: {
              color: strongText,
              font: { size: 12, weight: 'bold', family: 'Inter, -apple-system, sans-serif' },
            },
          },
          y: {
            stacked: true,
            border: { display: false },
            grid: {
              color: (ctx) => (ctx.tick.value === 0 ? zeroColor : gridColor),
              lineWidth: (ctx) => (ctx.tick.value === 0 ? 1.8 : 1),
            },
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
        },
      },
    });

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [periodA, periodB, theme]);

  const isDark = theme === 'dark';

  return (
    <div className="compare-chart-wrap">
      <div className="compare-canvas-box privacy-value">
        <canvas ref={canvasRef} aria-label="Gráfico divergente de Receita vs Gastos" />
      </div>
      <div className="compare-chart-legend" aria-label="Legenda do comparativo">
        <span className="compare-legend-item">
          <span
            className="compare-legend-dot"
            style={{ backgroundColor: isDark ? '#30d158' : '#0e9f6e' }}
          />
          Receita (+)
        </span>
        <span className="compare-legend-item">
          <span
            className="compare-legend-dot"
            style={{ backgroundColor: isDark ? '#ff453a' : '#e03e52' }}
          />
          Gastos (−)
        </span>
      </div>
    </div>
  );
}
