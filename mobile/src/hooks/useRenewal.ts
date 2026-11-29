import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { POLL_INTERVAL_MS, RENEWAL_MAX_DISTANCE_M } from '@/constants/map';
import { getCurrentCoordinate } from '@/hooks/useForegroundLocation';
import { distanceMeters } from '@/lib/geo';
import { getRenewalStatus, type RenewalCandidate } from '@/services/reports';

/**
 * "🔊 O barulho continua" (CLAUDE.md, regra 16):
 * - a cada 45 s (só com o app aberto) pergunta ao backend se o último relato pode ser
 *   renovado — get_renewal_status() não recebe o GPS (regra 6);
 * - se puder, lê o GPS uma vez e compara em memória com o centro da célula do último
 *   relato. O GPS é variável local desta função: não vai para estado, log nem rede;
 * - devolve o candidato só quando a pessoa está a até 200 m. Fora disso, null.
 */
export function useRenewal(enabled: boolean) {
  const [candidate, setCandidate] = useState<RenewalCandidate | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  // Respostas de buscas antigas são descartadas.
  const requestIdRef = useRef(0);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => subscription.remove();
  }, []);

  const check = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    const status = await getRenewalStatus();
    if (requestId !== requestIdRef.current) return;

    // Erro de rede: mantém o que já estava na tela até a próxima rodada.
    if (status.error) return;
    if (!status.data) {
      setCandidate(null);
      return;
    }

    const here = await getCurrentCoordinate(Location.Accuracy.Balanced);
    if (requestId !== requestIdRef.current) return;
    const near = here !== null && distanceMeters(here, status.data.center) <= RENEWAL_MAX_DISTANCE_M;
    setCandidate(near ? status.data : null);
  }, []);

  useEffect(() => {
    if (!enabled || !appActive) {
      requestIdRef.current += 1;
      return;
    }
    void check();
    const interval = setInterval(() => void check(), POLL_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      requestIdRef.current += 1;
    };
  }, [enabled, appActive, check]);

  /** Pergunta de novo agora (ex.: logo depois de um relato). */
  const refresh = useCallback(() => {
    if (enabled) void check();
  }, [enabled, check]);

  return { candidate, refresh };
}
