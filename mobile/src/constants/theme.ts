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
