import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Globe,
  Play,
  Rocket,
  Search,
  Sparkles,
  Telescope,
  X,
} from 'lucide-react';
import { CELESTIAL_CATALOG, matchesCelestialQuery } from '../lib/celestialCatalog';
import type { Lang } from '../lib/i18n';
import { SPACE_MISSIONS } from '../lib/missionsData';
import {
  OBSERVER_WORLDS,
  OFFWORLD_SITE_PRESETS,
  type ObserverSitePreset,
  type ObserverWorldId,
} from '../lib/offWorldObserver';
import { GLOBAL_CITIES, cityToPlace, type PlacePoint } from '../lib/places';
import { GUIDED_UNIVERSE_TOURS, type GuidedTourDef } from '../lib/toursEngine';
import type { ExploreTabId } from './ExploreHubModal';
import { useDialogFocus } from '../lib/useDialogFocus';

interface CommandPaletteProps {
  open: boolean;
  lang: Lang;
  onClose: () => void;
  onSelectObject: (id: string, switchTo3D?: boolean) => void;
  onSelectWorldSite: (worldId: ObserverWorldId, site?: ObserverSitePreset) => void;
  onSelectCity: (place: PlacePoint) => void;
  onOpenExploreTab: (tab: ExploreTabId) => void;
  onStartTour: (tour: GuidedTourDef) => void;
  onSwitchView: (mode: 'sky' | 'solar3d' | 'scale') => void;
  onOpenLocations: () => void;
  onOpenAtlas: () => void;
  onToggleRedVision: () => void;
}

interface PaletteResult {
  id: string;
  groupEn: string;
  groupZh: string;
  title: string;
  subtitle: string;
  kind: 'action' | 'world' | 'object' | 'mission' | 'tour' | 'city';
  run: () => void;
}

export function CommandPalette({
  open,
  lang,
  onClose,
  onSelectObject,
  onSelectWorldSite,
  onSelectCity,
  onOpenExploreTab,
  onStartTour,
  onSwitchView,
  onOpenLocations,
  onOpenAtlas,
  onToggleRedVision,
}: CommandPaletteProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(open);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    const visualViewport = window.visualViewport;
    if (!open || !visualViewport) return;
    const syncViewport = () => {
      const { height, offsetTop: top } = visualViewport;
      setViewport((previous) => previous?.height === height && previous.top === top ? previous : { height, top });
    };
    syncViewport();
    visualViewport.addEventListener('resize', syncViewport);
    visualViewport.addEventListener('scroll', syncViewport);
    return () => {
      visualViewport.removeEventListener('resize', syncViewport);
      visualViewport.removeEventListener('scroll', syncViewport);
    };
  }, [open]);

  const results = useMemo<PaletteResult[]>(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    const list: PaletteResult[] = [];

    // 1. Quick Actions & Workspaces
    const actions: Array<{
      id: string;
      keywords: string;
      titleEn: string;
      titleZh: string;
      subEn: string;
      subZh: string;
      run: () => void;
    }> = [
      {
        id: 'act-planner',
        keywords: 'tonight sky planner observing quality weather list',
        titleEn: "Tonight's Sky & Observation Planner",
        titleZh: '今晚观测规划与暗夜评分',
        subEn: 'Ranked targets, Open-Meteo clouds, custom observing list export',
        subZh: '可见目标排序、实时云量评分与观测清单导出',
        run: () => onOpenExploreTab('planner'),
      },
      {
        id: 'act-events',
        keywords: 'events eclipse meteor shower opposition solstice time machine',
        titleEn: 'Astronomical Events & Time Machine',
        titleZh: '天象日历与宇宙时光机',
        subEn: 'Computed Solar/Lunar eclipses, oppositions, meteor showers',
        subZh: '实时解算日月食、行星冲日与流星雨极大期',
        run: () => onOpenExploreTab('events'),
      },
      {
        id: 'act-missions',
        keywords: 'space missions voyager jwst iss hubble perseverance cassini apollo',
        titleEn: 'Space Missions Explorer',
        titleZh: '深空探测器与航天任务',
        subEn: 'Live heliocentric distances, one-way light travel time, milestones',
        subZh: '实时日心距、单程光行时延与任务里程碑',
        run: () => onOpenExploreTab('missions'),
      },
      {
        id: 'act-optics',
        keywords: 'telescope eyepiece camera sensor fov astrophotography optics barlow',
        titleEn: 'Telescope & Astrophotography Optics',
        titleZh: '望远镜光学与深空构图视场模拟器',
        subEn: 'Eyepiece TFOV, CMOS sensor frame, Dawes limit & magnification',
        subZh: '目镜真实视场、相机画幅、道斯极限与放大倍率计算',
        run: () => onOpenExploreTab('optics'),
      },
      {
        id: 'act-map',
        keywords: 'world map location coordinates observatory dark sky moon mars',
        titleEn: 'Precision World & Planetary Maps',
        titleZh: '高精度全球与异星地图选点',
        subEn: 'Leaflet zoomable Earth map + Moon & Mars landing sites',
        subZh: '街区级缩放地球地图与月球/火星着陆点切换',
        run: onOpenLocations,
      },
      {
        id: 'act-atlas',
        keywords: 'atlas catalog compare black hole exoplanet galaxy nebula',
        titleEn: 'Celestial Atlas & Physical Comparison',
        titleZh: '宇宙天体百科与物理对比图集',
        subEn: 'Compare planets, exoplanets, black holes & deep-sky objects',
        subZh: '并排对比行星、系外行星、黑洞与深空天体',
        run: onOpenAtlas,
      },
      {
        id: 'act-red',
        keywords: 'night vision red mode dark adapt astronomer',
        titleEn: 'Toggle Night-Adapted Red Vision Mode',
        titleZh: '切换天文暗夜红光护眼模式',
        subEn: 'Preserves scotopic dark adaptation during telescope sessions',
        subZh: '保护暗视觉适应，适合户外望远镜夜观',
        run: onToggleRedVision,
      },
      {
        id: 'act-solar',
        keywords: '3d solar system planets orbits moons true scale',
        titleEn: 'Open 3D Solar System Simulation',
        titleZh: '进入三维太阳系仿真',
        subEn: 'Keplerian orbits, limb darkening, ring shadows & True 1:1 Scale',
        subZh: '开普勒轨道、临边昏暗、行星光环阴影与 1:1 真实尺度',
        run: () => onSwitchView('solar3d'),
      },
      {
        id: 'act-scale',
        keywords: 'universe scale ladder observable cosmic web milky way',
        titleEn: 'Open Universe Scale Explorer',
        titleZh: '进入宇宙尺度阶梯探索',
        subEn: 'Zoom from street level to the 93 Bly Observable Universe',
        subZh: '从地表街区连续跨越至 930 亿光年可观测宇宙',
        run: () => onSwitchView('scale'),
      },
    ];

    for (const a of actions) {
      const hay = `${a.titleEn} ${a.titleZh} ${a.subEn} ${a.keywords}`.toLowerCase();
      if (!q || hay.includes(q)) {
        list.push({
          id: a.id,
          groupEn: 'Workspace & Tools',
          groupZh: '工作台与工具',
          title: lang === 'zh' ? a.titleZh : a.titleEn,
          subtitle: lang === 'zh' ? a.subZh : a.subEn,
          kind: 'action',
          run: a.run,
        });
      }
    }

    // 2. Guided Tours
    for (const tour of GUIDED_UNIVERSE_TOURS) {
      const hay = `${tour.titleEn} ${tour.titleZh} ${tour.subtitleEn} tour guided`.toLowerCase();
      if (!q || hay.includes(q)) {
        list.push({
          id: `tour-${tour.id}`,
          groupEn: 'Guided Universe Tours',
          groupZh: '电影级宇宙导览',
          title: lang === 'zh' ? tour.titleZh : tour.titleEn,
          subtitle: lang === 'zh' ? tour.subtitleZh : tour.subtitleEn,
          kind: 'tour',
          run: () => onStartTour(tour),
        });
      }
    }

    // 3. Observe From Anywhere Worlds & Sites
    for (const world of OBSERVER_WORLDS) {
      const hay = `${world.nameEn} ${world.nameZh} ${world.atmosphereLabelEn} observe from`.toLowerCase();
      if (!q || hay.includes(q)) {
        list.push({
          id: `world-${world.id}`,
          groupEn: 'Observe From Anywhere',
          groupZh: '跨星球观星视点',
          title: `${lang === 'zh' ? '观测视点：' : 'Observe from '}${lang === 'zh' ? world.nameZh : world.nameEn}`,
          subtitle: lang === 'zh' ? world.atmosphereLabelZh : world.atmosphereLabelEn,
          kind: 'world',
          run: () => onSelectWorldSite(world.id),
        });
      }
    }
    if (q) {
      for (const site of OFFWORLD_SITE_PRESETS) {
        const hay = `${site.nameEn} ${site.nameZh} ${site.regionEn} ${site.worldId}`.toLowerCase();
        if (hay.includes(q)) {
          list.push({
            id: `site-${site.id}`,
            groupEn: 'Planetary Landing Sites',
            groupZh: '异星着陆点',
            title: lang === 'zh' ? site.nameZh : site.nameEn,
            subtitle: lang === 'zh' ? site.regionZh : site.regionEn,
            kind: 'world',
            run: () => onSelectWorldSite(site.worldId, site),
          });
        }
      }
    }

    // 4. Celestial Atlas Objects
    const matchedObjects = CELESTIAL_CATALOG.filter((obj) => {
      if (!q) {
        return ['saturn', 'jupiter', 'sgr-a-star', 'proxima-b', 'm31', 'm42', 'm87-star', 'crab-pulsar'].includes(obj.id);
      }
      return matchesCelestialQuery(obj, q);
    }).slice(0, 14);

    for (const obj of matchedObjects) {
      list.push({
        id: `obj-${obj.id}`,
        groupEn: 'Celestial Atlas',
        groupZh: '天体百科',
        title: lang === 'zh' ? obj.nameZh : obj.nameEn,
        subtitle: `${obj.designation} · ${obj.spectralOrType}`,
        kind: 'object',
        run: () => onSelectObject(obj.id, obj.category === 'solar' && obj.id === 'earth'),
      });
    }

    // 5. Space Missions
    if (q) {
      for (const m of SPACE_MISSIONS) {
        const hay = `${m.nameEn} ${m.nameZh} ${m.agency} ${m.targetLabelEn} mission`.toLowerCase();
        if (hay.includes(q)) {
          list.push({
            id: `mission-${m.id}`,
            groupEn: 'Space Missions',
            groupZh: '航天任务',
            title: lang === 'zh' ? m.nameZh : m.nameEn,
            subtitle: `${m.agency} · ${lang === 'zh' ? m.targetLabelZh : m.targetLabelEn}`,
            kind: 'mission',
            run: () => onOpenExploreTab('missions'),
          });
        }
      }
    }

    // 6. Global Cities / Earth Locations
    if (q.length >= 2) {
      const cities = GLOBAL_CITIES.filter((c) =>
        `${c.en} ${c.zh} ${c.countryEn} ${c.countryZh}`.toLowerCase().includes(q)
      ).slice(0, 6);
      for (const c of cities) {
        list.push({
          id: `city-${c.en}`,
          groupEn: 'Earth Locations',
          groupZh: '地球观测城市',
          title: lang === 'zh' ? c.zh : c.en,
          subtitle: `${lang === 'zh' ? c.countryZh : c.countryEn} · ${c.lat.toFixed(2)}°, ${c.lon.toFixed(2)}°`,
          kind: 'city',
          run: () => onSelectCity(cityToPlace(c, 'preset')),
        });
      }
    }

    if (!q) {
      return [
        ...list.filter((item) => item.kind === 'object'),
        ...list.filter((item) => item.id === 'act-planner'),
      ];
    }
    return list.slice(0, 24);
  }, [
    open,
    query,
    lang,
    onOpenExploreTab,
    onOpenLocations,
    onOpenAtlas,
    onToggleRedVision,
    onSwitchView,
    onStartTour,
    onSelectWorldSite,
    onSelectObject,
    onSelectCity,
  ]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (results.length > 0 ? (i + 1) % results.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (results.length > 0 ? (i - 1 + results.length) % results.length : 0));
      } else if (e.key === 'Enter' && results[activeIdx]) {
        e.preventDefault();
        results[activeIdx].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, results, activeIdx, onClose]);

  if (!open) return null;

  const iconFor = (kind: PaletteResult['kind']) => {
    switch (kind) {
      case 'world':
        return Globe;
      case 'object':
        return Sparkles;
      case 'mission':
        return Rocket;
      case 'tour':
        return Play;
      case 'city':
        return Compass;
      default:
        return Telescope;
    }
  };

  return (
    <div
      className="fixed inset-x-0 top-0 z-[60] flex h-dvh items-start justify-center bg-black/40 p-3 pt-[min(12dvh,6rem)]"
      style={viewport ? { height: viewport.height, top: viewport.top } : undefined}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'zh' ? '全局宇宙搜索与指令面板' : 'Universal Command Palette'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass flex max-h-[min(70dvh,100%)] w-full max-w-2xl flex-col overflow-hidden rounded-[18px] border border-white/[0.1] text-starlight shadow-[0_24px_70px_rgba(0,0,0,0.55)]">
        {/* Search Input */}
        <div className="flex shrink-0 items-center gap-2 border-b border-white/[0.08] px-3 py-2 sm:gap-3 sm:px-4">
          <Search className="h-5 w-5 shrink-0 text-starlight-muted" />
          <input
            ref={inputRef}
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            aria-label={lang === 'zh' ? '搜索天体、地点或工具' : 'Search objects, places, or tools'}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'zh'
                ? '试试木星、蛇夫座、吉隆坡…'
                : 'Try Jupiter, Ophiuchus, or Kuala Lumpur…'
            }
            className="h-12 min-w-0 flex-1 bg-transparent text-xl text-starlight placeholder:text-starlight-dim focus-visible:outline-none"
          />
          <kbd className="hidden rounded border border-white/[0.1] bg-[#000000] px-1.5 py-0.5 font-mono text-[11px] text-starlight-dim sm:inline">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-starlight-muted hover:bg-white/[0.06] hover:text-starlight"
            aria-label={lang === 'zh' ? '关闭搜索' : 'Close search'}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Result List */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {results.length === 0 ? (
            <div className="py-12 text-center text-xs text-starlight-muted">
              {lang === 'zh' ? '未找到匹配的天体、任务或功能。' : 'No matching objects, worlds, or commands found.'}
            </div>
          ) : (
            results.map((item, idx) => {
              const Icon = iconFor(item.kind);
              const isSelected = idx === activeIdx;
              const prevGroup = idx > 0 ? results[idx - 1].groupEn : null;
              const showGroup = item.groupEn !== prevGroup;

              return (
                <div key={item.id}>
                  {showGroup && (
                    <div className="px-3 pb-1 pt-2.5 font-mono text-[11px] text-starlight-dim">
                      {lang === 'zh' ? item.groupZh : item.groupEn}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      item.run();
                      onClose();
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[#0A84FF] text-white'
                        : 'text-starlight-muted hover:bg-white/[0.06]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isSelected ? 'text-white' : 'text-starlight-dim'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-starlight">
                        {item.title}
                      </div>
                      <div className={`truncate text-xs ${isSelected ? 'text-white/75' : 'text-starlight-dim'}`}>{item.subtitle}</div>
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Shortcut Legend */}
        <div className="hidden shrink-0 items-center gap-4 border-t border-white/[0.08] px-4 py-2 text-[11px] text-starlight-muted lg:flex">
          <span>↑↓ {lang === 'zh' ? '选择' : 'Navigate'}</span>
          <span>↵ {lang === 'zh' ? '打开' : 'Open'}</span>
        </div>
      </div>
    </div>
  );
}
