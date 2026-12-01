'use client';

import 'maplibre-gl/dist/maplibre-gl.css';

import { useEffect, useRef, useState } from 'react';

import { circleBounds, circlePolygon } from '@/lib/circle';

import styles from './dossier.module.css';

/** Mesmos estilos gratuitos do app (OpenFreeMap), um por tema. */
const MAP_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
} as const;

/** Worker do maplibre-gl copiado para /public por scripts/copy-maplibre-worker.mjs. */
const WORKER_PATH = '/maplibre/maplibre-gl-worker.mjs';

/** Folga ao redor do círculo, para a região caber com contexto (≈ 400 m visíveis). */
const MARGIN_M = 60;
const REGION_COLOR = '#EF4444';

type Props = {
  /** Centro de EXIBIÇÃO do alerta (0009: ponto médio arredondado, nunca a célula de alguém). */
  lat: number;
  lng: number;
  radiusM: number;
  /** Nome do bairro, quando a tabela de bairros existir; hoje sempre null. */
  neighborhood: string | null;
};

/**
 * Mapa pequeno da região afetada (regra 8: sem alfinete, sem marcador, sem endereço).
 * - Círculo do raio do quórum com borda difusa;
 * - SEM interação (interactive: false): não arrasta nem aproxima até nível de casa;
 * - tema claro/escuro do navegador, trocando sozinho;
 * - atribuição do OpenStreetMap sempre visível;
 * - a biblioteca só carrega depois do resto da página (import dinâmico).
 */
export function RegionMap({ lat, lng, radiusM, neighborhood }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let map: import('maplibre-gl').Map | null = null;
    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const styleUrl = () => (darkQuery.matches ? MAP_STYLES.dark : MAP_STYLES.light);
    const region = circlePolygon(lat, lng, radiusM);

    // Trocar de estilo apaga as camadas: o círculo é redesenhado a cada estilo novo.
    const drawRegion = () => {
      if (!map || map.getSource('regiao')) return;
      map.addSource('regiao', { type: 'geojson', data: region });
      map.addLayer({
        id: 'regiao-preenchimento',
        type: 'fill',
        source: 'regiao',
        paint: { 'fill-color': REGION_COLOR, 'fill-opacity': 0.16 },
      });
      map.addLayer({
        id: 'regiao-borda-difusa',
        type: 'line',
        source: 'regiao',
        paint: {
          'line-color': REGION_COLOR,
          'line-width': 14,
          'line-blur': 12,
          'line-opacity': 0.4,
        },
      });
    };

    const onThemeChange = () => map?.setStyle(styleUrl());

    (async () => {
      try {
        const maplibre = await import('maplibre-gl');
        if (cancelled || !containerRef.current) return;
        // O worker é servido de /public (copiado no predev/prebuild): o endereço que a
        // biblioteca calcula sozinha não existe depois do empacotamento do Next.
        maplibre.setWorkerUrl(`${WORKER_PATH}?v=${maplibre.getVersion()}`);
        const { Map } = maplibre;
        map = new Map({
          container: containerRef.current,
          style: styleUrl(),
          bounds: circleBounds(lat, lng, radiusM, MARGIN_M),
          interactive: false,
          attributionControl: { compact: false },
        });
        map.on('style.load', drawRegion);
        darkQuery.addEventListener('change', onThemeChange);
      } catch {
        // Sem WebGL (navegador antigo) ou falha ao carregar: fica só o texto.
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      darkQuery.removeEventListener('change', onThemeChange);
      map?.remove();
    };
  }, [lat, lng, radiusM]);

  return (
    <figure className={styles.mapFigure}>
      {failed ? null : (
        <div
          ref={containerRef}
          className={styles.map}
          role="img"
          aria-label="Mapa da área aproximada da região afetada"
        />
      )}
      <figcaption className={styles.caption}>
        Área aproximada da região afetada{neighborhood ? ` · Bairro ${neighborhood}` : ''}
      </figcaption>
    </figure>
  );
}
