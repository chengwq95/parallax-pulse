import {
  compassLabel,
  formatDec,
  formatDistance,
  formatLightTime,
  formatRA,
  type EarthGlobeCenter,
} from './astronomy';
import type { CelestialLiveSnapshot } from './celestialCatalog';
import { APP_NAME, FAR_ENOUGH_NAME, type Lang } from './i18n';
import type { ObserverWorldId } from './offWorldObserver';
import {
  formatDateInZone,
  formatTimeInZone,
  placeDisplayName,
  type PlacePoint,
  type WeatherInfo,
} from './places';
import { renderAperture } from './renderer';
import { renderSkyDome, type SkyLayerOptions } from './skyRenderer';
import type { MapStyleMode, WorldMapStore } from './worldMap';

export interface PostcardInput {
  mode: 'sky' | 'scale';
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
  inscription: string;
  mapStore: WorldMapStore;
  globeCenter?: EarthGlobeCenter | null;
  // Sky dome snapshot params
  viewAzDeg: number;
  viewAltDeg: number;
  fovDeg: number;
  layers: SkyLayerOptions;
  selectedSnapshot: CelestialLiveSnapshot | null;
}

function formatCoordShort(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${
    lon >= 0 ? 'E' : 'W'
  }`;
}

export function generatePostcardDataUrl(input: PostcardInput): string {
  const {
    mode,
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
  } = input;

  const W = 1600;
  const H = 2000;
  const pad = 72;
  const plateW = W - pad * 2;
  const plateH = 1200;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Deep obsidian observatory print plate background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#090D16');
  bg.addColorStop(1, '#06080F');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Outer calibrated hairline border
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(32, 32, W - 64, H - 64);

  // Render high-resolution main plate (Sky Dome OR Cosmic Scale)
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = plateW;
  plateCanvas.height = plateH;
  const pCtx = plateCanvas.getContext('2d');
  if (pCtx) {
    if (mode === 'sky') {
      renderSkyDome({
        ctx: pCtx,
        width: plateW,
        height: plateH,
        dpr: 1,
        lat: from.lat,
        lon: from.lon,
        date: observationDate,
        viewAzDeg,
        viewAltDeg,
        fovDeg,
        selectedObjectId: selectedSnapshot?.obj.id ?? null,
        hoveredObjectId: null,
        layers,
        lang,
        timeSec: 0,
        observerWorldId,
      });
    } else {
      renderAperture({
        ctx: pCtx,
        width: plateW,
        height: plateH,
        dpr: 1,
        from,
        to,
        altitudeKm,
        fitAltitudeKm,
        distanceKm,
        mapMode,
        lang,
        detentPulse: 0,
        mapStore,
        globeCenter,
        observationDate,
        forExport: true,
      });
    }
    ctx.drawImage(plateCanvas, pad, pad, plateW, plateH);
  }

  // Plate hairline frame
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(pad, pad, plateW, plateH);

  // Corner optical ticks
  const tick = 16;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
  ctx.lineWidth = 2;
  const corners = [
    [pad, pad, 1, 1],
    [pad + plateW, pad, -1, 1],
    [pad, pad + plateH, 1, -1],
    [pad + plateW, pad + plateH, -1, -1],
  ] as const;
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * tick, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * tick);
    ctx.stroke();
  }

  const metaY = pad + plateH + 68;
  const fromName = placeDisplayName(from, lang);
  const toName = placeDisplayName(to, lang);
  const dateLabel = formatDateInZone(observationDate, from, fromWeather);
  const timeLabel = formatTimeInZone(observationDate, from, fromWeather);

  // Eyebrow
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0A84FF';
  ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(
    mode === 'sky'
      ? lang === 'zh'
        ? `${APP_NAME.toUpperCase()} · 天象观测底片`
        : `${APP_NAME.toUpperCase()} · OBSERVATORY SKY PLATE`
      : lang === 'zh'
      ? `${FAR_ENOUGH_NAME.toUpperCase()} · 真实尺度明信片`
      : `${FAR_ENOUGH_NAME.toUpperCase()} · REAL-SCALE POSTCARD`,
    pad,
    metaY
  );

  // Main Headline
  ctx.fillStyle = '#E8EEF7';
  ctx.font = '600 54px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
  const headline =
    mode === 'sky' && selectedSnapshot
      ? `${lang === 'zh' ? selectedSnapshot.obj.nameZh : selectedSnapshot.obj.nameEn} · ${fromName}`
      : `${fromName}  ↔  ${toName}`;
  ctx.fillText(headline.slice(0, 38), pad, metaY + 68);

  // Coordinates & timestamp line
  ctx.fillStyle = '#94A3B8';
  ctx.font = '400 23px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
  const subLine =
    mode === 'sky'
      ? `${formatCoordShort(from.lat, from.lon)}  ·  ${dateLabel}  ${timeLabel}  ·  FOV ${Math.round(fovDeg)}°`
      : `${formatCoordShort(from.lat, from.lon)}  ·  ${dateLabel}  ${timeLabel}${
          toWeather ? `  ·  ${toName} ${toWeather.localTime}` : ''
        }`;
  ctx.fillText(subLine, pad, metaY + 114);

  // Divider
  const ruleY = metaY + 150;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pad, ruleY);
  ctx.lineTo(W - pad, ruleY);
  ctx.stroke();

  // 3 Calibrated Metric Columns
  const colW = plateW / 3;
  const metrics =
    mode === 'sky' && selectedSnapshot
      ? [
          {
            label: lang === 'zh' ? '高度角 / 方位角' : 'ALTITUDE / AZIMUTH',
            val: !selectedSnapshot.positionAvailable ? '—' : `${selectedSnapshot.altDeg >= 0 ? '+' : ''}${selectedSnapshot.altDeg.toFixed(1)}° · ${Math.round(selectedSnapshot.azDeg)}° ${compassLabel(selectedSnapshot.azDeg, lang)}`,
          },
          {
            label: lang === 'zh' ? '赤经 / 赤纬 (J2000)' : 'EQUATORIAL (RA / DEC)',
            val: !selectedSnapshot.positionAvailable ? '—' : `${formatRA(selectedSnapshot.raDeg).slice(0, 7)} · ${formatDec(selectedSnapshot.decDeg).slice(0, 7)}`,
          },
          {
            label: lang === 'zh' ? '距离 / 星等' : 'DISTANCE / MAGNITUDE',
            val: `${selectedSnapshot.distanceText}${selectedSnapshot.mag !== null ? ` · m ${selectedSnapshot.mag.toFixed(1)}` : ''}`,
          },
        ]
      : [
          {
            label: lang === 'zh' ? '真实距离' : 'TRUE DISTANCE',
            val: formatDistance(distanceKm, lang),
          },
          {
            label: lang === 'zh' ? '光行时间' : 'LIGHT DELAY',
            val: formatLightTime(distanceKm, lang),
          },
          {
            label: lang === 'zh' ? '镜头高度' : 'CAMERA ALTITUDE',
            val: formatDistance(altitudeKm, lang),
          },
        ];

  metrics.forEach((m, idx) => {
    const x = pad + idx * colW;
    ctx.fillStyle = '#64748B';
    ctx.font = '500 18px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
    ctx.fillText(m.label, x, ruleY + 46);
    ctx.fillStyle = '#E8EEF7';
    ctx.font = '500 32px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
    ctx.fillText(m.val, x, ruleY + 94);
  });

  // Personal Inscription
  const noteText =
    inscription.trim() ||
    (mode === 'sky'
      ? lang === 'zh'
        ? '同一片星空下，光穿越深空抵达此刻。'
        : 'Under the same sky, starlight crosses deep space to arrive right now.'
      : lang === 'zh'
      ? '距离是真的，我们依然在同一个画框里。'
      : 'The distance is real. We are still in the same frame.');

  ctx.fillStyle = '#CBD5E1';
  ctx.font = 'italic 400 30px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(`“${noteText}”`, pad, H - 152);

  // Quiet footer attribution
  ctx.fillStyle = '#475569';
  ctx.font = '400 17px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(
    'J2000 Ephemeris · Haversine Geodesic · Esri World Imagery · Open-Meteo',
    pad,
    H - 74
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0A84FF';
  ctx.fillText(observationDate.toISOString().slice(0, 16).replace('T', ' ') + ' UTC', W - pad, H - 74);

  return canvas.toDataURL('image/png');
}
