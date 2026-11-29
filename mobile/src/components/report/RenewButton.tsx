import { Pressable, StyleSheet, Text } from 'react-native';

import { colors } from '@/constants/theme';

type Props = { onPress: () => void };

/**
 * "🔊 O barulho continua": renova o último relato com 1 toque. A tela só monta este
 * botão quando a renovação já é possível — nunca aparece desabilitado, para não
 * sugerir uma regra de tempo (regra 15).
 */
export function RenewButton({ onPress }: Props) {
  return (
    <Pressable
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="O barulho continua. Renovar meu relato"
    >
      <Text style={styles.label}>🔊 O barulho continua</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  label: { color: colors.accent, fontSize: 16, fontWeight: '700' },
  pressed: { opacity: 0.8 },
});
