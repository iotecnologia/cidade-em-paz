import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ANNOYANCE_LEVELS,
  findOption,
  NOISE_LEVELS,
  REPORT_CATEGORIES,
} from '@/constants/categories';
import { CallPoliceSection } from '@/components/emergency/CallPoliceSection';
import { type AppError, appError } from '@/constants/errors';
import { buildCallScript } from '@/constants/legal';
import { RENEWAL_MAX_DISTANCE_M } from '@/constants/map';
import { NOISE_MEASURE_DURATION_MS } from '@/constants/noise';
import type { Palette } from '@/constants/theme';
import { useColors, useThemedStyles } from '@/theme/ThemeProvider';
import { type Coordinate, getCurrentCoordinate } from '@/hooks/useForegroundLocation';
import { type NoiseMeterState, useNoiseMeter } from '@/hooks/useNoiseMeter';
import { distanceMeters } from '@/lib/geo';
import { createReport, type CreateReportResult, type RenewalCandidate } from '@/services/reports';
import type { AnnoyanceLevel, NoiseLevel, ReportCategory } from '@/types/database';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Chamado depois de um relato gravado (o mapa busca de novo na hora). */
  onReported: (result: CreateReportResult) => void;
  /** Chamado ao tocar em "Ver Dossiê" quando o relato entrou num alerta. */
  onOpenDossier: (alertId: string) => void;
  /**
   * "O barulho continua": abre já enviando, com a categoria e o nível do último relato
   * (sem medição — ela é do momento). null/ausente = fluxo normal de 2 toques.
   */
  autoSend?: RenewalCandidate | null;
};

type Choice = { category: ReportCategory; annoyance: AnnoyanceLevel; noiseLevel?: NoiseLevel };

type Step =
  | { name: 'category' }
  | { name: 'annoyance'; category: ReportCategory }
  | { name: 'sending' }
  | { name: 'success'; result: CreateReportResult; choice: Choice }
  | { name: 'error'; error: AppError; choice: Choice };

/** Distância (px) de onde a folha sobe ao abrir. */
const SLIDE_FROM = 480;

/**
 * Bottom sheet de denúncia em 2 toques (Tela 2):
 *   toque 1 = categoria → toque 2 = nível de incômodo (já envia).
 * Medição do microfone opcional antes do toque 2. Sem TextInput (regra 7).
 * Feito com o Modal do React Native: nenhuma dependência nativa nova.
 */
export function ReportSheet({ visible, onClose, onReported, onOpenDossier, autoSend }: Props) {
  const styles = useThemedStyles(makeStyles);
  // Enquanto envia, não deixa fechar (fundo, "voltar" do Android): a resposta precisa chegar.
  const [busy, setBusy] = useState(false);
  const requestClose = () => {
    if (!busy) onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={requestClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={requestClose}
          accessibilityRole="button"
          accessibilityLabel="Fechar"
        />
        {/* O Modal desmonta o conteúdo ao fechar: cada abertura começa do zero. */}
        <SheetBody
          onBusyChange={setBusy}
          onClose={requestClose}
          onReported={onReported}
          onOpenDossier={onOpenDossier}
          autoSend={autoSend ?? null}
        />
      </View>
    </Modal>
  );
}

function SheetBody(props: {
  onBusyChange: (busy: boolean) => void;
  onClose: () => void;
  onReported: (result: CreateReportResult) => void;
  onOpenDossier: (alertId: string) => void;
  autoSend: RenewalCandidate | null;
}) {
  const colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const meter = useNoiseMeter();
  // Renovação abre direto em "Enviando…", sem piscar a tela de categorias.
  const [step, setStep] = useState<Step>(props.autoSend ? { name: 'sending' } : { name: 'category' });
  const translateY = useRef(new Animated.Value(SLIDE_FROM)).current;
  // Lido uma vez ao montar: cada abertura do sheet é uma sessão nova.
  const autoSendRef = useRef(props.autoSend);

  // GPS (regra 6): a leitura começa ao abrir, para o envio não esperar. Vive só nesta
  // referência em memória, é usada uma vez pela RPC e descartada.
  const coordsRef = useRef<Promise<Coordinate | null> | null>(null);

  useEffect(() => {
    coordsRef.current = getCurrentCoordinate();
    Animated.timing(translateY, {
      toValue: 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    const renewal = autoSendRef.current;
    if (renewal) {
      void send(
        { category: renewal.category, annoyance: renewal.annoyance },
        renewal.center,
      );
    }
    return () => {
      coordsRef.current = null;
    };
    // `send` usa só refs e setters estáveis; roda uma vez por abertura.
  }, [translateY]);

  /**
   * Envia o relato. `renewalCenter` (só na renovação): se o GPS lido agora estiver a mais
   * de 200 m do último relato, não envia e volta ao fluxo normal de 2 toques.
   */
  async function send(choice: Choice, renewalCenter?: Coordinate) {
    meter.cancel();
    setStep({ name: 'sending' });
    props.onBusyChange(true);

    const coords = await (coordsRef.current ?? getCurrentCoordinate());
    coordsRef.current = null; // nova tentativa = nova leitura do GPS

    if (renewalCenter && (!coords || distanceMeters(coords, renewalCenter) > RENEWAL_MAX_DISTANCE_M)) {
      props.onBusyChange(false);
      setStep({ name: 'category' });
      return;
    }

    const response = coords
      ? await createReport({ ...coords, ...choice })
      : { data: null, error: appError('INVALID_LOCATION') };

    props.onBusyChange(false);
    if (response.error) {
      setStep({ name: 'error', error: response.error, choice });
      return;
    }
    setStep({ name: 'success', result: response.data, choice });
    props.onReported(response.data);
  }

  function handleAnnoyance(category: ReportCategory, annoyance: AnnoyanceLevel) {
    const measured = meter.state.status === 'done' ? meter.state.level : null;
    void send({ category, annoyance, noiseLevel: measured ?? undefined });
  }

  const measuring = meter.state.status === 'requesting' || meter.state.status === 'measuring';

  return (
    <Animated.View
      style={[styles.sheet, { paddingBottom: insets.bottom + 16, transform: [{ translateY }] }]}
    >
      <View style={styles.handle} />
      <ScrollView contentContainerStyle={styles.content} bounces={false}>
        {step.name === 'category' ? (
          <>
            <Header
              title="Reportar som alto aqui"
              subtitle="Qual é a fonte do barulho? Sua posição exata não é guardada: o relato marca só a região afetada."
            />
            <View style={styles.grid}>
              {REPORT_CATEGORIES.map((option) => (
                <OptionButton
                  key={option.value}
                  style={styles.gridItem}
                  emoji={option.emoji}
                  label={option.label}
                  onPress={() => setStep({ name: 'annoyance', category: option.value })}
                />
              ))}
            </View>
            <SecondaryButton label="Cancelar" onPress={props.onClose} />
          </>
        ) : null}

        {step.name === 'annoyance' ? (
          <>
            <Pressable
              onPress={() => setStep({ name: 'category' })}
              disabled={measuring}
              hitSlop={8}
              style={measuring && styles.disabled}
            >
              <Text style={styles.back}>
                ‹ {findOption(REPORT_CATEGORIES, step.category)?.emoji}{' '}
                {findOption(REPORT_CATEGORIES, step.category)?.label} · trocar
              </Text>
            </Pressable>
            <Header title="Quanto está incomodando?" subtitle="Tocar numa opção já envia o relato." />

            <NoiseSection state={meter.state} onMeasure={() => void meter.measure()} onCancel={meter.cancel} />

            {ANNOYANCE_LEVELS.map((option) => (
              <OptionButton
                key={option.value}
                emoji={option.emoji}
                label={option.label}
                disabled={measuring}
                onPress={() => handleAnnoyance(step.category, option.value)}
              />
            ))}
          </>
        ) : null}

        {step.name === 'sending' ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={styles.muted}>Enviando relato…</Text>
          </View>
        ) : null}

        {step.name === 'success' ? (
          <>
            <Header
              title="✓ Relato registrado com sucesso"
              subtitle={successText(step.result.users_nearby)}
            />
            {step.result.alert_id ? (
              <>
                <Text style={styles.text}>
                  Esta região atingiu o número crítico de moradores e tem um Dossiê ativo.
                </Text>
                <PrimaryButton
                  label="Ver Dossiê da região afetada"
                  onPress={() => props.onOpenDossier(step.result.alert_id as string)}
                />
              </>
            ) : null}
            {/* Regra 14: ligação disponível desde o primeiro relato, mesmo sozinho. */}
            <CallPoliceSection script={successScript(step.result, step.choice)} />
            <SecondaryButton label="Fechar" onPress={props.onClose} />
          </>
        ) : null}

        {step.name === 'error' ? (
          <ErrorContent
            error={step.error}
            onRetry={() => void send(step.choice)}
            onClose={props.onClose}
          />
        ) : null}
      </ScrollView>
    </Animated.View>
  );
}

/**
 * Texto de sucesso a partir do users_nearby (já mascarado pelo backend abaixo de K).
 * Linguagem de acolhimento (regra 15): deu certo, está protegido, não está sozinho.
 */
function successText(usersNearby: number): string {
  const others = usersNearby - 1;
  if (others <= 0) {
    return 'Seu relato é sigiloso: ele não pede seu nome e nunca é mostrado aos seus vizinhos. Ele já está valendo e se soma aos relatos de outros moradores da região.';
  }
  return others === 1
    ? 'Você não está sozinho: mais 1 vizinho também relatou nesta região.'
    : `Você não está sozinho: mais ${others} vizinhos também relataram nesta região.`;
}

/**
 * Script da ligação após o relato. Com alert_id, versão com quórum: users_nearby conta
 * moradores distintos das últimas 3 h, então a frase cita "nas últimas horas" (regra 15).
 * Sem alerta, versão "sozinho", já com a fonte escolhida.
 */
function successScript(result: CreateReportResult, choice: Choice): string {
  return buildCallScript({
    category: choice.category,
    confirmation: result.alert_id ? { kind: 'hours', users: result.users_nearby } : null,
  });
}

function ErrorContent({
  error,
  onRetry,
  onClose,
}: {
  error: AppError;
  onRetry: () => void;
  onClose: () => void;
}) {
  // Limites anti-spam: não adianta tentar de novo agora.
  if (error.code === 'RATE_LIMIT_AREA' || error.code === 'RATE_LIMIT_NIGHT') {
    return (
      <>
        <Header
          title={error.code === 'RATE_LIMIT_AREA' ? 'Seu relato já está contando' : 'Seus relatos já estão valendo'}
          subtitle={error.message}
        />
        {/* Quem caiu no limite já tem relato ativo: a ligação continua disponível (regra 14). */}
        <CallPoliceSection script={buildCallScript({})} />
        <PrimaryButton label="Entendi" onPress={onClose} />
      </>
    );
  }
  return (
    <>
      <Header title="Não foi possível enviar" subtitle={error.message} />
      <PrimaryButton label="Tentar de novo" onPress={onRetry} />
      <SecondaryButton label="Fechar" onPress={onClose} />
    </>
  );
}

/** Medição opcional. Mostra só a faixa (nunca número nem "dB" — regra 8). */
function NoiseSection({
  state,
  onMeasure,
  onCancel,
}: {
  state: NoiseMeterState;
  onMeasure: () => void;
  onCancel: () => void;
}) {
  const colors = useColors();
  const styles = useThemedStyles(makeStyles);
  const seconds = Math.round(NOISE_MEASURE_DURATION_MS / 1000);
  let body: ReactNode;

  switch (state.status) {
    case 'idle':
      body = (
        <>
          <SecondaryButton label="🎙️ Medir o som (opcional)" onPress={onMeasure} />
          <Text style={styles.caption}>
            Usa o microfone por {seconds} segundos. Nenhum áudio é guardado ou enviado.
          </Text>
        </>
      );
      break;
    case 'requesting':
      body = <Text style={styles.text}>Aguardando permissão do microfone…</Text>;
      break;
    case 'measuring':
      body = (
        <View style={styles.row}>
          <ActivityIndicator color={colors.accent} />
          <Text style={[styles.text, styles.flex]}>Medindo… {state.secondsLeft}</Text>
          <Pressable onPress={onCancel} hitSlop={8}>
            <Text style={styles.link}>Cancelar</Text>
          </Pressable>
        </View>
      );
      break;
    case 'done': {
      const option = state.level ? findOption(NOISE_LEVELS, state.level) : undefined;
      body = (
        <>
          {option ? (
            <>
              <Text style={styles.text}>
                {option.emoji} Faixa estimada: <Text style={styles.strong}>{option.label}</Text>
              </Text>
              <Text style={styles.caption}>
                Estimativa do microfone do celular, não é medição oficial.
              </Text>
            </>
          ) : (
            <Text style={styles.text}>
              O microfone captou pouco som daqui — o relato vai sem medição.
            </Text>
          )}
          <Pressable onPress={onMeasure} hitSlop={8}>
            <Text style={styles.link}>Medir de novo</Text>
          </Pressable>
        </>
      );
      break;
    }
    case 'denied':
      body = (
        <>
          <Text style={styles.text}>
            Sem acesso ao microfone. O relato pode ser enviado sem medição.
          </Text>
          <Pressable
            onPress={state.canAskAgain ? onMeasure : () => void Linking.openSettings()}
            hitSlop={8}
          >
            <Text style={styles.link}>
              {state.canAskAgain ? 'Permitir microfone' : 'Abrir configurações'}
            </Text>
          </Pressable>
        </>
      );
      break;
    case 'error':
      body = (
        <>
          <Text style={styles.text}>
            Não foi possível medir agora. O relato pode ser enviado sem medição.
          </Text>
          <Pressable onPress={onMeasure} hitSlop={8}>
            <Text style={styles.link}>Tentar medir de novo</Text>
          </Pressable>
        </>
      );
      break;
  }

  return <View style={styles.noiseBox}>{body}</View>;
}

function Header({ title, subtitle }: { title: string; subtitle?: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.header}>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.muted}>{subtitle}</Text> : null}
    </View>
  );
}

function OptionButton(props: {
  emoji: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      style={({ pressed }) => [
        styles.option,
        props.style,
        pressed && styles.pressed,
        props.disabled && styles.disabled,
      ]}
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityRole="button"
      accessibilityLabel={props.label}
    >
      <Text style={styles.optionEmoji}>{props.emoji}</Text>
      <Text style={styles.optionLabel}>{props.label}</Text>
    </Pressable>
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

function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <Text style={styles.secondaryLabel}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
    sheet: {
      maxHeight: '88%',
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
      marginBottom: 8,
      borderRadius: 2,
      backgroundColor: colors.border,
    },
    content: { gap: 12, paddingTop: 8 },
    header: { gap: 4 },
    title: { color: colors.text, fontSize: 20, fontWeight: '700' },
    muted: { color: colors.textMuted, fontSize: 14 },
    text: { color: colors.text, fontSize: 15 },
    strong: { fontWeight: '700' },
    caption: { color: colors.textMuted, fontSize: 12 },
    link: { color: colors.accent, fontSize: 15, fontWeight: '600' },
    back: { color: colors.textMuted, fontSize: 14 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
    gridItem: { width: '48%' },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
    },
    optionEmoji: { fontSize: 22 },
    optionLabel: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
    noiseBox: {
      gap: 8,
      padding: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    flex: { flex: 1 },
    centered: { alignItems: 'center', gap: 12, paddingVertical: 32 },
    primary: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 52,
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
    disabled: { opacity: 0.4 },
  });
