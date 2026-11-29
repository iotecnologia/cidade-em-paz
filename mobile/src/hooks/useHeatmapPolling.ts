import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { AppError } from '@/constants/errors';
import { POLL_INTERVAL_MS, REGION_DEBOUNCE_MS } from '@/constants/map';
import type { Coordinate } from '@/hooks/useForegroundLocation';
import { distanceMeters } from '@/lib/geo';
import {
  type ActiveNeighbors,
  type BoundingBox,
  countActiveNeighbors,
  getActiveHeatmap,
  type HeatmapCell,
  MAX_BBOX_DEGREES,
} from '@/services/reports';

/** Área visível do mapa: retângulo (para o heatmap) e centro (para o card). */
export type Viewport = { bounds: BoundingBox; center: Coordinate };

export type HeatmapPollingState = {
  cells: HeatmapCell[];
  /** null até a primeira resposta, ou quando o mapa está afastado demais. */
  neighbors: ActiveNeighbors | null;
  /** true durante uma busca em andamento. */
  loading: boolean;
  /** true quando a área visível passa de 0,5°: nada é pedido ao servidor. */
  tooLarge: boolean;
  /** Erro da última busca. Os dados anteriores continuam na tela. */
  error: AppError | null;
};

const INITIAL_STATE: HeatmapPollingState = {
  cells: [],
  neighbors: null,
  loading: false,
  tooLarge: false,
  error: null,
};

function isTooLarge(bbox: BoundingBox): boolean {
  return bbox.maxLat - bbox.minLat > MAX_BBOX_DEGREES || bbox.maxLng - bbox.minLng > MAX_BBOX_DEGREES;
}

/** Centro a menos disso do último aplicado = "mesmo lugar" (só tremida do mapa). */
const SAME_SPOT_M = 20;

/** Ordem dos estados do card: piorar exige confirmação; melhorar entra na hora. */
function neighborsRank({ users_150m: total, includes_me: me }: ActiveNeighbors): number {
  if (!me && total === 0) return 0; // convite
  if (me && total <= 1) return 1; // só o autor (abaixo do k-anonimato)
  return 2; // contagem
}

function sameNeighbors(a: ActiveNeighbors, b: ActiveNeighbors): boolean {
  return a.users_150m === b.users_150m && a.includes_me === b.includes_me;
}

/**
 * Polling do mapa principal (regra 9 — sem Realtime):
 * - busca get_active_heatmap + count_active_neighbors a cada 45 s;
 * - quando o mapa para de se mover, espera 1 s e busca de novo, reiniciando o relógio;
 * - pausa quando o app sai do primeiro plano e volta a buscar ao reabrir.
 */
export function useHeatmapPolling(
  viewport: Viewport | null,
): HeatmapPollingState & { refresh: () => void } {
  const [state, setState] = useState<HeatmapPollingState>(INITIAL_STATE);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  // Cada busca recebe um número; respostas de buscas antigas são descartadas.
  const requestIdRef = useRef(0);
  // Último viewport, para o refresh() manual (ex.: logo depois de enviar um relato).
  const viewportRef = useRef(viewport);
  // Histerese do card: o último valor aplicado (e onde) e uma piora aguardando confirmação.
  const appliedRef = useRef<{ center: Coordinate; neighbors: ActiveNeighbors } | null>(null);
  const pendingDropRef = useRef<ActiveNeighbors | null>(null);

  /**
   * Evita o card piscar: no MESMO lugar, uma piora de estado (ex.: contagem → convite)
   * só é aplicada se vier 2 vezes seguidas. Melhoras e lugar novo entram na hora.
   */
  const stabilize = useCallback((center: Coordinate, next: ActiveNeighbors): ActiveNeighbors => {
    const applied = appliedRef.current;
    const sameSpot = applied !== null && distanceMeters(applied.center, center) < SAME_SPOT_M;

    if (sameSpot && neighborsRank(next) < neighborsRank(applied.neighbors)) {
      const pending = pendingDropRef.current;
      if (!pending || !sameNeighbors(pending, next)) {
        pendingDropRef.current = next; // 1ª vez: segura o valor anterior
        return applied.neighbors;
      }
    }
    pendingDropRef.current = null;
    appliedRef.current = { center, neighbors: next };
    return next;
  }, []);

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => subscription.remove();
  }, []);

  const fetchNow = useCallback(async (vp: Viewport) => {
    const requestId = ++requestIdRef.current;

    if (isTooLarge(vp.bounds)) {
      // Mantém as manchas já desenhadas; só o card deixa de valer para o novo centro.
      setState((prev) => ({ ...prev, neighbors: null, loading: false, tooLarge: true, error: null }));
      return;
    }

    setState((prev) => ({ ...prev, loading: true, tooLarge: false }));

    const [heatmap, count] = await Promise.all([
      getActiveHeatmap(vp.bounds),
      countActiveNeighbors(vp.center.lat, vp.center.lng),
    ]);
    if (requestId !== requestIdRef.current) return;

    // Centro fora do Brasil: o create_report recusa esses pontos, então de fato não há vizinhos.
    const raw =
      count.error?.code === 'INVALID_LOCATION' ? { users_150m: 0, includes_me: false } : count.data;
    const countError = count.error?.code === 'INVALID_LOCATION' ? null : count.error;
    const neighbors = raw ? stabilize(vp.center, raw) : null;

    setState((prev) => ({
      cells: heatmap.data ?? prev.cells,
      // Erro: mantém o anterior só se for do mesmo lugar; senão seria de outro centro.
      neighbors:
        neighbors ??
        (appliedRef.current && distanceMeters(appliedRef.current.center, vp.center) < SAME_SPOT_M
          ? prev.neighbors
          : null),
      loading: false,
      tooLarge: false,
      error: heatmap.error ?? countError,
    }));
  }, [stabilize]);

  useEffect(() => {
    if (!viewport || !appActive) return;

    let interval: ReturnType<typeof setInterval> | undefined;
    const debounce = setTimeout(() => {
      void fetchNow(viewport);
      interval = setInterval(() => void fetchNow(viewport), POLL_INTERVAL_MS);
    }, REGION_DEBOUNCE_MS);

    return () => {
      clearTimeout(debounce);
      if (interval) clearInterval(interval);
    };
  }, [viewport, appActive, fetchNow]);

  /** Busca agora, sem esperar o próximo ciclo de 45 s. Não reinicia o relógio. */
  const refresh = useCallback(() => {
    if (viewportRef.current) void fetchNow(viewportRef.current);
  }, [fetchNow]);

  return { ...state, refresh };
}
