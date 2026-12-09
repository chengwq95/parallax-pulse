import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Compass,
  Crosshair,
  Globe,
  Layers,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Mountain,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Sunrise,
  Sunset,
  X,
} from 'lucide-react';
import {
  celestialTargetDistanceKm,
  destinationPoint,
  formatDistance,
  wrapLon,
} from '../lib/astronomy';
import {
  DARK_SKY_OBSERVATORIES,
  DARK_SKY_PLACES,
  type DarkSkyPlace,
  type EclipseOverlayData,
  type ObservatorySite,
  assessSkyDarkness,
} from '../lib/geoAstronomy';
import { COPY, type Lang } from '../lib/i18n';
import {
  OBSERVER_WORLDS,
  OFFWORLD_SITE_PRESETS,
  type ObserverSitePreset,
  type ObserverWorldId,
} from '../lib/offWorldObserver';
import { computeTwilightSchedule } from '../lib/orbitalMechanics';
import {
  CELESTIAL_TARGETS,
  celestialToPlace,
  coordinatePlace,
  fetchLocationElevationAndTimezone,
  formatTimeInZone,
  formatUtcOffsetLabel,
  getEffectiveUtcOffsetMinutes,
  getLocalObservationDay,
  loadFavoritePlaces,
  loadRecentPlaces,
  parseCoordinateQuery,
  placeDisplayName,
  placeKey,
  reverseGeocodePlace,
  saveFavoritePlaces,
  searchBuiltInCities,
  searchWorldwidePlaces,
  type PlacePoint,
} from '../lib/places';
import type { WorldMapStore } from '../lib/worldMap';
import {
  PrecisionWorldMap,
  type AstroMapOverlayOptions,
  type PrecisionMapStyle,
  type PrecisionWorldMapHandle,
} from './PrecisionWorldMap';

interface LocationExplorerModalProps {
  open: boolean;
  editing: 'from' | 'to';
  lang: Lang;
  fromPlace: PlacePoint;
  currentPlace: PlacePoint;
  observationDate: Date;
  mapStore: WorldMapStore;
  observerWorldId?: ObserverWorldId;
  onSelectOffWorld?: (worldId: ObserverWorldId, site: ObserverSitePreset) => void;
  onSelect: (place: PlacePoint, metadata?: Promise<PlacePoint>) => void;
  onClose: () => void;
}

type RailTab = 'details' | 'saved' | 'darksky' | 'worlds' | 'targets';

const MAP_STYLES: Array<{ id: PrecisionMapStyle; en: string; zh: string }> = [
  { id: 'dark', en: 'Dark', zh: '暗夜地图' },
  { id: 'satellite', en: 'Satellite', zh: '卫星影像' },
  { id: 'hybrid', en: 'Hybrid', zh: '混合影像' },
  { id: 'light', en: 'Light', zh: '浅色地图' },
  { id: 'terrain', en: 'Terrain', zh: '地形等高' },
  { id: 'night', en: 'Astro Night', zh: '天文夜光' },
];

const DEFAULT_OVERLAYS: AstroMapOverlayOptions = {
  terminator: true,
  civilTwilight: true,
  nauticalTwilight: true,
  astroTwilight: true,
  lightPollution: false,
  observatories: true,
  darkSkyPlaces: true,
  eclipses: false,
  subsolarSublunar: true,
  graticule: true,
};

function formatClockFromDate(d: Date | null, place: PlacePoint): string {
  if (!d) return '—';
  return formatTimeInZone(d, place, null, false);
}

function smartZoomForPlace(place: PlacePoint): number {
  const cat = (place.placeCategory || '').toLowerCase();
  if (cat === 'country') return 5;
  if (cat === 'state' || cat === 'region' || cat === 'province') return 7;
  if (cat === 'city' || cat === 'municipality') return 11;
  if (cat === 'town' || cat === 'suburb' || cat === 'county') return 12;
  if (cat === 'village' || cat === 'hamlet' || cat === 'peak' || cat === 'mountain' || cat === 'observatory' || cat === 'dark_sky') return 13;
  if (cat === 'neighbourhood' || cat === 'road' || cat === 'street' || cat === 'residential') return 16;
  if (cat === 'building' || cat === 'house' || cat === 'landmark' || cat === 'tourism' || cat === 'amenity') return 17;
  if (cat === 'ocean') return 5;
  return 12;
}

export function LocationExplorerModal({
  open,
  editing,
  lang,
  fromPlace,
  currentPlace,
  observationDate,
  observerWorldId = 'earth',
  onSelectOffWorld,
  onSelect,
  onClose,
}: LocationExplorerModalProps) {
  const t = COPY[lang];
  const mapHandleRef = useRef<PrecisionWorldMapHandle>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lookupRef = useRef<{ controller: AbortController; result: Promise<PlacePoint> } | null>(null);
  const geolocationRequestRef = useRef(0);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [railTab, setRailTab] = useState<RailTab>('details');
  const [mapStyle, setMapStyle] = useState<PrecisionMapStyle>('dark');
  const [overlays, setOverlays] = useState<AstroMapOverlayOptions>(DEFAULT_OVERLAYS);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [layersMenuOpen, setLayersMenuOpen] = useState(false);

  // Active pin & resolved location state
  const initEarthPlace: PlacePoint =
    currentPlace.kind === 'earth' ? currentPlace : fromPlace;
  const [activePlace, setActivePlace] = useState<PlacePoint>(initEarthPlace);
  const pinCoord = activePlace;
  const [resolvingPin, setResolvingPin] = useState(false);
  const [hoverCoord, setHoverCoord] = useState<{ lat: number; lon: number } | null>(null);
  const [mapZoom, setMapZoom] = useState(4);
  const [eclipseData, setEclipseData] = useState<EclipseOverlayData | null>(null);

  // Inline custom 6-decimal coordinate editor
  const [editingCoords, setEditingCoords] = useState(false);
  const [coordLatInput, setCoordLatInput] = useState(initEarthPlace.lat.toFixed(6));
  const [coordLonInput, setCoordLonInput] = useState(initEarthPlace.lon.toFixed(6));
  const [coordLabelInput, setCoordLabelInput] = useState('');
  const [coordErr, setCoordErr] = useState<string | null>(null);

  // Global search & autocomplete state
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [remoteResults, setRemoteResults] = useState<PlacePoint[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);

  // Geolocation state
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Favorites & Recents
  const [favorites, setFavorites] = useState<PlacePoint[]>(() => loadFavoritePlaces());
  const [recents, setRecents] = useState<PlacePoint[]>(() => loadRecentPlaces());

  const showPin = useCallback((place: PlacePoint) => {
    geolocationRequestRef.current++;
    setLocating(false);
    setActivePlace(place);
    setCoordLatInput(place.lat.toFixed(6));
    setCoordLonInput(place.lon.toFixed(6));
  }, []);

  const cancelPinLookup = useCallback(() => {
    lookupRef.current?.controller.abort();
    lookupRef.current = null;
  }, []);

  const enrichPinMetadata = useCallback((place: PlacePoint, reverse: boolean) => {
    cancelPinLookup();
    const controller = new AbortController();
    setResolvingPin(true);

    const result = Promise.all([
      reverse ? reverseGeocodePlace(place.lat, place.lon, lang, place.source, controller.signal) : null,
      fetchLocationElevationAndTimezone(place.lat, place.lon, controller.signal),
    ]).then(([address, metadata]) => ({
      ...place,
      ...address,
      tz: place.tz ?? metadata.tz,
      utcOffsetSeconds: place.utcOffsetSeconds ?? metadata.utcOffsetSeconds,
      elevationM: place.elevationM ?? metadata.elevationM,
      elevationSource: typeof place.elevationM === 'number' ? place.elevationSource : metadata.elevationSource,
    })).catch(() => place);

    lookupRef.current = { controller, result };
    void result.then((resolved) => {
      if (lookupRef.current?.result !== result) return;
      lookupRef.current = null;
      setActivePlace(resolved);
      setResolvingPin(false);
    });
  }, [cancelPinLookup, lang]);

  // Sync state when modal opens
  useEffect(() => {
    if (!open) return;
    const base = currentPlace.kind === 'earth' ? currentPlace : fromPlace;
    setFavorites(loadFavoritePlaces());
    setRecents(loadRecentPlaces());
    setQuery('');
    setSearchOpen(false);
    setRemoteResults([]);
    setSearchError(false);
    setGeoError(null);
    setEditingCoords(false);
    setCoordErr(null);
    setRailTab('details');
    showPin(base);
    setLocating(false);
    setResolvingPin(false);

    // Fetch DEM elevation + timezone if missing on currentPlace
    if (typeof base.elevationM !== 'number' || !base.tz) {
      enrichPinMetadata(base, false);
    }

    const tmr = window.setTimeout(() => {
      mapHandleRef.current?.invalidateSize();
      mapHandleRef.current?.flyToCoord(base.lat, base.lon, 6);
    }, 120);
    return () => {
      window.clearTimeout(tmr);
      geolocationRequestRef.current++;
      cancelPinLookup();
    };
  }, [open, editing, cancelPinLookup, showPin]);

  // Reflow Leaflet cleanly on fullscreen toggle
  useEffect(() => {
    if (!open) return;
    const tmr = window.setTimeout(() => {
      mapHandleRef.current?.invalidateSize();
    }, 80);
    return () => window.clearTimeout(tmr);
  }, [isFullscreen, open]);

  // Escape closes popovers / fullscreen / modal
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (searchOpen) setSearchOpen(false);
        else if (styleMenuOpen || layersMenuOpen) {
          setStyleMenuOpen(false);
          setLayersMenuOpen(false);
        } else if (isFullscreen) setIsFullscreen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, searchOpen, styleMenuOpen, layersMenuOpen, isFullscreen, onClose]);

  // Debounced worldwide autocomplete via Photon
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2 || parseCoordinateQuery(trimmed)) {
      setRemoteResults([]);
      setSearching(false);
      setSearchError(false);
      return;
    }

    setSearching(true);
    setRemoteResults([]);
    setSearchError(false);
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const remote = await searchWorldwidePlaces(trimmed, lang, ctrl.signal);
        if (!ctrl.signal.aborted) setRemoteResults(remote);
      } catch {
        if (!ctrl.signal.aborted) setSearchError(true);
      } finally {
        if (!ctrl.signal.aborted) setSearching(false);
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, query, lang]);

  // Instant local suggestions: parsed coordinates + Observatories + IDA Dark Sky + Built-in cities
  const parsedCoordMatch = useMemo(() => parseCoordinateQuery(query), [query]);

  const combinedSuggestions = useMemo(() => {
    const trimmed = query.trim();
    const qLower = trimmed.toLowerCase();
    const out: PlacePoint[] = [];
    const seen = new Set<string>();

    const pushUnique = (item: PlacePoint) => {
      const sig = `${item.nameEn.toLowerCase()}|${item.lat.toFixed(2)}|${item.lon.toFixed(2)}`;
      if (!seen.has(sig)) {
        seen.add(sig);
        out.push(item);
      }
    };

    if (parsedCoordMatch) {
      const { lat, lon } = parsedCoordMatch;
      const lbl = `${Math.abs(lat).toFixed(6)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(6)}°${lon >= 0 ? 'E' : 'W'}`;
      pushUnique({
        kind: 'earth',
        nameEn: lbl,
        nameZh: lbl,
        placeCategory: 'coordinates',
        lat,
        lon,
        source: 'custom',
      });
    }

    if (trimmed.length >= 2) {
      // Match world observatories
      for (const obs of DARK_SKY_OBSERVATORIES) {
        if (
          obs.nameEn.toLowerCase().includes(qLower) ||
          obs.nameZh.includes(trimmed) ||
          obs.countryEn.toLowerCase().includes(qLower)
        ) {
          pushUnique({
            kind: 'earth',
            nameEn: obs.nameEn,
            nameZh: obs.nameZh,
            countryEn: obs.countryEn,
            countryZh: obs.countryZh,
            lat: obs.lat,
            lon: obs.lon,
            elevationM: obs.elevationM,
            elevationSource: 'catalog',
            placeCategory: 'observatory',
            tz: obs.tz,
            source: 'search',
          });
        }
      }

      // Match International Dark Sky Places
      for (const ida of DARK_SKY_PLACES) {
        if (
          ida.nameEn.toLowerCase().includes(qLower) ||
          ida.nameZh.includes(trimmed) ||
          ida.countryEn.toLowerCase().includes(qLower)
        ) {
          pushUnique({
            kind: 'earth',
            nameEn: ida.nameEn,
            nameZh: ida.nameZh,
            countryEn: ida.countryEn,
            countryZh: ida.countryZh,
            lat: ida.lat,
            lon: ida.lon,
            elevationM: ida.elevationM,
            elevationSource: 'catalog',
            placeCategory: 'dark_sky',
            tz: ida.tz,
            source: 'search',
          });
        }
      }

      // Remote worldwide geocoding (streets, landmarks, villages, cities, mountains, countries)
      for (const r of remoteResults) {
        pushUnique(r);
      }

      // Instant built-in city matches as rapid fallback
      for (const c of searchBuiltInCities(trimmed).slice(0, 6)) {
        pushUnique(c);
      }
    }

    return out.slice(0, 14);
  }, [query, parsedCoordMatch, remoteResults]);

  const favKeys = useMemo(() => new Set(favorites.map(placeKey)), [favorites]);
  const isActiveFav = favKeys.has(placeKey(activePlace));

  const toggleFavorite = (place: PlacePoint) => {
    const key = placeKey(place);
    const next = favKeys.has(key)
      ? favorites.filter((p) => placeKey(p) !== key)
      : [place, ...favorites];
    setFavorites(next);
    saveFavoritePlaces(next);
  };

  // Focus & inspect any place on the map (automatically zooms to appropriate street/city/region scale)
  const focusPlaceOnMap = useCallback(
    (place: PlacePoint, skipReverse = true) => {
      setSearchOpen(false);
      setQuery('');
      setEditingCoords(false);
      setRailTab('details');
      showPin(place);

      if (place.bbox) {
        mapHandleRef.current?.fitBbox(place.bbox, place.lat, place.lon);
      } else {
        mapHandleRef.current?.flyToCoord(place.lat, place.lon, smartZoomForPlace(place));
      }

      enrichPinMetadata(place, !skipReverse);
    },
    [enrichPinMetadata, showPin]
  );

  const handleMapPinCommit = useCallback((lat: number, lon: number) => {
    const point = coordinatePlace(lat, lon);
    showPin(point);
    setRailTab('details');
    enrichPinMetadata(point, true);
  }, [enrichPinMetadata, showPin]);

  const handlePinDragLive = useCallback((lat: number, lon: number) => {
    cancelPinLookup();
    setResolvingPin(false);
    showPin(coordinatePlace(lat, lon));
  }, [cancelPinLookup, showPin]);

  const handleSelectObservatory = useCallback(
    (site: ObservatorySite) => {
      focusPlaceOnMap(
        {
          kind: 'earth',
          nameEn: site.nameEn,
          nameZh: site.nameZh,
          countryEn: site.countryEn,
          countryZh: site.countryZh,
          lat: site.lat,
          lon: site.lon,
          elevationM: site.elevationM,
          elevationSource: 'catalog',
          placeCategory: 'observatory',
          tz: site.tz,
          source: 'preset',
        },
        true
      );
    },
    [focusPlaceOnMap]
  );

  const handleSelectDarkSkyPlace = useCallback(
    (site: DarkSkyPlace) => {
      focusPlaceOnMap(
        {
          kind: 'earth',
          nameEn: site.nameEn,
          nameZh: site.nameZh,
          countryEn: site.countryEn,
          countryZh: site.countryZh,
          lat: site.lat,
          lon: site.lon,
          elevationM: site.elevationM,
          elevationSource: 'catalog',
          placeCategory: 'dark_sky',
          tz: site.tz,
          source: 'preset',
        },
        true
      );
    },
    [focusPlaceOnMap]
  );

  // Browser GPS geolocation with proper permission handling
  const handleGeolocate = () => {
    if (!navigator.geolocation) {
      setGeoError(t.locationUnavailable);
      return;
    }
    setLocating(true);
    setGeoError(null);
    const requestId = ++geolocationRequestRef.current;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (geolocationRequestRef.current !== requestId) return;
        setLocating(false);
        const { latitude, longitude } = coords;
        focusPlaceOnMap({
          ...coordinatePlace(latitude, longitude),
          nameEn: 'My Location',
          nameZh: '我的位置',
          source: 'gps',
        }, false);
      },
      (err) => {
        if (geolocationRequestRef.current !== requestId) return;
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? lang === 'zh'
              ? '定位权限已被拒绝。请在浏览器设置中允许定位，或直接点击地图选点。'
              : 'Location permission denied. Allow location access in browser settings or click anywhere on the map.'
            : t.locationDenied
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  // Apply custom 6-decimal coordinate form
  const handleApplyCustomCoords = (e: React.FormEvent) => {
    e.preventDefault();
    const lat = Number(coordLatInput);
    const lon = Number(coordLonInput);
    if (!coordLatInput.trim() || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      setCoordErr(lang === 'zh' ? '纬度必须在 -90° 至 +90° 之间。' : 'Latitude must be between -90° and +90°.');
      return;
    }
    if (!coordLonInput.trim() || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      setCoordErr(lang === 'zh' ? '经度必须在 -180° 至 +180° 之间。' : 'Longitude must be between -180° and +180°.');
      return;
    }
    setCoordErr(null);
    setEditingCoords(false);
    const wrapped = wrapLon(lon);
    const customLabel = coordLabelInput.trim();
    const fallback = `${Math.abs(lat).toFixed(6)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(wrapped).toFixed(6)}°${wrapped >= 0 ? 'E' : 'W'}`;
    const customPlace: PlacePoint = {
      kind: 'earth',
      nameEn: customLabel || fallback,
      nameZh: customLabel || fallback,
      placeCategory: 'coordinates',
      lat,
      lon: wrapped,
      source: 'custom',
    };
    showPin(customPlace);
    mapHandleRef.current?.flyToCoord(lat, wrapped, 13);
    enrichPinMetadata(customPlace, !customLabel);
  };

  // Compute live timezone, local clock, sunrise/sunset, civil/nautical/astronomical twilight & sky darkness for pinned location
  const utcOffsetMin = useMemo(
    () => getEffectiveUtcOffsetMinutes(activePlace, null, observationDate),
    [activePlace, observationDate]
  );

  const localTimeStr = useMemo(
    () => formatTimeInZone(observationDate, activePlace, null, true),
    [observationDate, activePlace]
  );

  const localDay = getLocalObservationDay(observationDate, activePlace, null);
  const twilight = useMemo(
    () => computeTwilightSchedule(pinCoord.lat, pinCoord.lon, localDay),
    [pinCoord.lat, pinCoord.lon, localDay.startMs, localDay.endMs]
  );

  const darkness = useMemo(
    () => assessSkyDarkness(pinCoord.lat, pinCoord.lon),
    [pinCoord.lat, pinCoord.lon]
  );

  if (!open) return null;

  const overlayToggles: Array<{
    key: keyof AstroMapOverlayOptions;
    en: string;
    zh: string;
    color: string;
    noteEn: string;
    noteZh: string;
  }> = [
    { key: 'terminator', en: 'Solar Day/Night Terminator', zh: '太阳昼夜晨昏线', color: '#FBBF24', noteEn: 'Calculated (astronomy-engine)', noteZh: '星历实时计算' },
    { key: 'civilTwilight', en: 'Civil Twilight (0° to −6°)', zh: '民用晨昏蒙影 (0° ~ −6°)', color: '#F59E0B', noteEn: 'Calculated solar depression', noteZh: '太阳俯角计算' },
    { key: 'nauticalTwilight', en: 'Nautical Twilight (−6° to −12°)', zh: '航海晨昏蒙影 (−6° ~ −12°)', color: '#3B82F6', noteEn: 'Calculated solar depression', noteZh: '太阳俯角计算' },
    { key: 'astroTwilight', en: 'Astro Twilight (−12° to −18°)', zh: '天文晨昏蒙影 (−12° ~ −18°)', color: '#6366F1', noteEn: 'Calculated astronomical night', noteZh: '天文暗夜边界' },
    { key: 'lightPollution', en: 'Light Pollution (NASA VIIRS)', zh: '全球光害夜光 (NASA VIIRS)', color: '#FDE047', noteEn: 'Measured satellite radiance', noteZh: 'NASA 卫星实测辐射' },
    { key: 'observatories', en: 'Dark-Sky Observatories', zh: '世界顶级天文台', color: '#F59E0B', noteEn: `${DARK_SKY_OBSERVATORIES.length} catalog sites`, noteZh: `${DARK_SKY_OBSERVATORIES.length} 座专业台址` },
    { key: 'darkSkyPlaces', en: 'International Dark Sky Places', zh: '国际暗夜保护区 (IDA)', color: '#34D399', noteEn: `${DARK_SKY_PLACES.length} certified sites`, noteZh: `${DARK_SKY_PLACES.length} 处认证保护区` },
    { key: 'eclipses', en: 'Solar & Lunar Eclipse Visibility', zh: '日食 / 月食可见区', color: '#EF4444', noteEn: 'Active or next global eclipse', noteZh: '当前或最近全球食相' },
    { key: 'subsolarSublunar', en: 'Subsolar & Sublunar Points', zh: '太阳直射点与月球天顶点', color: '#E2E8F0', noteEn: 'Exact zenith coordinates', noteZh: '实时天顶经纬度' },
    { key: 'graticule', en: 'Lat / Lon Gridlines', zh: '自适应经纬网格', color: '#0A84FF', noteEn: 'Adaptive zoom graticule', noteZh: '随缩放精度自适应' },
  ];

  const renderSavedRow = (item: PlacePoint, idx: number) => {
    const key = placeKey(item);
    const isFav = favKeys.has(key);
    return (
      <div
        key={`${key}-${idx}`}
        className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#1C1C1E] px-3 py-2 transition-colors hover:border-white/[0.16] hover:bg-[#3A3A3C]"
      >
        <button
          type="button"
          onClick={() => focusPlaceOnMap(item, true)}
          className="min-w-0 flex-1 text-left"
        >
          <div className="truncate text-xs font-medium text-starlight">
            {placeDisplayName(item, lang)}
          </div>
          <div className="mt-0.5 truncate font-mono text-[10px] text-starlight-dim tabular-nums">
            {item.countryEn ? `${lang === 'zh' ? item.countryZh || item.countryEn : item.countryEn} · ` : ''}
            {item.lat.toFixed(4)}°, {item.lon.toFixed(4)}°
          </div>
        </button>
        <button
          type="button"
          onClick={() => toggleFavorite(item)}
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors ${
            isFav ? 'text-[#FF9F0A] hover:bg-[#FF9F0A]/10' : 'text-starlight-dim hover:text-starlight'
          }`}
          aria-label={isFav ? 'Remove favourite' : 'Add favourite'}
        >
          <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-[#FF9F0A]' : ''}`} />
        </button>
      </div>
    );
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-md ${
        isFullscreen ? 'p-0' : 'p-0 sm:p-4 lg:p-6'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={editing === 'from' ? 'Select observer location' : 'Select distant target'}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isFullscreen) onClose();
      }}
    >
      <div
        className={`flex flex-col overflow-hidden border border-white/[0.1] bg-[#2C2C2E] text-starlight shadow-2xl transition-all duration-200 ${
          isFullscreen
            ? 'h-[100dvh] w-screen rounded-none border-0'
            : 'h-[100dvh] w-full max-w-[1320px] rounded-none sm:h-[88dvh] sm:rounded-[22px]'
        }`}
      >
        {/* Top Compact Instrument Header */}
        <div className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] bg-[#2C2C2E] px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            <Globe className="h-4 w-4 shrink-0 text-[#409CFF]" />
            <div className="min-w-0">
              <h2 className="truncate font-display text-sm font-semibold tracking-tight text-starlight sm:text-[15px]">
                {editing === 'from'
                  ? lang === 'zh'
                    ? '高精度全球观测选点器'
                    : 'Precision Global Location Selector'
                  : lang === 'zh'
                  ? '远方目标与天体选择器'
                  : 'Distant Location & Target Selector'}
              </h2>
            </div>
            <span className="hidden text-xs text-starlight-dim md:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden truncate font-mono text-[11px] text-starlight-muted md:inline tabular-nums">
              {lang === 'zh'
                ? '支持街区缩放、拖动精调、全球地名检索与天文图层'
                : 'Street-level zoom · draggable pin · worldwide search · live astronomy overlays'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1C1C1E] px-2.5 text-xs font-medium text-starlight-muted transition-colors hover:text-starlight whitespace-nowrap"
              title={isFullscreen ? 'Exit fullscreen map' : 'Expand fullscreen map'}
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">
                {isFullscreen
                  ? lang === 'zh'
                    ? '退出全屏'
                    : 'Exit Fullscreen'
                  : lang === 'zh'
                  ? '全屏地图'
                  : 'Fullscreen'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-starlight-muted transition-colors hover:bg-white/[0.06] hover:text-starlight"
              aria-label={t.close}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Main Split Workspace: Dominant Interactive Map Viewport + Precision Location Info Rail */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          {/* LEFT / DOMINANT: GENUINE INTERACTIVE GEOSPATIAL MAP VIEWPORT */}
          <div className="relative min-h-[14rem] flex-1 basis-1/2 overflow-hidden bg-[#2C2C2E] lg:min-h-0 lg:basis-auto">
            <PrecisionWorldMap
              ref={mapHandleRef}
              lang={lang}
              pinCoord={pinCoord}
              mapStyle={mapStyle}
              overlays={overlays}
              observationDate={observationDate}
              onPinCommit={handleMapPinCommit}
              onPinDragLive={handlePinDragLive}
              onSelectObservatory={handleSelectObservatory}
              onSelectDarkSkyPlace={handleSelectDarkSkyPlace}
              onHoverCoord={setHoverCoord}
              onZoomChange={setMapZoom}
              onEclipseData={setEclipseData}
            />

            {/* FLOATING TOP-LEFT: PROMINENT GLOBAL SEARCH & AUTOCOMPLETE BAR */}
            <div className="pointer-events-none absolute left-3 right-14 top-3 z-[500] max-w-md sm:left-4 sm:top-4">
              <div className="pointer-events-auto relative">
                <div className="flex items-center rounded-xl border border-white/[0.14] glass shadow-xl focus-within:border-[#0A84FF]/70">
                  <Search className="ml-3.5 h-4 w-4 shrink-0 text-starlight-dim" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onFocus={() => setSearchOpen(true)}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSearchOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && combinedSuggestions.length > 0) {
                        e.preventDefault();
                        focusPlaceOnMap(
                          combinedSuggestions[0],
                          combinedSuggestions[0].placeCategory !== 'coordinates'
                        );
                      }
                    }}
                    placeholder={
                      lang === 'zh'
                        ? '搜索全球任意地址、街道、城市、山峰、天文台或经纬度…'
                        : 'Search any address, street, landmark, city, observatory, or lat, lon…'
                    }
                    className="h-10 w-full bg-transparent px-2.5 text-xs text-starlight placeholder:text-starlight-dim focus:outline-none sm:text-[13px]"
                    autoComplete="off"
                  />
                  {query.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setRemoteResults([]);
                        searchInputRef.current?.focus();
                      }}
                      className="mr-2 flex h-6 w-6 items-center justify-center rounded-md text-starlight-dim hover:bg-white/[0.08] hover:text-starlight"
                      aria-label="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Real-time Autocomplete Suggestions Dropdown */}
                {searchOpen && (query.trim().length >= 2 || recents.length > 0 || favorites.length > 0) && (
                  <div className="mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-white/[0.1] glass py-1.5 shadow-2xl">
                    {query.trim().length < 2 ? (
                      <div className="space-y-1 px-2 py-1">
                        {favorites.length > 0 && (
                          <>
                            <div className="px-2 py-1 text-[10px] font-medium text-[#FF9F0A]">
                              {lang === 'zh' ? '收藏地点' : 'Favourites'}
                            </div>
                            {favorites.slice(0, 3).map((item, idx) => (
                              <button
                                key={`qf-${idx}`}
                                type="button"
                                onClick={() => focusPlaceOnMap(item, true)}
                                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-white/[0.06]"
                              >
                                <span className="truncate font-medium text-starlight">
                                  {placeDisplayName(item, lang)}
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-starlight-dim tabular-nums">
                                  {item.lat.toFixed(3)}°, {item.lon.toFixed(3)}°
                                </span>
                              </button>
                            ))}
                          </>
                        )}
                        {recents.length > 0 && (
                          <>
                            <div className="px-2 py-1 text-[10px] font-medium text-starlight-muted">
                              {lang === 'zh' ? '最近访问' : 'Recent locations'}
                            </div>
                            {recents.slice(0, 4).map((item, idx) => (
                              <button
                                key={`qr-${idx}`}
                                type="button"
                                onClick={() => focusPlaceOnMap(item, true)}
                                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-white/[0.06]"
                              >
                                <span className="truncate text-starlight">
                                  {placeDisplayName(item, lang)}
                                </span>
                                <span className="shrink-0 font-mono text-[10px] text-starlight-dim tabular-nums">
                                  {item.lat.toFixed(3)}°, {item.lon.toFixed(3)}°
                                </span>
                              </button>
                            ))}
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="px-1.5">
                        {searching && (
                          <div className="px-2.5 py-2 text-[11px] text-[#409CFF]">
                            {lang === 'zh' ? '正在检索全球地理数据库…' : 'Searching global geocoder…'}
                          </div>
                        )}
                        {searchError && combinedSuggestions.length === 0 && (
                          <div className="px-2.5 py-2 text-[11px] text-[#FF9F0A]">
                            {lang === 'zh'
                              ? '在线地理检索暂时受限，可直接输入经纬度或点击地图选点。'
                              : 'Online geocoder temporarily unavailable. Enter coordinates or click the map.'}
                          </div>
                        )}
                        {!searching && combinedSuggestions.length === 0 && !searchError && (
                          <div className="px-2.5 py-3 text-center text-xs text-starlight-muted">
                            {t.noResults}
                          </div>
                        )}
                        {combinedSuggestions.map((item, idx) => (
                          <button
                            key={`sg-${placeKey(item)}-${idx}`}
                            type="button"
                            onClick={() =>
                              focusPlaceOnMap(item, item.placeCategory !== 'coordinates')
                            }
                            className="flex w-full items-start justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-medium text-starlight">
                                {placeDisplayName(item, lang)}
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-starlight-dim">
                                {[
                                  item.adminRegion,
                                  lang === 'zh' ? item.countryZh || item.countryEn : item.countryEn,
                                  item.placeCategory,
                                ]
                                  .filter(Boolean)
                                  .join(' · ') ||
                                  (lang === 'zh' ? '地理坐标点' : 'Geographic point')}
                              </div>
                            </div>
                            <span className="shrink-0 font-mono text-[10px] text-starlight-muted tabular-nums">
                              {item.lat.toFixed(4)}°, {item.lon.toFixed(4)}°
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {geoError && (
                <div className="pointer-events-auto mt-2 rounded-lg border border-[#FF9F0A]/30 glass px-3 py-2 text-[11px] text-[#FF9F0A]">
                  {geoError}
                </div>
              )}
            </div>

            {/* FLOATING TOP-RIGHT: ZOOM, RECENTER, RESET & GPS NAVIGATION STACK */}
            <div className="absolute right-3 top-3 z-[490] flex flex-col gap-1.5 sm:right-4 sm:top-4">
              <div className="flex flex-col overflow-hidden rounded-xl border border-white/[0.1] glass shadow-lg">
                <button
                  type="button"
                  onClick={() => mapHandleRef.current?.zoomIn()}
                  className="flex h-9 w-9 items-center justify-center border-b border-white/[0.08] text-starlight-muted transition-colors hover:bg-white/[0.06] hover:text-starlight"
                  title={lang === 'zh' ? '放大地图' : 'Zoom in'}
                  aria-label="Zoom in"
                >
                  <Plus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => mapHandleRef.current?.zoomOut()}
                  className="flex h-9 w-9 items-center justify-center text-starlight-muted transition-colors hover:bg-white/[0.06] hover:text-starlight"
                  title={lang === 'zh' ? '缩小地图' : 'Zoom out'}
                  aria-label="Zoom out"
                >
                  <Minus className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col overflow-hidden rounded-xl border border-white/[0.1] glass shadow-lg">
                <button
                  type="button"
                  onClick={handleGeolocate}
                  disabled={locating}
                  className="flex h-9 w-9 items-center justify-center border-b border-white/[0.08] text-[#409CFF] transition-colors hover:bg-[#0A84FF]/15 disabled:opacity-50"
                  title={t.useMyLocation}
                  aria-label={t.useMyLocation}
                >
                  <LocateFixed className={`h-4 w-4 ${locating ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() => mapHandleRef.current?.recenterOnPin()}
                  className="flex h-9 w-9 items-center justify-center border-b border-white/[0.08] text-starlight-muted transition-colors hover:bg-white/[0.06] hover:text-starlight"
                  title={lang === 'zh' ? '居中至当前选点' : 'Recenter on pin'}
                  aria-label="Recenter on pin"
                >
                  <Crosshair className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => mapHandleRef.current?.resetGlobalView()}
                  className="flex h-9 w-9 items-center justify-center text-starlight-muted transition-colors hover:bg-white/[0.06] hover:text-starlight"
                  title={lang === 'zh' ? '重置全球视角' : 'Reset global view'}
                  aria-label="Reset global view"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* FLOATING BOTTOM-LEFT: MAP STYLE & ASTRONOMY LAYERS CONTROLS */}
            <div className="pointer-events-none absolute bottom-9 left-3 top-16 z-[490] flex flex-col items-start justify-end gap-2 sm:bottom-10 sm:left-4 sm:top-[4.5rem] [&>*]:pointer-events-auto">
              {/* Map Style Popover */}
              {styleMenuOpen && (
                <div className="min-h-0 w-60 overflow-y-auto overscroll-contain rounded-xl border border-white/[0.1] glass p-2.5 shadow-2xl">
                  <div className="mb-2 flex items-center justify-between px-1">
                    <span className="text-[11px] font-semibold text-starlight">
                      {lang === 'zh' ? '地图底图风格' : 'Base Map Style'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStyleMenuOpen(false)}
                      className="text-starlight-dim hover:text-starlight"
                      aria-label="Close styles"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {MAP_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setMapStyle(st.id)}
                        className={`rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors whitespace-nowrap ${
                          mapStyle === st.id
                            ? 'border-[#0A84FF]/60 bg-[#0A84FF]/15 text-[#409CFF]'
                            : 'border-white/[0.06] bg-[#1C1C1E] text-starlight-muted hover:border-white/[0.14] hover:text-starlight'
                        }`}
                      >
                        {lang === 'zh' ? st.zh : st.en}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Astronomy Overlays Popover */}
              {layersMenuOpen && (
                <div className="min-h-0 w-72 max-w-[calc(100vw-5rem)] overflow-y-auto overscroll-contain rounded-xl border border-white/[0.1] glass p-3 shadow-2xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-starlight">
                      {lang === 'zh' ? '天文观测图层（随模拟时间联动）' : 'Astronomy Map Layers (Time-Synced)'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLayersMenuOpen(false)}
                      className="text-starlight-dim hover:text-starlight"
                      aria-label="Close astronomy layers"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {overlayToggles.map((item) => {
                      const active = overlays[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() =>
                            setOverlays((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                          }
                          aria-pressed={active}
                          className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-white/[0.06]"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: item.color, opacity: active ? 1 : 0.35 }}
                              />
                              <span
                                className={`truncate text-[11px] font-medium ${
                                  active ? 'text-starlight' : 'text-starlight-muted'
                                }`}
                              >
                                {lang === 'zh' ? item.zh : item.en}
                              </span>
                            </div>
                            <div className="pl-4 text-[10px] text-starlight-dim">
                              {lang === 'zh' ? item.noteZh : item.noteEn}
                            </div>
                          </div>
                          <span
                            aria-hidden="true"
                            className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors ${
                              active ? 'bg-[#30D158]' : 'bg-[#787880]/[0.36]'
                            }`}
                          >
                            <span
                              className={`absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.3)] transition-[left] ${
                                active ? 'left-[18px]' : 'left-[2px]'
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {overlays.eclipses && eclipseData && (
                    <div className="mt-2.5 border-t border-white/[0.08] pt-2 font-mono text-[10px] text-starlight-muted space-y-1">
                      {eclipseData.solar && (
                        <div>
                          <span className="text-[#FFD60A]">Solar ({eclipseData.solar.kind}): </span>
                          <span>
                            {eclipseData.solar.peakDate.toISOString().slice(0, 16).replace('T', ' ')} UTC
                            {eclipseData.solar.isActiveAtSimTime ? ' · Active' : ' · Next'}
                          </span>
                        </div>
                      )}
                      {eclipseData.lunar && (
                        <div>
                          <span className="text-[#FF453A]">Lunar ({eclipseData.lunar.kind}): </span>
                          <span>
                            {eclipseData.lunar.peakDate.toISOString().slice(0, 16).replace('T', ' ')} UTC
                            {eclipseData.lunar.isActiveAtSimTime ? ' · Active' : ' · Next'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Compact Bottom-Left Floating Pill-Free Action Buttons */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setStyleMenuOpen((v) => !v);
                    setLayersMenuOpen(false);
                  }}
                  className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium shadow-lg transition-colors whitespace-nowrap ${
                    styleMenuOpen
                      ? 'border-[#0A84FF]/60 bg-[#1C1C1E] text-[#409CFF]'
                      : 'border-white/[0.1] glass text-starlight hover:border-white/[0.22]'
                  }`}
                >
                  <MapIcon className="h-3.5 w-3.5 text-[#409CFF]" />
                  <span>
                    {lang === 'zh'
                      ? MAP_STYLES.find((s) => s.id === mapStyle)?.zh
                      : MAP_STYLES.find((s) => s.id === mapStyle)?.en}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLayersMenuOpen((v) => !v);
                    setStyleMenuOpen(false);
                  }}
                  className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium shadow-lg transition-colors whitespace-nowrap ${
                    layersMenuOpen
                      ? 'border-[#0A84FF]/60 bg-[#1C1C1E] text-[#409CFF]'
                      : 'border-white/[0.1] glass text-starlight hover:border-white/[0.22]'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5 text-[#FF9F0A]" />
                  <span>{lang === 'zh' ? '天文图层' : 'Astro Layers'}</span>
                </button>
              </div>
            </div>

            {/* FLOATING BOTTOM-CENTER: LIVE CURSOR COORDINATES & ZOOM TELEMETRY */}
            <div className="pointer-events-none absolute bottom-2 left-1/2 z-[480] hidden -translate-x-1/2 rounded-lg border border-white/[0.1] glass px-3 py-1 font-mono text-[10px] text-starlight-muted tabular-nums sm:block">
              {hoverCoord ? (
                <>
                  {Math.abs(hoverCoord.lat).toFixed(6)}°{hoverCoord.lat >= 0 ? 'N' : 'S'},{' '}
                  {Math.abs(hoverCoord.lon).toFixed(6)}°{hoverCoord.lon >= 0 ? 'E' : 'W'}
                  {' · '}
                </>
              ) : null}
              Zoom {mapZoom.toFixed(1)}
            </div>
          </div>

          {/* RIGHT RAIL: REFINED PRECISION LOCATION INFORMATION & QUICK ACCESS PANEL */}
          <aside className="flex min-h-0 w-full flex-1 basis-1/2 flex-col border-t border-white/[0.08] bg-[#2C2C2E] lg:max-h-none lg:w-[388px] lg:flex-none lg:basis-auto lg:border-l lg:border-t-0">
            {/* Rail Navigation Tabs */}
            <div className="flex shrink-0 items-center gap-1 border-b border-white/[0.08] px-3 py-2">
              {(
                [
                  { id: 'details', en: 'Earth', zh: '地球点位' },
                  { id: 'darksky', en: 'Dark Sky', zh: '暗夜台址' },
                  ...(editing === 'from' && onSelectOffWorld
                    ? [{ id: 'worlds' as const, en: 'Other Worlds', zh: '异星站点' }]
                    : []),
                  { id: 'saved', en: `Saved (${favorites.length})`, zh: `收藏 (${favorites.length})` },
                  ...(editing === 'to'
                    ? [{ id: 'targets' as const, en: 'Celestial', zh: '天体目标' }]
                    : []),
                ] as Array<{ id: RailTab; en: string; zh: string }>
              ).map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setRailTab(tabItem.id)}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    railTab === tabItem.id
                      ? 'bg-[#3A3A3C] text-[#409CFF]'
                      : 'text-starlight-muted hover:text-starlight'
                  }`}
                >
                  {lang === 'zh' ? tabItem.zh : tabItem.en}
                </button>
              ))}
            </div>

            {/* RAIL TAB 1: SELECTED LOCATION TELEMETRY & CONFIRMATION */}
            {railTab === 'details' && (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                  {/* Location Header */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs text-[#409CFF]">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate font-mono text-[10px]">
                          {resolvingPin
                            ? lang === 'zh'
                              ? '正在解析地理与高程数据…'
                              : 'Resolving place & DEM elevation…'
                            : activePlace.placeCategory
                            ? activePlace.placeCategory.replace(/_/g, ' ')
                            : lang === 'zh'
                            ? '已选定观测点'
                            : 'Selected Observation Point'}
                        </span>
                      </div>
                      <h3 className="mt-1 font-display text-base font-semibold leading-snug text-starlight">
                        {placeDisplayName(activePlace, lang)}
                      </h3>
                      <div className="mt-0.5 text-xs text-starlight-muted">
                        {[
                          activePlace.adminRegion,
                          lang === 'zh'
                            ? activePlace.countryZh || activePlace.countryEn
                            : activePlace.countryEn,
                        ]
                          .filter(Boolean)
                          .join(' · ') ||
                          (lang === 'zh' ? '全球地理坐标（可拖动图钉微调）' : 'Global coordinates · Drag pin to fine-tune')}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleFavorite(activePlace)}
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                        isActiveFav
                          ? 'border-[#FF9F0A]/40 bg-[#FF9F0A]/10 text-[#FF9F0A]'
                          : 'border-white/[0.08] bg-[#1C1C1E] text-starlight-muted hover:text-starlight'
                      }`}
                      title={isActiveFav ? 'Remove from favourites' : 'Save to favourites'}
                      aria-label={isActiveFav ? 'Remove from favourites' : 'Save to favourites'}
                    >
                      <Star className={`h-4 w-4 ${isActiveFav ? 'fill-[#FF9F0A]' : ''}`} />
                    </button>
                  </div>

                  {/* 6-Decimal Coordinates Block + Inline Edit */}
                  <div className="border-t border-white/[0.08] pt-3.5">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-medium text-starlight-muted">
                        {lang === 'zh' ? '精确经纬度（6 位小数）' : 'Precision Coordinates (6 decimals)'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCoords((v) => !v);
                          setCoordErr(null);
                          setCoordLatInput(pinCoord.lat.toFixed(6));
                          setCoordLonInput(pinCoord.lon.toFixed(6));
                        }}
                        className="flex items-center gap-1 text-[11px] font-medium text-[#409CFF] hover:text-[#409CFF]"
                      >
                        <Compass className="h-3 w-3" />
                        <span>
                          {editingCoords
                            ? lang === 'zh'
                              ? '取消'
                              : 'Cancel'
                            : lang === 'zh'
                            ? '手动输入'
                            : 'Edit'}
                        </span>
                      </button>
                    </div>

                    {editingCoords ? (
                      <form onSubmit={handleApplyCustomCoords} className="space-y-2.5 pt-1">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] text-starlight-dim" htmlFor="prec-lat">
                              Latitude (−90..+90)
                            </label>
                            <input
                              id="prec-lat"
                              type="number"
                              step="any"
                              value={coordLatInput}
                              onChange={(e) => setCoordLatInput(e.target.value)}
                              className="mt-1 h-9 w-full rounded-[10px] bg-[#2C2C2E] px-2.5 font-mono text-xs text-starlight focus:border-[#0A84FF]/60 focus:outline-none"
                              required
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-starlight-dim" htmlFor="prec-lon">
                              Longitude (−180..+180)
                            </label>
                            <input
                              id="prec-lon"
                              type="number"
                              step="any"
                              value={coordLonInput}
                              onChange={(e) => setCoordLonInput(e.target.value)}
                              className="mt-1 h-9 w-full rounded-[10px] bg-[#2C2C2E] px-2.5 font-mono text-xs text-starlight focus:border-[#0A84FF]/60 focus:outline-none"
                              required
                            />
                          </div>
                        </div>
                        <input
                          type="text"
                          value={coordLabelInput}
                          onChange={(e) => setCoordLabelInput(e.target.value)}
                          placeholder={lang === 'zh' ? '自定义地点名称（选填）' : 'Optional custom label'}
                          className="h-9 w-full rounded-[10px] bg-[#2C2C2E] px-2.5 text-xs text-starlight placeholder:text-starlight-dim focus:border-[#0A84FF]/60 focus:outline-none"
                        />
                        {coordErr && <p className="text-[11px] text-[#FF453A]">{coordErr}</p>}
                        <button
                          type="submit"
                          className="w-full rounded-lg bg-[#0A84FF]/20 py-2 text-xs font-semibold text-[#409CFF] hover:bg-[#0A84FF]/30"
                        >
                          {lang === 'zh' ? '定位至此坐标' : 'Jump Pin to Coordinates'}
                        </button>
                      </form>
                    ) : (
                      <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                        <div>
                          <div className="text-[11px] text-starlight-dim">{lang === 'zh' ? '纬度' : 'Latitude'}</div>
                          <div className="mt-0.5 text-sm font-semibold text-starlight">
                            {Math.abs(pinCoord.lat).toFixed(6)}°{' '}
                            <span className="text-xs font-normal text-starlight-muted">
                              {pinCoord.lat >= 0 ? 'N' : 'S'}
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-starlight-dim">{lang === 'zh' ? '经度' : 'Longitude'}</div>
                          <div className="mt-0.5 text-sm font-semibold text-starlight">
                            {Math.abs(pinCoord.lon).toFixed(6)}°{' '}
                            <span className="text-xs font-normal text-starlight-muted">
                              {pinCoord.lon >= 0 ? 'E' : 'W'}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Elevation & Local Time Zone */}
                  <div className="grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-3.5">
                    <div>
                      <div className="flex items-center gap-1 text-[10px] text-starlight-dim">
                        <Mountain className="h-3 w-3" />
                        <span>{lang === 'zh' ? '海拔高度' : 'ELEVATION'}</span>
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-starlight tabular-nums">
                        {typeof activePlace.elevationM === 'number'
                          ? `${activePlace.elevationM.toLocaleString()} m`
                          : '—'}
                      </div>
                      <div className="mt-0.5 text-[10px] text-starlight-dim">
                        {typeof activePlace.elevationM === 'number'
                          ? `${Math.round(activePlace.elevationM * 3.28084).toLocaleString()} ft · ${
                              activePlace.elevationSource === 'catalog'
                                ? lang === 'zh'
                                  ? '台址实测'
                                  : 'Catalog'
                                : 'Copernicus DEM'
                            }`
                          : lang === 'zh'
                          ? '暂无高程数据'
                          : 'Unavailable'}
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center gap-1 text-[10px] text-starlight-dim">
                        <Clock className="h-3 w-3" />
                        <span>{lang === 'zh' ? '当地时间与时区' : 'LOCAL TIME'}</span>
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-starlight tabular-nums">
                        {localTimeStr}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-starlight-dim">
                        {activePlace.tz ? `${activePlace.tz} · ` : ''}
                        {formatUtcOffsetLabel(utcOffsetMin)}
                      </div>
                    </div>
                  </div>

                  {/* Sunrise, Sunset & Astronomical Twilight Schedule */}
                  <div className="border-t border-white/[0.08] pt-3.5">
                    <div className="mb-2 text-[11px] font-medium text-starlight-muted">
                      {lang === 'zh'
                        ? '日出日落与天文晨昏蒙影（当前模拟日期）'
                        : 'Solar & Astronomical Twilight Schedule'}
                    </div>
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono text-xs tabular-nums">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-starlight-dim">
                          <Sunrise className="h-3 w-3 text-[#FF9F0A]" />
                          {lang === 'zh' ? '日出' : 'Sunrise'}
                        </span>
                        <span className="text-starlight">
                          {formatClockFromDate(twilight.sunrise, activePlace)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 text-starlight-dim">
                          <Sunset className="h-3 w-3 text-[#FF9F0A]" />
                          {lang === 'zh' ? '日落' : 'Sunset'}
                        </span>
                        <span className="text-starlight">
                          {formatClockFromDate(twilight.sunset, activePlace)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-starlight-dim">
                          {lang === 'zh' ? '民用曙光' : 'Civil dawn'}
                        </span>
                        <span className="text-starlight-muted">
                          {formatClockFromDate(twilight.civilDawn, activePlace)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-starlight-dim">
                          {lang === 'zh' ? '民用暮光' : 'Civil dusk'}
                        </span>
                        <span className="text-starlight-muted">
                          {formatClockFromDate(twilight.civilDusk, activePlace)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-starlight-dim">
                          {lang === 'zh' ? '航海曙光' : 'Nautical dawn'}
                        </span>
                        <span className="text-starlight-muted">
                          {formatClockFromDate(twilight.nauticalDawn, activePlace)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-starlight-dim">
                          {lang === 'zh' ? '航海暮光' : 'Nautical dusk'}
                        </span>
                        <span className="text-starlight-muted">
                          {formatClockFromDate(twilight.nauticalDusk, activePlace)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#409CFF]/90">
                          {lang === 'zh' ? '天文曙光' : 'Astro dawn'}
                        </span>
                        <span className="text-[#409CFF]">
                          {formatClockFromDate(twilight.astroDawn, activePlace)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#409CFF]/90">
                          {lang === 'zh' ? '天文暮光' : 'Astro dusk'}
                        </span>
                        <span className="text-[#409CFF]">
                          {formatClockFromDate(twilight.astroDusk, activePlace)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Transparent Dark-Sky Conditions Assessment */}
                  <div className="border-t border-white/[0.08] pt-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-starlight-muted">
                        {lang === 'zh' ? '暗夜观测环境' : 'Dark-Sky Conditions'}
                      </span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          darkness.isCertifiedSite ? 'text-[#30D158]' : 'text-starlight-muted'
                        }`}
                      >
                        {darkness.bortleRange}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-starlight">
                      {lang === 'zh' ? darkness.labelZh : darkness.labelEn}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-relaxed text-starlight-dim">
                      {lang === 'zh' ? darkness.basisZh : darkness.basisEn}
                    </div>
                  </div>
                </div>

                {/* Primary Confirmation Footer CTA */}
                <div className="shrink-0 border-t border-white/[0.08] bg-[#2C2C2E] p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  <button
                    type="button"
                    onClick={() => {
                      const pendingMetadata = lookupRef.current?.result;
                      lookupRef.current = null;
                      onSelect(activePlace, pendingMetadata);
                      onClose();
                    }}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#0A84FF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0A84FF] disabled:opacity-60"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {editing === 'from'
                        ? lang === 'zh'
                          ? '从此位置开始观星'
                          : 'Observe From This Location'
                        : lang === 'zh'
                        ? '设为远方目标点'
                        : 'Set As Distant Target'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* RAIL TAB 2: DARK-SKY OBSERVATORIES & CERTIFIED IDA PLACES */}
            {railTab === 'darksky' && (
              <div className="flex-1 space-y-5 overflow-y-auto p-4">
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs font-medium text-[#FF9F0A]">
                    <span>
                      {lang === 'zh'
                        ? `专业暗夜天文台 (${DARK_SKY_OBSERVATORIES.length})`
                        : `Professional Observatories (${DARK_SKY_OBSERVATORIES.length})`}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {DARK_SKY_OBSERVATORIES.map((obs) => (
                      <button
                        key={obs.id}
                        type="button"
                        onClick={() => handleSelectObservatory(obs)}
                        className="flex w-full items-start justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#1C1C1E] px-3 py-2 text-left transition-colors hover:border-[#FF9F0A]/40 hover:bg-[#3A3A3C]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-starlight">
                            {lang === 'zh' ? obs.nameZh : obs.nameEn}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-starlight-dim">
                            {lang === 'zh' ? obs.countryZh : obs.countryEn} ·{' '}
                            {lang === 'zh' ? obs.noteZh : obs.noteEn}
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-[#FF9F0A]/90 tabular-nums">
                          {obs.elevationM.toLocaleString()}m
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-medium text-[#30D158]">
                    {lang === 'zh'
                      ? `国际暗夜保护区 · IDA (${DARK_SKY_PLACES.length})`
                      : `International Dark Sky Places (${DARK_SKY_PLACES.length})`}
                  </div>
                  <div className="space-y-1.5">
                    {DARK_SKY_PLACES.map((ida) => (
                      <button
                        key={ida.id}
                        type="button"
                        onClick={() => handleSelectDarkSkyPlace(ida)}
                        className="flex w-full items-start justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#1C1C1E] px-3 py-2 text-left transition-colors hover:border-[#30D158]/40 hover:bg-[#3A3A3C]"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-starlight">
                            {lang === 'zh' ? ida.nameZh : ida.nameEn}
                          </div>
                          <div className="mt-0.5 truncate text-[10px] text-starlight-dim">
                            {lang === 'zh' ? ida.countryZh : ida.countryEn} · IDA {ida.designation} (
                            {ida.certifiedYear})
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] text-[#30D158]/90 tabular-nums">
                          {ida.elevationM}m
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* RAIL TAB 3: SAVED FAVOURITES & RECENT LOCATIONS */}
            {railTab === 'saved' && (
              <div className="flex-1 space-y-5 overflow-y-auto p-4">
                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#FF9F0A]">
                    <Star className="h-3.5 w-3.5 fill-[#FF9F0A]" />
                    <span>{lang === 'zh' ? '收藏地点' : 'Favourite locations'}</span>
                  </div>
                  {favorites.length === 0 ? (
                    <p className="rounded-lg border border-white/[0.06] bg-[#1C1C1E] p-3 text-xs text-starlight-muted">
                      {lang === 'zh'
                        ? '暂无收藏。选定任意地点后点击星标即可收藏。'
                        : 'No favourites yet. Click the star beside any pinned location to save it.'}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {favorites.map((item, idx) => renderSavedRow(item, idx))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-starlight-muted">
                    <Clock className="h-3.5 w-3.5" />
                    <span>{lang === 'zh' ? '最近访问' : 'Recently selected'}</span>
                  </div>
                  {recents.length === 0 ? (
                    <p className="rounded-lg border border-white/[0.06] bg-[#1C1C1E] p-3 text-xs text-starlight-muted">
                      {lang === 'zh' ? '暂无最近访问记录。' : 'Your recently visited locations will appear here.'}
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {recents.map((item, idx) => renderSavedRow(item, idx))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* RAIL TAB 4: COSMIC SCALE RELATIVE & CELESTIAL TARGETS (only when editing "to") */}
            {railTab === 'targets' && editing === 'to' && (
              <div className="flex-1 space-y-5 overflow-y-auto p-4">
                <div>
                  <div className="mb-2 text-xs font-medium text-starlight-muted">
                    {lang === 'zh' ? '按相对距离快速选择' : 'Relative distance presets'}
                  </div>
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const pt = destinationPoint(fromPlace.lat, fromPlace.lon, 42, 0.085);
                        onSelect({
                          kind: 'earth',
                          nameEn: 'Down the street',
                          nameZh: '同一条街',
                          lat: pt.lat,
                          lon: pt.lon,
                          source: 'preset',
                        });
                        onClose();
                      }}
                      className="w-full rounded-lg border border-white/[0.08] bg-[#1C1C1E] px-3 py-2 text-left text-xs font-medium text-starlight hover:border-[#0A84FF]/40"
                    >
                      {t.sameBlockPreset}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const pt = destinationPoint(fromPlace.lat, fromPlace.lon, 68, 14);
                        onSelect({
                          kind: 'earth',
                          nameEn: 'Across town',
                          nameZh: '同一座城',
                          lat: pt.lat,
                          lon: pt.lon,
                          source: 'preset',
                        });
                        onClose();
                      }}
                      className="w-full rounded-lg border border-white/[0.08] bg-[#1C1C1E] px-3 py-2 text-left text-xs font-medium text-starlight hover:border-[#0A84FF]/40"
                    >
                      {t.sameCityPreset}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect({
                          kind: 'earth',
                          nameEn: 'Opposite side of Earth',
                          nameZh: '地球另一端',
                          lat: -fromPlace.lat,
                          lon: wrapLon(fromPlace.lon + 180),
                          source: 'preset',
                        });
                        onClose();
                      }}
                      className="w-full rounded-lg border border-white/[0.08] bg-[#1C1C1E] px-3 py-2 text-left text-xs font-medium text-starlight hover:border-[#0A84FF]/40"
                    >
                      {t.antipodePreset}
                    </button>
                  </div>
                </div>

                <div>
                  <div className="mb-2 text-xs font-medium text-starlight-muted">
                    {lang === 'zh' ? '太阳系天体目标（实时轨道距离）' : 'Solar System targets (live distances)'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {CELESTIAL_TARGETS.map((ct) => {
                      const dKm = celestialTargetDistanceKm(ct.id, observationDate);
                      return (
                        <button
                          key={ct.id}
                          type="button"
                          onClick={() => {
                            onSelect(celestialToPlace(ct.id));
                            onClose();
                          }}
                          className="rounded-lg border border-white/[0.08] bg-[#1C1C1E] px-3 py-2 text-left transition-colors hover:border-[#FF9F0A]/40 hover:bg-[#3A3A3C]"
                        >
                          <div className="truncate text-xs font-medium text-starlight">
                            {lang === 'zh' ? ct.nameZh : ct.nameEn}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-[#FF9F0A]/90 tabular-nums">
                            {formatDistance(dKm, lang)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
            {/* RAIL TAB: OFF-WORLD PLANETARY & ORBITAL SITES (MOON, MARS, EUROPA, TITAN, JWST L2) */}
            {railTab === 'worlds' && onSelectOffWorld && (
              <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
                <div>
                  <div className="text-xs font-semibold text-starlight">
                    {lang === 'zh' ? '跨星球实时观星站点' : 'Observe From Other Worlds'}
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-starlight-dim">
                    {lang === 'zh'
                      ? '选择月球、火星、水星、木卫二、土卫六、谷神星或日地 L2 点，实时解算该星球表面的真实星空与视太阳/行星角大小。'
                      : 'Teleport the Sky Dome to real landing sites on the Moon, Mars, Mercury, Europa, Titan, Ceres, or JWST L2 with live off-world ephemeris vectors.'}
                  </p>
                </div>

                {OBSERVER_WORLDS.filter((w) => w.id !== 'earth').map((world) => {
                  const sites = OFFWORLD_SITE_PRESETS.filter((s) => s.worldId === world.id);
                  const isCurrentWorld = observerWorldId === world.id;
                  return (
                    <div
                      key={world.id}
                      className={`rounded-xl border p-3 ${
                        isCurrentWorld
                          ? 'border-[#0A84FF]/45 bg-[#0A84FF]/[0.06]'
                          : 'border-white/[0.08] bg-[#1C1C1E]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-display text-xs font-semibold text-starlight">
                          {lang === 'zh' ? world.nameZh : world.nameEn}
                        </span>
                        <span className="font-mono text-[10px] text-[#FF9F0A] tabular-nums">
                          {world.gravityMs2 > 0 ? `${world.gravityMs2} m/s²` : 'Microgravity'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-starlight-dim">
                        {lang === 'zh' ? world.atmosphereLabelZh : world.atmosphereLabelEn}
                      </div>
                      <div className="mt-2.5 space-y-1.5">
                        {sites.map((site) => (
                          <button
                            key={site.id}
                            type="button"
                            onClick={() => {
                              onSelectOffWorld(world.id, site);
                              onClose();
                            }}
                            className="w-full rounded-lg border border-white/[0.07] bg-[#2C2C2E] px-3 py-2 text-left transition-colors hover:border-[#0A84FF]/50 hover:bg-[#1C1C1E]"
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs font-medium text-starlight">
                                {lang === 'zh' ? site.nameZh : site.nameEn}
                              </span>
                              <span className="shrink-0 font-mono text-[10px] text-starlight-dim tabular-nums">
                                {Math.abs(site.lat).toFixed(1)}°{site.lat >= 0 ? 'N' : 'S'}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-starlight-dim">
                              {lang === 'zh' ? site.noteZh : site.noteEn}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
