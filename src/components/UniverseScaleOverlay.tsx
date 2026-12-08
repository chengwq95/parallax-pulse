import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, Layers, MoveUpRight } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import { COSMIC_SCALE_TIERS, type CosmicScaleTier } from '../lib/universeScaleData';

interface UniverseScaleOverlayProps {
  lang: Lang;
  currentAltitudeKm: number;
  onJumpAltitudeKm: (altitudeKm: number) => void;
}

export function UniverseScaleOverlay({
  lang,
  currentAltitudeKm,
  onJumpAltitudeKm,
}: UniverseScaleOverlayProps) {
  const [expanded, setExpanded] = useState(false);
  const [selectedTierId, setSelectedTierId] = useState<string>('milky-way');
  const panelId = useId();

  const selectedTier: CosmicScaleTier =
    COSMIC_SCALE_TIERS.find((t) => t.id === selectedTierId) ?? COSMIC_SCALE_TIERS[5];

  const basisLabel = (basis: CosmicScaleTier['basis']) => {
    if (basis === 'measured') return lang === 'zh' ? '实测数据' : 'Measured';
    if (basis === 'inferred') return lang === 'zh' ? '观测反演' : 'Inferred';
    return lang === 'zh' ? '示意模型' : 'Schematic';
  };

  const basisColor = (basis: CosmicScaleTier['basis']) => {
    if (basis === 'measured') return 'text-emerald-400';
    if (basis === 'inferred') return 'text-[#60C5FF]';
    return 'text-[#9A8CFF]';
  };

  return (
    <div className="pointer-events-none absolute inset-y-[4.25rem_0.75rem] right-3 z-20 flex w-[min(20rem,calc(100%-1.5rem))] flex-col items-end sm:right-4">
      <div data-canvas-reserve className={`pointer-events-auto flex max-h-full flex-col overflow-hidden rounded-xl border border-white/[0.1] bg-[#0D1422]/95 shadow-lg ${expanded ? 'w-full' : 'w-fit'}`}>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((v) => !v)}
          className="flex min-h-11 w-full shrink-0 items-center justify-between gap-2 px-3 text-left transition-colors hover:bg-white/[0.04]"
        >
          <div className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5 text-[#9A8CFF]" />
            <span className="font-display text-xs font-semibold text-starlight">
              {lang === 'zh' ? '尺度阶梯' : 'Scale ladder'}
            </span>
          </div>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-starlight-muted" />
          ) : (
            <ChevronDown className="h-4 w-4 text-starlight-muted" />
          )}
        </button>

        <div
          id={panelId}
          hidden={!expanded}
          className="min-h-0 overflow-y-auto overscroll-contain border-t border-white/[0.08] p-3"
        >
          {/* Tier selector strip */}
          <div className="grid grid-cols-3 gap-1">
            {COSMIC_SCALE_TIERS.map((tier) => {
              const active = tier.id === selectedTier.id;
              const inLiveCanvas = typeof tier.canvasAltitudeKm === 'number';
              return (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => {
                    setSelectedTierId(tier.id);
                    if (inLiveCanvas && tier.canvasAltitudeKm) {
                      onJumpAltitudeKm(tier.canvasAltitudeKm);
                    }
                  }}
                  className={`rounded-md px-2 py-1.5 text-left transition-colors ${
                    active
                      ? 'bg-[#60C5FF]/15 text-[#60C5FF] ring-1 ring-[#60C5FF]/35'
                      : 'bg-[#080D18] text-starlight-muted hover:text-starlight'
                  }`}
                >
                  <div className="font-mono text-[9px] text-starlight-dim tabular-nums">
                    10^{tier.exponentMeters.toFixed(0)}m
                  </div>
                  <div className="truncate text-[10px] font-medium">
                    {lang === 'zh' ? tier.nameZh.slice(0, 6) : tier.nameEn.split(' ')[0]}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Tier Scientific Card */}
          <div className="mt-3 rounded-lg border border-white/[0.07] bg-[#080D18] p-3">
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-display text-xs font-semibold text-starlight">
                {selectedTier.orderIndex}. {lang === 'zh' ? selectedTier.nameZh : selectedTier.nameEn}
              </h4>
              <span className={`shrink-0 font-mono text-[10px] ${basisColor(selectedTier.basis)}`}>
                {basisLabel(selectedTier.basis)}
              </span>
            </div>

            <div className="mt-1 font-mono text-[11px] text-[#F4BD79] tabular-nums">
              {lang === 'zh' ? selectedTier.spanLabelZh : selectedTier.spanLabelEn} ·{' '}
              {lang === 'zh' ? selectedTier.lightTravelZh : selectedTier.lightTravelEn}
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-starlight-muted">
              {lang === 'zh' ? selectedTier.summaryZh : selectedTier.summaryEn}
            </p>

            <ul className="mt-2.5 space-y-1 border-t border-white/[0.06] pt-2 font-mono text-[10px]">
              {selectedTier.landmarks.map((lm, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span className="text-starlight-muted">
                    {lang === 'zh' ? lm.nameZh : lm.nameEn}
                  </span>
                  <span className="text-starlight tabular-nums">{lm.metric}</span>
                </li>
              ))}
            </ul>

            <p className="mt-2.5 border-t border-white/[0.06] pt-2 text-[10px] leading-relaxed text-starlight-dim">
              {lang === 'zh' ? selectedTier.basisNoteZh : selectedTier.basisNoteEn}
            </p>

            {selectedTier.canvasAltitudeKm && (
              <button
                type="button"
                onClick={() => onJumpAltitudeKm(selectedTier.canvasAltitudeKm!)}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md bg-[#60C5FF]/15 py-1.5 text-[11px] font-medium text-[#60C5FF] hover:bg-[#60C5FF]/25"
              >
                <MoveUpRight className="h-3 w-3" />
                <span>
                  {lang === 'zh'
                    ? `跳转画布高度 (${currentAltitudeKm < 1000 ? `${currentAltitudeKm.toFixed(1)} km` : '定位'})`
                    : 'Fly Scale Canvas to This Tier'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
