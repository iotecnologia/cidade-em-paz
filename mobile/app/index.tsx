import {
  Camera,
  type CameraRef,
  type InitialViewState,
  type LngLat,
  type LngLatBounds,
  Map as MapLibreMap,
  type MapRef,
  NativeUserLocation,
  type ViewStateChangeEvent,
} from '@maplibre/maplibre-react-native';
import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { CriticalMarkers } from '@/components/map/CriticalMarkers';
import { AppMenu } from '@/components/menu/AppMenu';
import { HeatmapLayer } from '@/components/map/HeatmapLayer';
import { NeighborsCard } from '@/components/map/NeighborsCard';
import { RenewButton } from '@/components/report/RenewButton';
import { ReportButton } from '@/components/report/ReportButton';
import { ReportSheet } from '@/components/report/ReportSheet';
import {
  CRITICAL_TAP_RADIUS_M,
  FALLBACK_CENTER,
  FALLBACK_ZOOM,
  INITIAL_ZOOM,
  MAP_STYLES,
} from '@/constants/map';
import type { Palette } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/theme/ThemeProvider';
import { useForegroundLocation } from '@/hooks/useForegroundLocation';
import { useHeatmapPolling, type Viewport } from '@/hooks/useHeatmapPolling';
import { useRenewal } from '@/hooks/useRenewal';
import { findCriticalAlertAt } from '@/lib/geo';
import type { RenewalCandidate } from '@/services/reports';

/** Converte o formato do MapLibre ([oeste, sul, leste, norte] e [lng, lat]) no nosso. */
function toViewport(bounds: LngLatBounds, center: LngLat): Viewport {
  const [west, south, east, north] = bounds;
  return {
    bounds: { minLat: south, minLng: west, maxLat: north, maxLng: east },
    center: { lat: center[1], lng: center[0] },
  };
}

// Tela 1 (rota "/"): mapa (claro ou escuro, conforme o tema) com a mancha de calor e o card de vizinhos.
export default function MapScreen() {
  const { colors, scheme, setApproxPosition } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { state: location, refresh: refreshLocation } = useForegroundLocation();

  // Tema Dia/Noite: entrega a posição que o mapa já tem em memória. O provider
  // arredonda (~11 km) e não salva nem envia (regra 6).
  const approxCoords = location.status === 'granted' ? location.coords : null;
  useEffect(() => {
    setApproxPosition(approxCoords);
  }, [approxCoords, setApproxPosition]);
  const mapRef = useRef<MapRef>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  // Renovação escolhida ao tocar em "O barulho continua"; null = fluxo normal.
  const [autoSend, setAutoSend] = useState<RenewalCandidate | null>(null);
  const polling = useHeatmapPolling(viewport);
  const renewal = useRenewal(location.status === 'granted');

  // Posição de abertura da câmera: calculada uma vez só (o Camera só lê no início).
  const startRef = useRef<InitialViewState | null>(null);
  // true quando a pessoa arrasta/dá zoom com o dedo: a partir daí não movemos a câmera sozinhos.
  const userMovedRef = useRef(false);
  // true depois que a câmera foi (ou desistiu de ir) até a posição precisa.
  const didInitialFlyRef = useRef(false);

  // Fim de cada movimento do mapa (arrastar, zoom, recentralizar).
  const handleRegionDidChange = useCallback(
    (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      const { bounds, center, userInteraction } = event.nativeEvent;
      if (userInteraction) userMovedRef.current = true;
      setViewport(toViewport(bounds, center));
    },
    [],
  );

  // Abre o Dossiê. Ignora um 2º pedido em seguida: tocar no marcador também pode
  // disparar o toque do mapa, e o Dossiê não deve abrir duas vezes.
  const lastOpenRef = useRef(0);
  const openAlert = useCallback((alertId: string) => {
    const now = Date.now();
    if (now - lastOpenRef.current < 800) return;
    lastOpenRef.current = now;
    router.push({ pathname: '/alerta/[id]', params: { id: alertId } });
  }, []);

  // Toque no mapa: perto de uma região crítica com alerta, abre o Dossiê dela (Tela 3).
  const cells = polling.cells;
  const handleMapPress = useCallback(
    (event: NativeSyntheticEvent<{ lngLat: LngLat }>) => {
      const [lng, lat] = event.nativeEvent.lngLat;
      const alertId = findCriticalAlertAt(cells, { lat, lng }, CRITICAL_TAP_RADIUS_M);
      if (alertId) openAlert(alertId);
    },
    [cells, openAlert],
  );

  // Centro do mapa numa região crítica: o card vira atalho para o Dossiê.
  const centerAlertId = useMemo(
    () =>
      viewport && !polling.tooLarge
        ? findCriticalAlertAt(cells, viewport.center, CRITICAL_TAP_RADIUS_M)
        : null,
    [cells, viewport, polling.tooLarge],
  );

  // Durante o movimento: marca cedo que foi o dedo, antes de o GPS preciso chegar.
  const handleRegionIsChanging = useCallback(
    (event: NativeSyntheticEvent<ViewStateChangeEvent>) => {
      if (event.nativeEvent.userInteraction) userMovedRef.current = true;
    },
    [],
  );

  // Vai até a posição PRECISA uma única vez, assim que ela chega e o mapa está pronto.
  // Se a pessoa já mexeu no mapa, não briga com ela.
  useEffect(() => {
    if (didInitialFlyRef.current || !mapLoaded) return;
    if (location.status !== 'granted' || location.source !== 'precise' || !location.coords) return;
    didInitialFlyRef.current = true;
    if (userMovedRef.current) return;
    cameraRef.current?.flyTo({
      center: [location.coords.lng, location.coords.lat],
      zoom: INITIAL_ZOOM,
      duration: 800,
    });
  }, [location, mapLoaded]);

  // Primeira leitura da área visível, caso o evento acima não dispare ao abrir.
  const handleMapLoaded = useCallback(async () => {
    setMapLoaded(true);
    const map = mapRef.current;
    if (!map) return;
    try {
      const [bounds, center] = await Promise.all([map.getBounds(), map.getCenter()]);
      setViewport((current) => current ?? toViewport(bounds, center));
    } catch {
      // Sem problema: o onRegionDidChange preenche no próximo movimento.
    }
  }, []);

  // Abre o sheet: `candidate` = renovação com 1 toque; null = relato novo em 2 toques.
  function openReport(candidate: RenewalCandidate | null) {
    setAutoSend(candidate);
    setReportOpen(true);
  }

  // Depois de um relato: mapa e status da renovação buscam de novo na hora.
  function handleReported() {
    polling.refresh();
    renewal.refresh();
  }

  // Relato entrou num alerta: fecha o sheet e abre o Dossiê (conteúdo real no Passo 5).
  function handleOpenDossier(alertId: string) {
    setReportOpen(false);
    router.push({ pathname: '/alerta/[id]', params: { id: alertId } });
  }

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

  // GPS só aqui, em memória, para posicionar a câmera ao abrir. A posição aproximada
  // (última conhecida) serve de ponto de partida; a precisa chega depois pelo flyTo acima.
  const coords = location.status === 'granted' ? location.coords : null;
  const searching = location.status === 'granted' && location.searching;
  if (!startRef.current) {
    startRef.current = coords
      ? { center: [coords.lng, coords.lat] as LngLat, zoom: INITIAL_ZOOM }
      : { center: [FALLBACK_CENTER.lng, FALLBACK_CENTER.lat] as LngLat, zoom: FALLBACK_ZOOM };
  }

  let bannerText: string | null = null;
  if (location.status === 'denied') bannerText = 'Ative a localização para ver sua região.';
  else if (!coords && searching) bannerText = 'Buscando sua localização…';
  else if (!coords) bannerText = 'Não foi possível obter sua localização. Mostrando Campinas.';

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />

      <MapLibreMap
        ref={mapRef}
        style={styles.map}
        mapStyle={MAP_STYLES[scheme]}
        logo={false}
        compass={false}
        // Atribuição ao OpenStreetMap/OpenFreeMap é obrigatória pela licença.
        attribution
        attributionPosition={{ top: insets.top + 8, left: 8 }}
        onRegionIsChanging={handleRegionIsChanging}
        onRegionDidChange={handleRegionDidChange}
        onPress={handleMapPress}
        onDidFinishLoadingMap={() => void handleMapLoaded()}
      >
        <Camera ref={cameraRef} initialViewState={startRef.current} />
        {location.status === 'granted' ? <NativeUserLocation /> : null}
        <HeatmapLayer cells={polling.cells} />
        <CriticalMarkers cells={polling.cells} onPress={openAlert} />
      </MapLibreMap>

      {/* Topo: menu ☰ à direita (a atribuição do mapa fica à esquerda), DEBUG e avisos */}
      <View style={[styles.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.menuRow} pointerEvents="box-none">
          <AppMenu />
        </View>
        {__DEV__ ? <DebugPanel onReported={polling.refresh} /> : null}
        {bannerText ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>{bannerText}</Text>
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
          alertId={centerAlertId}
          onOpenAlert={openAlert}
        />
        {renewal.candidate ? (
          <RenewButton onPress={() => openReport(renewal.candidate)} />
        ) : null}
        <ReportButton disabled={location.status !== 'granted'} onPress={() => openReport(null)} />
      </View>

      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        onReported={handleReported}
        onOpenDossier={handleOpenDossier}
        autoSend={autoSend}
      />
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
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
    menuRow: { flexDirection: 'row', justifyContent: 'flex-end' },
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
