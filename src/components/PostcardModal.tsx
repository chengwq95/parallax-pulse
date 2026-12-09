import type { ObserverWorldId } from '../lib/offWorldObserver';
import { useEffect, useState } from 'react';
import { Check, Download, Share2, X } from 'lucide-react';
import { formatDistance, formatLightTime, type EarthGlobeCenter } from '../lib/astronomy';
import type { CelestialLiveSnapshot } from '../lib/celestialCatalog';
import { APP_NAME, COPY, FAR_ENOUGH_NAME, type Lang } from '../lib/i18n';
import { placeDisplayName, type PlacePoint, type WeatherInfo } from '../lib/places';
import { generatePostcardDataUrl } from '../lib/postcard';
import type { SkyLayerOptions } from '../lib/skyRenderer';
import type { MapStyleMode, WorldMapStore } from '../lib/worldMap';
import { useDialogFocus } from '../lib/useDialogFocus';

interface PostcardModalProps {
  open: boolean;
  mode: 'sky' | 'solar3d' | 'scale';
  solar3DSnapshotUrl?: string | null;
  globeCenter?: EarthGlobeCenter | null;
  from: PlacePoint;
  to: PlacePoint;
  fromWeather: WeatherInfo | null;
  observerWorldId: ObserverWorldId;
  toWeather: WeatherInfo | null;
  observationDate: Date;
  altitudeKm: number;
  fitAltitudeKm: number;
  distanceKm: number;
  mapMode: MapStyleMode;
  lang: Lang;
  mapStore: WorldMapStore;
  viewAzDeg: number;
  viewAltDeg: number;
  fovDeg: number;
  layers: SkyLayerOptions;
  selectedSnapshot: CelestialLiveSnapshot | null;
  onClose: () => void;
}

export function PostcardModal({
  open,
  mode,
  solar3DSnapshotUrl,
  globeCenter,
  from,
  to,
  fromWeather,
  observerWorldId,
  toWeather,
  observationDate,
  altitudeKm,
  fitAltitudeKm,
  distanceKm,
  mapMode,
  lang,
  mapStore,
  viewAzDeg,
  viewAltDeg,
  fovDeg,
  layers,
  selectedSnapshot,
  onClose,
}: PostcardModalProps) {
  const dialogRef = useDialogFocus<HTMLDivElement>(open);
  const t = COPY[lang];
  const isScale = mode === 'scale';
  const brand = isScale ? FAR_ENOUGH_NAME : APP_NAME;
  const filenamePrefix = isScale ? 'far-enough' : 'parallax-pulse';
  const title = isScale
    ? lang === 'zh' ? '明信片' : 'Postcard'
    : lang === 'zh' ? '观测底片导出' : 'Observatory Plate';
  const [inscription, setInscription] = useState('');
  const [dataUrl, setDataUrl] = useState('');
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setDataUrl('');
      return;
    }
    if (mode === 'solar3d' && solar3DSnapshotUrl) {
      setDataUrl(solar3DSnapshotUrl);
      return;
    }
    const timer = window.setTimeout(() => {
      const url = generatePostcardDataUrl({
        mode: mode === 'scale' ? 'scale' : 'sky',
        from,
        to,
        fromWeather,
        observerWorldId,
        toWeather,
        observationDate,
        altitudeKm,
        fitAltitudeKm,
        distanceKm,
        mapMode,
        lang,
        inscription,
        mapStore,
        globeCenter,
        viewAzDeg,
        viewAltDeg,
        fovDeg,
        layers,
        selectedSnapshot,
      });
      setDataUrl(url);
    }, inscription ? 200 : 0);
    return () => window.clearTimeout(timer);
  }, [
    open,
    mode,
    solar3DSnapshotUrl,
    from,
    to,
    fromWeather,
    observerWorldId,
    toWeather,
    observationDate,
    altitudeKm,
    fitAltitudeKm,
    distanceKm,
    mapMode,
    lang,
    inscription,
    mapStore,
    globeCenter,
    viewAzDeg,
    viewAltDeg,
    fovDeg,
    layers,
    selectedSnapshot,
  ]);

  if (!open) return null;

  const fromName = placeDisplayName(from, lang);
  const toName = placeDisplayName(to, lang);

  const handleDownload = () => {
    if (!dataUrl) return;
    const slug = `${from.nameEn}-${isScale ? to.nameEn : selectedSnapshot?.obj.id || mode}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${filenamePrefix}-${slug || 'plate'}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleShare = async () => {
    const summary =
      mode === 'sky' && selectedSnapshot
        ? `${fromName} · ${lang === 'zh' ? selectedSnapshot.obj.nameZh : selectedSnapshot.obj.nameEn} · Alt ${selectedSnapshot.altDeg === null ? '—' : `${selectedSnapshot.altDeg.toFixed(1)}°`}${inscription.trim() ? `\n“${inscription.trim()}”` : ''}`
        : `${fromName} ↔ ${toName} · ${formatDistance(distanceKm, lang)} · ${formatLightTime(distanceKm, lang)}`;

    try {
      if (dataUrl && navigator.share) {
        const blob = await (await fetch(dataUrl)).blob();
        const file = new File([blob], `${filenamePrefix}-plate.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title: brand, text: summary, files: [file] });
          return;
        }
        await navigator.share({ title: brand, text: summary });
        return;
      }
    } catch {
      // fall back to clipboard
    }

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(summary);
        setShareFeedback(t.copiedText);
        window.setTimeout(() => setShareFeedback(null), 2500);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-md p-4"
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-y-auto overscroll-contain rounded-2xl border border-white/[0.1] bg-[#2C2C2E] text-starlight shadow-2xl lg:flex-row">
        <div className="flex shrink-0 items-center justify-center bg-[#2C2C2E] p-4 lg:min-w-0 lg:flex-1">
          {dataUrl ? (
            <img
              src={dataUrl}
              alt={title}
              className="max-h-[40dvh] w-auto max-w-full rounded-lg border border-white/[0.1] shadow-2xl lg:max-h-[78dvh]"
            />
          ) : (
            <div className="flex h-64 w-52 items-center justify-center rounded-lg border border-white/[0.08] text-xs text-starlight-muted">
                {lang === 'zh' ? '正在生成高清图片…' : 'Rendering image…'}
            </div>
          )}
        </div>

        <div className="flex w-full shrink-0 flex-col justify-between border-t border-white/[0.08] p-4 sm:p-6 lg:w-80 lg:border-l lg:border-t-0">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold tracking-tight text-starlight">
                  {title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-starlight-muted">
                  {isScale ? t.postcardSubtitle : lang === 'zh'
                    ? '按当前真实坐标与时间定格 1600×2000 高清底片。'
                    : 'High-resolution 1600×2000 plate rendered at live coordinates and timestamp.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-starlight-muted hover:bg-white/[0.06] hover:text-starlight"
                aria-label={t.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5">
              <label htmlFor="plate-note" className="block text-xs font-medium text-starlight-muted">
                {t.inscriptionLabel}
              </label>
              <input
                id="plate-note"
                type="text"
                maxLength={64}
                value={inscription}
                onChange={(e) => setInscription(e.target.value)}
                placeholder={t.inscriptionPlaceholder}
                className="mt-1.5 h-10 w-full rounded-[10px] bg-[#767680]/[0.24] px-3 text-sm text-starlight placeholder:text-starlight-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]/60"
              />
            </div>

            {shareFeedback && (
              <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-[#30D158]">
                <Check className="h-3.5 w-3.5" />
                <span>{shareFeedback}</span>
              </p>
            )}
          </div>

          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!dataUrl}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-[#0A84FF] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0077ED] disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <span>{t.downloadPng}</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleShare}
                className="flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-[#767680]/[0.24] px-3 text-xs font-medium text-starlight transition-colors hover:bg-[#767680]/[0.32]"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>{t.shareCard}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex h-10 items-center justify-center rounded-[10px] bg-[#767680]/[0.24] px-3 text-xs font-medium text-starlight transition-colors hover:bg-[#767680]/[0.32]"
              >
                {t.close}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
