import {
  AU_KM,
  EARTH_ELEMENTS,
  EARTH_GLOBE_FADE_ALTITUDE_KM,
  EARTH_GLOBE_FULL_ALTITUDE_KM,
  EARTH_RADIUS_KM,
  MIN_ALTITUDE_KM,
  PLANETS,
  TAN_HALF_FOV,
  clamp,
  compassLabel,
  computeScaleCenter,
  earthGlobeRadiusPx,
  formatDistance,
  greatCircleArc,
  initialBearingDeg,
  latLonToUnit,
  lerp,
  moonEphemeris,
  orbitEllipsePointsKm,
  planetHelioEclKm,
  slerpLatLon,
  smoothstep,
  subsolarLatLon,
  voyager1DistanceKm,
  wrapLon,
  type EarthGlobeCenter,
} from './astronomy';
import { NATURAL_MOONS, computeMoonOffsetEclipticAU } from './orbitalMechanics';
import type { Lang } from './i18n';
import { placeDisplayName, type PlacePoint } from './places';
import { mercatorYNorm, type GlobeTextureBuffer, type MapStyleMode, type WorldMapStore } from './worldMap';

const D2R = Math.PI / 180;
export const COSMIC_PARTICLE_MIN_ALTITUDE_KM = 10000;
export const COSMIC_PARTICLE_MAX_COUNT = 180;

/**
 * Normalized deep-space particle density [0..1] as a function of altitude.
 * Zero at or below 10,000 km, rising smoothly through the thinning exosphere
 * and cislunar space toward full density in deep interplanetary vacuum.
 */
export function computeCosmicParticleDensity(altitudeKm: number): number {
  if (altitudeKm <= COSMIC_PARTICLE_MIN_ALTITUDE_KM) return 0;
  const decadesAbove = Math.log10(altitudeKm / COSMIC_PARTICLE_MIN_ALTITUDE_KM);
  const onset = smoothstep(0, 0.35, decadesAbove);
  const vacuumProgression = 1 - Math.exp(-decadesAbove * 0.62);
  return clamp(onset * (0.14 + 0.86 * vacuumProgression), 0, 1);
}

/**
 * Continuous active deep-space particle count for the given altitude.
 */
export function computeCosmicParticleCount(altitudeKm: number): number {
  return computeCosmicParticleDensity(altitudeKm) * COSMIC_PARTICLE_MAX_COUNT;
}

export interface RenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  from: PlacePoint;
  to: PlacePoint;
  altitudeKm: number;
  fitAltitudeKm: number;
  distanceKm: number;
  mapMode: MapStyleMode;
  lang: Lang;
  detentPulse: number; // 0..1 highlight when aligned
  mapStore: WorldMapStore;
  globeCenter?: EarthGlobeCenter | null;
  observationDate?: Date;
  timeSec?: number;
  zoomVelocity?: number;
  forExport?: boolean;
  /** Screen areas, in CSS pixels, that HTML controls cover. Floating labels move out of them. */
  reservedRects?: ScreenRect[];
}

export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function rectsOverlap(a: ScreenRect, b: ScreenRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export interface FrameState {
  bothInFrame: boolean;
  inMapRange: boolean;
  mapOverview: boolean;
  activeProvider: 'esri' | 'esriStreet';
  usedHighZoomFallback: boolean;
  isOffline: boolean;
  inDeepSpace: boolean;
}

// Deterministic fine archival starfield
const STARS: Array<{ u: number; v: number; r: number; a: number; warm: boolean }> = (() => {
  let s = 918273645;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const arr: Array<{ u: number; v: number; r: number; a: number; warm: boolean }> = [];
  for (let i = 0; i < 240; i++) {
    arr.push({
      u: rnd(),
      v: rnd(),
      r: rnd() < 0.88 ? 0.55 + rnd() * 0.65 : 1.2 + rnd() * 0.6,
      a: 0.16 + rnd() * 0.62,
      warm: rnd() < 0.28,
    });
  }
  return arr;
})();

// Subtle slow-moving deep-cosmos dust motes (active only above 10,000 km)
interface CosmicParticle {
  angle: number;
  basePhase: number;
  depth: number;
  omega: number;
  size: number;
  alpha: number;
  phase: number;
  twinkleRate: number;
  warm: boolean;
}

const COSMIC_PARTICLES: CosmicParticle[] = (() => {
  let s = 42918371;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const arr: CosmicParticle[] = [];
  for (let i = 0; i < COSMIC_PARTICLE_MAX_COUNT; i++) {
    const depth = 0.26 + rnd() * 0.74;
    const dir = rnd() < 0.5 ? -1 : 1;
    // Particles revealed deeper in vacuum are progressively finer, mimicking dark adaptation
    const tier = i / COSMIC_PARTICLE_MAX_COUNT;
    arr.push({
      angle: rnd() * Math.PI * 2,
      basePhase: rnd(),
      depth,
      omega: dir * (0.003 + rnd() * 0.008) * depth,
      size: (0.62 - 0.18 * tier) + depth * (1.02 - 0.22 * tier),
      alpha: (0.14 - 0.04 * tier) + depth * (0.33 - 0.08 * tier),
      phase: rnd() * Math.PI * 2,
      twinkleRate: 0.35 + rnd() * 0.65,
      warm: rnd() < 0.36,
    });
  }
  return arr;
})();

// Pre-rendered Gaussian depth-of-field Circle-of-Confusion sprites (6 blur levels × warm/cool).
// Gives true optical defocus falloff at 60fps without expensive per-particle ctx.filter passes.
const DOF_BLUR_LEVELS = 6;
const DOF_SPRITE_SIZE = 32;

function createDofSprite(rgb: [number, number, number], blurFactor: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = DOF_SPRITE_SIZE;
  c.height = DOF_SPRITE_SIZE;
  const sctx = c.getContext('2d');
  if (!sctx) return null;

  const img = sctx.createImageData(DOF_SPRITE_SIZE, DOF_SPRITE_SIZE);
  const data = img.data;
  const half = DOF_SPRITE_SIZE / 2;
  const sigma = 0.21 + blurFactor * 0.23;
  const twoSigma2 = 2 * sigma * sigma;

  for (let py = 0; py < DOF_SPRITE_SIZE; py++) {
    const dy = (py + 0.5 - half) / half;
    for (let px = 0; px < DOF_SPRITE_SIZE; px++) {
      const dx = (px + 0.5 - half) / half;
      const r = Math.hypot(dx, dy);
      if (r >= 1) continue;
      const gauss = Math.exp(-(r * r) / twoSigma2);
      const edgeWindow = 1 - smoothstep(0.68, 1.0, r);
      const alpha = clamp(gauss * edgeWindow, 0, 1);
      const idx = (py * DOF_SPRITE_SIZE + px) * 4;
      data[idx] = rgb[0];
      data[idx + 1] = rgb[1];
      data[idx + 2] = rgb[2];
      data[idx + 3] = Math.round(alpha * 255);
    }
  }
  sctx.putImageData(img, 0, 0);
  return c;
}

const DOF_SPRITES_WARM: Array<HTMLCanvasElement | null> = Array.from(
  { length: DOF_BLUR_LEVELS },
  (_, k) => createDofSprite([244, 236, 218], k / (DOF_BLUR_LEVELS - 1))
);
const DOF_SPRITES_COOL: Array<HTMLCanvasElement | null> = Array.from(
  { length: DOF_BLUR_LEVELS },
  (_, k) => createDofSprite([206, 222, 245], k / (DOF_BLUR_LEVELS - 1))
);

/**
 * Optical depth-of-field defocus factor [0..1] based on distance from the camera plane.
 * Particles near the camera plane (high depth / outer aperture) remain sharp (0);
 * particles further back soften smoothly into a subtle Gaussian Circle of Confusion (toward 1).
 */
export function computeParticleDefocus(depth: number, rNorm: number): number {
  const cameraProximity = clamp(depth * (0.52 + 0.48 * rNorm), 0, 1);
  return smoothstep(0.18, 0.9, 1 - cameraProximity);
}

// Cached orthographic globe canvas so we only rasterize pixels at high performance
const sphereCanvas = document.createElement('canvas');
const sphereCtx = sphereCanvas.getContext('2d');
let lastSphereSig = '';
let lastSphereTexture: GlobeTextureBuffer | null = null;

function renderOrthographicEarthBitmap(
  centerLat: number,
  centerLon: number,
  sunLat: number,
  sunLon: number,
  tex: GlobeTextureBuffer,
  sizePx: number
): HTMLCanvasElement {
  const dim = clamp(Math.round(sizePx), 140, 360);
  const sig = `${dim}|${centerLat.toFixed(1)}|${centerLon.toFixed(1)}|${sunLat.toFixed(0)}|${sunLon.toFixed(0)}`;
  if (sig === lastSphereSig && tex === lastSphereTexture && sphereCanvas.width === dim) {
    return sphereCanvas;
  }
  lastSphereSig = sig;
  lastSphereTexture = tex;
  if (sphereCanvas.width !== dim || sphereCanvas.height !== dim) {
    sphereCanvas.width = dim;
    sphereCanvas.height = dim;
  }
  if (!sphereCtx) return sphereCanvas;

  const img = sphereCtx.createImageData(dim, dim);
  const out = img.data;
  const half = dim / 2;
  const radius = half - 1;

  const cLat = centerLat * D2R;
  const cLon = centerLon * D2R;
  const cosLat0 = Math.cos(cLat);
  const sinLat0 = Math.sin(cLat);

  const sun = latLonToUnit(sunLat, sunLon);
  const tw = tex.width;
  const th = tex.height;
  const td = tex.data;
  const isMerc = tex.isMercator;

  for (let py = 0; py < dim; py++) {
    const ny = (half - py) / radius; // +1 north, -1 south
    const ny2 = ny * ny;
    if (ny2 > 1) continue;

    for (let px = 0; px < dim; px++) {
      const nx = (px - half) / radius;
      const r2 = nx * nx + ny2;
      if (r2 > 1) continue;

      const nz = Math.sqrt(1 - r2);
      // Orthographic inverse to lat/lon
      const sinLat = ny * cosLat0 + nz * sinLat0;
      const lat = Math.asin(clamp(sinLat, -1, 1));
      const lon = cLon + Math.atan2(nx, nz * cosLat0 - ny * sinLat0);

      // Wrap lon to [-PI, PI]
      const lonDeg = wrapLon(lon / D2R);
      const latDeg = lat / D2R;

      // Sample source Earth texture
      const u = ((lonDeg + 180) / 360) * (tw - 1);
      const v = isMerc
        ? mercatorYNorm(latDeg) * (th - 1)
        : ((90 - latDeg) / 180) * (th - 1);
      const tx = clamp(Math.floor(u), 0, tw - 1);
      const ty = clamp(Math.floor(v), 0, th - 1);
      const ti = (ty * tw + tx) * 4;

      const baseR = td[ti];
      const baseG = td[ti + 1];
      const baseB = td[ti + 2];

      // Real 3D surface normal on unit sphere
      const cl = Math.cos(lat);
      const wx = cl * Math.cos(lon);
      const wy = Math.sin(lat);
      const wz = cl * Math.sin(lon);

      // Real solar illumination dot product
      const sunDot = wx * sun.x + wy * sun.y + wz * sun.z;
      const day = smoothstep(-0.1, 0.24, sunDot);
      const twilight = Math.exp(-Math.pow((sunDot + 0.01) / 0.14, 2));

      // Limb atmospheric scatter (Rayleigh rim)
      // The rim glow is sunlight scattered by the atmosphere, so it fades on the night side.
      const limb = Math.pow(1 - nz, 2.7) * (0.25 + 0.75 * day);
      const shade = 0.24 + 0.82 * day;

      let rr = baseR * shade + twilight * 28 + limb * (38 + 46 * day);
      let gg = baseG * shade + twilight * 16 + limb * (72 + 52 * day);
      let bb = baseB * shade + (1 - day) * 18 + limb * (128 + 64 * day);

      // Soft anti-aliased sphere edge
      const edgeAlpha = clamp((1 - Math.sqrt(r2)) * radius * 1.4, 0, 1);

      const oi = (py * dim + px) * 4;
      out[oi] = clamp(rr, 0, 255);
      out[oi + 1] = clamp(gg, 0, 255);
      out[oi + 2] = clamp(bb, 0, 255);
      out[oi + 3] = Math.round(edgeAlpha * 255);
    }
  }

  sphereCtx.putImageData(img, 0, 0);
  return sphereCanvas;
}

function projectOrtho(
  latDeg: number,
  lonDeg: number,
  centerLat: number,
  centerLon: number,
  cx: number,
  cy: number,
  radiusPx: number
): { x: number; y: number; visible: boolean; z: number } {
  const lat = latDeg * D2R;
  const lon = lonDeg * D2R;
  const lat0 = centerLat * D2R;
  const lon0 = centerLon * D2R;
  const dLon = lon - lon0;

  const cosLat = Math.cos(lat);
  const sinLat = Math.sin(lat);
  const cosLat0 = Math.cos(lat0);
  const sinLat0 = Math.sin(lat0);
  const cosDLon = Math.cos(dLon);

  const z = sinLat0 * sinLat + cosLat0 * cosLat * cosDLon;
  const x = cx + radiusPx * cosLat * Math.sin(dLon);
  const y = cy - radiusPx * (cosLat0 * sinLat - sinLat0 * cosLat * cosDLon);
  return { x, y, visible: z >= -0.02, z };
}

function drawRegistrationPin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  label: string,
  alignRight: boolean,
  dimmed = false,
  compact = false,
  boundsWidth = Infinity,
  reservedRects: ScreenRect[] = []
): void {
  ctx.save();
  ctx.globalAlpha = dimmed ? 0.52 : 1;

  // Crisp engraved target ring + center point
  ctx.strokeStyle = 'rgba(245, 245, 247, 0.92)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(x, y, compact ? 5.5 : 7, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, compact ? 3.5 : 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Short engraved crosshair ticks
  ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
  ctx.lineWidth = 1;
  const rIn = compact ? 7 : 9;
  const rOut = compact ? 10 : 13;
  ctx.beginPath();
  ctx.moveTo(x - rOut, y);
  ctx.lineTo(x - rIn, y);
  ctx.moveTo(x + rIn, y);
  ctx.lineTo(x + rOut, y);
  ctx.moveTo(x, y - rOut);
  ctx.lineTo(x, y - rIn);
  ctx.moveTo(x, y + rIn);
  ctx.lineTo(x, y + rOut);
  ctx.stroke();

  if (label) {
    ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
    const tw = ctx.measureText(label).width;
    const padX = 7;
    const boxW = tw + padX * 2;
    const boxH = 20;
    let placeLeft = alignRight;
    if (placeLeft && x - (boxW + 13) < 4) placeLeft = false;
    else if (!placeLeft && x + 13 + boxW > boundsWidth - 4) placeLeft = true;
    // Flip to the other side if the label would sit under an HTML control.
    const boxAt = (left: boolean): ScreenRect => ({ x: x + (left ? -(boxW + 13) : 13), y: y - boxH / 2, w: boxW, h: boxH });
    if (reservedRects.some((r) => rectsOverlap(boxAt(placeLeft), r)) && !reservedRects.some((r) => rectsOverlap(boxAt(!placeLeft), r))) {
      placeLeft = !placeLeft;
    }
    const offsetX = placeLeft ? -(boxW + 13) : 13;
    const bx = x + offsetX;
    const by = y - boxH / 2;

    ctx.fillStyle = 'rgba(28, 28, 30, 0.86)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#F5F5F7';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, bx + padX, y + 0.5);
  }
  ctx.restore();
}

function drawOutOfFrameArrow(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bearingDeg: number,
  label: string,
  color: string,
  reservedRects: ScreenRect[] = []
): void {
  const rad = ((bearingDeg - 90) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);

  const marginX = Math.min(82, width * 0.24);
  const marginY = Math.min(54, height * 0.16);
  const halfW = width / 2 - marginX;
  const halfH = height / 2 - marginY;

  const tx = Math.abs(dx) > 1e-4 ? halfW / Math.abs(dx) : 1e9;
  const ty = Math.abs(dy) > 1e-4 ? halfH / Math.abs(dy) : 1e9;
  const t = Math.min(tx, ty);

  const px = clamp(width / 2 + dx * t, 68, width - 68);
  const py = clamp(height / 2 + dy * t, 46, height - 46);

  ctx.save();
  ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
  const tw = ctx.measureText(label).width;
  const boxW = tw + 26;
  const boxH = 24;
  const bx = clamp(px - boxW / 2, 12, width - boxW - 12);
  let by = clamp(py - boxH / 2, 12, height - boxH - 12);
  // Slide the chip vertically out of any HTML control it would sit under.
  for (let pass = 0; pass < reservedRects.length; pass++) {
    const hit = reservedRects.find((r) => rectsOverlap({ x: bx, y: by, w: boxW, h: boxH }, r));
    if (!hit) break;
    by = by + boxH / 2 < height / 2 ? hit.y + hit.h + 14 : hit.y - boxH - 14;
    by = clamp(by, 12, height - boxH - 12);
  }

  ctx.fillStyle = 'rgba(28, 28, 30, 0.86)';
  ctx.strokeStyle = 'rgba(245, 245, 247, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 4);
  ctx.fill();
  ctx.stroke();

  // Accent dot + directional arrow
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(bx + 10, by + boxH / 2, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F5F5F7';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(label, bx + 18, by + boxH / 2 + 0.5);

  // Small chevron pointing along true bearing
  const tipX = bx + boxW / 2 + dx * (boxW / 2 + 9);
  const tipY = by + boxH / 2 + dy * (boxH / 2 + 9);
  if (tipX > 8 && tipX < width - 8 && tipY > 8 && tipY < height - 8) {
    ctx.translate(tipX, tipY);
    ctx.rotate(rad);
    ctx.strokeStyle = '#F5F5F7';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-5, -4);
    ctx.lineTo(1, 0);
    ctx.lineTo(-5, 4);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderAperture(params: RenderParams): FrameState {
  const {
    ctx,
    width,
    height,
    dpr,
    from,
    to,
    altitudeKm,
    fitAltitudeKm,
    distanceKm,
    mapMode,
    lang,
    detentPulse,
    mapStore,
    globeCenter,
    observationDate,
    timeSec = 0,
    zoomVelocity = 0,
    forExport,
    reservedRects = [],
  } = params;
  const obsDate = observationDate ?? new Date();

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Deep archival obsidian-slate optical background
  ctx.fillStyle = '#0D121A';
  ctx.fillRect(0, 0, width, height);

  const isCelestialTo = to.kind === 'celestial';

  const centerLL = computeScaleCenter(from, isCelestialTo ? null : to, altitudeKm, fitAltitudeKm);

  // The celestial camera still uses logarithmic progress across its much larger distance range.
  const logMin = Math.log(MIN_ALTITUDE_KM);
  const logFit = Math.log(Math.max(fitAltitudeKm, MIN_ALTITUDE_KM * 2));
  const logH = Math.log(clamp(altitudeKm, MIN_ALTITUDE_KM, 3.6e10));
  const progressToFit = clamp((logH - logMin) / Math.max(0.01, logFit - logMin), 0, 1);

  const mapAlpha = 1 - smoothstep(1300, EARTH_GLOBE_FULL_ALTITUDE_KM, altitudeKm);
  const spaceAlpha = smoothstep(1400, 4200, altitudeKm);
  const solarAlpha = smoothstep(52000, 180000, altitudeKm);

  mapStore.prepareOverview(altitudeKm >= 1100 && altitudeKm <= 180000);
  let activeProvider: 'esri' | 'esriStreet' = mapStore.resolveProvider(altitudeKm, mapMode);
  let usedFallback = mapStore.usedHighZoomFallback;
  let hasTileDetail = false;

  // 1. STARFIELD (visible once Earth curvature or deep space appears)
  if (spaceAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = spaceAlpha;
    for (const st of STARS) {
      ctx.fillStyle = st.warm
        ? `rgba(244, 232, 210, ${st.a})`
        : `rgba(218, 229, 245, ${st.a})`;
      ctx.beginPath();
      ctx.arc(st.u * width, st.v * height, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 1b. DEEP-COSMOS PARALLAX PARTICLES (density & count scale smoothly above 10,000 km)
  if (altitudeKm > COSMIC_PARTICLE_MIN_ALTITUDE_KM) {
    const particleDensity = computeCosmicParticleDensity(altitudeKm);
    const activeCount = particleDensity * COSMIC_PARTICLES.length;
    const renderCount = Math.min(COSMIC_PARTICLES.length, Math.ceil(activeCount));
    const atmosphereClarity = smoothstep(
      COSMIC_PARTICLE_MIN_ALTITUDE_KM,
      COSMIC_PARTICLE_MIN_ALTITUDE_KM * 2.8,
      altitudeKm
    );
    if (renderCount > 0 && atmosphereClarity > 0.004) {
      const cx = width / 2;
      const cy = height / 2;
      const maxR = Math.hypot(cx, cy) * 1.06;
      const logDeep = Math.log(altitudeKm / COSMIC_PARTICLE_MIN_ALTITUDE_KM);
      const tAnim = forExport ? 0 : timeSec;
      const activeZoomVel = forExport ? 0 : zoomVelocity;

      // Exponential perspective mapping: rNorm(u) = R_MIN * (1 / R_MIN)^u
      // Because drNorm/du = rNorm * ln(1 / R_MIN), particle speed scales directly
      // with distance from the aperture center — slow near center, brisk at the rim.
      const rMin = 0.085;
      const lnInvRMin = Math.log(1 / rMin);
      const radialZoomGain = 0.12;
      const ambientRate = 0.017;

      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < renderCount; i++) {
        // Softly fade newly recruited particles in across a 6-particle window so count grows with zero pop-in
        const spawnFade = clamp((activeCount - i) / 6, 0, 1);
        if (spawnFade <= 0.005) continue;

        const p = COSMIC_PARTICLES[i];
        const radialTravel = logDeep * radialZoomGain * p.depth + tAnim * ambientRate * p.depth;
        const u = (((p.basePhase - radialTravel) % 1) + 1) % 1;
        const edgeFade = smoothstep(0.0, 0.22, u) * (1 - smoothstep(0.84, 1.0, u));
        if (edgeFade <= 0.005) continue;

        const rNorm = rMin * Math.exp(u * lnInvRMin);
        const theta = p.angle + tAnim * p.omega;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const distPx = rNorm * maxR;
        const x = cx + cosT * distPx;
        const y = cy + sinT * distPx;

        // Perspective proximity boost & optical depth-of-field defocus
        const perspectiveScale = 0.62 + 0.68 * rNorm;
        const dotRadius = p.size * perspectiveScale;
        const defocus = computeParticleDefocus(p.depth, rNorm);
        const twinkle = 0.74 + 0.26 * Math.sin(tAnim * p.twinkleRate + p.phase);
        const a = atmosphereClarity * spawnFade * p.alpha * edgeFade * twinkle * (0.72 + 0.38 * rNorm);

        // Delicate radial motion trail proportional to local screen-space zoom velocity (distPx)
        if (Math.abs(activeZoomVel) > 0.04) {
          const radialZoomSpeedPx = activeZoomVel * radialZoomGain * p.depth * lnInvRMin * distPx;
          const tailOffset = clamp(radialZoomSpeedPx * 0.055, -18, 18);
          if (Math.abs(tailOffset) > 1.2) {
            const tx = x + cosT * tailOffset;
            const ty = y + sinT * tailOffset;
            const trailAlpha = a * 0.56 * (1 - defocus * 0.48);
            const trail = ctx.createLinearGradient(x, y, tx, ty);
            trail.addColorStop(
              0,
              p.warm ? `rgba(244, 236, 218, ${trailAlpha})` : `rgba(206, 222, 245, ${trailAlpha})`
            );
            trail.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.strokeStyle = trail;
            ctx.lineWidth = Math.max(0.6, dotRadius * (0.82 + defocus * 0.95));
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(tx, ty);
            ctx.stroke();
          }
        }

        // Depth-of-field soft Gaussian Circle of Confusion for particles further from camera plane
        if (defocus > 0.03) {
          const blurLevel = clamp(
            Math.round(defocus * (DOF_BLUR_LEVELS - 1)),
            0,
            DOF_BLUR_LEVELS - 1
          );
          const sprite = p.warm ? DOF_SPRITES_WARM[blurLevel] : DOF_SPRITES_COOL[blurLevel];
          const dofAlpha = a * smoothstep(0.02, 0.42, defocus) * (0.88 - defocus * 0.28);
          if (sprite && dofAlpha > 0.003) {
            const cocRadius = dotRadius * (2.0 + defocus * 3.4);
            ctx.globalAlpha = dofAlpha;
            ctx.drawImage(sprite, x - cocRadius, y - cocRadius, cocRadius * 2, cocRadius * 2);
            ctx.globalAlpha = 1;
          }
        }

        // Focused crisp core (strongest near camera plane, smoothly yielding to blur at depth)
        const sharpness = 1 - smoothstep(0.16, 0.74, defocus);
        if (sharpness > 0.02) {
          const sharpAlpha = a * sharpness;
          if (p.depth * (0.5 + 0.5 * rNorm) > 0.62) {
            const haloR = dotRadius * 3.2;
            const halo = ctx.createRadialGradient(x, y, 0, x, y, haloR);
            halo.addColorStop(
              0,
              p.warm
                ? `rgba(244, 232, 210, ${sharpAlpha * 0.5})`
                : `rgba(196, 218, 246, ${sharpAlpha * 0.5})`
            );
            halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(x, y, haloR, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = p.warm
            ? `rgba(244, 236, 218, ${sharpAlpha})`
            : `rgba(206, 222, 245, ${sharpAlpha})`;
          ctx.beginPath();
          ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  // 2. GROUND MAP TILES (Street -> City -> Continent)
  let pinFromScreen = { x: width / 2, y: height / 2, visible: true };
  let pinToScreen = { x: width / 2, y: height / 2, visible: false };

  if (mapAlpha > 0.005) {
    ctx.save();
    ctx.globalAlpha = mapAlpha;
    const mpp = (2 * altitudeKm * 1000 * TAN_HALF_FOV) / Math.max(1, height);
    const cosLat = Math.max(0.14, Math.cos(centerLL.lat * D2R));
    const mppDev = mpp / Math.min(dpr, 2);
    const rawZ = Math.round(Math.log2((156543.03392 * cosLat) / Math.max(mppDev, 1e-5)));

    // Check if center street tile is blank rural/empty in auto mode
    if (mapMode === 'auto' && activeProvider === 'esriStreet') {
      const zCheck = mapStore.clampZoom('esriStreet', rawZ);
      const nCheck = 1 << zCheck;
      const cxCheck = Math.floor(((centerLL.lon + 180) / 360) * nCheck);
      const cyCheck = Math.floor(mercatorYNorm(centerLL.lat) * nCheck);
      if (mapStore.isTileLowDetail('esriStreet', zCheck, cxCheck, cyCheck)) {
        mapStore.streetCenterLowDetail = true;
        activeProvider = 'esri';
      }
    }

    const z = mapStore.clampZoom(activeProvider, rawZ);
    const allowAlternateProvider = mapMode === 'auto';
    if (!forExport) mapStore.prioritizeZoom(activeProvider, z, allowAlternateProvider);
    const n = 1 << z;
    const worldPx = 256 * n;
    const cx = ((centerLL.lon + 180) / 360) * worldPx;
    const cy = mercatorYNorm(centerLL.lat) * worldPx;

    const tileResMpp = (156543.03392 * cosLat) / n;
    const k = tileResMpp / Math.max(mpp, 1e-9);
    const halfWt = width / 2 / Math.max(k, 1e-9);
    const halfHt = height / 2 / Math.max(k, 1e-9);

    const x0 = Math.floor((cx - halfWt) / 256) - 1;
    const x1 = Math.floor((cx + halfWt) / 256) + 1;
    const y0 = Math.max(0, Math.floor((cy - halfHt) / 256) - 1);
    const y1 = Math.min(n - 1, Math.floor((cy + halfHt) / 256) + 1);
    const tileSize = 256 * k;

    // Backdrop outside the Mercator coverage limits.
    ctx.fillStyle = activeProvider === 'esriStreet' ? '#DDD8CC' : '#12202E';
    ctx.fillRect(0, 0, width, height);

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const dx = (tx * 256 - cx) * k + width / 2;
        const dy = (ty * 256 - cy) * k + height / 2;
        if (dx > width || dx + tileSize < 0 || dy > height || dy + tileSize < 0) continue;
        const detail = mapStore.drawTile(ctx, activeProvider, z, tx, ty, dx, dy, tileSize + 0.65, allowAlternateProvider);
        if (detail !== 'overview') hasTileDetail = true;
        if (detail === 'detail') continue;
        usedFallback = true;
        if (!forExport) {
          mapStore.requestVisibleTile(activeProvider, z, tx, ty, allowAlternateProvider, detail === 'overview');
        }
      }
    }

    // Subtle editorial paper-plate contrast vignette
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.25,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(10, 14, 20, 0.34)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Exact Mercator screen projection for map pins
    const projectMap = (lat: number, lon: number) => {
      const px = ((lon + 180) / 360) * worldPx;
      // Handle antimeridian wrap smoothly
      let dPx = px - cx;
      if (dPx > worldPx / 2) dPx -= worldPx;
      if (dPx < -worldPx / 2) dPx += worldPx;
      const py = mercatorYNorm(lat) * worldPx;
      return {
        x: width / 2 + dPx * k,
        y: height / 2 + (py - cy) * k,
      };
    };

    const mFrom = projectMap(from.lat, from.lon);
    pinFromScreen = { x: mFrom.x, y: mFrom.y, visible: true };
    if (!isCelestialTo) {
      const mTo = projectMap(to.lat, to.lon);
      pinToScreen = { x: mTo.x, y: mTo.y, visible: true };

      // Draw crisp geodesic line on map when both points are nearby or approaching frame
      const arcPts = greatCircleArc(from.lat, from.lon, to.lat, to.lon, 40);
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      let prevX: number | null = null;
      for (const pt of arcPts) {
        const sp = projectMap(pt.lat, pt.lon);
        if (prevX !== null && Math.abs(sp.x - prevX) > width * 0.75) {
          ctx.moveTo(sp.x, sp.y);
        } else if (prevX === null) {
          ctx.moveTo(sp.x, sp.y);
        } else {
          ctx.lineTo(sp.x, sp.y);
        }
        prevX = sp.x;
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // 3. ORTHOGRAPHIC 3D EARTH GLOBE (1,400 km -> 180,000 km)
  const globeBlend = smoothstep(1400, EARTH_GLOBE_FULL_ALTITUDE_KM, altitudeKm);
  const globeAlpha = globeBlend * (1 - smoothstep(EARTH_GLOBE_FADE_ALTITUDE_KM, 420000, altitudeKm));
  const earthRadiusPx = earthGlobeRadiusPx(altitudeKm, height);
  const showGlobe = globeAlpha > 0.008 && earthRadiusPx >= 1.5;

  if (showGlobe) {
    // Fade back to the map's automatic center as the globe meets the ground view.
    const globeView = globeCenter && globeBlend < 1
      ? slerpLatLon(centerLL.lat, centerLL.lon, globeCenter.lat, globeCenter.lon, globeBlend)
      : globeCenter ?? centerLL;
    ctx.save();
    ctx.globalAlpha = globeAlpha;
    const cx = width / 2;
    const cy = height / 2;
    const rDraw = clamp(earthRadiusPx, 2, Math.max(width, height) * 1.8);

    // Subtle atmospheric glow behind globe
    if (rDraw > 8) {
      const halo = ctx.createRadialGradient(cx, cy, rDraw * 0.92, cx, cy, rDraw * 1.16);
      halo.addColorStop(0, 'rgba(116, 174, 232, 0.28)');
      halo.addColorStop(0.55, 'rgba(116, 174, 232, 0.09)');
      halo.addColorStop(1, 'rgba(116, 174, 232, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, rDraw * 1.16, 0, Math.PI * 2);
      ctx.fill();
    }

    const sun = subsolarLatLon(obsDate);
    const bitmap = renderOrthographicEarthBitmap(
      globeView.lat,
      globeView.lon,
      sun.lat,
      sun.lon,
      mapStore.globeTex,
      Math.min(360, rDraw * 2.15)
    );
    ctx.drawImage(bitmap, cx - rDraw, cy - rDraw, rDraw * 2, rDraw * 2);

    // Engraved hairline lat/lon graticules on visible hemisphere
    if (rDraw > 42) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rDraw, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.11)';
      ctx.lineWidth = 0.75;

      // Latitude parallels every 30 deg
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let pen = false;
        for (let lon = -180; lon <= 180; lon += 6) {
          const p = projectOrtho(lat, lon, globeView.lat, globeView.lon, cx, cy, rDraw);
          if (p.visible) {
            if (!pen) {
              ctx.moveTo(p.x, p.y);
              pen = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          } else {
            pen = false;
          }
        }
        ctx.stroke();
      }
      // Meridians every 30 deg
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let pen = false;
        for (let lat = -84; lat <= 84; lat += 6) {
          const p = projectOrtho(lat, lon, globeView.lat, globeView.lon, cx, cy, rDraw);
          if (p.visible) {
            if (!pen) {
              ctx.moveTo(p.x, p.y);
              pen = true;
            } else {
              ctx.lineTo(p.x, p.y);
            }
          } else {
            pen = false;
          }
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Geodesic great-circle arc on the globe
    if (!isCelestialTo && rDraw > 12) {
      const arc = greatCircleArc(from.lat, from.lon, to.lat, to.lon, 72);
      ctx.save();
      ctx.lineWidth = 1.75;
      for (let i = 1; i < arc.length; i++) {
        const p0 = projectOrtho(arc[i - 1].lat, arc[i - 1].lon, globeView.lat, globeView.lon, cx, cy, rDraw);
        const p1 = projectOrtho(arc[i].lat, arc[i].lon, globeView.lat, globeView.lon, cx, cy, rDraw);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        if (p0.visible && p1.visible) {
          ctx.setLineDash([]);
          ctx.strokeStyle = 'rgba(245, 245, 247, 0.88)';
        } else {
          ctx.setLineDash([3, 4]);
          ctx.strokeStyle = 'rgba(245, 245, 247, 0.25)';
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // Blend screen coordinates from flat map -> orthographic globe
    const orthoFrom = projectOrtho(from.lat, from.lon, globeView.lat, globeView.lon, cx, cy, rDraw);
    const orthoTo = !isCelestialTo
      ? projectOrtho(to.lat, to.lon, globeView.lat, globeView.lon, cx, cy, rDraw)
      : { x: cx, y: cy, visible: false, z: 0 };

    const blend = smoothstep(1400, 3500, altitudeKm);
    pinFromScreen = {
      x: lerp(pinFromScreen.x, orthoFrom.x, blend),
      y: lerp(pinFromScreen.y, orthoFrom.y, blend),
      visible: blend < 0.5 ? true : orthoFrom.visible,
    };
    if (!isCelestialTo) {
      pinToScreen = {
        x: lerp(pinToScreen.x, orthoTo.x, blend),
        y: lerp(pinToScreen.y, orthoTo.y, blend),
        visible: blend < 0.5 ? true : orthoTo.visible,
      };
    }

    ctx.restore();
  }

  // 4. SOLAR SYSTEM & DEEP SPACE VIEW (Moon -> Sun -> Planets -> Voyager 1)
  let solarTargetScreen: { x: number; y: number; visible: boolean } | null = null;
  if (solarAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = solarAlpha;

    const earthHelio = planetHelioEclKm('earth', obsDate);
    const moon = moonEphemeris(obsDate);
    const moonDef = NATURAL_MOONS[0];
    const moonOffsetAU = computeMoonOffsetEclipticAU(moonDef, obsDate);

    // Scale: km per CSS pixel in solar-system plane
    const kmPerPx = (2 * altitudeKm * TAN_HALF_FOV) / Math.max(1, height);

    // Center camera smoothly on Earth (when Earth-pair) or midpoint between Earth and celestial target
    let camCenterX = 0; // relative to Earth
    let camCenterY = 0;

    // Authentic ELP2000 Moon J2000 ecliptic offset in km
    const moonRelX = moonOffsetAU.x * AU_KM;
    const moonRelY = moonOffsetAU.y * AU_KM;

    const voyDist = voyager1DistanceKm(obsDate);
    const voyRelX = voyDist * Math.cos(-0.32);
    const voyRelY = voyDist * Math.sin(-0.32);

    const relPosOf = (id: string): { x: number; y: number } => {
      if (id === 'moon') return { x: moonRelX, y: moonRelY };
      if (id === 'voyager1') return { x: voyRelX, y: voyRelY };
      if (id === 'sun') return { x: -earthHelio.x, y: -earthHelio.y };
      const pl = PLANETS.find((p) => p.key === id);
      if (pl) {
        const pos = planetHelioEclKm(pl.key, obsDate);
        return { x: pos.x - earthHelio.x, y: pos.y - earthHelio.y };
      }
      return { x: 0, y: 0 };
    };

    if (isCelestialTo && to.celestialId) {
      const targetRel = relPosOf(to.celestialId);
      const celestialGlide = smoothstep(0.45, 0.88, progressToFit);
      camCenterX = targetRel.x * 0.5 * celestialGlide;
      camCenterY = targetRel.y * 0.5 * celestialGlide;
    }

    const toScreen = (relX: number, relY: number) => ({
      x: width / 2 + (relX - camCenterX) / kmPerPx,
      y: height / 2 - (relY - camCenterY) / kmPerPx,
    });

    const earthPt = toScreen(0, 0);
    const sunPt = toScreen(-earthHelio.x, -earthHelio.y);

    // Draw Moon's real-radius orbital circle around Earth
    const moonOrbitPx = moon.distanceKm / kmPerPx;
    if (moonOrbitPx > 10 && moonOrbitPx < Math.max(width, height) * 2.5) {
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.14)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.arc(earthPt.x, earthPt.y, moonOrbitPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw true J2000 elliptical heliocentric orbits around the Sun
    if (altitudeKm > 6e6) {
      const drawOrbit = (
        el: Parameters<typeof orbitEllipsePointsKm>[0],
        stroke: string,
        lineWidth = 1
      ) => {
        const pts = orbitEllipsePointsKm(el, 120);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineWidth;
        ctx.beginPath();
        pts.forEach((pt, idx) => {
          const sp = toScreen(pt.x - earthHelio.x, pt.y - earthHelio.y);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();
        ctx.stroke();
      };

      drawOrbit(EARTH_ELEMENTS, 'rgba(130, 185, 245, 0.24)', 1);
      for (const pl of PLANETS) {
        const isTarget = isCelestialTo && to.celestialId === pl.key;
        drawOrbit(
          pl,
          isTarget ? 'rgba(216, 178, 108, 0.48)' : 'rgba(245, 245, 247, 0.11)',
          isTarget ? 1.25 : 0.85
        );
      }
    }

    // Draw Sun
    if (
      sunPt.x > -120 &&
      sunPt.x < width + 120 &&
      sunPt.y > -120 &&
      sunPt.y < height + 120
    ) {
      const sunR = clamp(696340 / kmPerPx, 6, 36);
      const sg = ctx.createRadialGradient(sunPt.x, sunPt.y, 0, sunPt.x, sunPt.y, sunR * 4.2);
      sg.addColorStop(0, 'rgba(255, 242, 205, 0.95)');
      sg.addColorStop(0.28, 'rgba(244, 194, 118, 0.36)');
      sg.addColorStop(1, 'rgba(244, 194, 118, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sunPt.x, sunPt.y, sunR * 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFF5D8';
      ctx.beginPath();
      ctx.arc(sunPt.x, sunPt.y, sunR, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '500 10px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(244, 224, 178, 0.78)';
      ctx.textAlign = 'center';
      ctx.fillText(lang === 'zh' ? '太阳' : 'Sun', sunPt.x, sunPt.y + sunR + 14);
      if (isCelestialTo && to.celestialId === 'sun') {
        solarTargetScreen = { x: sunPt.x, y: sunPt.y, visible: true };
      }
    }

    // Draw Moon (with live illumination phase)
    const moonPt = toScreen(moonRelX, moonRelY);
    if (
      moonOrbitPx > 14 &&
      moonPt.x > -60 &&
      moonPt.x < width + 60 &&
      moonPt.y > -60 &&
      moonPt.y < height + 60
    ) {
      const mr = clamp(1737.4 / kmPerPx, 4.5, 16);
      // Dark side
      ctx.fillStyle = '#2B303A';
      ctx.beginPath();
      ctx.arc(moonPt.x, moonPt.y, mr, 0, Math.PI * 2);
      ctx.fill();
      // Lit hemisphere approximated by live phaseFraction
      ctx.save();
      ctx.beginPath();
      ctx.arc(moonPt.x, moonPt.y, mr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#E6E2D8';
      const litOffset = (1 - moon.phaseFraction * 2) * mr;
      ctx.beginPath();
      ctx.arc(moonPt.x - litOffset * 0.65, moonPt.y, mr * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const phasePct = Math.round(moon.phaseFraction * 100);
      ctx.font = '500 10px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillStyle = 'rgba(235, 232, 222, 0.8)';
      ctx.textAlign = 'center';
      ctx.fillText(
        lang === 'zh' ? `月球 · 月相 ${phasePct}%` : `Moon · ${phasePct}% lit`,
        moonPt.x,
        moonPt.y + mr + 14
      );

      if (isCelestialTo && to.celestialId === 'moon') {
        solarTargetScreen = { x: moonPt.x, y: moonPt.y, visible: true };
      }
    }

    // Draw Planets (J2000 positions)
    if (altitudeKm > 3e6) {
      for (const pl of PLANETS) {
        const rel = relPosOf(pl.key);
        const sp = toScreen(rel.x, rel.y);
        if (sp.x < -50 || sp.x > width + 50 || sp.y < -50 || sp.y > height + 50) continue;
        // Avoid cluttering right on top of Earth
        const distFromEarthPx = Math.hypot(sp.x - earthPt.x, sp.y - earthPt.y);
        const isTarget = isCelestialTo && to.celestialId === pl.key;
        if (!isTarget && distFromEarthPx < 24) continue;

        const pr = clamp(pl.radiusKm / kmPerPx, isTarget ? 6 : 3.5, 13);
        ctx.fillStyle = pl.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, pr, 0, Math.PI * 2);
        ctx.fill();

        if (pl.ring) {
          ctx.save();
          ctx.translate(sp.x, sp.y);
          ctx.rotate(-0.36);
          ctx.strokeStyle = 'rgba(232, 212, 168, 0.78)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, 0, pr * 2.15, pr * 0.62, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (isTarget || distFromEarthPx > 42) {
          ctx.font = '500 10px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
          ctx.fillStyle = isTarget ? '#F5F5F7' : 'rgba(232, 228, 218, 0.65)';
          ctx.textAlign = 'center';
          ctx.fillText(lang === 'zh' ? pl.nameZh : pl.nameEn, sp.x, sp.y + pr + 14);
        }

        if (isTarget) {
          solarTargetScreen = { x: sp.x, y: sp.y, visible: true };
        }
      }
    }

    // Draw Voyager 1 when pulled out into the outer heliosphere
    if (altitudeKm > 5e9) {
      const vp = toScreen(voyRelX, voyRelY);
      if (vp.x > -40 && vp.x < width + 40 && vp.y > -40 && vp.y < height + 40) {
        ctx.strokeStyle = 'rgba(216, 226, 244, 0.75)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(vp.x - 5, vp.y);
        ctx.lineTo(vp.x + 5, vp.y);
        ctx.moveTo(vp.x, vp.y - 5);
        ctx.lineTo(vp.x, vp.y + 5);
        ctx.stroke();

        ctx.font = '500 10px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillStyle = 'rgba(224, 232, 248, 0.85)';
        ctx.textAlign = 'center';
        ctx.fillText(
          lang === 'zh' ? '旅行者 1 号 (~166+ AU)' : 'Voyager 1 (~166+ AU)',
          vp.x,
          vp.y + 16
        );
        if (isCelestialTo && to.celestialId === 'voyager1') {
          solarTargetScreen = { x: vp.x, y: vp.y, visible: true };
        }
      }
    }

    // Draw Earth's Pale Blue Dot in solar-system scale
    if (altitudeKm > 120000) {
      const er = clamp(EARTH_RADIUS_KM / kmPerPx, 4.5, 16);
      const eg = ctx.createRadialGradient(earthPt.x, earthPt.y, 0, earthPt.x, earthPt.y, er * 3.2);
      eg.addColorStop(0, 'rgba(130, 192, 250, 0.85)');
      eg.addColorStop(0.5, 'rgba(130, 192, 250, 0.2)');
      eg.addColorStop(1, 'rgba(130, 192, 250, 0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(earthPt.x, earthPt.y, er * 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#8CC8FA';
      ctx.beginPath();
      ctx.arc(earthPt.x, earthPt.y, er, 0, Math.PI * 2);
      ctx.fill();

      // Label Earth (and when both people are on Earth, show both merged into one speck!)
      ctx.font = '500 10px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
      ctx.fillStyle = '#F5F5F7';
      ctx.textAlign = 'center';
      const earthLabel = isCelestialTo
        ? `${lang === 'zh' ? '地球' : 'Earth'} · ${placeDisplayName(from, lang)}`
        : `${lang === 'zh' ? '地球' : 'Earth'} · ${placeDisplayName(from, lang)} & ${placeDisplayName(to, lang)}`;
      ctx.fillText(earthLabel, earthPt.x, earthPt.y + er + 15);

      pinFromScreen = { x: earthPt.x, y: earthPt.y, visible: true };
      if (!isCelestialTo) {
        pinToScreen = { x: earthPt.x, y: earthPt.y, visible: true };
      }
    }

    // Dashed measurement line between Earth and celestial target
    if (isCelestialTo && solarTargetScreen) {
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 245, 247, 0.34)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(earthPt.x, earthPt.y);
      ctx.lineTo(solarTargetScreen.x, solarTargetScreen.y);
      ctx.stroke();
      ctx.restore();
      pinToScreen = solarTargetScreen;
    }

    ctx.restore();
  }

  // 5. REGISTRATION PINS & OUT-OF-FRAME BEARING INDICATOR
  const pad = 28;
  const fromInside =
    pinFromScreen.visible &&
    pinFromScreen.x >= pad &&
    pinFromScreen.x <= width - pad &&
    pinFromScreen.y >= pad &&
    pinFromScreen.y <= height - pad;
  const toInside =
    pinToScreen.visible &&
    pinToScreen.x >= pad &&
    pinToScreen.x <= width - pad &&
    pinToScreen.y >= pad &&
    pinToScreen.y <= height - pad;

  const inDeepSpace = altitudeKm >= EARTH_GLOBE_FADE_ALTITUDE_KM;
  const manualEarthView = globeCenter && showGlobe && !inDeepSpace && !isCelestialTo;
  const bothInFrame =
    (!manualEarthView && altitudeKm >= fitAltitudeKm * 0.88) ||
    (fromInside && toInside && (!isCelestialTo || altitudeKm >= fitAltitudeKm * 0.72));

  if (!inDeepSpace) {
    const labelFrom = placeDisplayName(from, lang);
    const labelTo = placeDisplayName(to, lang);
    const pinSep = Math.hypot(pinToScreen.x - pinFromScreen.x, pinToScreen.y - pinFromScreen.y);
    // Put each label on the side facing away from the other pin so the two never overlap.
    const alignFromRight = toInside ? pinFromScreen.x < pinToScreen.x : pinFromScreen.x > width * 0.62;
    const alignToRight = fromInside ? pinToScreen.x <= pinFromScreen.x : pinToScreen.x > width * 0.62;

    if (fromInside) {
      drawRegistrationPin(
        ctx,
        pinFromScreen.x,
        pinFromScreen.y,
        '#FF453A',
        labelFrom,
        alignFromRight,
        false,
        pinSep < 72,
        width,
        reservedRects
      );
    }

    if (!isCelestialTo) {
      if (toInside) {
        drawRegistrationPin(
          ctx,
          pinToScreen.x,
          pinToScreen.y,
          '#0A84FF',
          labelTo,
          alignToRight,
          !pinToScreen.visible,
          pinSep < 72,
          width,
          reservedRects
        );
      } else if (!forExport) {
        const bearing = initialBearingDeg(from.lat, from.lon, to.lat, to.lon);
        const dir = compassLabel(bearing, lang);
        const arrowText = `${labelTo} · ${formatDistance(distanceKm, lang)} ${dir}`;
        drawOutOfFrameArrow(ctx, width, height, bearing, arrowText, '#0A84FF', reservedRects);
      }
    } else if (!forExport) {
      // Celestial target out of frame while still near Earth
      drawOutOfFrameArrow(
        ctx,
        width,
        height,
        66,
        `${placeDisplayName(to, lang)} · ${formatDistance(distanceKm, lang)}`,
        '#FF9F0A',
        reservedRects
      );
    }
  } else if (isCelestialTo && solarTargetScreen) {
    // Deep-space celestial pair: draw crisp pins on Earth and target
    drawRegistrationPin(ctx, pinFromScreen.x, pinFromScreen.y, '#FF453A', '', false, false, true);
    drawRegistrationPin(
      ctx,
      solarTargetScreen.x,
      solarTargetScreen.y,
      '#0A84FF',
      '',
      false,
      false,
      true
    );
  }

  // 6. SUBTLE OPTICAL REGISTRATION CORNERS & BRASS DETENT PULSE
  ctx.save();
  const cornerLen = 14;
  const inset = 12;
  ctx.strokeStyle =
    detentPulse > 0.02
      ? `rgba(218, 182, 112, ${0.42 + detentPulse * 0.58})`
      : 'rgba(245, 245, 247, 0.28)';
  ctx.lineWidth = detentPulse > 0.02 ? 1.5 : 1;

  // Four optical plate registration ticks
  const corners = [
    [inset, inset, 1, 1],
    [width - inset, inset, -1, 1],
    [inset, height - inset, 1, -1],
    [width - inset, height - inset, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + sy * cornerLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + sx * cornerLen, cy);
    ctx.stroke();
  }

  // Subtle brass frame glow on alignment lock
  if (detentPulse > 0.02) {
    ctx.strokeStyle = `rgba(218, 182, 112, ${detentPulse * 0.45})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  }
  ctx.restore();

  ctx.restore();

  return {
    bothInFrame,
    inMapRange: mapAlpha > 0.08,
    mapOverview: mapAlpha > 0.08 && !hasTileDetail,
    activeProvider,
    usedHighZoomFallback: usedFallback,
    isOffline: mapStore.isOffline,
    inDeepSpace,
  };
}
