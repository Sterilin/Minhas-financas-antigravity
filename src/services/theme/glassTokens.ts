import { MONTHS_FULL_PT } from '@/config/appConfig';
import type { GlassPreset, ResolvedTheme } from '@/types/schemas';

export const GLASS_PRESET_INTENSITY: Record<GlassPreset, number> = {
  frosted: 0,
  subtle: 35,
  balanced: 68,
  liquid: 100,
};

export const GLASS_PRESET_LABELS: Record<GlassPreset, { label: string; hint: string }> = {
  frosted: { label: 'Fosco', hint: 'Sólido e nítido, sem transparência' },
  subtle: { label: 'Sutil', hint: 'Vidro leve com alta leitura' },
  balanced: { label: 'Equilibrado', hint: 'Equilíbrio entre nitidez e transparência' },
  liquid: { label: 'Vidro Intenso', hint: 'Translúcido máximo com reflexo' },
};

export function clampIntensity(value: number): number {
  if (Number.isNaN(value)) return GLASS_PRESET_INTENSITY.balanced;
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function presetToIntensity(preset: GlassPreset): number {
  return GLASS_PRESET_INTENSITY[preset];
}

export function intensityToPreset(intensity: number): GlassPreset {
  const clamped = clampIntensity(intensity);
  if (clamped <= 10) return 'frosted';
  if (clamped <= 50) return 'subtle';
  if (clamped <= 84) return 'balanced';
  return 'liquid';
}

export interface GlassStyleVars {
  '--glass-blur': string;
  '--glass-saturate': string;
  '--glass-bg-alpha': string;
  '--glass-dock-alpha': string;
  '--glass-border-alpha': string;
  '--glass-specular-alpha': string;
  '--glass-shadow-alpha': string;
}

/**
 * Converte a intensidade (0 = Fosco, 100 = Vidro Intenso) em CSS Custom Properties
 * sem depender de classes extras ou Tailwind.
 */
export function computeGlassStyleVars(
  rawIntensity: number,
  theme: ResolvedTheme,
): GlassStyleVars {
  const t = clampIntensity(rawIntensity) / 100;
  const isDark = theme === 'dark';

  const blurPx = Math.round(t * 28);
  const saturatePct = Math.round(100 + t * 95);

  // Quanto maior `t`, mais translúcido fica o vidro (e mais opaco no modo Fosco).
  const bgAlpha = isDark ? 0.96 - t * 0.48 : 0.98 - t * 0.44;
  const dockAlpha = isDark ? 0.97 - t * 0.41 : 0.98 - t * 0.36;
  const borderAlpha = isDark ? 0.14 - t * 0.02 : 0.1 - t * 0.02;
  const specularAlpha = isDark ? 0.04 + t * 0.2 : 0.35 + t * 0.6;
  const shadowAlpha = isDark ? 0.35 + t * 0.15 : 0.05 + t * 0.06;

  return {
    '--glass-blur': `${blurPx}px`,
    '--glass-saturate': `${saturatePct}%`,
    '--glass-bg-alpha': bgAlpha.toFixed(2),
    '--glass-dock-alpha': dockAlpha.toFixed(2),
    '--glass-border-alpha': borderAlpha.toFixed(2),
    '--glass-specular-alpha': specularAlpha.toFixed(2),
    '--glass-shadow-alpha': shadowAlpha.toFixed(2),
  };
}

/**
 * Calcula o rótulo legível do período fiscal vigente dado o dia de início (1 a 28).
 * Ex.: startDay = 16 em 23/dez → "16 Dez → 15 Jan".
 */
export function formatFiscalPeriodLabel(referenceDate: Date, fiscalStartDay: number): string {
  const safeDay = Math.min(28, Math.max(1, Math.round(fiscalStartDay)));
  if (safeDay === 1) {
    return `${MONTHS_FULL_PT[referenceDate.getMonth()]} ${referenceDate.getFullYear()}`;
  }

  const day = referenceDate.getDate();
  const startMonth =
    day >= safeDay ? referenceDate.getMonth() : (referenceDate.getMonth() + 11) % 12;
  const endMonth = (startMonth + 1) % 12;
  const endDay = safeDay - 1;

  const shortMonth = (m: number) => MONTHS_FULL_PT[m].slice(0, 3);
  return `${safeDay} ${shortMonth(startMonth)} → ${endDay} ${shortMonth(endMonth)}`;
}
