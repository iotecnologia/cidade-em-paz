import { createContext, type ReactNode, useContext, useMemo, useState } from 'react';

import { darkColors, type Palette } from '@/constants/theme';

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

/**
 * Tema do app. Por enquanto resolve sempre para o escuro (paleta única); o tema
 * claro e a escolha Sistema/Claro/Escuro entram nos próximos commits.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>('system');
  const scheme: ColorScheme = 'dark';

  const value = useMemo<ThemeContextValue>(
    () => ({ scheme, colors: darkColors, preference, setPreference }),
    [scheme, preference],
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
