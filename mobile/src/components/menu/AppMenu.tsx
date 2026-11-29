import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PRIVACY_POLICY_URL } from '@/constants/site';
import type { Palette } from '@/constants/theme';
import { type ThemePreference, useTheme, useThemedStyles } from '@/theme/ThemeProvider';

const THEME_OPTIONS: readonly { value: ThemePreference; label: string; caption?: string }[] = [
  { value: 'system', label: 'Sistema', caption: 'Segue o tema claro ou escuro do celular.' },
  {
    value: 'daynight',
    label: 'Dia/Noite',
    caption: 'Claro de dia e escuro à noite, pelo horário do sol na sua região.',
  },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
];

/**
 * Menu ☰ do canto superior direito do mapa: Aparência (Sistema/Claro/Escuro, salva
 * no aparelho), Política de privacidade (só quando existir) e Sobre.
 * Sheet com o Modal do React Native, no mesmo padrão do ReportSheet.
 */
export function AppMenu() {
  const styles = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        onPress={() => setOpen(true)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Abrir menu"
      >
        <Text style={styles.buttonIcon}>☰</Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <View style={styles.overlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Fechar menu"
          />
          <MenuSheet onClose={() => setOpen(false)} />
        </View>
      </Modal>
    </>
  );
}

function MenuSheet({ onClose }: { onClose: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { preference, setPreference } = useTheme();
  const version = Constants.expoConfig?.version ?? '';
  const caption = THEME_OPTIONS.find((option) => option.value === preference)?.caption;

  return (
    <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
      <View style={styles.handle} />
      <Text style={styles.title}>Menu</Text>

      <Text style={styles.section}>Aparência</Text>
      <View style={styles.segment}>
        {THEME_OPTIONS.map((option) => {
          const selected = preference === option.value;
          return (
            <Pressable
              key={option.value}
              style={[styles.segmentItem, selected && styles.segmentItemOn]}
              onPress={() => setPreference(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              <Text
                style={[styles.segmentText, selected && styles.segmentTextOn]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {caption ? <Text style={styles.caption}>{caption}</Text> : null}

      {PRIVACY_POLICY_URL ? (
        <Pressable
          style={styles.row}
          onPress={() => void Linking.openURL(PRIVACY_POLICY_URL as string).catch(() => undefined)}
          accessibilityRole="link"
        >
          <Text style={styles.rowText}>Política de privacidade</Text>
          <Text style={styles.rowIcon}>›</Text>
        </Pressable>
      ) : null}

      <Text style={styles.section}>Sobre</Text>
      <Text style={styles.text}>Cidade em Paz{version ? ` · versão ${version}` : ''}</Text>

      <Pressable
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        onPress={onClose}
        accessibilityRole="button"
      >
        <Text style={styles.closeText}>Fechar</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    button: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    buttonIcon: { color: colors.text, fontSize: 18 },
    pressed: { opacity: 0.7 },
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
    sheet: {
      gap: 10,
      paddingTop: 8,
      paddingHorizontal: 16,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      marginBottom: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    title: { color: colors.text, fontSize: 20, fontWeight: '700' },
    section: {
      marginTop: 6,
      color: colors.textMuted,
      fontSize: 12,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    },
    segment: { flexDirection: 'row', gap: 6 },
    segmentItem: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 4,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    segmentItemOn: { borderColor: colors.accent, backgroundColor: colors.accent },
    // 4 opções lado a lado: 14 pt e encolhe sozinho se não couber (adjustsFontSizeToFit).
    segmentText: { color: colors.text, fontSize: 14, fontWeight: '600' },
    segmentTextOn: { color: colors.background },
    caption: { color: colors.textMuted, fontSize: 12 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 44,
    },
    rowText: { color: colors.text, fontSize: 15 },
    rowIcon: { color: colors.textMuted, fontSize: 18 },
    text: { color: colors.text, fontSize: 15 },
    close: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 48,
      marginTop: 8,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    closeText: { color: colors.text, fontSize: 15, fontWeight: '600' },
  });
