import { Pressable, StyleSheet, Text } from 'react-native';

import type { Palette } from '@/constants/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

type Props = {
  onPress: () => void;
  /** true sem permissão de localização: sem GPS não há como marcar a região afetada. */
  disabled?: boolean;
};

/** Botão principal do rodapé do mapa. Abre o bottom sheet de denúncia. */
export function ReportButton({ onPress, disabled = false }: Props) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      style={({ pressed }) => [styles.button, pressed && styles.pressed, disabled && styles.disabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Text style={[styles.label, disabled && styles.disabledLabel]}>
        {disabled ? 'Ative a localização para reportar' : '📢 REPORTAR SOM ALTO AQUI'}
      </Text>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    button: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 56,
      paddingHorizontal: 16,
      borderRadius: 14,
      backgroundColor: colors.accent,
    },
    label: { color: colors.background, fontSize: 16, fontWeight: '800', letterSpacing: 0.3 },
    pressed: { opacity: 0.8 },
    disabled: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    disabledLabel: { color: colors.textMuted, fontWeight: '600', letterSpacing: 0 },
  });
