import { useMemo } from 'react';
import {
  ArrowLeftRight,
  Compass,
  Eye,
  EyeOff,
  Globe,
  MapPin,
  Orbit,
  Sparkles,
  Sun,
  Telescope,
} from 'lucide-react';
import {
  compassLabel,
  equatorialToHorizontal,
  formatDec,
  formatDistance,
  formatLightTime,
  formatRA,
  sampleAltitudeCurve,
  skyPhaseFromSunAlt,
} from '../lib/astronomy';
import {
  type CelestialLiveSnapshot,
  getObjectEquatorial,
} from '../lib/celestialCatalog';
import { COPY, type Lang } from '../lib/i18n';
import type { ObserverWorldId } from '../lib/offWorldObserver';
import {
  SOLAR_SYSTEM_BODIES,
  computeBodyOrbitalState,
  computeTwilightSchedule,
  computeUpcomingAstronomicalEvents,
} from '../lib/orbitalMechanics';
import {
  formatDateInZone,
  formatTimeInZone,
  getLocalObservationDay,
  placeDisplayName,
  type PlacePoint,
  type WeatherInfo,
} from '../lib/places';
import type { MapStyleMode } from '../lib/worldMap';
import { CelestialThumbnail } from './CelestialThumbnail';

interface InspectorPanelProps {
  mode: 'sky' | 'solar3d' | 'scale';
  lang: Lang;
  fromPlace: PlacePoint;
  toPlace: PlacePoint;
  fromWeather: WeatherInfo | null;
  observerWorldId: ObserverWorldId;
  toWeather: WeatherInfo | null;
  observationDate: Date;
  selectedSnapshot: CelestialLiveSnapshot | null;
  // Scale mode metrics
  distanceKm: number;
  altitudeKm: number;
  bothInFrame: boolean;
  scaleLabel: string;
  mapMode: MapStyleMode;
  onMapModeChange: (m: MapStyleMode) => void;
  // Actions
  onOpenLocationPicker: (slot: 'from' | 'to') => void;
  onSwapPlaces: () => void;
  onOpenCatalog: () => void;
  onCenterInSky: () => void;
  onFocusIn3D: (objId: string) => void;
  onViewInCosmicScale: (objId: string) => void;
  onJumpToTime: (date: Date) => void;
}

export function InspectorPanel({
  mode,
  lang,
  fromPlace,
  toPlace,
  fromWeather,
  observerWorldId,
  toWeather,
  observationDate,
  selectedSnapshot,
  distanceKm,
  altitudeKm,
  bothInFrame,
  scaleLabel,
  mapMode,
  onMapModeChange,
  onOpenLocationPicker,
  onSwapPlaces,
  onOpenCatalog,
  onCenterInSky,
  onFocusIn3D,
  onViewInCosmicScale,
  onJumpToTime,
}: InspectorPanelProps) {
  const t = COPY[lang];
  const isEarthObserver = observerWorldId === 'earth';
  const day = getLocalObservationDay(observationDate, fromPlace, fromWeather);
  const dayFraction = (observationDate.getTime() - day.startMs) / (day.endMs - day.startMs);

  // Live orbital mechanics state if selected body belongs to Solar System 3D ephemeris
  const selectedId = selectedSnapshot?.obj.id ?? '';
  const solarBodyDef = useMemo(
    () => SOLAR_SYSTEM_BODIES.find((b) => b.id === selectedId) ?? null,
    [selectedId]
  );

  const orbitalState = useMemo(() => {
    if (!solarBodyDef || mode === 'scale') return null;
    return computeBodyOrbitalState(solarBodyDef.id, observationDate);
  }, [solarBodyDef, observationDate, mode]);

  // 24-hour altitude curve for the selected celestial object
  const curve = useMemo(() => {
    if (!selectedSnapshot?.rts || mode === 'scale') return [];
    const obj = selectedSnapshot.obj;
    return sampleAltitudeCurve(
      (d) => {
        const eq = getObjectEquatorial(obj, d);
        return equatorialToHorizontal(eq.raDeg, eq.decDeg, fromPlace.lat, fromPlace.lon, d).altDeg;
      },
      fromPlace.lat,
      fromPlace.lon,
      day,
      48
    );
  }, [
    selectedSnapshot?.obj.id,
    isEarthObserver,
    fromPlace.lat,
    fromPlace.lon,
    day.startMs,
    day.endMs,
    mode,
  ]);

  // Observer-based twilight schedule (Civil / Nautical / Astronomical)
  const twilight = useMemo(() => {
    if (mode === 'scale' || !isEarthObserver) return null;
    return computeTwilightSchedule(fromPlace.lat, fromPlace.lon, day);
  }, [fromPlace.lat, fromPlace.lon, day.startMs, day.endMs, mode, isEarthObserver]);

  // Upcoming solar/lunar eclipses & active closest conjunction
  const upcomingEvents = useMemo(() => {
    if (mode === 'scale' || !isEarthObserver) return null;
    return computeUpcomingAstronomicalEvents(observationDate);
  }, [day.startMs, mode, isEarthObserver]);

  if (mode === 'scale') {
    return (
      <div className="flex h-full flex-col divide-y divide-white/[0.08] overflow-y-auto text-sm">
        {/* Route / Pair Selection */}
        <div className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-starlight-muted">
              {lang === 'zh' ? '真实尺度连线' : 'Scale corridor'}
            </span>
            {toPlace.kind === 'earth' && (
              <button
                type="button"
                onClick={onSwapPlaces}
                className="flex items-center gap-1.5 text-xs text-starlight-muted transition-colors hover:text-starlight"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>{t.swapEnds}</span>
              </button>
            )}
          </div>

          <div className="mt-3 space-y-2">
            <button
              type="button"
              onClick={() => onOpenLocationPicker('from')}
              className="group flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-[#101624] px-3.5 py-2.5 text-left transition-colors hover:border-sky-400/40 hover:bg-[#141C2E]"
            >
              <div className="min-w-0 pr-2">
                <div className="text-[11px] font-medium text-sky-400">
                  {lang === 'zh' ? '观测起点' : 'Observer origin'}
                </div>
                <div className="truncate font-display text-sm font-semibold text-starlight">
                  {placeDisplayName(fromPlace, lang)}
                </div>
                <div className="truncate font-mono text-[11px] text-starlight-dim tabular-nums">
                  {fromPlace.lat.toFixed(2)}°, {fromPlace.lon.toFixed(2)}° ·{' '}
                  {formatTimeInZone(observationDate, fromPlace, fromWeather)}
                </div>
              </div>
              <MapPin className="h-4 w-4 shrink-0 text-starlight-dim transition-colors group-hover:text-sky-400" />
            </button>

            <button
              type="button"
              onClick={() => onOpenLocationPicker('to')}
              className="group flex w-full items-center justify-between rounded-lg border border-white/[0.08] bg-[#101624] px-3.5 py-2.5 text-left transition-colors hover:border-amber-400/40 hover:bg-[#141C2E]"
            >
              <div className="min-w-0 pr-2">
                <div className="text-[11px] font-medium text-amber-400">
                  {toPlace.kind === 'celestial'
                    ? lang === 'zh'
                      ? '天体目标'
                      : 'Celestial target'
                    : lang === 'zh'
                    ? '远方终点'
                    : 'Distant point'}
                </div>
                <div className="truncate font-display text-sm font-semibold text-starlight">
                  {placeDisplayName(toPlace, lang)}
                </div>
                <div className="truncate font-mono text-[11px] text-starlight-dim tabular-nums">
                  {toPlace.kind === 'celestial'
                    ? lang === 'zh'
                      ? 'VSOP87 / ELP2000 实时星历'
                      : 'VSOP87 / ELP2000 live ephemeris'
                    : `${toPlace.lat.toFixed(2)}°, ${toPlace.lon.toFixed(2)}°${
                        toWeather ? ` · ${formatTimeInZone(observationDate, toPlace, toWeather)}` : ''
                      }`}
                </div>
              </div>
              {toPlace.kind === 'celestial' ? (
                <Orbit className="h-4 w-4 shrink-0 text-amber-400" />
              ) : (
                <MapPin className="h-4 w-4 shrink-0 text-starlight-dim transition-colors group-hover:text-amber-400" />
              )}
            </button>
          </div>
        </div>

        {/* Scale Telemetry */}
        <div className="p-5">
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            <div>
              <div className="text-[11px] text-starlight-dim">{t.distance}</div>
              <div className="mt-1 font-mono text-lg font-semibold text-starlight tabular-nums">
                {formatDistance(distanceKm, lang)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-starlight-dim">{t.lightDelay}</div>
              <div className="mt-1 font-mono text-lg font-semibold text-starlight tabular-nums">
                {formatLightTime(distanceKm, lang)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-starlight-dim">{t.altitude}</div>
              <div className="mt-1 font-mono text-base font-medium text-sky-300 tabular-nums">
                {formatDistance(altitudeKm, lang)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-starlight-dim">
                {lang === 'zh' ? '当前尺度层' : 'Scale layer'}
              </div>
              <div className="mt-1 font-mono text-base font-medium text-starlight">
                {scaleLabel}
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 text-xs">
            <span className={bothInFrame ? 'text-emerald-400' : 'text-starlight-muted'}>
              {bothInFrame ? '●' : '○'} {bothInFrame ? t.bothInFrame : t.outOfFrame}
            </span>
          </div>
        </div>

        {/* Imagery Layer Selector */}
        <div className="p-5">
          <div className="text-xs font-medium text-starlight-muted">
            {lang === 'zh' ? '地表底图样式' : 'Surface imagery'}
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg bg-[#090D16] p-1 ring-1 ring-white/[0.06]">
            {(['auto', 'satellite', 'street'] as MapStyleMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onMapModeChange(m)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  mapMode === m
                    ? 'bg-[#192338] text-sky-300'
                    : 'text-starlight-muted hover:text-starlight'
                }`}
              >
                {m === 'auto' ? t.mapAuto : m === 'satellite' ? t.mapSat : t.mapStreet}
              </button>
            ))}
          </div>
        </div>

        {/* Live Atmospheric Conditions */}
        {fromWeather && !fromWeather.isFallback && (
          <div className="p-5">
            <div className="text-xs font-medium text-starlight-muted">
              {lang === 'zh' ? '当前观测地气象' : 'Observer sky conditions'}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-starlight tabular-nums">
              <span>{lang === 'zh' ? fromWeather.conditionLabelZh : fromWeather.conditionLabelEn}</span>
              {fromWeather.tempC !== null && (
                <>
                  <span className="text-starlight-dim">·</span>
                  <span>{fromWeather.tempC}°C</span>
                </>
              )}
              {fromWeather.cloudCoverPct !== null && (
                <>
                  <span className="text-starlight-dim">·</span>
                  <span>
                    {lang === 'zh' ? `云量 ${fromWeather.cloudCoverPct}%` : `Cloud ${fromWeather.cloudCoverPct}%`}
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ================= SKY DOME & 3D SOLAR SYSTEM INSPECTOR =================
  if (!selectedSnapshot) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-sm text-starlight-muted">
        <Telescope className="mb-3 h-7 w-7 text-starlight-dim" />
        <p>
          {lang === 'zh'
            ? '点击任意天体或打开目录查看精密轨道与观测星历'
            : 'Select any celestial body or open the catalog to inspect live ephemerides.'}
        </p>
        <button
          type="button"
          onClick={onOpenCatalog}
          className="mt-4 rounded-lg bg-sky-500/15 px-4 py-2 text-xs font-medium text-sky-300 ring-1 ring-sky-400/30 transition-colors hover:bg-sky-500/25"
        >
          {lang === 'zh' ? '浏览天体目录' : 'Browse catalog'}
        </button>
      </div>
    );
  }

  const { obj, rts } = selectedSnapshot;
  const facts = lang === 'zh' ? obj.factsZh : obj.factsEn;
  const riseStr = rts?.rise ? formatTimeInZone(rts.rise, fromPlace, fromWeather) : '—';
  const transitStr = rts?.transit ? formatTimeInZone(rts.transit, fromPlace, fromWeather) : '—';
  const setStr = rts?.set ? formatTimeInZone(rts.set, fromPlace, fromWeather) : '—';

  // SVG path math for 24-hour altitude curve
  const chartW = 296;
  const chartH = 92;
  const altToY = (alt: number) => {
    const clamped = Math.max(-75, Math.min(90, alt));
    return 8 + ((90 - clamped) / 165) * (chartH - 14);
  };
  const horizonY = altToY(0);
  const linePath =
    curve.length > 0
      ? curve
          .map((pt, i) => {
            const x = pt.dayFraction * chartW;
            const y = altToY(pt.altDeg);
            return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ')
      : '';

  const curX = dayFraction * chartW;
  const curY = altToY(selectedSnapshot.altDeg ?? 0);

  // Normalized vis-viva velocity meter between aphelion speed & perihelion speed
  const speedRatio =
    orbitalState && orbitalState.aphelionSpeedKmS !== null && orbitalState.perihelionSpeedKmS > orbitalState.aphelionSpeedKmS
      ? Math.max(
          0,
          Math.min(
            1,
            (orbitalState.speedKmS - orbitalState.aphelionSpeedKmS) /
              (orbitalState.perihelionSpeedKmS - orbitalState.aphelionSpeedKmS)
          )
        )
      : null;

  const fmtTime = (d: Date | null) => (d ? formatTimeInZone(d, fromPlace, fromWeather) : '—');
  const formatPeriod = (days: number | null) => {
    if (days === null) return lang === 'zh' ? '双曲线逃逸' : 'Unbound';
    if (days > 730) return `${(days / 365.25636).toFixed(2)} ${lang === 'zh' ? '年' : 'yr'}`;
    return `${days.toFixed(2)} ${lang === 'zh' ? '天' : 'd'}`;
  };

  return (
    <div className="flex h-full flex-col divide-y divide-white/[0.08] overflow-y-auto text-sm">
      {/* Object Header */}
      <div className="p-5">
        <div className="flex items-start gap-3.5">
          <CelestialThumbnail
            obj={obj}
            size={56}
            phaseFraction={selectedSnapshot.phaseFraction ?? 0.65}
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-lg font-semibold tracking-tight text-starlight">
              {lang === 'zh' ? obj.nameZh : obj.nameEn}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-starlight-muted">
              <span className="font-mono text-[11px]">{obj.designation}</span>
              <span aria-hidden="true">·</span>
              <span>{obj.spectralOrType}</span>
            </div>
            {obj.id !== 'earth' && (
              <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-medium">
                {selectedSnapshot.visibilityKind === 'visible' ? (
                  <span className="flex items-center gap-1 text-emerald-400">
                    <Eye className="h-3.5 w-3.5" />
                    <span>{selectedSnapshot.visibilityLabel}</span>
                  </span>
                ) : selectedSnapshot.visibilityKind === 'sun_up' ? (
                  <span className="flex items-center gap-1 text-amber-400">
                    <Sun className="h-3.5 w-3.5" />
                    <span>{selectedSnapshot.visibilityLabel}</span>
                  </span>
                ) : selectedSnapshot.visibilityKind === 'daylight_glare' ? (
                  <span className="flex items-center gap-1 text-amber-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{selectedSnapshot.visibilityLabel}</span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-starlight-dim">
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>{selectedSnapshot.visibilityLabel}</span>
                  </span>
                )}
                {orbitalState?.isApparentRetrograde && (
                  <>
                    <span className="text-starlight-dim">·</span>
                    <span className="font-mono text-[11px] text-amber-300">
                      {lang === 'zh' ? '视逆行' : 'Retrograde'}
                    </span>
                  </>
                )}
                {selectedSnapshot.phaseLabel && (
                  <>
                    <span className="text-starlight-dim">·</span>
                    <span className="text-starlight-muted">
                      {selectedSnapshot.phaseLabel} ({Math.round((selectedSnapshot.phaseFraction ?? 0) * 100)}%)
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-starlight-muted">
          {lang === 'zh' ? obj.summaryZh : obj.summaryEn}
        </p>

        {/* Action Row */}
        <div className="mt-4 flex items-center gap-2">
          {mode === 'solar3d' && solarBodyDef ? (
            <>
              <button
                type="button"
                onClick={() => onFocusIn3D(obj.id)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-300 ring-1 ring-sky-400/30 transition-colors hover:bg-sky-500/25 whitespace-nowrap"
              >
                <Globe className="h-3.5 w-3.5" />
                <span>{lang === 'zh' ? '3D 抵近追踪' : 'Focus in 3D'}</span>
              </button>
              {obj.id !== 'earth' && (
                <button
                  type="button"
                  onClick={onCenterInSky}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#121827] px-3 py-2 text-xs font-medium text-starlight ring-1 ring-white/[0.1] transition-colors hover:bg-[#192236] whitespace-nowrap"
                >
                  <Compass className="h-3.5 w-3.5 text-sky-400" />
                  <span>{lang === 'zh' ? '星穹定位' : 'Sky view'}</span>
                </button>
              )}
            </>
          ) : (
            <>
              {obj.id !== 'earth' && (
                <button
                  type="button"
                  onClick={onCenterInSky}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-500/15 px-3 py-2 text-xs font-medium text-sky-300 ring-1 ring-sky-400/30 transition-colors hover:bg-sky-500/25 whitespace-nowrap"
                >
                  <Compass className="h-3.5 w-3.5" />
                  <span>{lang === 'zh' ? '居中追踪' : 'Center in sky'}</span>
                </button>
              )}
              {solarBodyDef && (
                <button
                  type="button"
                  onClick={() => onFocusIn3D(obj.id)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#121827] px-3 py-2 text-xs font-medium text-starlight ring-1 ring-white/[0.1] transition-colors hover:bg-[#192236] whitespace-nowrap"
                >
                  <Orbit className="h-3.5 w-3.5 text-amber-400" />
                  <span>{lang === 'zh' ? '3D 轨道' : '3D Orbit'}</span>
                </button>
              )}
              {obj.solarTargetId && !solarBodyDef && (
                <button
                  type="button"
                  onClick={() => onViewInCosmicScale(obj.id)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#121827] px-3 py-2 text-xs font-medium text-starlight ring-1 ring-white/[0.1] transition-colors hover:bg-[#192236] whitespace-nowrap"
                >
                  <Orbit className="h-3.5 w-3.5 text-amber-400" />
                  <span>{lang === 'zh' ? '真实尺度' : 'Cosmic scale'}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* ORBITAL MECHANICS & KEPLERIAN DYNAMICS (For all Solar System bodies) */}
      {orbitalState && solarBodyDef && orbitalState.id !== 'sun' && (
        <div className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-starlight-muted">
              {lang === 'zh' ? '开普勒轨道力学' : 'Orbital mechanics'}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-wider text-sky-300/90">
              {orbitalState.trajectoryType === 'hyperbolic'
                ? lang === 'zh'
                  ? '双曲线逃逸'
                  : 'Hyperbolic'
                : orbitalState.trajectoryType === 'parabolic'
                ? lang === 'zh' ? '抛物线' : 'Parabolic'
                : orbitalState.eccentricity > 0.99
                ? lang === 'zh'
                  ? '高偏心率椭圆'
                  : 'Highly eccentric ellipse'
                : lang === 'zh'
                ? '椭圆轨道'
                : 'Elliptical'}
            </span>
          </div>

          {/* Live Vis-Viva Orbital Speed + Perihelion/Aphelion Gauge */}
          <div className="mt-3 rounded-lg bg-[#080C15] p-3 ring-1 ring-white/[0.06]">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] text-starlight-dim">
                {lang === 'zh' ? '瞬时公转速度 (活力公式)' : 'Live orbital speed (vis-viva)'}
              </span>
              <span className="font-mono text-base font-semibold text-sky-300 tabular-nums">
                {orbitalState.speedKmS.toFixed(2)} km/s
              </span>
            </div>

            {speedRatio !== null && orbitalState.aphelionSpeedKmS !== null && (
              <div className="mt-2">
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-400/75 via-sky-400 to-cyan-300 transition-all duration-150"
                    style={{ width: `${Math.max(4, Math.round(speedRatio * 100))}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between font-mono text-[10px] text-starlight-dim tabular-nums">
                  <span>
                    {lang === 'zh' ? '远日点' : 'Aph'} {orbitalState.aphelionSpeedKmS.toFixed(1)}
                  </span>
                  <span>
                    {lang === 'zh' ? '近日点' : 'Peri'} {orbitalState.perihelionSpeedKmS.toFixed(1)} km/s
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Complete Osculating Elements Grid */}
          <div className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-2.5 font-mono text-xs tabular-nums">
            <div>
              <div className="font-sans text-[10px] text-starlight-dim">
                {lang === 'zh' ? '日心距 r' : 'Heliocentric r'}
              </div>
              <div className="text-starlight">{orbitalState.helioDistAU.toFixed(4)} AU</div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-starlight-dim">
                {lang === 'zh' ? '偏心率 e' : 'Eccentricity e'}
              </div>
              <div className="text-starlight">{orbitalState.eccentricity.toFixed(5)}</div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-starlight-dim">
                {lang === 'zh' ? '半长轴 a / 半短轴 b' : 'Semi-axes a / b'}
              </div>
              <div className="text-starlight">
                {orbitalState.aAU.toFixed(3)} / {orbitalState.bAU.toFixed(3)} AU
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-starlight-dim">
                {lang === 'zh' ? '轨道倾角 i' : 'Inclination i'}
              </div>
              <div className="text-starlight">
                {orbitalState.inclinationDeg.toFixed(2)}°
                {orbitalState.inclinationDeg > 90 && (
                  <span className="ml-1 text-[10px] text-amber-300">
                    {lang === 'zh' ? '逆行' : 'Retro'}
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-starlight-dim">
                {lang === 'zh' ? '升交点 Ω / 近日点幅角 ω' : 'Node Ω / Arg ω'}
              </div>
              <div className="text-starlight">
                {orbitalState.ascendingNodeDeg.toFixed(1)}° / {orbitalState.argPeriapsisDeg.toFixed(1)}°
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-starlight-dim">
                {lang === 'zh' ? '真近点角 ν / 平近点角 M' : 'True ν / Mean M'}
              </div>
              <div className="text-starlight">
                {orbitalState.trueAnomalyDeg.toFixed(1)}° / {orbitalState.meanAnomalyDeg.toFixed(1)}°
              </div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-starlight-dim">
                {lang === 'zh' ? '公转周期 P' : 'Orbital period'}
              </div>
              <div className="text-starlight">{formatPeriod(orbitalState.periodDays)}</div>
            </div>
            <div>
              <div className="font-sans text-[10px] text-starlight-dim">
                {lang === 'zh' ? '轴倾角 / 自转' : 'Axial tilt / Spin'}
              </div>
              <div className="text-starlight">
                {orbitalState.axialTiltDeg.toFixed(1)}° ·{' '}
                {Math.abs(orbitalState.rotationPeriodHours) >= 48
                  ? `${(Math.abs(orbitalState.rotationPeriodHours) / 24).toFixed(1)}d`
                  : `${Math.abs(orbitalState.rotationPeriodHours).toFixed(1)}h`}
                {orbitalState.isRetrogradeRotation && (
                  <span className="ml-1 text-[10px] text-amber-300">↺</span>
                )}
              </div>
            </div>
            {orbitalState.elongationDeg !== null && (
              <div>
                <div className="font-sans text-[10px] text-starlight-dim">
                  {lang === 'zh' ? '距角 Elongation' : 'Solar elongation'}
                </div>
                <div className="text-starlight">
                  {orbitalState.elongationDeg.toFixed(1)}°{' '}
                  <span className="text-[10px] text-starlight-dim">
                    {orbitalState.elongationSide === 'evening'
                      ? lang === 'zh'
                        ? '东(昏)'
                        : 'E'
                      : lang === 'zh'
                      ? '西(晨)'
                      : 'W'}
                  </span>
                </div>
              </div>
            )}
            {orbitalState.eclipticLonRateDegDay !== null && (
              <div>
                <div className="font-sans text-[10px] text-starlight-dim">
                  {lang === 'zh' ? '视黄经速率 dλ/dt' : 'Apparent dλ/dt'}
                </div>
                <div
                  className={
                    orbitalState.isApparentRetrograde ? 'text-amber-300' : 'text-starlight'
                  }
                >
                  {orbitalState.eclipticLonRateDegDay >= 0 ? '+' : ''}
                  {orbitalState.eclipticLonRateDegDay.toFixed(3)}°/d
                </div>
              </div>
            )}
          </div>

          {/* Ephemeris Provenance & Accuracy Disclosure */}
          <div className="mt-3.5 border-t border-white/[0.06] pt-2.5 text-[11px] leading-relaxed text-starlight-dim">
            <span className="font-medium text-starlight-muted">
              {orbitalState.ephemerisSource === 'vsop87_jpl'
                ? 'VSOP87 / ELP2000 · '
                : 'JPL SBDB Kepler · '}
            </span>
            {lang === 'zh' ? solarBodyDef.accuracyNoteZh : solarBodyDef.accuracyNoteEn}
          </div>
        </div>
      )}

      {selectedSnapshot.positionAvailable ? (
        <div className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium text-starlight-muted">
              {lang === 'zh' ? '观测地实时天球坐标' : 'Observer sky ephemeris'}
            </span>
            <span className="truncate font-mono text-[10px] text-starlight-dim">
              {placeDisplayName(fromPlace, lang)}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3.5">
            <div>
              <div className="text-[11px] text-starlight-dim">
                {lang === 'zh' ? '高度角 Altitude' : 'Altitude'}
              </div>
              <div className="mt-0.5 font-mono text-base font-semibold text-starlight tabular-nums">
                {selectedSnapshot.altDeg >= 0 ? '+' : ''}
                {selectedSnapshot.altDeg.toFixed(1)}°
              </div>
            </div>
            <div>
              <div className="text-[11px] text-starlight-dim">
                {lang === 'zh' ? '方位角 Azimuth' : 'Azimuth'}
              </div>
              <div className="mt-0.5 font-mono text-base font-semibold text-starlight tabular-nums">
                {Math.round(selectedSnapshot.azDeg)}°{' '}
                <span className="text-xs font-normal text-starlight-muted">
                  {compassLabel(selectedSnapshot.azDeg, lang)}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-starlight-dim">
                {lang === 'zh' ? '赤经 RA (J2000)' : 'Right Ascension'}
              </div>
              <div className="mt-0.5 font-mono text-xs font-medium text-starlight tabular-nums">
                {formatRA(selectedSnapshot.raDeg)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-starlight-dim">
                {lang === 'zh' ? '赤纬 Dec (J2000)' : 'Declination'}
              </div>
              <div className="mt-0.5 font-mono text-xs font-medium text-starlight tabular-nums">
                {formatDec(selectedSnapshot.decDeg)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-starlight-dim">
                {isEarthObserver
                  ? lang === 'zh' ? '地心距' : 'Geocentric dist'
                  : lang === 'zh' ? '距观测天体中心' : 'Distance from observer world center'}
              </div>
              <div className="mt-0.5 font-mono text-xs font-medium text-sky-300 tabular-nums">
                {selectedSnapshot.distanceText}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-starlight-dim">
                {lang === 'zh' ? '视星等 Magnitude' : 'Apparent Mag'}
              </div>
              <div className="mt-0.5 font-mono text-xs font-medium text-starlight tabular-nums">
                {selectedSnapshot.mag !== null ? selectedSnapshot.mag.toFixed(2) : '—'}
                {isEarthObserver && obj.angularSize ? (
                  <span className="ml-1.5 text-starlight-dim">· {obj.angularSize}</span>
                ) : null}
              </div>
            </div>
          </div>
          {!isEarthObserver && (
            <p className="mt-3 text-xs text-starlight-muted">
              {lang === 'zh' ? '站点方位为近似几何结果。' : 'Site directions use approximate geometry.'}
            </p>
          )}
        </div>
      ) : (
        <div className="p-5 text-xs text-starlight-muted">
          {placeDisplayName(fromPlace, lang)} · {selectedSnapshot.visibilityLabel}
        </div>
      )}

      {/* Rise / Transit / Set + local elevation profile */}
      {rts && curve.length > 0 && (
        <div className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-starlight-muted">
              {lang === 'zh' ? '当地日期仰角曲线' : 'Local-day elevation curve'}
            </span>
            <span className="font-mono text-[11px] text-starlight-dim tabular-nums">
              {rts.status === 'circumpolar'
                ? lang === 'zh'
                  ? '拱极不落'
                  : 'Circumpolar'
                : rts.status === 'never_rises'
                ? lang === 'zh'
                  ? '永不升起'
                  : 'Never rises'
                : `Max ${Math.round(rts.maxAltDeg)}°`}
            </span>
          </div>

          <div className="mt-3 overflow-hidden rounded-lg bg-[#080C15] p-2 ring-1 ring-white/[0.06]">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="h-[92px] w-full cursor-crosshair"
              onClick={(e) => {
                if (curve.length === 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                const idx = Math.round(ratio * (curve.length - 1));
                onJumpToTime(curve[idx].date);
              }}
            >
              {curve.slice(0, -1).map((pt, i) => {
                const phase = skyPhaseFromSunAlt(pt.sunAltDeg);
                const x = pt.dayFraction * chartW;
                const w = chartW / (curve.length - 1) + 0.5;
                const fill =
                  phase === 'daylight'
                    ? 'rgba(56, 189, 248, 0.11)'
                    : phase === 'civil' || phase === 'nautical'
                    ? 'rgba(245, 158, 11, 0.08)'
                    : 'transparent';
                return fill !== 'transparent' ? (
                  <rect key={i} x={x} y={0} width={w} height={chartH} fill={fill} />
                ) : null;
              })}

              <line
                x1={0}
                y1={horizonY}
                x2={chartW}
                y2={horizonY}
                stroke="rgba(148, 163, 184, 0.28)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />

              {linePath && (
                <path d={linePath} fill="none" stroke="#38BDF8" strokeWidth="1.75" />
              )}

              <line
                x1={curX}
                y1={0}
                x2={curX}
                y2={chartH}
                stroke="rgba(245, 158, 11, 0.55)"
                strokeWidth="1"
              />
              <circle cx={curX} cy={curY} r="3.5" fill="#F59E0B" stroke="#080C15" strokeWidth="1.5" />
            </svg>
            <div className="mt-1 flex justify-between font-mono text-[10px] text-starlight-dim tabular-nums">
              {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
                const time = new Date(day.startMs + fraction * (day.endMs - day.startMs));
                return <span key={fraction}>{formatTimeInZone(time, fromPlace, fromWeather)}</span>;
              })}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
            <button
              type="button"
              disabled={!rts.rise}
              onClick={() => rts.rise && onJumpToTime(rts.rise)}
              className="rounded-md bg-[#0D1321] px-2.5 py-2 text-left transition-colors hover:bg-[#141D31] disabled:cursor-default disabled:opacity-50"
            >
              <div className="text-[10px] text-starlight-dim">{lang === 'zh' ? '升起' : 'Rise'}</div>
              <div className="mt-0.5 font-medium text-starlight">{riseStr}</div>
            </button>
            <button
              type="button"
              disabled={!rts.transit}
              onClick={() => rts.transit && onJumpToTime(rts.transit)}
              className="rounded-md bg-[#0D1321] px-2.5 py-2 text-left transition-colors hover:bg-[#141D31] disabled:cursor-default disabled:opacity-50"
            >
              <div className="text-[10px] text-starlight-dim">{lang === 'zh' ? '中天' : 'Transit'}</div>
              <div className="mt-0.5 font-medium text-sky-300">{transitStr}</div>
            </button>
            <button
              type="button"
              disabled={!rts.set}
              onClick={() => rts.set && onJumpToTime(rts.set)}
              className="rounded-md bg-[#0D1321] px-2.5 py-2 text-left transition-colors hover:bg-[#141D31] disabled:cursor-default disabled:opacity-50"
            >
              <div className="text-[10px] text-starlight-dim">{lang === 'zh' ? '落下' : 'Set'}</div>
              <div className="mt-0.5 font-medium text-starlight">{setStr}</div>
            </button>
          </div>
        </div>
      )}

      {/* Observer Twilight, Eclipses & Active Conjunctions */}
      {twilight && upcomingEvents && (
        <div className="p-5">
          <div className="mb-2.5 text-xs font-medium text-starlight-muted">
            {lang === 'zh' ? '晨昏蒙影、日月食与合相' : 'Twilight, eclipses & conjunctions'}
          </div>

          <div className="space-y-1.5 font-mono text-[11px] tabular-nums">
            <div className="flex items-center justify-between">
              <span className="font-sans text-starlight-dim">
                {lang === 'zh' ? '日出 / 日落' : 'Sunrise / Sunset'}
              </span>
              <span className="text-starlight">
                {fmtTime(twilight.sunrise)} / {fmtTime(twilight.sunset)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-sans text-starlight-dim">
                {lang === 'zh' ? '民用晨昏 (−6°)' : 'Civil (−6°)'}
              </span>
              <span className="text-starlight-muted">
                {fmtTime(twilight.civilDawn)} / {fmtTime(twilight.civilDusk)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-sans text-starlight-dim">
                {lang === 'zh' ? '航海晨昏 (−12°)' : 'Nautical (−12°)'}
              </span>
              <span className="text-starlight-muted">
                {fmtTime(twilight.nauticalDawn)} / {fmtTime(twilight.nauticalDusk)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-sans text-starlight-dim">
                {lang === 'zh' ? '天文晨昏 (−18°)' : 'Astro (−18°)'}
              </span>
              <span className="text-sky-300">
                {fmtTime(twilight.astroDawn)} / {fmtTime(twilight.astroDusk)}
              </span>
            </div>
          </div>

          {/* Clickable Upcoming Eclipses & Closest Conjunction */}
          <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-3 text-xs">
            {upcomingEvents.closestConjunction && (
              <div className="flex items-center justify-between">
                <span className="text-starlight-dim">
                  {lang === 'zh' ? '当前最近合相' : 'Closest conjunction'}
                </span>
                <span className="font-mono text-[11px] text-starlight tabular-nums">
                  {lang === 'zh'
                    ? upcomingEvents.closestConjunction.labelZh
                    : upcomingEvents.closestConjunction.labelEn}{' '}
                  ({upcomingEvents.closestConjunction.separationDeg.toFixed(1)}°)
                </span>
              </div>
            )}

            {upcomingEvents.nextSolarEclipse && (
              <button
                type="button"
                onClick={() => onJumpToTime(upcomingEvents.nextSolarEclipse!.date)}
                className="flex w-full items-center justify-between rounded-md bg-[#0D1321] px-2.5 py-1.5 text-left transition-colors hover:bg-[#141D31]"
              >
                <span className="text-[11px] text-starlight-muted">
                  {lang === 'zh' ? '下次日食' : 'Next solar eclipse'} ({upcomingEvents.nextSolarEclipse.kind})
                </span>
                <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                  {formatDateInZone(upcomingEvents.nextSolarEclipse.date, fromPlace, fromWeather)}
                </span>
              </button>
            )}

            {upcomingEvents.nextLunarEclipse && (
              <button
                type="button"
                onClick={() => onJumpToTime(upcomingEvents.nextLunarEclipse!.date)}
                className="flex w-full items-center justify-between rounded-md bg-[#0D1321] px-2.5 py-1.5 text-left transition-colors hover:bg-[#141D31]"
              >
                <span className="text-[11px] text-starlight-muted">
                  {lang === 'zh' ? '下次月食' : 'Next lunar eclipse'} ({upcomingEvents.nextLunarEclipse.kind})
                </span>
                <span className="font-mono text-[11px] text-sky-300 tabular-nums">
                  {formatDateInZone(upcomingEvents.nextLunarEclipse.date, fromPlace, fromWeather)}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Physical Facts */}
      <div className="p-5">
        <div className="mb-2.5 text-xs font-medium text-starlight-muted">
          {lang === 'zh' ? '物理参数' : 'Astrophysical profile'}
        </div>
        <dl className="space-y-2">
          {facts.map((f) => (
            <div key={f.label} className="flex items-center justify-between text-xs">
              <dt className="text-starlight-dim">{f.label}</dt>
              <dd className="font-mono font-medium text-starlight tabular-nums">{f.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
