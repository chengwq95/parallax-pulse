import { RotateCcw, SlidersHorizontal, Sun, X } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import { PLANETARY_ASSET_PROVENANCE } from '../lib/planetaryAssets';
import {
  type AtmosphereQualityTier,
  DISPLAY_MODE_PROFILES,
  type GeometryDetailTier,
  QUALITY_PRESET_PROFILES,
  type RenderDisplayMode,
  type RenderQualityPreset,
  type RenderQualitySettings,
  SUN_WAVELENGTH_MODES,
  type TextureQualityTier,
  applyDisplayMode,
  applyQualityPreset,
} from '../lib/renderQuality';

interface RenderQualityPanelProps {
  settings: RenderQualitySettings;
  onChange: (next: RenderQualitySettings) => void;
  onClose: () => void;
  selectedObjectId: string;
  activeAssetStatus: { bodyId: string; resLabel: string; hdLoaded: boolean } | null;
  lang: Lang;
}

const PRESET_ORDER: Array<Exclude<RenderQualityPreset, 'custom'>> = [
  'low',
  'medium',
  'high',
  'ultra',
  'cinematic',
];

const DISPLAY_ORDER: RenderDisplayMode[] = ['scientific', 'cinematic', 'surface', 'enhanced'];

const TEXTURE_TIERS: Array<{ id: TextureQualityTier; label: string }> = [
  { id: '1k', label: '1K' },
  { id: '2k', label: '2K' },
  { id: '4k_hd', label: '4K/8K HD' },
];

const GEOMETRY_TIERS: Array<{ id: GeometryDetailTier; en: string; zh: string }> = [
  { id: 'low', en: 'Low', zh: '低' },
  { id: 'medium', en: 'Med', zh: '中' },
  { id: 'high', en: 'High', zh: '高' },
  { id: 'ultra', en: 'Ultra', zh: '超高' },
];

const ATMO_TIERS: Array<{ id: AtmosphereQualityTier; en: string; zh: string }> = [
  { id: 'off', en: 'Off', zh: '关' },
  { id: 'standard', en: 'Standard', zh: '标准' },
  { id: 'physical', en: 'Physical', zh: '物理散射' },
];

const RES_SCALES = [0.75, 1.0, 1.5, 2.0];

export function RenderQualityPanel({
  settings,
  onChange,
  onClose,
  selectedObjectId,
  activeAssetStatus,
  lang,
}: RenderQualityPanelProps) {
  const isZh = lang === 'zh';
  const displayProfile = DISPLAY_MODE_PROFILES[settings.displayMode];
  const provenanceBodyId = activeAssetStatus?.bodyId || selectedObjectId || 'earth';
  const provenance = PLANETARY_ASSET_PROVENANCE[provenanceBodyId] || PLANETARY_ASSET_PROVENANCE.earth;

  const updateCustom = (patch: Partial<RenderQualitySettings>) => {
    onChange({
      ...settings,
      ...patch,
      preset: 'custom',
    });
  };

  return (
    <div
      className="pointer-events-auto mb-2 w-full max-w-[min(780px,94vw)] rounded-2xl border border-white/[0.12] bg-[#0A101E] p-3.5 text-starlight shadow-2xl"
      role="dialog"
      aria-label={isZh ? '写实渲染与显示设置' : 'Photorealistic Rendering & Display Settings'}
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between gap-3 border-b border-white/[0.08] pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#60C5FF]" />
          <span className="truncate font-display text-xs font-semibold tracking-wide text-starlight">
            {isZh ? '写实渲染管线与显示模式' : 'Photorealistic Pipeline & Display'}
          </span>
          <span className="text-starlight-dim" aria-hidden="true">
            ·
          </span>
          <span className="font-mono text-[11px] text-[#60C5FF] tabular-nums whitespace-nowrap">
            {settings.preset === 'custom'
              ? isZh
                ? '自定义'
                : 'Custom'
              : isZh
              ? QUALITY_PRESET_PROFILES[settings.preset].labelZh
              : QUALITY_PRESET_PROFILES[settings.preset].labelEn}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-starlight-dim transition-colors hover:bg-white/[0.06] hover:text-starlight"
          aria-label={isZh ? '关闭渲染面板' : 'Close rendering settings'}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Row 1: Display Mode + Quality Preset */}
      <div className="mb-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
        <div className="rounded-xl bg-[#0F1629] p-2.5 ring-1 ring-white/[0.06]">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-starlight-dim">
              {isZh ? '观测显示模式' : 'Display Mode'}
            </span>
            <span className="font-mono text-[10px] text-starlight-muted">
              {isZh ? displayProfile.labelZh : displayProfile.labelEn}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {DISPLAY_ORDER.map((mode) => {
              const p = DISPLAY_MODE_PROFILES[mode];
              const active = settings.displayMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChange(applyDisplayMode(settings, mode))}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? mode === 'scientific'
                        ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/35'
                        : mode === 'cinematic'
                        ? 'bg-[#9A8CFF]/20 text-[#9A8CFF] ring-1 ring-[#9A8CFF]/35'
                        : mode === 'surface'
                        ? 'bg-[#60C5FF]/20 text-[#60C5FF] ring-1 ring-[#60C5FF]/35'
                        : 'bg-[#F4BD79]/20 text-[#F4BD79] ring-1 ring-[#F4BD79]/35'
                      : 'bg-[#0A101E] text-starlight-dim hover:text-starlight'
                  }`}
                >
                  {isZh ? p.shortZh : p.shortEn}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-starlight-muted">
            {isZh ? displayProfile.descZh : displayProfile.descEn}
          </p>
        </div>

        <div className="rounded-xl bg-[#0F1629] p-2.5 ring-1 ring-white/[0.06]">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-starlight-dim">
              {isZh ? '渲染画质预设' : 'Quality Preset'}
            </span>
            <span className="font-mono text-[10px] text-starlight-muted tabular-nums">
              {settings.resolutionScale.toFixed(2)}× DPR
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {PRESET_ORDER.map((preset) => {
              const p = QUALITY_PRESET_PROFILES[preset];
              const active = settings.preset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onChange(applyQualityPreset(settings, preset))}
                  className={`rounded-lg px-1.5 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#60C5FF]/20 text-[#60C5FF] ring-1 ring-[#60C5FF]/35'
                      : 'bg-[#0A101E] text-starlight-dim hover:text-starlight'
                  }`}
                >
                  {isZh ? p.labelZh : p.labelEn}
                </button>
              );
            })}
          </div>
          {/* Exposure EV Control */}
          <div className="mt-2.5 flex items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-starlight-dim whitespace-nowrap">
              {isZh ? '曝光' : 'Exposure'}
            </span>
            <input
              type="range"
              min={65}
              max={180}
              value={Math.round(settings.exposure * 100)}
              onChange={(e) =>
                onChange({
                  ...settings,
                  exposure: Number(e.target.value) / 100,
                })
              }
              aria-label={isZh ? '渲染曝光系数' : 'Tone mapping exposure'}
              className="obs-slider flex-1"
            />
            <span className="w-10 text-right font-mono text-[11px] text-starlight tabular-nums">
              {settings.exposure.toFixed(2)}
            </span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...settings,
                  exposure: displayProfile.defaultExposure,
                })
              }
              className="flex h-5 w-5 items-center justify-center rounded text-starlight-dim hover:bg-white/[0.06] hover:text-starlight"
              title={isZh ? '恢复当前模式默认曝光' : 'Reset exposure to mode default'}
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Independent Quality Toggles & Tiers */}
      <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
        <div className="rounded-lg bg-[#0F1629] p-2 ring-1 ring-white/[0.05]">
          <div className="mb-1 font-mono text-[10px] text-starlight-dim">
            {isZh ? '实测贴图精度' : 'Texture Tier'}
          </div>
          <div className="flex gap-1">
            {TEXTURE_TIERS.map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => updateCustom({ textureQuality: tier.id })}
                className={`flex-1 rounded px-1 py-1 font-mono text-[10px] transition-colors whitespace-nowrap ${
                  settings.textureQuality === tier.id
                    ? 'bg-[#60C5FF]/20 text-[#60C5FF]'
                    : 'bg-[#0A101E] text-starlight-dim hover:text-starlight'
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-[#0F1629] p-2 ring-1 ring-white/[0.05]">
          <div className="mb-1 font-mono text-[10px] text-starlight-dim">
            {isZh ? '球面几何细分' : 'Geometry LOD'}
          </div>
          <div className="flex gap-1">
            {GEOMETRY_TIERS.map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => updateCustom({ geometryDetail: tier.id })}
                className={`flex-1 rounded px-1 py-1 text-[10px] transition-colors whitespace-nowrap ${
                  settings.geometryDetail === tier.id
                    ? 'bg-[#60C5FF]/20 text-[#60C5FF]'
                    : 'bg-[#0A101E] text-starlight-dim hover:text-starlight'
                }`}
              >
                {isZh ? tier.zh : tier.en}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-[#0F1629] p-2 ring-1 ring-white/[0.05]">
          <div className="mb-1 font-mono text-[10px] text-starlight-dim">
            {isZh ? '大气瑞利/米氏散射' : 'Atmosphere'}
          </div>
          <div className="flex gap-1">
            {ATMO_TIERS.map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => updateCustom({ atmosphereQuality: tier.id })}
                className={`flex-1 rounded px-1 py-1 text-[10px] transition-colors whitespace-nowrap ${
                  settings.atmosphereQuality === tier.id
                    ? 'bg-[#60C5FF]/20 text-[#60C5FF]'
                    : 'bg-[#0A101E] text-starlight-dim hover:text-starlight'
                }`}
              >
                {isZh ? tier.zh : tier.en}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-[#0F1629] p-2 ring-1 ring-white/[0.05]">
          <div className="mb-1 font-mono text-[10px] text-starlight-dim">
            {isZh ? '渲染分辨率缩放' : 'Resolution Scale'}
          </div>
          <div className="flex gap-1">
            {RES_SCALES.map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => updateCustom({ resolutionScale: scale })}
                className={`flex-1 rounded px-1 py-1 font-mono text-[10px] tabular-nums transition-colors whitespace-nowrap ${
                  Math.abs(settings.resolutionScale - scale) < 0.05
                    ? 'bg-[#60C5FF]/20 text-[#60C5FF]'
                    : 'bg-[#0A101E] text-starlight-dim hover:text-starlight'
                }`}
              >
                {scale}×
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: Feature Toggles + Scientific Instrument Switches (Sun Wavelength & Venus Radar) */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'cloudsEnabled', en: 'Clouds', zh: '云层' },
              { key: 'shadowsEnabled', en: 'Eclipses & Ring Shadows', zh: '星食与环影' },
              { key: 'postProcessing', en: 'HDR Corona Bloom', zh: 'HDR 日冕辉光' },
              { key: 'antialiasing', en: 'Antialiasing', zh: '抗锯齿' },
            ] as const
          ).map((toggle) => {
            const active = settings[toggle.key];
            return (
              <button
                key={toggle.key}
                type="button"
                onClick={() => updateCustom({ [toggle.key]: !active })}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#60C5FF]/15 text-[#60C5FF] ring-1 ring-[#60C5FF]/30'
                    : 'bg-[#0F1629] text-starlight-dim ring-1 ring-white/[0.06] hover:text-starlight'
                }`}
              >
                {isZh ? toggle.zh : toggle.en}
              </button>
            );
          })}
        </div>

        {/* Venus SAR Radar Mode Toggle */}
        <button
          type="button"
          onClick={() =>
            onChange({
              ...settings,
              venusRadarMode: !settings.venusRadarMode,
            })
          }
          className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
            settings.venusRadarMode
              ? 'bg-[#F4BD79]/20 text-[#F4BD79] ring-1 ring-[#F4BD79]/40'
              : 'bg-[#0F1629] text-starlight-muted ring-1 ring-white/[0.06] hover:text-starlight'
          }`}
          title={
            isZh
              ? '切换金星可见光云层或 NASA 麦哲伦号合成孔径雷达地表'
              : 'Toggle Venus visible sulfuric cloud deck vs NASA Magellan SAR radar topography'
          }
        >
          {settings.venusRadarMode
            ? isZh
              ? '金星：麦哲伦 SAR 雷达地表'
              : 'Venus: Magellan SAR Radar'
            : isZh
            ? '金星：可见光硫酸云层'
            : 'Venus: Visible Clouds'}
        </button>
      </div>

      {/* Row 4: Solar Spectral Wavelength Filter */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5 rounded-xl bg-[#0F1629] px-2.5 py-2 ring-1 ring-white/[0.06]">
        <div className="mr-1 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-[#F4BD79] whitespace-nowrap">
          <Sun className="h-3.5 w-3.5" />
          <span>{isZh ? '太阳观测波段' : 'Solar Filter'}</span>
        </div>
        {SUN_WAVELENGTH_MODES.map((w) => {
          const active = settings.sunWavelength === w.id;
          return (
            <button
              key={w.id}
              type="button"
              onClick={() =>
                onChange({
                  ...settings,
                  sunWavelength: w.id,
                })
              }
              className={`rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#F4BD79]/20 text-[#F4BD79] ring-1 ring-[#F4BD79]/35'
                  : 'bg-[#0A101E] text-starlight-dim hover:text-starlight'
              }`}
              title={`${w.instrument} (${w.band})`}
            >
              {isZh ? w.labelZh : w.labelEn} · {w.band}
            </button>
          );
        })}
      </div>

      {/* Active Body Observation Asset Provenance */}
      <div className="flex flex-col gap-0.5 border-t border-white/[0.08] pt-2 text-[11px] text-starlight-muted">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px]">
          <span className="uppercase text-starlight-dim">
            {isZh ? '当前天体实测数据源' : 'Active Asset Provenance'}
          </span>
          <span className="text-starlight-dim" aria-hidden="true">
            ·
          </span>
          <span className="text-[#60C5FF]">
            {isZh ? provenance.missionZh : provenance.missionEn}
          </span>
          <span className="text-starlight-dim" aria-hidden="true">
            ·
          </span>
          <span className="text-emerald-400 tabular-nums">
            {activeAssetStatus?.resLabel || provenance.baseRes}
            {activeAssetStatus?.hdLoaded ? ' (HD Streamed)' : ''}
          </span>
        </div>
        <p className="text-[11px] leading-snug text-starlight-dim">
          {isZh ? provenance.notesZh : provenance.notesEn}
        </p>
      </div>
    </div>
  );
}
