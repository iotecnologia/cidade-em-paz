// Camada de serviço: a ÚNICA porta do app para o banco. Só chama as RPCs
// (nunca tabelas direto) e devolve dados tipados ou um AppError já traduzido.
import { type AppError, appError, toAppError } from '@/constants/errors';
import { supabase } from '@/lib/supabase';
import type { AnnoyanceLevel, Database, NoiseLevel, ReportCategory } from '@/types/database';

export type ServiceResult<T> = { data: T; error: null } | { data: null; error: AppError };

// ---------------------------------------------------------------- create_report

export type CreateReportInput = {
  // GPS real: existe só em memória até esta chamada. Não salvar nem logar.
  lat: number;
  lng: number;
  category: ReportCategory;
  annoyance: AnnoyanceLevel;
  noiseLevel?: NoiseLevel;
};

/** Retorno de create_report (jsonb_build_object na Parte 6 do SQL). */
export type CreateReportResult = {
  report_id: string;
  /** null enquanto a região ainda não tem dossiê. */
  alert_id: string | null;
  /**
   * Moradores distintos ativos (3 h) num raio de 150 m, contando o autor.
   * Abaixo do k-anonimato (0003) vem 1: o backend não revela se há outros.
   */
  users_nearby: number;
};

export async function createReport(
  input: CreateReportInput,
): Promise<ServiceResult<CreateReportResult>> {
  const { data, error, status } = await supabase.rpc('create_report', {
    p_lat: input.lat,
    p_lng: input.lng,
    p_category: input.category,
    p_annoyance: input.annoyance,
    p_noise_level: input.noiseLevel,
  });
  if (error) return { data: null, error: toAppError(error, status) };
  return { data: data as CreateReportResult, error: null };
}

// ----------------------------------------------------------- get_active_heatmap

export type BoundingBox = {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
};

export type HeatmapLevel = 'amarelo' | 'laranja' | 'critico';

/** Uma célula ativa (~100 m) do mapa de calor (Parte 7 do SQL). */
export type HeatmapCell = Omit<
  Database['public']['Functions']['get_active_heatmap']['Returns'][number],
  'level'
> & { level: HeatmapLevel };

/** Mesmo limite que o backend aplica: no máximo 0,5° de lado. */
export const MAX_BBOX_DEGREES = 0.5;

export async function getActiveHeatmap(bbox: BoundingBox): Promise<ServiceResult<HeatmapCell[]>> {
  // Evita uma ida ao servidor que com certeza voltaria BBOX_TOO_LARGE.
  if (bbox.maxLat - bbox.minLat > MAX_BBOX_DEGREES || bbox.maxLng - bbox.minLng > MAX_BBOX_DEGREES) {
    return { data: null, error: appError('BBOX_TOO_LARGE') };
  }

  const { data, error, status } = await supabase.rpc('get_active_heatmap', {
    p_min_lat: bbox.minLat,
    p_min_lng: bbox.minLng,
    p_max_lat: bbox.maxLat,
    p_max_lng: bbox.maxLng,
  });
  if (error) return { data: null, error: toAppError(error, status) };
  return { data: (data ?? []) as HeatmapCell[], error: null };
}

// ------------------------------------------------------- count_active_neighbors

/** Retorno de count_active_neighbors (0002_count_active_neighbors.sql). */
export type ActiveNeighbors = {
  /**
   * Moradores DISTINTOS ativos (3 h) a até 150 m do ponto (já encaixado na grade).
   * Abaixo do k-anonimato (0003): 0 para quem não reportou, 1 para o autor.
   */
  users_150m: number;
  /** true se o próprio usuário está entre eles (para "Você e mais X vizinhos"). */
  includes_me: boolean;
};

/** Conta moradores distintos perto de um ponto. Usar o centro da tela, não o GPS. */
export async function countActiveNeighbors(
  lat: number,
  lng: number,
): Promise<ServiceResult<ActiveNeighbors>> {
  const { data, error, status } = await supabase.rpc('count_active_neighbors', {
    p_lat: lat,
    p_lng: lng,
  });
  if (error) return { data: null, error: toAppError(error, status) };
  return { data: data as ActiveNeighbors, error: null };
}

// ----------------------------------------------------------- get_renewal_status

/** Retorno bruto de get_renewal_status (0005_renewal.sql). */
type RenewalStatusRow = {
  renewable: boolean;
  category?: ReportCategory;
  annoyance?: AnnoyanceLevel;
  lat?: number;
  lng?: number;
};

/** Último relato do próprio usuário que já pode ser renovado ("O barulho continua"). */
export type RenewalCandidate = {
  category: ReportCategory;
  annoyance: AnnoyanceLevel;
  /** Centro da célula (~100 m) do último relato. Só em memória, para comparar com o GPS. */
  center: { lat: number; lng: number };
};

/**
 * Sem parâmetros: o GPS NÃO vai nesta chamada (regra 6). Devolve null em `data`
 * quando não há relato que possa ser renovado agora.
 */
export async function getRenewalStatus(): Promise<ServiceResult<RenewalCandidate | null>> {
  const { data, error, status } = await supabase.rpc('get_renewal_status');
  if (error) return { data: null, error: toAppError(error, status) };

  const row = data as RenewalStatusRow | null;
  if (
    !row?.renewable ||
    !row.category ||
    !row.annoyance ||
    typeof row.lat !== 'number' ||
    typeof row.lng !== 'number'
  ) {
    return { data: null, error: null };
  }
  return {
    data: { category: row.category, annoyance: row.annoyance, center: { lat: row.lat, lng: row.lng } },
    error: null,
  };
}

// -------------------------------------------------------------------- get_alert

/** Dados agregados do Dossiê (Parte 8 do SQL). Sem user_id nem pontos individuais. */
export type AlertDetails = {
  id: string;
  /** Nome do bairro; null enquanto a tabela de bairros estiver vazia. */
  neighborhood: string | null;
  lat: number;
  lng: number;
  created_at: string;
  last_report_at: string;
  is_active: boolean;
  /** Sempre >= 6: o alerta só nasce com o quórum. */
  peak_users: number;
  /** Moradores distintos na última hora (0006); null abaixo do k-anonimato (0004). */
  users_last_hour: number | null;
  /**
   * Moradores únicos por categoria. A soma pode passar do total de moradores:
   * exibir só contagem absoluta, NUNCA porcentagem. Categorias abaixo do
   * k-anonimato não vêm na resposta (0004).
   */
  categories: Partial<Record<ReportCategory, number>>;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Devolve null em `data` quando o id não corresponde a nenhum alerta. */
export async function getAlert(id: string): Promise<ServiceResult<AlertDetails | null>> {
  // Id fora do formato UUID nunca existe: evita o erro de tipo do Postgres.
  if (!UUID_PATTERN.test(id)) return { data: null, error: null };

  const { data, error, status } = await supabase.rpc('get_alert', { p_alert_id: id });
  if (error) return { data: null, error: toAppError(error, status) };
  return { data: (data ?? null) as AlertDetails | null, error: null };
}
