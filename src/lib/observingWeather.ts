const HOUR_SECONDS = 3600;
const DAY_MS = 86_400_000;
const FORECAST_DAYS = 7;

export type CloudForecast = ReadonlyMap<number, number>;

export function isInForecastWindow(date: Date, now = Date.now()): boolean {
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  return date.getTime() >= today && date.getTime() < today + FORECAST_DAYS * DAY_MS;
}

export function forecastLocationKey(lat: number, lon: number): string {
  return `${lat.toFixed(4)},${lon.toFixed(4)}`;
}

export function cloudCoverAt(forecast: CloudForecast | null, date: Date): number | null {
  const hour = Math.floor(date.getTime() / (HOUR_SECONDS * 1000)) * HOUR_SECONDS;
  return forecast?.get(hour) ?? null;
}

const forecasts = new Map<string, { expiresAt: number; result: Promise<CloudForecast | null> }>();

export function fetchCloudForecast(lat: number, lon: number): Promise<CloudForecast | null> {
  const key = forecastLocationKey(lat, lon);
  const cached = forecasts.get(key);
  if (cached && Date.now() < cached.expiresAt) return cached.result;

  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    hourly: 'cloud_cover',
    timeformat: 'unixtime',
    timezone: 'GMT',
    forecast_days: String(FORECAST_DAYS),
  });
  const result = fetch(`https://api.open-meteo.com/v1/forecast?${params}`, {
    signal: AbortSignal.timeout(7000),
  }).then(async (res) => {
    if (!res.ok) return null;
    const { hourly } = await res.json() as { hourly?: { time?: number[]; cloud_cover?: (number | null)[] } };
    if (!Array.isArray(hourly?.time) || !Array.isArray(hourly.cloud_cover)) return null;

    const points = new Map<number, number>();
    hourly.time.forEach((time, i) => {
      const cover = hourly.cloud_cover![i];
      if (Number.isFinite(time) && typeof cover === 'number' && cover >= 0 && cover <= 100) {
        points.set(time, cover);
      }
    });
    return points;
  }).catch(() => null);

  forecasts.delete(key);
  forecasts.set(key, { expiresAt: Date.now() + 15 * 60_000, result });
  if (forecasts.size > 24) forecasts.delete(forecasts.keys().next().value!);
  void result.then((value) => {
    if (!value && forecasts.get(key)?.result === result) forecasts.delete(key);
  });
  return result;
}

export type ObservingEquipment = 'naked_eye' | 'binoculars' | 'telescope';

const EQUIPMENT_GAIN_MAG: Record<ObservingEquipment, number> = {
  naked_eye: 0,
  binoculars: 2.5,
  telescope: 5,
};

/**
 * Faintest point-source magnitude that can be picked out against Earth's sky
 * for a given solar altitude. These are rounded field values: the Sun's glare
 * hides everything but the brightest planets in daylight, and the limit
 * deepens through civil, nautical and astronomical twilight.
 */
export function skyLimitingMagnitude(sunAltDeg: number, equipment: ObservingEquipment): number {
  const base = sunAltDeg > 0 ? -3.5 : sunAltDeg > -6 ? 1 : sunAltDeg > -12 ? 3.5 : sunAltDeg > -18 ? 5 : 6.5;
  return base + EQUIPMENT_GAIN_MAG[equipment];
}

/** Galaxies, nebulae and clusters spread their light out, so they need at least a nautically dark sky. */
export function extendedObjectsVisible(sunAltDeg: number): boolean {
  return sunAltDeg <= -12;
}

/** Great-circle angle between two equatorial positions, in degrees. */
export function angularSeparationDeg(ra1Deg: number, dec1Deg: number, ra2Deg: number, dec2Deg: number): number {
  const r = Math.PI / 180;
  const cos = Math.sin(dec1Deg * r) * Math.sin(dec2Deg * r)
    + Math.cos(dec1Deg * r) * Math.cos(dec2Deg * r) * Math.cos((ra1Deg - ra2Deg) * r);
  return Math.acos(Math.min(1, Math.max(-1, cos))) / r;
}
