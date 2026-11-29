import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

import type { AppError } from '@/constants/errors';
import type { Palette } from '@/constants/theme';
import { useColors, useThemedStyles } from '@/theme/ThemeProvider';
import type { ActiveNeighbors } from '@/services/reports';

type Props = {
  neighbors: ActiveNeighbors | null;
  loading: boolean;
  tooLarge: boolean;
  error: AppError | null;
  /** Alerta da região crítica no centro do mapa; o card vira botão para o Dossiê. */
  alertId?: string | null;
  onOpenAlert?: (alertId: string) => void;
};

/** O que o card mostra: ícone à esquerda + título + subtítulo (+ ação), 1 linha cada. */
type CardContent = { icon: string; title: string; subtitle: string; action?: string };

/** Altura fixa: 2 linhas; 3 só na região crítica (cresce com animação suave). */
const HEIGHT_NORMAL = 72;
const HEIGHT_ALERT = 94;
const HEIGHT_MS = 200;

function vizinhos(n: number): string {
  return `${n} ${n === 1 ? 'vizinho' : 'vizinhos'}`;
}

/**
 * Textos do card (regras 15 e 16: acolhimento, sem regras técnicas, sem informar
 * ausência). Os números vêm de count_active_neighbors, que conta moradores DISTINTOS
 * (regra 11); o próprio usuário não é chamado de "vizinho" de si mesmo.
 */
function cardContent({ neighbors, tooLarge, error, alertId }: Props): CardContent {
  if (tooLarge) {
    return { icon: '🔍', title: 'Aproxime o mapa', subtitle: 'para ver os vizinhos desta região' };
  }
  if (neighbors && alertId) {
    const { users_150m: total, includes_me: me } = neighbors;
    // Contagem só quando soma (regra 15); o centro da tela pode ter menos que a região.
    let subtitle = 'Moradores relatando agora';
    if (me && total > 1) subtitle = `Você e mais ${vizinhos(total - 1)} relatando`;
    else if (!me && total > 0) subtitle = `${vizinhos(total)} relatando agora`;
    return {
      icon: '🚨',
      title: 'Região em alerta',
      subtitle,
      action: 'Toque para ver o dossiê e ligar ›',
    };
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

/**
 * Card fixo sobre o mapa. Altura fixa de 2 linhas; na região crítica cresce para 3
 * (com animação) e o card inteiro vira botão para o Dossiê.
 */
export function NeighborsCard(props: Props) {
  const colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const { neighbors, loading, tooLarge, error, alertId, onOpenAlert } = props;
  const content = cardContent(props);
  const shown = useFadedContent(content);
  // Erro com dados antigos na tela: mantém o texto e só sinaliza com um ⚠ pequeno.
  const stale = error !== null && neighbors !== null && !tooLarge;
  const critical = content.action !== undefined && !!alertId;

  const height = useRef(new Animated.Value(HEIGHT_NORMAL)).current;
  useEffect(() => {
    Animated.timing(height, {
      toValue: critical ? HEIGHT_ALERT : HEIGHT_NORMAL,
      duration: HEIGHT_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // altura não roda no driver nativo
    }).start();
  }, [critical, height]);

  return (
    <Pressable
      disabled={!critical}
      onPress={() => {
        if (alertId) onOpenAlert?.(alertId);
      }}
      accessibilityRole={critical ? 'button' : undefined}
      accessibilityLabel={critical ? 'Região em alerta. Abrir dossiê e ligar' : undefined}
    >
      {({ pressed }) => (
        <Animated.View
          style={[styles.card, critical && styles.cardAlert, pressed && styles.pressed, { height }]}
        >
          <Animated.View style={[styles.row, { opacity: shown.opacity }]}>
            <Text style={styles.icon}>{shown.content.icon}</Text>
            <View style={styles.texts}>
              <Text style={styles.title} numberOfLines={1}>
                {shown.content.title}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {shown.content.subtitle}
              </Text>
              {shown.content.action ? (
                <Text style={styles.action} numberOfLines={1}>
                  {shown.content.action}
                </Text>
              ) : null}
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
        </Animated.View>
      )}
    </Pressable>
  );
}

const FADE_MS = 120;

function sameContent(a: CardContent, b: CardContent): boolean {
  return (
    a.icon === b.icon && a.title === b.title && a.subtitle === b.subtitle && a.action === b.action
  );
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

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    card: {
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
    cardAlert: { borderWidth: 2, borderColor: colors.danger },
    action: { color: colors.danger, fontSize: 13, fontWeight: '700' },
    pressed: { opacity: 0.8 },
  });
