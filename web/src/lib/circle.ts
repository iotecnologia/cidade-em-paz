// Círculo geográfico como polígono GeoJSON, calculado à mão (sem biblioteca).
// Aproximação plana: ótima para raios de centenas de metros.
const METERS_PER_DEGREE_LAT = 111_320;
const POINTS = 64;

export type LngLatBounds = [[number, number], [number, number]];

/** Polígono de `POINTS` pontos ao redor de (lat, lng), com raio em metros. */
export function circlePolygon(
  lat: number,
  lng: number,
  radiusM: number,
): GeoJSON.Feature<GeoJSON.Polygon> {
  const dLat = radiusM / METERS_PER_DEGREE_LAT;
  const dLng = radiusM / (METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i <= POINTS; i++) {
    const angle = (i / POINTS) * 2 * Math.PI;
    ring.push([lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

/** Retângulo [[oeste, sul], [leste, norte]] que contém o círculo, com folga em metros. */
export function circleBounds(lat: number, lng: number, radiusM: number, marginM: number): LngLatBounds {
  const r = radiusM + marginM;
  const dLat = r / METERS_PER_DEGREE_LAT;
  const dLng = r / (METERS_PER_DEGREE_LAT * Math.cos((lat * Math.PI) / 180));
  return [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat + dLat],
  ];
}
