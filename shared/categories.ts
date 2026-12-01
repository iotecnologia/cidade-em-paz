// Opções fechadas dos fluxos de denúncia. Os `value` são IDÊNTICOS aos enums do banco
// (supabase/migrations/); o tipo garante que não exista valor fora deles.
// FONTE ÚNICA: usado pelo app (/mobile) e pelo site (/web).
import type { AnnoyanceLevel, NoiseLevel, ReportCategory } from './enums';

export type Option<T extends string> = {
  value: T;
  emoji: string;
  label: string;
};

/** Categoria da fonte do barulho (enum report_category). */
export const REPORT_CATEGORIES: readonly Option<ReportCategory>[] = [
  { value: 'baile_festa', emoji: '🎉', label: 'Baile / festa' },
  { value: 'bar_comercio', emoji: '🍻', label: 'Bar / comércio' },
  { value: 'carro_som', emoji: '🚗', label: 'Carro de som' },
  { value: 'vizinho', emoji: '🏠', label: 'Vizinho' },
  { value: 'evento_obra', emoji: '🏗️', label: 'Evento / obra' },
  // 0008_category_animals.sql — 6ª opção, fecha a grade 2 × 3 do ReportSheet.
  { value: 'animais', emoji: '🐕', label: 'Animais / latidos' },
];

/** Termômetro de incômodo escolhido pelo morador (enum annoyance_level). */
export const ANNOYANCE_LEVELS: readonly Option<AnnoyanceLevel>[] = [
  { value: 'moderado', emoji: '😐', label: 'Incomoda' },
  { value: 'alto', emoji: '😣', label: 'Incomoda muito' },
  { value: 'insuportavel', emoji: '😫', label: 'Insuportável' },
];

/**
 * Faixa qualitativa medida pelo microfone (enum noise_level). Opcional.
 * Não é medição oficial: nunca exibir "dB" na interface.
 */
export const NOISE_LEVELS: readonly Option<NoiseLevel>[] = [
  { value: 'moderado', emoji: '🔉', label: 'Moderado' },
  { value: 'alto', emoji: '🔊', label: 'Alto' },
  { value: 'muito_alto', emoji: '📢', label: 'Muito alto' },
];

/** Busca a opção pelo valor do enum (ex.: para exibir rótulo e emoji no Dossiê). */
export function findOption<T extends string>(
  options: readonly Option<T>[],
  value: T,
): Option<T> | undefined {
  return options.find((option) => option.value === value);
}
