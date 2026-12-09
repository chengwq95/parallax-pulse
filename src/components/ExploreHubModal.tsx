import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  Clock,
  Compass,
  Download,
  Eye,
  Play,
  Plus,
  Rocket,
  Sparkles,
  Telescope,
  Trash2,
  X,
} from 'lucide-react';
import {
  compassLabel,
  formatLightTime,
} from '../lib/astronomy';
import {
  CELESTIAL_CATALOG,
  computeCelestialSnapshot,
} from '../lib/celestialCatalog';
import {
  type AstronomicalEventCategory,
  computeAstronomicalEventTimeline,
} from '../lib/eventsEngine';
import { APP_NAME, type Lang } from '../lib/i18n';
import {
  SPACE_MISSIONS,
  computeMissionLiveState,
} from '../lib/missionsData';
import type { ObserverWorldId } from '../lib/offWorldObserver';
import type { ObservationSite } from '../lib/observation';
import {
  angularSeparationDeg,
  cloudCoverAt,
  extendedObjectsVisible,
  fetchCloudForecast,
  forecastLocationKey,
  isInForecastWindow,
  skyLimitingMagnitude,
  type CloudForecast,
} from '../lib/observingWeather';
import {
  CAMERA_SENSOR_PRESETS,
  EYEPIECE_PRESETS,
  TELESCOPE_PRESETS,
  computeOpticalMetrics,
  parseAngularSizeArcmin,
} from '../lib/opticsEngine';
import {
  formatDateInZone,
  formatTimeInZone,
  placeDisplayName,
} from '../lib/places';
import { GUIDED_UNIVERSE_TOURS, type GuidedTourDef } from '../lib/toursEngine';
import { CelestialThumbnail } from './CelestialThumbnail';
import { useDialogFocus } from '../lib/useDialogFocus';

export type ExploreTabId = 'planner' | 'events' | 'missions' | 'optics' | 'tours';

interface ExploreHubModalProps {
  open: boolean;
  initialTab?: ExploreTabId;
  lang: Lang;
  observer: ObservationSite;
  observationDate: Date;
  onSelectObject: (id: string, switchTo3D?: boolean) => void;
  onJumpToEvent: (date: Date, focusBodyId: string, open3D?: boolean) => void;
  onSelectWorld: (worldId: ObserverWorldId) => void;
  onStartTour: (tour: GuidedTourDef) => void;
  onClose: () => void;
}

type EquipmentFilter = 'all' | 'naked_eye' | 'binoculars' | 'telescope';

const OBS_LIST_KEY = 'farenough_observing_list_v1';
const SUN = CELESTIAL_CATALOG.find((obj) => obj.id === 'sun')!;
const MOON = CELESTIAL_CATALOG.find((obj) => obj.id === 'moon')!;

function loadObservingList(): string[] {
  try {
    const raw = localStorage.getItem(OBS_LIST_KEY);
    if (!raw) return ['jupiter', 'saturn', 'm42', 'm31'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return ['jupiter', 'saturn', 'm42', 'm31'];
  }
}

const OPTICS_TARGETS = [
  { id: 'moon', labelEn: 'The Moon (31.1′)', labelZh: '月球 (31.1′)', angular: '31.1′', color: '#E2E8F0', kind: 'disc' as const },
  { id: 'm31', labelEn: 'Andromeda Galaxy M31 (178′ × 63′)', labelZh: '仙女座星系 M31 (178′ × 63′)', angular: '178′ × 63′', color: '#C7D2FE', kind: 'ellipse' as const },
  { id: 'm42', labelEn: 'Orion Nebula M42 (85′ × 60′)', labelZh: '猎户座大星云 M42 (85′ × 60′)', angular: '85′ × 60′', color: '#F472B6', kind: 'nebula' as const },
  { id: 'm45', labelEn: 'Pleiades M45 (110′)', labelZh: '昴星团 M45 (110′)', angular: '110′', color: '#0A84FF', kind: 'cluster' as const },
  { id: 'veil-nebula', labelEn: 'Veil Nebula Loop (180′)', labelZh: '面纱星云 (180′)', angular: '180′', color: '#0A84FF', kind: 'nebula' as const },
  { id: 'm13', labelEn: 'Hercules Cluster M13 (20′)', labelZh: '武仙座球状星团 M13 (20′)', angular: '20′', color: '#FDE68A', kind: 'cluster' as const },
  { id: 'm51', labelEn: 'Whirlpool Galaxy M51 (11.2′ × 6.9′)', labelZh: '涡状星系 M51 (11.2′ × 6.9′)', angular: '11.2′ × 6.9′', color: '#DDD6FE', kind: 'ellipse' as const },
  { id: 'jupiter', labelEn: 'Jupiter (44″ avg opposition)', labelZh: '木星 (约 44″ 冲日视直径)', angular: '44″', color: '#FF9F0A', kind: 'disc' as const },
  { id: 'saturn', labelEn: 'Saturn + Rings (42″ span)', labelZh: '土星与光环 (约 42″ 跨度)', angular: '42″', color: '#EAD49B', kind: 'ring' as const },
];

export function ExploreHubModal({
  open,
  initialTab = 'planner',
  lang,
  observer,
  observationDate,
  onSelectObject,
  onJumpToEvent,
  onSelectWorld,
  onStartTour,
  onClose,
}: ExploreHubModalProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(open);
  const { place: observerPlace, weather: observerWeather, worldId } = observer;
  const { lat, lon } = observerPlace;
  const isEarth = worldId === 'earth';
  const [tab, setTab] = useState<ExploreTabId>(initialTab);
  const [forecast, setForecast] = useState<{ key: string; points: CloudForecast | null } | null>(null);
  const forecastKey = forecastLocationKey(lat, lon);
  const needsForecast = open && tab === 'planner' && isEarth && isInForecastWindow(observationDate);

  useEffect(() => {
    if (!needsForecast) return;
    let active = true;
    const refresh = () => {
      void fetchCloudForecast(lat, lon).then((points) => {
        if (active) setForecast({ key: forecastKey, points });
      });
    };
    refresh();
    const refreshTimer = window.setInterval(refresh, 15 * 60_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [needsForecast, lat, lon, forecastKey]);
  const [equipFilter, setEquipFilter] = useState<EquipmentFilter>('all');
  const [obsList, setObsList] = useState<string[]>(() => loadObservingList());
  const [eventCat, setEventCat] = useState<AstronomicalEventCategory | 'all'>('all');
  const [selectedMissionId, setSelectedMissionId] = useState<string>(SPACE_MISSIONS[0].id);

  // Optics bench state
  const [scopeId, setScopeId] = useState<string>(TELESCOPE_PRESETS[2].id);
  const [apertureMm, setApertureMm] = useState<number>(150);
  const [focalLengthMm, setFocalLengthMm] = useState<number>(750);
  const [barlowFactor, setBarlowFactor] = useState<number>(1);
  const [eyepieceId, setEyepieceId] = useState<string>(EYEPIECE_PRESETS[1].id);
  const [sensorId, setSensorId] = useState<string>(CAMERA_SENSOR_PRESETS[1].id);
  const [opticsTargetId, setOpticsTargetId] = useState<string>('m42');

  useEffect(() => {
    if (open && initialTab) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    try {
      localStorage.setItem(OBS_LIST_KEY, JSON.stringify(obsList));
    } catch {
      // ignore storage errors
    }
  }, [obsList]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const cloudPct = needsForecast && forecast?.key === forecastKey
    ? cloudCoverAt(forecast.points, observationDate)
    : null;
  const skyCondition = useMemo(() => {
    const sun = computeCelestialSnapshot(SUN, observer, observationDate, lang, false);
    const moon = computeCelestialSnapshot(MOON, observer, observationDate, lang, false);
    const sunAltDeg = sun.altDeg;
    const moonAltDeg = moon.altDeg;
    const moonPhasePct = moon.phaseFraction === undefined ? null : Math.round(moon.phaseFraction * 100);
    const isDark = sunAltDeg !== null && sunAltDeg <= -18;
    const shadow = sunAltDeg !== null && sunAltDeg <= -6;
    const moonInterferencePct = moonAltDeg !== null && moonAltDeg > 0
      ? Math.round((moon.phaseFraction ?? 0) * Math.min(1, moonAltDeg / 35) * 100)
      : 0;
    const darknessFactor = isDark ? 100 : shadow ? 68 : 18;
    const score = cloudPct === null ? null : Math.round(
      (100 - cloudPct) * 0.5 + darknessFactor * 0.3 + (100 - moonInterferencePct * 0.65) * 0.2
    );

    const verdictEn = !isEarth
      ? 'Geometric sky conditions'
      : sunAltDeg !== null && sunAltDeg > 0
      ? 'Daylight'
      : isDark
      ? 'Astronomical night'
      : 'Twilight';
    const verdictZh = !isEarth
      ? '几何观测条件'
      : sunAltDeg !== null && sunAltDeg > 0
      ? '白昼'
      : isDark
      ? '天文黑夜'
      : '晨昏蒙影';

    return {
      sunAltDeg,
      sunRaDeg: sun.raDeg,
      sunDecDeg: sun.decDeg,
      moonAltDeg,
      moonPhasePct,
      cloudPct,
      score,
      verdictEn,
      verdictZh,
    };
  }, [observationDate, observer, cloudPct, isEarth, lang]);

  const rankedTargets = useMemo(() => {
    if (!open || tab !== 'planner') return [];
    // On Earth the sky's brightness hides faint targets; airless worlds keep a dark sky.
    const sunAlt = isEarth ? skyCondition.sunAltDeg : null;
    const limitMag = sunAlt === null
      ? Infinity
      : skyLimitingMagnitude(sunAlt, equipFilter === 'all' ? 'telescope' : equipFilter);
    return CELESTIAL_CATALOG
      .filter((obj) => obj.id !== 'sun' && obj.id !== worldId && obj.category !== 'constellation')
      .map((obj) => computeCelestialSnapshot(obj, observer, observationDate, lang, false))
      .filter((snap) => snap.positionAvailable)
      .filter((snap) => worldId === 'jwst_l2' || snap.altDeg >= 8)
      .filter((snap) => {
        if (equipFilter === 'naked_eye') return snap.mag !== null && snap.mag <= 4.2;
        if (equipFilter === 'binoculars') return snap.mag !== null && snap.mag <= 8.0;
        if (equipFilter === 'telescope') {
          return (snap.mag !== null && snap.mag >= 3.5)
            || ['galaxy', 'nebula', 'exotic'].includes(snap.obj.category);
        }
        return true;
      })
      .filter((snap) => {
        if (sunAlt === null) return true;
        // Nothing can be picked out in the Sun's glare while it is up or barely set.
        if (
          sunAlt > -6
          && skyCondition.sunRaDeg !== null
          && skyCondition.sunDecDeg !== null
          && snap.raDeg !== null
          && snap.decDeg !== null
          && angularSeparationDeg(snap.raDeg, snap.decDeg, skyCondition.sunRaDeg, skyCondition.sunDecDeg) < 10
        ) return false;
        if (['galaxy', 'nebula', 'cluster'].includes(snap.obj.category) && !extendedObjectsVisible(sunAlt)) return false;
        // On Earth a target needs a known brightness to be worth recommending.
        return snap.mag !== null && snap.mag <= limitMag;
      })
      .sort((a, b) => {
        const altScoreA = Math.min(a.altDeg, 75) - (a.mag ?? 5) * 4.2;
        const altScoreB = Math.min(b.altDeg, 75) - (b.mag ?? 5) * 4.2;
        return altScoreB - altScoreA;
      })
      .slice(0, 18);
  }, [open, tab, equipFilter, observer, observationDate, worldId, lang, isEarth, skyCondition]);

  // 2. Events Timeline
  const eventsTimeline = useMemo(() => {
    if (!open || tab !== 'events') return [];
    const all = computeAstronomicalEventTimeline(observationDate);
    return eventCat === 'all' ? all : all.filter((e) => e.category === eventCat);
  }, [open, tab, observationDate, eventCat]);

  // 3. Space Missions Live State
  const selectedMission = useMemo(
    () => SPACE_MISSIONS.find((m) => m.id === selectedMissionId) ?? SPACE_MISSIONS[0],
    [selectedMissionId]
  );
  const missionState = useMemo(
    () => computeMissionLiveState(selectedMission, observationDate),
    [selectedMission, observationDate]
  );

  // 4. Optics Computation
  const selectedEyepiece =
    EYEPIECE_PRESETS.find((e) => e.id === eyepieceId) ?? EYEPIECE_PRESETS[1];
  const selectedSensor =
    CAMERA_SENSOR_PRESETS.find((s) => s.id === sensorId) ?? CAMERA_SENSOR_PRESETS[1];
  const opticalMetrics = useMemo(
    () =>
      computeOpticalMetrics({
        apertureMm,
        focalLengthMm,
        barlowFactor,
        eyepieceMm: selectedEyepiece.focalLengthMm,
        eyepieceAfovDeg: selectedEyepiece.afovDeg,
        sensor: selectedSensor,
      }),
    [apertureMm, focalLengthMm, barlowFactor, selectedEyepiece, selectedSensor]
  );
  const selectedOpticsTarget =
    OPTICS_TARGETS.find((t) => t.id === opticsTargetId) ?? OPTICS_TARGETS[2];
  const targetArcmin = parseAngularSizeArcmin(selectedOpticsTarget.angular);

  const toggleObsItem = (id: string) => {
    setObsList((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const exportObservingPlan = (format: 'md' | 'json') => {
    const items = obsList
      .map((id) => CELESTIAL_CATALOG.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((obj) => {
        const snap = computeCelestialSnapshot(obj, observer, observationDate, lang);
        return {
          id: obj.id,
          name: lang === 'zh' ? obj.nameZh : obj.nameEn,
          designation: obj.designation,
          category: obj.category,
          magnitude: snap.mag,
          altitudeDeg: snap.altDeg !== null ? Number(snap.altDeg.toFixed(1)) : null,
          azimuthDeg: snap.azDeg !== null ? Number(snap.azDeg.toFixed(1)) : null,
          distance: snap.distanceText,
          rise: snap.rts?.rise ? formatTimeInZone(snap.rts.rise, observerPlace, observerWeather) : null,
          set: snap.rts?.set ? formatTimeInZone(snap.rts.set, observerPlace, observerWeather) : null,
        };
      });

    let content: string;
    let mime: string;
    let ext: string;

    if (format === 'json') {
      content = JSON.stringify(
        {
          generatedBy: APP_NAME,
          observerLocation: {
            worldId,
            name: placeDisplayName(observerPlace, lang),
            lat: observerPlace.lat,
            lon: observerPlace.lon,
          },
          observationUtc: observationDate.toISOString(),
          skyConditions: skyCondition,
          targets: items,
        },
        null,
        2
      );
      mime = 'application/json';
      ext = 'json';
    } else {
      const lines = [
        `# ${APP_NAME} Observing Plan — ${placeDisplayName(observerPlace, lang)}`,
        `- **Date/Time**: ${formatDateInZone(observationDate, observerPlace, observerWeather)} ${formatTimeInZone(observationDate, observerPlace, observerWeather)}`,
        `- **Coordinates**: ${observerPlace.lat.toFixed(4)}°, ${observerPlace.lon.toFixed(4)}°`,
        `- **Sky conditions**: ${skyCondition.verdictEn}`,
        ...(skyCondition.score === null ? [] : [`- **Observing Quality Score**: ${skyCondition.score}/100`]),
        ...(isEarth ? [`- **Hourly cloud cover (Open-Meteo)**: ${skyCondition.cloudPct !== null ? `${skyCondition.cloudPct}%` : 'Unavailable'}`] : []),
        '',
        '| Target | Designation | Mag | Alt | Az | Rise / Set | Distance |',
        '| --- | --- | --- | --- | --- | --- | --- |',
        ...items.map(
          (it) =>
            `| ${it.name} | ${it.designation} | ${it.magnitude ?? '—'} | ${it.altitudeDeg === null ? '—' : `${it.altitudeDeg}°`} | ${it.azimuthDeg === null ? '—' : `${it.azimuthDeg}°`} | ${it.rise ?? '—'} / ${it.set ?? '—'} | ${it.distance} |`
        ),
      ];
      content = lines.join('\n');
      mime = 'text/markdown;charset=utf-8';
      ext = 'md';
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `parallax-pulse-observing-plan.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!open) return null;

  const tabs: Array<{ id: ExploreTabId; labelEn: string; labelZh: string; icon: typeof Sparkles }> = [
    { id: 'planner', labelEn: 'Observing Planner', labelZh: '观测规划', icon: Eye },
    { id: 'events', labelEn: 'Earth Events', labelZh: '地球天象', icon: Calendar },
    { id: 'missions', labelEn: 'Space Missions', labelZh: '深空任务', icon: Rocket },
    { id: 'optics', labelEn: 'Telescope & FOV', labelZh: '望远镜光学', icon: Telescope },
    { id: 'tours', labelEn: 'Guided Tours', labelZh: '宇宙导览', icon: Compass },
  ];

  // SVG Framing calculations for Optics tab
  const maxViewArcmin = Math.max(
    opticalMetrics.tfovArcmin,
    opticalMetrics.sensorFovWidthArcmin,
    targetArcmin.majorArcmin * 1.35,
    4
  );
  const svgSize = 240;
  const pxPerArcmin = (svgSize * 0.42) / (maxViewArcmin / 2);
  const eyepieceR = Math.min(svgSize * 0.46, Math.max(8, (opticalMetrics.tfovArcmin / 2) * pxPerArcmin));
  const sensorW = Math.min(svgSize * 0.9, Math.max(6, opticalMetrics.sensorFovWidthArcmin * pxPerArcmin));
  const sensorH = Math.min(svgSize * 0.9, Math.max(6, opticalMetrics.sensorFovHeightArcmin * pxPerArcmin));
  const targetRx = Math.max(2.5, (targetArcmin.majorArcmin / 2) * pxPerArcmin);
  const targetRy = Math.max(2.5, (targetArcmin.minorArcmin / 2) * pxPerArcmin);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-md sm:items-center sm:p-5"
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'zh' ? '宇宙探索与观测规划中心' : 'Explore Universe Hub'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-[22px] border border-white/[0.1] bg-[#1C1C1E] text-starlight shadow-2xl sm:h-[min(52rem,92dvh)] sm:rounded-[22px]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 pb-3 pt-5">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight text-starlight">
              {lang === 'zh' ? '探索' : 'Explore'}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-starlight-muted tabular-nums">
              {placeDisplayName(observerPlace, lang)} ·{' '}
              {formatDateInZone(observationDate, observerPlace, observerWeather, lang)}{' '}
              {formatTimeInZone(observationDate, observerPlace, observerWeather)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-starlight-muted transition-colors hover:bg-white/[0.06] hover:text-starlight"
            aria-label={lang === 'zh' ? '关闭' : 'Close'}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="border-b border-white/[0.08] px-6 pb-4">
        <div className="flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-[9px] bg-[#767680]/[0.24] p-0.5">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                aria-pressed={active}
                title={lang === 'zh' ? item.labelZh : item.labelEn}
                className={`flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[7px] px-3 text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
                    : 'text-starlight hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className={active ? '' : 'max-sm:sr-only'}>{lang === 'zh' ? item.labelZh : item.labelEn}</span>
              </button>
            );
          })}
        </div>
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {/* TAB 1: TONIGHT'S SKY & OBSERVATION PLANNER */}
          {tab === 'planner' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-8">
                {/* Conditions Summary Banner */}
                <div className="rounded-xl bg-[#2C2C2E] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-medium text-starlight-dim">
                        {skyCondition.score === null
                          ? lang === 'zh' ? '天空状况' : 'Sky conditions'
                          : lang === 'zh' ? '观测条件评分' : 'Observing score'}
                      </div>
                      <div className="mt-1 flex items-baseline gap-3">
                        {skyCondition.score !== null && (
                          <span className="font-mono text-2xl font-semibold text-[#409CFF] tabular-nums">
                            {skyCondition.score}/100
                          </span>
                        )}
                        <span className="text-sm font-medium text-starlight">
                          {lang === 'zh' ? skyCondition.verdictZh : skyCondition.verdictEn}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-4 font-mono text-xs text-starlight-muted tabular-nums">
                      {isEarth && (
                        <div>
                          <span className="text-starlight-dim">{lang === 'zh' ? '本小时云量 ' : 'Clouds this hour '}</span>
                          <span className="text-starlight">
                            {skyCondition.cloudPct !== null ? `${skyCondition.cloudPct}%` : lang === 'zh' ? '无数据' : 'Unavailable'}
                          </span>
                        </div>
                      )}
                      {skyCondition.moonPhasePct !== null && (
                        <div>
                          <span className="text-starlight-dim">{lang === 'zh' ? '月面受照 ' : 'Moon lit '}</span>
                          <span className="text-starlight">{skyCondition.moonPhasePct}%</span>
                        </div>
                      )}
                      <div>
                        <span className="text-starlight-dim">{lang === 'zh' ? '太阳高度 ' : 'Sun altitude '}</span>
                        <span className="text-starlight">{skyCondition.sunAltDeg?.toFixed(1) ?? '—'}°</span>
                      </div>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[11px] leading-relaxed text-starlight-dim">
                    {!isEarth
                      ? lang === 'zh' ? '异星站点使用 UTC 与近似几何模型。' : 'Off-world sites use UTC and approximate geometry.'
                      : skyCondition.score === null
                      ? lang === 'zh' ? '所选时段暂无云量资料。' : 'Cloud data is unavailable for the selected hour.'
                      : lang === 'zh'
                      ? '评分权重：所选小时 Open-Meteo 云量 50%，暮光 30%，月光 20%。'
                      : 'Score weights: 50% selected-hour Open-Meteo clouds, 30% twilight and 20% moonlight.'}
                  </p>
                </div>

                {/* Equipment Filter Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div role="group" aria-label={lang === 'zh' ? '观测器材' : 'Equipment'} className="flex w-full items-center gap-0.5 rounded-[9px] bg-[#767680]/[0.24] p-0.5 sm:w-auto">
                    {(
                      [
                        ['all', 'All', '全部'],
                        ['naked_eye', 'Naked eye', '肉眼'],
                        ['binoculars', 'Binoculars', '双筒'],
                        ['telescope', 'Telescope', '望远镜'],
                      ] as const
                    ).map(([id, en, zh]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setEquipFilter(id)}
                        aria-pressed={equipFilter === id}
                        className={`h-7 flex-1 whitespace-nowrap rounded-[7px] px-3 text-[13px] font-medium transition-colors sm:flex-none ${
                          equipFilter === id
                            ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
                            : 'text-starlight hover:text-white'
                        }`}
                      >
                        {lang === 'zh' ? zh : en}
                      </button>
                    ))}
                  </div>
                  <span className="font-mono text-[11px] text-starlight-dim tabular-nums">
                    {rankedTargets.length} {worldId === 'jwst_l2'
                      ? lang === 'zh' ? '个空间视角目标' : 'targets from this viewpoint'
                      : lang === 'zh' ? '个地平线 8° 以上推荐目标' : 'targets above +8° alt'}
                  </span>
                </div>

                {/* Ranked Visible Targets */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {rankedTargets.map((snap) => {
                    const inList = obsList.includes(snap.obj.id);
                    return (
                      <div
                        key={snap.obj.id}
                        className="flex items-center gap-3 rounded-xl bg-[#2C2C2E] p-3 hover:bg-[#3A3A3C]"
                      >
                        <CelestialThumbnail obj={snap.obj} size={42} phaseFraction={snap.phaseFraction ?? 0.65} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onSelectObject(snap.obj.id, false);
                                onClose();
                              }}
                              className="truncate text-left font-display text-sm font-semibold text-starlight hover:text-[#409CFF]"
                            >
                              {lang === 'zh' ? snap.obj.nameZh : snap.obj.nameEn}
                            </button>
                            <span className="shrink-0 font-mono text-[11px] text-[#30D158] tabular-nums">
                              {snap.altDeg >= 0 ? '+' : ''}{snap.altDeg.toFixed(0)}° {compassLabel(snap.azDeg, lang)}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-starlight-dim tabular-nums">
                            {snap.obj.designation} · mag {snap.mag !== null ? snap.mag.toFixed(1) : '—'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleObsItem(snap.obj.id)}
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                            inList
                              ? 'bg-[#30D158] text-black'
                              : 'bg-[#0A84FF]/20 text-[#409CFF] hover:bg-[#0A84FF]/30'
                          }`}
                          title={lang === 'zh' ? '加入或移出观测清单' : 'Toggle in observing list'}
                        >
                          {inList ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <Plus className="h-4 w-4" strokeWidth={2.5} />}
                        </button>
                      </div>
                    );
                  })}
                </div>
                {rankedTargets.length === 0 && (
                  <p className="rounded-xl border border-white/[0.08] px-4 py-6 text-center text-sm text-starlight-muted">
                    {lang === 'zh'
                      ? '以这种器材，目前天空太亮，看不到推荐目标。试试更强的器材或换到夜间。'
                      : 'The sky is too bright to see any targets with this equipment. Try stronger optics or a later hour.'}
                  </p>
                )}
              </div>

              {/* Right Column: Custom Observing List & Export */}
              <div className="flex flex-col rounded-xl bg-[#2C2C2E] p-4 lg:col-span-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-starlight">
                    {lang === 'zh' ? '我的观测清单' : 'My Observing Plan'} ({obsList.length})
                  </h3>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => exportObservingPlan('md')}
                      disabled={obsList.length === 0}
                      className="flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#1C1C1E] px-2.5 py-1 text-[11px] font-medium text-starlight hover:border-[#0A84FF]/40 disabled:opacity-40"
                    >
                      <Download className="h-3 w-3" />
                      <span>MD</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportObservingPlan('json')}
                      disabled={obsList.length === 0}
                      className="flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#1C1C1E] px-2.5 py-1 text-[11px] font-medium text-starlight hover:border-[#0A84FF]/40 disabled:opacity-40"
                    >
                      <Download className="h-3 w-3" />
                      <span>JSON</span>
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex-1 space-y-2 overflow-y-auto">
                  {obsList.length === 0 ? (
                    <p className="py-8 text-center text-xs text-starlight-dim">
                      {lang === 'zh'
                        ? '点击左侧目标的 + 按钮添加观测清单。'
                        : 'Click + on any target to build your custom observing session.'}
                    </p>
                  ) : (
                    obsList.map((id) => {
                      const obj = CELESTIAL_CATALOG.find((c) => c.id === id);
                      if (!obj) return null;
                      const snap = computeCelestialSnapshot(obj, observer, observationDate, lang);
                      return (
                        <div
                          key={id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#1C1C1E] px-3 py-2"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectObject(obj.id, false);
                              onClose();
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="truncate text-xs font-medium text-starlight hover:text-[#409CFF]">
                              {lang === 'zh' ? obj.nameZh : obj.nameEn}
                            </div>
                            <div className="font-mono text-[11px] text-starlight-dim tabular-nums">
                              {!snap.positionAvailable
                                ? snap.visibilityLabel
                                : `${snap.altDeg >= 0 ? '+' : ''}${snap.altDeg.toFixed(0)}° · ${compassLabel(snap.azDeg, lang)} · ${snap.distanceText}`}
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleObsItem(id)}
                            className="text-starlight-dim hover:text-[#FF453A]"
                            aria-label="Remove target"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ASTRONOMICAL EVENTS & TIME MACHINE */}
          {tab === 'events' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', 'All Events', '全部天象'],
                      ['eclipse', 'Eclipses', '日月食'],
                      ['planetary', 'Oppositions & Elongations', '冲日与大距'],
                      ['meteor_shower', 'Meteor Showers', '流星雨'],
                      ['moon_phase', 'Lunar Phases', '月相'],
                      ['season', 'Seasons', '节气'],
                    ] as const
                  ).map(([id, en, zh]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setEventCat(id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        eventCat === id
                          ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
                          : 'text-starlight-muted hover:bg-white/[0.05] hover:text-starlight'
                      }`}
                    >
                      {lang === 'zh' ? zh : en}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[11px] text-starlight-dim">
                  {lang === 'zh'
                    ? '所有时刻均由实时星历方程解算，非硬编码'
                    : 'Computed dynamically via VSOP87/ELP2000 & IMO calendar'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {eventsTimeline.map((ev) => (
                  <div
                    key={ev.id}
                    className={`flex flex-col justify-between rounded-xl border p-4 ${
                      ev.highlight
                        ? 'border-[#FF9F0A]/35 bg-[#FF9F0A]/[0.05]'
                        : 'border-white/[0.07] bg-[#2C2C2E]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display text-sm font-semibold text-starlight">
                            {lang === 'zh' ? ev.titleZh : ev.titleEn}
                          </h3>
                          <p className="mt-0.5 font-mono text-[11px] text-[#409CFF] tabular-nums">
                            {formatDateInZone(ev.date, observerPlace, observerWeather, lang)} ·{' '}
                            {formatTimeInZone(ev.date, observerPlace, observerWeather)} (
                            {ev.date.toISOString().slice(0, 16).replace('T', ' ')} UTC)
                          </p>
                        </div>
                      </div>
                      <p className="mt-2 text-xs font-medium text-starlight-muted">
                        {lang === 'zh' ? ev.subtitleZh : ev.subtitleEn}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-starlight-dim">
                        {lang === 'zh' ? ev.detailZh : ev.detailEn}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-3">
                      <span className="font-mono text-[11px] text-starlight-dim">
                        {lang === 'zh' ? ev.provenanceZh : ev.provenanceEn}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToEvent(ev.date, ev.focusBodyId, false);
                            onClose();
                          }}
                          className="flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#1C1C1E] px-2.5 py-1 text-[11px] font-medium text-starlight hover:border-[#0A84FF]/40 hover:text-[#409CFF]"
                        >
                          <Clock className="h-3 w-3" />
                          <span>{lang === 'zh' ? '星空跳转' : 'Sky View'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToEvent(ev.date, ev.focusBodyId, true);
                            onClose();
                          }}
                          className="flex items-center gap-1 rounded-md bg-[#0A84FF]/15 px-2.5 py-1 text-[11px] font-medium text-[#409CFF] hover:bg-[#0A84FF]/25"
                        >
                          <Sparkles className="h-3 w-3" />
                          <span>{lang === 'zh' ? '3D 模拟' : '3D Solar'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: SPACE MISSIONS EXPLORER */}
          {tab === 'missions' && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-1.5 lg:col-span-4">
                {SPACE_MISSIONS.map((m) => {
                  const active = m.id === selectedMission.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMissionId(m.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-3 text-left transition-colors ${
                        active
                          ? 'border-[#0A84FF]/45 bg-[#0A84FF]/[0.09]'
                          : 'border-white/[0.06] bg-[#2C2C2E] hover:border-white/[0.14]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-display text-sm font-semibold text-starlight">
                          {lang === 'zh' ? m.nameZh : m.nameEn}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-starlight-dim">
                          {m.agency} · {m.launchDateIso.slice(0, 4)}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-[11px] ${
                          m.status === 'active'
                            ? 'text-[#30D158]'
                            : m.status === 'en_route'
                            ? 'text-[#FF9F0A]'
                            : 'text-starlight-dim'
                        }`}
                      >
                        {m.status === 'active'
                          ? lang === 'zh'
                            ? '运行中'
                            : 'Active'
                          : m.status === 'en_route'
                          ? lang === 'zh'
                            ? '巡航中'
                            : 'En Route'
                          : lang === 'zh'
                          ? '已收官'
                          : 'Completed'}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl bg-[#2C2C2E] p-5 lg:col-span-8">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
                  <div>
                    <div className="font-mono text-[11px] text-[#409CFF]">
                      {selectedMission.agency} · {lang === 'zh' ? selectedMission.targetLabelZh : selectedMission.targetLabelEn}
                    </div>
                    <h3 className="mt-1 font-display text-xl font-semibold text-starlight">
                      {lang === 'zh' ? selectedMission.nameZh : selectedMission.nameEn}
                    </h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-starlight-muted">
                      {lang === 'zh' ? selectedMission.summaryZh : selectedMission.summaryEn}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectObject(
                          selectedMission.id === 'jwst' ? 'earth' : selectedMission.targetBodyId,
                          true
                        );
                        onClose();
                      }}
                      className="rounded-lg bg-[#0A84FF] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                    >
                      {lang === 'zh' ? '在太阳系中查看' : 'Show in Solar System'}
                    </button>
                    {selectedMission.id === 'jwst' && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectWorld('jwst_l2');
                          onClose();
                        }}
                        className="rounded-lg border border-[#5E5CE6]/40 bg-[#5E5CE6]/15 px-3.5 py-2 text-xs font-medium text-[#8E8CFF] hover:bg-[#5E5CE6]/25"
                      >
                        {lang === 'zh' ? '切换到 L2 深空视角' : 'Observe from JWST L2'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Live Ephemeris Telemetry */}
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-white/[0.06] bg-[#1C1C1E] p-3">
                    <div className="text-[11px] text-starlight-dim">
                      {lang === 'zh' ? '日心距离' : 'Heliocentric Distance'}
                    </div>
                    <div className="mt-1 font-mono text-base font-semibold text-starlight tabular-nums">
                      {missionState.helioDistAU.toFixed(3)} AU
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#1C1C1E] p-3">
                    <div className="text-[11px] text-starlight-dim">
                      {lang === 'zh' ? '距地球距离' : 'Range from Earth'}
                    </div>
                    <div className="mt-1 font-mono text-base font-semibold text-[#409CFF] tabular-nums">
                      {missionState.earthDistAU < 0.02
                        ? `${Math.round(missionState.earthDistAU * 149_597_870.7).toLocaleString()} km`
                        : `${missionState.earthDistAU.toFixed(3)} AU`}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#1C1C1E] p-3">
                    <div className="text-[11px] text-starlight-dim">
                      {lang === 'zh' ? '单程光行时延' : 'One-Way Light Time'}
                    </div>
                    <div className="mt-1 font-mono text-base font-semibold text-[#FF9F0A] tabular-nums">
                      {formatLightTime(missionState.earthDistAU * 149_597_870.7, lang)}
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div>
                    <h4 className="text-xs font-semibold text-starlight-dim">
                      {lang === 'zh' ? '科学目标' : 'Scientific Objectives'}
                    </h4>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-starlight-muted">
                      {(lang === 'zh' ? selectedMission.objectivesZh : selectedMission.objectivesEn).map(
                        (obj, idx) => (
                          <li key={idx} className="flex gap-2">
                            <span className="text-[#409CFF]">·</span>
                            <span>{obj}</span>
                          </li>
                        )
                      )}
                    </ul>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-starlight-dim">
                      {lang === 'zh' ? '关键里程碑' : 'Mission Timeline'}
                    </h4>
                    <ol className="mt-2 space-y-2 border-l border-white/[0.1] pl-3.5 text-xs">
                      {selectedMission.milestones.map((ms, idx) => (
                        <li key={idx}>
                          <span className="font-mono font-semibold text-[#FF9F0A] tabular-nums">
                            {ms.year}
                          </span>
                          <span className="ml-2 text-starlight-muted">
                            {lang === 'zh' ? ms.labelZh : ms.labelEn}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                <p className="mt-4 border-t border-white/[0.06] pt-3 text-[11px] text-starlight-dim">
                  {lang === 'zh' ? '轨道模型说明：' : 'Trajectory provenance: '}
                  {lang === 'zh' ? selectedMission.provenanceNoteZh : selectedMission.provenanceNoteEn}
                </p>
              </div>
            </div>
          )}

          {/* TAB 4: TELESCOPE & ASTROPHOTOGRAPHY OPTICS SIMULATOR */}
          {tab === 'optics' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-xs">
                    <span className="text-starlight-dim">
                      {lang === 'zh' ? '望远镜预设' : 'Telescope Preset'}
                    </span>
                    <select
                      value={scopeId}
                      onChange={(e) => {
                        const preset = TELESCOPE_PRESETS.find((p) => p.id === e.target.value);
                        setScopeId(e.target.value);
                        if (preset) {
                          setApertureMm(preset.apertureMm);
                          setFocalLengthMm(preset.focalLengthMm);
                        }
                      }}
                      className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#000000] px-3 text-xs text-starlight focus:border-[#0A84FF] focus:outline-none"
                    >
                      {TELESCOPE_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {lang === 'zh' ? p.nameZh : p.nameEn}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <span className="text-starlight-dim">
                      {lang === 'zh' ? '目标构图参考' : 'Framing Target'}
                    </span>
                    <select
                      value={opticsTargetId}
                      onChange={(e) => setOpticsTargetId(e.target.value)}
                      className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#000000] px-3 text-xs text-starlight focus:border-[#0A84FF] focus:outline-none"
                    >
                      {OPTICS_TARGETS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {lang === 'zh' ? t.labelZh : t.labelEn}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Custom Aperture, Focal Length & Barlow */}
                <div className="grid grid-cols-1 gap-3 rounded-xl bg-[#2C2C2E] p-4 sm:grid-cols-3">
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="text-starlight-dim">{lang === 'zh' ? '口径' : 'Aperture'}</span>
                      <span className="font-mono text-starlight tabular-nums">{apertureMm} mm</span>
                    </div>
                    <input
                      type="range"
                      min={40}
                      max={400}
                      step={5}
                      value={apertureMm}
                      aria-label={lang === 'zh' ? '口径' : 'Aperture'}
                      onChange={(e) => setApertureMm(Number(e.target.value))}
                      className="mt-2 w-full accent-[#0A84FF]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="text-starlight-dim">{lang === 'zh' ? '焦距' : 'Focal Length'}</span>
                      <span className="font-mono text-starlight tabular-nums">{focalLengthMm} mm</span>
                    </div>
                    <input
                      type="range"
                      min={150}
                      max={3500}
                      step={25}
                      value={focalLengthMm}
                      aria-label={lang === 'zh' ? '焦距' : 'Focal length'}
                      onChange={(e) => setFocalLengthMm(Number(e.target.value))}
                      className="mt-2 w-full accent-[#0A84FF]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="text-starlight-dim">{lang === 'zh' ? '巴洛增倍镜' : 'Barlow Lens'}</span>
                      <span className="font-mono text-starlight tabular-nums">{barlowFactor}×</span>
                    </div>
                    <div className="mt-2 flex gap-0.5 rounded-[9px] bg-[#767680]/[0.24] p-0.5">
                      {[1, 1.5, 2, 3].map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setBarlowFactor(f)}
                          aria-pressed={barlowFactor === f}
                          className={`flex-1 rounded-[7px] py-1 text-xs font-medium tabular-nums ${
                            barlowFactor === f
                              ? 'bg-[#636366] text-white shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
                              : 'text-starlight hover:text-white'
                          }`}
                        >
                          {f}×
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Eyepiece & Camera Sensor Selectors */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1.5 text-xs">
                    <span className="text-starlight-dim">{lang === 'zh' ? '目镜规格' : 'Visual Eyepiece'}</span>
                    <select
                      value={eyepieceId}
                      onChange={(e) => setEyepieceId(e.target.value)}
                      className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#000000] px-3 text-xs text-starlight focus:border-[#0A84FF] focus:outline-none"
                    >
                      {EYEPIECE_PRESETS.map((ep) => (
                        <option key={ep.id} value={ep.id}>
                          {ep.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1.5 text-xs">
                    <span className="text-starlight-dim">{lang === 'zh' ? '天文相机传感器' : 'Imaging Sensor'}</span>
                    <select
                      value={sensorId}
                      onChange={(e) => setSensorId(e.target.value)}
                      className="h-9 w-full rounded-lg border border-white/[0.1] bg-[#000000] px-3 text-xs text-starlight focus:border-[#0A84FF] focus:outline-none"
                    >
                      {CAMERA_SENSOR_PRESETS.map((sn) => (
                        <option key={sn.id} value={sn.id}>
                          {sn.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Computed Optical Telemetry Grid */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-lg border border-white/[0.06] bg-[#2C2C2E] p-3">
                    <div className="text-[11px] text-starlight-dim">{lang === 'zh' ? '放大倍率' : 'Magnification'}</div>
                    <div className={`mt-1 font-mono text-sm font-semibold tabular-nums ${opticalMetrics.overMagnified ? 'text-[#FF9F0A]' : 'text-starlight'}`}>
                      {opticalMetrics.magnification.toFixed(0)}×
                    </div>
                    <div className="font-mono text-[11px] text-starlight-dim">
                      max {opticalMetrics.maxUsefulMag}×
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#2C2C2E] p-3">
                    <div className="text-[11px] text-starlight-dim">{lang === 'zh' ? '目镜真实视场' : 'Eyepiece TFOV'}</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-[#409CFF] tabular-nums">
                      {opticalMetrics.tfovDeg >= 1
                        ? `${opticalMetrics.tfovDeg.toFixed(2)}°`
                        : `${opticalMetrics.tfovArcmin.toFixed(1)}′`}
                    </div>
                    <div className="font-mono text-[11px] text-starlight-dim">
                      f/{opticalMetrics.focalRatio.toFixed(1)} · EP {opticalMetrics.exitPupilMm.toFixed(1)}mm
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#2C2C2E] p-3">
                    <div className="text-[11px] text-starlight-dim">{lang === 'zh' ? '道斯衍射极限' : 'Dawes Limit'}</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-starlight tabular-nums">
                      {opticalMetrics.dawesLimitArcsec.toFixed(2)}″
                    </div>
                    <div className="font-mono text-[11px] text-starlight-dim">
                      Lim mag {opticalMetrics.limitingMagDarkSky.toFixed(1)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/[0.06] bg-[#2C2C2E] p-3">
                    <div className="text-[11px] text-starlight-dim">{lang === 'zh' ? '相机解析率' : 'Plate Scale'}</div>
                    <div className="mt-1 font-mono text-sm font-semibold text-[#8E8CFF] tabular-nums">
                      {opticalMetrics.imageScaleArcsecPerPx.toFixed(2)}″/px
                    </div>
                    <div className="font-mono text-[11px] text-starlight-dim">
                      {(opticalMetrics.sensorFovWidthArcmin / 60).toFixed(2)}° × {(opticalMetrics.sensorFovHeightArcmin / 60).toFixed(2)}°
                    </div>
                  </div>
                </div>

                {opticalMetrics.overMagnified && (
                  <p className="rounded-lg border border-[#FF9F0A]/30 bg-[#FF9F0A]/10 px-3 py-2 text-xs text-[#FF9F0A]">
                    {lang === 'zh'
                      ? `当前倍率 (${opticalMetrics.magnification.toFixed(0)}×) 超出 ${apertureMm}mm 口径的物理衍射上限 (${opticalMetrics.maxUsefulMag}×)，目视画面将变暗且不会增加真实细节。`
                      : `Current magnification (${opticalMetrics.magnification.toFixed(0)}×) exceeds the 2×/mm diffraction ceiling (${opticalMetrics.maxUsefulMag}×) for a ${apertureMm}mm aperture; image brightness drops without revealing new detail.`}
                  </p>
                )}
                <p className="text-[11px] text-starlight-dim">
                  {lang === 'zh' ? opticalMetrics.samplingNoteZh : opticalMetrics.samplingNoteEn}
                </p>
              </div>

              {/* Right Column: Live True-Scale SVG Framing Simulator */}
              <div className="flex flex-col items-center justify-center rounded-xl border border-white/[0.08] bg-[#000000] p-5 lg:col-span-5">
                <div className="mb-2 text-center font-mono text-[11px] text-starlight-muted">
                  {lang === 'zh' ? '真实角直径视场构图预览' : 'True Angular Scale FOV Preview'}
                </div>
                <svg
                  width={svgSize}
                  height={svgSize}
                  viewBox={`0 0 ${svgSize} ${svgSize}`}
                  className="rounded-xl border border-white/[0.08] bg-[#000000]"
                >
                  {/* Target angular scale projection */}
                  <g transform={`translate(${svgSize / 2}, ${svgSize / 2})`}>
                    {selectedOpticsTarget.kind === 'ring' ? (
                      <>
                        <ellipse
                          cx={0}
                          cy={0}
                          rx={targetRx}
                          ry={Math.max(1.5, targetRx * 0.3)}
                          transform="rotate(-22)"
                          fill="none"
                          stroke={selectedOpticsTarget.color}
                          strokeWidth={1.6}
                          strokeOpacity={0.85}
                        />
                        <circle cx={0} cy={0} r={Math.max(1.8, targetRx * 0.45)} fill={selectedOpticsTarget.color} />
                      </>
                    ) : (
                      <ellipse
                        cx={0}
                        cy={0}
                        rx={targetRx}
                        ry={targetRy}
                        transform={selectedOpticsTarget.kind === 'ellipse' ? 'rotate(-32)' : undefined}
                        fill={selectedOpticsTarget.color}
                        fillOpacity={selectedOpticsTarget.kind === 'disc' ? 0.85 : 0.35}
                        stroke={selectedOpticsTarget.color}
                        strokeOpacity={0.8}
                        strokeWidth={1}
                      />
                    )}

                    {/* Circular Eyepiece TFOV */}
                    <circle
                      cx={0}
                      cy={0}
                      r={eyepieceR}
                      fill="none"
                      stroke="#60C5FF"
                      strokeWidth={1.3}
                      strokeDasharray="4 3"
                    />

                    {/* Rectangular Camera Sensor FOV */}
                    <rect
                      x={-sensorW / 2}
                      y={-sensorH / 2}
                      width={sensorW}
                      height={sensorH}
                      fill="none"
                      stroke="#9A8CFF"
                      strokeWidth={1.3}
                    />
                  </g>
                </svg>

                <div className="mt-3 flex flex-wrap justify-center gap-4 font-mono text-[11px] text-starlight-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full border border-[#0A84FF]" />
                    {lang === 'zh' ? '目镜视场圈' : 'Eyepiece TFOV'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="inline-block h-2 w-3 border border-[#5E5CE6]" />
                    {lang === 'zh' ? '相机画幅' : 'Sensor Frame'}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: selectedOpticsTarget.color }}
                    />
                    {selectedOpticsTarget.angular}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: GUIDED UNIVERSE TOURS */}
          {tab === 'tours' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {GUIDED_UNIVERSE_TOURS.map((tour) => (
                <div
                  key={tour.id}
                  className="flex flex-col justify-between rounded-xl bg-[#2C2C2E] p-5"
                >
                  <div>
                    <h3 className="font-display text-base font-semibold text-starlight">
                      {lang === 'zh' ? tour.titleZh : tour.titleEn}
                    </h3>
                    <p className="mt-0.5 text-xs text-starlight-dim">
                      {lang === 'zh' ? `${tour.stops.length} 站` : `${tour.stops.length} stops`}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-starlight-muted">
                      {lang === 'zh' ? tour.subtitleZh : tour.subtitleEn}
                    </p>
                    <ol className="mt-4 space-y-2 border-t border-white/[0.06] pt-3 text-xs text-starlight-dim">
                      {tour.stops.map((st, idx) => (
                        <li key={st.id} className="flex gap-2">
                          <span className="font-mono text-[#409CFF]">{idx + 1}.</span>
                          <span className="text-starlight-muted">
                            {lang === 'zh' ? st.titleZh : st.titleEn}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onStartTour(tour);
                      onClose();
                    }}
                    className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-[#0A84FF] px-4 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>{lang === 'zh' ? '开始导览' : 'Start Tour'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
