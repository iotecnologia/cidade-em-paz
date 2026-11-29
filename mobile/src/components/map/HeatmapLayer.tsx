import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';

import { HEATMAP_THEMES } from '@/constants/map';
import type { HeatmapCell } from '@/services/reports';
import { useTheme } from '@/theme/ThemeProvider';

type Props = { cells: HeatmapCell[] };

/**
 * Mancha de calor das células ativas.
 *
 * Por que 3 camadas e não 1: no heatmap a cor sai da DENSIDADE de pontos, não de uma
 * propriedade do ponto. Com uma camada só, várias células "amarelo" próximas virariam
 * vermelho sem a região ser crítica. Cada camada filtra um `level` (calculado no backend)
 * e tem a rampa da própria cor; a crítica é desenhada por último, por cima.
 *
 * Raio: ~150 m no chão. No MapLibre, metros por pixel ≈ 78 271 × cos(lat) / 2^zoom;
 * em Campinas (~23° S) dá ~2,2 m/px no zoom 15, logo 150 m ≈ 68 px. A interpolação
 * exponencial de base 2 dobra o raio a cada nível de zoom, como o próprio mapa.
 */
export function HeatmapLayer({ cells }: Props) {
  const { levels, alphas } = HEATMAP_THEMES[useTheme().scheme];
  const data = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: cells.map((cell) => ({
        type: 'Feature',
        id: cell.cell_id,
        geometry: { type: 'Point', coordinates: [cell.lng, cell.lat] },
        properties: { level: cell.level },
      })),
    }),
    [cells],
  );

  return (
    <GeoJSONSource id="heatmap-cells" data={data}>
      {levels.map(({ level, rgb }) => (
        <Layer
          key={level}
          id={`heatmap-${level}`}
          type="heatmap"
          filter={['==', ['get', 'level'], level]}
          paint={{
            'heatmap-weight': 1,
            'heatmap-intensity': 1,
            'heatmap-radius': [
              'interpolate',
              ['exponential', 2],
              ['zoom'],
              9, 8,
              13, 17,
              15, 68,
              18, 545,
            ],
            'heatmap-color': [
              'interpolate',
              ['linear'],
              ['heatmap-density'],
              0, `rgba(${rgb}, 0)`,
              0.2, `rgba(${rgb}, ${alphas[0]})`,
              0.6, `rgba(${rgb}, ${alphas[1]})`,
              1, `rgba(${rgb}, ${alphas[2]})`,
            ],
            'heatmap-opacity': 0.9,
          }}
        />
      ))}
    </GeoJSONSource>
  );
}
