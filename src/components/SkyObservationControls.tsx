import { useId, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  Crosshair, Eye, Globe, Grid3X3, Layers, Orbit, Palette, RotateCcw, Sparkles, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { CelestialLiveSnapshot } from '../lib/celestialCatalog';
import type { Lang } from '../lib/i18n';
import type { SkyLayerOptions } from '../lib/skyRenderer';

const SKY_LAYERS = [
  { key: 'constellations', icon: Sparkles, en: 'Constellation lines', zh: '星座连线' },
  { key: 'constellationArt', icon: Palette, en: 'Constellation art', zh: '星座星图' },
  { key: 'altAzGrid', icon: Grid3X3, en: 'Horizon grid', zh: '地平网' },
  { key: 'equatorialGrid', icon: Globe, en: 'Equatorial grid', zh: '赤道网' },
  { key: 'ecliptic', icon: Orbit, en: 'Ecliptic', zh: '黄道' },
  { key: 'deepSky', icon: Layers, en: 'Deep sky', zh: '深空' },
  { key: 'atmosphere', icon: Eye, en: 'Atmosphere', zh: '大气' },
] as const;

interface SkyObservationControlsProps {
  lang: Lang;
  snapshot: CelestialLiveSnapshot | null;
  rise: { date: Date; timeLabel: string; tomorrow: boolean } | null;
  layers: SkyLayerOptions;
  onLayersChange: Dispatch<SetStateAction<SkyLayerOptions>>;
  onOpenCatalog: () => void;
  onJumpToRise: (date: Date) => void;
  onZoom: (factor: number) => void;
  onReset: () => void;
}

export function SkyObservationControls({
  lang, snapshot, rise, layers, onLayersChange, onOpenCatalog, onJumpToRise, onZoom, onReset,
}: SkyObservationControlsProps) {
  const [layersOpen, setLayersOpen] = useState(false);
  const layersButtonRef = useRef<HTMLButtonElement>(null);
  const layersId = useId();
  const visibilityId = useId();
  const zh = lang === 'zh';
  const targetName = snapshot ? snapshot.obj[zh ? 'nameZh' : 'nameEn'] : zh ? '天体目录' : 'Objects';
  const riseLabel = rise?.tomorrow ? zh ? '明日升起' : 'Rises tomorrow' : zh ? '升起' : 'Rise';
  const visibilityText = !rise && snapshot?.rts?.status === 'never_rises'
    ? zh ? '今日不升起' : 'Does not rise today'
    : snapshot?.visibilityLabel;
  const visibilityTone = snapshot?.visibilityKind === 'daylight_glare'
    ? 'text-[#FF9F0A]' : snapshot?.visibleAboveHorizon ? 'text-[#30D158]' : 'text-starlight-muted';
  const zoomButtonClass = 'grid h-11 w-11 place-items-center rounded-lg text-starlight-muted hover:bg-white/[0.07] hover:text-starlight';

  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-wrap items-end justify-between gap-2 sm:inset-x-4">
      <div data-canvas-reserve className="pointer-events-auto flex w-fit min-w-0 max-w-full items-stretch rounded-xl border border-white/[0.1] glass shadow-lg">
        <button
          type="button"
          onClick={onOpenCatalog}
          aria-label={targetName}
          aria-describedby={visibilityText ? visibilityId : undefined}
          className="flex min-h-11 min-w-0 items-center gap-2 rounded-l-xl px-3 py-1.5 text-left hover:bg-white/[0.05]"
        >
          <Crosshair className="h-4 w-4 shrink-0 text-[#409CFF]" />
          <span className="min-w-0">
            <span className="block truncate text-xs font-semibold text-starlight" title={targetName}>{targetName}</span>
            {visibilityText && (
              <span id={visibilityId} className={`mt-0.5 block text-[11px] leading-tight ${visibilityTone}`}>
                {visibilityText}
              </span>
            )}
          </span>
        </button>
        {rise && (
          <button
            type="button"
            onClick={() => onJumpToRise(rise.date)}
            aria-label={zh ? `跳到${rise.tomorrow ? '明日' : ''}升起时间 ${rise.timeLabel}` : `Jump to rise at ${rise.timeLabel}${rise.tomorrow ? ' tomorrow' : ''}`}
            className="min-h-11 shrink-0 rounded-r-xl border-l border-white/[0.1] px-3 text-left text-[#409CFF] hover:bg-[#0A84FF]/10"
          >
            <span className="block text-[11px] text-starlight-muted">{riseLabel}</span>
            <span className="block text-xs font-semibold tabular-nums">{rise.timeLabel}</span>
          </button>
        )}
      </div>

      <div
        data-canvas-reserve
        className="pointer-events-auto flex max-w-full items-center gap-2"
        onKeyDown={(event) => {
          if (!layersOpen || event.key !== 'Escape') return;
          event.preventDefault();
          setLayersOpen(false);
          layersButtonRef.current?.focus();
        }}
      >
        <button
          ref={layersButtonRef}
          type="button"
          aria-expanded={layersOpen}
          aria-controls={layersId}
          onClick={() => setLayersOpen((open) => !open)}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-white/[0.1] glass px-3 text-xs font-medium text-starlight hover:text-[#409CFF] aria-expanded:border-[#0A84FF]/40 aria-expanded:text-[#409CFF]"
        >
          <Layers className="h-4 w-4" />
          {zh ? '图层' : 'Layers'}
        </button>
        <div
          id={layersId}
          hidden={!layersOpen}
          className="absolute right-0 bottom-full z-10 mb-2 max-h-[min(35dvh,14rem)] w-[min(18rem,calc(100%-0.5rem))] overflow-y-auto overscroll-contain rounded-xl border border-white/[0.1] bg-[#1C1C1E] p-2 shadow-xl"
        >
          <div className="grid grid-cols-2 gap-1.5">
            {SKY_LAYERS.map(({ key, icon: Icon, en, zh: labelZh }) => (
              <button
                key={key}
                type="button"
                aria-pressed={Boolean(layers[key])}
                onClick={() => onLayersChange((prev) => key === 'constellationArt'
                  ? { ...prev, constellationArt: !prev.constellationArt, constellationStyle: prev.constellationArt ? 'classic' : 'artistic' }
                  : { ...prev, [key]: !prev[key] })}
                className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-left text-xs text-starlight-muted hover:bg-white/[0.05] aria-pressed:bg-[#0A84FF]/15 aria-pressed:text-[#409CFF]"
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {zh ? labelZh : en}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center rounded-xl border border-white/[0.1] glass">
          <button type="button" onClick={() => onZoom(0.8)} className={zoomButtonClass} aria-label={zh ? '放大星图' : 'Zoom in sky'}>
            <ZoomIn className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => onZoom(1.25)} className={zoomButtonClass} aria-label={zh ? '缩小星图' : 'Zoom out sky'}>
            <ZoomOut className="h-4 w-4" />
          </button>
          <button type="button" onClick={onReset} className={zoomButtonClass} aria-label={zh ? '重置星图视角' : 'Reset sky view'}>
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
