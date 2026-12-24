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
import {
  createYearSeparatorPlugin,
  generateYearAxisLabels,
} from '@/features/reports/chartPlugins';
import type { ProjectionTimeline } from '@/services/analytics/reportStats';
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

interface ProjectionChartProps {
  timeline: ProjectionTimeline;
  theme: ResolvedTheme;
}

export function ProjectionChart({ timeline, theme }: ProjectionChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart<'line'> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
      chartRef.current = null;
    }

    const isDark = theme === 'dark';
    const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.07)';
    const zeroLineColor = isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(15, 23, 42, 0.32)';
    const textColor = isDark ? '#98a0ae' : '#525a6a';
    const strongText = isDark ? '#f5f7fa' : '#0b0d12';

    const histColor = isDark ? '#94a3b8' : '#475569';
    const projColor = isDark ? '#0a84ff' : '#007aff';
    const upperLine = isDark ? 'rgba(48, 209, 88, 0.55)' : 'rgba(14, 159, 110, 0.5)';
    const upperFill = isDark ? 'rgba(48, 209, 88, 0.14)' : 'rgba(14, 159, 110, 0.12)';
    const lowerLine = isDark ? 'rgba(255, 69, 58, 0.55)' : 'rgba(224, 62, 82, 0.5)';
    const lowerFill = isDark ? 'rgba(255, 69, 58, 0.14)' : 'rgba(224, 62, 82, 0.12)';

    chartRef.current = new Chart(canvas, {
      type: 'line',
      data: {
        labels: timeline.labels,
        datasets: [
          {
            label: 'Histórico',
            data: timeline.historical,
            borderColor: histColor,
            backgroundColor: 'transparent',
            borderWidth: 2.2,
            pointRadius: 3,
            pointHoverRadius: 5,
            pointBackgroundColor: histColor,
            tension: 0.32,
          },
          {
            label: 'Projeção Base',
            data: timeline.projected,
            borderColor: projColor,
            backgroundColor: 'transparent',
            borderWidth: 2.4,
            borderDash: [6, 4],
            pointRadius: 2.5,
            pointHoverRadius: 5,
            pointBackgroundColor: projColor,
            tension: 0.32,
          },
          {
            label: 'Cenário Otimista (95%)',
            data: timeline.upper,
            borderColor: upperLine,
            backgroundColor: upperFill,
            borderWidth: 1.2,
            fill: 1,
            pointRadius: 0,
            tension: 0.32,
          },
          {
            label: 'Cenário Conservador (95%)',
            data: timeline.lower,
            borderColor: lowerLine,
            backgroundColor: lowerFill,
            borderWidth: 1.2,
            fill: 1,
            pointRadius: 0,
            tension: 0.32,
          },
        ],
      },
      plugins: [createYearSeparatorPlugin(timeline.years, theme)],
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
            borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.1)',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 12,
            filter: (item: TooltipItem<'line'>) => item.parsed.y !== null,
            callbacks: {
              title: (items: TooltipItem<'line'>[]) => {
                const idx = items[0]?.dataIndex ?? 0;
                const label = timeline.labels[idx] ?? '';
                const year = timeline.years[idx] ?? '';
                return `${label} ${year}`.trim();
              },
              label: (ctx: TooltipItem<'line'>) =>
                ` ${ctx.dataset.label}: ${currencyFmt.format(ctx.parsed.y ?? 0)}`,
            },
          },
        },
        scales: {
          y: {
            grid: {
              color: (ctx) => (ctx.tick.value === 0 ? zeroLineColor : gridColor),
              lineWidth: (ctx) => (ctx.tick.value === 0 ? 1.8 : 1),
            },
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
            labels: generateYearAxisLabels(timeline.years),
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

  const innerMinWidth = timeline.labels.length > 16 ? `${timeline.labels.length * 46}px` : '100%';
  const isDark = theme === 'dark';

  const legendItems = [
    { label: 'Histórico', color: isDark ? '#94a3b8' : '#475569' },
    { label: 'Projeção Base', color: isDark ? '#0a84ff' : '#007aff' },
    { label: 'Otimista (95%)', color: isDark ? '#30d158' : '#0e9f6e' },
    { label: 'Conservador (95%)', color: isDark ? '#ff453a' : '#e03e52' },
  ];

  return (
    <div className="report-chart-wrap">
      <div className="report-chart-scroll privacy-value">
        <div className="report-chart-inner" style={{ minWidth: innerMinWidth, height: 295 }}>
          <canvas ref={canvasRef} aria-label="Gráfico de Projeção Estatística Holt-Winters" />
        </div>
      </div>
      <div className="report-chart-legend" aria-label="Legenda da projeção">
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
