import { round2 } from '@/services/pdf/pdfUtils';

export type HoltWintersMode = 'additive_seasonal' | 'linear_trend' | 'flat_fallback';

export interface HoltWintersOptions {
  /** Quantidade de períodos futuros a projetar (1..24). */
  horizon: number;
  /** Tamanho do ciclo sazonal (12 para mensal, 4 para trimestral). */
  seasonLength: number;
  /** Multiplicador do intervalo de confiança (1.96 = 95%). */
  confidenceZ?: number;
}

export interface HoltWintersForecastPoint {
  step: number;
  base: number;
  upper: number;
  lower: number;
  margin: number;
}

export interface HoltWintersResult {
  mode: HoltWintersMode;
  seasonLength: number;
  observationsUsed: number;
  parameters: {
    alpha: number;
    beta: number;
    gamma: number;
    phi: number;
  };
  rmse: number;
  residualStdDev: number;
  lastObserved: number;
  lastLevel: number;
  lastTrend: number;
  fittedValues: number[];
  forecasts: HoltWintersForecastPoint[];
}

const SEASONAL_ALPHAS = [0.15, 0.3, 0.5, 0.75] as const;
const SEASONAL_BETAS = [0.05, 0.15, 0.3] as const;
const SEASONAL_GAMMAS = [0.05, 0.15, 0.3] as const;
const SEASONAL_PHIS = [0.9, 0.96, 1.0] as const;

const TREND_ALPHAS = [0.2, 0.4, 0.6, 0.8] as const;
const TREND_BETAS = [0.05, 0.15, 0.3] as const;
const TREND_PHIS = [0.85, 0.95, 1.0] as const;

function sanitizeFinite(values: number[]): number[] {
  return values.map((v) => (Number.isFinite(v) ? v : 0));
}

function runAdditiveSeasonalPass(
  y: number[],
  initLevel: number,
  initTrend: number,
  initSeasonals: number[],
  alpha: number,
  beta: number,
  gamma: number,
  phi: number,
): { sse: number; level: number; trend: number; seasonals: number[]; fitted: number[] } {
  const seasonals = [...initSeasonals];
  const fitted: number[] = [];
  let level = initLevel;
  let trend = initTrend;
  let sse = 0;

  for (let t = 0; t < y.length; t += 1) {
    const sPrev = seasonals[t];
    const yHat = level + phi * trend + sPrev;
    const err = y[t] - yHat;
    sse += err * err;
    fitted.push(yHat);

    const nextLevel = alpha * (y[t] - sPrev) + (1 - alpha) * (level + phi * trend);
    const nextTrend = beta * (nextLevel - level) + (1 - beta) * phi * trend;
    const nextSeasonal = gamma * (y[t] - nextLevel) + (1 - gamma) * sPrev;

    seasonals.push(nextSeasonal);
    level = nextLevel;
    trend = nextTrend;
  }

  return { sse, level, trend, seasonals, fitted };
}

function runLinearTrendPass(
  y: number[],
  initLevel: number,
  initTrend: number,
  alpha: number,
  beta: number,
  phi: number,
): { sse: number; level: number; trend: number; fitted: number[] } {
  const fitted: number[] = [];
  let level = initLevel;
  let trend = initTrend;
  let sse = 0;

  for (let t = 0; t < y.length; t += 1) {
    const yHat = level + phi * trend;
    const err = y[t] - yHat;
    sse += err * err;
    fitted.push(yHat);

    const nextLevel = alpha * y[t] + (1 - alpha) * (level + phi * trend);
    const nextTrend = beta * (nextLevel - level) + (1 - beta) * phi * trend;

    level = nextLevel;
    trend = nextTrend;
  }

  return { sse, level, trend, fitted };
}

function olsInitialTrendAndIntercept(y: number[], maxPoints: number): {
  slope: number;
  intercept: number;
} {
  const k = Math.min(maxPoints, y.length);
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumXY = 0;

  for (let i = 0; i < k; i += 1) {
    sumX += i;
    sumY += y[i];
    sumXX += i * i;
    sumXY += i * y[i];
  }

  const denom = k * sumXX - sumX * sumX;
  const slope = denom === 0 ? 0 : (k * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / k;
  return { slope, intercept };
}

/**
 * Modelo estatístico real de Suavização Exponencial Holt-Winters Aditivo (ETS(A,A,A) / ETS(A,Ad,A))
 * com otimização por busca em grade dos hiperparâmetros (α, β, γ, φ) e variância exata de
 * previsão multi-passos para o intervalo de confiança.
 *
 * - `n >= 2m`: Holt-Winters Aditivo completo (nível + tendência amortecida + sazonalidade)
 * - `3 <= n < 2m`: Holt Linear amortecido (nível + tendência, sem sazonalidade)
 * - `n < 3`: fallback plano mantendo o último valor observado
 */
export function computeHoltWintersForecast(
  rawValues: number[],
  options: HoltWintersOptions,
): HoltWintersResult {
  const y = sanitizeFinite(rawValues);
  const n = y.length;
  const horizon = Math.max(1, Math.min(24, Math.floor(options.horizon)));
  const m = Math.max(2, Math.floor(options.seasonLength));
  const z = options.confidenceZ ?? 1.96;

  if (n === 0) {
    return {
      mode: 'flat_fallback',
      seasonLength: m,
      observationsUsed: 0,
      parameters: { alpha: 0, beta: 0, gamma: 0, phi: 1 },
      rmse: 0,
      residualStdDev: 0,
      lastObserved: 0,
      lastLevel: 0,
      lastTrend: 0,
      fittedValues: [],
      forecasts: Array.from({ length: horizon }, (_, idx) => ({
        step: idx + 1,
        base: 0,
        upper: 0,
        lower: 0,
        margin: 0,
      })),
    };
  }

  const lastObserved = round2(y[n - 1]);

  if (n < 3) {
    return {
      mode: 'flat_fallback',
      seasonLength: m,
      observationsUsed: n,
      parameters: { alpha: 0, beta: 0, gamma: 0, phi: 1 },
      rmse: 0,
      residualStdDev: 0,
      lastObserved,
      lastLevel: lastObserved,
      lastTrend: 0,
      fittedValues: y.map((v) => round2(v)),
      forecasts: Array.from({ length: horizon }, (_, idx) => ({
        step: idx + 1,
        base: lastObserved,
        upper: lastObserved,
        lower: lastObserved,
        margin: 0,
      })),
    };
  }

  if (n >= 2 * m) {
    // Inicialização clássica aditiva para recuperar nível, tendência e sazonalidade centrada em 0
    let firstCycleSum = 0;
    let trendSum = 0;
    for (let i = 0; i < m; i += 1) {
      firstCycleSum += y[i];
      trendSum += y[i + m] - y[i];
    }
    const l0 = firstCycleSum / m;
    const t0 = trendSum / (m * m);
    const halfSpan = (m - 1) / 2;

    const rawSeasonals: number[] = [];
    let sSum = 0;
    for (let i = 0; i < m; i += 1) {
      const s = y[i] - (l0 + (i - halfSpan) * t0);
      rawSeasonals.push(s);
      sSum += s;
    }
    const sMean = sSum / m;
    const initSeasonals = rawSeasonals.map((s) => s - sMean);
    const initLevel = l0 - (halfSpan + 1) * t0;

    let bestSse = Number.POSITIVE_INFINITY;
    let bestParams = { alpha: 0.3, beta: 0.1, gamma: 0.1, phi: 0.96 };
    let bestRun = runAdditiveSeasonalPass(
      y,
      initLevel,
      t0,
      initSeasonals,
      bestParams.alpha,
      bestParams.beta,
      bestParams.gamma,
      bestParams.phi,
    );
    bestSse = bestRun.sse;

    for (const alpha of SEASONAL_ALPHAS) {
      for (const beta of SEASONAL_BETAS) {
        for (const gamma of SEASONAL_GAMMAS) {
          for (const phi of SEASONAL_PHIS) {
            const run = runAdditiveSeasonalPass(y, initLevel, t0, initSeasonals, alpha, beta, gamma, phi);
            if (Number.isFinite(run.sse) && run.sse < bestSse) {
              bestSse = run.sse;
              bestRun = run;
              bestParams = { alpha, beta, gamma, phi };
            }
          }
        }
      }
    }

    const rmseRaw = Math.sqrt(bestSse / n);
    const sigmaRaw = Math.sqrt(bestSse / Math.max(1, n - 4));
    const sigmaSq = sigmaRaw * sigmaRaw;
    const { alpha, beta, gamma, phi } = bestParams;

    const forecasts: HoltWintersForecastPoint[] = [];
    let cumPhi = 0;
    let phiPow = 1;
    let sumPsiSq = 0;

    for (let h = 1; h <= horizon; h += 1) {
      phiPow *= phi;
      cumPhi += phiPow;

      const seasonal = bestRun.seasonals[n + ((h - 1) % m)];
      const base = round2(bestRun.level + cumPhi * bestRun.trend + seasonal);
      const variance = sigmaSq * (1 + sumPsiSq);
      const margin = round2(z * Math.sqrt(Math.max(0, variance)));

      forecasts.push({
        step: h,
        base,
        upper: round2(base + margin),
        lower: round2(base - margin),
        margin,
      });

      const psiH = alpha + alpha * beta * cumPhi + (h % m === 0 ? gamma : 0);
      sumPsiSq += psiH * psiH;
    }

    return {
      mode: 'additive_seasonal',
      seasonLength: m,
      observationsUsed: n,
      parameters: bestParams,
      rmse: round2(rmseRaw),
      residualStdDev: round2(sigmaRaw),
      lastObserved,
      lastLevel: round2(bestRun.level),
      lastTrend: round2(bestRun.trend),
      fittedValues: bestRun.fitted.map((v) => round2(v)),
      forecasts,
    };
  }

  // Holt Linear amortecido ETS(A,A,N) quando há entre 3 e 2m-1 observações
  const { slope: t0, intercept } = olsInitialTrendAndIntercept(y, 6);
  const initLevel = intercept - t0;

  let bestSse = Number.POSITIVE_INFINITY;
  let bestParams = { alpha: 0.4, beta: 0.15, gamma: 0, phi: 0.95 };
  let bestRun = runLinearTrendPass(y, initLevel, t0, bestParams.alpha, bestParams.beta, bestParams.phi);
  bestSse = bestRun.sse;

  for (const alpha of TREND_ALPHAS) {
    for (const beta of TREND_BETAS) {
      for (const phi of TREND_PHIS) {
        const run = runLinearTrendPass(y, initLevel, t0, alpha, beta, phi);
        if (Number.isFinite(run.sse) && run.sse < bestSse) {
          bestSse = run.sse;
          bestRun = run;
          bestParams = { alpha, beta, gamma: 0, phi };
        }
      }
    }
  }

  const rmseRaw = Math.sqrt(bestSse / n);
  const sigmaRaw = Math.sqrt(bestSse / Math.max(1, n - 2));
  const sigmaSq = sigmaRaw * sigmaRaw;
  const { alpha, beta, phi } = bestParams;

  const forecasts: HoltWintersForecastPoint[] = [];
  let cumPhi = 0;
  let phiPow = 1;
  let sumPsiSq = 0;

  for (let h = 1; h <= horizon; h += 1) {
    phiPow *= phi;
    cumPhi += phiPow;

    const base = round2(bestRun.level + cumPhi * bestRun.trend);
    const variance = sigmaSq * (1 + sumPsiSq);
    const margin = round2(z * Math.sqrt(Math.max(0, variance)));

    forecasts.push({
      step: h,
      base,
      upper: round2(base + margin),
      lower: round2(base - margin),
      margin,
    });

    const psiH = alpha + alpha * beta * cumPhi;
    sumPsiSq += psiH * psiH;
  }

  return {
    mode: 'linear_trend',
    seasonLength: m,
    observationsUsed: n,
    parameters: bestParams,
    rmse: round2(rmseRaw),
    residualStdDev: round2(sigmaRaw),
    lastObserved,
    lastLevel: round2(bestRun.level),
    lastTrend: round2(bestRun.trend),
    fittedValues: bestRun.fitted.map((v) => round2(v)),
    forecasts,
  };
}
