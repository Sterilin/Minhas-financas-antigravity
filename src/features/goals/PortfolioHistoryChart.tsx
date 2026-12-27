import { useEffect, useRef } from 'react';
import {
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type TooltipItem,
} from 'chart.js';
import type { PortfolioHistoryPoint } from '@/services/analytics/portfolioStats';
import type { ResolvedTheme } from '@/types/schemas';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
);

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export type PortfolioChartMode = 'value' | 'return';

interface PortfolioHistoryChartProps {
  points: PortfolioHistoryPoint[];
  mode: PortfolioChartMode;
  theme: ResolvedTheme;
}

export function PortfolioHistoryChart({ points, mode, theme }: PortfolioHistoryChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'line'> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    if (points.length === 0) return;

    const isDark = theme === 'dark';
    const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';
    const textColor = isDark ? '#98a0ae' : '#525a6a';

    const portfolioColor = isDark ? '#0a84ff' : '#007aff';
    const portfolioFill = isDark ? 'rgba(10, 132, 255, 0.14)' : 'rgba(0, 122, 255, 0.10)';
    const greenColor = isDark ? '#30d158' : '#0e9f6e';
    const amberColor = isDark ? '#ff9f0a' : '#d97706';

    const datasets =
      mode === 'value'
        ? [
            {
              label: 'Valor Atual',
              data: points.map((p) => p.totalValue),
              borderColor: portfolioColor,
              backgroundColor: portfolioFill,
              fill: true,
              tension: 0.3,
              borderWidth: 2.5,
              pointRadius: 3.5,
              pointHoverRadius: 5.5,
            },
            {
              label: 'Total Aportado',
              data: points.map((p) => p.totalInvested),
              borderColor: greenColor,
              backgroundColor: 'transparent',
              fill: false,
              borderDash: [5, 5],
              tension: 0.25,
              borderWidth: 2,
              pointRadius: 2.5,
              pointHoverRadius: 4.5,
            },
          ]
        : [
            {
              label: 'Carteira (%)',
              data: points.map((p) => p.portfolioReturnPct),
              borderColor: portfolioColor,
              backgroundColor: portfolioFill,
              fill: true,
              tension: 0.3,
              borderWidth: 2.5,
              pointRadius: 3.5,
              pointHoverRadius: 5.5,
            },
            {
              label: 'CDI acumulado (%)',
              data: points.map((p) => p.cdiReturnPct),
              borderColor: greenColor,
              backgroundColor: 'transparent',
              fill: false,
              borderDash: [5, 5],
              tension: 0.25,
              borderWidth: 2,
              pointRadius: 2.5,
              pointHoverRadius: 4.5,
            },
            {
              label: 'IPCA acumulado (%)',
              data: points.map((p) => p.ipcaReturnPct),
              borderColor: amberColor,
              backgroundColor: 'transparent',
              fill: false,
              borderDash: [3, 4],
              tension: 0.25,
              borderWidth: 2,
              pointRadius: 2.5,
              pointHoverRadius: 4.5,
            },
          ];

    chartRef.current = new Chart(canvas, {
      type: 'line',
      data: {
        labels: points.map((p) => p.label),
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              color: textColor,
              boxWidth: 12,
              boxHeight: 3,
              padding: 14,
              font: { size: 12 },
            },
          },
          tooltip: {
            backgroundColor: isDark ? 'rgba(17, 19, 24, 0.94)' : 'rgba(255, 255, 255, 0.96)',
            titleColor: isDark ? '#f5f7fa' : '#0f172a',
            bodyColor: isDark ? '#c5ccd8' : '#334155',
            borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.12)',
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label(ctx: TooltipItem<'line'>) {
                const raw = ctx.parsed.y ?? 0;
                const name = ctx.dataset.label ?? '';
                if (mode === 'value') {
                  return `${name}: ${currencyFmt.format(raw)}`;
                }
                return `${name}: ${raw >= 0 ? '+' : ''}${raw.toFixed(2).replace('.', ',')}%`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: textColor, font: { size: 11 } },
          },
          y: {
            grid: { color: gridColor },
            ticks: {
              color: textColor,
              font: { size: 11 },
              callback(value) {
                const num = Number(value);
                if (mode === 'value') {
                  if (Math.abs(num) >= 1000) return `R$ ${(num / 1000).toFixed(0)}k`;
                  return `R$ ${num}`;
                }
                return `${num.toFixed(1)}%`;
              },
            },
          },
        },
      },
    });

    return () => {
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [points, mode, theme]);

  return (
    <div className="portfolio-chart-wrap">
      <canvas ref={canvasRef} aria-label="Evolução patrimonial da carteira" />
    </div>
  );
}
