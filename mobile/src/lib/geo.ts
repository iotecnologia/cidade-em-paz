// Contas geográficas simples feitas no app (sem PostGIS).
import type { Coordinate } from '@/hooks/useForegroundLocation';
import type { HeatmapCell } from '@/services/reports';

const EARTH_RADIUS_M = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Distância em metros entre dois pontos (fórmula de haversine). */
export function distanceMeters(a: Coordinate, b: Coordinate): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Uma região em alerta no mapa: um marcador por alerta, não por célula. */
export type CriticalAlert = { alertId: string; lat: number; lng: number };

/**
 * Agrupa as células CRÍTICAS por alert_id (o backend junta células a até 300 m no
 * mesmo alerta) e devolve o ponto médio de cada grupo, onde fica o marcador.
 */
export function groupCriticalAlerts(cells: readonly HeatmapCell[]): CriticalAlert[] {
  const groups = new Map<string, { lat: number; lng: number; count: number }>();
  for (const cell of cells) {
    if (cell.level !== 'critico' || !cell.alert_id) continue;
    const group = groups.get(cell.alert_id) ?? { lat: 0, lng: 0, count: 0 };
    group.lat += cell.lat;
    group.lng += cell.lng;
    group.count += 1;
    groups.set(cell.alert_id, group);
  }
  return [...groups].map(([alertId, g]) => ({
    alertId,
    lat: g.lat / g.count,
    lng: g.lng / g.count,
  }));
}

/**
 * Alerta da célula CRÍTICA mais próxima do ponto tocado, dentro de `radiusM`.
 * A camada heatmap do MapLibre não responde a toques, então a busca é feita aqui,
 * sobre as células que o polling já trouxe. Devolve null se não houver nenhuma.
 */
export function findCriticalAlertAt(
  cells: readonly HeatmapCell[],
  point: Coordinate,
  radiusM: number,
): string | null {
  let best: { alertId: string; distance: number } | null = null;
  for (const cell of cells) {
    if (cell.level !== 'critico' || !cell.alert_id) continue;
    const distance = distanceMeters(point, { lat: cell.lat, lng: cell.lng });
    if (distance <= radiusM && (!best || distance < best.distance)) {
      best = { alertId: cell.alert_id, distance };
    }
  }
  return best?.alertId ?? null;
}
