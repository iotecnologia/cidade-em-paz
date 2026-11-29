import { Link, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CallPoliceSection } from '@/components/emergency/CallPoliceSection';
import { findOption, REPORT_CATEGORIES } from '@/constants/categories';
import type { AppError } from '@/constants/errors';
import { buildCallScript, type Confirmation, confirmationPhrase } from '@/constants/legal';
import { K_ANONYMITY_MIN } from '@/constants/map';
import { alertPublicUrl } from '@/constants/site';
import { useAlertBroadcast } from '@/hooks/useAlertBroadcast';
import type { Palette } from '@/constants/theme';
import { useColors, useThemedStyles } from '@/theme/ThemeProvider';
import { type AlertDetails, getAlert } from '@/services/reports';
import type { ReportCategory } from '@/types/database';

/** 'live' = recarga disparada pelo Broadcast: silenciosa, sem spinner. */
type LoadMode = 'initial' | 'button' | 'pull' | 'live';

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function formatDay(date: Date): string {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`;
}

/** "às 22:10" hoje; "em 28/11 às 22:10" em outro dia. Formato manual: não depende do Intl. */
function formatMoment(iso: string): string {
  const date = new Date(iso);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  return date.toDateString() === new Date().toDateString()
    ? `às ${time}`
    : `em ${formatDay(date)} às ${time}`;
}

/**
 * Número de moradores para o script e o compartilhamento, sempre com a janela certa:
 * última hora quando há pelo menos K; senão o pico do alerta ("últimas horas");
 * alerta encerrado cita o dia.
 */
function alertConfirmation(alert: AlertDetails): Confirmation {
  if (!alert.is_active) {
    return { kind: 'past', users: alert.peak_users, day: formatDay(new Date(alert.last_report_at)) };
  }
  if (alert.users_last_hour !== null && alert.users_last_hour >= K_ANONYMITY_MIN) {
    return { kind: 'recent', users: alert.users_last_hour };
  }
  return { kind: 'hours', users: alert.peak_users };
}

/** Categorias em contagem absoluta, da maior para a menor (regra 12: nunca porcentagem). */
function sortedCategories(alert: AlertDetails): { category: ReportCategory; total: number }[] {
  return (Object.entries(alert.categories) as [ReportCategory, number][])
    .map(([category, total]) => ({ category, total }))
    .sort((a, b) => b.total - a.total);
}

// Rota "/alerta/<id>": Dossiê da região afetada. Carrega ao abrir, quando a pessoa
// pede (botão ou puxar para baixo) e ao vivo via Broadcast enquanto o alerta está ativo.
export default function AlertScreen() {
  const colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [alert, setAlert] = useState<AlertDetails | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const [loading, setLoading] = useState<LoadMode | null>('initial');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const requestIdRef = useRef(0);

  const load = useCallback(
    async (mode: LoadMode) => {
      const requestId = ++requestIdRef.current;
      if (mode !== 'live') setLoading(mode);
      const result = await getAlert(String(id ?? ''));
      if (requestId !== requestIdRef.current) return;

      setLoading(null);
      if (result.error) {
        // Mantém os dados anteriores na tela e só avisa do erro.
        setError(result.error);
        return;
      }
      setError(null);
      setNotFound(result.data === null);
      setAlert(result.data);
      setUpdatedAt(new Date());
    },
    [id],
  );

  useEffect(() => {
    void load('initial');
  }, [load]);

  // Regra 10: ao vivo só com o alerta ativo; o evento só avisa, os dados vêm do get_alert.
  const live = useAlertBroadcast(
    alert?.id ?? null,
    alert?.is_active ?? false,
    useCallback(() => void load('live'), [load]),
  );

  async function handleShare(current: AlertDetails) {
    const where = current.neighborhood ? `no bairro ${current.neighborhood}` : 'numa região';
    const url = alertPublicUrl(current.id);
    const message = [
      `Perturbação do sossego ${where}: a ocorrência ${confirmationPhrase(alertConfirmation(current))} no app Cidade em Paz.`,
      url,
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await Share.share({ message });
    } catch {
      // A pessoa fechou a janela de compartilhar ou o sistema recusou: nada a fazer.
    }
  }

  const header = <Stack.Screen options={{ title: 'Dossiê' }} />;

  if (loading === 'initial' && !alert) {
    return (
      <View style={styles.center}>
        {header}
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.muted}>Carregando o Dossiê…</Text>
      </View>
    );
  }

  if (!alert) {
    return (
      <View style={styles.center}>
        {header}
        <Text style={styles.title}>{notFound ? 'Dossiê não encontrado' : 'Não foi possível carregar'}</Text>
        <Text style={styles.muted}>
          {notFound ? 'Este alerta não existe ou o link está incompleto.' : error?.message}
        </Text>
        {!notFound ? <PrimaryButton label="Tentar de novo" onPress={() => void load('button')} /> : null}
        <Link href="/" style={styles.link}>
          Voltar ao mapa
        </Link>
      </View>
    );
  }

  const categories = sortedCategories(alert);
  const script = buildCallScript({
    neighborhood: alert.neighborhood,
    confirmation: alertConfirmation(alert),
  });

  return (
    <ScrollView
      style={styles.screen}
      // Barra de navegação do Android (edge-to-edge): o fim da tela não fica atrás dela.
      contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
      refreshControl={
        <RefreshControl
          refreshing={loading === 'pull'}
          onRefresh={() => void load('pull')}
          tintColor={colors.accent}
          colors={[colors.accent]}
          progressBackgroundColor={colors.surface}
        />
      }
    >
      {header}

      <View style={styles.card}>
        <View style={styles.badges}>
          <View style={[styles.badge, alert.is_active ? styles.badgeActive : styles.badgeEnded]}>
            <Text style={styles.badgeText}>{alert.is_active ? '● Ativo agora' : 'Encerrado'}</Text>
          </View>
          {live === 'live' ? (
            <View style={[styles.badge, styles.badgeLive]}>
              <Text style={styles.badgeLiveText}>● Ao vivo</Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.title}>{alert.neighborhood ?? 'Região afetada'}</Text>
        <Text style={styles.muted}>
          Começou {formatMoment(alert.created_at)} · último relato {formatMoment(alert.last_report_at)}
        </Text>
        {!alert.is_active ? (
          <Text style={styles.muted}>
            Alerta encerrado · último relato {formatMoment(alert.last_report_at)}
          </Text>
        ) : null}
      </View>

      {/* Regra 15: número só quando soma (>= K); nunca "poucos" nem "nenhum". */}
      <View style={styles.stats}>
        {alert.users_last_hour !== null ? (
          <Stat value={String(alert.users_last_hour)} label="moradores na última hora" />
        ) : alert.is_active ? (
          <Stat value="Ativo agora" label="alerta em andamento na região" />
        ) : null}
        <Stat value={String(alert.peak_users)} label="moradores no pico do alerta" />
      </View>

      {/* Sem nenhuma fonte com K+ moradores, a seção inteira some (regra 15). */}
      {categories.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Fontes do barulho</Text>
          {categories.map(({ category, total }) => {
            const option = findOption(REPORT_CATEGORIES, category);
            return (
              <View key={category} style={styles.categoryRow}>
                <Text style={styles.text}>
                  {option?.emoji} {option?.label ?? category}
                </Text>
                <Text style={styles.strong}>
                  {total} {total === 1 ? 'morador' : 'moradores'}
                </Text>
              </View>
            );
          })}
          <Text style={styles.caption}>
            Cada morador pode indicar mais de uma fonte. Algumas fontes podem não aparecer, para
            proteger quem relatou.
          </Text>
        </View>
      ) : null}

      <CallPoliceSection script={script} />

      <PrimaryButton label="Compartilhar" onPress={() => void handleShare(alert)} />

      <Pressable
        style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
        onPress={() => void load('button')}
        disabled={loading !== null}
        accessibilityRole="button"
      >
        {loading === 'button' ? (
          <ActivityIndicator color={colors.text} />
        ) : (
          <Text style={styles.secondaryLabel}>Atualizar</Text>
        )}
      </Pressable>
      {error ? <Text style={styles.error}>Sem atualização agora. {error.message}</Text> : null}
      {updatedAt ? (
        <Text style={styles.caption}>
          Atualizado às {pad(updatedAt.getHours())}:{pad(updatedAt.getMinutes())}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.caption}>{label}</Text>
    </View>
  );
}

function PrimaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Text style={styles.primaryLabel}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    content: { gap: 12, padding: 16 },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      padding: 24,
      backgroundColor: colors.background,
    },
    card: {
      gap: 8,
      padding: 16,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
    badgeLive: { borderWidth: 1, borderColor: colors.accent },
    badgeLiveText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
    badgeActive: { backgroundColor: colors.danger },
    badgeEnded: { backgroundColor: colors.border },
    badgeText: { color: colors.text, fontSize: 12, fontWeight: '700' },
    title: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'left' },
    sectionTitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
    text: { color: colors.text, fontSize: 15 },
    strong: { color: colors.text, fontSize: 15, fontWeight: '700' },
    muted: { color: colors.textMuted, fontSize: 14 },
    caption: { color: colors.textMuted, fontSize: 12 },
    error: { color: colors.danger, fontSize: 13 },
    link: { color: colors.accent, fontSize: 15, textDecorationLine: 'underline', marginTop: 8 },
    stats: { flexDirection: 'row', gap: 12 },
    stat: {
      flex: 1,
      gap: 4,
      padding: 14,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    statValue: { color: colors.text, fontSize: 24, fontWeight: '800' },
    categoryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    primary: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 52,
      paddingHorizontal: 20,
      borderRadius: 12,
      backgroundColor: colors.accent,
    },
    primaryLabel: { color: colors.background, fontSize: 16, fontWeight: '700' },
    secondary: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
    },
    secondaryLabel: { color: colors.text, fontSize: 15, fontWeight: '600' },
    pressed: { opacity: 0.7 },
  });
