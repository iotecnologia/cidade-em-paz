// Valores fechados dos enums do banco (supabase/migrations/). FONTE ÚNICA para o
// app (/mobile) e o site (/web): ao criar um valor novo numa migração, atualizar aqui.
//
// Esta pasta (/shared) não pode importar nada de React Native, Next.js nem do
// Supabase: só TypeScript puro, para os dois projetos conseguirem usar.

/** enum report_category (0001; 'animais' na 0008). */
export type ReportCategory =
  | 'baile_festa'
  | 'bar_comercio'
  | 'carro_som'
  | 'vizinho'
  | 'evento_obra'
  | 'animais';

/** enum annoyance_level (0001). */
export type AnnoyanceLevel = 'moderado' | 'alto' | 'insuportavel';

/** enum noise_level (0001). */
export type NoiseLevel = 'moderado' | 'alto' | 'muito_alto';
