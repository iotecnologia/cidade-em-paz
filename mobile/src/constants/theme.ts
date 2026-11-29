// Paletas do app. Centralizadas aqui para as telas não repetirem códigos de cor
// soltos. As telas NÃO importam uma paleta direto: usam useColors() /
// useThemedStyles() (src/theme/ThemeProvider.tsx), que escolhem a do tema atual.

export type Palette = {
  background: string;
  surface: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  danger: string;
};

/** Tema escuro (o original do app). */
export const darkColors: Palette = {
  background: '#0B0F14',
  surface: '#151B23',
  border: '#232B36',
  text: '#E6E8EB',
  textMuted: '#9AA4B2',
  accent: '#F5A524',
  danger: '#F26B6B',
};

/**
 * Tema claro. `accent` e `danger` mais escuros que no escuro: o amarelo original
 * sobre branco teria contraste ~1,9:1 (ilegível); #A35F00 dá ~4,9:1.
 * Ponto de partida — ajustar vendo no celular.
 */
export const lightColors: Palette = {
  background: '#F4F6F8',
  surface: '#FFFFFF',
  border: '#D5DCE4',
  text: '#111820',
  textMuted: '#5A6675',
  accent: '#A35F00',
  danger: '#C93535',
};
