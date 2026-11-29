import * as Location from 'expo-location';
import { Link } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { appError } from '@/constants/errors';
import { FALLBACK_CENTER } from '@/constants/map';
import type { Palette } from '@/constants/theme';
import { useColors, useThemedStyles } from '@/theme/ThemeProvider';
import { type Coordinate, getCurrentCoordinate } from '@/hooks/useForegroundLocation';
import { createReport, type CreateReportResult } from '@/services/reports';

type DebugOutput =
  | { kind: 'success'; result: CreateReportResult }
  | { kind: 'error'; code: string; message: string };

type Target = 'fixed' | 'current';

type Props = {
  /** Chamado depois de um relato gravado, para o mapa buscar de novo na hora. */
  onReported?: () => void;
};

/**
 * Painel de DEBUG recolhível. Só deve ser montado quando __DEV__ for true
 * (a tela faz essa checagem). Envia relatos de teste por dois caminhos:
 * - coordenada FIXA do centro de Campinas;
 * - posição ATUAL do GPS, que existe só nesta função até ir para a RPC (regra 6).
 */
export function DebugPanel({ onReported }: Props) {
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState<Target | null>(null);
  const [output, setOutput] = useState<DebugOutput | null>(null);

  async function send(target: Target) {
    setLoading(target);
    setOutput(null);

    const coordinate: Coordinate | null =
      target === 'fixed' ? FALLBACK_CENTER : await getCurrentCoordinate(Location.Accuracy.High);

    if (!coordinate) {
      const error = appError('INVALID_LOCATION');
      setOutput({ kind: 'error', code: error.code, message: error.message });
      setLoading(null);
      return;
    }

    const { data, error } = await createReport({
      ...coordinate,
      category: 'baile_festa',
      annoyance: 'alto',
    });
    setOutput(
      error
        ? { kind: 'error', code: error.code, message: error.message }
        : { kind: 'success', result: data },
    );
    setLoading(null);
    if (!error) onReported?.();
  }

  // Segunda proteção: mesmo se alguém montar o painel fora do `__DEV__`, ele não aparece.
  if (!__DEV__) return null;

  if (!open) {
    return (
      <Pressable style={styles.chip} onPress={() => setOpen(true)}>
        <Text style={styles.chipText}>DEBUG</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Text style={styles.title}>DEBUG · create_report</Text>
        <Pressable onPress={() => setOpen(false)} hitSlop={12}>
          <Text style={styles.close}>Fechar</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <DebugButton
          label="Relato em Campinas (coordenada fixa)"
          loading={loading === 'fixed'}
          disabled={loading !== null}
          onPress={() => void send('fixed')}
        />
        <DebugButton
          label="Relato na posição atual"
          loading={loading === 'current'}
          disabled={loading !== null}
          onPress={() => void send('current')}
        />

        {output?.kind === 'success' ? (
          <>
            <Text style={styles.mono}>{JSON.stringify(output.result, null, 2)}</Text>
            {output.result.alert_id ? (
              <Link
                href={{ pathname: '/alerta/[id]', params: { id: output.result.alert_id } }}
                style={styles.link}
              >
                Abrir Dossiê deste alerta
              </Link>
            ) : null}
          </>
        ) : null}

        {output?.kind === 'error' ? (
          <>
            <Text style={styles.errorText}>{output.message}</Text>
            <Text style={styles.mono}>código: {output.code}</Text>
          </>
        ) : null}

        <Link href={{ pathname: '/alerta/[id]', params: { id: 'exemplo' } }} style={styles.link}>
          Abrir Dossiê de exemplo
        </Link>
      </ScrollView>
    </View>
  );
}

function DebugButton(props: {
  label: string;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      style={[styles.button, props.disabled && styles.disabled]}
      onPress={props.onPress}
      disabled={props.disabled}
    >
      {props.loading ? (
        <ActivityIndicator color={colors.background} />
      ) : (
        <Text style={styles.buttonText}>{props.label}</Text>
      )}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    chip: {
      alignSelf: 'flex-end',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.accent,
      backgroundColor: colors.surface,
    },
    chipText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
    panel: {
      maxHeight: 360,
      padding: 16,
      gap: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.accent,
      backgroundColor: colors.surface,
    },
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    title: { color: colors.accent, fontSize: 13, fontWeight: '700' },
    close: { color: colors.textMuted, fontSize: 13 },
    content: { gap: 12 },
    button: {
      alignItems: 'center',
      paddingVertical: 12,
      borderRadius: 10,
      backgroundColor: colors.accent,
    },
    buttonText: { color: colors.background, fontSize: 15, fontWeight: '600' },
    disabled: { opacity: 0.6 },
    mono: { color: colors.text, fontFamily: 'monospace', fontSize: 13 },
    errorText: { color: colors.danger, fontSize: 15 },
    link: { color: colors.accent, fontSize: 15, textDecorationLine: 'underline' },
  });
