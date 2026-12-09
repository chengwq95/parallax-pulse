import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Crosshair,
  Database,
  Focus,
  Globe,
  Languages,
  MapPin,
  Maximize2,
  Minimize2,
  Moon,
  MoonStar,
  PanelRight,
  Pause,
  Play,
  RotateCcw,
  Satellite,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { ExploreTabId } from './components/ExploreHubModal';
import { SkyObservationControls } from './components/SkyObservationControls';
import type {
  Solar3DLayerOptions,
  SolarCameraBookmark,
  SolarCameraMode,
  SolarFrameMode,
  SolarScaleMode,
  SolarSystem3DHandle,
} from './components/SolarSystem3DViewport';
import { UniverseScaleOverlay } from './components/UniverseScaleOverlay';
import {
  TimePlaybackDock,
  type PlaybackDirection,
  type PlaybackSpeed,
} from './components/TimePlaybackDock';
import {
  MAX_ALTITUDE_KM,
  MIN_ALTITUDE_KM,
  canRotateEarthGlobe,
  celestialTargetDistanceKm,
  chordDistanceKm,
  clamp,
  compassLabel,
  computeFitAltitudeKm,
  computeScaleCenter,
  earthGlobeRadiusPx,
  equatorialToHorizontal,
  formatDistance,
  haversineKm,
  rotateEarthGlobe,
  scaleStageKey,
  skyPhaseFromSunAlt,
  sunEquatorial,
  wrapDeg360,
  type EarthGlobeCenter,
} from './lib/astronomy';
import {
  CELESTIAL_CATALOG,
  computeCelestialSnapshot,
  computeObjectRiseTransitSet,
  getObjectEquatorial,
  getObjectEquatorialForObserver,
} from './lib/celestialCatalog';
import { setConstellationArtReadyCallback } from './lib/constellationArt';
import {
  OBSERVER_WORLDS,
  type ObserverSitePreset,
  type ObserverWorldId,
  equatorialToWorldHorizontal,
  getSitesForWorld,
  getWorldProfile,
} from './lib/offWorldObserver';
import { NATURAL_MOONS, SOLAR_SYSTEM_BODIES } from './lib/orbitalMechanics';
import { createObservationSite } from './lib/observation';
import { advanceObservationClock, clampObservationTime, MAX_OBSERVATION_MS } from './lib/observationTime';
import {
  DISPLAY_MODE_PROFILES,
  type RenderDisplayMode,
  type RenderQualitySettings,
  applyDisplayMode,
  createInitialQualitySettings,
} from './lib/renderQuality';
import {
  copyTextToClipboard,
  generateShareableObservatoryLink,
  parseShareableObservatoryLink,
} from './lib/shareLink';
import type { GuidedTourDef } from './lib/toursEngine';
import { APP_NAME, COPY, FAR_ENOUGH_NAME, getInitialLang, saveLang, type Lang } from './lib/i18n';
import {
  celestialToPlace,
  fetchLocalWeather,
  formatTimeInZone,
  getEffectiveUtcOffsetMinutes,
  getLocalObservationDay,
  loadPlacePair,
  placeDisplayName,
  pushRecentPlace,
  resolveLocalObservationDate,
  savePlacePair,
  type PlacePoint,
  type WeatherInfo,
} from './lib/places';
import {
  COSMIC_PARTICLE_MIN_ALTITUDE_KM,
  renderAperture,
  type FrameState,
  type ScreenRect,
} from './lib/renderer';
import {
  computeStarTrailEntranceOpacity,
  computeStarTrailSpanMinutes,
  renderSkyDome,
  stepStarTrailFadeProgress,
  type SkyHitTarget,
  type SkyLayerOptions,
} from './lib/skyRenderer';
import { soundEngine } from './lib/sound';
import { withChunkRecovery } from './lib/chunkRecovery';
import { WorldMapStore, type MapStyleMode } from './lib/worldMap';

const AboutModal = lazy(withChunkRecovery(() => import('./components/AboutModal').then((module) => ({ default: module.AboutModal }))));
const CelestialExplorerModal = lazy(withChunkRecovery(() => import('./components/CelestialExplorerModal').then((module) => ({ default: module.CelestialExplorerModal }))));
const CommandPalette = lazy(withChunkRecovery(() => import('./components/CommandPalette').then((module) => ({ default: module.CommandPalette }))));
const ExploreHubModal = lazy(withChunkRecovery(() => import('./components/ExploreHubModal').then((module) => ({ default: module.ExploreHubModal }))));
const LocationExplorerModal = lazy(withChunkRecovery(() => import('./components/LocationExplorerModal').then((module) => ({ default: module.LocationExplorerModal }))));
const InspectorPanel = lazy(withChunkRecovery(() => import('./components/InspectorPanel').then((module) => ({ default: module.InspectorPanel }))));
const PostcardModal = lazy(withChunkRecovery(() => import('./components/PostcardModal').then((module) => ({ default: module.PostcardModal }))));
const RenderQualityPanel = lazy(withChunkRecovery(() => import('./components/RenderQualityPanel').then((module) => ({ default: module.RenderQualityPanel }))));
const loadSolarSystemViewport = withChunkRecovery(() => import('./components/SolarSystem3DViewport')
  .then((module) => ({ default: module.SolarSystem3DViewport })));
const SolarSystem3DViewport = lazy(loadSolarSystemViewport);

function preloadSolarSystem() {
  void loadSolarSystemViewport().catch(() => {});
}

function DeferredWorkspace({ open, lang, children }: { open: boolean; lang: Lang; children: ReactNode }) {
  const [hasOpened, setHasOpened] = useState(false);
  if (open && !hasOpened) setHasOpened(true);
  if (!open && !hasOpened) return null;

  return (
    <Suspense fallback={
      <div role="status" className="fixed inset-0 z-50 grid place-items-center bg-black/55 backdrop-blur-md text-sm text-starlight">
        {lang === 'zh' ? '正在加载…' : 'Loading…'}
      </div>
    }>
      {children}
    </Suspense>
  );
}

/** Developer-only panels (scene diagnostics) appear when the URL carries ?debug=1. */
const DEBUG_MODE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1';

const START_ALTITUDE_KM = 0.24;
const GLOBE_ARROW_DRAG_DEGREES: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-10, 0],
  ArrowRight: [10, 0],
  ArrowUp: [0, -10],
  ArrowDown: [0, 10],
};
const UTILITY_ITEM_CLASS = 'flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg bg-white/[0.04] px-2 text-left text-xs text-starlight-muted hover:bg-white/[0.08] hover:text-starlight aria-pressed:text-[#409CFF] [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-[#409CFF]';

type SkyPointer = { x: number; y: number };

/** HTML controls over the stage canvas, in the canvas's CSS pixels, so floating canvas labels can avoid them. */
function collectReservedRects(canvas: HTMLCanvasElement): ScreenRect[] {
  const stage = canvas.parentElement;
  if (!stage) return [];
  const origin = canvas.getBoundingClientRect();
  return Array.from(stage.querySelectorAll<HTMLElement>('[data-canvas-reserve]'), (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
  }).filter((r) => r.w > 0 && r.h > 0);
}

function getPinchDistance(points: Map<number, SkyPointer>): number {
  const positions = points.values();
  const first = positions.next().value;
  const second = positions.next().value;
  return first && second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
}

function nearestSkyTarget(targets: SkyHitTarget[], x: number, y: number): SkyHitTarget | null {
  let nearest: SkyHitTarget | null = null;
  let bestDistance = Infinity;
  for (const target of targets) {
    const distance = Math.hypot(target.x - x, target.y - y);
    if (distance <= target.radius && distance < bestDistance) {
      nearest = target;
      bestDistance = distance;
    }
  }
  return nearest;
}

function altToSlider(altKm: number): number {
  const minL = Math.log(MIN_ALTITUDE_KM);
  const maxL = Math.log(MAX_ALTITUDE_KM);
  return clamp((Math.log(clamp(altKm, MIN_ALTITUDE_KM, MAX_ALTITUDE_KM)) - minL) / (maxL - minL), 0, 1);
}

function sliderToAlt(u: number): number {
  const minL = Math.log(MIN_ALTITUDE_KM);
  const maxL = Math.log(MAX_ALTITUDE_KM);
  return Math.exp(minL + clamp(u, 0, 1) * (maxL - minL));
}

function pickInitialTargetId(lat: number, lon: number, date: Date): string {
  const priority = ['saturn', 'jupiter', 'moon', 'mars', 'venus', 'm42', 'sirius', 'm31', 'vega'];
  for (const id of priority) {
    const obj = CELESTIAL_CATALOG.find((c) => c.id === id);
    if (!obj) continue;
    const eq = getObjectEquatorial(obj, date);
    const hz = equatorialToHorizontal(eq.raDeg, eq.decDeg, lat, lon, date);
    if (hz.altDeg > 12) return id;
  }
  return 'saturn';
}

export default function App() {
  const sharedInit = useMemo(
    () =>
      typeof window !== 'undefined'
        ? parseShareableObservatoryLink(window.location.search)
        : null,
    []
  );
  const initialPair = useMemo(loadPlacePair, []);
  const initialDate = useMemo(
    () => sharedInit?.date ?? new Date(clampObservationTime(Date.now())),
    [sharedInit]
  );
  const initialFromPlace = useMemo<PlacePoint>(() => {
    if (sharedInit?.lat !== undefined && sharedInit?.lon !== undefined
      && (sharedInit.viewMode === 'scale' || !sharedInit.worldId || sharedInit.worldId === 'earth')) {
      const lat = sharedInit.lat;
      const lon = sharedInit.lon;
      const fallbackLabel = `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
      const label = sharedInit.placeName || fallbackLabel;
      return {
        kind: 'earth',
        nameEn: label,
        nameZh: sharedInit.placeNameZh || label,
        countryEn: 'Shared Coordinates',
        countryZh: '分享坐标',
        lat,
        lon,
        source: 'map',
        tz: sharedInit.timeZone,
      };
    }
    return initialPair.from;
  }, [initialPair.from, sharedInit]);

  const [lang, setLang] = useState<Lang>(() => getInitialLang());
  const [viewMode, setViewMode] = useState<'sky' | 'solar3d' | 'scale'>(
    () => sharedInit?.viewMode ?? 'sky'
  );
  const [fromPlace, setFromPlace] = useState<PlacePoint>(initialFromPlace);
  const [toPlace, setToPlace] = useState<PlacePoint>(sharedInit?.scaleDestination ?? initialPair.to);
  const [fromWeatherResult, setFromWeatherResult] = useState<{ lat: number; lon: number; weather: WeatherInfo } | null>(null);
  const fromWeather = fromWeatherResult?.lat === fromPlace.lat && fromWeatherResult.lon === fromPlace.lon
    ? fromWeatherResult.weather
    : null;
  const [toWeather, setToWeather] = useState<WeatherInfo | null>(null);
  const [mapMode, setMapMode] = useState<MapStyleMode>('auto');
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Observation date & bidirectional time-lapse playback state
  const [observationDate, setObservationDate] = useState<Date>(initialDate);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<PlaybackSpeed>(900);
  const [playbackDirection, setPlaybackDirection] = useState<PlaybackDirection>(1);
  const [timeSettingsOpen, setTimeSettingsOpen] = useState(false);

  // 3D Solar System viewport controls
  const [solarScaleMode, setSolarScaleMode] = useState<SolarScaleMode>(
    () => sharedInit?.solarScale ?? 'visual'
  );
  const [solarFrameMode, setSolarFrameMode] = useState<SolarFrameMode>(
    () => sharedInit?.solarFrame ?? 'heliocentric'
  );
  const [solarCameraMode, setSolarCameraMode] = useState<SolarCameraMode>('perspective');
  const [solar3DLayers, setSolar3DLayers] = useState<Solar3DLayerOptions>({
    orbits: true,
    moons: true,
    smallBodies: true,
    axes: false,
    labels: true,
  });
  const [baryStats, setBaryStats] = useState({ sunOffsetKm: 0, sunOffsetSolarRadii: 0 });
  const [solar3DCaptureUrl, setSolar3DCaptureUrl] = useState<string | null>(null);
  const [solarDockCollapsed, setSolarDockCollapsed] = useState(false);
  const [solarAdvancedOpen, setSolarAdvancedOpen] = useState(false);
  const solarAdvancedButtonRef = useRef<HTMLButtonElement>(null);
  const [solarDiagnosticsOpen, setSolarDiagnosticsOpen] = useState(false);
  const [solarAutopilot, setSolarAutopilot] = useState(false);
  const [renderQuality, setRenderQuality] = useState<RenderQualitySettings>(() =>
    createInitialQualitySettings()
  );
  const [renderQualityOpen, setRenderQualityOpen] = useState(false);
  const [activeAssetStatus, setActiveAssetStatus] = useState<{
    bodyId: string;
    resLabel: string;
    hdLoaded: boolean;
  } | null>(null);
  const [cameraBookmarks, setCameraBookmarks] = useState<
    Array<{ id: string; label: string; bookmark: SolarCameraBookmark }>
  >([]);

  // Observe From Anywhere (Earth + Moon, Mars, Mercury, Europa, Titan, Ceres, JWST L2)
  const [observerWorldId, setObserverWorldId] = useState<ObserverWorldId>(
    () => sharedInit?.viewMode === 'scale' ? 'earth' : sharedInit?.worldId ?? 'earth'
  );
  const [observerSite, setObserverSite] = useState<ObserverSitePreset | null>(() => {
    if (observerWorldId === 'earth') return null;
    const sites = getSitesForWorld(observerWorldId);
    return sites.find((site) => site.id === sharedInit?.siteId)
      ?? sites.find((site) => sharedInit?.lat !== undefined && sharedInit.lon !== undefined
        && Math.abs(site.lat - sharedInit.lat) < 0.0001 && Math.abs(site.lon - sharedInit.lon) < 0.0001)
      ?? sites.find((site) => site.id === getWorldProfile(observerWorldId).defaultSiteId)
      ?? sites[0]
      ?? null;
  });
  const earthObserver = useMemo(
    () => createObservationSite('earth', null, fromPlace, fromWeather),
    [fromPlace, fromWeather]
  );
  const observer = useMemo(() => observerWorldId === 'earth'
    ? earthObserver
    : createObservationSite(observerWorldId, observerSite, fromPlace, null),
  [observerWorldId, observerSite, earthObserver, fromPlace]);
  const displaySite = viewMode === 'scale' ? earthObserver : observer;
  const [worldMenuOpen, setWorldMenuOpen] = useState(false);

  // Night-Adapted Red Vision Mode & Explorer vs Scientific Mode
  const [redVisionMode, setRedVisionMode] = useState(false);
  const [scientificMode, setScientificMode] = useState(false);
  const [utilitiesOpen, setUtilitiesOpen] = useState(false);
  const utilitiesButtonRef = useRef<HTMLButtonElement>(null);

  // Selected celestial object & Sky Dome layers
  const [selectedObjectId, setSelectedObjectId] = useState<string>(
    () =>
      sharedInit?.targetId ??
      pickInitialTargetId(initialFromPlace.lat, initialFromPlace.lon, initialDate)
  );
  const [hoveredObjectId, setHoveredObjectId] = useState<string | null>(null);
  const [layers, setLayers] = useState<SkyLayerOptions>({
    atmosphere: true,
    constellations: true,
    constellationArt: sharedInit?.constellationStyle === 'artistic',
    constellationStyle: sharedInit?.constellationStyle ?? 'classic',
    altAzGrid: false,
    equatorialGrid: false,
    ecliptic: true,
    deepSky: true,
    labels: true,
  });

  // Shareable link popover state
  const [sharePopover, setSharePopover] = useState<{ url: string; copied: boolean } | null>(null);

  // Modals, drawers, Guided Tours & fullscreen mode
  const [locationModalSlot, setLocationModalSlot] = useState<'from' | 'to' | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [exploreTab, setExploreTab] = useState<ExploreTabId | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureGlobeCenter, setCaptureGlobeCenter] = useState<EarthGlobeCenter | null>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [desktopInspectorOpen, setDesktopInspectorOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [fullscreenMode, setFullscreenMode] = useState(false);
  const mobileInspectorRef = useRef<HTMLDivElement>(null);
  const modalOpen = Boolean(locationModalSlot || catalogOpen || exploreTab || captureOpen || aboutOpen);
  const [activeTour, setActiveTour] = useState<{
    tour: GuidedTourDef;
    stopIdx: number;
    paused: boolean;
  } | null>(null);

  // Scale aperture reactive readouts
  const [altitudeKm, setAltitudeKm] = useState(
    () => sharedInit?.altitudeKm ?? START_ALTITUDE_KM
  );
  const [isHolding, setIsHolding] = useState(false);
  const [inDetentHold, setInDetentHold] = useState(false);
  const [shutterFlash, setShutterFlash] = useState(false);
  const [apertureSize, setApertureSize] = useState({ width: 960, height: 640 });
  const [skyTelemetry, setSkyTelemetry] = useState({
    az: 180,
    alt: 32,
    fov: 68,
    sunAlt: -20,
    trailSpanMin: 0,
  });
  const [frameState, setFrameState] = useState<FrameState & { from?: PlacePoint; to?: PlacePoint }>({
    bothInFrame: false,
    inMapRange: true,
    mapOverview: false,
    activeProvider: 'esriStreet',
    usedHighZoomFallback: false,
    isOffline: false,
    inDeepSpace: false,
  });

  const t = COPY[lang];

  // Refs for 60fps interactive canvases & 3D Solar System handle
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const hitTargetsRef = useRef<SkyHitTarget[]>([]);
  const solar3DRef = useRef<SolarSystem3DHandle>(null);
  const pendingSolarFocusRef = useRef<string | null>(null);
  const setSolarViewportHandle = useCallback((handle: SolarSystem3DHandle | null) => {
    solar3DRef.current = handle;
    if (handle && pendingSolarFocusRef.current) {
      handle.focusBody(pendingSolarFocusRef.current);
      pendingSolarFocusRef.current = null;
    }
  }, []);
  const requestSolarFocus = useCallback((id: string) => {
    if (solar3DRef.current) solar3DRef.current.focusBody(id);
    else pendingSolarFocusRef.current = id;
  }, []);
  useEffect(() => {
    if (viewMode !== 'solar3d') pendingSolarFocusRef.current = null;
    if (viewMode !== 'solar3d' || solarDockCollapsed) setSolarAdvancedOpen(false);
  }, [viewMode, solarDockCollapsed]);

  // Sky Dome camera refs (Azimuth, Altitude, FOV + smooth slew target)
  const skyCamRef = useRef({
    az: sharedInit?.skyCamera?.az ?? 180,
    alt: sharedInit?.skyCamera?.alt ?? 32,
    fov: sharedInit?.skyCamera?.fov ?? 68,
  });
  const skySlewRef = useRef<{ az: number; alt: number; fov?: number } | null>(null);
  const skyPointersRef = useRef(new Map<number, SkyPointer>());
  const skyDragRef = useRef<{
    pointerId: number;
    moved: boolean;
    startX: number;
    startY: number;
    startAz: number;
    startAlt: number;
  } | null>(null);

  useEffect(() => {
    if (viewMode !== 'sky') {
      skyPointersRef.current.clear();
      skyDragRef.current = null;
    }
  }, [viewMode]);

  // Cosmic Scale camera refs
  const altRef = useRef(sharedInit?.altitudeKm ?? START_ALTITUDE_KM);
  const targetAltRef = useRef<number | null>(null);
  const globeCenterRef = useRef<EarthGlobeCenter | null>(null);
  const globeDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    center: EarthGlobeCenter;
    degreesPerPixel: number;
    moved: boolean;
  } | null>(null);
  const holdInputRef = useRef<'pointer' | 'Space' | 'Enter' | null>(null);
  const detentTimerRef = useRef(0);
  const detentPassedRef = useRef(false);
  const detentPulseRef = useRef(0);
  const lastDecadeRef = useRef(Math.floor(Math.log10(START_ALTITUDE_KM * 1000)));
  const lastUiSyncRef = useRef(0);
  const needsRenderRef = useRef(true);
  const reducedMotionRef = useRef(false);

  const resetGlobeView = useCallback(() => {
    globeDragRef.current = null;
    globeCenterRef.current = null;
    needsRenderRef.current = true;
  }, []);

  useEffect(resetGlobeView, [resetGlobeView, fromPlace.lat, fromPlace.lon, toPlace.lat, toPlace.lon, toPlace.celestialId]);

  // Live observation date ref for smooth bidirectional time-lapse playback without RAF teardown
  const obsDateMsRef = useRef(initialDate.getTime());
  const isPlayingRef = useRef(isPlaying);
  const speedRef = useRef<PlaybackSpeed>(playbackSpeed);
  const dirRef = useRef<PlaybackDirection>(playbackDirection);
  speedRef.current = playbackSpeed;
  dirRef.current = playbackDirection;
  const setPlaybackRunning = useCallback((playing: boolean) => {
    if (isPlayingRef.current === playing) return;
    isPlayingRef.current = playing;
    setIsPlaying(playing);
    if (!playing) setObservationDate(new Date(obsDateMsRef.current));
  }, []);
  const togglePlayback = useCallback(() => {
    setPlaybackRunning(!isPlayingRef.current);
  }, [setPlaybackRunning]);

  // Star trail exposure & optical fade state (smoothly fades in/out on celestial grid toggle)
  const trailStateRef = useRef({
    active: false,
    activeSec: 0,
    fadeProgress: 0,
    lastSpanMin: 90,
    anchorMs: initialDate.getTime(),
    lat: initialPair.from.lat,
  });

  const mapStore = useMemo(
    () =>
      new WorldMapStore(() => {
        needsRenderRef.current = true;
      }),
    []
  );

  // Reduced motion listener
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Language & title sync
  useEffect(() => {
    saveLang(lang);
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  }, [lang]);

  useEffect(() => {
    const title = viewMode === 'scale'
      ? `${FAR_ENOUGH_NAME} · ${t.scaleExperience}`
      : lang === 'zh' ? '互动天象仪与三维太阳系' : 'Interactive Planetarium & 3D Solar System';
    document.title = `${APP_NAME} — ${title}`;
  }, [lang, t.scaleExperience, viewMode]);

  // Persist selected Earth/target pair
  useEffect(() => {
    savePlacePair(fromPlace, toPlace);
  }, [fromPlace, toPlace]);

  useEffect(() => {
    soundEngine.enabled = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    document.documentElement.classList.toggle('night-red-mode', redVisionMode);
    return () => {
      document.documentElement.classList.remove('night-red-mode');
    };
  }, [redVisionMode]);

  // Fetch live weather & automatic timezone for observer & distant place
  useEffect(() => {
    let active = true;
    const { lat, lon } = fromPlace;
    void fetchLocalWeather(lat, lon).then((weather) => {
      if (active) setFromWeatherResult({ lat, lon, weather });
    });
    return () => {
      active = false;
    };
  }, [fromPlace.lat, fromPlace.lon]);

  useEffect(() => {
    let active = true;
    if (toPlace.kind === 'celestial') {
      setToWeather(null);
      return;
    }
    setToWeather(null);
    void fetchLocalWeather(toPlace.lat, toPlace.lon).then((w) => {
      if (active) setToWeather(w);
    });
    return () => {
      active = false;
    };
  }, [toPlace.kind, toPlace.lat, toPlace.lon]);

  const slewToObject = useCallback(
    (objId: string, date: Date, targetFov?: number, site = observer) => {
      const obj = CELESTIAL_CATALOG.find((c) => c.id === objId);
      if (!obj) return;
      const eq = getObjectEquatorialForObserver(obj, date, site.worldId);
      if (!eq) return;
      const hz = equatorialToWorldHorizontal(eq.raDeg, eq.decDeg, site.worldId, site.place.lat, site.place.lon, date);
      skySlewRef.current = {
        az: hz.azDeg,
        alt: clamp(hz.altDeg, site.worldId === 'jwst_l2' ? -14 : -6, 86),
        fov: targetFov,
      };
      needsRenderRef.current = true;
    },
    [observer]
  );

  useEffect(() => {
    if (!sharedInit?.skyCamera) slewToObject(selectedObjectId, initialDate, 68);
  }, []);

  // Exact real distance & fit altitude for Cosmic Scale mode
  const { distanceKm, fitAltitudeKm } = useMemo(() => {
    const aspect = apertureSize.width / Math.max(1, apertureSize.height);
    if (toPlace.kind === 'celestial' && toPlace.celestialId) {
      const d = celestialTargetDistanceKm(toPlace.celestialId, observationDate);
      const fit = computeFitAltitudeKm({ distanceKm: d, chordKm: d, isCelestial: true, aspect });
      return { distanceKm: d, fitAltitudeKm: fit };
    }
    const d = haversineKm(fromPlace.lat, fromPlace.lon, toPlace.lat, toPlace.lon);
    const chord = chordDistanceKm(fromPlace.lat, fromPlace.lon, toPlace.lat, toPlace.lon);
    const fit = computeFitAltitudeKm({ distanceKm: d, chordKm: chord, isCelestial: false, aspect });
    return { distanceKm: d, fitAltitudeKm: fit };
  }, [fromPlace, toPlace, apertureSize.width, apertureSize.height, observationDate]);

  const selectedObject = useMemo(
    () => CELESTIAL_CATALOG.find((obj) => obj.id === selectedObjectId),
    [selectedObjectId]
  );
  const liveSnapshot = useMemo(
    () => selectedObject ? computeCelestialSnapshot(selectedObject, displaySite, observationDate, lang, false) : null,
    [selectedObject, displaySite, observationDate, lang]
  );
  const { startMs: localDayStart, endMs: localDayEnd } = getLocalObservationDay(
    observationDate, displaySite.place, displaySite.weather
  );
  const positionAvailable = Boolean(liveSnapshot?.positionAvailable);
  const riseTransitSet = useMemo(() => {
    if (!selectedObject || !positionAvailable) return null;
    return computeObjectRiseTransitSet(selectedObject, displaySite, { startMs: localDayStart, endMs: localDayEnd });
  }, [selectedObject, positionAvailable, displaySite, localDayStart, localDayEnd]);
  const selectedSnapshot = liveSnapshot ? { ...liveSnapshot, rts: riseTransitSet } : null;
  const showRise = viewMode === 'sky' && liveSnapshot?.visibilityKind === 'below_horizon';
  const todayRise = riseTransitSet?.rise ?? null;
  const upcomingToday = todayRise && todayRise.getTime() >= observationDate.getTime() ? todayRise : null;
  const lookAtNextDay = showRise && !upcomingToday && localDayEnd <= MAX_OBSERVATION_MS;
  const tomorrowRise = useMemo(() => {
    if (!lookAtNextDay || !selectedObject || displaySite.worldId !== 'earth') return null;
    const nextDay = getLocalObservationDay(new Date(localDayEnd), displaySite.place, displaySite.weather);
    return computeObjectRiseTransitSet(selectedObject, displaySite, nextDay)?.rise ?? null;
  }, [lookAtNextDay, selectedObject, displaySite, localDayEnd]);
  const nextRise = showRise ? upcomingToday ?? tomorrowRise : null;
  const riseSummary = useMemo(() => {
    if (!nextRise || nextRise.getTime() > MAX_OBSERVATION_MS) return null;
    return {
      date: nextRise,
      timeLabel: formatTimeInZone(nextRise, displaySite.place, displaySite.weather),
      tomorrow: nextRise === tomorrowRise,
    };
  }, [nextRise, tomorrowRise, displaySite]);

  // Keep reactive state readable inside RAF
  const stateRef = useRef({
    viewMode,
    fromPlace,
    toPlace,
    mapMode,
    lang,
    distanceKm,
    fitAltitudeKm,
    selectedObjectId,
    hoveredObjectId,
    layers,
    observer,
  });
  stateRef.current = {
    viewMode,
    fromPlace,
    toPlace,
    mapMode,
    lang,
    distanceKm,
    fitAltitudeKm,
    selectedObjectId,
    hoveredObjectId,
    layers,
    observer,
  };

  useEffect(() => {
    mapStore.resetBlankWarning();
    needsRenderRef.current = true;
  }, [
    viewMode,
    fromPlace,
    toPlace,
    mapMode,
    lang,
    selectedObjectId,
    hoveredObjectId,
    layers,
    observer,
    mapStore,
  ]);

  // ResizeObserver for main canvas stage
  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      setApertureSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      needsRenderRef.current = true;
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fullscreenMode]);

  // Repaint Sky Dome immediately when artistic constellation plates finish loading
  useEffect(() => {
    setConstellationArtReadyCallback(() => {
      needsRenderRef.current = true;
    });
    return () => setConstellationArtReadyCallback(null);
  }, []);

  // Main unified 60fps Observatory RAF loop (drives Sky Dome, Cosmic Scale, Time-Lapse & Particles)
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastDateUiSync = performance.now();
    let prevLogAlt = Math.log(altRef.current);
    let zoomVelocity = 0;

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const s = stateRef.current;
      let moved = false;

      // Advance or rewind observation clock if playing bidirectional time-lapse
      if (isPlayingRef.current) {
        const deltaMs = dt * speedRef.current * dirRef.current * 1000;
        const next = advanceObservationClock(obsDateMsRef.current, deltaMs);
        obsDateMsRef.current = next.timeMs;
        moved = true;
        if (next.reachedEnd) {
          setPlaybackRunning(false);
        } else if (now - lastDateUiSync > 90) {
          lastDateUiSync = now;
          setObservationDate(new Date(next.timeMs));
        }
      }

      const curDate = new Date(obsDateMsRef.current);

      if (s.viewMode === 'solar3d') {
        // 3D Solar System has its own WebGL animation loop reading obsDateMsRef directly
        rafId = window.requestAnimationFrame(step);
        return;
      }

      if (s.viewMode === 'sky') {
        // Smooth camera slew toward tracked object
        if (skySlewRef.current) {
          const tgt = skySlewRef.current;
          // Shortest angular delta for azimuth
          let dAz = ((tgt.az - skyCamRef.current.az + 540) % 360) - 180;
          const dAlt = tgt.alt - skyCamRef.current.alt;
          const dFov = tgt.fov !== undefined ? tgt.fov - skyCamRef.current.fov : 0;

          if (reducedMotionRef.current || (Math.abs(dAz) < 0.08 && Math.abs(dAlt) < 0.08 && Math.abs(dFov) < 0.08)) {
            skyCamRef.current.az = wrapDeg360(tgt.az);
            skyCamRef.current.alt = clamp(tgt.alt, -14, 89.5);
            if (tgt.fov !== undefined) skyCamRef.current.fov = clamp(tgt.fov, 16, 115);
            skySlewRef.current = null;
          } else {
            const k = 1 - Math.exp(-dt * 7.5);
            skyCamRef.current.az = wrapDeg360(skyCamRef.current.az + dAz * k);
            skyCamRef.current.alt = clamp(skyCamRef.current.alt + dAlt * k, -14, 89.5);
            if (tgt.fov !== undefined) {
              skyCamRef.current.fov = clamp(skyCamRef.current.fov + dFov * k, 16, 115);
            }
          }
          moved = true;
        }

        // Star trail exposure & subtle optical fade-in/out when celestial grid (RA/Dec or Alt/Az) is toggled
        const gridActive = s.observer.worldId === 'earth' && (s.layers.equatorialGrid || s.layers.altAzGrid);
        const ts = trailStateRef.current;
        let starTrailSpanMinutes = 0;
        let starTrailOpacity = 0;
        if (gridActive) {
          const latChanged = Math.abs(s.fromPlace.lat - ts.lat) > 0.01;
          if (!ts.active || latChanged) {
            ts.active = true;
            ts.activeSec = 0;
            if (latChanged) {
              ts.fadeProgress = 0;
            }
            ts.anchorMs = obsDateMsRef.current;
            ts.lat = s.fromPlace.lat;
            moved = true;
          } else {
            ts.activeSec += dt;
          }
          const prevFade = ts.fadeProgress;
          ts.fadeProgress = stepStarTrailFadeProgress(
            ts.fadeProgress,
            true,
            dt,
            reducedMotionRef.current
          );
          if (ts.fadeProgress !== prevFade || ts.fadeProgress < 1) {
            moved = true;
          }
          let elapsedObsMin = (obsDateMsRef.current - ts.anchorMs) / 60000;
          if (Math.abs(elapsedObsMin) > 1440) {
            // Re-anchor smoothly on multi-day calendar jumps
            ts.anchorMs = obsDateMsRef.current;
            ts.activeSec = 0;
            ts.fadeProgress = reducedMotionRef.current ? 1 : 0.2;
            elapsedObsMin = 0;
            moved = true;
          }
          starTrailSpanMinutes = computeStarTrailSpanMinutes({
            activeSec: ts.activeSec,
            elapsedObsMin,
            isPlaying: isPlayingRef.current,
            speedMultiplier: speedRef.current,
            reducedMotion: reducedMotionRef.current,
          });
          ts.lastSpanMin = starTrailSpanMinutes;
          starTrailOpacity = computeStarTrailEntranceOpacity(
            ts.fadeProgress,
            reducedMotionRef.current
          );
        } else {
          if (ts.active) {
            ts.active = false;
            ts.activeSec = 0;
            moved = true;
          }
          if (ts.fadeProgress > 0) {
            ts.fadeProgress = stepStarTrailFadeProgress(
              ts.fadeProgress,
              false,
              dt,
              reducedMotionRef.current
            );
            starTrailSpanMinutes = ts.lastSpanMin;
            starTrailOpacity = computeStarTrailEntranceOpacity(
              ts.fadeProgress,
              reducedMotionRef.current
            );
            moved = true;
          }
        }

        // Render Sky Dome continuously (twinkle + reticle pulse when not reduced motion, or when moved/dirty)
        const shouldRenderSky = moved || needsRenderRef.current || !reducedMotionRef.current;
        if (shouldRenderSky) {
          const syncSkyHud = moved || needsRenderRef.current;
          needsRenderRef.current = false;
          const canvas = canvasRef.current;
          const box = stageBoxRef.current;
          if (canvas && box) {
            const rect = box.getBoundingClientRect();
            const cssW = Math.max(1, Math.round(rect.width));
            const cssH = Math.max(1, Math.round(rect.height));
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const bufW = Math.round(cssW * dpr);
            const bufH = Math.round(cssH * dpr);
            if (canvas.width !== bufW || canvas.height !== bufH) {
              canvas.width = bufW;
              canvas.height = bufH;
            }
            const ctx = canvas.getContext('2d');
            if (ctx) {
              const out = renderSkyDome({
                ctx,
                width: cssW,
                height: cssH,
                dpr,
                lat: s.observer.place.lat,
                lon: s.observer.place.lon,
                date: curDate,
                viewAzDeg: skyCamRef.current.az,
                viewAltDeg: skyCamRef.current.alt,
                fovDeg: skyCamRef.current.fov,
                selectedObjectId: s.selectedObjectId,
                hoveredObjectId: s.hoveredObjectId,
                layers: s.layers,
                lang: s.lang,
                timeSec: reducedMotionRef.current ? 0 : now / 1000,
                starTrailSpanMinutes,
                starTrailOpacity,
                observerWorldId: s.observer.worldId,
                reservedRects: collectReservedRects(canvas),
              });
              hitTargetsRef.current = out.hitTargets;
              if (syncSkyHud && now - lastUiSyncRef.current > 65) {
                lastUiSyncRef.current = now;
                setSkyTelemetry({
                  az: skyCamRef.current.az,
                  alt: skyCamRef.current.alt,
                  fov: skyCamRef.current.fov,
                  sunAlt: out.sunAltDeg,
                  trailSpanMin: out.starTrailsActive ? Math.round(Math.abs(starTrailSpanMinutes)) : 0,
                });
              }
            }
          }
        }
      } else {
        // COSMIC SCALE MODE
        if (holdInputRef.current) {
          targetAltRef.current = null;
          if (detentTimerRef.current > 0) {
            detentTimerRef.current = Math.max(0, detentTimerRef.current - dt);
            if (detentTimerRef.current === 0) setInDetentHold(false);
            moved = true;
          } else if (altRef.current < MAX_ALTITUDE_KM) {
            const prevAlt = altRef.current;
            const speed = prevAlt > 200000 ? 2.55 : 1.92;
            const nextAlt = clamp(
              Math.exp(Math.log(prevAlt) + speed * dt),
              MIN_ALTITUDE_KM,
              MAX_ALTITUDE_KM
            );
            if (!detentPassedRef.current && prevAlt < s.fitAltitudeKm && nextAlt >= s.fitAltitudeKm) {
              altRef.current = s.fitAltitudeKm;
              detentPassedRef.current = true;
              detentTimerRef.current = reducedMotionRef.current ? 0.35 : 0.85;
              detentPulseRef.current = 1;
              setInDetentHold(true);
              soundEngine.playAlignmentDetent();
            } else {
              altRef.current = nextAlt;
            }
            moved = true;
          }
        } else if (targetAltRef.current !== null) {
          const target = targetAltRef.current;
          if (reducedMotionRef.current) {
            altRef.current = target;
            targetAltRef.current = null;
            moved = true;
          } else {
            const logCur = Math.log(altRef.current);
            const logTgt = Math.log(target);
            const diff = logTgt - logCur;
            if (Math.abs(diff) < 0.004) {
              altRef.current = target;
              targetAltRef.current = null;
            } else {
              altRef.current = Math.exp(logCur + diff * (1 - Math.exp(-dt * 8.5)));
            }
            moved = true;
          }
        }

        if (moved) {
          const curDecade = Math.floor(Math.log10(Math.max(1, altRef.current * 1000)));
          if (curDecade !== lastDecadeRef.current) {
            lastDecadeRef.current = curDecade;
            if (holdInputRef.current) {
              soundEngine.playScaleTick(altToSlider(altRef.current));
            }
          }
        }

        if (detentPulseRef.current > 0.004) {
          detentPulseRef.current = Math.max(0, detentPulseRef.current - dt * 1.15);
          moved = true;
        }

        // Smoothed logarithmic zoom velocity for deep-space radial parallax trails
        const curLogAlt = Math.log(altRef.current);
        const instZoomVel = clamp((curLogAlt - prevLogAlt) / dt, -14, 14);
        prevLogAlt = curLogAlt;
        zoomVelocity += (instZoomVel - zoomVelocity) * (1 - Math.exp(-dt * 12));
        if (Math.abs(zoomVelocity) < 0.005) zoomVelocity = 0;

        const ambientCosmicDrift =
          altRef.current > COSMIC_PARTICLE_MIN_ALTITUDE_KM && !reducedMotionRef.current;

        if (moved || needsRenderRef.current || ambientCosmicDrift) {
          const shouldSyncUi = moved || needsRenderRef.current;
          needsRenderRef.current = false;
          const canvas = canvasRef.current;
          const box = stageBoxRef.current;
          if (canvas && box) {
            const rect = box.getBoundingClientRect();
            const cssW = Math.max(1, Math.round(rect.width));
            const cssH = Math.max(1, Math.round(rect.height));
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const bufW = Math.round(cssW * dpr);
            const bufH = Math.round(cssH * dpr);
            if (canvas.width !== bufW || canvas.height !== bufH) {
              canvas.width = bufW;
              canvas.height = bufH;
            }
            const ctx = canvas.getContext('2d');
            if (ctx) {
              const fs = renderAperture({
                ctx,
                width: cssW,
                height: cssH,
                dpr,
                from: s.fromPlace,
                to: s.toPlace,
                altitudeKm: altRef.current,
                fitAltitudeKm: s.fitAltitudeKm,
                distanceKm: s.distanceKm,
                mapMode: s.mapMode,
                lang: s.lang,
                detentPulse: detentPulseRef.current,
                mapStore,
                globeCenter: globeCenterRef.current,
                observationDate: curDate,
                timeSec: reducedMotionRef.current ? 0 : now / 1000,
                zoomVelocity: reducedMotionRef.current ? 0 : zoomVelocity,
                reservedRects: collectReservedRects(canvas),
              });

              if (shouldSyncUi && (now - lastUiSyncRef.current > 45 || !holdInputRef.current)) {
                lastUiSyncRef.current = now;
                setAltitudeKm(altRef.current);
                setFrameState((prev) =>
                  prev.from === s.fromPlace &&
                  prev.to === s.toPlace &&
                  prev.bothInFrame === fs.bothInFrame &&
                  prev.inMapRange === fs.inMapRange &&
                  prev.mapOverview === fs.mapOverview &&
                  prev.activeProvider === fs.activeProvider &&
                  prev.usedHighZoomFallback === fs.usedHighZoomFallback &&
                  prev.isOffline === fs.isOffline &&
                  prev.inDeepSpace === fs.inDeepSpace
                    ? prev
                    : { ...fs, from: s.fromPlace, to: s.toPlace }
                );
              }
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [mapStore, setPlaybackRunning]);

  // Date setters keeping ref + React state synced
  const setObsDate = useCallback((d: Date) => {
    const timeMs = d.getTime();
    if (!Number.isFinite(timeMs)) return;
    const nextMs = clampObservationTime(timeMs);
    const nextDate = nextMs === timeMs ? d : new Date(nextMs);
    obsDateMsRef.current = nextMs;
    setObservationDate(nextDate);
    needsRenderRef.current = true;
    return nextDate;
  }, []);

  const handleJumpToTime = useCallback((date: Date) => {
    setPlaybackRunning(false);
    return setObsDate(date);
  }, [setObsDate, setPlaybackRunning]);

  const handleResetNow = useCallback(() => {
    handleJumpToTime(new Date());
  }, [handleJumpToTime]);

  const handleSkipToTonight = useCallback(() => {
    setPlaybackRunning(false);
    const now = new Date(obsDateMsRef.current);
    const offset = getEffectiveUtcOffsetMinutes(fromPlace, fromWeather, now);
    const localDay = Math.floor((now.getTime() + offset * 60_000) / 86_400_000) * 86_400_000;
    const tonight = resolveLocalObservationDate(localDay + 22 * 3600_000, fromPlace, fromWeather, now);
    if (!tonight) return;
    const nextDate = setObsDate(tonight);
    if (!nextDate) return;
    const bestId = pickInitialTargetId(fromPlace.lat, fromPlace.lon, nextDate);
    setSelectedObjectId(bestId);
    slewToObject(bestId, nextDate, 68, earthObserver);
  }, [fromPlace, fromWeather, earthObserver, setObsDate, setPlaybackRunning, slewToObject]);

  // Cosmic scale gesture handlers
  const startHold = useCallback((input: 'pointer' | 'Space' | 'Enter') => {
    if (holdInputRef.current) return;
    soundEngine.unlock();
    resetGlobeView();
    if (altRef.current >= MAX_ALTITUDE_KM * 0.92) {
      altRef.current = START_ALTITUDE_KM;
      detentPassedRef.current = false;
      setAltitudeKm(START_ALTITUDE_KM);
    } else if (altRef.current < fitAltitudeKm * 0.92) {
      detentPassedRef.current = false;
    } else {
      detentPassedRef.current = true;
    }
    holdInputRef.current = input;
    setIsHolding(true);
    needsRenderRef.current = true;
  }, [fitAltitudeKm, resetGlobeView]);

  const stopHold = useCallback(() => {
    if (!holdInputRef.current) return;
    holdInputRef.current = null;
    detentTimerRef.current = 0;
    setIsHolding(false);
    setInDetentHold(false);
  }, []);

  const stopPointerHold = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.isPrimary && holdInputRef.current === 'pointer') stopHold();
  };

  const snapToFit = useCallback(() => {
    soundEngine.unlock();
    stopHold();
    resetGlobeView();
    targetAltRef.current = fitAltitudeKm;
    detentPassedRef.current = true;
    detentPulseRef.current = 0.85;
    soundEngine.playAlignmentDetent();
    needsRenderRef.current = true;
  }, [fitAltitudeKm, resetGlobeView, stopHold]);

  const snapToStreet = useCallback(() => {
    soundEngine.unlock();
    stopHold();
    resetGlobeView();
    targetAltRef.current = START_ALTITUDE_KM;
    detentPassedRef.current = false;
    needsRenderRef.current = true;
  }, [resetGlobeView, stopHold]);

  const handleOpenCapture = useCallback(() => {
    soundEngine.unlock();
    stopHold();
    soundEngine.playShutterClick();
    if (viewMode === 'solar3d') {
      setSolar3DCaptureUrl(solar3DRef.current?.captureSnapshotDataUrl() ?? null);
    } else {
      setSolar3DCaptureUrl(null);
    }
    if (viewMode === 'scale') {
      targetAltRef.current = null;
      setCaptureGlobeCenter(globeCenterRef.current);
      setAltitudeKm(altRef.current);
      setPlaybackRunning(false);
    }
    setShutterFlash(true);
    window.setTimeout(() => setShutterFlash(false), 180);
    setCaptureOpen(true);
  }, [stopHold, setPlaybackRunning, viewMode]);

  const handleFocusIn3D = useCallback((objId: string) => {
    setSelectedObjectId(objId);
    setViewMode('solar3d');
    requestSolarFocus(objId);
  }, [requestSolarFocus]);

  const handleJumpEpoch = useCallback(
    (date: Date, focusBodyId?: string, open3D = true) => {
      setPlaybackRunning(false);
      setObsDate(date);
      if (focusBodyId) {
        setSelectedObjectId(focusBodyId);
        if (open3D) {
          setViewMode('solar3d');
          requestSolarFocus(focusBodyId);
        } else {
          setViewMode('sky');
          slewToObject(focusBodyId, date, 58);
        }
      }
    },
    [setObsDate, setPlaybackRunning, requestSolarFocus, slewToObject]
  );

  // Switch Observer World ("Observe From Anywhere")
  const handleSelectObserverWorld = useCallback(
    (worldId: ObserverWorldId, site?: ObserverSitePreset) => {
      setWorldMenuOpen(false);
      setObserverWorldId(worldId);
      setViewMode('sky');
      if (worldId === 'earth') {
        setObserverSite(null);
        const date = new Date(obsDateMsRef.current);
        const target = selectedObjectId === 'earth' ? pickInitialTargetId(fromPlace.lat, fromPlace.lon, date) : selectedObjectId;
        setSelectedObjectId(target);
        slewToObject(target, date, 68, earthObserver);
        return;
      }
      const sites = getSitesForWorld(worldId);
      const chosenSite = site ?? sites.find((option) => option.id === getWorldProfile(worldId).defaultSiteId) ?? sites[0] ?? null;
      setObserverSite(chosenSite);
      // Slew onto the headline landmark of that world (Earth from Moon, Jupiter from Europa, Saturn from Titan, Sun from Mars/Mercury)
      const heroTarget =
        worldId === 'moon' || worldId === 'jwst_l2'
          ? 'earth'
          : worldId === 'europa'
          ? 'jupiter'
          : worldId === 'titan'
          ? 'saturn'
          : 'sun';
      setSelectedObjectId(heroTarget);
      slewToObject(heroTarget, new Date(obsDateMsRef.current), 68, createObservationSite(worldId, chosenSite, fromPlace, null));
    },
    [selectedObjectId, fromPlace, earthObserver, slewToObject]
  );

  // Guided Cinematic Universe Tour orchestrator
  const applyTourStop = useCallback(
    (tour: GuidedTourDef, stopIdx: number) => {
      const stop = tour.stops[stopIdx];
      if (!stop) return;
      const targetDate = stop.isoDate ? new Date(stop.isoDate) : new Date(obsDateMsRef.current);
      if (stop.isoDate) {
        setPlaybackRunning(false);
        setObsDate(targetDate);
      }
      if (stop.scaleMode) setSolarScaleMode(stop.scaleMode);
      if (stop.frameMode) setSolarFrameMode(stop.frameMode);
      if (stop.viewMode === 'solar3d') {
        setViewMode('solar3d');
        setSolarAutopilot(true);
        if (stop.focusBodyId) {
          if (stop.focusBodyId !== 'observatory') setSelectedObjectId(stop.focusBodyId);
          requestSolarFocus(stop.focusBodyId);
        }
      } else if (stop.viewMode === 'sky') {
        setSolarAutopilot(false);
        const wId = stop.worldId ?? 'earth';
        setObserverWorldId(wId);
        const site = wId === 'earth' ? null : getSitesForWorld(wId)[0] ?? null;
        setObserverSite(site);
        setViewMode('sky');
        if (stop.focusBodyId) {
          setSelectedObjectId(stop.focusBodyId);
          slewToObject(stop.focusBodyId, targetDate, 62, createObservationSite(wId, site, fromPlace, fromWeather));
        }
      } else {
        setSolarAutopilot(false);
        setViewMode('scale');
      }
    },
    [setObsDate, setPlaybackRunning, fromPlace, fromWeather, requestSolarFocus, slewToObject]
  );

  const handleStartTour = useCallback(
    (tour: GuidedTourDef) => {
      setActiveTour({ tour, stopIdx: 0, paused: false });
      applyTourStop(tour, 0);
    },
    [applyTourStop]
  );

  useEffect(() => {
    if (!activeTour || activeTour.paused) return;
    const stop = activeTour.tour.stops[activeTour.stopIdx];
    if (!stop) return;
    const timer = window.setTimeout(() => {
      const nextIdx = activeTour.stopIdx + 1;
      if (nextIdx < activeTour.tour.stops.length) {
        setActiveTour((prev) => (prev ? { ...prev, stopIdx: nextIdx } : null));
        applyTourStop(activeTour.tour, nextIdx);
      } else {
        setSolarAutopilot(false);
        setActiveTour((prev) => (prev ? { ...prev, paused: true } : null));
      }
    }, stop.durationSec * 1000);
    return () => window.clearTimeout(timer);
  }, [activeTour, applyTourStop]);

  const zoomSky = (factor: number) => {
    skySlewRef.current = null;
    const fov = clamp(skyCamRef.current.fov * factor, 16, 115);
    if (fov === skyCamRef.current.fov) return;
    skyCamRef.current.fov = fov;
    needsRenderRef.current = true;
    setSkyTelemetry((prev) => ({ ...prev, fov }));
  };

  const resetSkyView = () => {
    skySlewRef.current = { az: 180, alt: 32, fov: 68 };
    needsRenderRef.current = true;
  };

  const startSkyDrag = (pointerId: number, point: SkyPointer, moved: boolean) => {
    skyDragRef.current = {
      pointerId,
      moved,
      startX: point.x,
      startY: point.y,
      startAz: skyCamRef.current.az,
      startAlt: skyCamRef.current.alt,
    };
  };

  const currentGlobeCenter = () => globeCenterRef.current ?? computeScaleCenter(
    fromPlace, toPlace.kind === 'earth' ? toPlace : null, altRef.current, fitAltitudeKm,
  );

  const applyGlobeDrag = (center: EarthGlobeCenter, xDegrees: number, yDegrees: number) => {
    globeCenterRef.current = rotateEarthGlobe(center, xDegrees, yDegrees);
    needsRenderRef.current = true;
  };

  // The sky canvas tracks captured pointers so lifting a finger after a pinch cannot select a star.
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    if (viewMode === 'scale') {
      if (!e.isPrimary || globeDragRef.current || !canRotateEarthGlobe(altRef.current)) return;
      const radius = earthGlobeRadiusPx(altRef.current, e.currentTarget.clientHeight);
      e.currentTarget.setPointerCapture(e.pointerId);
      stopHold();
      targetAltRef.current = null;
      globeDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        center: currentGlobeCenter(),
        degreesPerPixel: 180 / (Math.PI * Math.max(48, radius)),
        moved: false,
      };
      return;
    }
    if (viewMode !== 'sky') return;
    const points = skyPointersRef.current;
    if (points.size > 0 && e.pointerType !== 'touch') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    skySlewRef.current = null;
    const point = { x: e.clientX, y: e.clientY };
    points.set(e.pointerId, point);
    if (points.size === 1) startSkyDrag(e.pointerId, point, false);
    else skyDragRef.current = null;
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (viewMode === 'scale') {
      const drag = globeDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId || !canRotateEarthGlobe(altRef.current)) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < 3) return;
      drag.moved = true;
      applyGlobeDrag(drag.center, dx * drag.degreesPerPixel, dy * drag.degreesPerPixel);
      return;
    }
    if (viewMode !== 'sky') return;
    const points = skyPointersRef.current;
    if (points.has(e.pointerId)) {
      const previousDistance = getPinchDistance(points);
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (points.size > 1) {
        const distance = getPinchDistance(points);
        if (previousDistance > 0 && distance > 0) zoomSky(previousDistance / distance);
        return;
      }
      const drag = skyDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      const degPerPx = skyCamRef.current.fov / Math.max(240, e.currentTarget.clientHeight);
      const cosAlt = Math.max(0.22, Math.cos((skyCamRef.current.alt * Math.PI) / 180));
      const az = wrapDeg360(drag.startAz - (dx * degPerPx) / cosAlt);
      const alt = clamp(drag.startAlt + dy * degPerPx, -14, 89.5);
      skyCamRef.current.az = az;
      skyCamRef.current.alt = alt;
      needsRenderRef.current = true;
      setSkyTelemetry((prev) => ({ ...prev, az, alt }));
      return;
    }

    if (points.size > 0 || e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const hit = nearestSkyTarget(hitTargetsRef.current, e.clientX - rect.left, e.clientY - rect.top);
    const nextHover = hit?.id ?? null;
    if (nextHover !== hoveredObjectId) setHoveredObjectId(nextHover);
  };

  const handleCanvasPointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (viewMode === 'scale') {
      if (globeDragRef.current?.pointerId === e.pointerId) globeDragRef.current = null;
      return;
    }
    if (viewMode !== 'sky') return;
    const points = skyPointersRef.current;
    if (!points.delete(e.pointerId)) return;
    if (points.size === 1) {
      const remaining = points.entries().next().value;
      if (remaining) startSkyDrag(remaining[0], remaining[1], true);
      return;
    }
    const drag = skyDragRef.current;
    skyDragRef.current = null;
    if (e.type !== 'pointerup' || !drag || drag.pointerId !== e.pointerId || drag.moved
      || Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const hit = nearestSkyTarget(hitTargetsRef.current, e.clientX - rect.left, e.clientY - rect.top);
    if (hit) {
      setSelectedObjectId(hit.id);
      slewToObject(hit.id, new Date(obsDateMsRef.current));
    }
  };

  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (viewMode !== 'scale' || !canRotateEarthGlobe(altRef.current) || globeDragRef.current) return;
    if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const step = GLOBE_ARROW_DRAG_DEGREES[e.key];
    if (!step) return;
    e.preventDefault();
    stopHold();
    targetAltRef.current = null;
    applyGlobeDrag(currentGlobeCenter(), ...step);
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (viewMode === 'sky') {
      zoomSky(Math.exp(e.deltaY * 0.0012));
    } else {
      targetAltRef.current = null;
      const factor = Math.exp(e.deltaY * 0.0022);
      altRef.current = clamp(altRef.current * factor, MIN_ALTITUDE_KM, MAX_ALTITUDE_KM);
      setAltitudeKm(altRef.current);
      needsRenderRef.current = true;
    }
  };

  useEffect(() => {
    if (viewMode !== 'scale' || modalOpen || commandPaletteOpen || mobileInspectorOpen) {
      globeDragRef.current = null;
      stopHold();
    }
  }, [viewMode, modalOpen, commandPaletteOpen, mobileInspectorOpen, stopHold]);

  useEffect(() => {
    const onKeyUp = (e: KeyboardEvent) => {
      const input = holdInputRef.current;
      if ((input === 'Space' && e.code === 'Space') || (input === 'Enter' && e.key === 'Enter')) {
        stopHold();
      }
    };
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', stopHold);
    return () => {
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', stopHold);
    };
  }, [stopHold]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || modalOpen) return;
      const inspectorVisible = (mobileInspectorRef.current?.getClientRects().length ?? 0) > 0;
      if (inspectorVisible) {
        if (!commandPaletteOpen && e.key === 'Escape') {
          e.preventDefault();
          setMobileInspectorOpen(false);
        }
        return;
      }

      const key = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && key === 'k') {
        e.preventDefault();
        if (!e.repeat) setCommandPaletteOpen((v) => !v);
        return;
      }
      if (commandPaletteOpen || e.altKey || e.metaKey || e.ctrlKey) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target instanceof HTMLElement && target.isContentEditable) return;
      if (target?.closest('input, textarea, select, [role="textbox"], [role="combobox"]')) return;

      if (e.code === 'Space') {
        if (e.shiftKey || target?.closest(
          'button, a[href], summary, [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="option"]'
        )) return;
        e.preventDefault();
        if (e.repeat) return;
        if (viewMode === 'scale') startHold('Space');
        else togglePlayback();
      } else if (e.repeat) {
        return;
      } else if (key === 'f') {
        if (viewMode === 'scale') snapToFit();
        else setFullscreenMode((v) => !v);
      } else if (key === 'r') {
        if (viewMode === 'scale') snapToStreet();
        else if (viewMode === 'solar3d') solar3DRef.current?.resetView();
        else {
          skySlewRef.current = { az: 180, alt: 32, fov: 68 };
          needsRenderRef.current = true;
        }
      } else if (key === 'h' && viewMode === 'solar3d') {
        setSolarDockCollapsed((c) => !c);
      } else if (e.key === 'Escape' && fullscreenMode) {
        setFullscreenMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    modalOpen,
    commandPaletteOpen,
    viewMode,
    fullscreenMode,
    startHold,
    togglePlayback,
    snapToFit,
    snapToStreet,
  ]);

  // Select celestial object from Catalog or Inspector
  const handleSelectCelestial = useCallback(
    (objId: string, openInScale = false) => {
      setSelectedObjectId(objId);
      const obj = CELESTIAL_CATALOG.find((c) => c.id === objId);
      if (openInScale && obj?.solarTargetId) {
        const celPlace = celestialToPlace(obj.solarTargetId);
        setToPlace(celPlace);
        setViewMode('scale');
        const d = celestialTargetDistanceKm(obj.solarTargetId, new Date(obsDateMsRef.current));
        const fit = computeFitAltitudeKm({
          distanceKm: d,
          chordKm: d,
          isCelestial: true,
          aspect: apertureSize.width / Math.max(1, apertureSize.height),
        });
        targetAltRef.current = fit;
        detentPassedRef.current = true;
        needsRenderRef.current = true;
      } else if (
        (objId === 'earth' && observer.worldId === 'earth') ||
        (viewMode === 'solar3d' && (SOLAR_SYSTEM_BODIES.some((b) => b.id === objId) || NATURAL_MOONS.some((b) => b.id === objId)))
      ) {
        handleFocusIn3D(objId);
      } else {
        setViewMode('sky');
        slewToObject(objId, new Date(obsDateMsRef.current), 58);
      }
    },
    [
      observer.worldId,
      apertureSize.width,
      apertureSize.height,
      slewToObject,
      viewMode,
      handleFocusIn3D,
    ]
  );

  // Select Earth or Celestial location from Location Explorer
  const handleSelectPlace = useCallback(
    (place: PlacePoint, metadata?: Promise<PlacePoint>) => {
      if (place.kind === 'earth') pushRecentPlace(place);
      if (locationModalSlot === 'from') {
        setObserverWorldId('earth');
        setObserverSite(null);
        setFromPlace(place);
        void metadata?.then((resolved) => setFromPlace((current) => current === place ? resolved : current));
        const date = new Date(obsDateMsRef.current);
        const target = selectedObjectId === 'earth' ? pickInitialTargetId(place.lat, place.lon, date) : selectedObjectId;
        setSelectedObjectId(target);
        slewToObject(target, date, undefined, createObservationSite('earth', null, place, null));
        if (viewMode === 'scale') {
          targetAltRef.current = START_ALTITUDE_KM;
          detentPassedRef.current = false;
        }
      } else if (locationModalSlot === 'to') {
        setToPlace(place);
        void metadata?.then((resolved) => setToPlace((current) => current === place ? resolved : current));
        setViewMode('scale');
        detentPassedRef.current = false;
        targetAltRef.current = place.kind === 'celestial' ? 850000 : START_ALTITUDE_KM;
      }
      needsRenderRef.current = true;
    },
    [locationModalSlot, selectedObjectId, viewMode, slewToObject]
  );

  const stageKey = scaleStageKey(altitudeKm);
  const stageLabels: Record<typeof stageKey, string> = {
    street: t.scaleStreet,
    city: t.scaleCity,
    region: t.scaleRegion,
    continent: t.scaleContinent,
    earth: t.scaleEarth,
    lunar: t.scaleLunar,
    inner: t.scaleInner,
    outer: t.scaleOuter,
    interstellar: t.scaleInterstellar,
  };

  const skyPhase = skyPhaseFromSunAlt(skyTelemetry.sunAlt);
  const skyPhaseLabel =
    skyPhase === 'daylight'
      ? lang === 'zh'
        ? '白昼天光'
        : 'Daylight'
      : skyPhase === 'civil'
      ? lang === 'zh'
        ? '民用晨昏蒙影'
        : 'Civil twilight'
      : skyPhase === 'nautical'
      ? lang === 'zh'
        ? '航海晨昏蒙影'
        : 'Nautical twilight'
      : skyPhase === 'astronomical'
      ? lang === 'zh'
        ? '天文晨昏蒙影'
        : 'Astro twilight'
      : lang === 'zh'
      ? '暗夜观测窗口'
      : 'Dark sky';

  const sliderVal = altToSlider(altitudeKm);
  const scaleBothInFrame = frameState.from === fromPlace && frameState.to === toPlace && frameState.bothInFrame;
  const globeCanRotate = viewMode === 'scale' && canRotateEarthGlobe(altitudeKm);

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-obsidian text-starlight">
      {/* 1. CLEAN 3-ZONE TOP BAR CONTRACT (hidden in Full-Screen Exploration Mode) */}
      {!fullscreenMode && (
        <header className="relative z-40 grid h-[52px] shrink-0 grid-cols-[1fr_auto] items-center gap-3 border-b border-white/[0.08] bg-[#161617]/80 px-3 backdrop-blur-2xl backdrop-saturate-150 sm:px-5 lg:grid-cols-[1fr_auto_1fr] lg:gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setViewMode('sky')}
            className="flex shrink-0 items-center gap-2 justify-self-start whitespace-nowrap font-display text-[15px] font-semibold text-starlight"
          >
            <img src="/favicon.svg?v=2" alt="" className="size-[22px] rounded-[6px]" width="22" height="22" />
            {APP_NAME}
          </button>

          {/* View switcher (segmented control) and panel buttons */}
          <nav
            aria-label="Primary observatory navigation"
            className="hidden items-center gap-3 text-[13px] font-medium lg:flex"
          >
            <div role="group" aria-label={lang === 'zh' ? '视图' : 'View'} className="flex items-center gap-0.5 rounded-[9px] bg-[#767680]/[0.24] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('sky')}
                aria-pressed={viewMode === 'sky'}
                className={`relative h-7 shrink-0 whitespace-nowrap rounded-[7px] px-4 transition-colors ${
                  viewMode === 'sky' ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]' : 'text-starlight hover:text-white'
                }`}
              >
                {lang === 'zh' ? '星穹' : 'Sky'}
              </button>
              <button
                type="button"
                onPointerEnter={preloadSolarSystem}
                onFocus={preloadSolarSystem}
                onClick={() => {
                  setViewMode('solar3d');
                  if (playbackSpeed < 86400 && !isPlaying) {
                    setPlaybackSpeed(86400);
                  }
                }}
                aria-pressed={viewMode === 'solar3d'}
                className={`relative h-7 shrink-0 whitespace-nowrap rounded-[7px] px-4 transition-colors ${
                  viewMode === 'solar3d' ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]' : 'text-starlight hover:text-white'
                }`}
              >
                {lang === 'zh' ? '太阳系' : 'Solar System'}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('scale')}
                aria-pressed={viewMode === 'scale'}
                className={`relative h-7 shrink-0 whitespace-nowrap rounded-[7px] px-4 transition-colors ${
                  viewMode === 'scale' ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]' : 'text-starlight hover:text-white'
                }`}
              >
                {lang === 'zh' ? '宇宙尺度' : 'Universe'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setExploreTab('planner')}
              className="h-7 shrink-0 whitespace-nowrap rounded-[7px] px-3 text-starlight-muted transition-colors hover:bg-white/[0.07] hover:text-starlight"
            >
              {lang === 'zh' ? '探索工作台' : 'Explore'}
            </button>
            <button
              type="button"
              onClick={() => setCatalogOpen(true)}
              className="h-7 shrink-0 whitespace-nowrap rounded-[7px] px-3 text-starlight-muted transition-colors hover:bg-white/[0.07] hover:text-starlight"
            >
              {lang === 'zh' ? '天体百科' : 'Atlas'}
            </button>
          </nav>

          {/* Search and the optional desktop inspector */}
          <div className="flex shrink-0 items-center gap-2 justify-self-end">
            <button
              type="button"
              aria-expanded={desktopInspectorOpen}
              aria-controls={desktopInspectorOpen ? 'desktop-inspector' : undefined}
              onClick={() => setDesktopInspectorOpen((open) => !open)}
              className="hidden h-7 items-center gap-1.5 rounded-[7px] px-2.5 text-[13px] font-medium text-starlight-muted hover:bg-white/[0.07] hover:text-starlight aria-expanded:bg-white/[0.1] aria-expanded:text-starlight lg:flex"
            >
              <PanelRight className="h-4 w-4" />
              {lang === 'zh' ? '数据' : 'Data'}
            </button>
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-[9px] bg-[#767680]/[0.24] px-2.5 text-[13px] text-starlight-muted transition-colors hover:bg-[#767680]/[0.32] lg:h-7 lg:w-52"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="flex-1 text-left">{lang === 'zh' ? '搜索' : 'Search'}</span>
              <kbd className="hidden font-sans text-xs text-starlight-dim sm:inline">
                ⌘K
              </kbd>
            </button>
          </div>
        </header>
      )}

      {/* Mobile view navigation */}
      {!fullscreenMode && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#161617] px-3 py-1.5 lg:hidden">
          <nav aria-label={lang === 'zh' ? '观测视图' : 'Observatory views'} className="flex min-w-0 flex-1 items-center gap-0.5 rounded-[9px] bg-[#767680]/[0.24] p-0.5">
            <button
              type="button"
              aria-pressed={viewMode === 'sky'}
              onClick={() => setViewMode('sky')}
              className={`h-9 min-w-0 flex-1 whitespace-nowrap rounded-[7px] px-2 text-[13px] font-medium ${
                viewMode === 'sky' ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]' : 'text-starlight'
              }`}
            >
              {lang === 'zh' ? '星穹' : 'Sky'}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'solar3d'}
              onPointerEnter={preloadSolarSystem}
              onFocus={preloadSolarSystem}
              onClick={() => setViewMode('solar3d')}
              className={`h-9 min-w-0 flex-1 whitespace-nowrap rounded-[7px] px-2 text-[13px] font-medium ${
                viewMode === 'solar3d' ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]' : 'text-starlight'
              }`}
            >
              {lang === 'zh' ? '太阳系' : 'Solar'}
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'scale'}
              onClick={() => setViewMode('scale')}
              className={`h-9 min-w-0 flex-1 whitespace-nowrap rounded-[7px] px-2 text-[13px] font-medium ${
                viewMode === 'scale' ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]' : 'text-starlight'
              }`}
            >
              {lang === 'zh' ? '宇宙' : 'Universe'}
            </button>
          </nav>
          <button
            type="button"
            onClick={() => setExploreTab('planner')}
            className="h-10 shrink-0 whitespace-nowrap rounded-[9px] px-2 text-[13px] font-medium text-[#409CFF]"
          >
            {lang === 'zh' ? '探索' : 'Explore'}
          </button>
          <button
            type="button"
            onClick={() => setMobileInspectorOpen(true)}
            aria-haspopup="dialog"
            className="flex h-10 shrink-0 items-center gap-1 rounded-[9px] px-2 text-[13px] font-medium text-[#409CFF]"
          >
            <PanelRight className="h-4 w-4" />
            <span className="max-[399px]:sr-only">{lang === 'zh' ? '数据' : 'Data'}</span>
          </button>
        </div>
      )}

      {/* 2. MAIN WORKSPACE: FULL-BLEED CANVAS STAGE + CONTEXTUAL INSPECTOR RAIL */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Dominant Interactive Visualization Canvas */}
        <main
          data-experience={viewMode === 'scale' ? 'far-enough' : undefined}
          data-view={viewMode}
          data-solar-panel={viewMode === 'solar3d' && !solarDockCollapsed && (solarAdvancedOpen || renderQualityOpen) ? 'open' : undefined}
          className="observatory-workbench relative grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto_auto] bg-obsidian"
        >
          <div
            ref={stageBoxRef}
            className={`relative col-start-1 row-start-1 min-h-0 overflow-hidden ${viewMode === 'sky' ? 'sky-dome-view' : ''}`}
          >
            {viewMode === 'solar3d' ? (
              <Suspense fallback={
                <div role="status" className="absolute inset-0 grid place-items-center text-sm text-starlight-muted">
                  {lang === 'zh' ? '正在加载太阳系…' : 'Loading Solar System…'}
                </div>
              }>
                <SolarSystem3DViewport
                  ref={setSolarViewportHandle}
                  obsDateMsRef={obsDateMsRef}
                  selectedObjectId={selectedObjectId}
                  scaleMode={solarScaleMode}
                  frameMode={solarFrameMode}
                  cameraMode={solarCameraMode}
                  layers={solar3DLayers}
                  lang={lang}
                  autopilot={solarAutopilot}
                  qualitySettings={renderQuality}
                  diagnosticMode={solarDiagnosticsOpen}
                  onCloseDiagnostics={() => setSolarDiagnosticsOpen(false)}
                  onSelectObject={(id) => setSelectedObjectId(id)}
                  onLiveBaryStats={setBaryStats}
                  onActiveAssetStatus={setActiveAssetStatus}
                />
              </Suspense>
            ) : (
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerEnd}
                onPointerCancel={handleCanvasPointerEnd}
                onLostPointerCapture={handleCanvasPointerEnd}
                onKeyDown={handleCanvasKeyDown}
                onWheel={handleCanvasWheel}
                tabIndex={globeCanRotate ? 0 : undefined}
                aria-label={globeCanRotate ? t.earthGlobe : undefined}
                aria-describedby={globeCanRotate ? 'globe-gesture-hint' : undefined}
                aria-keyshortcuts={globeCanRotate ? 'ArrowLeft ArrowRight ArrowUp ArrowDown' : undefined}
                className={`block h-full w-full touch-none select-none ${
                  globeCanRotate || (viewMode === 'sky' && !hoveredObjectId)
                    ? 'cursor-grab active:cursor-grabbing'
                    : viewMode === 'sky' ? 'cursor-pointer' : 'cursor-crosshair'
                }`}
              />
            )}

            {/* Shutter exposure flash */}
            {shutterFlash && (
              <div
                className="pointer-events-none absolute inset-0 bg-white/70 transition-opacity duration-150"
                aria-hidden="true"
              />
            )}

            {viewMode === 'scale' && (
              <div data-canvas-reserve className="pointer-events-none absolute left-3 top-3 z-20 max-w-[calc(100%-9rem)] rounded-xl border border-white/[0.1] glass px-3 py-2 shadow-lg sm:left-4">
                <h1 className="font-display text-base font-semibold leading-tight tracking-tight text-starlight sm:text-lg">
                  {FAR_ENOUGH_NAME}
                </h1>
                <p id="globe-gesture-hint" className="mt-0.5 text-xs text-starlight-muted">
                  {globeCanRotate ? t.dragToRotateGlobe : t.scaleExperience}
                </p>
                {frameState.mapOverview && (
                  <p className="mt-1 text-[11px] text-[#409CFF]">{lang === 'zh' ? '概览底图' : 'Overview map'}</p>
                )}
              </div>
            )}

            {/* Top-Left Contextual Observatory Readout + Observe From Anywhere World Switcher */}
            {(viewMode === 'sky' || (viewMode === 'solar3d' && !solarDockCollapsed)) && (
            <div className="pointer-events-none absolute left-3 top-3.5 z-20 flex max-w-[calc(100%-9rem)] flex-col gap-1 sm:left-4">
              <div data-canvas-reserve className="pointer-events-auto flex w-fit max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                {viewMode === 'sky' && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setUtilitiesOpen(false);
                        setWorldMenuOpen((open) => !open);
                      }}
                      aria-expanded={worldMenuOpen}
                      className={`flex min-h-11 items-center gap-1.5 rounded-lg border px-2 font-mono text-[11px] font-medium transition-colors ${
                        observerWorldId !== 'earth'
                          ? 'border-[#5E5CE6]/50 bg-[#5E5CE6]/15 text-[#8E8CFF]'
                          : 'border-white/[0.1] glass text-[#409CFF] hover:border-[#0A84FF]/40'
                      }`}
                      title={lang === 'zh' ? '切换观测星球（月球/火星/木卫二/土卫六/L2）' : 'Observe From Anywhere'}
                    >
                      <Globe className="h-3 w-3" />
                      <span>
                        {lang === 'zh'
                          ? getWorldProfile(observerWorldId).nameZh
                          : getWorldProfile(observerWorldId).nameEn}
                      </span>
                      <ChevronDown className="h-3 w-3" />
                    </button>

                    {worldMenuOpen && (
                      <div className="absolute left-0 top-full z-40 mt-1 max-h-[min(40dvh,18rem)] w-56 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#2C2C2E] p-1.5 shadow-2xl">
                        <div className="px-2.5 py-1 font-mono text-[11px] text-starlight-dim">
                          {lang === 'zh' ? '切换观测星球' : 'Observe From Anywhere'}
                        </div>
                        {OBSERVER_WORLDS.map((w) => {
                          const active = w.id === observerWorldId;
                          return (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => handleSelectObserverWorld(w.id)}
                              className={`flex min-h-11 w-full items-center justify-between rounded-lg px-2.5 text-left text-xs transition-colors lg:min-h-8 ${
                                active
                                  ? 'bg-[#0A84FF] text-white'
                                  : 'text-starlight-muted hover:bg-white/[0.05] hover:text-starlight'
                              }`}
                            >
                              <span className="font-medium">{lang === 'zh' ? w.nameZh : w.nameEn}</span>
                              <span className="font-mono text-[11px] text-starlight-dim">
                                {w.hasAtmosphere
                                  ? lang === 'zh'
                                    ? '大气'
                                    : 'Atmo'
                                  : lang === 'zh'
                                  ? '真空'
                                  : 'Vacuum'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setLocationModalSlot('from')}
                  className="flex min-h-11 min-w-0 max-w-full items-center gap-1.5 rounded-lg glass px-2.5 font-display font-semibold text-starlight transition-colors hover:text-[#409CFF] lg:min-h-9"
                  title={placeDisplayName(displaySite.place, lang)}
                >
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#409CFF]" />
                  <span className="truncate">
                    {placeDisplayName(displaySite.place, lang)}
                  </span>
                </button>
                <span className="hidden text-starlight-dim sm:inline" aria-hidden="true">
                  ·
                </span>
                <span className="hidden font-mono text-[11px] text-starlight-muted tabular-nums sm:inline">
                  {Math.abs(displaySite.place.lat).toFixed(2)}°{displaySite.place.lat >= 0 ? 'N' : 'S'},{' '}
                  {Math.abs(displaySite.place.lon).toFixed(2)}°{displaySite.place.lon >= 0 ? 'E' : 'W'}
                </span>
                {viewMode === 'sky' && observerWorldId === 'earth' && (
                  <>
                    <span className="hidden text-starlight-dim sm:inline" aria-hidden="true">
                      ·
                    </span>
                    <span className="hidden text-[11px] text-starlight-muted sm:inline">{skyPhaseLabel}</span>
                    {skyPhase === 'daylight' && (
                      <button
                        type="button"
                        onClick={handleSkipToTonight}
                        className="flex min-h-11 items-center gap-1 rounded-lg bg-[#0A84FF]/20 px-2 text-[11px] lg:min-h-9 font-medium text-[#409CFF] transition-colors hover:bg-[#0A84FF]/30"
                      >
                        <Moon className="h-3 w-3" />
                        <span>{lang === 'zh' ? '今夜' : 'Tonight'}</span>
                      </button>
                    )}
                  </>
                )}
              </div>

              {viewMode === 'sky' ? (
                <div className="space-y-0.5">
                  {scientificMode && (
                    <div className="font-mono text-[11px] text-starlight-muted tabular-nums">
                      Az {Math.round(skyTelemetry.az)}° {compassLabel(skyTelemetry.az, lang)} · Alt{' '}
                      {skyTelemetry.alt >= 0 ? '+' : ''}
                      {skyTelemetry.alt.toFixed(1)}° · FOV {Math.round(skyTelemetry.fov)}°
                      {(layers.equatorialGrid || layers.altAzGrid) && skyTelemetry.trailSpanMin > 0 && (
                        <span className="sky-trail-readout text-[#409CFF]/90">
                          {' '}
                          · {lang === 'zh' ? '星轨' : 'Trails'}{' '}
                          {skyTelemetry.trailSpanMin >= 60
                            ? `${Math.floor(skyTelemetry.trailSpanMin / 60)}h ${String(
                                skyTelemetry.trailSpanMin % 60
                              ).padStart(2, '0')}m`
                            : `${skyTelemetry.trailSpanMin}m`}
                        </span>
                      )}
                    </div>
                  )}
                  {observerWorldId !== 'earth' && (
                    <div className="hidden max-w-md text-[11px] text-starlight-dim lg:block">
                      {lang === 'zh'
                        ? getWorldProfile(observerWorldId).environmentDisclosureZh
                        : getWorldProfile(observerWorldId).environmentDisclosureEn}
                    </div>
                  )}
                </div>
              ) : (
                <div className="hidden flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums sm:flex">
                  <span className="text-starlight-muted">
                    {solarFrameMode === 'heliocentric'
                      ? lang === 'zh'
                        ? '日心参考系 (Heliocentric)'
                        : 'Heliocentric J2000'
                      : solarFrameMode === 'barycentric'
                      ? lang === 'zh'
                        ? `太阳系质心系 (SSB · 太阳偏移 ${baryStats.sunOffsetSolarRadii.toFixed(2)} R☉)`
                        : `Barycentric SSB · Sun offset ${baryStats.sunOffsetSolarRadii.toFixed(2)} R☉`
                      : lang === 'zh'
                      ? '地心参考系 (Earth-Centred)'
                      : 'Earth-Centred Frame'}
                  </span>
                  <span className="text-starlight-dim" aria-hidden="true">
                    ·
                  </span>
                  {solarScaleMode === 'visual' ? (
                    <span className="text-[#FF9F0A]">
                      {lang === 'zh'
                        ? '视觉增强（距离压缩 · 天体放大）'
                        : 'Visual Scale (compressed distances · enlarged bodies)'}
                    </span>
                  ) : (
                    <span className="text-[#30D158]">
                      {lang === 'zh'
                        ? '真实 1:1 物理尺度（严格 AU 距离与真实直径 · 空心准星标注亚像素天体）'
                        : 'True 1:1 Physical Scale (exact AU & diameters · hollow reticles mark sub-pixel bodies)'}
                    </span>
                  )}
                  <span className="text-starlight-dim" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#409CFF]">
                    {lang === 'zh'
                      ? DISPLAY_MODE_PROFILES[renderQuality.displayMode].labelZh
                      : DISPLAY_MODE_PROFILES[renderQuality.displayMode].labelEn}
                  </span>
                  {activeAssetStatus && (
                    <>
                      <span className="text-starlight-dim" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-starlight-dim">
                        NASA {activeAssetStatus.resLabel}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>
            )}

            <div
              data-canvas-reserve
              className="absolute right-3 top-3 z-30 flex items-center gap-2 sm:right-4"
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || (!utilitiesOpen && !sharePopover)) return;
                event.preventDefault();
                setUtilitiesOpen(false);
                setSharePopover(null);
                utilitiesButtonRef.current?.focus();
              }}
            >
              <button
                ref={utilitiesButtonRef}
                type="button"
                aria-expanded={utilitiesOpen}
                aria-controls="observatory-tools"
                onClick={() => {
                  setSharePopover(null);
                  setWorldMenuOpen(false);
                  setUtilitiesOpen((open) => !open);
                }}
                className="flex h-11 items-center gap-1.5 rounded-lg border border-white/[0.1] glass px-2.5 text-xs text-starlight-muted hover:text-starlight aria-expanded:border-[#0A84FF]/40 aria-expanded:text-[#409CFF] lg:h-9"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {lang === 'zh' ? '工具' : 'Tools'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setUtilitiesOpen(false);
                  setFullscreenMode((full) => !full);
                }}
                className="grid h-11 w-11 place-items-center rounded-lg border border-white/[0.1] glass text-starlight-muted hover:text-[#409CFF] lg:h-9 lg:w-9"
                aria-label={fullscreenMode
                  ? lang === 'zh' ? '退出全屏' : 'Exit fullscreen'
                  : lang === 'zh' ? '全屏探索' : 'Fullscreen exploration'}
              >
                {fullscreenMode ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>

              <div
                id="observatory-tools"
                hidden={!utilitiesOpen}
                className="absolute right-0 top-full mt-2 max-h-[min(46dvh,17rem)] w-[min(18.5rem,calc(100vw-1.5rem))] overflow-y-auto overscroll-contain rounded-xl border border-white/[0.1] bg-[#2C2C2E] p-2 shadow-xl"
              >
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      setUtilitiesOpen(false);
                      const url = generateShareableObservatoryLink({
                        viewMode,
                        lat: displaySite.place.lat,
                        lon: displaySite.place.lon,
                        placeName: displaySite.place.nameEn,
                        placeNameZh: viewMode === 'scale' ? displaySite.place.nameZh : undefined,
                        timeZone: displaySite.place.tz ?? displaySite.weather?.timezone,
                        date: new Date(obsDateMsRef.current),
                        targetId: selectedObjectId,
                        worldId: displaySite.worldId,
                        siteId: displaySite.worldId === 'earth' ? undefined : observerSite?.id,
                        skyCamera: skyCamRef.current,
                        constellationStyle: layers.constellationArt ? 'artistic' : 'classic',
                        solarScale: solarScaleMode,
                        solarFrame: solarFrameMode,
                        altitudeKm: altRef.current,
                        scaleDestination: viewMode === 'scale' ? toPlace : undefined,
                      });
                      try {
                        window.history.replaceState(null, '', url);
                      } catch {
                        // ignore history restrictions in sandboxed iframes
                      }
                      const copied = await copyTextToClipboard(url);
                      setSharePopover({ url, copied });
                    }}
                    className={UTILITY_ITEM_CLASS}
                  >
                    <Share2 aria-hidden="true" />
                    {lang === 'zh' ? '分享' : 'Share'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUtilitiesOpen(false);
                      handleOpenCapture();
                    }}
                    className={UTILITY_ITEM_CLASS}
                  >
                    <Camera aria-hidden="true" />
                    {lang === 'zh' ? '定格明信片' : 'Capture'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUtilitiesOpen(false);
                      setCatalogOpen(true);
                    }}
                    className={UTILITY_ITEM_CLASS}
                  >
                    <BookOpen aria-hidden="true" />
                    {lang === 'zh' ? '天体百科' : 'Atlas'}
                  </button>
                  {viewMode === 'sky' && (
                    <button
                      type="button"
                      aria-pressed={scientificMode}
                      onClick={() => setScientificMode((enabled) => !enabled)}
                      className={UTILITY_ITEM_CLASS}
                    >
                      <Crosshair aria-hidden="true" />
                      {lang === 'zh' ? '精确坐标' : 'Sky coordinates'}
                    </button>
                  )}
                  {globeCanRotate && (
                    <button
                      type="button"
                      onClick={() => {
                        setUtilitiesOpen(false);
                        resetGlobeView();
                        utilitiesButtonRef.current?.focus();
                      }}
                      className={UTILITY_ITEM_CLASS}
                    >
                      <RotateCcw aria-hidden="true" />
                      {t.resetGlobeView}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-pressed={redVisionMode}
                    onClick={() => setRedVisionMode((enabled) => !enabled)}
                    className={UTILITY_ITEM_CLASS}
                  >
                    <MoonStar aria-hidden="true" />
                    {lang === 'zh' ? '红光模式' : 'Red light'}
                  </button>
                  <button
                    type="button"
                    aria-label="Toggle language"
                    onClick={() => setLang((current) => current === 'en' ? 'zh' : 'en')}
                    className={UTILITY_ITEM_CLASS}
                  >
                    <Languages aria-hidden="true" />
                    {lang === 'en' ? '简体中文' : 'English'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((enabled) => !enabled)}
                    aria-pressed={soundEnabled}
                    className={UTILITY_ITEM_CLASS}
                  >
                    {soundEnabled ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
                    {lang === 'zh' ? '声音' : 'Sound'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUtilitiesOpen(false);
                      setAboutOpen(true);
                    }}
                    className={UTILITY_ITEM_CLASS}
                  >
                    <Database aria-hidden="true" />
                    {lang === 'zh' ? '星历与来源' : 'Data sources'}
                  </button>
                </div>
              </div>
              {sharePopover && (
                <div className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-white/[0.1] bg-[#2C2C2E] p-3 shadow-2xl">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[#409CFF]">
                      {sharePopover.copied
                        ? lang === 'zh'
                          ? '观测视图链接已复制'
                          : 'Observatory Link Copied'
                        : lang === 'zh'
                        ? '分享当前观测视图'
                        : 'Share Observatory View'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSharePopover(null)}
                      className="flex h-11 w-11 items-center lg:h-7 lg:w-7 justify-center rounded text-starlight-dim hover:bg-white/[0.06] hover:text-starlight"
                      aria-label="Close share popover"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={sharePopover.url}
                      onFocus={(e) => e.currentTarget.select()}
                      aria-label="Shareable observatory link"
                      className="min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-[#1C1C1E] px-2.5 py-1.5 font-mono text-[11px] text-starlight outline-none focus:border-[#0A84FF]/50"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await copyTextToClipboard(sharePopover.url);
                        setSharePopover((prev) => (prev ? { ...prev, copied: ok } : null));
                      }}
                      className="h-11 shrink-0 rounded-lg bg-[#0A84FF]/20 lg:h-8 px-2.5 py-1.5 text-[11px] font-medium text-[#409CFF] transition-colors hover:bg-[#0A84FF]/30 whitespace-nowrap"
                    >
                      {lang === 'zh' ? '复制' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* GUIDED CINEMATIC UNIVERSE TOUR FLOATING NARRATION BAR */}
            {activeTour && (
              <div className="pointer-events-auto absolute left-1/2 top-16 z-30 w-[min(560px,calc(100%-2rem))] -translate-x-1/2 rounded-xl border border-[#0A84FF]/35 glass px-4 py-3 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-[#409CFF]">
                      {lang === 'zh' ? activeTour.tour.titleZh : activeTour.tour.titleEn} ·{' '}
                      {activeTour.stopIdx + 1}/{activeTour.tour.stops.length}
                    </div>
                    <div className="mt-0.5 font-display text-sm font-semibold text-starlight">
                      {lang === 'zh'
                        ? activeTour.tour.stops[activeTour.stopIdx].titleZh
                        : activeTour.tour.stops[activeTour.stopIdx].titleEn}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-starlight-muted">
                      {lang === 'zh'
                        ? activeTour.tour.stops[activeTour.stopIdx].narrationZh
                        : activeTour.tour.stops[activeTour.stopIdx].narrationEn}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={activeTour.stopIdx === 0}
                      onClick={() => {
                        const prevIdx = Math.max(0, activeTour.stopIdx - 1);
                        setActiveTour((prev) => (prev ? { ...prev, stopIdx: prevIdx } : null));
                        applyTourStop(activeTour.tour, prevIdx);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] bg-[#1C1C1E] text-starlight disabled:opacity-30"
                      aria-label="Previous tour stop"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveTour((prev) => (prev ? { ...prev, paused: !prev.paused } : null))
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] bg-[#1C1C1E] text-[#409CFF]"
                      aria-label={activeTour.paused ? 'Resume tour' : 'Pause tour'}
                    >
                      {activeTour.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      disabled={activeTour.stopIdx >= activeTour.tour.stops.length - 1}
                      onClick={() => {
                        const nextIdx = Math.min(
                          activeTour.tour.stops.length - 1,
                          activeTour.stopIdx + 1
                        );
                        setActiveTour((prev) => (prev ? { ...prev, stopIdx: nextIdx } : null));
                        applyTourStop(activeTour.tour, nextIdx);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.1] bg-[#1C1C1E] text-starlight disabled:opacity-30"
                      aria-label="Next tour stop"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSolarAutopilot(false);
                        setActiveTour(null);
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-starlight-dim hover:text-starlight"
                      aria-label="Exit tour"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* UNIVERSE 9-TIER COSMIC SCALE LADDER OVERLAY */}
            {viewMode === 'scale' && (
              <UniverseScaleOverlay
                lang={lang}
                currentAltitudeKm={altitudeKm}
                onJumpAltitudeKm={(km) => {
                  stopHold();
                  targetAltRef.current = km;
                  needsRenderRef.current = true;
                }}
              />
            )}

            {viewMode === 'sky' && (
              <SkyObservationControls
                lang={lang}
                snapshot={selectedSnapshot}
                rise={riseSummary}
                layers={layers}
                onLayersChange={setLayers}
                onOpenCatalog={() => setCatalogOpen(true)}
                onJumpToRise={(date) => {
                  const nextDate = handleJumpToTime(date);
                  if (nextDate) slewToObject(selectedObjectId, nextDate);
                }}
                onZoom={zoomSky}
                onReset={resetSkyView}
              />
            )}

          </div>

          {viewMode === 'scale' && (
            <section
              aria-label={FAR_ENOUGH_NAME}
              className="far-enough-dock col-start-1 row-start-2 min-w-0 border-t border-white/[0.08] bg-[#1C1C1E] px-3 py-2.5"
            >
              <div className="mx-auto grid w-full max-w-xl gap-2">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLocationModalSlot('from')}
                    aria-haspopup="dialog"
                    title={placeDisplayName(fromPlace, lang)}
                    className="flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] bg-[#2C2C2E] px-2.5 py-1.5 text-left hover:bg-[#3A3A3C]"
                  >
                    <MapPin className="h-4 w-4 shrink-0 text-[#409CFF]" />
                    <span className="min-w-0">
                      <span className="block text-[11px] text-starlight-muted">{t.scaleOrigin}</span>
                      <span className="block truncate text-xs font-semibold text-starlight">{placeDisplayName(fromPlace, lang)}</span>
                    </span>
                  </button>
                  <ArrowRight className="h-4 w-4 text-starlight-dim" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => setLocationModalSlot('to')}
                    aria-haspopup="dialog"
                    title={placeDisplayName(toPlace, lang)}
                    className="flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] bg-[#2C2C2E] px-2.5 py-1.5 text-left hover:bg-[#3A3A3C]"
                  >
                    {toPlace.kind === 'celestial'
                      ? <Crosshair className="h-4 w-4 shrink-0 text-solar" />
                      : <MapPin className="h-4 w-4 shrink-0 text-solar" />}
                    <span className="min-w-0">
                      <span className="block text-[11px] text-starlight-muted">{t.scaleDestination}</span>
                      <span className="block truncate text-xs font-semibold text-starlight">{placeDisplayName(toPlace, lang)}</span>
                    </span>
                  </button>
                </div>

                <div className="flex min-w-0 items-center gap-2 text-[11px]">
                  <span className="shrink-0 text-starlight-muted tabular-nums">
                    {stageLabels[stageKey]} · {formatDistance(altitudeKm, lang)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    value={Math.round(sliderVal * 1000)}
                    onChange={(e) => {
                      stopHold();
                      targetAltRef.current = null;
                      altRef.current = sliderToAlt(Number(e.target.value) / 1000);
                      setAltitudeKm(altRef.current);
                      needsRenderRef.current = true;
                    }}
                    aria-label={t.cameraAltitude}
                    aria-valuetext={formatDistance(altitudeKm, lang)}
                    className="obs-slider h-7 min-w-0 flex-1"
                  />
                  <span aria-live="polite" className={scaleBothInFrame ? 'shrink-0 text-[#30D158]' : 'shrink-0 text-starlight-muted'}>
                    {scaleBothInFrame ? t.bothInFrame : t.outOfFrame}
                  </span>
                </div>

                <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_6.25rem] gap-2 sm:grid-cols-[2.75rem_minmax(0,1fr)_7.25rem]">
                  <button
                    type="button"
                    onClick={snapToStreet}
                    aria-label={t.closeUp}
                    title={t.closeUp}
                    className="grid h-11 place-items-center rounded-[10px] bg-[#2C2C2E] text-starlight-muted hover:text-starlight"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      if (!e.isPrimary || e.button !== 0) return;
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      startHold('pointer');
                    }}
                    onPointerUp={stopPointerHold}
                    onPointerCancel={stopPointerHold}
                    onLostPointerCapture={stopPointerHold}
                    onContextMenu={(event) => event.preventDefault()}
                    onKeyDown={(e) => {
                      if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
                      if (e.code !== 'Space' && e.key !== 'Enter') return;
                      e.preventDefault();
                      if (!e.repeat) startHold(e.code === 'Space' ? 'Space' : 'Enter');
                    }}
                    onBlur={() => {
                      if (holdInputRef.current !== 'pointer') stopHold();
                    }}
                    className={`flex min-h-11 touch-none select-none items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition-colors ${
                      inDetentHold ? 'bg-[#FF9F0A] text-white' : 'bg-[#0A84FF] text-white hover:bg-[#0A84FF]'
                    }`}
                  >
                    <Compass className="hidden h-4 w-4 shrink-0 sm:inline" />
                    <span>
                      {inDetentHold
                        ? t.holdingDetent
                        : isHolding
                        ? altitudeKm >= MAX_ALTITUDE_KM * 0.96
                          ? t.atEdgeOfVoyager
                          : scaleBothInFrame
                          ? t.keepHoldingSpace
                          : t.steppingBack
                        : t.holdToStepBack}
                    </span>
                  </button>
                  {scaleBothInFrame ? (
                    <button
                      type="button"
                      onClick={handleOpenCapture}
                      className="flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#FF9F0A]/15 px-2 text-xs font-semibold text-[#FF9F0A] hover:bg-[#FF9F0A]/25"
                    >
                      <Camera className="hidden h-3.5 w-3.5 shrink-0 sm:inline" />
                      {t.makePostcard}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={snapToFit}
                      className="min-h-11 rounded-[10px] bg-[#2C2C2E] px-2 text-xs font-medium text-[#409CFF] hover:bg-[#1B263E]"
                    >
                      {t.frameBoth}
                    </button>
                  )}
                </div>
              </div>
            </section>
          )}

          {viewMode === 'solar3d' && (
            <div className="solar-control-dock col-start-1 row-start-2 z-20 flex min-h-0 max-h-[min(38dvh,20rem)] flex-col items-center gap-2 overflow-hidden border-t border-white/[0.08] bg-[#1C1C1E] px-2 py-1.5 lg:pointer-events-none lg:row-start-1 lg:mb-4 lg:max-h-none lg:self-end lg:overflow-visible lg:border-0 lg:bg-transparent lg:px-3 lg:py-0">
              <div className="pointer-events-auto flex max-w-full shrink-0 flex-wrap items-center justify-center gap-1 lg:order-last lg:rounded-[14px] lg:border lg:border-white/[0.1] lg:glass lg:p-1.5 lg:shadow-[0_10px_30px_rgba(0,0,0,0.45)]">
                {!solarDockCollapsed && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCatalogOpen(true)}
                      className="flex h-11 items-center gap-1.5 rounded-lg bg-[#0A84FF]/15 px-2.5 text-xs font-medium text-[#409CFF] hover:bg-[#0A84FF]/25 lg:h-8"
                    >
                      <Crosshair className="h-3.5 w-3.5" />
                      {lang === 'zh' ? '选天体' : 'Objects'}
                    </button>
                    <div className="flex items-center gap-0.5 rounded-[9px] bg-[#767680]/[0.24] p-0.5">
                      <button
                        type="button"
                        onClick={() => setSolarCameraMode('perspective')}
                        aria-pressed={solarCameraMode === 'perspective'}
                        title={lang === 'zh' ? '3D 透视' : '3D perspective'}
                        className="h-11 min-w-11 rounded-[7px] px-2 text-xs font-medium text-starlight aria-pressed:bg-[#636366] aria-pressed:text-white aria-pressed:shadow-[0_1px_3px_rgba(0,0,0,0.35)] lg:h-7"
                      >
                        3D
                      </button>
                      <button
                        type="button"
                        onClick={() => setSolarCameraMode('topdown')}
                        aria-pressed={solarCameraMode === 'topdown'}
                        className="h-11 min-w-11 rounded-[7px] px-2 text-xs font-medium text-starlight aria-pressed:bg-[#636366] aria-pressed:text-white aria-pressed:shadow-[0_1px_3px_rgba(0,0,0,0.35)] lg:h-7"
                      >
                        {lang === 'zh' ? '俯视' : 'Top'}
                      </button>
                    </div>
                    <button
                      ref={solarAdvancedButtonRef}
                      type="button"
                      aria-expanded={solarAdvancedOpen}
                      aria-controls="solar-advanced-controls"
                      onClick={() => {
                        setTimeSettingsOpen(false);
                        setRenderQualityOpen(false);
                        setSolarAdvancedOpen((open) => !open);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && solarAdvancedOpen) {
                          event.preventDefault();
                          setSolarAdvancedOpen(false);
                        }
                      }}
                      className="flex h-11 items-center gap-1.5 rounded-lg bg-[#2C2C2E] px-2.5 text-xs font-medium text-starlight-muted hover:text-starlight aria-expanded:text-[#409CFF] lg:h-8"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      {lang === 'zh' ? '高级' : 'Advanced'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  aria-expanded={!solarDockCollapsed}
                  onClick={() => setSolarDockCollapsed((collapsed) => !collapsed)}
                  title={lang === 'zh' ? '折叠或展开太阳系控制 (H)' : 'Hide or show solar system controls (H)'}
                  aria-label={solarDockCollapsed
                    ? lang === 'zh' ? '展开控制' : 'Show controls'
                    : lang === 'zh' ? '隐藏控制' : 'Hide controls'}
                  className="flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg bg-[#2C2C2E] px-2.5 text-xs text-starlight-muted hover:text-starlight lg:h-8"
                >
                  {solarDockCollapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  {solarDockCollapsed && <span>{lang === 'zh' ? '展开控制' : 'Show controls'}</span>}
                </button>
              </div>

              <section
                id="solar-advanced-controls"
                hidden={!solarAdvancedOpen || solarDockCollapsed}
                aria-label={lang === 'zh' ? '太阳系高级控制' : 'Advanced solar system controls'}
                className="pointer-events-auto min-h-0 w-full max-w-xl overflow-y-auto overscroll-contain rounded-xl border border-white/[0.1] bg-[#1C1C1E] p-2 shadow-xl lg:max-h-[min(46dvh,320px)]"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    setSolarAdvancedOpen(false);
                    solarAdvancedButtonRef.current?.focus();
                  }
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {/* Scale Mode Toggle */}
                  <div className="flex max-w-full flex-wrap items-center rounded-[9px] bg-[#767680]/[0.24] p-0.5">
                    <button
                      type="button"
                      onClick={() => setSolarScaleMode('visual')}
                      aria-pressed={solarScaleMode === 'visual'}
                      className={`min-h-11 rounded-[7px] px-2.5 text-xs lg:min-h-8 lg:text-[11px] font-medium transition-colors whitespace-nowrap ${
                        solarScaleMode === 'visual'
                          ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
                          : 'text-starlight hover:text-white'
                      }`}
                    >
                      {lang === 'zh' ? '视觉增强' : 'Visual Scale'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSolarScaleMode('physical')}
                      aria-pressed={solarScaleMode === 'physical'}
                      className={`min-h-11 rounded-[7px] px-2.5 text-xs lg:min-h-8 lg:text-[11px] font-medium transition-colors whitespace-nowrap ${
                        solarScaleMode === 'physical'
                          ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
                          : 'text-starlight hover:text-white'
                      }`}
                    >
                      {lang === 'zh' ? '真实 1:1' : 'True 1:1'}
                    </button>
                  </div>

                  {/* Display Mode Switcher */}
                  <div className="flex max-w-full flex-wrap items-center rounded-[9px] bg-[#767680]/[0.24] p-0.5">
                    {(['scientific', 'cinematic', 'surface', 'enhanced'] as RenderDisplayMode[]).map(
                      (mode) => {
                        const profile = DISPLAY_MODE_PROFILES[mode];
                        const active = renderQuality.displayMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setRenderQuality((prev) => applyDisplayMode(prev, mode))}
                            aria-pressed={active}
                            className={`min-h-11 rounded-[7px] px-2 text-xs lg:min-h-8 lg:text-[11px] font-medium transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
                                : 'text-starlight hover:text-white'
                            }`}
                            title={lang === 'zh' ? profile.descZh : profile.descEn}
                          >
                            {lang === 'zh' ? profile.shortZh : profile.shortEn}
                          </button>
                        );
                      }
                    )}
                  </div>
                  {/* Reference Frame Toggle */}
                  <div className="flex max-w-full flex-wrap items-center rounded-[9px] bg-[#767680]/[0.24] p-0.5">
                    {(
                      [
                        { id: 'heliocentric', en: 'Heliocentric', zh: '日心' },
                        { id: 'barycentric', en: 'Barycentric', zh: '质心 SSB' },
                        { id: 'geocentric', en: 'Earth-Centred', zh: '地心' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSolarFrameMode(f.id)}
                        aria-pressed={solarFrameMode === f.id}
                        className={`min-h-11 rounded-[7px] px-2.5 text-xs lg:min-h-8 lg:text-[11px] font-medium transition-colors whitespace-nowrap ${
                          solarFrameMode === f.id
                            ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
                            : 'text-starlight hover:text-white'
                        }`}
                      >
                        {lang === 'zh' ? f.zh : f.en}
                      </button>
                    ))}
                  </div>
                  {/* 3D Layer Toggles */}
                  <div className="flex max-w-full flex-wrap items-center gap-0.5 rounded-[9px] bg-[#767680]/[0.24] p-0.5">
                    {(
                      [
                        { key: 'orbits', en: 'Orbits', zh: '轨道' },
                        { key: 'moons', en: 'Moons', zh: '卫星' },
                        { key: 'smallBodies', en: 'Belts', zh: '小天体带' },
                        { key: 'axes', en: 'Axes/SSB', zh: '极轴' },
                        { key: 'labels', en: 'Labels', zh: '标注' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        aria-pressed={solar3DLayers[item.key]}
                        onClick={() =>
                          setSolar3DLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                        }
                        className={`min-h-11 rounded-lg px-2 text-xs lg:min-h-8 lg:text-[11px] font-medium transition-colors whitespace-nowrap ${
                          solar3DLayers[item.key]
                            ? 'bg-[#0A84FF]/20 text-[#409CFF]'
                            : 'text-starlight-dim hover:text-starlight'
                        }`}
                      >
                        {lang === 'zh' ? item.zh : item.en}
                      </button>
                    ))}
                  </div>

                  {/* Inspect Composite L2 Deep Space Observatory Probe */}
                  <button
                    type="button"
                    onClick={() => { requestSolarFocus('observatory'); setSolarAdvancedOpen(false); }}
                    className="flex min-h-11 items-center gap-1.5 rounded-[9px] lg:min-h-8 bg-[#2C2C2E] px-2.5 py-1.5 text-[11px] font-medium text-starlight transition-colors hover:bg-[#3A3A3C] whitespace-nowrap"
                    title={lang === 'zh' ? '近距观察 L2 深空望远镜探测器' : 'Inspect L2 Deep Space Observatory Probe'}
                  >
                    <Satellite className="h-3.5 w-3.5" />
                    <span>{lang === 'zh' ? '韦布望远镜' : 'JWST'}</span>
                  </button>

                  {/* Photorealistic Rendering Quality Panel Toggle */}
                  <button
                    type="button"
                    onClick={() => { setRenderQualityOpen(true); setSolarAdvancedOpen(false); }}
                    className={`flex min-h-11 items-center gap-1.5 rounded-[9px] lg:min-h-8 px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      renderQualityOpen
                        ? 'bg-[#0A84FF]/20 text-[#409CFF]'
                        : 'bg-[#2C2C2E] text-starlight hover:bg-[#3A3A3C]'
                    }`}
                    title={
                      lang === 'zh'
                        ? '打开画质预设、曝光、太阳波段与金星雷达控制'
                        : 'Open Rendering Quality, Exposure, Solar Filter & Venus Radar Controls'
                    }
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>{lang === 'zh' ? '显示' : 'Display'}</span>
                  </button>

                  {/* Scene diagnostics: a developer check, shown only with ?debug=1 */}
                  {DEBUG_MODE && (
                    <button
                      type="button"
                      onClick={() => { setSolarDiagnosticsOpen((v) => !v); setSolarAdvancedOpen(false); }}
                      className={`flex min-h-11 items-center gap-1.5 rounded-[9px] lg:min-h-8 px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                        solarDiagnosticsOpen
                          ? 'bg-[#0A84FF]/20 text-[#409CFF]'
                          : 'bg-[#2C2C2E] text-starlight hover:bg-[#3A3A3C]'
                      }`}
                      title={
                        lang === 'zh'
                          ? '切换场景完整性与星历坐标诊断面板'
                          : 'Toggle Astronomical Scene & Ephemeris Diagnostics'
                      }
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>{lang === 'zh' ? '诊断' : 'Diagnostics'}</span>
                    </button>
                  )}

                  {/* Cinematic Autopilot Orbit */}
                  <button
                    type="button"
                    onClick={() => setSolarAutopilot((a) => !a)}
                    className={`flex min-h-11 items-center gap-1.5 rounded-[9px] lg:min-h-8 px-2.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      solarAutopilot
                        ? 'bg-[#0A84FF]/20 text-[#409CFF]'
                        : 'bg-[#2C2C2E] text-starlight hover:bg-[#3A3A3C]'
                    }`}
                    title={lang === 'zh' ? '切换电影级自动环绕巡航' : 'Toggle Cinematic Autopilot Orbit'}
                  >
                    <Compass className="h-3.5 w-3.5" />
                    <span>{lang === 'zh' ? '巡航' : 'Autopilot'}</span>
                  </button>
                  {/* Save / Recall Camera Bookmarks */}
                  <button
                    type="button"
                    onClick={() => {
                      const bm = solar3DRef.current?.captureCameraBookmark();
                      if (!bm) return;
                      setCameraBookmarks((prev) => {
                        const nextIdx = prev.length + 1;
                        const item = {
                          id: `bm-${Date.now()}`,
                          label: `V${nextIdx}`,
                          bookmark: bm,
                        };
                        return prev.length >= 4 ? [...prev.slice(1), item] : [...prev, item];
                      });
                    }}
                    className="flex h-11 w-11 items-center lg:h-8 lg:w-8 justify-center rounded-[9px] bg-[#2C2C2E] text-starlight-muted transition-colors hover:text-[#FF9F0A]"
                    title={lang === 'zh' ? '保存当前 3D 机位书签' : 'Save 3D Camera Bookmark'}
                    aria-label="Save 3D camera bookmark"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                  </button>
                  {cameraBookmarks.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => solar3DRef.current?.applyCameraBookmark(b.bookmark)}
                      className="min-h-11 rounded-lg bg-[#2C2C2E] px-2 font-mono lg:min-h-8 text-[11px] font-medium text-[#FF9F0A] hover:bg-[#FF9F0A]/15"
                      title={lang === 'zh' ? '恢复已保存机位' : 'Restore saved camera bookmark'}
                    >
                      {b.label}
                    </button>
                  ))}
                  {/* Zoom-to-Fit Focused Body */}
                  <button
                    type="button"
                    onClick={() => solar3DRef.current?.zoomToFit()}
                    className="flex h-11 w-11 items-center lg:h-8 lg:w-8 justify-center rounded-[9px] bg-[#2C2C2E] text-starlight-muted transition-colors hover:text-[#409CFF]"
                    title={lang === 'zh' ? '自动缩放至聚焦天体' : 'Zoom to Fit Focused Body'}
                    aria-label="Zoom to fit focused body"
                  >
                    <Focus className="h-3.5 w-3.5" />
                  </button>
                  {/* Reset Camera */}
                  <button
                    type="button"
                    onClick={() => solar3DRef.current?.resetView()}
                    className="flex h-11 w-11 items-center lg:h-8 lg:w-8 justify-center rounded-[9px] bg-[#2C2C2E] text-starlight-muted transition-colors hover:text-starlight"
                    title={lang === 'zh' ? '重置 3D 视角 (R)' : 'Reset 3D camera (R)'}
                    aria-label="Reset 3D camera"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </section>

              {renderQualityOpen && !solarDockCollapsed && (
                <div className="pointer-events-auto min-h-0 w-full max-w-[780px] overflow-y-auto overscroll-contain lg:max-h-[min(65dvh,34rem)]">
                  <Suspense fallback={<span role="status" className="text-xs text-starlight">{lang === 'zh' ? '正在加载画质设置…' : 'Loading render settings…'}</span>}>
                    <RenderQualityPanel
                      settings={renderQuality}
                      onChange={setRenderQuality}
                      onClose={() => { setRenderQualityOpen(false); solarAdvancedButtonRef.current?.focus(); }}
                      selectedObjectId={selectedObjectId}
                      activeAssetStatus={activeAssetStatus}
                      lang={lang}
                    />
                  </Suspense>
                </div>
              )}
            </div>
          )}

          {/* 3. BIDIRECTIONAL TIME-LAPSE & OBSERVATION PLAYBACK DOCK */}
          <TimePlaybackDock
            lang={lang}
            observerPlace={displaySite.place}
            observerWeather={displaySite.weather}
            observationDate={observationDate}
            isPlaying={isPlaying}
            speed={playbackSpeed}
            direction={playbackDirection}
            settingsOpen={timeSettingsOpen}
            onTogglePlay={togglePlayback}
            onSettingsChange={(open) => {
              setTimeSettingsOpen(open);
              if (open) {
                setSolarAdvancedOpen(false);
                setRenderQualityOpen(false);
              }
            }}
            onSpeedChange={setPlaybackSpeed}
            onDirectionChange={setPlaybackDirection}
            onDateChange={setObsDate}
            onResetNow={handleResetNow}
            onJumpEpoch={handleJumpEpoch}
          />
        </main>

        {/* Right Contextual Inspector Rail (Desktop) */}
        {!fullscreenMode && desktopInspectorOpen && (
          <aside id="desktop-inspector" aria-label={lang === 'zh' ? '观测数据' : 'Observation data'}
            className="hidden w-[356px] shrink-0 border-l border-white/[0.08] bg-[#1C1C1E] lg:flex lg:flex-col">
            <Suspense fallback=<div role="status" className="p-5 text-xs text-starlight-muted">{lang === 'zh' ? '正在加载…' : 'Loading…'}</div>>
              <Suspense fallback=<div role="status" className="p-5 text-xs text-starlight-muted">{lang === 'zh' ? '正在加载…' : 'Loading…'}</div>>
                <InspectorPanel
                  mode={viewMode}
                  lang={lang}
                  fromPlace={displaySite.place}
                  toPlace={toPlace}
                  fromWeather={displaySite.weather}
                  observerWorldId={displaySite.worldId}
                  toWeather={toWeather}
                  observationDate={observationDate}
                  selectedSnapshot={selectedSnapshot}
                  distanceKm={distanceKm}
                  altitudeKm={altitudeKm}
                  bothInFrame={scaleBothInFrame}
                  scaleLabel={stageLabels[stageKey]}
                  mapMode={mapMode}
                  onMapModeChange={setMapMode}
                  onOpenLocationPicker={(slot) => setLocationModalSlot(slot)}
                  onSwapPlaces={() => {
                    if (toPlace.kind !== 'earth') return;
                    setFromPlace(toPlace);
                    setToPlace(fromPlace);
                  }}
                  onOpenCatalog={() => setCatalogOpen(true)}
                  onCenterInSky={() => {
                    setViewMode('sky');
                    slewToObject(selectedObjectId, new Date(obsDateMsRef.current), 54);
                  }}
                  onFocusIn3D={handleFocusIn3D}
                  onViewInCosmicScale={(id) => handleSelectCelestial(id, true)}
                  onJumpToTime={handleJumpToTime}
                />
              </Suspense>
            </Suspense>
          </aside>
        )}
      </div>

      {/* Mobile Slide-Over Inspector Drawer */}
      {mobileInspectorOpen && (
        <div
          ref={mobileInspectorRef}
          className="fixed inset-0 z-40 flex justify-end bg-black/55 backdrop-blur-md lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileInspectorOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-inspector-title"
            className="flex h-full w-full max-w-sm flex-col border-l border-white/[0.1] bg-[#1C1C1E]"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
              <span id="mobile-inspector-title" className="font-display text-sm font-semibold text-starlight">
                {lang === 'zh' ? '观测数据' : 'Data'}
              </span>
              <button
                type="button"
                onClick={() => setMobileInspectorOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-starlight-muted hover:text-starlight"
                aria-label={lang === 'zh' ? '关闭观测数据' : 'Close inspector'}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <InspectorPanel
                mode={viewMode}
                lang={lang}
                fromPlace={displaySite.place}
                toPlace={toPlace}
                fromWeather={displaySite.weather}
                observerWorldId={displaySite.worldId}
                toWeather={toWeather}
                observationDate={observationDate}
                selectedSnapshot={selectedSnapshot}
                distanceKm={distanceKm}
                altitudeKm={altitudeKm}
                bothInFrame={scaleBothInFrame}
                scaleLabel={stageLabels[stageKey]}
                mapMode={mapMode}
                onMapModeChange={setMapMode}
                onOpenLocationPicker={(slot) => {
                  setMobileInspectorOpen(false);
                  setLocationModalSlot(slot);
                }}
                onSwapPlaces={() => {
                  if (toPlace.kind !== 'earth') return;
                  setFromPlace(toPlace);
                  setToPlace(fromPlace);
                }}
                onOpenCatalog={() => {
                  setMobileInspectorOpen(false);
                  setCatalogOpen(true);
                }}
                onCenterInSky={() => {
                  setMobileInspectorOpen(false);
                  setViewMode('sky');
                  slewToObject(selectedObjectId, new Date(obsDateMsRef.current), 54);
                }}
                onFocusIn3D={(id) => {
                  setMobileInspectorOpen(false);
                  handleFocusIn3D(id);
                }}
                onViewInCosmicScale={(id) => {
                  setMobileInspectorOpen(false);
                  handleSelectCelestial(id, true);
                }}
                onJumpToTime={handleJumpToTime}
              />
            </div>
          </div>
        </div>
      )}

      {/* MODALS & WORKSPACES */}
      <DeferredWorkspace open={locationModalSlot !== null} lang={lang}>
        <LocationExplorerModal
          open={locationModalSlot !== null}
          editing={locationModalSlot ?? 'from'}
          lang={lang}
          fromPlace={fromPlace}
          currentPlace={locationModalSlot === 'to' ? toPlace : fromPlace}
          observationDate={observationDate}
          mapStore={mapStore}
          observerWorldId={observerWorldId}
          onSelectOffWorld={viewMode === 'scale' ? undefined : handleSelectObserverWorld}
          onSelect={handleSelectPlace}
          onClose={() => setLocationModalSlot(null)}
        />
      </DeferredWorkspace>

      <DeferredWorkspace open={catalogOpen} lang={lang}>
        <CelestialExplorerModal
          open={catalogOpen}
          lang={lang}
          observer={observer}
          observationDate={observationDate}
          selectedObjectId={selectedObjectId}
          onSelectObject={handleSelectCelestial}
          onClose={() => setCatalogOpen(false)}
        />
      </DeferredWorkspace>

      <DeferredWorkspace open={exploreTab !== null} lang={lang}>
        <ExploreHubModal
          open={exploreTab !== null}
          initialTab={exploreTab ?? 'planner'}
          lang={lang}
          observer={observer}
          observationDate={observationDate}
          onSelectObject={(id, open3D) => {
            if (open3D) handleFocusIn3D(id);
            else handleSelectCelestial(id, false);
          }}
          onJumpToEvent={(d, focusId, open3D) => handleJumpEpoch(d, focusId, open3D ?? false)}
          onSelectWorld={(wId) => handleSelectObserverWorld(wId)}
          onStartTour={handleStartTour}
          onClose={() => setExploreTab(null)}
        />
      </DeferredWorkspace>

      <DeferredWorkspace open={commandPaletteOpen} lang={lang}>
        <CommandPalette
          open={commandPaletteOpen}
          lang={lang}
          onClose={() => setCommandPaletteOpen(false)}
          onSelectObject={(id, open3D) => {
            if (open3D) handleFocusIn3D(id);
            else handleSelectCelestial(id, false);
          }}
          onSelectWorldSite={(wId, site) => handleSelectObserverWorld(wId, site)}
          onSelectCity={(place) => {
            setObserverWorldId('earth');
            setObserverSite(null);
            pushRecentPlace(place);
            setFromPlace(place);
            const date = new Date(obsDateMsRef.current);
            const target = selectedObjectId === 'earth' ? pickInitialTargetId(place.lat, place.lon, date) : selectedObjectId;
            setSelectedObjectId(target);
            slewToObject(target, date, 68, createObservationSite('earth', null, place, null));
          }}
          onOpenExploreTab={(tab) => setExploreTab(tab)}
          onStartTour={handleStartTour}
          onSwitchView={(mode) => setViewMode(mode)}
          onOpenLocations={() => setLocationModalSlot('from')}
          onOpenAtlas={() => setCatalogOpen(true)}
          onToggleRedVision={() => setRedVisionMode((r) => !r)}
        />
      </DeferredWorkspace>

      <DeferredWorkspace open={captureOpen} lang={lang}>
        <PostcardModal
          open={captureOpen}
          mode={viewMode}
          solar3DSnapshotUrl={solar3DCaptureUrl}
          globeCenter={captureGlobeCenter}
          from={displaySite.place}
          to={toPlace}
          fromWeather={displaySite.weather}
          observerWorldId={displaySite.worldId}
          toWeather={toWeather}
          observationDate={observationDate}
          altitudeKm={altitudeKm}
          fitAltitudeKm={fitAltitudeKm}
          distanceKm={distanceKm}
          mapMode={mapMode}
          lang={lang}
          mapStore={mapStore}
          viewAzDeg={skyTelemetry.az}
          viewAltDeg={skyTelemetry.alt}
          fovDeg={skyTelemetry.fov}
          layers={layers}
          selectedSnapshot={selectedSnapshot}
          onClose={() => setCaptureOpen(false)}
        />
      </DeferredWorkspace>

      <DeferredWorkspace open={aboutOpen} lang={lang}>
        <AboutModal open={aboutOpen} lang={lang} onClose={() => setAboutOpen(false)} />
      </DeferredWorkspace>
    </div>
  );
}
