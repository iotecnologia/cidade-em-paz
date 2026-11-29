import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';

// Rota "/alerta/<id>". Placeholder do Dossiê — o conteúdo real entra no Passo 5.
export default function AlertScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Dossiê' }} />
      <Text style={styles.title}>Dossiê</Text>
      <Text style={styles.muted}>Alerta: {id}</Text>
      <Text style={styles.muted}>Os dados da região afetada chegam no Passo 5.</Text>
      <Link href="/" style={styles.link}>
        Voltar ao Mapa
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, gap: 12, backgroundColor: colors.background },
  title: { color: colors.text, fontSize: 24, fontWeight: '700' },
  muted: { color: colors.textMuted, fontSize: 15 },
  link: { color: colors.accent, fontSize: 15, textDecorationLine: 'underline', marginTop: 8 },
});
