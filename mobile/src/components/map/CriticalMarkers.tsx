import { Marker } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Palette } from '@/constants/theme';
import { useThemedStyles } from '@/theme/ThemeProvider';
import { groupCriticalAlerts } from '@/lib/geo';
import type { HeatmapCell } from '@/services/reports';

type Props = {
  cells: HeatmapCell[];
  onPress: (alertId: string) => void;
};

/** Duração de um ciclo do pulso. */
const PULSE_MS = 1_600;
/** Tamanho do círculo vermelho do marcador. */
const DOT = 36;
/** Área do marcador: cabe o anel no tamanho máximo do pulso. */
const BOX = 84;

/**
 * Marcador "Vermelho Pulsante" no centro de cada região em alerta, tocável, abrindo
 * o Dossiê. Um marcador por alerta (as células são agrupadas por alert_id).
 * Pulso com Animated + useNativeDriver: roda na thread nativa, sem re-renderizar o
 * mapa. Sem dependência nova — o Marker já vem no @maplibre/maplibre-react-native.
 */
export function CriticalMarkers({ cells, onPress }: Props) {
  const alerts = useMemo(() => groupCriticalAlerts(cells), [cells]);
  const reduceMotion = useReduceMotion();

  return (
    <>
      {alerts.map((alert) => (
        <Marker
          key={alert.alertId}
          id={`alerta-${alert.alertId}`}
          lngLat={[alert.lng, alert.lat]}
          anchor="center"
        >
          <Pressable
            onPress={() => onPress(alert.alertId)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Região em alerta. Abrir dossiê"
          >
            <PulsingDot animated={!reduceMotion} />
          </Pressable>
        </Marker>
      ))}
    </>
  );
}

function PulsingDot({ animated }: { animated: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animated) {
      progress.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: PULSE_MS,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [animated, progress]);

  const ringStyle = {
    opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
    transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, BOX / DOT] }) }],
  };

  return (
    <View style={styles.box}>
      {animated ? <Animated.View style={[styles.ring, ringStyle]} /> : null}
      <View style={styles.dot}>
        <Text style={styles.emoji}>🚨</Text>
      </View>
    </View>
  );
}

/** Respeita "Remover animações" do celular: com ele ligado, o marcador fica parado. */
function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (mounted) setReduce(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return reduce;
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    box: { width: BOX, height: BOX, alignItems: 'center', justifyContent: 'center' },
    ring: {
      position: 'absolute',
      width: DOT,
      height: DOT,
      borderRadius: DOT / 2,
      backgroundColor: colors.danger,
    },
    dot: {
      width: DOT,
      height: DOT,
      borderRadius: DOT / 2,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderColor: colors.text,
      backgroundColor: colors.danger,
    },
    emoji: { fontSize: 16 },
  });
