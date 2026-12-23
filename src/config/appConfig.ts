import type { DriveFolderConfig, UserSettings } from '@/types/schemas';

export const APP_VERSION = '0.1.1';

export const SCHEMA_COUNT = 6;

export const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

export const ALLOWED_EMAIL = (import.meta.env.VITE_ALLOWED_EMAIL ?? 'pedro.gioia01@gmail.com')
  .trim()
  .toLowerCase();

/**
 * Trava de segurança: o modo de pré-visualização local só existe durante `npm run dev`.
 * Em build de produção (`vite build`), o Vite substitui `import.meta.env.DEV` por `false`
 * e elimina completamente esse trecho do bundle final.
 */
export const IS_DEV_PREVIEW_ALLOWED = import.meta.env.DEV;

export const SETTINGS_STORAGE_KEY = 'mf_pro_settings_v1';

export const DEFAULT_DRIVE_FOLDERS: DriveFolderConfig = {
  bradesco: '1hjBt6u1lI8TiZzrzW0xyk4c0baBriYVo',
  santanderAccount: '1pONsRhK4UJki2_byyAC-TCisNrU4agkp',
  santanderCard: '1kMku59oSYSKKb1Bolh0XkbLLOArazn_s',
};

export const DEFAULT_FIXED_COST_CATEGORIES: string[] = [
  'Moradia',
  'Aluguel',
  'Luz',
  'Internet',
  'Streaming',
  'Sem Parar',
  'Transporte',
];

/**
 * Lista base migrada do protótipo antigo (`Config.js`) + variações reais vistas nos PDFs.
 */
export const DEFAULT_IGNORE_PATTERNS: string[] = [
  'pagamento fatura',
  'pagto fatura',
  'pagamento cartao credito',
  'transf conta',
  'transf. para',
  'transf tit',
  'aplicacao',
  'apl.invest',
  'invest fac',
  'invest.fac',
  'resgate',
  'resgate inv fac',
  'pix bradesco',
  'pix santander',
  'transfe pix',
  'transfe.pix',
  'pix des',
  'pix recebido pedro gioia martins',
  'pix enviado pedro gioia martins',
];

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  glassPreset: 'balanced',
  glassIntensity: 68,
  privacyMode: false,
  fiscalStartDay: 16,
  paretoScope: 'card',
  allowedEmail: ALLOWED_EMAIL,
  driveFolders: { ...DEFAULT_DRIVE_FOLDERS },
  fixedCostCategories: [...DEFAULT_FIXED_COST_CATEGORIES],
  ignorePatterns: [...DEFAULT_IGNORE_PATTERNS],
};

export const MONTHS_SHORT_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
] as const;

export const MONTHS_FULL_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;
