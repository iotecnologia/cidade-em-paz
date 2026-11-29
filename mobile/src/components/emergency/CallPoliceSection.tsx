import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  CALL_INTRO,
  EMERGENCY_NUMBERS,
  FORMAL_COMPLAINT_TEXT,
  FORMAL_COMPLAINT_TITLE,
} from '@/constants/legal';
import type { Palette } from '@/constants/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';

type Props = {
  /** Texto pronto de buildCallScript (versão "sozinho" ou "com quórum"). */
  script: string;
};

/**
 * Bloco "Ligar para a polícia" (regra 14): usado no sucesso do relato, nas telas de
 * limite e no Dossiê. `tel:` abre o discador com o número preenchido — sem a
 * permissão CALL_PHONE; quem confirma a ligação é a pessoa.
 */
export function CallPoliceSection({ script }: Props) {
  const styles = useThemedStyles(makeStyles);
  const [showScript, setShowScript] = useState(false);
  const [showFormal, setShowFormal] = useState(false);
  const [callFailed, setCallFailed] = useState(false);

  async function call(number: string) {
    setCallFailed(false);
    try {
      await Linking.openURL(`tel:${number}`);
    } catch {
      setCallFailed(true);
    }
  }

  return (
    <View style={styles.box}>
      <Text style={styles.title}>📞 Ligar para a polícia</Text>
      <Text style={styles.muted}>{CALL_INTRO}</Text>

      <View style={styles.row}>
        {EMERGENCY_NUMBERS.map((item) => (
          <Pressable
            key={item.number}
            style={({ pressed }) => [styles.callButton, pressed && styles.pressed]}
            onPress={() => void call(item.number)}
            accessibilityRole="button"
            accessibilityLabel={`${item.label}, ${item.description}`}
          >
            <Text style={styles.callLabel}>{item.label}</Text>
            <Text style={styles.callDescription}>{item.description}</Text>
          </Pressable>
        ))}
      </View>
      {callFailed ? (
        <Text style={styles.error}>
          Não foi possível abrir o discador. Ligue pelo aplicativo de telefone.
        </Text>
      ) : null}

      <Toggle
        label="📋 O que falar na ligação"
        open={showScript}
        onPress={() => setShowScript((value) => !value)}
      />
      {showScript ? (
        <View style={styles.scriptBox}>
          <Text style={styles.script}>{script}</Text>
          <Text style={styles.caption}>Complete os trechos entre colchetes ao falar.</Text>
        </View>
      ) : null}

      <Toggle
        label={`📝 ${FORMAL_COMPLAINT_TITLE}`}
        open={showFormal}
        onPress={() => setShowFormal((value) => !value)}
      />
      {showFormal ? (
        <View style={styles.paragraphs}>
          {FORMAL_COMPLAINT_TEXT.map((paragraph) => (
            <Text key={paragraph} style={styles.text}>
              {paragraph}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Toggle({ label, open, onPress }: { label: string; open: boolean; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      style={styles.toggle}
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
    >
      <Text style={styles.toggleLabel}>{label}</Text>
      <Text style={styles.toggleIcon}>{open ? '▲' : '▼'}</Text>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    box: {
      gap: 10,
      padding: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    title: { color: colors.text, fontSize: 16, fontWeight: '700' },
    muted: { color: colors.textMuted, fontSize: 13 },
    text: { color: colors.text, fontSize: 14, lineHeight: 20 },
    caption: { color: colors.textMuted, fontSize: 12 },
    error: { color: colors.danger, fontSize: 13 },
    row: { flexDirection: 'row', gap: 10 },
    callButton: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 60,
      paddingHorizontal: 8,
      borderRadius: 12,
      backgroundColor: colors.danger,
    },
    callLabel: { color: colors.background, fontSize: 16, fontWeight: '800' },
    callDescription: { color: colors.background, fontSize: 11, textAlign: 'center' },
    toggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 6,
    },
    toggleLabel: { color: colors.accent, fontSize: 14, fontWeight: '600' },
    toggleIcon: { color: colors.accent, fontSize: 12 },
    scriptBox: { gap: 6, padding: 12, borderRadius: 10, backgroundColor: colors.surface },
    script: { color: colors.text, fontSize: 15, lineHeight: 22 },
    paragraphs: { gap: 8 },
    pressed: { opacity: 0.7 },
  });
