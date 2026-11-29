import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { AppState, useColorScheme } from 'react-native';

import { darkColors, lightColors, type Palette } from '@/constants/theme';
import { isDaytime } from '@/lib/sun';

/**
 * Escolha da pessoa: seguir o celular ("system"), claro de dia e escuro à noite
 * pelo horário do sol ("daynight"), ou forçar um tema.
 */
export type ThemePreference = 'system' | 'daynight' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

/** Posição só para o horário do sol: já arredondada (~11 km) e só em memória. */
export type ApproxPosition = { lat: number; lng: number };

type ThemeContextValue = {
  /** Tema aplicado agora. */
  scheme: ColorScheme;
  colors: Palette;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  /** A tela do mapa entrega a posição que já tem; usada só no modo Dia/Noite. */
  setApproxPosition: (position: { lat: number; lng: number } | null) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Chave da escolha de tema no aparelho. Não é dado pessoal: só o nome da opção. */
const STORAGE_KEY = 'cidadeempaz:tema';

/** De quanto em quanto tempo o modo Dia/Noite confere o horário do sol. */
const DAYNIGHT_CHECK_MS = 5 * 60_000;

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'daynight' || value === 'light' || value === 'dark';
}

/** 1 casa decimal (~11 km): basta para o sol (0,1° de longitude ≈ 24 s) e não guarda a posição real. */
function roundPosition(position: { lat: number; lng: number }): ApproxPosition {
  return { lat: Math.round(position.lat * 10) / 10, lng: Math.round(position.lng * 10) / 10 };
}

/**
 * Tema do app. "system" (padrão) segue o celular (useColorScheme); "daynight" usa
 * o horário do sol calculado no aparelho (sem posição: 18h–6h); "light"/"dark"
 * forçam. A escolha é feita no menu ☰ e salva no AsyncStorage. A leitura acontece
 * enquanto a tela "Conectando…" espera a sessão; se falhar, fica "system".
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  // Regra 6: posição arredondada, só no estado do React (nada de storage, log ou rede).
  const [position, setPosition] = useState<ApproxPosition | null>(null);
  // Muda a cada conferência do relógio, para o horário do sol ser recalculado.
  const [clockTick, setClockTick] = useState(0);

  const setApproxPosition = useCallback((next: { lat: number; lng: number } | null) => {
    const rounded = next ? roundPosition(next) : null;
    setPosition((prev) =>
      prev?.lat === rounded?.lat && prev?.lng === rounded?.lng ? prev : rounded,
    );
  }, []);

  // Dia/Noite: confere de novo a cada 5 min e ao voltar do segundo plano.
  useEffect(() => {
    if (preference !== 'daynight') return;
    const check = () => setClockTick((n) => n + 1);
    const interval = setInterval(check, DAYNIGHT_CHECK_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, [preference]);

  // Calculado na hora (barato): ao escolher Dia/Noite, o tema certo já vem no 1º quadro.
  const isDay = useMemo(
    () => (preference === 'daynight' ? isDaytime(new Date(), position) : true),
    // clockTick força o recálculo pelo relógio, sem ser usado na conta.
    [preference, position, clockTick],
  );

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (!cancelled && isPreference(saved)) setPreferenceState(saved);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);
  let scheme: ColorScheme;
  if (preference === 'system') scheme = systemScheme === 'light' ? 'light' : 'dark';
  else if (preference === 'daynight') scheme = isDay ? 'light' : 'dark';
  else scheme = preference;

  const value = useMemo<ThemeContextValue>(
    () => ({
      scheme,
      colors: scheme === 'light' ? lightColors : darkColors,
      preference,
      setPreference,
      setApproxPosition,
    }),
    [scheme, preference, setPreference, setApproxPosition],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme precisa estar dentro do ThemeProvider.');
  return value;
}

/** Paleta do tema atual. */
export function useColors(): Palette {
  return useTheme().colors;
}

/**
 * Estilos que dependem do tema: `makeStyles` recebe a paleta e devolve um
 * StyleSheet. Só é recalculado quando o tema muda. `makeStyles` deve ser
 * declarado fora do componente (referência estável).
 */
export function useThemedStyles<T>(makeStyles: (colors: Palette) => T): T {
  const colors = useColors();
  return useMemo(() => makeStyles(colors), [makeStyles, colors]);
}
