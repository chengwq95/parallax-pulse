import { useId, useMemo, useRef, useState } from 'react';
import { ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import type { Lang } from '../lib/i18n';
import { MAX_OBSERVATION_MS, MIN_OBSERVATION_MS } from '../lib/observationTime';
import { OUMUAMUA_PERIHELION_UTC } from '../lib/orbitalMechanics';
import {
  formatUtcOffsetLabel,
  getEffectiveUtcOffsetMinutes,
  resolveLocalObservationDate,
  type PlacePoint,
  type WeatherInfo,
} from '../lib/places';

export type PlaybackSpeed = 1 | 60 | 900 | 3600 | 86400 | 604800 | 2592000;
export type PlaybackDirection = 1 | -1;

interface TimePlaybackDockProps {
  lang: Lang;
  observerPlace: PlacePoint;
  observerWeather: WeatherInfo | null;
  observationDate: Date;
  isPlaying: boolean;
  speed: PlaybackSpeed;
  direction: PlaybackDirection;
  settingsOpen: boolean;
  onTogglePlay: () => void;
  onSettingsChange: (open: boolean) => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  onDirectionChange: (dir: PlaybackDirection) => void;
  onDateChange: (date: Date) => void;
  onResetNow: () => void;
  onJumpEpoch?: (date: Date, focusBodyId?: string) => void;
}

const SPEEDS: Array<{ value: PlaybackSpeed; label: string }> = [
  { value: 1, label: '1×' },
  { value: 60, label: '1m/s' },
  { value: 900, label: '15m/s' },
  { value: 3600, label: '1h/s' },
  { value: 86400, label: '1d/s' },
  { value: 604800, label: '7d/s' },
  { value: 2592000, label: '30d/s' },
];

const EPOCH_PRESETS: Array<{
  id: string;
  labelEn: string;
  labelZh: string;
  isoUtc: string;
  focusBodyId?: string;
}> = [
  {
    id: 'halley-1986',
    labelEn: '1986 Halley Perihelion',
    labelZh: '1986 哈雷彗星近日点',
    isoUtc: '1986-02-09T11:00:00Z',
    focusBodyId: 'halley',
  },
  {
    id: 'oumuamua-2017',
    labelEn: '2017 ʻOumuamua Hyperbolic Flyby',
    labelZh: '2017 奥陌陌双曲线掠过',
    isoUtc: OUMUAMUA_PERIHELION_UTC,
    focusBodyId: 'oumuamua',
  },
  {
    id: 'neowise-2020',
    labelEn: '2020 NEOWISE Perihelion',
    labelZh: '2020 新智彗星近日点',
    isoUtc: '2020-07-03T16:00:00Z',
    focusBodyId: 'neowise',
  },
  {
    id: 'eclipse-2026',
    labelEn: '2026 Aug 12 Solar Eclipse',
    labelZh: '2026年8月12日 日全食',
    isoUtc: '2026-08-12T17:47:00Z',
    focusBodyId: 'earth',
  },
  {
    id: 'halley-2061',
    labelEn: '2061 Halley Return',
    labelZh: '2061 哈雷彗星回归',
    isoUtc: '2061-07-28T12:00:00Z',
    focusBodyId: 'halley',
  },
];

export function TimePlaybackDock({
  lang,
  observerPlace,
  observerWeather,
  observationDate,
  isPlaying,
  speed,
  direction,
  settingsOpen,
  onTogglePlay,
  onSettingsChange,
  onSpeedChange,
  onDirectionChange,
  onDateChange,
  onResetNow,
  onJumpEpoch,
}: TimePlaybackDockProps) {
  const [skippedTime, setSkippedTime] = useState<{ date: Date; place: PlacePoint } | null>(null);
  const settingsId = useId();
  const readoutId = useId();
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const offsetMin = getEffectiveUtcOffsetMinutes(observerPlace, observerWeather, observationDate);
  const tzLabel = observerPlace.tz === 'UTC' ? 'UTC' : formatUtcOffsetLabel(offsetMin);
  const [firstLocalIso, lastLocalIso] = useMemo(() =>
    [MIN_OBSERVATION_MS, MAX_OBSERVATION_MS].map((timeMs) => {
      const offset = getEffectiveUtcOffsetMinutes(observerPlace, observerWeather, new Date(timeMs));
      return new Date(timeMs + offset * 60_000).toISOString();
    }), [observerPlace, observerWeather]);
  const minLocalDate = firstLocalIso.slice(0, 10);
  const maxLocalDate = lastLocalIso.slice(0, 10);

  // Minute within observer's local 24h day [0..1439]
  const localMs = observationDate.getTime() + offsetMin * 60000;
  const localDayMs = Math.floor(localMs / 86400000) * 86400000;
  const minuteOfDay = Math.floor((localMs - localDayMs) / 60000);

  // Format YYYY-MM-DD and HH:MM in observer's local timezone for native inputs
  const localIso = new Date(localMs).toISOString();
  const isoLocalDate = localIso.slice(0, 10);
  const [yearNum, monthNum, dayNum] = isoLocalDate.split('-').map(Number);
  const displayDate = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(yearNum, monthNum - 1, dayNum)));
  const isoLocalTime = localIso.slice(11, 16);

  const setLocalTime = (dayMs: number, minutes: number) => {
    const date = resolveLocalObservationDate(dayMs + minutes * 60_000, observerPlace, observerWeather, observationDate);
    if (date) {
      setSkippedTime(null);
      onDateChange(date);
    } else {
      setSkippedTime({ date: observationDate, place: observerPlace });
    }
  };

  const handleDateInput = (val: string) => {
    if (val.length !== 10 || val < minLocalDate || val > maxLocalDate) return;
    setLocalTime(Date.parse(`${val}T00:00:00Z`), minuteOfDay);
  };

  const handleTimeInput = (val: string) => {
    if (!val) return;
    const [hh, mm] = val.split(':').map(Number);
    if (Number.isNaN(hh) || Number.isNaN(mm)) return;
    setLocalTime(localDayMs, hh * 60 + mm);
  };

  const closeSettings = () => {
    onSettingsChange(false);
    settingsButtonRef.current?.focus();
  };
  const settingsLabel = lang === 'zh' ? '时间设置' : 'Time settings';
  const fieldClass = 'h-11 w-full min-w-0 rounded-lg bg-[#2C2C2E] px-2.5 text-base text-starlight ring-1 ring-white/[0.08] [color-scheme:dark] lg:text-sm';
  const scrubber = (
    <>
      <span className="text-[11px] text-starlight-muted tabular-nums">00:00</span>
      <input
        type="range"
        min={0}
        max={1439}
        value={minuteOfDay}
        onChange={(e) => setLocalTime(localDayMs, Number(e.target.value))}
        aria-label={lang === 'zh' ? '24小时观测时间滑块' : '24-hour observation time scrubber'}
        aria-valuetext={isoLocalTime}
        className="obs-slider h-9 min-w-0 flex-1"
      />
      <span className="text-[11px] text-starlight-muted tabular-nums">24:00</span>
    </>
  );

  return (
    <section
      aria-label={lang === 'zh' ? '观测时间' : 'Observation time'}
      className="relative z-30 col-span-full shrink-0 border-t border-white/[0.08] bg-[#161617] px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      onKeyDown={(e) => {
        if (settingsOpen && e.key === 'Escape') {
          e.preventDefault();
          closeSettings();
        }
      }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onTogglePlay}
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-full transition-colors ${
            isPlaying ? 'bg-[#0A84FF] text-white' : 'bg-white text-black hover:bg-[#E5E5EA]'
          }`}
          aria-label={isPlaying
            ? lang === 'zh' ? '暂停模拟' : 'Pause simulation'
            : lang === 'zh' ? '播放模拟' : 'Play simulation'}
        >
          {isPlaying ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="h-4 w-4 translate-x-px" fill="currentColor" />}
        </button>
        <button
          ref={settingsButtonRef}
          type="button"
          aria-label={settingsLabel}
          aria-describedby={readoutId}
          aria-expanded={settingsOpen}
          aria-controls={settingsId}
          title={settingsLabel}
          onClick={() => onSettingsChange(!settingsOpen)}
          className="flex h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-[10px] bg-[#2C2C2E] px-3 text-left text-starlight hover:bg-[#3A3A3C] aria-expanded:ring-[#0A84FF]/40 lg:max-w-[14rem]"
        >
          <span id={readoutId} className="flex min-w-0 items-center gap-x-2 gap-y-0.5 flex-wrap text-xs tabular-nums">
            <time dateTime={observationDate.toISOString()} className="whitespace-nowrap font-medium">
              {displayDate} <span className="ml-1 text-[#409CFF]">{isoLocalTime}</span>
            </time>
            <span className="whitespace-nowrap text-[11px] text-starlight-muted [font-variant-numeric:normal]">{tzLabel}</span>
          </span>
          <ChevronUp className={`h-4 w-4 shrink-0 text-[#409CFF] transition-transform ${settingsOpen ? 'rotate-180' : ''}`} />
        </button>
        <button
          type="button"
          onClick={onResetNow}
          className="flex h-11 shrink-0 items-center gap-1.5 rounded-[10px] bg-[#2C2C2E] px-3 text-xs font-medium text-[#409CFF] transition-colors hover:bg-[#3A3A3C] whitespace-nowrap"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {lang === 'zh' ? '此刻' : 'Now'}
        </button>
        {!settingsOpen && <div className="ml-3 hidden min-w-0 flex-1 items-center gap-2.5 lg:flex">{scrubber}</div>}
      </div>
      <div
        id={settingsId}
        hidden={!settingsOpen}
        className="observation-time-settings mt-2 max-h-[min(35dvh,19rem)] overflow-y-auto overscroll-contain rounded-xl border border-white/[0.08] bg-[#2C2C2E] px-3 py-2"
      >
        {settingsOpen && (
          <>
            <div className="flex items-center gap-2.5">{scrubber}</div>
            <div className="observation-time-fields grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
              <label className="grid min-w-0 gap-1 text-xs text-starlight-muted">
                {lang === 'zh' ? '观测日期' : 'Date'}
                <input type="date" min={minLocalDate} max={maxLocalDate} value={isoLocalDate}
                  onChange={(e) => handleDateInput(e.target.value)} className={fieldClass} />
              </label>
              <label className="grid min-w-0 gap-1 text-xs text-starlight-muted">
                {lang === 'zh' ? '当地时间' : 'Local time'}
                <input type="time" value={isoLocalTime}
                  min={isoLocalDate === minLocalDate ? firstLocalIso.slice(11, 16) : undefined}
                  max={isoLocalDate === maxLocalDate ? lastLocalIso.slice(11, 16) : undefined}
                  onChange={(e) => handleTimeInput(e.target.value)} className={fieldClass} />
              </label>
              <label className="grid min-w-0 gap-1 text-xs text-starlight-muted">
                {lang === 'zh' ? '播放倍率' : 'Playback speed'}
                <select value={speed} onChange={(e) => onSpeedChange(Number(e.target.value) as PlaybackSpeed)} className={fieldClass}>
                  {SPEEDS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-1 text-xs text-starlight-muted">
                {lang === 'zh' ? '播放方向' : 'Playback direction'}
                <select value={direction} onChange={(e) => onDirectionChange(Number(e.target.value) as PlaybackDirection)} className={fieldClass}>
                  <option value={1}>{lang === 'zh' ? '向前' : 'Forward'}</option>
                  <option value={-1}>{lang === 'zh' ? '倒流' : 'Reverse'}</option>
                </select>
              </label>
              {onJumpEpoch && (
                <label className="col-span-2 grid min-w-0 gap-1 text-xs text-starlight-muted lg:col-span-1">
                  {lang === 'zh' ? '历史与未来天象' : 'Astronomical events'}
                  <select
                    value=""
                    onChange={(e) => {
                      const preset = EPOCH_PRESETS.find((epoch) => epoch.id === e.target.value);
                      if (!preset) return;
                      onJumpEpoch(new Date(preset.isoUtc), preset.focusBodyId);
                      closeSettings();
                    }}
                    className={fieldClass}
                  >
                    <option value="" disabled>{lang === 'zh' ? '选择天象…' : 'Choose an event…'}</option>
                    {EPOCH_PRESETS.map((epoch) => (
                      <option key={epoch.id} value={epoch.id}>{lang === 'zh' ? epoch.labelZh : epoch.labelEn}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </>
        )}
      </div>
      {skippedTime?.date === observationDate && skippedTime.place === observerPlace && (
        <p role="status" className="mt-2 text-xs text-[#FF9F0A]">
          {lang === 'zh'
            ? '所选当地时间因时钟调整而跳过，请选择其他时间。'
            : 'The local clock skips that time. Choose another time.'}
        </p>
      )}
    </section>
  );
}
