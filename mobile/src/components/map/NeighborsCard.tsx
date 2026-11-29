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

/** O que o card mostra: ícone à esquerda + título + subtítulo, 1 linha cada. */
type CardContent = { icon: string; title: string; subtitle: string };

function vizinhos(n: number): string {
  return `${n} ${n === 1 ? 'vizinho' : 'vizinhos'}`;
}

/**
 * Textos do card (regras 15 e 16: acolhimento, sem regras técnicas, sem informar
 * ausência). Os números vêm de count_active_neighbors, que conta moradores DISTINTOS
 * (regra 11); o próprio usuário não é chamado de "vizinho" de si mesmo.
 */
function cardContent({ neighbors, tooLarge, error }: Props): CardContent {
  if (tooLarge) {
    return { icon: '🔍', title: 'Aproxime o mapa', subtitle: 'para ver os vizinhos desta região' };
  }
  if (neighbors) {
    const { users_150m: total, includes_me: me } = neighbors;
    // Abaixo do k-anonimato o backend devolve 1 para o autor e 0 para os outros (regra 13).
    if (me && total <= 1) {
      return { icon: '✓', title: 'Seu relato está ativo', subtitle: 'Protegido e sigiloso' };
    }
    if (!me && total === 0) {
      return { icon: '📢', title: 'Barulho incomodando?', subtitle: 'Relate em 2 toques · é sigiloso' };
    }
    return {
      icon: '👥',
      title: me ? `Você e mais ${vizinhos(total - 1)}` : vizinhos(total),
      subtitle: 'relatando nesta região agora',
    };
  }
  if (error) {
    return { icon: '⚠️', title: 'Sem conexão agora', subtitle: 'Verifique sua internet' };
  }
  return { icon: '⏳', title: 'Buscando relatos…', subtitle: 'perto do centro do mapa' };
}

/** Card fixo sobre o mapa, com altura fixa de 2 linhas (não "pula" de tamanho). */
export function NeighborsCard(props: Props) {
  const { neighbors, loading, tooLarge, error } = props;
  const shown = useFadedContent(cardContent(props));
  // Erro com dados antigos na tela: mantém o texto e só sinaliza com um ⚠ pequeno.
  const stale = error !== null && neighbors !== null && !tooLarge;

  return (
    <View style={styles.card}>
      <Animated.View style={[styles.row, { opacity: shown.opacity }]}>
        <Text style={styles.icon}>{shown.content.icon}</Text>
        <View style={styles.texts}>
          <Text style={styles.title} numberOfLines={1}>
            {shown.content.title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {shown.content.subtitle}
          </Text>
        </View>
      </Animated.View>
      <View style={styles.status}>
        {loading ? (
          <ActivityIndicator size="small" color={colors.accent} />
        ) : stale ? (
          <Text style={styles.stale} accessibilityLabel="Sem atualização agora">
            ⚠
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const FADE_MS = 120;

function sameContent(a: CardContent, b: CardContent): boolean {
  return a.icon === b.icon && a.title === b.title && a.subtitle === b.subtitle;
}

/**
 * Troca o conteúdo do card com um fade curto, e SÓ quando ele muda de fato.
 * Mudanças que chegam no meio do fade aparecem ao terminar.
 */
function useFadedContent(content: CardContent) {
  const [shownContent, setShownContent] = useState(content);
  const opacity = useRef(new Animated.Value(1)).current;
  const latestRef = useRef(content);
  const fadingRef = useRef(false);
  // Avisa o efeito que um fade terminou (para pegar mudanças que chegaram durante ele).
  const [fadeDone, setFadeDone] = useState(0);
  latestRef.current = content;

  const changed = !sameContent(content, shownContent);

  useEffect(() => {
    if (!changed || fadingRef.current) return;
    fadingRef.current = true;
    Animated.timing(opacity, { toValue: 0, duration: FADE_MS, useNativeDriver: true }).start(() => {
      setShownContent(latestRef.current);
      Animated.timing(opacity, { toValue: 1, duration: FADE_MS, useNativeDriver: true }).start(() => {
        fadingRef.current = false;
        setFadeDone((n) => n + 1);
      });
    });
  }, [changed, opacity, fadeDone]);

  return { content: shownContent, opacity };
}

const styles = StyleSheet.create({
  card: {
    height: 72,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 32, fontSize: 24, textAlign: 'center', color: colors.text },
  texts: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  subtitle: { color: colors.textMuted, fontSize: 13 },
  status: { width: 20, alignItems: 'center' },
  stale: { color: colors.danger, fontSize: 14, fontWeight: '700' },
});
