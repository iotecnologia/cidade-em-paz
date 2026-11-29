import {
  type AudioRecorder,
  RecordingPresets,
  type RecordingOptions,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  NOISE_MEASURE_DURATION_MS,
  NOISE_SAMPLE_INTERVAL_MS,
  NOISE_WARMUP_MS,
  noiseLevelFromSamples,
} from '@/constants/noise';
import type { NoiseLevel } from '@/types/database';

export type NoiseMeterState =
  | { status: 'idle' }
  /** Esperando a pessoa responder o pedido de permissão do microfone. */
  | { status: 'requesting' }
  | { status: 'measuring'; secondsLeft: number }
  /** `level: null` = o microfone captou pouco som; o relato vai sem medição. */
  | { status: 'done'; level: NoiseLevel | null }
  /** `canAskAgain: false` = o sistema não mostra mais o pedido; só pelas configurações. */
  | { status: 'denied'; canAskAgain: boolean }
  | { status: 'error' };

// Qualidade mínima: o arquivo só existe porque o Android não mede sem gravar.
// Nome fixo: se o app fechar no meio, a próxima medição sobrescreve o mesmo arquivo.
const RECORDING_OPTIONS: RecordingOptions = {
  ...RecordingPresets.LOW_QUALITY,
  isMeteringEnabled: true,
  directory: 'cache',
  fileName: 'medicao-temporaria',
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Apaga o arquivo temporário. Nunca lança erro: a limpeza não pode travar a tela. */
function deleteTempFile(uri: string | null): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Arquivo já removido ou inacessível: nada a fazer.
  }
}

/** Lê o `uri` atual do gravador. Depois de liberado (tela fechada), ler pode lançar erro. */
function readUri(recorder: AudioRecorder): string | null {
  try {
    return recorder.uri;
  } catch {
    return null;
  }
}

/**
 * Medição qualitativa do barulho (CLAUDE.md, seção 3 e regra 8).
 * - Permissão do microfone só é pedida quando `measure()` é chamado (toque em "Medir").
 * - Lê o nível por ~5 s e converte em faixa (`moderado` | `alto` | `muito_alto` | null).
 * - O arquivo temporário é apagado no `finally` — inclusive ao cancelar ou fechar a tela.
 *   O caminho dele nunca sai deste hook: não vai para estado, log nem rede.
 */
export function useNoiseMeter() {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [state, setState] = useState<NoiseMeterState>({ status: 'idle' });
  // Cada medição recebe um número; cancelar ou desmontar troca o número e a medição para.
  const runIdRef = useRef(0);

  useEffect(() => {
    return () => {
      runIdRef.current += 1;
    };
  }, []);

  const measure = useCallback(async () => {
    const runId = ++runIdRef.current;
    const isCurrent = () => runId === runIdRef.current;

    setState({ status: 'requesting' });
    let permission;
    try {
      permission = await requestRecordingPermissionsAsync();
    } catch {
      if (isCurrent()) setState({ status: 'error' });
      return;
    }
    if (!isCurrent()) return;
    if (!permission.granted) {
      setState({ status: 'denied', canAskAgain: permission.canAskAgain });
      return;
    }

    let fileUri: string | null = null;
    let started = false;
    const samples: number[] = [];

    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      fileUri = readUri(recorder);
      if (!isCurrent()) return;

      recorder.record();
      started = true;
      const startedAt = Date.now();
      setState({ status: 'measuring', secondsLeft: Math.ceil(NOISE_MEASURE_DURATION_MS / 1000) });

      while (isCurrent()) {
        const elapsed = Date.now() - startedAt;
        if (elapsed >= NOISE_MEASURE_DURATION_MS) break;

        const metering = recorder.getStatus().metering;
        if (elapsed >= NOISE_WARMUP_MS && typeof metering === 'number' && Number.isFinite(metering)) {
          samples.push(metering);
        }

        const secondsLeft = Math.ceil((NOISE_MEASURE_DURATION_MS - elapsed) / 1000);
        setState((prev) =>
          prev.status === 'measuring' && prev.secondsLeft === secondsLeft
            ? prev
            : { status: 'measuring', secondsLeft },
        );
        await wait(NOISE_SAMPLE_INTERVAL_MS);
      }
    } catch {
      if (isCurrent()) setState({ status: 'error' });
      return;
    } finally {
      if (started) {
        try {
          await recorder.stop();
        } catch {
          // Gravador já liberado (tela fechada): o arquivo é apagado abaixo mesmo assim.
        }
      }
      deleteTempFile(readUri(recorder) ?? fileUri);
      try {
        await setAudioModeAsync({ allowsRecording: false });
      } catch {
        // Sem efeito no Android; no iOS só devolve o áudio ao modo normal.
      }
    }

    if (!isCurrent()) return;
    const level = noiseLevelFromSamples(samples);
    setState(level === undefined ? { status: 'error' } : { status: 'done', level });
  }, [recorder]);

  /** Interrompe a medição em andamento (ou descarta o resultado) e volta ao início. */
  const cancel = useCallback(() => {
    runIdRef.current += 1;
    setState({ status: 'idle' });
  }, []);

  return { state, measure, cancel };
}
