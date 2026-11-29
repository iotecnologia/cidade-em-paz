import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { AppError } from '@/constants/errors';
import { POLL_INTERVAL_MS, REGION_DEBOUNCE_MS } from '@/constants/map';
import type { Coordinate } from '@/hooks/useForegroundLocation';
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
    const neighbors =
      count.error?.code === 'INVALID_LOCATION' ? { users_150m: 0, includes_me: false } : count.data;
    const countError = count.error?.code === 'INVALID_LOCATION' ? null : count.error;

    setState((prev) => ({
      cells: heatmap.data ?? prev.cells,
      // Sem fallback para o valor anterior: ele seria de outro centro de tela.
      neighbors,
      loading: false,
      tooLarge: false,
      error: heatmap.error ?? countError,
    }));
  }, []);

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
