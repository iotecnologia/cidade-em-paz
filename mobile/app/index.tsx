import { Stack } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { colors } from '@/constants/theme';

// Tela inicial (rota "/"). Placeholder do Mapa — o mapa de verdade entra no Passo 3.
export default function MapScreen() {
  return (
    <View style={styles.container}>
      <Stack.Screen options={{ title: 'Mapa' }} />
      <Text style={styles.title}>Cidade em Paz</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  title: { color: colors.text, fontSize: 22, fontWeight: '600' },
});
