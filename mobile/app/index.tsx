import {
  Camera,
  type CameraRef,
  type LngLat,
  type LngLatBounds,
  Map as MapLibreMap,
  type MapRef,
  NativeUserLocation,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { Stack } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DebugPanel } from '@/components/DebugPanel';
import { HeatmapLayer } from '@/components/map/HeatmapLayer';
import { NeighborsCard } from '@/components/map/NeighborsCard';
import {
  FALLBACK_CENTER,
  FALLBACK_ZOOM,
  INITIAL_ZOOM,
  MAP_STYLE_URL,
} from '@/constants/map';
import { colors } from '@/constants/theme';
import { useForegroundLocation } from '@/hooks/useForegroundLocation';
import { useHeatmapPolling, type Viewport } from '@/hooks/useHeatmapPolling';

/** Converte o formato do MapLibre ([oeste, sul, leste, norte] e [lng, lat]) no nosso. */
function toViewport(bounds: LngLatBounds, center: LngLat): Viewport {
  const [west, south, east, north] = bounds;
  return {
    bounds: { minLat: south, minLng: west, maxLat: north, maxLng: east },
    center: { lat: center[1], lng: center[0] },
  };
}

// Tela 1 (rota "/"): mapa escuro com a mancha de calor e o card de vizinhos.
export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const { state: location, refresh: refreshLocation } = useForegroundLocation();
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const polling = useHeatmapPolling(viewport);

  // Fim de cada movimento do mapa (arrastar, zoom, recentralizar).
  const handleRegionDidChange = useCallback(
    (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      const { bounds, center } = event.nativeEvent;
      setViewport(toViewport(bounds, center));
    },
    [],
  );

  // Primeira leitura da área visível, caso o evento acima não dispare ao abrir.
  const handleMapLoaded = useCallback(async () => {
    const map = mapRef.current;
    if (!map) return;
    try {
      const [bounds, center] = await Promise.all([map.getBounds(), map.getCenter()]);
      setViewport((current) => current ?? toViewport(bounds, center));
    } catch {
      // Sem problema: o onRegionDidChange preenche no próximo movimento.
    }
  }, []);

  async function handleRecenter() {
    if (location.status === 'denied') {
      void Linking.openSettings();
      return;
    }
    const coords = await refreshLocation();
    if (!coords) return;
    cameraRef.current?.flyTo({ center: [coords.lng, coords.lat], zoom: INITIAL_ZOOM, duration: 800 });
  }

  if (location.status === 'loading') {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator size="large" color={colors.accent} />
        <Text style={styles.muted}>Buscando sua localização…</Text>
      </View>
    );
  }

  // GPS real só aqui, em memória, para posicionar a câmera ao abrir.
  const coords = location.status === 'granted' ? location.coords : null;
  const hasCoords = coords !== null;
  const start = coords
    ? { center: [coords.lng, coords.lat] as LngLat, zoom: INITIAL_ZOOM }
    : { center: [FALLBACK_CENTER.lng, FALLBACK_CENTER.lat] as LngLat, zoom: FALLBACK_ZOOM };

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />

      <MapLibreMap
        ref={mapRef}
        style={styles.map}
        mapStyle={MAP_STYLE_URL}
        logo={false}
        compass={false}
        // Atribuição ao OpenStreetMap/OpenFreeMap é obrigatória pela licença.
        attribution
        attributionPosition={{ top: insets.top + 8, left: 8 }}
        onRegionDidChange={handleRegionDidChange}
        onDidFinishLoadingMap={() => void handleMapLoaded()}
      >
        <Camera ref={cameraRef} initialViewState={start} />
        {location.status === 'granted' ? <NativeUserLocation /> : null}
        <HeatmapLayer cells={polling.cells} />
      </MapLibreMap>

      {/* Topo: avisos e DEBUG */}
      <View style={[styles.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        {__DEV__ ? <DebugPanel onReported={polling.refresh} /> : null}
        {!hasCoords ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              {location.status === 'denied'
                ? 'Ative a localização para ver sua região.'
                : 'Não foi possível obter sua localização. Mostrando Campinas.'}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Rodapé: recentralizar + card */}
      <View style={[styles.bottom, { bottom: insets.bottom + 16 }]} pointerEvents="box-none">
        <Pressable
          style={styles.recenter}
          onPress={() => void handleRecenter()}
          accessibilityLabel={
            location.status === 'denied' ? 'Abrir configurações de localização' : 'Centralizar na minha localização'
          }
        >
          {location.status === 'denied' ? (
            <Text style={styles.recenterLabel}>Ativar localização</Text>
          ) : (
            <Text style={styles.recenterIcon}>◎</Text>
          )}
        </Pressable>
        <NeighborsCard
          neighbors={polling.neighbors}
          loading={polling.loading}
          tooLarge={polling.tooLarge}
          error={polling.error}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  map: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: colors.background,
  },
  muted: { color: colors.textMuted, fontSize: 15 },
  top: { position: 'absolute', left: 16, right: 16, gap: 8 },
  banner: {
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  bannerText: { color: colors.text, fontSize: 14 },
  bottom: { position: 'absolute', left: 16, right: 16, gap: 12 },
  recenter: {
    alignSelf: 'flex-end',
    minWidth: 48,
    height: 48,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  recenterIcon: { color: colors.text, fontSize: 20 },
  recenterLabel: { color: colors.text, fontSize: 14, fontWeight: '600' },
});
