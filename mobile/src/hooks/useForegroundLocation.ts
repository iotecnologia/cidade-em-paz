import * as Location from 'expo-location';
import { useCallback, useEffect, useState } from 'react';

export type Coordinate = { lat: number; lng: number };

/**
 * - 'approx': última posição conhecida do aparelho (rápida, pode estar desatualizada);
 * - 'precise': leitura nova do GPS com precisão alta.
 */
export type LocationSource = 'approx' | 'precise';

export type LocationState =
  | { status: 'loading' }
  | { status: 'denied' }
  | {
      status: 'granted';
      /** null enquanto não há nenhuma posição (GPS desligado, sem sinal ou ainda buscando). */
      coords: Coordinate | null;
      source: LocationSource | null;
      /** true enquanto a leitura precisa do GPS está em andamento. */
      searching: boolean;
    };

const PRECISE_TIMEOUT_MS = 20_000;
const LAST_KNOWN_MAX_AGE_MS = 5 * 60_000;
const LAST_KNOWN_MAX_RADIUS_M = 500;

function toCoordinate(position: Location.LocationObject): Coordinate {
  return { lat: position.coords.latitude, lng: position.coords.longitude };
}

/**
 * Lê uma posição NOVA do GPS. Devolve null se não responder em 20 s ou se o serviço
 * de localização estiver desligado. Não usa a última posição conhecida: ela pode estar
 * a quarteirões de distância (foi a causa do mapa abrir numa rua errada).
 *
 * Regra 6: o resultado só pode viver em memória (estado do React ou variável local) —
 * nunca em AsyncStorage, log ou analytics.
 */
export async function getCurrentCoordinate(
  accuracy: Location.Accuracy = Location.Accuracy.High,
): Promise<Coordinate | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), PRECISE_TIMEOUT_MS);
    });
    const position = await Promise.race([Location.getCurrentPositionAsync({ accuracy }), timeout]);
    return position ? toCoordinate(position) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Última posição conhecida, só se for recente (5 min) e razoável (raio ≤ 500 m). */
async function getRecentLastKnown(): Promise<Coordinate | null> {
  try {
    const position = await Location.getLastKnownPositionAsync({
      maxAge: LAST_KNOWN_MAX_AGE_MS,
      requiredAccuracy: LAST_KNOWN_MAX_RADIUS_M,
    });
    return position ? toCoordinate(position) : null;
  } catch {
    return null;
  }
}

/**
 * Pede a permissão de localização em PRIMEIRO PLANO (nunca em segundo plano).
 * Em duas etapas, para o mapa não ficar esperando o GPS:
 *   1. libera a tela já com a última posição recente (source 'approx'), se houver;
 *   2. troca pela leitura precisa do GPS quando ela chegar (source 'precise').
 * A tela decide se move a câmera ao receber a posição precisa.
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

      const approx = await getRecentLastKnown();
      if (cancelled) return;
      setState({ status: 'granted', coords: approx, source: approx ? 'approx' : null, searching: true });

      const precise = await getCurrentCoordinate();
      if (cancelled) return;
      setState(
        precise
          ? { status: 'granted', coords: precise, source: 'precise', searching: false }
          : { status: 'granted', coords: approx, source: approx ? 'approx' : null, searching: false },
      );
    }

    start().catch(() => {
      if (!cancelled) setState({ status: 'denied' });
    });

    return () => {
      cancelled = true;
    };
  }, []);

  /** Lê a posição precisa de novo (botão "recentralizar"). Não pede permissão outra vez. */
  const refresh = useCallback(async (): Promise<Coordinate | null> => {
    if (state.status !== 'granted') return null;
    const coords = await getCurrentCoordinate();
    if (coords) setState({ status: 'granted', coords, source: 'precise', searching: false });
    return coords;
  }, [state.status]);

  return { state, refresh };
}
