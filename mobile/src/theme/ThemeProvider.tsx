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
import { useColorScheme } from 'react-native';

import { darkColors, lightColors, type Palette } from '@/constants/theme';

/** Escolha da pessoa: seguir o celular ("system") ou forçar um tema. */
export type ThemePreference = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

type ThemeContextValue = {
  /** Tema aplicado agora. */
  scheme: ColorScheme;
  colors: Palette;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Chave da escolha de tema no aparelho. Não é dado pessoal: só 'system' | 'light' | 'dark'. */
const STORAGE_KEY = 'cidadeempaz:tema';

function isPreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

/**
 * Tema do app: "system" (padrão) segue o celular (useColorScheme); "light"/"dark"
 * forçam. A escolha é feita no menu ☰ e salva no AsyncStorage. A leitura acontece
 * enquanto a tela "Conectando…" espera a sessão; se falhar, fica "system".
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');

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
  const scheme: ColorScheme =
    preference === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : preference;

  const value = useMemo<ThemeContextValue>(
    () => ({
      scheme,
      colors: scheme === 'light' ? lightColors : darkColors,
      preference,
      setPreference,
    }),
    [scheme, preference, setPreference],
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
