import { Link, Stack } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';
import { createReport, type CreateReportResult } from '@/services/reports';

// Coordenada FIXA do centro de Campinas, só para o botão de DEBUG (não é GPS real).
const DEBUG_COORDINATE = { lat: -22.9056, lng: -47.0608 };

type DebugOutput =
  | { kind: 'success'; result: CreateReportResult }
  | { kind: 'error'; code: string; message: string };

// Tela inicial (rota "/"). Placeholder do Mapa — o mapa de verdade entra no Passo 3.
export default function MapScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: 'Mapa' }} />

      <Text style={styles.title}>Mapa</Text>
      <Text style={styles.muted}>O mapa de calor da região chega no Passo 3.</Text>

      <Link href={{ pathname: '/alerta/[id]', params: { id: 'exemplo' } }} asChild>
        <Pressable style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Abrir Dossiê de exemplo</Text>
        </Pressable>
      </Link>

      {__DEV__ ? <DebugCreateReport /> : null}
    </ScrollView>
  );
}

// Bloco de DEBUG: só existe em builds de desenvolvimento (__DEV__ é false em produção).
function DebugCreateReport() {
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState<DebugOutput | null>(null);

  async function handlePress() {
    setLoading(true);
    setOutput(null);
    const { data, error } = await createReport({
      ...DEBUG_COORDINATE,
      category: 'baile_festa',
      annoyance: 'alto',
    });
    setOutput(
      error
        ? { kind: 'error', code: error.code, message: error.message }
        : { kind: 'success', result: data },
    );
    setLoading(false);
  }

  return (
    <View style={styles.debugBox}>
      <Text style={styles.debugTitle}>DEBUG · create_report (Campinas)</Text>
      <Pressable
        style={[styles.debugButton, loading && styles.disabled]}
        onPress={() => void handlePress()}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color={colors.background} />
        ) : (
          <Text style={styles.debugButtonText}>Enviar relato de teste</Text>
        )}
      </Pressable>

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
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 24, gap: 16 },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  muted: { color: colors.textMuted, fontSize: 15 },
  secondaryButton: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryButtonText: { color: colors.text, fontSize: 15 },
  debugBox: {
    marginTop: 16,
    padding: 16,
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  debugTitle: { color: colors.accent, fontSize: 13, fontWeight: '700' },
  debugButton: {
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: colors.accent,
  },
  debugButtonText: { color: colors.background, fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.6 },
  mono: { color: colors.text, fontFamily: 'monospace', fontSize: 13 },
  errorText: { color: colors.danger, fontSize: 15 },
  link: { color: colors.accent, fontSize: 15, textDecorationLine: 'underline' },
});
