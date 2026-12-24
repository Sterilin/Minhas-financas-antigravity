import { describe, expect, it } from 'vitest';
import { computeHoltWintersForecast } from '@/services/analytics/holtWinters';

describe('computeHoltWintersForecast', () => {
  it('recupera exatamente série aditiva linear + sazonal sem ruído (m = 4)', () => {
    const seasonal = [200, -100, -50, -50];
    const baseLevel = 1000;
    const slope = 50;
    const n = 16; // 4 ciclos completos
    const values = Array.from(
      { length: n },
      (_, t) => baseLevel + slope * t + seasonal[t % 4],
    );

    const res = computeHoltWintersForecast(values, { horizon: 4, seasonLength: 4 });
    expect(res.mode).toBe('additive_seasonal');
    expect(res.rmse).toBeLessThan(0.01);

    for (let h = 1; h <= 4; h += 1) {
      const t = n + h - 1;
      const expected = baseLevel + slope * t + seasonal[t % 4];
      expect(Math.abs(res.forecasts[h - 1].base - expected)).toBeLessThan(0.01);
    }
  });

  it('recupera série mensal (m = 12) e preserva o pico sazonal de dezembro', () => {
    const seasonal = [100, -50, -40, -60, -80, -30, 80, -60, -70, -50, -40, 400];
    const baseLevel = 10000;
    const slope = 250;
    const n = 36; // 3 anos completos (Jan..Dez)
    const values = Array.from(
      { length: n },
      (_, t) => baseLevel + slope * t + seasonal[t % 12],
    );

    const res = computeHoltWintersForecast(values, { horizon: 12, seasonLength: 12 });
    expect(res.mode).toBe('additive_seasonal');
    expect(res.rmse).toBeLessThan(0.01);

    // Previsão de Nov (h=11) vs Dez (h=12) deve refletir o salto sazonal de +440 além da tendência (+250)
    const novFc = res.forecasts[10].base;
    const decFc = res.forecasts[11].base;
    expect(decFc - novFc).toBeCloseTo(slope + (seasonal[11] - seasonal[10]), 1);
  });

  it('alarga o intervalo de confiança de 95% conforme o horizonte aumenta em série com ruído', () => {
    const noise = [120, -90, 60, -140, 200, -70, 50, -110, 150, -60, 80, -100];
    const seasonal = [100, -40, -30, -30];
    const values = Array.from({ length: 24 }, (_, t) => {
      return 5000 + 80 * t + seasonal[t % 4] + noise[t % noise.length];
    });

    const res = computeHoltWintersForecast(values, { horizon: 6, seasonLength: 4 });
    expect(res.mode).toBe('additive_seasonal');
    expect(res.residualStdDev).toBeGreaterThan(0);

    for (let i = 0; i < res.forecasts.length; i += 1) {
      const f = res.forecasts[i];
      expect(f.lower).toBeLessThan(f.base);
      expect(f.base).toBeLessThan(f.upper);
      if (i > 0) {
        expect(f.margin).toBeGreaterThan(res.forecasts[i - 1].margin);
      }
    }
  });

  it('usa fallback gracioso linear_trend (3 <= n < 2m) e flat_fallback (n < 3) sem NaN', () => {
    const shortLinear = [1000, 1200, 1450, 1600, 1850, 2100];
    const linRes = computeHoltWintersForecast(shortLinear, { horizon: 4, seasonLength: 12 });
    expect(linRes.mode).toBe('linear_trend');
    expect(linRes.forecasts).toHaveLength(4);
    expect(linRes.forecasts[0].base).toBeGreaterThan(shortLinear[shortLinear.length - 1]);
    expect(linRes.forecasts.every((f) => Number.isFinite(f.base) && Number.isFinite(f.upper))).toBe(
      true,
    );

    const tiny = [3500, 3800];
    const flatRes = computeHoltWintersForecast(tiny, { horizon: 3, seasonLength: 12 });
    expect(flatRes.mode).toBe('flat_fallback');
    expect(flatRes.forecasts.map((f) => f.base)).toEqual([3800, 3800, 3800]);
    expect(flatRes.forecasts.every((f) => f.margin === 0)).toBe(true);

    const empty = computeHoltWintersForecast([], { horizon: 2, seasonLength: 12 });
    expect(empty.mode).toBe('flat_fallback');
    expect(empty.forecasts.map((f) => f.base)).toEqual([0, 0]);
  });
});
