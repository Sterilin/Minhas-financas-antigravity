import { describe, expect, it } from 'vitest';
import {
  computeGlassStyleVars,
  formatFiscalPeriodLabel,
  intensityToPreset,
  presetToIntensity,
} from '@/services/theme/glassTokens';

describe('Liquid Glass tokens', () => {
  it('mapeia presets para intensidades corretamente', () => {
    expect(presetToIntensity('frosted')).toBe(0);
    expect(presetToIntensity('balanced')).toBe(68);
    expect(presetToIntensity('liquid')).toBe(100);

    expect(intensityToPreset(0)).toBe('frosted');
    expect(intensityToPreset(35)).toBe('subtle');
    expect(intensityToPreset(68)).toBe('balanced');
    expect(intensityToPreset(100)).toBe('liquid');
  });

  it('gera blur 0px e alta opacidade no modo Fosco (0%)', () => {
    const light = computeGlassStyleVars(0, 'light');
    const dark = computeGlassStyleVars(0, 'dark');

    expect(light['--glass-blur']).toBe('0px');
    expect(Number(light['--glass-bg-alpha'])).toBeGreaterThanOrEqual(0.95);
    expect(dark['--glass-blur']).toBe('0px');
    expect(Number(dark['--glass-bg-alpha'])).toBeGreaterThanOrEqual(0.95);
  });

  it('gera blur máximo e transparência no modo Vidro Intenso (100%)', () => {
    const light = computeGlassStyleVars(100, 'light');
    const dark = computeGlassStyleVars(100, 'dark');

    expect(light['--glass-blur']).toBe('28px');
    expect(Number(light['--glass-bg-alpha'])).toBeLessThan(0.6);
    expect(dark['--glass-blur']).toBe('28px');
    expect(Number(dark['--glass-bg-alpha'])).toBeLessThan(0.55);
  });

  it('calcula o rótulo do período fiscal corretamente', () => {
    expect(formatFiscalPeriodLabel(new Date(2026, 11, 23), 16)).toBe('16 Dez → 15 Jan');
    expect(formatFiscalPeriodLabel(new Date(2026, 11, 10), 16)).toBe('16 Nov → 15 Dez');
    expect(formatFiscalPeriodLabel(new Date(2026, 0, 5), 1)).toBe('Janeiro 2026');
  });
});
