import {
  DEFAULT_CATEGORY_DEFINITIONS,
  DEFAULT_CATEGORY_GROUPS,
} from '@/config/appConfig';
import type {
  CategoryDefinition,
  CategoryGroup,
  ColorFamilyId,
  ResolvedTheme,
  UserSettings,
} from '@/types/schemas';

export const UNGROUPED_GROUP_ID = '__ungrouped__';
export const UNGROUPED_GROUP_LABEL = 'Outros / Sem Grupo';

export interface ColorFamilySpec {
  id: ColorFamilyId;
  label: string;
  representativeLight: string;
  representativeDark: string;
  swatchesLight: string[];
  swatchesDark: string[];
  baseH: number;
  baseS: number;
  baseL: number;
}

/**
 * 9 blocos/famílias de cor harmônicos inspirados na paleta editorial pastel
 * (Claro) com versões correspondentes para o modo Escuro (#090a0d).
 * Nota: `lavender` existe exclusivamente para dados de categorias/grupos.
 */
export const COLOR_FAMILIES: Record<ColorFamilyId, ColorFamilySpec> = {
  mint: {
    id: 'mint',
    label: 'Menta & Sálvia',
    representativeLight: '#4EA282',
    representativeDark: '#30D158',
    swatchesLight: ['#4EA282', '#6FBC9B', '#84C9AB', '#3E8E71', '#5AB292', '#95D2B7', '#357D63', '#7BC1A1'],
    swatchesDark: ['#30D158', '#58D68D', '#7DCEA0', '#2ECC71', '#48C9B0', '#82E0AA', '#27AE60', '#6ADBA3'],
    baseH: 156,
    baseS: 38,
    baseL: 52,
  },
  amber: {
    id: 'amber',
    label: 'Mel, Âmbar & Pêssego',
    representativeLight: '#EEB456',
    representativeDark: '#FFB340',
    swatchesLight: ['#EEB456', '#DF9442', '#EA9468', '#F2C56D', '#D9863B', '#F0AB73', '#E3A44E', '#F5D17F'],
    swatchesDark: ['#FFB340', '#F59E0B', '#FB923C', '#FACC15', '#EA8C2A', '#FDBA74', '#F7B731', '#FDE047'],
    baseH: 36,
    baseS: 80,
    baseL: 62,
  },
  coral: {
    id: 'coral',
    label: 'Coral & Rosa Suave',
    representativeLight: '#E57382',
    representativeDark: '#FF5C6C',
    swatchesLight: ['#E88778', '#E57382', '#D15B6F', '#ED9A8B', '#DC6E7D', '#F0A4A0', '#C85266', '#DF7D8C'],
    swatchesDark: ['#FB7185', '#FF5C6C', '#F43F5E', '#FDA4AF', '#E14E67', '#FF8577', '#E63956', '#FF6B81'],
    baseH: 353,
    baseS: 68,
    baseL: 66,
  },
  sky: {
    id: 'sky',
    label: 'Azul Céu',
    representativeLight: '#6398C8',
    representativeDark: '#38BDF8',
    swatchesLight: ['#6398C8', '#4A7FB0', '#7EB0D4', '#3D6E9E', '#5890C2', '#92BFE0', '#6B9FCF', '#345F8B'],
    swatchesDark: ['#38BDF8', '#0A84FF', '#64D2FF', '#0284C7', '#5AC8FA', '#7DD3FC', '#3B82F6', '#0EA5E9'],
    baseH: 208,
    baseS: 50,
    baseL: 58,
  },
  teal: {
    id: 'teal',
    label: 'Verde-Água & Turquesa',
    representativeLight: '#4E9B97',
    representativeDark: '#2DD4BF',
    swatchesLight: ['#4E9B97', '#3E8788', '#66B3B0', '#317374', '#5CA8A4', '#7EC4C0', '#45918E', '#8FD0CC'],
    swatchesDark: ['#2DD4BF', '#14B8A6', '#22D3EE', '#0D9488', '#5EEAD4', '#67E8F9', '#06B6D4', '#99F6E4'],
    baseH: 176,
    baseS: 34,
    baseL: 48,
  },
  slate: {
    id: 'slate',
    label: 'Azul Ardósia',
    representativeLight: '#5A7491',
    representativeDark: '#7CA2C8',
    swatchesLight: ['#5A7491', '#465F7C', '#748CA8', '#67829E', '#8399B2', '#93A6BC', '#526E8C', '#3A516D'],
    swatchesDark: ['#7CA2C8', '#648CB4', '#9BB8D6', '#88A9CA', '#AEBED2', '#C0CDD9', '#7094B8', '#587BA0'],
    baseH: 212,
    baseS: 24,
    baseL: 50,
  },
  emerald: {
    id: 'emerald',
    label: 'Esmeralda & Oliva',
    representativeLight: '#3D9676',
    representativeDark: '#22C55E',
    swatchesLight: ['#3D9676', '#59AB82', '#77BE95', '#3E8C6E', '#2F7D61', '#6BB38E', '#82C6A0', '#4A9C78'],
    swatchesDark: ['#22C55E', '#4ADE80', '#86EFAC', '#10B981', '#16A34A', '#34D399', '#6EE7B7', '#059669'],
    baseH: 152,
    baseS: 40,
    baseL: 46,
  },
  lavender: {
    id: 'lavender',
    label: 'Lavanda & Violeta Suave',
    representativeLight: '#8B7BC8',
    representativeDark: '#A78BFA',
    swatchesLight: ['#8B7BC8', '#9D8ED1', '#7666B5', '#B0A3DC', '#8A6FC2', '#A288D4', '#6E5CA8', '#C0B4E4'],
    swatchesDark: ['#A78BFA', '#8B5CF6', '#C4B5FD', '#9F7AEA', '#B794F4', '#7C3AED', '#DDD6FE', '#A855F7'],
    baseH: 256,
    baseS: 44,
    baseL: 64,
  },
  mist: {
    id: 'mist',
    label: 'Cinza Névoa',
    representativeLight: '#96A3B2',
    representativeDark: '#7C8594',
    swatchesLight: ['#96A3B2', '#B4BFC9', '#7E8B9B', '#A5B1BE', '#8A96A6', '#C2CCD6', '#727E8E', '#8F9CAA'],
    swatchesDark: ['#7C8594', '#626A77', '#94A0B0', '#6F7785', '#8792A2', '#A6B0BE', '#58606E', '#747E8C'],
    baseH: 212,
    baseS: 14,
    baseL: 64,
  },
};

export const COLOR_FAMILY_ORDER: ColorFamilyId[] = [
  'mint',
  'amber',
  'coral',
  'sky',
  'teal',
  'slate',
  'emerald',
  'lavender',
  'mist',
];

export function normalizeHex(hex: string): string {
  const clean = hex.trim().toUpperCase();
  return /^#[0-9A-F]{6}$/.test(clean) ? clean : '';
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }

  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) {
    r = c;
    g = x;
  } else if (hh < 120) {
    r = x;
    g = c;
  } else if (hh < 180) {
    g = c;
    b = x;
  } else if (hh < 240) {
    g = x;
    b = c;
  } else if (hh < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Gera automaticamente uma contraparte legível no modo Escuro (#090a0d) a partir de um hex Claro. */
export function deriveDarkCounterpart(lightHex: string): string {
  const norm = normalizeHex(lightHex);
  if (!norm) return '#7C8594';
  const { h, s, l } = hexToHsl(norm);
  const darkS = s < 18 ? s : Math.min(92, Math.max(48, s + 16));
  const darkL = s < 18 ? Math.min(72, Math.max(46, l)) : Math.min(74, Math.max(54, l + 8));
  return hslToHex(h, darkS, darkL);
}

export function ensureCategoryGroups(
  settings?: Pick<UserSettings, 'categoryGroups'> | null,
): CategoryGroup[] {
  if (settings?.categoryGroups && settings.categoryGroups.length > 0) {
    return [...settings.categoryGroups].sort((a, b) => a.order - b.order);
  }
  return DEFAULT_CATEGORY_GROUPS.map((g) => ({ ...g }));
}

export function ensureCategoryDefinitions(
  settings?: Pick<UserSettings, 'categoryDefinitions'> | null,
): CategoryDefinition[] {
  if (settings?.categoryDefinitions && settings.categoryDefinitions.length > 0) {
    return settings.categoryDefinitions.map((d) => ({ ...d }));
  }
  return DEFAULT_CATEGORY_DEFINITIONS.map((d) => ({ ...d }));
}

/**
 * Sugere automaticamente o próximo tom harmônico livre dentro de um bloco de cor.
 * Percorre primeiro os swatches curados e, se todos estiverem em uso, gera
 * variações HSL harmônicas até encontrar um par Claro/Escuro inédito.
 */
export function suggestNextColorForFamily(
  familyId: ColorFamilyId,
  usedLightHexes: Iterable<string>,
  usedDarkHexes?: Iterable<string>,
): { color: string; darkColor: string } {
  const family = COLOR_FAMILIES[familyId] ?? COLOR_FAMILIES.slate;
  const usedLight = new Set<string>();
  for (const h of usedLightHexes) {
    const norm = normalizeHex(h);
    if (norm) usedLight.add(norm);
  }
  const usedDark = new Set<string>();
  if (usedDarkHexes) {
    for (const h of usedDarkHexes) {
      const norm = normalizeHex(h);
      if (norm) usedDark.add(norm);
    }
  }

  // 1) Tenta swatches curados da família
  for (let i = 0; i < family.swatchesLight.length; i += 1) {
    const light = normalizeHex(family.swatchesLight[i]);
    const dark = normalizeHex(family.swatchesDark[i] ?? deriveDarkCounterpart(light));
    if (light && !usedLight.has(light) && (!usedDark.has(dark) || usedDark.size === 0)) {
      return { color: light, darkColor: dark };
    }
  }

  // 2) Fallback: geração harmônica infinita em HSL dentro da família
  for (let step = 1; step <= 80; step += 1) {
    const hueOffset = ((step * 7) % 25) - 12; // -12° a +12°
    const satOffset = ((step * 11) % 21) - 10; // -10% a +10%
    const lightOffset = ((step * 9) % 31) - 15; // -15% a +15%
    const candidateLight = hslToHex(
      family.baseH + hueOffset,
      Math.max(family.id === 'mist' ? 8 : 26, Math.min(88, family.baseS + satOffset)),
      Math.max(32, Math.min(76, family.baseL + lightOffset)),
    );
    const candidateDark = deriveDarkCounterpart(candidateLight);
    if (!usedLight.has(candidateLight) && !usedDark.has(candidateDark)) {
      return { color: candidateLight, darkColor: candidateDark };
    }
  }

  // Caso extremo teórico
  const fallback = hslToHex(family.baseH + 3, family.baseS, family.baseL - 8);
  return { color: fallback, darkColor: deriveDarkCounterpart(fallback) };
}

/** Retorna o nome de outra categoria que já usa a mesma cor (case-insensitive), ou null se livre. */
export function findDuplicateColorOwner(
  hex: string,
  excludeCategoryName: string,
  definitions: CategoryDefinition[],
  theme: ResolvedTheme = 'light',
): string | null {
  const target = normalizeHex(hex);
  if (!target) return null;
  const excludeKey = excludeCategoryName.trim().toLowerCase();

  for (const def of definitions) {
    if (def.name.trim().toLowerCase() === excludeKey) continue;
    const defHex = normalizeHex(
      theme === 'dark' ? (def.darkColor ?? deriveDarkCounterpart(def.color)) : def.color,
    );
    if (defHex === target) {
      return def.name;
    }
  }
  return null;
}

export function getCategoryColor(
  category: string,
  theme: ResolvedTheme = 'light',
  categoryDefinitions?: CategoryDefinition[],
): string {
  const defs =
    categoryDefinitions && categoryDefinitions.length > 0
      ? categoryDefinitions
      : DEFAULT_CATEGORY_DEFINITIONS;

  const targetLower = category.trim().toLowerCase();
  const match = defs.find((d) => d.name.trim().toLowerCase() === targetLower);
  if (match) {
    if (theme === 'dark') {
      return normalizeHex(match.darkColor ?? '') || deriveDarkCounterpart(match.color);
    }
    return normalizeHex(match.color) || '#96A3B2';
  }

  // Categoria ad-hoc desconhecida: gera cor determinística única evitando colisão
  const used = new Set(
    defs.map((d) =>
      normalizeHex(theme === 'dark' ? (d.darkColor ?? deriveDarkCounterpart(d.color)) : d.color),
    ),
  );
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) | 0;
  }
  const absHash = Math.abs(hash);
  const familyId = COLOR_FAMILY_ORDER[absHash % (COLOR_FAMILY_ORDER.length - 1)]; // evita cinza
  const family = COLOR_FAMILIES[familyId];
  const hue = family.baseH + ((absHash % 21) - 10);
  const sat = theme === 'dark' ? Math.max(52, family.baseS + 14) : Math.max(36, family.baseS);
  let light = theme === 'dark' ? 62 : 52;
  let candidate = hslToHex(hue, sat, light);
  for (let attempt = 0; attempt < 12 && used.has(candidate); attempt += 1) {
    light = theme === 'dark' ? 54 + ((attempt * 5) % 22) : 40 + ((attempt * 5) % 28);
    candidate = hslToHex(hue + attempt * 4, sat, light);
  }
  return candidate;
}

export interface ResolvedCategoryGroup {
  id: string;
  name: string;
  colorFamily: ColorFamilyId;
  colorLight: string;
  colorDark: string;
  order: number;
}

export function getCategoryGroup(
  category: string,
  groups?: CategoryGroup[],
  definitions?: CategoryDefinition[],
): ResolvedCategoryGroup {
  const effectiveGroups = groups && groups.length > 0 ? groups : DEFAULT_CATEGORY_GROUPS;
  const effectiveDefs =
    definitions && definitions.length > 0 ? definitions : DEFAULT_CATEGORY_DEFINITIONS;

  const targetLower = category.trim().toLowerCase();
  const def = effectiveDefs.find((d) => d.name.trim().toLowerCase() === targetLower);
  if (def?.groupId) {
    const grp = effectiveGroups.find((g) => g.id === def.groupId);
    if (grp) {
      const fam = COLOR_FAMILIES[grp.colorFamily] ?? COLOR_FAMILIES.mist;
      return {
        id: grp.id,
        name: grp.name,
        colorFamily: grp.colorFamily,
        colorLight: fam.representativeLight,
        colorDark: fam.representativeDark,
        order: grp.order,
      };
    }
  }

  return {
    id: UNGROUPED_GROUP_ID,
    name: UNGROUPED_GROUP_LABEL,
    colorFamily: 'mist',
    colorLight: COLOR_FAMILIES.mist.representativeLight,
    colorDark: COLOR_FAMILIES.mist.representativeDark,
    order: 999,
  };
}

export function getGroupColor(
  groupId: string,
  groups?: CategoryGroup[],
  theme: ResolvedTheme = 'light',
): string {
  const effectiveGroups = groups && groups.length > 0 ? groups : DEFAULT_CATEGORY_GROUPS;
  const grp = effectiveGroups.find((g) => g.id === groupId);
  const fam = grp ? (COLOR_FAMILIES[grp.colorFamily] ?? COLOR_FAMILIES.mist) : COLOR_FAMILIES.mist;
  return theme === 'dark' ? fam.representativeDark : fam.representativeLight;
}
