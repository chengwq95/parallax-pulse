import type { CelestialTargetId } from './astronomy';
import { GLOBAL_CITIES, type GlobalCity, type WorldRegion } from './citiesDatabase';
import type { Lang } from './i18n';

export { GLOBAL_CITIES, UNIQUE_COUNTRIES, type GlobalCity, type WorldRegion } from './citiesDatabase';

export interface PlacePoint {
  kind: 'earth' | 'celestial';
  nameEn: string;
  nameZh: string;
  adminRegion?: string;
  countryEn?: string;
  countryZh?: string;
  region?: WorldRegion;
  lat: number;
  lon: number;
  elevationM?: number | null;
  elevationSource?: 'copernicus_dem' | 'catalog' | 'unavailable';
  placeCategory?: string;
  bbox?: [number, number, number, number]; // [south, north, west, east]
  tz?: string; // IANA timezone when known
  utcOffsetSeconds?: number;
  celestialId?: CelestialTargetId;
  source: 'gps' | 'search' | 'preset' | 'celestial' | 'map' | 'custom';
}

export interface WeatherInfo {
  localTime: string; // HH:MM
  utcOffsetSeconds: number | null;
  timezone?: string;
  tempC: number | null;
  conditionLabelEn: string;
  conditionLabelZh: string;
  cloudCoverPct: number | null;
  isFallback: boolean;
}

export const BUILT_IN_CITIES = GLOBAL_CITIES;

export const CELESTIAL_TARGETS: Array<{
  id: CelestialTargetId;
  nameEn: string;
  nameZh: string;
  noteEn: string;
  noteZh: string;
}> = [
  { id: 'sun', nameEn: 'The Sun', nameZh: '太阳', noteEn: 'G2V Star · 1.00 AU', noteZh: 'G2V 恒星 · 1.00 天文单位' },
  { id: 'moon', nameEn: 'The Moon', nameZh: '月球', noteEn: 'Live lunar distance & phase', noteZh: '实时月地距离与月相' },
  { id: 'mercury', nameEn: 'Mercury', nameZh: '水星', noteEn: 'Innermost terrestrial planet', noteZh: '最内侧类地行星' },
  { id: 'venus', nameEn: 'Venus', nameZh: '金星', noteEn: 'Brightest evening/morning star', noteZh: '最亮的启明星与长庚星' },
  { id: 'mars', nameEn: 'Mars', nameZh: '火星', noteEn: 'J2000 elliptical orbit', noteZh: 'J2000 真实椭圆轨道' },
  { id: 'jupiter', nameEn: 'Jupiter', nameZh: '木星', noteEn: 'Gas giant · 5.2 AU orbit', noteZh: '气态巨行星 · 5.2 天文单位' },
  { id: 'saturn', nameEn: 'Saturn', nameZh: '土星', noteEn: 'Ringed giant · 9.6 AU orbit', noteZh: '光环巨行星 · 9.6 天文单位' },
  { id: 'uranus', nameEn: 'Uranus', nameZh: '天王星', noteEn: 'Ice giant · 19.2 AU orbit', noteZh: '冰巨星 · 19.2 天文单位' },
  { id: 'neptune', nameEn: 'Neptune', nameZh: '海王星', noteEn: 'Outermost planet · 30.1 AU', noteZh: '最外侧行星 · 30.1 天文单位' },
  { id: 'voyager1', nameEn: 'Voyager 1', nameZh: '旅行者 1 号', noteEn: 'Interstellar probe (~166+ AU)', noteZh: '星际探测器（约 166+ AU）' },
];

export function cityToPlace(c: GlobalCity, source: PlacePoint['source'] = 'preset'): PlacePoint {
  return {
    kind: 'earth',
    nameEn: c.en,
    nameZh: c.zh,
    countryEn: c.countryEn,
    countryZh: c.countryZh,
    region: c.region,
    lat: c.lat,
    lon: c.lon,
    tz: c.tz,
    source,
  };
}

export function celestialToPlace(id: CelestialTargetId): PlacePoint {
  const def = CELESTIAL_TARGETS.find((t) => t.id === id) || CELESTIAL_TARGETS[1];
  return {
    kind: 'celestial',
    nameEn: def.nameEn,
    nameZh: def.nameZh,
    lat: 0,
    lon: 0,
    celestialId: def.id,
    source: 'celestial',
  };
}

export function placeKey(p: PlacePoint): string {
  if (p.kind === 'celestial') return `cel:${p.celestialId}`;
  return `earth:${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
}

export function placeDisplayName(p: PlacePoint, lang: Lang): string {
  return lang === 'zh' ? p.nameZh || p.nameEn : p.nameEn || p.nameZh;
}

export function placeDisplaySubtitle(p: PlacePoint, lang: Lang): string {
  if (p.kind === 'celestial') {
    const def = CELESTIAL_TARGETS.find((t) => t.id === p.celestialId);
    return def ? (lang === 'zh' ? def.noteZh : def.noteEn) : '';
  }
  const c = lang === 'zh' ? p.countryZh : p.countryEn;
  const latStr = `${Math.abs(p.lat).toFixed(2)}°${p.lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(p.lon).toFixed(2)}°${p.lon >= 0 ? 'E' : 'W'}`;
  return c ? `${c} · ${latStr}, ${lonStr}` : `${latStr}, ${lonStr}`;
}

// --- Saved Observing Places ---
const LS_PAIR = 'farEnough.pair.v2';
const LS_FAVORITES = 'farEnough.favorites.v2';
const LS_RECENTS = 'farEnough.recents.v2';
const EARTH_PLACE_SOURCES = ['gps', 'search', 'preset', 'map', 'custom'] as const;
const EARTH_REGIONS: WorldRegion[] = ['americas', 'europe', 'asia', 'africa', 'oceania', 'observatories'];
const ELEVATION_SOURCES = ['copernicus_dem', 'catalog', 'unavailable'] as const;

function readStoredJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

function storedText(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit;
}

function normalizeStoredPlace(value: unknown): PlacePoint | undefined {
  if (!value || typeof value !== 'object') return;
  const place = value as Record<string, unknown>;
  if (place.kind === 'celestial') {
    const target = CELESTIAL_TARGETS.find((candidate) => candidate.id === place.celestialId);
    return target ? celestialToPlace(target.id) : undefined;
  }
  const { lat, lon } = place;
  if (place.kind !== 'earth' || !isCoordinate(lat, 90) || !isCoordinate(lon, 180)) return;

  const nameEn = storedText(place.nameEn);
  const nameZh = storedText(place.nameZh);
  const name = nameEn ?? nameZh;
  if (!name) return;

  const [south, north, west, east] = Array.isArray(place.bbox) ? place.bbox : [];
  const bbox: PlacePoint['bbox'] =
    isCoordinate(south, 90) && isCoordinate(north, 90) && south <= north &&
    isCoordinate(west, 180) && isCoordinate(east, 180) ? [south, north, west, east] : undefined;
  const { elevationM, utcOffsetSeconds } = place;

  return {
    kind: 'earth',
    nameEn: nameEn ?? name,
    nameZh: nameZh ?? name,
    lat,
    lon,
    adminRegion: storedText(place.adminRegion),
    countryEn: storedText(place.countryEn),
    countryZh: storedText(place.countryZh),
    region: EARTH_REGIONS.find((region) => region === place.region),
    elevationM: elevationM === null || (typeof elevationM === 'number' && Number.isFinite(elevationM))
      ? elevationM : undefined,
    elevationSource: ELEVATION_SOURCES.find((source) => source === place.elevationSource),
    placeCategory: storedText(place.placeCategory),
    bbox,
    tz: storedText(place.tz),
    utcOffsetSeconds: isCoordinate(utcOffsetSeconds, 86_400) ? utcOffsetSeconds : undefined,
    source: EARTH_PLACE_SOURCES.find((source) => source === place.source) ?? 'custom',
  };
}

export function loadPlacePair(): { from: PlacePoint; to: PlacePoint } {
  const parsed = readStoredJson(LS_PAIR);
  const pair = parsed && typeof parsed === 'object' ? parsed as { from?: unknown; to?: unknown } : {};
  const from = normalizeStoredPlace(pair.from);
  const to = normalizeStoredPlace(pair.to);
  const sanFrancisco = GLOBAL_CITIES.find((city) => city.en === 'San Francisco') ?? GLOBAL_CITIES[0];
  const tokyo = GLOBAL_CITIES.find((city) => city.en === 'Tokyo') ?? GLOBAL_CITIES[1];
  return {
    from: from?.kind === 'earth' ? from : cityToPlace(sanFrancisco),
    to: to ?? cityToPlace(tokyo),
  };
}

export function savePlacePair(from: PlacePoint, to: PlacePoint): void {
  try {
    localStorage.setItem(LS_PAIR, JSON.stringify({ from, to }));
  } catch {
    // ignore
  }
}

function readStoredEarthPlaces(key: string): PlacePoint[] {
  const parsed = readStoredJson(key);
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((entry) => {
    const place = normalizeStoredPlace(entry);
    return place?.kind === 'earth' ? [place] : [];
  });
}

export function loadFavoritePlaces(): PlacePoint[] {
  return readStoredEarthPlaces(LS_FAVORITES);
}

export function saveFavoritePlaces(list: PlacePoint[]): void {
  try {
    localStorage.setItem(LS_FAVORITES, JSON.stringify(list.slice(0, 32)));
  } catch {
    // ignore
  }
}

export function loadRecentPlaces(): PlacePoint[] {
  return readStoredEarthPlaces(LS_RECENTS);
}

export function pushRecentPlace(place: PlacePoint): PlacePoint[] {
  if (place.kind !== 'earth') return loadRecentPlaces();
  const key = placeKey(place);
  const existing = loadRecentPlaces().filter((p) => placeKey(p) !== key);
  const updated = [place, ...existing].slice(0, 10);
  try {
    localStorage.setItem(LS_RECENTS, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

// --- Timezone-Aware Local Formatting ---
const offsetFormatters = new Map<string, Intl.DateTimeFormat>();

export function getEffectiveUtcOffsetMinutes(
  place: PlacePoint,
  weather: WeatherInfo | null,
  date: Date
): number {
  const tz = place.tz || weather?.timezone;
  if (tz) {
    try {
      let formatter = offsetFormatters.get(tz);
      if (!formatter) {
        formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: tz,
          hourCycle: 'h23',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        offsetFormatters.set(tz, formatter);
      }
      const parts = formatter.formatToParts(date);
      const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
      const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
      return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
    } catch {
      // fall through
    }
  }
  if (weather && !weather.isFallback && typeof weather.utcOffsetSeconds === 'number') {
    return Math.round(weather.utcOffsetSeconds / 60);
  }
  if (typeof place.utcOffsetSeconds === 'number') {
    return Math.round(place.utcOffsetSeconds / 60);
  }
  // Longitudinal solar offset approximation rounded to nearest 15 min
  return Math.round((place.lon / 15) * 4) * 15;
}

/** Resolves wall-clock fields encoded as UTC milliseconds. A skipped local time has no match. */
export function resolveLocalObservationDate(
  wallTimeMs: number,
  place: PlacePoint,
  weather: WeatherInfo | null,
  currentDate?: Date
): Date | null {
  if (!Number.isFinite(wallTimeMs)) return null;
  const searchRadius = 36 * 3600_000;
  const offsets = new Set(
    [wallTimeMs - searchRadius, wallTimeMs, wallTimeMs + searchRadius].map(
      (ms) => getEffectiveUtcOffsetMinutes(place, weather, new Date(ms))
    )
  );
  const matches = [...offsets]
    .map((offset) => new Date(wallTimeMs - offset * 60_000))
    .filter((date) => date.getTime() + getEffectiveUtcOffsetMinutes(place, weather, date) * 60_000 === wallTimeMs)
    .sort((a, b) => a.getTime() - b.getTime());
  if (matches.length > 1 && currentDate) {
    const currentOffset = getEffectiveUtcOffsetMinutes(place, weather, currentDate);
    const sameOffset = matches.find((date) => wallTimeMs - date.getTime() === currentOffset * 60_000);
    if (sameOffset) return sameOffset;
  }
  return matches[0] ?? null;
}

export interface ObservationDay {
  startMs: number;
  endMs: number;
}

const DAY_MS = 86_400_000;
const dayRanges = new Map<string, ObservationDay>();

export function getLocalObservationDay(date: Date, place: PlacePoint, weather: WeatherInfo | null): ObservationDay {
  const offset = getEffectiveUtcOffsetMinutes(place, weather, date);
  const wallStart = Math.floor((date.getTime() + offset * 60_000) / DAY_MS) * DAY_MS;
  const zone = place.tz || weather?.timezone;
  if (!zone) {
    const startMs = wallStart - offset * 60_000;
    return { startMs, endMs: startMs + DAY_MS };
  }

  const key = `${zone}:${wallStart}`;
  const cached = dayRanges.get(key);
  if (cached) return cached;

  const midnight = (wallMs: number) => {
    const resolved = resolveLocalObservationDate(wallMs, place, weather);
    if (resolved) return resolved.getTime();

    // A clock change can remove midnight or skip a calendar date altogether.
    let before = wallMs - 2 * DAY_MS;
    let after = wallMs + 2 * DAY_MS;
    while (after - before > 60_000) {
      const candidate = Math.floor((before + after) / 120_000) * 60_000;
      const local = candidate + getEffectiveUtcOffsetMinutes(place, weather, new Date(candidate)) * 60_000;
      if (local >= wallMs) after = candidate;
      else before = candidate;
    }
    return after;
  };

  const range = { startMs: midnight(wallStart), endMs: midnight(wallStart + DAY_MS) };
  dayRanges.set(key, range);
  if (dayRanges.size > 120) dayRanges.delete(dayRanges.keys().next().value!);
  return range;
}

export function formatTimeInZone(
  date: Date,
  place: PlacePoint,
  weather: WeatherInfo | null,
  withSeconds = false
): string {
  const tz = place.tz || weather?.timezone;
  if (tz) {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        ...(withSeconds ? { second: '2-digit' } : {}),
        hour12: false,
      }).format(date);
    } catch {
      // fall through
    }
  }
  const offsetMin = getEffectiveUtcOffsetMinutes(place, weather, date);
  const shifted = new Date(date.getTime() + offsetMin * 60000);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
  return withSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
}

export function formatDateInZone(
  date: Date,
  place: PlacePoint,
  weather: WeatherInfo | null,
  lang: 'en' | 'zh' = 'en'
): string {
  const locale = lang === 'zh' ? 'zh-CN' : 'en-US';
  const tz = place.tz || weather?.timezone;
  if (tz) {
    try {
      return new Intl.DateTimeFormat(locale, {
        timeZone: tz,
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }).format(date);
    } catch {
      // fall through
    }
  }
  const offsetMin = getEffectiveUtcOffsetMinutes(place, weather, date);
  const shifted = new Date(date.getTime() + offsetMin * 60000);
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(shifted);
}

export function formatUtcOffsetLabel(offsetMin: number): string {
  const sign = offsetMin >= 0 ? '+' : '\u2212';
  const abs = Math.abs(offsetMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}

export function searchBuiltInCities(
  query: string,
  region?: WorldRegion | 'all',
  country?: string
): PlacePoint[] {
  const q = query.trim().toLowerCase();
  return GLOBAL_CITIES.filter((c) => {
    if (region && region !== 'all' && c.region !== region) return false;
    if (country && country !== 'all' && c.countryEn !== country) return false;
    if (!q) return true;
    return (
      c.en.toLowerCase().includes(q) ||
      c.zh.includes(q) ||
      c.countryEn.toLowerCase().includes(q) ||
      c.countryZh.includes(q)
    );
  }).map((c) => cityToPlace(c, 'search'));
}

/**
 * Parse direct geographic coordinate queries in decimal degrees or DMS notation:
 * Examples:
 * - "35.6762, 139.6503"
 * - "-24.6272 -70.4042"
 * - "19.8207°N 155.4681°W"
 * - "19°49'14\"N 155°28'05\"W"
 */
export function parseCoordinateQuery(input: string): { lat: number; lon: number } | null {
  const s = input.trim();
  if (s.length < 3 || s.length > 64) return null;

  // 1. DMS notation: e.g. 19°49'14.4"N 155°28'05"W
  const dmsRe =
    /^\s*(\d{1,2})\s*[°d]\s*(\d{1,2})?\s*['′m]?\s*(\d{1,2}(?:\.\d+)?)?\s*["″s]?\s*([NSns])\s*[,;\s]+\s*(\d{1,3})\s*[°d]\s*(\d{1,2})?\s*['′m]?\s*(\d{1,2}(?:\.\d+)?)?\s*["″s]?\s*([EWew])\s*$/;
  const dms = s.match(dmsRe);
  if (dms) {
    const latMag = Number(dms[1]) + (Number(dms[2] || 0) / 60) + (Number(dms[3] || 0) / 3600);
    const lonMag = Number(dms[5]) + (Number(dms[6] || 0) / 60) + (Number(dms[7] || 0) / 3600);
    const lat = dms[4].toUpperCase() === 'S' ? -latMag : latMag;
    const lon = dms[8].toUpperCase() === 'W' ? -lonMag : lonMag;
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon };
    return null;
  }

  // 2. Decimal degrees with optional N/S/E/W suffixes
  const decRe =
    /^\s*([+-]?\d{1,2}(?:\.\d+)?)\s*°?\s*([NSns])?\s*[,;\s]+\s*([+-]?\d{1,3}(?:\.\d+)?)\s*°?\s*([EWew])?\s*$/;
  const dec = s.match(decRe);
  if (dec) {
    let lat = Number(dec[1]);
    let lon = Number(dec[3]);
    if (dec[2]) {
      lat = Math.abs(lat) * (dec[2].toUpperCase() === 'S' ? -1 : 1);
    }
    if (dec[4]) {
      lon = Math.abs(lon) * (dec[4].toUpperCase() === 'W' ? -1 : 1);
    }
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      return { lat, lon };
    }
  }

  return null;
}

export function coordinatePlace(lat: number, lon: number, source: 'map' | 'custom' = 'map'): PlacePoint {
  const name = `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(4)}°${lon >= 0 ? 'E' : 'W'}`;
  return { kind: 'earth', nameEn: name, nameZh: name, lat, lon, source };
}

const PHOTON_BASE_URL = import.meta.env?.VITE_PHOTON_URL?.trim() || 'https://photon.komoot.io';
const searchCache = new Map<string, { expiresAt: number; places: PlacePoint[] }>();

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    locality?: string;
    district?: string;
    county?: string;
    state?: string;
    country?: string;
    osm_value?: string;
    osm_key?: string;
    extent?: [number, number, number, number]; // west, north, east, south
  };
}

function photonPlace(feature: PhotonFeature): PlacePoint | null {
  const [lon, lat] = feature.geometry?.coordinates ?? [];
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const p = feature.properties ?? {};
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const name = p.name || street || p.locality || p.city || p.district || p.state || p.country;
  if (!name) return null;
  const adminParts = [...new Set([p.city || p.district, p.state || p.county])].filter((part) => part && part !== name);
  const ext = p.extent;
  const bbox: PlacePoint['bbox'] = ext?.length === 4 && ext.every(Number.isFinite)
    ? [ext[3], ext[1], ext[0], ext[2]]
    : undefined;
  return {
    kind: 'earth',
    nameEn: name,
    nameZh: name,
    adminRegion: adminParts.join(', ') || undefined,
    countryEn: p.country !== name ? p.country : undefined,
    countryZh: p.country !== name ? p.country : undefined,
    lat,
    lon,
    placeCategory: p.osm_value || p.osm_key,
    bbox,
    source: 'search',
  };
}

function withRequestTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(7000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function requestPhoton(
  route: 'api' | 'reverse',
  params: Record<string, string>,
  lang: Lang,
  signal?: AbortSignal
): Promise<PlacePoint[]> {
  // The public Photon instance returns local names with `default` and rejects `zh`.
  const query = new URLSearchParams({ ...params, lang: lang === 'zh' ? 'default' : 'en' });
  const res = await fetch(`${PHOTON_BASE_URL.replace(/\/+$/, '')}/${route}?${query}`, {
    signal: withRequestTimeout(signal),
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  const data = (await res.json()) as { features?: PhotonFeature[] };
  return (data.features ?? []).map(photonPlace).filter((place) => place !== null);
}

export async function searchWorldwidePlaces(
  query: string,
  lang: Lang,
  signal?: AbortSignal
): Promise<PlacePoint[]> {
  signal?.throwIfAborted();
  const key = `${lang}:${query.trim().toLowerCase()}`;
  const cached = searchCache.get(key);
  if (cached && Date.now() < cached.expiresAt) return cached.places;

  const places = await requestPhoton('api', { q: query.trim(), limit: '10' }, lang, signal);
  searchCache.delete(key);
  searchCache.set(key, { expiresAt: Date.now() + 10 * 60_000, places });
  if (searchCache.size > 80) searchCache.delete(searchCache.keys().next().value!);
  return places;
}

export async function reverseGeocodePlace(
  lat: number,
  lon: number,
  lang: Lang,
  source: PlacePoint['source'],
  signal?: AbortSignal
): Promise<PlacePoint | null> {
  try {
    const [place] = await requestPhoton('reverse', {
      lat: lat.toFixed(6),
      lon: lon.toFixed(6),
      limit: '1',
    }, lang, signal);
    return place ? { ...place, lat, lon, source } : null;
  } catch {
    return null;
  }
}

export interface ElevationTimezoneResult {
  elevationM: number | null;
  elevationSource: 'copernicus_dem' | 'unavailable';
  tz?: string;
  utcOffsetSeconds?: number;
}

const elevationTzCache = new Map<string, ElevationTimezoneResult>();

/**
 * Fetches measured Copernicus 90m DEM elevation (meters above sea level) and authentic
 * IANA time zone / UTC offset via Open-Meteo for any coordinate worldwide.
 */
export async function fetchLocationElevationAndTimezone(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<ElevationTimezoneResult> {
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = elevationTzCache.get(key);
  if (cached) return cached;

  const latStr = lat.toFixed(5);
  const lonStr = lon.toFixed(5);

  const requestSignal = withRequestTimeout(signal);
  const [elevRes, tzRes] = await Promise.allSettled([
    fetch(`https://api.open-meteo.com/v1/elevation?latitude=${latStr}&longitude=${lonStr}`, {
      signal: requestSignal,
    }).then((r) => (r.ok ? r.json() : null)),
    fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${latStr}&longitude=${lonStr}&current=temperature_2m&timezone=auto&forecast_days=1`,
      { signal: requestSignal }
    ).then((r) => (r.ok ? r.json() : null)),
  ]);

  let elevationM: number | null = null;
  let elevationSource: 'copernicus_dem' | 'unavailable' = 'unavailable';
  if (elevRes.status === 'fulfilled' && elevRes.value) {
    const raw = (elevRes.value as { elevation?: number[] }).elevation?.[0];
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      elevationM = Math.round(raw);
      elevationSource = 'copernicus_dem';
    }
  }

  let tz: string | undefined;
  let utcOffsetSeconds: number | undefined;
  if (tzRes.status === 'fulfilled' && tzRes.value) {
    const tzData = tzRes.value as { timezone?: string; utc_offset_seconds?: number };
    if (typeof tzData.timezone === 'string' && tzData.timezone.length > 0) {
      tz = tzData.timezone;
    }
    if (typeof tzData.utc_offset_seconds === 'number' && Number.isFinite(tzData.utc_offset_seconds)) {
      utcOffsetSeconds = tzData.utc_offset_seconds;
    }
  }

  const out: ElevationTimezoneResult = {
    elevationM,
    elevationSource,
    tz,
    utcOffsetSeconds,
  };
  if (elevationM !== null || tz) elevationTzCache.set(key, out);
  return out;
}

function solarClockFallback(lon: number): WeatherInfo {
  const now = new Date();
  const utcHours = now.getUTCHours() + now.getUTCMinutes() / 60;
  const localHours = (((utcHours + lon / 15) % 24) + 24) % 24;
  const hh = Math.floor(localHours);
  const mm = Math.floor((localHours - hh) * 60);
  return {
    localTime: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    utcOffsetSeconds: Math.round((lon / 15) * 3600),
    tempC: null,
    conditionLabelEn: '',
    conditionLabelZh: '',
    cloudCoverPct: null,
    isFallback: true,
  };
}

function weatherCodeLabel(code: number): { en: string; zh: string } {
  if (code === 0 || code === 1) return { en: 'Clear sky', zh: '晴朗' };
  if (code === 2) return { en: 'Partly cloudy', zh: '少云' };
  if (code === 3) return { en: 'Overcast', zh: '阴天' };
  if (code === 45 || code === 48) return { en: 'Fog', zh: '雾' };
  if (code >= 51 && code <= 67) return { en: 'Rain', zh: '雨' };
  if (code >= 71 && code <= 77) return { en: 'Snow', zh: '雪' };
  if (code >= 80 && code <= 82) return { en: 'Showers', zh: '阵雨' };
  if (code >= 95) return { en: 'Storm', zh: '雷雨' };
  return { en: 'Clear', zh: '晴' };
}

const weatherCache = new Map<string, WeatherInfo>();

export async function fetchLocalWeather(lat: number, lon: number): Promise<WeatherInfo> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = weatherCache.get(key);
  if (cached) return cached;

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 6500);
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(
      4
    )}&longitude=${lon.toFixed(
      4
    )}&current=temperature_2m,weather_code,cloud_cover&timezone=auto&forecast_days=1`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('weather error');
    const data = (await res.json()) as {
      utc_offset_seconds?: number;
      timezone?: string;
      current?: {
        time?: string;
        temperature_2m?: number;
        weather_code?: number;
        cloud_cover?: number;
      };
    };
    const cur = data.current;
    if (!cur) throw new Error('missing current');
    const cond = weatherCodeLabel(cur.weather_code ?? 0);
    const localTime = (cur.time || '').slice(11, 16) || solarClockFallback(lon).localTime;
    const info: WeatherInfo = {
      localTime,
      utcOffsetSeconds:
        typeof data.utc_offset_seconds === 'number' ? data.utc_offset_seconds : null,
      timezone: typeof data.timezone === 'string' ? data.timezone : undefined,
      tempC: typeof cur.temperature_2m === 'number' ? Math.round(cur.temperature_2m) : null,
      conditionLabelEn: cond.en,
      conditionLabelZh: cond.zh,
      cloudCoverPct: typeof cur.cloud_cover === 'number' ? Math.round(cur.cloud_cover) : null,
      isFallback: false,
    };
    weatherCache.set(key, info);
    return info;
  } catch {
    return solarClockFallback(lon);
  } finally {
    window.clearTimeout(timer);
  }
}
