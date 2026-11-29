// Medição qualitativa do barulho pelo microfone (opcional no relato).
//
// O microfone do celular devolve dBFS: um nível RELATIVO ao máximo que o próprio
// aparelho consegue captar (0 = saturado, -160 = silêncio). Sem calibração, e cada
// modelo tem ganho automático diferente, então:
// - o número NUNCA aparece na tela (regra 8: nada de "dB");
// - usamos o percentil 90 das amostras (um pico isolado não infla o resultado);
// - os limites são conservadores: na dúvida, cai na faixa mais baixa.
// Ajustar os limites depois do teste em campo, sempre aqui.
import type { NoiseLevel } from '@/types/database';

/** Duração total da medição. */
export const NOISE_MEASURE_DURATION_MS = 5_000;

/** Início descartado: o microfone leva alguns instantes para estabilizar. */
export const NOISE_WARMUP_MS = 300;

/** Intervalo entre duas leituras do nível. */
export const NOISE_SAMPLE_INTERVAL_MS = 100;

/** Mínimo de leituras válidas para o resultado valer alguma coisa. */
export const NOISE_MIN_SAMPLES = 10;

/** Percentil usado como "nível típico alto" da medição (0 a 1). */
export const NOISE_PERCENTILE = 0.9;

/** Limite inferior (em dBFS, uso interno) de cada faixa. Abaixo de `moderado` → sem medição. */
export const NOISE_BAND_MIN_DBFS = {
  muito_alto: -10,
  alto: -20,
  moderado: -45,
} as const satisfies Record<NoiseLevel, number>;

/** Percentil `p` (0 a 1) de uma lista de números, pelo método do valor mais próximo. */
export function percentile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[index];
}

/**
 * Converte as leituras em faixa qualitativa.
 * - `undefined`: leituras insuficientes (o aparelho não entregou o nível);
 * - `null`: o microfone captou pouco som — o relato vai sem medição;
 * - senão, a faixa do enum noise_level.
 */
export function noiseLevelFromSamples(samples: readonly number[]): NoiseLevel | null | undefined {
  if (samples.length < NOISE_MIN_SAMPLES) return undefined;
  const value = percentile(samples, NOISE_PERCENTILE);
  if (value >= NOISE_BAND_MIN_DBFS.muito_alto) return 'muito_alto';
  if (value >= NOISE_BAND_MIN_DBFS.alto) return 'alto';
  if (value >= NOISE_BAND_MIN_DBFS.moderado) return 'moderado';
  return null;
}
