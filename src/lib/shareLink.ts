import { MAX_ALTITUDE_KM, MIN_ALTITUDE_KM, clamp, wrapDeg360 } from './astronomy';
import { CELESTIAL_CATALOG } from './celestialCatalog';
import { clampObservationTime } from './observationTime';
import { OBSERVER_WORLDS, OFFWORLD_SITE_PRESETS, type ObserverWorldId } from './offWorldObserver';
import { CELESTIAL_TARGETS, celestialToPlace, type PlacePoint } from './places';
import type { SolarFrameMode, SolarScaleMode } from '../components/SolarSystem3DViewport';
import type { ConstellationStyle } from './skyRenderer';

export type ObservatoryViewMode = 'sky' | 'solar3d' | 'scale';

export interface ObservatoryShareState {
  viewMode: ObservatoryViewMode;
  lat: number;
  lon: number;
  placeName?: string;
  placeNameZh?: string;
  date: Date;
  targetId: string;
  worldId?: ObserverWorldId;
  siteId?: string;
  timeZone?: string;
  skyCamera?: { az: number; alt: number; fov: number };
  constellationStyle?: ConstellationStyle;
  solarScale?: SolarScaleMode;
  solarFrame?: SolarFrameMode;
  altitudeKm?: number;
  scaleDestination?: PlacePoint;
}

export interface ParsedObservatoryShareState {
  viewMode?: ObservatoryViewMode;
  lat?: number;
  lon?: number;
  placeName?: string;
  placeNameZh?: string;
  date?: Date;
  targetId?: string;
  worldId?: ObserverWorldId;
  siteId?: string;
  timeZone?: string;
  skyCamera?: { az?: number; alt?: number; fov?: number };
  constellationStyle?: ConstellationStyle;
  solarScale?: SolarScaleMode;
  solarFrame?: SolarFrameMode;
  altitudeKm?: number;
  scaleDestination?: PlacePoint;
}

const VALID_VIEW_MODES = new Set<ObservatoryViewMode>(['sky', 'solar3d', 'scale']);
const VALID_SOLAR_SCALES = new Set<SolarScaleMode>(['visual', 'physical']);
const VALID_SOLAR_FRAMES = new Set<SolarFrameMode>(['heliocentric', 'barycentric', 'geocentric']);
const VALID_WORLD_IDS = new Set<string>(OBSERVER_WORLDS.map((w) => w.id));
const VALID_TARGET_IDS = new Set<string>([
  ...CELESTIAL_CATALOG.map((c) => c.id),
  'observatory',
]);

/**
 * Generates a shareable observatory URL encoding the current view mode,
 * observer coordinates, observation date/time, celestial target, and camera context.
 */
export function generateShareableObservatoryLink(
  state: ObservatoryShareState,
  baseUrl?: string
): string {
  const originAndPath =
    baseUrl ??
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://farenough.app/');

  const url = new URL(originAndPath);
  const params = new URLSearchParams();

  params.set('view', state.viewMode);
  const coordinatePrecision = state.viewMode === 'scale' ? 6 : 4;
  params.set('lat', clamp(state.lat, -90, 90).toFixed(coordinatePrecision));
  params.set('lon', clamp(state.lon, -180, 180).toFixed(coordinatePrecision));

  const trimmedPlace = state.placeName?.trim();
  if (trimmedPlace) {
    params.set('place', trimmedPlace.slice(0, 64));
  }
  const localizedPlace = state.placeNameZh?.trim();
  if (localizedPlace && localizedPlace !== trimmedPlace) params.set('placeZh', localizedPlace.slice(0, 64));

  const clampedMs = clampObservationTime(state.date.getTime());
  const isoSec = new Date(clampedMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
  params.set('date', isoSec);

  if (state.targetId && VALID_TARGET_IDS.has(state.targetId)) {
    params.set('target', state.targetId);
  }

  if (state.worldId && state.worldId !== 'earth' && VALID_WORLD_IDS.has(state.worldId)) {
    params.set('world', state.worldId);
    if (OFFWORLD_SITE_PRESETS.some((site) => site.id === state.siteId && site.worldId === state.worldId)) {
      params.set('site', state.siteId!);
    }
  } else if (state.timeZone) {
    params.set('tz', state.timeZone);
  }

  if (state.viewMode === 'sky') {
    if (state.skyCamera) {
      params.set('az', wrapDeg360(state.skyCamera.az).toFixed(1));
      params.set('alt', clamp(state.skyCamera.alt, -14, 89.5).toFixed(1));
      params.set('fov', clamp(state.skyCamera.fov, 16, 115).toFixed(1));
    }
    if (state.constellationStyle === 'artistic') {
      params.set('cstyle', 'artistic');
    }
  } else if (state.viewMode === 'solar3d') {
    if (state.solarScale) params.set('scale', state.solarScale);
    if (state.solarFrame) params.set('frame', state.solarFrame);
  } else if (state.viewMode === 'scale') {
    if (state.altitudeKm !== undefined) {
      const clampedAlt = clamp(state.altitudeKm, MIN_ALTITUDE_KM, MAX_ALTITUDE_KM);
      params.set('altKm', clampedAlt >= 100 ? Math.round(clampedAlt).toString() : clampedAlt.toFixed(2));
    }

    const destination = state.scaleDestination;
    if (destination?.kind === 'celestial' && destination.celestialId) {
      params.set('toBody', destination.celestialId);
    } else if (destination?.kind === 'earth') {
      params.set('toLat', clamp(destination.lat, -90, 90).toFixed(6));
      params.set('toLon', clamp(destination.lon, -180, 180).toFixed(6));
      params.set('toPlace', destination.nameEn.slice(0, 64));
      if (destination.nameZh !== destination.nameEn) params.set('toPlaceZh', destination.nameZh.slice(0, 64));
      if (destination.tz) params.set('toTz', destination.tz);
    }
  }

  url.search = params.toString();
  return url.toString();
}

function parseFinite(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function parseTimeZone(raw: string | null): string | undefined {
  if (!raw || raw.length > 64) return;
  try {
    return new Intl.DateTimeFormat('en', { timeZone: raw }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/**
 * Parses and strictly validates observatory view parameters from a URL query string.
 * Returns null if no recognized observatory share parameters are present.
 */
export function parseShareableObservatoryLink(
  search: string
): ParsedObservatoryShareState | null {
  const params = new URLSearchParams(search);
  const result: ParsedObservatoryShareState = {};
  let foundAny = false;

  const viewRaw = params.get('view') as ObservatoryViewMode | null;
  if (viewRaw && VALID_VIEW_MODES.has(viewRaw)) {
    result.viewMode = viewRaw;
    foundAny = true;
  }

  const latVal = parseFinite(params.get('lat'));
  const lonVal = parseFinite(params.get('lon'));
  if (latVal !== undefined && lonVal !== undefined) {
    result.lat = clamp(latVal, -90, 90);
    result.lon = clamp(lonVal, -180, 180);
    foundAny = true;
  }

  const placeRaw = params.get('place')?.trim();
  if (placeRaw) {
    result.placeName = placeRaw.slice(0, 64);
    foundAny = true;
  }
  const placeZh = params.get('placeZh')?.trim();
  if (placeZh) result.placeNameZh = placeZh.slice(0, 64);

  const dateRaw = params.get('date');
  if (dateRaw) {
    const parsedMs = Date.parse(dateRaw);
    if (Number.isFinite(parsedMs)) {
      result.date = new Date(clampObservationTime(parsedMs));
      foundAny = true;
    }
  }

  const targetRaw = params.get('target');
  if (targetRaw && VALID_TARGET_IDS.has(targetRaw)) {
    result.targetId = targetRaw;
    foundAny = true;
  }

  const worldRaw = params.get('world');
  if (worldRaw && VALID_WORLD_IDS.has(worldRaw)) {
    result.worldId = worldRaw as ObserverWorldId;
    const site = params.get('site');
    if (site && OFFWORLD_SITE_PRESETS.some((preset) => preset.id === site && preset.worldId === worldRaw)) {
      result.siteId = site;
    }
    foundAny = true;
  }
  const timeZone = parseTimeZone(params.get('tz'));
  if (timeZone) {
    result.timeZone = timeZone;
    foundAny = true;
  }

  const azVal = parseFinite(params.get('az'));
  const altVal = parseFinite(params.get('alt'));
  const fovVal = parseFinite(params.get('fov'));
  if (azVal !== undefined || altVal !== undefined || fovVal !== undefined) {
    result.skyCamera = {
      az: azVal !== undefined ? wrapDeg360(azVal) : undefined,
      alt: altVal !== undefined ? clamp(altVal, -14, 89.5) : undefined,
      fov: fovVal !== undefined ? clamp(fovVal, 16, 115) : undefined,
    };
    foundAny = true;
  }

  const cStyleRaw = params.get('cstyle');
  if (cStyleRaw === 'classic' || cStyleRaw === 'artistic') {
    result.constellationStyle = cStyleRaw;
    foundAny = true;
  }

  const scaleRaw = params.get('scale') as SolarScaleMode | null;
  if (scaleRaw && VALID_SOLAR_SCALES.has(scaleRaw)) {
    result.solarScale = scaleRaw;
    foundAny = true;
  }

  const frameRaw = params.get('frame') as SolarFrameMode | null;
  if (frameRaw && VALID_SOLAR_FRAMES.has(frameRaw)) {
    result.solarFrame = frameRaw;
    foundAny = true;
  }

  const altKmVal = parseFinite(params.get('altKm'));
  if (altKmVal !== undefined) {
    result.altitudeKm = clamp(altKmVal, MIN_ALTITUDE_KM, MAX_ALTITUDE_KM);
    foundAny = true;
  }

  if (result.viewMode === 'scale') {
    const body = CELESTIAL_TARGETS.find((target) => target.id === params.get('toBody'));
    const lat = parseFinite(params.get('toLat'));
    const lon = parseFinite(params.get('toLon'));
    if (body) {
      result.scaleDestination = celestialToPlace(body.id);
    } else if (lat !== undefined && Math.abs(lat) <= 90 && lon !== undefined && Math.abs(lon) <= 180) {
      const name = params.get('toPlace')?.trim().slice(0, 64) || `${lat.toFixed(3)}°, ${lon.toFixed(3)}°`;
      result.scaleDestination = {
        kind: 'earth',
        nameEn: name,
        nameZh: params.get('toPlaceZh')?.trim().slice(0, 64) || name,
        lat,
        lon,
        source: 'map',
        tz: parseTimeZone(params.get('toTz')),
      };
    }
  }

  return foundAny ? result : null;
}

/**
 * Copies text to clipboard with a safe DOM fallback for sandboxed iframes.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
