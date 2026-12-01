// Dossiê (retorno de get_alert) e as regras de exibição comuns ao app e ao site.
// FONTE ÚNICA: usado pelo app (/mobile) e pelo site (/web), para as regras 12 e 15
// (contagem absoluta; número sempre com a janela de tempo certa) não divergirem.
import type { ReportCategory } from './enums';
import { type Confirmation, confirmationPhrase } from './legal';

/**
 * k-anonimato (regra 13): mínimo de moradores distintos para um número aparecer.
 * ESPELHA public.k_anonymity_min() (supabase/migrations/0003_k_anonymity.sql) — quem
 * aplica a regra é o backend; aqui serve só para textos.
 */
export const K_ANONYMITY_MIN = 3;

/**
 * Raio (m) em que o backend conta os moradores do quórum (ST_DWithin 150 no
 * create_report / get_alert). O mapa do site desenha a região com este raio.
 */
export const QUORUM_RADIUS_M = 150;

/** Retorno de get_alert (0001; k-anonimato na 0004; janela de 1 hora na 0006). */
export type AlertDetails = {
  id: string;
  /** Nome do bairro; null enquanto a tabela de bairros estiver vazia. */
  neighborhood: string | null;
  /** Centro da célula do alerta. NUNCA exibir (regra 8: nada que pareça endereço). */
  lat: number;
  lng: number;
  created_at: string;
  last_report_at: string;
  is_active: boolean;
  /** Sempre >= 6: o alerta só nasce com o quórum. */
  peak_users: number;
  /** Moradores distintos na última hora; null abaixo do k-anonimato. */
  users_last_hour: number | null;
  /**
   * Moradores únicos por categoria. A soma pode passar do total de moradores:
   * exibir só contagem absoluta, NUNCA porcentagem. Categorias abaixo do
   * k-anonimato não vêm na resposta.
   */
  categories: Partial<Record<ReportCategory, number>>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id fora do formato UUID nunca existe: nem vale chamar o servidor. */
export function isAlertId(id: string): boolean {
  return UUID_PATTERN.test(id);
}

/** Formata um dia ("28/11"). App e site passam o seu (o site fixa o fuso de Brasília). */
export type DayFormatter = (date: Date) => string;

/**
 * Número de moradores para o script e o compartilhamento, sempre com a janela certa
 * (regra 15): última hora quando há pelo menos K; senão o pico do alerta ("últimas
 * horas"); alerta encerrado cita o dia.
 */
export function alertConfirmation(alert: AlertDetails, formatDay: DayFormatter): Confirmation {
  if (!alert.is_active) {
    return { kind: 'past', users: alert.peak_users, day: formatDay(new Date(alert.last_report_at)) };
  }
  if (alert.users_last_hour !== null && alert.users_last_hour >= K_ANONYMITY_MIN) {
    return { kind: 'recent', users: alert.users_last_hour };
  }
  return { kind: 'hours', users: alert.peak_users };
}

/** Categorias em contagem absoluta, da maior para a menor (regra 12: nunca porcentagem). */
export function sortedCategories(
  alert: AlertDetails,
): { category: ReportCategory; total: number }[] {
  return (Object.entries(alert.categories) as [ReportCategory, number][])
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);
}

/** Título do Dossiê: o bairro ou "Região afetada" (regra 8). */
export function alertTitle(alert: AlertDetails): string {
  return alert.neighborhood ?? 'Região afetada';
}

/** Texto de compartilhamento (app e site). `url` null = sem link. */
export function shareMessage(
  alert: AlertDetails,
  url: string | null,
  formatDay: DayFormatter,
): string {
  const where = alert.neighborhood ? `no bairro ${alert.neighborhood}` : 'numa região';
  const phrase = confirmationPhrase(alertConfirmation(alert, formatDay));
  return [`Perturbação do sossego ${where}: a ocorrência ${phrase} no app Cidade em Paz.`, url]
    .filter(Boolean)
    .join('\n');
}
