import { useEffect, useRef } from 'react';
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
import { getCategoryColor } from '@/services/analytics/categoryColors';
import type { ConsumptionRootsData } from '@/services/analytics/dashboardStats';
import type { ResolvedTheme } from '@/types/schemas';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

interface ConsumptionRootsChartProps {
  data: ConsumptionRootsData;
  theme: ResolvedTheme;
}

export function ConsumptionRootsChart({ data, theme }: ConsumptionRootsChartProps) {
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

    const datasets = data.categories.map((cat) => ({
      label: cat,
      data: data.series[cat] ?? [],
      backgroundColor: getCategoryColor(cat, theme),
      borderRadius: 4,
      borderSkipped: false as const,
      maxBarThickness: 38,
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
            backgroundColor: isDark ? 'rgba(17, 19, 24, 0.94)' : 'rgba(255, 255, 255, 0.96)',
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
              label: (ctx: TooltipItem<'bar'>) =>
                ` ${ctx.dataset.label}: ${currencyFmt.format(ctx.parsed.y ?? 0)}`,
              footer: (items: TooltipItem<'bar'>[]) => {
                const total = items.reduce((acc, item) => acc + (item.parsed.y ?? 0), 0);
                return `Total: ${currencyFmt.format(total)}`;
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
  }, [data, theme]);

  // Exibe legenda enxuta com as 8 maiores categorias no período de 12 meses
  const topLegend = data.categories
    .map((cat) => ({
      cat,
      sum: (data.series[cat] ?? []).reduce((a, b) => a + b, 0),
    }))
    .filter((entry) => entry.sum > 0)
    .sort((a, b) => b.sum - a.sum)
    .slice(0, 8);

  return (
    <div className="roots-chart-wrap">
      <div className="roots-canvas-box privacy-value">
        <canvas ref={canvasRef} aria-label="Gráfico empilhado Raízes do Consumo (12 meses)" />
      </div>
      {topLegend.length > 0 && (
        <div className="roots-legend" aria-label="Principais categorias">
          {topLegend.map(({ cat }) => (
            <span key={cat} className="roots-legend-item">
              <span
                className="roots-legend-dot"
                style={{ backgroundColor: getCategoryColor(cat, theme) }}
              />
              {cat}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
