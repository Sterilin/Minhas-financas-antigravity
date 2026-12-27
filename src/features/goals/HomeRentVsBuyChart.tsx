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
import type { RentVsBuyYearPoint } from '@/services/analytics/homePlanStats';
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

interface HomeRentVsBuyChartProps {
  points: RentVsBuyYearPoint[];
  waitYears: number;
  theme: ResolvedTheme;
}

export function HomeRentVsBuyChart({ points, waitYears, theme }: HomeRentVsBuyChartProps) {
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

    const blueColor = isDark ? '#0a84ff' : '#007aff';
    const greenColor = isDark ? '#30d158' : '#0e9f6e';
    const amberColor = isDark ? '#ff9f0a' : '#d97706';

    chartRef.current = new Chart(canvas, {
      type: 'line',
      data: {
        labels: points.map((p) => p.label),
        datasets: [
          {
            label: 'Comprar Financiado agora',
            data: points.map((p) => p.buyNow),
            borderColor: blueColor,
            backgroundColor: isDark ? 'rgba(10, 132, 255, 0.11)' : 'rgba(0, 122, 255, 0.07)',
            fill: true,
            tension: 0.28,
            borderWidth: 2.5,
            pointRadius: 2.5,
            pointHoverRadius: 5.5,
          },
          {
            label: 'Alugar + Investir diferença',
            data: points.map((p) => p.rentInvest),
            borderColor: greenColor,
            backgroundColor: 'transparent',
            borderDash: [5, 4],
            fill: false,
            tension: 0.28,
            borderWidth: 2.3,
            pointRadius: 2.5,
            pointHoverRadius: 5,
          },
          {
            label: `Esperar ${waitYears} ano(s) c/ entrada maior`,
            data: points.map((p) => p.waitBiggerDown),
            borderColor: amberColor,
            backgroundColor: 'transparent',
            borderDash: [3, 4],
            fill: false,
            tension: 0.28,
            borderWidth: 2.2,
            pointRadius: 2.2,
            pointHoverRadius: 5,
          },
        ],
      },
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
  }, [points, waitYears, theme]);

  return (
    <div className="home-chart-wrap">
      <canvas ref={canvasRef} aria-label="Comparativo de patrimônio líquido entre 3 estratégias" />
    </div>
  );
}
