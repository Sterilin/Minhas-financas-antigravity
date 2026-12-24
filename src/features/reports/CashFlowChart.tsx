import { useEffect, useRef } from 'react';
import {
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  type TooltipItem,
} from 'chart.js';
import {
  createYearSeparatorPlugin,
  generateYearAxisLabels,
} from '@/features/reports/chartPlugins';
import type { ReportPeriodPoint } from '@/services/analytics/reportStats';
import type { ResolvedTheme } from '@/types/schemas';

Chart.register(
  BarController,
  LineController,
  BarElement,
  LineElement,
  PointElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
);

const currencyFmt = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

interface CashFlowChartProps {
  points: ReportPeriodPoint[];
  theme: ResolvedTheme;
}

export function CashFlowChart({ points, theme }: CashFlowChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'bar' | 'line'> | null>(null);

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
    const incomeColor = isDark ? '#30d158' : '#0e9f6e';
    const expenseColor = isDark ? '#ff453a' : '#e03e52';
    const balanceColor = isDark ? '#0a84ff' : '#007aff';

    const labels = points.map((p) => p.label);
    const years = points.map((p) => p.year);

    chartRef.current = new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'line',
            label: 'Saldo Consolidado',
            data: points.map((p) => p.balance),
            borderColor: balanceColor,
            backgroundColor: isDark ? 'rgba(10, 132, 255, 0.14)' : 'rgba(0, 122, 255, 0.1)',
            borderWidth: 2.2,
            pointRadius: 3,
            pointHoverRadius: 5,
            pointBackgroundColor: balanceColor,
            tension: 0.35,
            order: 0,
          },
          {
            type: 'bar',
            label: 'Receita',
            data: points.map((p) => p.income),
            backgroundColor: incomeColor,
            borderRadius: 5,
            maxBarThickness: 28,
            order: 1,
          },
          {
            type: 'bar',
            label: 'Gastos',
            data: points.map((p) => p.expenses),
            backgroundColor: expenseColor,
            borderRadius: 5,
            maxBarThickness: 28,
            order: 2,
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
              title: (items: TooltipItem<'bar' | 'line'>[]) => {
                const idx = items[0]?.dataIndex ?? 0;
                const pt = points[idx];
                return pt ? `${pt.label} ${pt.year}` : '';
              },
              label: (ctx: TooltipItem<'bar' | 'line'>) =>
                ` ${ctx.dataset.label}: ${currencyFmt.format(ctx.parsed.y ?? 0)}`,
              footer: (items: TooltipItem<'bar' | 'line'>[]) => {
                const idx = items[0]?.dataIndex ?? 0;
                const pt = points[idx];
                if (!pt) return '';
                const sign = pt.netFlow >= 0 ? '+' : '';
                return `Fluxo Líquido: ${sign}${currencyFmt.format(pt.netFlow)}`;
              },
            },
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: gridColor },
            border: { display: false },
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
  }, [points, theme]);

  const innerMinWidth = points.length > 16 ? `${points.length * 46}px` : '100%';
  const isDark = theme === 'dark';

  const legendItems = [
    { label: 'Saldo Consolidado', color: isDark ? '#0a84ff' : '#007aff' },
    { label: 'Receita', color: isDark ? '#30d158' : '#0e9f6e' },
    { label: 'Gastos', color: isDark ? '#ff453a' : '#e03e52' },
  ];

  return (
    <div className="report-chart-wrap">
      <div className="report-chart-scroll privacy-value">
        <div className="report-chart-inner" style={{ minWidth: innerMinWidth, height: 295 }}>
          <canvas ref={canvasRef} aria-label="Gráfico de Fluxo de Caixa Detalhado" />
        </div>
      </div>
      <div className="report-chart-legend" aria-label="Legenda do fluxo de caixa">
        {legendItems.map((item) => (
          <span key={item.label} className="report-legend-item">
            <span className="report-legend-dot" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
