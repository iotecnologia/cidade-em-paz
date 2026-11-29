import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

export type Coordinate = { lat: number; lng: number };

export type LocationState =
  | { status: 'loading' }
  | { status: 'denied' }
  /** coords = null quando a permissão existe mas o GPS não respondeu (desligado, sem sinal). */
  | { status: 'granted'; coords: Coordinate | null };

const POSITION_TIMEOUT_MS = 10_000;

/**
 * Lê a posição atual UMA vez. Regra 6: o resultado só pode viver em memória
 * (estado do React ou variável local) — nunca em AsyncStorage, log ou analytics.
 *
 * Se o GPS não responder em 10 s, usa a última posição conhecida do aparelho.
 * Devolve null se nenhuma das duas estiver disponível.
 */
export async function getCurrentCoordinate(
  accuracy: Location.Accuracy = Location.Accuracy.Balanced,
): Promise<Coordinate | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), POSITION_TIMEOUT_MS);
    });
    const position =
      (await Promise.race([Location.getCurrentPositionAsync({ accuracy }), timeout])) ??
      (await Location.getLastKnownPositionAsync());
    if (!position) return null;
    return { lat: position.coords.latitude, lng: position.coords.longitude };
  } catch {
    // Serviço de localização desligado ou erro do sistema: tratamos como "sem posição".
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pede a permissão de localização em PRIMEIRO PLANO (nunca em segundo plano) e lê
 * a posição uma vez, para centralizar o mapa ao abrir.
 */
export function useForegroundLocation() {
  const [state, setState] = useState<LocationState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;

    async function start() {
      const { granted } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      if (!granted) {
        setState({ status: 'denied' });
        return;
      }
      const coords = await getCurrentCoordinate();
      if (!cancelled) setState({ status: 'granted', coords });
    }

    start().catch(() => {
      if (!cancelled) setState({ status: 'denied' });
    });

    return () => {
      cancelled = true;
    };
  }, []);

  /** Lê a posição de novo (botão "recentralizar"). Não pede permissão outra vez. */
  const refresh = useCallback(async (): Promise<Coordinate | null> => {
    if (state.status !== 'granted') return null;
    const coords = await getCurrentCoordinate();
    if (coords) setState({ status: 'granted', coords });
    return coords;
  }, [state.status]);

  return { state, refresh };
}
