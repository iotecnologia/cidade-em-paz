// Nascer e pôr do sol calculados NO APARELHO, sem internet e sem enviar nada
// (regra 6). Algoritmo simplificado da NOAA ("General Solar Position"): precisão
// de ~1–2 minutos, de sobra para trocar o tema claro/escuro.
//
// Longitude positiva a LESTE (no Brasil ela é negativa). Funciona para o Brasil
// inteiro: o nascer e o pôr caem no mesmo dia em UTC (entre ~08h e ~23h UTC).

const RAD = Math.PI / 180;
/** Sol a −0,833° do horizonte: definição oficial de nascer/pôr (refração + raio do disco). */
const ZENITH_DEG = 90.833;

/** Horário (UTC) de nascer e pôr do sol no dia UTC de `date`, ou null em dia polar. */
export function sunTimes(
  date: Date,
  lat: number,
  lng: number,
): { sunrise: Date; sunset: Date } | null {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  const dayOfYear = Math.round((dayStart - startOfYear) / 86_400_000) + 1;

  // Ângulo do ano ao meio-dia (radianos).
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1);

  // Equação do tempo (minutos) e declinação do Sol (radianos).
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);

  const latRad = lat * RAD;
  const cosHourAngle =
    Math.cos(ZENITH_DEG * RAD) / (Math.cos(latRad) * Math.cos(decl)) -
    Math.tan(latRad) * Math.tan(decl);
  if (cosHourAngle < -1 || cosHourAngle > 1) return null; // sol da meia-noite / noite polar

  const hourAngleDeg = Math.acos(cosHourAngle) / RAD;
  const sunriseMin = 720 - 4 * (lng + hourAngleDeg) - eqTime;
  const sunsetMin = 720 - 4 * (lng - hourAngleDeg) - eqTime;

  return {
    sunrise: new Date(dayStart + sunriseMin * 60_000),
    sunset: new Date(dayStart + sunsetMin * 60_000),
  };
}

/** Escuro das 18h às 6h no horário do celular: usado quando não há posição. */
const FALLBACK_NIGHT_START_H = 18;
const FALLBACK_NIGHT_END_H = 6;

/**
 * true = dia (tema claro). Com posição: entre o nascer e o pôr do sol. Sem posição
 * (ou dia polar): dia das 6h às 18h no horário local do celular.
 */
export function isDaytime(date: Date, position: { lat: number; lng: number } | null): boolean {
  const times = position ? sunTimes(date, position.lat, position.lng) : null;
  if (times) return date >= times.sunrise && date < times.sunset;
  const hour = date.getHours();
  return hour >= FALLBACK_NIGHT_END_H && hour < FALLBACK_NIGHT_START_H;
}
