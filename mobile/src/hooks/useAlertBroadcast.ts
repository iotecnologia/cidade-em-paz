import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase';

/** Intervalo mínimo entre duas recargas disparadas pelo Broadcast. */
const REFETCH_COALESCE_MS = 3_000;

export type BroadcastStatus = 'live' | 'off';

/**
 * Atualização ao vivo do Dossiê (CLAUDE.md, regra 10):
 * - canal PRIVADO 'alert:<id>', só via Broadcast disparado pelo backend (0007);
 * - o evento não traz números: ao chegar, chama `onUpdate` (que refaz get_alert);
 * - vários eventos seguidos viram UMA recarga a cada 3 s, no máximo;
 * - liga só com a tela em foco, o app em primeiro plano e o alerta ativo — sem
 *   conexão pendurada (limite de 200 conexões do Free Tier);
 * - se o canal falhar, devolve 'off' em silêncio: o botão "Atualizar" continua.
 */
export function useAlertBroadcast(
  alertId: string | null,
  active: boolean,
  onUpdate: () => void,
): BroadcastStatus {
  const [status, setStatus] = useState<BroadcastStatus>('off');
  const [focused, setFocused] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  // Sempre a versão mais recente do callback, sem reabrir o canal quando ele muda.
  const onUpdateRef = useRef(onUpdate);
  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!alertId || !active || !focused || !appActive) {
      setStatus('off');
      return;
    }

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastRunAt = 0;

    // Agrupa eventos: roda já se a última recarga foi há 3 s ou mais; senão agenda uma só.
    const scheduleRefetch = () => {
      if (timer) return;
      const wait = Math.max(0, lastRunAt + REFETCH_COALESCE_MS - Date.now());
      timer = setTimeout(() => {
        timer = null;
        lastRunAt = Date.now();
        if (!cancelled) onUpdateRef.current();
      }, wait);
    };

    async function connect() {
      try {
        // Canal privado: o Realtime precisa do JWT da sessão anônima para checar o RLS.
        await supabase.realtime.setAuth();
      } catch {
        // Sem token não há canal privado; fica 'off' e o botão "Atualizar" continua.
        return;
      }
      if (cancelled) return;

      channel = supabase
        .channel(`alert:${alertId}`, { config: { private: true } })
        .on('broadcast', { event: 'updated' }, scheduleRefetch)
        .subscribe((state) => {
          if (cancelled) return;
          setStatus(state === 'SUBSCRIBED' ? 'live' : 'off');
        });
    }

    void connect();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      setStatus('off');
      if (channel) void supabase.removeChannel(channel);
    };
  }, [alertId, active, focused, appActive]);

  return status;
}
