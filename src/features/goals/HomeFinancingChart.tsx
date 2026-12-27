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
import type { FinancingScheduleResult } from '@/services/analytics/homePlanStats';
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

export type FinancingChartMode = 'balance' | 'installment';

interface HomeFinancingChartProps {
  sacBase: FinancingScheduleResult;
  priceBase: FinancingScheduleResult;
  selectedWithExtra: FinancingScheduleResult;
  hasExtra: boolean;
  mode: FinancingChartMode;
  theme: ResolvedTheme;
}

export function HomeFinancingChart({
  sacBase,
  priceBase,
  selectedWithExtra,
  hasExtra,
  mode,
  theme,
}: HomeFinancingChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'line'> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const maxYears = Math.max(
      sacBase.yearlyPoints.length,
      priceBase.yearlyPoints.length,
      selectedWithExtra.yearlyPoints.length,
    );
    if (maxYears === 0) return;

    const labels = Array.from({ length: maxYears }, (_, idx) => `Ano ${idx + 1}`);
    const mapValues = (pts: FinancingScheduleResult['yearlyPoints']) =>
      Array.from({ length: maxYears }, (_, idx) => {
        const pt = pts.find((p) => p.year === idx + 1);
        if (!pt) return 0;
        return mode === 'balance' ? pt.balance : pt.installment;
      });

    const isDark = theme === 'dark';
    const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';
    const textColor = isDark ? '#98a0ae' : '#525a6a';

    const blueColor = isDark ? '#0a84ff' : '#007aff';
    const amberColor = isDark ? '#ff9f0a' : '#d97706';
    const greenColor = isDark ? '#30d158' : '#0e9f6e';

    const datasets = [
      {
        label: 'SAC (base)',
        data: mapValues(sacBase.yearlyPoints),
        borderColor: blueColor,
        backgroundColor: isDark ? 'rgba(10, 132, 255, 0.12)' : 'rgba(0, 122, 255, 0.08)',
        fill: !hasExtra && mode === 'balance',
        tension: 0.25,
        borderWidth: 2.3,
        pointRadius: 2,
        pointHoverRadius: 5,
      },
      {
        label: 'PRICE (base)',
        data: mapValues(priceBase.yearlyPoints),
        borderColor: amberColor,
        backgroundColor: 'transparent',
        borderDash: [5, 4],
        fill: false,
        tension: 0.2,
        borderWidth: 2.1,
        pointRadius: 2,
        pointHoverRadius: 5,
      },
    ];

    if (hasExtra) {
      datasets.push({
        label: `${selectedWithExtra.system.toUpperCase()} + Amortização Extra`,
        data: mapValues(selectedWithExtra.yearlyPoints),
        borderColor: greenColor,
        backgroundColor: isDark ? 'rgba(48, 209, 88, 0.12)' : 'rgba(14, 159, 110, 0.08)',
        fill: mode === 'balance',
        tension: 0.25,
        borderWidth: 2.5,
        pointRadius: 2.5,
        pointHoverRadius: 5.5,
      });
    }

    chartRef.current = new Chart(canvas, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'end',
            labels: {
              color: textColor,
              boxWidth: 12,
              boxHeight: 3,
              padding: 12,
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
                return `${ctx.dataset.label}: ${currencyFmt.format(ctx.parsed.y ?? 0)}`;
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: textColor, font: { size: 11 }, maxTicksLimit: 10 },
          },
          y: {
            grid: { color: gridColor },
            ticks: {
              color: textColor,
              font: { size: 11 },
              callback(value) {
                const n = Number(value);
                if (Math.abs(n) >= 1_000_000) return `R$ ${(n / 1_000_000).toFixed(1)}M`;
                if (Math.abs(n) >= 1000) return `R$ ${(n / 1000).toFixed(0)}k`;
                return `R$ ${n}`;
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
  }, [sacBase, priceBase, selectedWithExtra, hasExtra, mode, theme]);

  return (
    <div className="home-chart-wrap">
      <canvas ref={canvasRef} aria-label="Gráfico comparativo SAC e PRICE" />
    </div>
  );
}
