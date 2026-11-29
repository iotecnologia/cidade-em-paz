import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';

import type { AppError } from '@/constants/errors';
import { colors } from '@/constants/theme';
import type { ActiveNeighbors } from '@/services/reports';

type Props = {
  neighbors: ActiveNeighbors | null;
  loading: boolean;
  tooLarge: boolean;
  error: AppError | null;
};

const INVITE_TEXT = 'Barulho incomodando? Relate em 2 toques. É sigiloso.';

/**
 * Frase principal do card. Os números vêm de count_active_neighbors, que conta
 * moradores DISTINTOS (regra 11). Quando o próprio usuário está entre eles, ele
 * não é chamado de "vizinho" de si mesmo. Linguagem de acolhimento (regra 15).
 */
function headline({ users_150m: total, includes_me: me }: ActiveNeighbors): string {
  if (me) {
    const others = total - 1;
    if (others <= 0) return '✓ Seu relato está ativo e protegido';
    return `Você e mais ${others} ${others === 1 ? 'vizinho' : 'vizinhos'} estão relatando nesta região agora`;
  }
  // 0 = nenhum ou poucos moradores (abaixo do k-anonimato). Nunca informar ausência
  // nem poucos relatos (regra 15): o card convida a relatar.
  if (total === 0) return INVITE_TEXT;
  return `${total} ${total === 1 ? 'vizinho está relatando' : 'vizinhos estão relatando'} nesta região agora`;
}

/** Card fixo sobre o mapa: "X vizinhos estão relatando nesta região agora". */
export function NeighborsCard({ neighbors, loading, tooLarge, error }: Props) {
  let title: string;
  let subtitle: string | null = 'Relatos recentes perto do centro do mapa';

  if (tooLarge) {
    title = 'Aproxime o mapa para ver os vizinhos desta região';
    subtitle = null;
  } else if (neighbors) {
    title = headline(neighbors);
    // Abaixo de K o backend devolve 1 para o autor (regra 13). Sem revelar o limite (regra 15).
    if (neighbors.includes_me && neighbors.users_150m <= 1) {
      subtitle = 'Quanto mais moradores relatarem, mais força a região ganha.';
    } else if (!neighbors.includes_me && neighbors.users_150m === 0) {
      // Convite: sem a linha de raio/janela, que só faz sentido junto de uma contagem.
      subtitle = null;
    }
  } else if (error) {
    title = error.message;
    subtitle = null;
  } else {
    title = 'Buscando relatos da região…';
    subtitle = null;
  }

  const shown = useFadedText({ title, subtitle });

  return (
    <View style={styles.card}>
      <Animated.View style={{ opacity: shown.opacity, gap: 6 }}>
        <View style={styles.row}>
          <Text style={styles.title}>{shown.text.title}</Text>
          {loading ? <ActivityIndicator size="small" color={colors.accent} /> : null}
        </View>
        {shown.text.subtitle ? <Text style={styles.subtitle}>{shown.text.subtitle}</Text> : null}
      </Animated.View>
      {/* Erro com dados antigos na tela: avisa sem esconder o último número. */}
      {error && neighbors && !tooLarge ? (
        <Text style={styles.error}>Sem atualização agora. {error.message}</Text>
      ) : null}
    </View>
  );
}

type CardText = { title: string; subtitle: string | null };

const FADE_MS = 120;

/**
 * Troca o texto do card com um fade curto, e SÓ quando o texto muda de fato.
 * Se mudar de novo no meio do fade, mostra o mais recente ao reaparecer.
 */
function useFadedText(text: CardText) {
  const [shownText, setShownText] = useState(text);
  const opacity = useRef(new Animated.Value(1)).current;
  const latestRef = useRef(text);
  const fadingRef = useRef(false);
  // Avisa o efeito que um fade terminou (para pegar mudanças que chegaram durante ele).
  const [fadeDone, setFadeDone] = useState(0);
  latestRef.current = text;

  const changed = text.title !== shownText.title || text.subtitle !== shownText.subtitle;

  useEffect(() => {
    if (!changed || fadingRef.current) return;
    fadingRef.current = true;
    Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(() => {
      setShownText(latestRef.current);
      Animated.timing(opacity, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start(() => {
        fadingRef.current = false;
        setFadeDone((n) => n + 1);
      });
    });
  }, [changed, opacity, fadeDone]);

  return { text: shownText, opacity };
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    gap: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '600' },
  subtitle: { color: colors.textMuted, fontSize: 13 },
  error: { color: colors.danger, fontSize: 13 },
});
