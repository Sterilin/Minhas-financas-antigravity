import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORY_DEFINITIONS,
  DEFAULT_CATEGORY_GROUPS,
  DEFAULT_SETTINGS,
} from '@/config/appConfig';
import {
  COLOR_FAMILIES,
  findDuplicateColorOwner,
  getCategoryColor,
  normalizeHex,
  suggestNextColorForFamily,
} from '@/services/analytics/categoryColors';
import { computeComparison } from '@/services/analytics/compareStats';
import { computeDashboardStats } from '@/services/analytics/dashboardStats';
import {
  applyBackupToState,
  buildSafeBackupExport,
  validateAndParseBackupJson,
} from '@/services/backup/backupService';
import {
  applyCategorization,
  detectPaymentMethod,
  extractLearnableRules,
  fallbackCategoryFor,
} from '@/services/categorizer/categorizer';
import { DEFAULT_CATEGORY_RULES } from '@/services/categorizer/defaultRules';
import type { RawParsedTransaction, Transaction } from '@/types/schemas';

describe('v0.11.0 — Cores únicas por categoria & blocos de grupo', () => {
  it('garante 100% de unicidade nos hexes Claro e Escuro de todas as categorias padrão', () => {
    const lightSet = new Set<string>();
    const darkSet = new Set<string>();

    for (const def of DEFAULT_CATEGORY_DEFINITIONS) {
      const l = normalizeHex(def.color);
      const d = normalizeHex(def.darkColor ?? '');
      expect(l).toMatch(/^#[0-9A-F]{6}$/);
      expect(d).toMatch(/^#[0-9A-F]{6}$/);
      expect(lightSet.has(l), `Cor Clara duplicada em ${def.name}: ${l}`).toBe(false);
      expect(darkSet.has(d), `Cor Escura duplicada em ${def.name}: ${d}`).toBe(false);
      lightSet.add(l);
      darkSet.add(d);
    }
  });

  it('sugere novo tom harmônico livre mesmo após esgotar swatches curados (incluindo lavender)', () => {
    const lav = COLOR_FAMILIES.lavender;
    const allUsedLight = [...lav.swatchesLight];
    const allUsedDark = [...lav.swatchesDark];

    const suggestion = suggestNextColorForFamily('lavender', allUsedLight, allUsedDark);
    expect(suggestion.color).toMatch(/^#[0-9A-F]{6}$/);
    expect(allUsedLight.map(normalizeHex)).not.toContain(normalizeHex(suggestion.color));
    expect(allUsedDark.map(normalizeHex)).not.toContain(normalizeHex(suggestion.darkColor));

    // Aviso suave de duplicidade
    expect(findDuplicateColorOwner('#4EA282', 'Nova', DEFAULT_CATEGORY_DEFINITIONS, 'light')).toBe(
      'Mercado',
    );
    expect(findDuplicateColorOwner('#4EA282', 'Mercado', DEFAULT_CATEGORY_DEFINITIONS, 'light')).toBeNull();
    expect(findDuplicateColorOwner('#123456', 'Nova', DEFAULT_CATEGORY_DEFINITIONS, 'light')).toBeNull();

    // Respeita cor personalizada em getCategoryColor
    const customDefs = [
      ...DEFAULT_CATEGORY_DEFINITIONS,
      { name: 'Pets', groupId: 'grp_home_bills', color: '#8B7BC8', darkColor: '#A78BFA' },
    ];
    expect(getCategoryColor('Pets', 'light', customDefs)).toBe('#8B7BC8');
    expect(getCategoryColor('Pets', 'dark', customDefs)).toBe('#A78BFA');
  });
});

describe('v0.11.0 — Métodos de pagamento, fallback neutro & aprendizado privado', () => {
  it('separa paymentMethod da categoria e nunca usa Cartão/Pix como fallback', () => {
    expect(detectPaymentMethod({ description: 'SUPERMERCADO X', source: 'santander_card' }, true)).toBe('card');
    expect(detectPaymentMethod({ description: 'PIX ENVIADO FULANO', source: 'bradesco' }, false)).toBe('pix');
    expect(detectPaymentMethod({ description: 'TED ACADEMIA ABC', source: 'santander_account' }, false)).toBe('ted_doc');
    expect(detectPaymentMethod({ description: 'DOC PAGAMENTO', source: 'bradesco' }, false)).toBe('ted_doc');
    expect(detectPaymentMethod({ description: 'DEBITO AUTOMATICO LUZ', source: 'bradesco' }, false)).toBe('debit_account');
    expect(detectPaymentMethod({ description: 'SAQUE DINHEIRO', source: 'bradesco' }, false)).toBe('other');

    const cardExp: RawParsedTransaction = {
      id: 'u1',
      date: '2026-10-10',
      description: 'LOJA NOVA SEM REGRA',
      amount: 120,
      type: 'expense',
      source: 'santander_card',
    };
    const pixExp: RawParsedTransaction = {
      id: 'u2',
      date: '2026-10-11',
      description: 'PIX ENVIADO LOJA NOVA',
      amount: 80,
      type: 'expense',
      source: 'bradesco',
    };
    const inc: RawParsedTransaction = {
      id: 'u3',
      date: '2026-10-12',
      description: 'DEPOSITO EXEMPLO',
      amount: 500,
      type: 'income',
      source: 'bradesco',
    };

    expect(fallbackCategoryFor(cardExp)).toBe('Sem Categoria');
    expect(fallbackCategoryFor(pixExp)).toBe('Sem Categoria');
    expect(fallbackCategoryFor(inc)).toBe('Receita');
  });

  it('aprende padrões do histórico legado e edições manuais e sugere consolidação de regras', () => {
    const raws: RawParsedTransaction[] = [
      {
        id: 'leg_2025',
        date: '2025-11-10',
        description: 'CANTINA DO BAIRRO EXEMPLO',
        amount: 65,
        type: 'expense',
        source: 'santander_card',
        origin: 'legacy_sheet',
        legacyCategory: 'Restaurante',
      },
      {
        id: 'pdf_2026',
        date: '2026-10-15',
        billingMonth: '2026-10',
        description: 'PAG*CANTINA DO BAIRRO EXEMPLO',
        amount: 72,
        type: 'expense',
        source: 'santander_card',
        origin: 'pdf',
      },
      {
        id: 'man_2026_1',
        date: '2026-09-05',
        billingMonth: '2026-09',
        description: 'FLORICULTURA SOL EXEMPLO',
        amount: 50,
        type: 'expense',
        source: 'bradesco',
      },
      {
        id: 'man_2026_2',
        date: '2026-10-05',
        billingMonth: '2026-10',
        description: 'PIX ENVIADO FLORICULTURA SOL EXEMPLO',
        amount: 55,
        type: 'expense',
        source: 'bradesco',
      },
    ];

    const overrides = {
      man_2026_1: { category: 'Lojas', updatedAt: '2026-10-01T10:00:00Z' },
    };

    const result = applyCategorization(raws, DEFAULT_SETTINGS, DEFAULT_CATEGORY_RULES, overrides);
    const learnedCard = result.find((t) => t.id === 'pdf_2026');
    const learnedPix = result.find((t) => t.id === 'man_2026_2');

    expect(learnedCard?.category).toBe('Restaurante');
    expect(learnedCard?.categorySource).toBe('learned');
    expect(learnedCard?.paymentMethod).toBe('card');

    expect(learnedPix?.category).toBe('Lojas');
    expect(learnedPix?.categorySource).toBe('learned');
    expect(learnedPix?.paymentMethod).toBe('pix');

    const candidates = extractLearnableRules(raws, DEFAULT_CATEGORY_RULES, overrides);
    expect(candidates.some((c) => c.pattern.includes('cantina do bairro') && c.category === 'Restaurante')).toBe(true);
    expect(candidates.some((c) => c.pattern.includes('floricultura sol') && c.category === 'Lojas')).toBe(true);
  });
});

describe('v0.11.0 — Raízes, Pareto, Comparativo Por Grupo & Backup JSON', () => {
  const sampleTxs: Transaction[] = [
    {
      id: 't1',
      date: '2026-10-05',
      fiscalYear: 2026,
      fiscalMonth: 9,
      description: 'SUPERMERCADO A',
      amount: 500,
      type: 'expense',
      source: 'santander_card',
      category: 'Mercado',
      categorySource: 'rule',
      paymentMethod: 'card',
      isIgnored: false,
    },
    {
      id: 't2',
      date: '2026-10-06',
      fiscalYear: 2026,
      fiscalMonth: 9,
      description: 'PIX CONDOMINIO',
      amount: 400,
      type: 'expense',
      source: 'santander_account',
      category: 'Moradia',
      categorySource: 'rule',
      paymentMethod: 'pix',
      isIgnored: false,
    },
    {
      id: 't3',
      date: '2026-10-07',
      fiscalYear: 2026,
      fiscalMonth: 9,
      description: 'ALUGUEL',
      amount: 1200,
      type: 'expense',
      source: 'bradesco',
      category: 'Aluguel',
      categorySource: 'rule',
      paymentMethod: 'ted_doc',
      isIgnored: false,
    },
    {
      id: 't4',
      date: '2026-10-08',
      fiscalYear: 2026,
      fiscalMonth: 9,
      description: 'LOJA DESCONHECIDA',
      amount: 150,
      type: 'expense',
      source: 'santander_card',
      category: 'Sem Categoria',
      categorySource: 'fallback',
      paymentMethod: 'card',
      isIgnored: false,
    },
    {
      id: 't5',
      date: '2025-10-06',
      fiscalYear: 2025,
      fiscalMonth: 9,
      description: 'ALUGUEL ANTIGO',
      amount: 1000,
      type: 'expense',
      source: 'bradesco',
      category: 'Aluguel',
      categorySource: 'legacy',
      paymentMethod: 'ted_doc',
      isIgnored: false,
    },
  ];

  it('agrega Raízes por método/grupo e Pareto por grupo no dashboardStats', () => {
    const allStats = computeDashboardStats({
      transactions: sampleTxs,
      settings: DEFAULT_SETTINGS,
      year: 2026,
      month: 9,
      scope: 'all',
    });

    expect(allStats.consumptionRoots12m.methodTotals.card).toBe(650);
    expect(allStats.consumptionRoots12m.methodTotals.pix).toBe(400);
    expect(allStats.consumptionRoots12m.methodTotals.ted_doc).toBe(1200);
    expect(allStats.consumptionRoots12m.uncategorizedCount).toBe(1);
    expect(allStats.consumptionRoots12m.categories[0]).toBe('Aluguel');

    const homeGroup = allStats.consumptionRoots12m.byGroup.groups.find((g) => g.id === 'grp_home_bills');
    expect(homeGroup?.childCategories).toEqual(['Aluguel', 'Moradia']);
    expect(allStats.consumptionRoots12m.byGroup.series.grp_home_bills[11]).toBe(1600);

    expect(allStats.paretoByGroup.items[0].groupId).toBe('grp_home_bills');
    expect(allStats.paretoByGroup.items[0].current).toBe(1600);
    expect(allStats.paretoByGroup.items[0].children).toHaveLength(2);

    // Filtro por método Pix preserva methodTotals completos mas filtra a série
    const pixStats = computeDashboardStats({
      transactions: sampleTxs,
      settings: DEFAULT_SETTINGS,
      year: 2026,
      month: 9,
      scope: 'all',
      paymentMethodFilter: 'pix',
    });
    expect(pixStats.consumptionRoots12m.totals[11]).toBe(400);
    expect(pixStats.consumptionRoots12m.methodTotals.card).toBe(650);
  });

  it('agrega topGroupDiffs com breakdown de filhas no compareStats', () => {
    const res = computeComparison({
      transactions: sampleTxs,
      granularity: 'monthly',
      sourceFilter: 'all',
      periodA: { year: 2026, index: 9 },
      periodB: { year: 2025, index: 9 },
      categoryGroups: DEFAULT_CATEGORY_GROUPS,
      categoryDefinitions: DEFAULT_CATEGORY_DEFINITIONS,
    });

    expect(res.topGroupDiffs[0].groupId).toBe('grp_home_bills');
    expect(res.topGroupDiffs[0].amountA).toBe(1600);
    expect(res.topGroupDiffs[0].amountB).toBe(1000);
    expect(res.topGroupDiffs[0].delta).toBe(600);
    expect(res.topGroupDiffs[0].children.map((c) => c.category)).toContain('Moradia');
    expect(res.topGroupDiffs[0].children.map((c) => c.category)).toContain('Aluguel');
  });

  it('preserva categoryGroups e categoryDefinitions no roundtrip de Backup JSON', () => {
    const customGroup = { id: 'grp_pets', name: 'Pets', colorFamily: 'lavender' as const, order: 7 };
    const customDef = { name: 'Veterinário', groupId: 'grp_pets', color: '#8B7BC8', darkColor: '#A78BFA' };
    const exported = buildSafeBackupExport({
      settings: {
        ...DEFAULT_SETTINGS,
        categoryGroups: [...DEFAULT_CATEGORY_GROUPS, customGroup],
        categoryDefinitions: [...DEFAULT_CATEGORY_DEFINITIONS, customDef],
      },
      categoryRules: [],
      manualOverrides: {},
      goals: [],
    });

    const parsed = validateAndParseBackupJson(JSON.stringify(exported));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const merged = applyBackupToState(
      {
        settings: DEFAULT_SETTINGS,
        categoryRules: [],
        manualOverrides: {},
        goals: [],
      },
      parsed.preview.payload,
      'merge',
    );
    expect(merged.settings.categoryGroups?.some((g) => g.id === 'grp_pets')).toBe(true);
    expect(merged.settings.categoryDefinitions?.some((d) => d.name === 'Veterinário' && d.color === '#8B7BC8')).toBe(true);

    const replaced = applyBackupToState(
      {
        settings: DEFAULT_SETTINGS,
        categoryRules: [],
        manualOverrides: {},
        goals: [],
      },
      parsed.preview.payload,
      'replace',
    );
    expect(replaced.settings.categoryGroups?.some((g) => g.id === 'grp_pets')).toBe(true);
    expect(replaced.settings.categoryDefinitions?.some((d) => d.name === 'Veterinário')).toBe(true);
  });
});
