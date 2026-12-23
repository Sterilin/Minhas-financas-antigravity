import type { CategoryRule } from '@/types/schemas';

export const KNOWN_CATEGORIES = [
  'Alimentação',
  'Mercado',
  'Restaurante',
  'Transporte',
  'Sem Parar',
  'Farmácia',
  'Academia',
  'Moradia',
  'Aluguel',
  'Luz',
  'Internet',
  'Streaming',
  'Lazer',
  'Festa',
  'Bar',
  'Ingresso',
  'Lojas',
  'Serviços',
  'Airbnb',
  'Salário',
  'Freelance',
  'Investimento',
  'Pix',
  'Receita',
  'Cartão',
  'Outros',
] as const;

/**
 * Dicionário inicial genérico (ZERO nomes pessoais).
 * Você pode editar, desativar ou criar novas regras na aba "Enviar PDF → Regras".
 */
export const DEFAULT_CATEGORY_RULES: CategoryRule[] = [
  // Entradas e receitas
  { id: 'rule-salary', pattern: 'salario', matchType: 'contains', category: 'Salário', priority: 100, enabled: true },
  { id: 'rule-salary-bradesco', pattern: 'transf saldo c/sal', matchType: 'contains', category: 'Salário', priority: 95, enabled: true },
  { id: 'rule-yield', pattern: 'remuneracao aplicacao', matchType: 'contains', category: 'Investimento', priority: 95, enabled: true },
  { id: 'rule-yield-brad', pattern: 'rentab.invest', matchType: 'contains', category: 'Investimento', priority: 95, enabled: true },

  // Transporte
  { id: 'rule-uber', pattern: 'uber', matchType: 'contains', category: 'Transporte', priority: 90, enabled: true },
  { id: 'rule-99', pattern: '99app', matchType: 'contains', category: 'Transporte', priority: 90, enabled: true },
  { id: 'rule-semparar', pattern: 'sem parar', matchType: 'contains', category: 'Sem Parar', priority: 92, enabled: true },
  { id: 'rule-parking', pattern: 'estacionamento', matchType: 'contains', category: 'Transporte', priority: 85, enabled: true },
  { id: 'rule-bus', pattern: 'passagens', matchType: 'contains', category: 'Transporte', priority: 80, enabled: true },
  { id: 'rule-transit', pattern: 'ponto certo', matchType: 'contains', category: 'Transporte', priority: 78, enabled: true },

  // Saúde e bem-estar
  { id: 'rule-drogasil', pattern: 'drogasil', matchType: 'contains', category: 'Farmácia', priority: 90, enabled: true },
  { id: 'rule-raia', pattern: 'raia', matchType: 'contains', category: 'Farmácia', priority: 90, enabled: true },
  { id: 'rule-drogaria', pattern: 'drogaria', matchType: 'contains', category: 'Farmácia', priority: 88, enabled: true },
  { id: 'rule-farmacia', pattern: 'farmacia', matchType: 'contains', category: 'Farmácia', priority: 88, enabled: true },
  { id: 'rule-gym', pattern: 'smart fit', matchType: 'contains', category: 'Academia', priority: 88, enabled: true },

  // Assinaturas e serviços digitais
  { id: 'rule-apple', pattern: 'apple com/bill', matchType: 'contains', category: 'Streaming', priority: 88, enabled: true },
  { id: 'rule-google-one', pattern: 'google one', matchType: 'contains', category: 'Streaming', priority: 88, enabled: true },
  { id: 'rule-netflix', pattern: 'netflix', matchType: 'contains', category: 'Streaming', priority: 90, enabled: true },
  { id: 'rule-spotify', pattern: 'spotify', matchType: 'contains', category: 'Streaming', priority: 90, enabled: true },
  { id: 'rule-steam', pattern: 'steam', matchType: 'contains', category: 'Lazer', priority: 86, enabled: true },

  // Alimentação
  { id: 'rule-ifood', pattern: 'ifood', matchType: 'contains', category: 'Restaurante', priority: 90, enabled: true },
  { id: 'rule-sushi', pattern: 'sushi', matchType: 'contains', category: 'Restaurante', priority: 84, enabled: true },
  { id: 'rule-burger', pattern: 'burger', matchType: 'contains', category: 'Restaurante', priority: 84, enabled: true },
  { id: 'rule-restaura', pattern: 'restaura', matchType: 'contains', category: 'Restaurante', priority: 82, enabled: true },
  { id: 'rule-lanchonete', pattern: 'lanchonete', matchType: 'contains', category: 'Restaurante', priority: 82, enabled: true },
  { id: 'rule-cafe', pattern: 'cafe', matchType: 'contains', category: 'Alimentação', priority: 75, enabled: true },
  { id: 'rule-gelateria', pattern: 'gelateria', matchType: 'contains', category: 'Alimentação', priority: 78, enabled: true },
  { id: 'rule-mercado', pattern: 'mercado', matchType: 'contains', category: 'Mercado', priority: 84, enabled: true },
  { id: 'rule-padaria', pattern: 'padaria', matchType: 'contains', category: 'Mercado', priority: 82, enabled: true },

  // Lazer & eventos
  { id: 'rule-ingresse', pattern: 'ingresse', matchType: 'contains', category: 'Ingresso', priority: 88, enabled: true },
  { id: 'rule-ingresso', pattern: 'ingresso com', matchType: 'contains', category: 'Ingresso', priority: 88, enabled: true },
  { id: 'rule-cinema', pattern: 'cinema', matchType: 'contains', category: 'Lazer', priority: 86, enabled: true },
  { id: 'rule-kinoplex', pattern: 'kinoplex', matchType: 'contains', category: 'Lazer', priority: 86, enabled: true },
  { id: 'rule-bar', pattern: 'bar ', matchType: 'contains', category: 'Bar', priority: 72, enabled: true },
  { id: 'rule-izakaya', pattern: 'izakaya', matchType: 'contains', category: 'Restaurante', priority: 82, enabled: true },
  { id: 'rule-airbnb', pattern: 'airbnb', matchType: 'contains', category: 'Airbnb', priority: 90, enabled: true },

  // Moradia, compras & serviços
  { id: 'rule-ultragaz', pattern: 'ultragaz', matchType: 'contains', category: 'Moradia', priority: 86, enabled: true },
  { id: 'rule-anuidade', pattern: 'anuidade', matchType: 'contains', category: 'Serviços', priority: 86, enabled: true },
  { id: 'rule-multicoisas', pattern: 'multicoisas', matchType: 'contains', category: 'Lojas', priority: 82, enabled: true },
  { id: 'rule-barbearia', pattern: 'barbeir', matchType: 'contains', category: 'Serviços', priority: 80, enabled: true },
  { id: 'rule-shopee', pattern: 'shopee', matchType: 'contains', category: 'Lojas', priority: 82, enabled: true },
  { id: 'rule-mercadolivre', pattern: 'mercadolivre', matchType: 'contains', category: 'Lojas', priority: 82, enabled: true },
  { id: 'rule-amazon', pattern: 'amazon', matchType: 'contains', category: 'Lojas', priority: 82, enabled: true },
];
