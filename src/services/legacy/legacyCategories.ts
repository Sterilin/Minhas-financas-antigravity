import { stripDiacritics } from '@/services/pdf/pdfUtils';

export const LEGACY_IGNORED_CATEGORIES = new Set<string>([
  'fatura cartao',
  'movimentacao entre contas',
  'cartao credito',
]);

const LEGACY_CATEGORY_MAP: Record<string, string> = {
  supermercado: 'Mercado',
  mercado: 'Mercado',
  uber: 'Transporte',
  transporte: 'Transporte',
  investimento: 'Investimento',
  internet: 'Internet',
  server: 'Internet',
  casa: 'Moradia',
  aluguel: 'Aluguel',
  'tarifa conta de banco': 'Serviços',
  'cotacao/iof': 'Serviços',
  servicos: 'Serviços',
  'servicos digitais': 'Streaming',
  streaming: 'Streaming',
  restaurante: 'Restaurante',
  alimentacao: 'Alimentação',
  academia: 'Academia',
  farmacia: 'Farmácia',
  saude: 'Saúde',
  festa: 'Festa',
  bar: 'Bar',
  ingresso: 'Ingresso',
  eventos: 'Lazer',
  lazer: 'Lazer',
  lojas: 'Lojas',
  airbnb: 'Airbnb',
  viagem: 'Lazer',
  viagens: 'Lazer',
  'sem parar': 'Sem Parar',
  salario: 'Salário',
  freelance: 'Freelance',
  educacao: 'Educação',
  luz: 'Luz',
  energia: 'Luz',
};

const PASS_THROUGH_TO_RULES = new Set<string>([
  'outros',
  'transacao',
  'pix',
  'cartao',
  'sem categoria',
  '',
]);

export interface NormalizedLegacyCategory {
  category?: string;
  forceIgnore: boolean;
}

/**
 * Unifica variações equivalentes da planilha legado 2019–2025 e sinaliza
 * categorias internas que não devem inflar receitas/despesas.
 */
export function normalizeLegacyCategory(rawCategory?: string): NormalizedLegacyCategory {
  if (!rawCategory) return { forceIgnore: false };
  const norm = stripDiacritics(rawCategory).toLowerCase().replace(/\s+/g, ' ').trim();

  if (LEGACY_IGNORED_CATEGORIES.has(norm)) {
    return { category: rawCategory.trim(), forceIgnore: true };
  }

  if (PASS_THROUGH_TO_RULES.has(norm)) {
    return { forceIgnore: false };
  }

  const mapped = LEGACY_CATEGORY_MAP[norm];
  if (mapped) {
    return { category: mapped, forceIgnore: false };
  }

  return { category: rawCategory.trim(), forceIgnore: false };
}
