import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/constants/theme';
import { ensureAnonymousSession, getCaptchaToken } from '@/lib/auth';
import { ThemeProvider, useColors, useThemedStyles } from '@/theme/ThemeProvider';

type AuthState = 'loading' | 'ready' | 'error';

// Layout raiz: o tema envolve o app inteiro (todas as telas leem as cores dele).
export default function RootLayout() {
  return (
    <ThemeProvider>
      <AppRoot />
    </ThemeProvider>
  );
}

// Antes de mostrar qualquer tela, garante a sessão anônima do Supabase.
function AppRoot() {
  const colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const [authState, setAuthState] = useState<AuthState>('loading');

  const startSession = useCallback(async () => {
    setAuthState('loading');
    try {
      const captchaToken = await getCaptchaToken();
      await ensureAnonymousSession(captchaToken);
      setAuthState('ready');
    } catch {
      setAuthState('error');
    }
  }, []);

  // Roda uma única vez, quando o app abre.
  useEffect(() => {
    void startSession();
  }, [startSession]);

  return (
    <>
      <StatusBar style="light" />
      {authState === 'ready' ? (
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.text,
            contentStyle: { backgroundColor: colors.background },
          }}
        />
      ) : authState === 'loading' ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.muted}>Conectando…</Text>
        </View>
      ) : (
        <View style={styles.center}>
          <Text style={styles.text}>Não foi possível conectar.</Text>
          <Text style={styles.muted}>Verifique sua internet e tente de novo.</Text>
          <Pressable style={styles.button} onPress={() => void startSession()}>
            <Text style={styles.buttonText}>Tentar de novo</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      padding: 24,
      backgroundColor: colors.background,
    },
    text: { color: colors.text, fontSize: 18, fontWeight: '600' },
    muted: { color: colors.textMuted, fontSize: 15, textAlign: 'center' },
    button: {
      marginTop: 8,
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 10,
      backgroundColor: colors.accent,
    },
    buttonText: { color: colors.background, fontSize: 16, fontWeight: '600' },
  });
