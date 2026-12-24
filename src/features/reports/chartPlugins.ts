import type { Chart, Plugin } from 'chart.js';
import type { ResolvedTheme } from '@/types/schemas';

/**
 * Gera rótulos de ano centralizados para o eixo X secundário (`x2`).
 */
export function generateYearAxisLabels(years: number[]): string[] {
  const labels = new Array<string>(years.length).fill('');
  let start = 0;
  for (let i = 0; i <= years.length; i += 1) {
    if (i === years.length || years[i] !== years[start]) {
      const mid = Math.floor((start + (i - 1)) / 2);
      if (mid >= 0 && mid < labels.length) {
        labels[mid] = String(years[start]);
      }
      start = i;
    }
  }
  return labels;
}

/**
 * Plugin Chart.js que desenha divisórias verticais tracejadas sempre que o ano muda.
 */
export function createYearSeparatorPlugin(years: number[], theme: ResolvedTheme): Plugin {
  return {
    id: 'yearSeparator',
    afterDraw(chart: Chart) {
      if (!years || years.length < 2) return;
      const xScale = chart.scales.x;
      const { chartArea, ctx } = chart;
      if (!xScale || !chartArea) return;

      ctx.save();
      ctx.beginPath();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle =
        theme === 'dark' ? 'rgba(255, 255, 255, 0.22)' : 'rgba(15, 23, 42, 0.18)';
      ctx.setLineDash([5, 5]);

      for (let i = 1; i < years.length; i += 1) {
        if (years[i] !== years[i - 1]) {
          const xPos = (xScale.getPixelForValue(i - 1) + xScale.getPixelForValue(i)) / 2;
          ctx.moveTo(xPos, chartArea.top);
          ctx.lineTo(xPos, chartArea.bottom);
        }
      }

      ctx.stroke();
      ctx.restore();
    },
  };
}
