import type { ResolvedTheme } from '@/types/schemas';

/**
 * Paleta neutra e curada por categoria — harmônica em modo Claro (branco)
 * e Escuro (preto profundo Antigravity #090a0d, ZERO roxo/violeta).
 */
const LIGHT_CATEGORY_COLORS: Record<string, string> = {
  Mercado: '#0e9f6e',
  Alimentação: '#10b981',
  Restaurante: '#f59e0b',
  Transporte: '#007aff',
  'Sem Parar': '#0284c7',
  Farmácia: '#14b8a6',
  Saúde: '#0d9488',
  Academia: '#06b6d4',
  Moradia: '#334155',
  Aluguel: '#1e293b',
  Luz: '#eab308',
  Internet: '#475569',
  Streaming: '#64748b',
  Lazer: '#ea580c',
  Festa: '#f97316',
  Bar: '#d97706',
  Ingresso: '#e03e52',
  Lojas: '#52525b',
  Serviços: '#71717a',
  Airbnb: '#e11d48',
  Salário: '#0e9f6e',
  Freelance: '#059669',
  Investimento: '#0284c7',
  Pix: '#64748b',
  Receita: '#10b981',
  Cartão: '#e03e52',
  Outros: '#94a3b8',
};

const DARK_CATEGORY_COLORS: Record<string, string> = {
  Mercado: '#30d158',
  Alimentação: '#34d399',
  Restaurante: '#ff9f0a',
  Transporte: '#0a84ff',
  'Sem Parar': '#38bdf8',
  Farmácia: '#2dd4bf',
  Saúde: '#14b8a6',
  Academia: '#22d3ee',
  Moradia: '#94a3b8',
  Aluguel: '#cbd5e1',
  Luz: '#ffd60a',
  Internet: '#7c8ba1',
  Streaming: '#8e99aa',
  Lazer: '#fb923c',
  Festa: '#f97316',
  Bar: '#fbbf24',
  Ingresso: '#ff453a',
  Lojas: '#a1a1aa',
  Serviços: '#8e8e93',
  Airbnb: '#ff6482',
  Salário: '#30d158',
  Freelance: '#34d399',
  Investimento: '#64d2ff',
  Pix: '#8e99aa',
  Receita: '#30d158',
  Cartão: '#ff453a',
  Outros: '#636366',
};

const FALLBACK_SWATCHES_LIGHT = ['#007aff', '#0e9f6e', '#d97706', '#e03e52', '#475569', '#0284c7'];
const FALLBACK_SWATCHES_DARK = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#94a3b8', '#64d2ff'];

export function getCategoryColor(category: string, theme: ResolvedTheme = 'light'): string {
  const palette = theme === 'dark' ? DARK_CATEGORY_COLORS : LIGHT_CATEGORY_COLORS;
  if (palette[category]) return palette[category];

  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) | 0;
  }
  const swatches = theme === 'dark' ? FALLBACK_SWATCHES_DARK : FALLBACK_SWATCHES_LIGHT;
  return swatches[Math.abs(hash) % swatches.length];
}
