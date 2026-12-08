import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Eye,
  EyeOff,
  GitCompareArrows,
  Orbit,
  Search,
  Star,
  X,
} from 'lucide-react';
import { compassLabel } from '../lib/astronomy';
import {
  CELESTIAL_CATALOG,
  ZODIAC_CATALOG,
  type CelestialCategory,
  computeCelestialSnapshot,
  getPhysicalComparisonMetrics,
  matchesCelestialQuery,
} from '../lib/celestialCatalog';
import type { Lang } from '../lib/i18n';
import type { ObservationSite } from '../lib/observation';
import {
  formatTimeInZone,
  placeDisplayName,
} from '../lib/places';
import { CelestialThumbnail } from './CelestialThumbnail';

interface CelestialExplorerModalProps {
  open: boolean;
  lang: Lang;
  observer: ObservationSite;
  observationDate: Date;
  selectedObjectId: string | null;
  onSelectObject: (id: string, switchToScale?: boolean) => void;
  onClose: () => void;
}

type AtlasCategoryFilter = CelestialCategory | 'all' | 'favourites' | 'zodiac';

const CATEGORIES: Array<{ id: AtlasCategoryFilter; labelEn: string; labelZh: string }> = [
  { id: 'all', labelEn: 'All', labelZh: '全部' },
  { id: 'favourites', labelEn: 'Saved', labelZh: '收藏' },
  { id: 'solar', labelEn: 'Solar System', labelZh: '太阳系' },
  { id: 'constellation', labelEn: 'Constellations', labelZh: '星座' },
  { id: 'zodiac', labelEn: 'Zodiac', labelZh: '黄道星座' },
  { id: 'exoplanet', labelEn: 'Exoplanets', labelZh: '系外行星' },
  { id: 'exotic', labelEn: 'Black Holes & Pulsars', labelZh: '黑洞与脉冲星' },
  { id: 'star', labelEn: 'Stars', labelZh: '亮星' },
  { id: 'galaxy', labelEn: 'Galaxies', labelZh: '星系' },
  { id: 'nebula', labelEn: 'Nebulae', labelZh: '星云' },
  { id: 'cluster', labelEn: 'Clusters', labelZh: '星团' },
];

const FAV_STORAGE_KEY = 'farenough_atlas_favourites_v1';

function loadFavourites(): string[] {
  try {
    const raw = localStorage.getItem(FAV_STORAGE_KEY);
    if (!raw) return ['saturn', 'm31', 'sgr-a-star', 'proxima-b'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return ['saturn', 'm31', 'sgr-a-star', 'proxima-b'];
  }
}

export function CelestialExplorerModal({
  open,
  lang,
  observer,
  observationDate,
  selectedObjectId,
  onSelectObject,
  onClose,
}: CelestialExplorerModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<AtlasCategoryFilter>('all');
  const [onlyVisible, setOnlyVisible] = useState(false);
  const [favourites, setFavourites] = useState<string[]>(() => loadFavourites());
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(favourites));
    } catch {
      // Ignore storage quota issues
    }
  }, [favourites]);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const toggleFavourite = (id: string) => {
    setFavourites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((x) => x !== id);
        if (next.length < 2) setCompareOpen(false);
        return next;
      }
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const { place: observerPlace, weather: observerWeather } = observer;

  const snapshots = useMemo(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    const catalog = category === 'zodiac' ? ZODIAC_CATALOG : CELESTIAL_CATALOG;
    return catalog.filter((obj) => {
      if (category === 'favourites') {
        if (!favourites.includes(obj.id)) return false;
      } else if (category !== 'all' && category !== 'zodiac' && obj.category !== category) {
        return false;
      }
      return !q || matchesCelestialQuery(obj, q) || Boolean(obj.constellation?.toLowerCase().includes(q));
    })
      .map((obj) => computeCelestialSnapshot(obj, observer, observationDate, lang))
      .filter((snap) => (!onlyVisible ? true : snap.visibleAboveHorizon))
      .sort((a, b) => {
        if (onlyVisible && a.positionAvailable && b.positionAvailable) return b.altDeg - a.altDeg;
        return 0;
      });
  }, [
    open,
    query,
    category,
    onlyVisible,
    favourites,
    observer,
    observationDate,
    lang,
  ]);

  const comparedItems = useMemo(() => {
    return compareIds
      .map((id) => CELESTIAL_CATALOG.find((o) => o.id === id))
      .filter((o): o is NonNullable<typeof o> => Boolean(o))
      .map((obj) => ({
        obj,
        metrics: getPhysicalComparisonMetrics(obj),
      }));
  }, [compareIds]);

  const maxCompareLogDiam = useMemo(() => {
    const vals = comparedItems
      .map((item) => item.metrics.diameterKm)
      .filter((d): d is number => typeof d === 'number' && d > 0)
      .map((d) => Math.log10(d + 1));
    return vals.length > 0 ? Math.max(...vals, 1) : 1;
  }, [comparedItems]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#04060B]/85 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'zh' ? '天体百科与物理对比图集' : 'Celestial Atlas & Comparison'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-white/[0.1] bg-[#0D1422] text-starlight shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-semibold tracking-tight text-starlight">
              {lang === 'zh' ? '宇宙天体百科图集' : 'Celestial Atlas'}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-starlight-muted tabular-nums">
              {placeDisplayName(observerPlace, lang)} ·{' '}
              {formatTimeInZone(observationDate, observerPlace, observerWeather)} ·{' '}
              {snapshots.length} {lang === 'zh' ? '个天体' : 'cataloged objects'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {compareIds.length >= 2 && (
              <button
                type="button"
                onClick={() => setCompareOpen((v) => !v)}
                className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                  compareOpen
                    ? 'border-[#60C5FF]/50 bg-[#60C5FF]/15 text-[#60C5FF]'
                    : 'border-white/[0.12] bg-[#070B14] text-starlight hover:border-[#60C5FF]/40'
                }`}
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                <span>
                  {lang === 'zh'
                    ? `物理对比 (${compareIds.length})`
                    : `Compare (${compareIds.length})`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-starlight-muted transition-colors hover:bg-white/[0.06] hover:text-starlight"
              aria-label={lang === 'zh' ? '关闭' : 'Close'}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Search & Category Controls */}
        <div className="space-y-3 border-b border-white/[0.08] px-6 py-3.5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-starlight-dim" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  lang === 'zh'
                    ? '搜索天体或星座，如土星、蛇夫座…'
                    : 'Search objects or constellations, such as Saturn or Ophiuchus…'
                }
                className="h-10 w-full rounded-lg border border-white/[0.1] bg-[#05070D] pl-10 pr-4 text-sm text-starlight placeholder:text-starlight-dim focus:border-[#60C5FF]/60 focus:outline-none"
              />
            </div>

            <button
              type="button"
              aria-pressed={onlyVisible}
              onClick={() => setOnlyVisible((v) => !v)}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                onlyVisible
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-white/[0.1] bg-[#070B14] text-starlight-muted hover:text-starlight'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{lang === 'zh' ? '仅看地平线上' : 'Above horizon'}</span>
            </button>
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                aria-pressed={category === cat.id}
                onClick={() => setCategory(cat.id)}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  category === cat.id
                    ? 'bg-[#60C5FF]/15 text-[#60C5FF] ring-1 ring-[#60C5FF]/35'
                    : 'text-starlight-muted hover:bg-white/[0.05] hover:text-starlight'
                }`}
              >
                {cat.id === 'favourites' && <Bookmark className="h-3 w-3" />}
                <span>{lang === 'zh' ? cat.labelZh : cat.labelEn}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Side-by-Side Physical Comparison Workspace */}
        {compareOpen && comparedItems.length >= 2 && (
          <div className="border-b border-white/[0.08] bg-[#080D18] px-6 py-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-starlight">
                  {lang === 'zh'
                    ? '天体物理尺度与参数并排对比'
                    : 'Side-by-Side Physical Comparison'}
                </h3>
                <p className="text-[11px] text-starlight-dim">
                  {lang === 'zh'
                    ? '对数比例条直观呈现跨数量级直径差异；附权威星表数据来源。'
                    : 'Logarithmic scale bars compare physical diameters across orders of magnitude with authoritative provenance.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCompareIds([]);
                  setCompareOpen(false);
                }}
                className="text-xs text-starlight-muted hover:text-starlight"
              >
                {lang === 'zh' ? '清空对比' : 'Clear'}
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {comparedItems.map(({ obj, metrics }) => {
                const logPct =
                  metrics.diameterKm && metrics.diameterKm > 0
                    ? Math.max(8, (Math.log10(metrics.diameterKm + 1) / maxCompareLogDiam) * 100)
                    : 15;
                return (
                  <div
                    key={obj.id}
                    className="rounded-xl border border-white/[0.08] bg-[#0D1422] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CelestialThumbnail obj={obj} size={36} />
                        <div className="min-w-0">
                          <div className="truncate font-display text-sm font-semibold text-starlight">
                            {lang === 'zh' ? obj.nameZh : obj.nameEn}
                          </div>
                          <div className="truncate font-mono text-[10px] text-starlight-dim">
                            {obj.designation}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleCompare(obj.id)}
                        className="text-starlight-dim hover:text-starlight"
                        aria-label="Remove from comparison"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Logarithmic diameter indicator */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-starlight-dim">
                          {lang === 'zh' ? '直径 / 视界' : 'Diameter / Span'}
                        </span>
                        <span className="font-mono text-starlight tabular-nums">
                          {metrics.diameterLabel}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#60C5FF] to-[#9A8CFF]"
                          style={{ width: `${logPct}%` }}
                        />
                      </div>
                    </div>

                    <dl className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-2.5 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <dt className="text-starlight-dim">{lang === 'zh' ? '质量' : 'Mass'}</dt>
                        <dd className="font-mono text-starlight tabular-nums">{metrics.massLabel}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-starlight-dim">{lang === 'zh' ? '温度 / 类型' : 'Temp / Class'}</dt>
                        <dd className="truncate font-mono text-starlight tabular-nums">{metrics.tempKLabel}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-starlight-dim">{lang === 'zh' ? '周期 / 状态' : 'Period / Frame'}</dt>
                        <dd className="font-mono text-starlight tabular-nums">{metrics.periodLabel}</dd>
                      </div>
                      <div className="pt-1 text-[10px] text-starlight-dim">
                        {lang === 'zh' ? '数据来源：' : 'Source: '}
                        {metrics.provenance}
                      </div>
                    </dl>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Scrollable Object Grid */}
        <div className="flex-1 overflow-y-auto p-6">
          {snapshots.length === 0 ? (
            <div className="py-12 text-center text-sm text-starlight-muted">
              {lang === 'zh'
                ? '没有符合条件的天体，请尝试调整筛选条件。'
                : 'No celestial objects match your current filters.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {snapshots.map((snap) => {
                const { obj, rts } = snap;
                const active = selectedObjectId === obj.id;
                const isFav = favourites.includes(obj.id);
                const isCompared = compareIds.includes(obj.id);
                const riseStr = rts?.rise
                  ? formatTimeInZone(rts.rise, observerPlace, observerWeather)
                  : '—';
                const setStr = rts?.set
                  ? formatTimeInZone(rts.set, observerPlace, observerWeather)
                  : '—';

                return (
                  <div
                    key={obj.id}
                    className={`group flex items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                      active
                        ? 'border-[#60C5FF]/50 bg-[#60C5FF]/[0.08]'
                        : 'border-white/[0.07] bg-[#090F1B] hover:border-white/[0.16] hover:bg-[#10182A]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectObject(obj.id, false);
                        onClose();
                      }}
                      className="flex min-w-0 flex-1 items-start gap-3.5 text-left"
                    >
                      <CelestialThumbnail
                        obj={obj}
                        size={52}
                        phaseFraction={snap.phaseFraction ?? 0.65}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate font-display text-sm font-semibold text-starlight">
                            {lang === 'zh' ? obj.nameZh : obj.nameEn}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-starlight-muted tabular-nums">
                            {!snap.positionAvailable ? '—' : `${snap.altDeg >= 0 ? '+' : ''}${snap.altDeg.toFixed(0)}° ${compassLabel(snap.azDeg, lang)}`}
                          </span>
                        </div>

                        <div className="mt-0.5 truncate text-xs text-starlight-dim">
                          {obj.designation} · {obj.spectralOrType}
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums">
                          <span
                            className={
                              snap.visibleAboveHorizon ? 'text-emerald-400' : 'text-starlight-dim'
                            }
                          >
                            {snap.visibleAboveHorizon ? (
                              <span className="inline-flex items-center gap-1">
                                <Eye className="h-3 w-3" />
                                {snap.visibilityLabel}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <EyeOff className="h-3 w-3" />
                                {snap.visibilityLabel}
                              </span>
                            )}
                          </span>
                          <span className="text-starlight-dim">·</span>
                          <span className="text-starlight-muted">{snap.distanceText}</span>
                          {rts?.status === 'rises_sets' && (
                            <>
                              <span className="text-starlight-dim">·</span>
                              <span className="text-starlight-dim">
                                ↑{riseStr} ↓{setStr}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleFavourite(obj.id)}
                        title={lang === 'zh' ? '收藏天体' : 'Save to favourites'}
                        className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                          isFav
                            ? 'border-[#F4BD79]/40 bg-[#F4BD79]/15 text-[#F4BD79]'
                            : 'border-white/[0.08] bg-[#070B14] text-starlight-dim hover:text-starlight'
                        }`}
                      >
                        <Star className={`h-3.5 w-3.5 ${isFav ? 'fill-current' : ''}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleCompare(obj.id)}
                        title={lang === 'zh' ? '加入物理对比（最多3个）' : 'Add to comparison (up to 3)'}
                        className={`flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                          isCompared
                            ? 'border-[#9A8CFF]/50 bg-[#9A8CFF]/15 text-[#9A8CFF]'
                            : 'border-white/[0.08] bg-[#070B14] text-starlight-dim hover:text-starlight'
                        }`}
                      >
                        <GitCompareArrows className="h-3.5 w-3.5" />
                      </button>

                      {obj.solarTargetId && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectObject(obj.id, true);
                            onClose();
                          }}
                          title={lang === 'zh' ? '在宇宙尺度中查看' : 'View in Cosmic Scale'}
                          className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.08] bg-[#070B14] text-[#F4BD79] transition-colors hover:border-[#F4BD79]/40 hover:bg-[#F4BD79]/10"
                        >
                          <Orbit className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sticky comparison selection bar when 1+ objects queued */}
        {compareIds.length > 0 && !compareOpen && (
          <div className="flex items-center justify-between border-t border-white/[0.08] bg-[#080D18] px-6 py-2.5 text-xs">
            <span className="font-mono text-starlight-muted">
              {lang === 'zh'
                ? `已选择 ${compareIds.length}/3 个天体进行对比`
                : `${compareIds.length}/3 objects queued for comparison`}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCompareIds([])}
                className="text-starlight-dim hover:text-starlight"
              >
                {lang === 'zh' ? '清除' : 'Clear'}
              </button>
              <button
                type="button"
                disabled={compareIds.length < 2}
                onClick={() => setCompareOpen(true)}
                className="rounded-lg bg-[#60C5FF] px-3 py-1.5 font-medium text-[#05070D] transition-opacity disabled:opacity-40"
              >
                {lang === 'zh' ? '打开物理对比' : 'Compare Selected'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
