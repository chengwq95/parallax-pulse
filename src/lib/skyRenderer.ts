import {
  clamp,
  eclipticToEquatorial,
  equatorialToHorizontal,
  lerp,
  localSiderealTimeDeg,
  obliquityRad,
  daysSinceJ2000,
  smoothstep,
  sunEquatorial,
  wrapDeg360,
} from './astronomy';
import {
  CELESTIAL_CATALOG,
  CONSTELLATION_FIGURES,
  getObjectEquatorial,
  getObjectEquatorialForObserver,
} from './celestialCatalog';
import { drawArtisticConstellationOverlay } from './constellationArt';
import type { Lang } from './i18n';
import {
  type ObserverWorldId,
  equatorialToWorldHorizontal,
  getBodyApparentFromWorld,
  getWorldProfile,
} from './offWorldObserver';
import { AU_KM } from './orbitalMechanics';

const D2R = Math.PI / 180;


// ---------------------------------------------------------------------------
// Label placement: labels are queued while objects are drawn, then placed
// together so they never overlap each other, other objects' markers or the
// HTML controls over the canvas. Important labels are placed first.
// ---------------------------------------------------------------------------

export interface LabelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type LabelSide = 'below' | 'above' | 'right' | 'left';

interface QueuedLabel {
  text: string;
  font: string;
  fill: string | CanvasGradient | CanvasPattern;
  alpha: number;
  transform: DOMMatrix;
  /** The object's screen position and the radius its marker occupies. */
  ax: number;
  ay: number;
  clearance: number;
  /** Extra drop for a label under a selected object, clear of the reticle. */
  belowOffset: number;
  preferred: LabelSide;
  /** Only the preferred position is allowed (e.g. constellation names). */
  fixed: boolean;
  /** Always drawn, even where nothing is free (selected or hovered objects). */
  mustShow: boolean;
  priority: number;
}

const LABEL_ORDER: Record<LabelSide, LabelSide[]> = {
  below: ['below', 'right', 'above', 'left'],
  right: ['right', 'left', 'below', 'above'],
  above: ['above', 'below', 'right', 'left'],
  left: ['left', 'right', 'below', 'above'],
};

function fontSizePx(font: string): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(font);
  return m ? Number(m[1]) : 11;
}

function rectsIntersect(a: LabelRect, b: LabelRect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** Text box for a label on one side of its object (baseline-anchored, alphabetic). */
function labelBox(l: QueuedLabel, side: LabelSide, textW: number): { rect: LabelRect; x: number; y: number; align: CanvasTextAlign } {
  const size = fontSizePx(l.font);
  const ascent = size * 0.78;
  const descent = size * 0.24;
  let x: number;
  let y: number;
  let align: CanvasTextAlign;
  if (side === 'below') {
    x = l.ax; y = l.ay + l.belowOffset; align = 'center';
  } else if (side === 'above') {
    x = l.ax; y = l.ay - l.clearance - 5; align = 'center';
  } else if (side === 'right') {
    x = l.ax + l.clearance + 5; y = l.ay + ascent / 2 - 0.5; align = 'left';
  } else {
    x = l.ax - l.clearance - 5; y = l.ay + ascent / 2 - 0.5; align = 'right';
  }
  const left = align === 'center' ? x - textW / 2 : align === 'left' ? x : x - textW;
  return { rect: { x: left - 2, y: y - ascent - 1, w: textW + 4, h: ascent + descent + 2 }, x, y, align };
}

/** The side each label used last time, so labels do not hop sides while the sky moves. */
const lastLabelSide = new Map<string, LabelSide>();
const LABEL_STAY_TOLERANCE = 2;

function placeQueuedLabels(
  ctx: CanvasRenderingContext2D,
  labels: QueuedLabel[],
  width: number,
  height: number,
  reserved: LabelRect[]
): void {
  if (labels.length === 0) return;
  const markers: LabelRect[] = labels
    .filter((l) => l.clearance > 0)
    .map((l) => {
      // A selected object is framed by its reticle, which reaches about 21 px out.
      const r = l.mustShow ? Math.max(l.clearance, 21) : l.clearance;
      return { x: l.ax - r, y: l.ay - r, w: r * 2, h: r * 2 };
    });
  const placed: LabelRect[] = [];
  const ordered = labels
    .map((l, i) => ({ l, i }))
    .sort((a, b) => b.l.priority - a.l.priority || a.i - b.i);

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  for (const { l, i } of ordered) {
    ctx.font = l.font;
    const textW = ctx.measureText(l.text).width;
    const previous = lastLabelSide.get(l.text);
    const sides = l.fixed
      ? [l.preferred]
      : previous
      ? [previous, ...LABEL_ORDER[l.preferred].filter((s) => s !== previous)]
      : LABEL_ORDER[l.preferred];
    let chosen: ReturnType<typeof labelBox> | null = null;
    let chosenSide: LabelSide | null = null;
    for (const side of sides) {
      const box = labelBox(l, side, textW);
      // The side a label already uses gets a little slack before it has to move.
      const slack = side === previous ? LABEL_STAY_TOLERANCE : 0;
      const r = { x: box.rect.x + slack, y: box.rect.y + slack, w: box.rect.w - slack * 2, h: box.rect.h - slack * 2 };
      if (r.x < 2 || r.y < 2 || r.x + r.w > width - 2 || r.y + r.h > height - 2) continue;
      if (reserved.some((u) => rectsIntersect(r, u))) continue;
      if (placed.some((u) => rectsIntersect(r, u))) continue;
      if (markers.some((m, mi) => mi !== markerIndex(labels, i) && rectsIntersect(r, m))) continue;
      chosen = box;
      chosenSide = side;
      break;
    }
    if (!chosen && l.mustShow) {
      chosenSide = previous ?? l.preferred;
      chosen = labelBox(l, chosenSide, textW);
    }
    if (!chosen || !chosenSide) continue;
    lastLabelSide.set(l.text, chosenSide);
    placed.push(chosen.rect);
    ctx.setTransform(l.transform);
    ctx.globalAlpha = l.alpha;
    ctx.fillStyle = l.fill;
    ctx.textAlign = chosen.align;
    ctx.fillText(l.text, chosen.x, chosen.y);
  }
  ctx.restore();
}

/** Index of a label's own marker within the markers list (labels without a marker are skipped). */
function markerIndex(labels: QueuedLabel[], labelIndex: number): number {
  if (labels[labelIndex].clearance <= 0) return -1;
  let idx = 0;
  for (let i = 0; i < labelIndex; i++) if (labels[i].clearance > 0) idx++;
  return idx;
}

// The selection reticle's corners reach ~20 px below the object; a centered label
// under a selected object drops below them instead of being drawn through them.
const SELECTED_LABEL_MIN_OFFSET_PX = 34;

function belowLabelOffset(offsetPx: number, isSelected: boolean): number {
  return isSelected ? Math.max(offsetPx, SELECTED_LABEL_MIN_OFFSET_PX) : offsetPx;
}

export type ConstellationStyle = 'classic' | 'artistic';

export interface SkyLayerOptions {
  atmosphere: boolean;
  constellations: boolean;
  constellationArt?: boolean;
  constellationStyle?: ConstellationStyle;
  altAzGrid: boolean;
  equatorialGrid: boolean;
  ecliptic: boolean;
  deepSky: boolean;
  labels: boolean;
}

export interface SkyHitTarget {
  id: string;
  x: number;
  y: number;
  radius: number;
  name: string;
}

// Earth sidereal rotation rate: 360.98564736629 deg per solar day (~15.041 deg/hr)
export const SIDEREAL_DEG_PER_MIN = 360.98564736629 / 1440;

export interface StarTrailSpanInput {
  activeSec: number;
  elapsedObsMin: number;
  isPlaying: boolean;
  speedMultiplier: number;
  reducedMotion: boolean;
}

export const STAR_TRAIL_FADE_IN_SEC = 1.15;
export const STAR_TRAIL_FADE_OUT_SEC = 0.42;

/**
 * Computes the signed long-exposure star trail span (in minutes of time)
 * combining a stable baseline arc with real observation-time passage.
 * Keeping the baseline span stable on activation lets the secondary offscreen
 * trail buffer remain a zero-rebuild cache hit throughout the opacity fade-in.
 */
export function computeStarTrailSpanMinutes({
  elapsedObsMin,
  isPlaying,
  speedMultiplier,
}: StarTrailSpanInput): number {
  const baseMin = 90;
  const speedBoost =
    isPlaying && speedMultiplier >= 60
      ? clamp(Math.log10(speedMultiplier) * 16, 0, 44)
      : 0;

  if (elapsedObsMin < -0.5) {
    const rev = elapsedObsMin * 0.85 - baseMin * 0.35 - speedBoost * 0.5;
    return clamp(rev, -300, -12);
  }
  const fwd = baseMin + Math.min(Math.max(0, elapsedObsMin), 260) * 0.8 + speedBoost;
  return clamp(fwd, 0, 300);
}

/**
 * Advances normalized star-trail fade progress [0..1] smoothly in either direction
 * so toggling the celestial grid on or off produces a refined, reversible transition.
 */
export function stepStarTrailFadeProgress(
  currentProgress: number,
  active: boolean,
  dtSec: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) return active ? 1 : 0;
  const delta = active
    ? dtSec / STAR_TRAIL_FADE_IN_SEC
    : -dtSec / STAR_TRAIL_FADE_OUT_SEC;
  return clamp(currentProgress + delta, 0, 1);
}

/**
 * Maps normalized fade progress [0..1] to a subtle C2-continuous optical opacity curve
 * (quintic smootherstep: zero harsh pop at frame 0, feather-soft settle at 1).
 */
export function computeStarTrailEntranceOpacity(
  fadeProgress: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) return fadeProgress > 0 ? 1 : 0;
  const t = clamp(fadeProgress, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export interface SkyRenderParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  lat: number;
  lon: number;
  date: Date;
  viewAzDeg: number; // 0 = N, 90 = E, 180 = S, 270 = W
  viewAltDeg: number; // -15..90
  fovDeg: number; // 18..115
  selectedObjectId: string | null;
  hoveredObjectId: string | null;
  layers: SkyLayerOptions;
  lang: Lang;
  timeSec?: number;
  /** Signed exposure duration in minutes for diurnal star trails when celestial grid is enabled */
  starTrailSpanMinutes?: number;
  /** Entrance fade-in opacity multiplier [0..1] applied cleanly at offscreen composite time */
  starTrailOpacity?: number;
  /** Active observer world ('earth' default, or 'moon' | 'mars' | 'mercury' | 'europa' | 'titan' | 'ceres' | 'jwst_l2') */
  observerWorldId?: ObserverWorldId;
  /** HTML controls over the canvas, in CSS pixels; labels are kept out of them. */
  reservedRects?: LabelRect[];
}

export type StarTrailCacheMode = 'off' | 'hit' | 'incremental' | 'rebuild' | 'direct';

export interface SkyRenderOutput {
  hitTargets: SkyHitTarget[];
  sunAltDeg: number;
  selectedScreen: { x: number; y: number; inView: boolean; altDeg: number; azDeg: number } | null;
  starTrailsActive: boolean;
  trailCacheMode: StarTrailCacheMode;
}

// Deterministic celestial sphere background starfield (in real RA/Dec so it rotates with sidereal time!)
interface FieldStar {
  ra: number;
  dec: number;
  mag: number;
  color: string;
  phase: number;
}

const FIELD_STARS: FieldStar[] = (() => {
  let s = 314159265;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const palette = ['#CFE3FF', '#E2EEFF', '#F8FAFC', '#FFF3D6', '#FFD5A8', '#B8D4FF'];
  const arr: FieldStar[] = [];
  for (let i = 0; i < 560; i++) {
    const ra = rnd() * 360;
    // Uniform distribution on sphere: sin(dec) uniform in [-1, 1]
    const dec = Math.asin(rnd() * 2 - 1) * (180 / Math.PI);
    const mag = 2.4 + Math.pow(rnd(), 0.55) * 3.8; // mag 2.4..6.2
    arr.push({
      ra,
      dec,
      mag,
      color: palette[Math.floor(rnd() * palette.length)],
      phase: rnd() * Math.PI * 2,
    });
  }
  return arr;
})();

// Pre-indexed celestial objects eligible for diurnal star trails (computed once at module load)
interface TrailStarSource {
  id: string | null;
  raRad: number;
  decRad: number;
  sinDec: number;
  cosDec: number;
  color: string;
  baseAlpha: number;
  baseWidth: number;
  glowBloom: boolean;
}

const TRAIL_STAR_SOURCES: TrailStarSource[] = (() => {
  const list: TrailStarSource[] = [];
  for (const st of FIELD_STARS) {
    if (st.mag > 4.55) continue;
    const b = clamp((4.85 - st.mag) / 2.6, 0.18, 1);
    const decRad = st.dec * D2R;
    list.push({
      id: null,
      raRad: st.ra * D2R,
      decRad,
      sinDec: Math.sin(decRad),
      cosDec: Math.cos(decRad),
      color: st.color,
      baseAlpha: 0.16 + b * 0.34,
      baseWidth: 0.55 + b * 0.65,
      glowBloom: false,
    });
  }
  for (const obj of CELESTIAL_CATALOG) {
    if (obj.category !== 'star' || obj.raDeg === undefined || obj.decDeg === undefined) continue;
    const mag = obj.mag ?? 1.2;
    const b = clamp((2.6 - mag) / 3.8, 0.38, 1);
    const decRad = obj.decDeg * D2R;
    list.push({
      id: obj.id,
      raRad: obj.raDeg * D2R,
      decRad,
      sinDec: Math.sin(decRad),
      cosDec: Math.cos(decRad),
      color: obj.color,
      baseAlpha: 0.42 + b * 0.44,
      baseWidth: 1.0 + b * 0.85,
      glowBloom: mag < 1.5,
    });
  }
  return list;
})();

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface CameraBasis {
  fwd: Vec3;
  right: Vec3;
  up: Vec3;
}

/** Cached screen-space sample vertex along an active object's diurnal trail */
export interface TrailSegmentPoint {
  x: number;
  y: number;
  ok: boolean;
  z: number;
  lstRad: number;
}

interface ActiveTrailObject {
  src: TrailStarSource;
  color: string;
  baseAlpha: number;
  baseWidth: number;
  glowBloom: boolean;
  isDynamicSolar: boolean;
  segments: TrailSegmentPoint[];
  lastX: number;
  lastY: number;
  lastOk: boolean;
  lastZ: number;
}

type OffscreenSurface = OffscreenCanvas | HTMLCanvasElement;
type Offscreen2DContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

interface StarTrailBufferFrame {
  width: number;
  height: number;
  dpr: number;
  lat: number;
  lon: number;
  date: Date;
  viewAzDeg: number;
  viewAltDeg: number;
  fovDeg: number;
  basis: CameraBasis;
  cx: number;
  cy: number;
  focalPx: number;
  selectedObjectId: string | null;
  spanMin: number;
  skyVisibility: number;
  entranceAlpha: number;
}

// 4 smooth overlapping opacity/width bands along normalized arc u in [0..1]
const TRAIL_BANDS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.0, 0.3, 0.16, 0.55],
  [0.25, 0.58, 0.36, 0.72],
  [0.52, 0.82, 0.64, 0.88],
  [0.76, 1.0, 0.96, 1.0],
];

const MAX_CACHED_SEGMENTS_PER_OBJECT = 96;

function createOffscreenTrailSurface(
  bufW: number,
  bufH: number
): { surface: OffscreenSurface; ctx: Offscreen2DContext } | null {
  if (typeof OffscreenCanvas !== 'undefined') {
    try {
      const oc = new OffscreenCanvas(bufW, bufH);
      const oc2d = oc.getContext('2d');
      if (oc2d) return { surface: oc, ctx: oc2d };
    } catch {
      // Fall through to HTMLCanvasElement if OffscreenCanvas 2D is unavailable
    }
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = bufW;
    c.height = bufH;
    const c2d = c.getContext('2d');
    if (c2d) return { surface: c, ctx: c2d };
  }
  return null;
}

function wrapDeltaRad(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Zero-allocation stereographic projection of a local horizontal unit vector
 * (x=East, y=North, z=Up) directly into a pre-allocated TrailSegmentPoint slot.
 */
function projectUnitVecInto(
  out: TrailSegmentPoint,
  x: number,
  y: number,
  z: number,
  basis: CameraBasis,
  cx: number,
  cy: number,
  focalPx: number,
  width: number,
  height: number
): boolean {
  const dot = x * basis.fwd.x + y * basis.fwd.y + z * basis.fwd.z;
  if (dot <= 0.04) {
    out.x = 0;
    out.y = 0;
    out.ok = false;
    out.z = z;
    return false;
  }
  const denom = 1 + dot;
  const k = (2 * focalPx) / denom;
  const vx = x * basis.right.x + y * basis.right.y + z * basis.right.z;
  const vy = x * basis.up.x + y * basis.up.y + z * basis.up.z;
  const sx = cx + vx * k;
  const sy = cy - vy * k;
  const ok = sx > -140 && sx < width + 140 && sy > -140 && sy < height + 140;
  out.x = sx;
  out.y = sy;
  out.ok = ok;
  out.z = z;
  return ok;
}

/**
 * Dedicated secondary offscreen canvas buffer for Sky Dome diurnal star trails.
 *
 * Caches both:
 * 1. The rasterized offscreen 2D canvas surface (for 1-blit static & fade compositing), and
 * 2. Per-object projected screen-space path segments (so time-lapse playback only computes
 *    new ΔLST vertices and crispness refreshes re-stroke cached segments without redoing
 *    spherical trigonometry or stereographic projections).
 */
export class StarTrailOffscreenBuffer {
  private surface: OffscreenSurface | null = null;
  private octx: Offscreen2DContext | null = null;
  private valid = false;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private lat = NaN;
  private lon = NaN;
  private viewAzDeg = NaN;
  private viewAltDeg = NaN;
  private fovDeg = NaN;
  private selectedObjectId: string | null = null;
  private spanSign = 1;
  private seededSpanMin = 0;
  private lastLstRad = 0;
  private accumulatedFadeMin = 0;
  private accumulatedDriftMin = 0;
  private activeObjects: ActiveTrailObject[] = [];
  private selectedTargetObject: ActiveTrailObject | null = null;
  private scratchSegPts: TrailSegmentPoint[] = Array.from({ length: 10 }, () => ({
    x: 0,
    y: 0,
    ok: false,
    z: 0,
    lstRad: 0,
  }));
  private scratchHeadPt: TrailSegmentPoint = { x: 0, y: 0, ok: false, z: 0, lstRad: 0 };

  public get activeObjectCount(): number {
    return this.activeObjects.length + (this.selectedTargetObject ? 1 : 0);
  }

  public get cachedSegmentCount(): number {
    let total = this.selectedTargetObject ? this.selectedTargetObject.segments.length : 0;
    for (const obj of this.activeObjects) {
      total += obj.segments.length;
    }
    return total;
  }

  public invalidate(): void {
    this.valid = false;
    this.accumulatedFadeMin = 0;
    this.accumulatedDriftMin = 0;
    for (const obj of this.activeObjects) {
      obj.segments.length = 0;
    }
    if (this.selectedTargetObject) {
      this.selectedTargetObject.segments.length = 0;
    }
  }

  private ensureSurface(bufW: number, bufH: number): boolean {
    if (this.surface && this.octx) {
      if (this.surface.width !== bufW || this.surface.height !== bufH) {
        this.surface.width = bufW;
        this.surface.height = bufH;
        this.valid = false;
      }
      return true;
    }
    const created = createOffscreenTrailSurface(bufW, bufH);
    if (!created) return false;
    this.surface = created.surface;
    this.octx = created.ctx;
    this.valid = false;
    return true;
  }

  private buildSelectedTargetObject(
    selectedObjectId: string | null,
    date: Date
  ): ActiveTrailObject | null {
    if (!selectedObjectId) return null;
    const selObj = CELESTIAL_CATALOG.find((o) => o.id === selectedObjectId);
    if (!selObj || selObj.category === 'star' || selObj.category === 'constellation') return null;
    const eqSel = getObjectEquatorial(selObj, date);
    const selDecRad = eqSel.decDeg * D2R;
    const color = selObj.id === 'sun' ? '#F59E0B' : '#0A84FF';
    const baseAlpha = selObj.id === 'sun' ? 0.94 : 0.88;
    return {
      src: {
        id: selObj.id,
        raRad: eqSel.raDeg * D2R,
        decRad: selDecRad,
        sinDec: Math.sin(selDecRad),
        cosDec: Math.cos(selDecRad),
        color,
        baseAlpha,
        baseWidth: 1.85,
        glowBloom: true,
      },
      color,
      baseAlpha,
      baseWidth: 1.85,
      glowBloom: true,
      isDynamicSolar: selObj.category === 'solar',
      segments: [],
      lastX: 0,
      lastY: 0,
      lastOk: false,
      lastZ: -1,
    };
  }

  private rebuildActiveCatalog(lat: number, selectedObjectId: string | null): void {
    const latRad = lat * D2R;
    const sinLat = Math.sin(latRad);
    const cosLat = Math.cos(latRad);
    const active: ActiveTrailObject[] = [];
    for (const src of TRAIL_STAR_SOURCES) {
      // Maximum attainable altitude for this declination at observer latitude
      const maxZ = src.sinDec * sinLat + src.cosDec * cosLat;
      if (maxZ < -0.02) continue;
      const isSelected = src.id !== null && selectedObjectId === src.id;
      active.push({
        src,
        color: isSelected ? '#0A84FF' : src.color,
        baseAlpha: isSelected ? 0.92 : src.baseAlpha,
        baseWidth: isSelected ? 2.1 : src.baseWidth,
        glowBloom: src.glowBloom || isSelected,
        isDynamicSolar: false,
        segments: [],
        lastX: 0,
        lastY: 0,
        lastOk: false,
        lastZ: -1,
      });
    }
    this.activeObjects = active;
  }

  /**
   * Computes and caches screen-space path segments for one active object across [lstNow - span, lstNow].
   */
  private seedObjectSegments(
    entry: ActiveTrailObject,
    frame: StarTrailBufferFrame,
    lstNowRad: number,
    spanRad: number,
    steps: number,
    sinLat: number,
    cosLat: number
  ): boolean {
    const { raRad, sinDec, cosDec } = entry.src;
    const { basis, cx, cy, focalPx, width, height } = frame;

    const haHead = lstNowRad - raRad;
    const cosHaHead = Math.cos(haHead);
    const sinHaHead = Math.sin(haHead);
    const zHead = sinDec * sinLat + cosDec * cosLat * cosHaHead;

    // Cache head projection even if currently setting so incremental updates stay seamless
    if (zHead >= -0.015) {
      const ok = projectUnitVecInto(
        this.scratchHeadPt,
        -sinHaHead * cosDec,
        sinDec * cosLat - cosDec * sinLat * cosHaHead,
        zHead,
        basis,
        cx,
        cy,
        focalPx,
        width,
        height
      );
      entry.lastX = this.scratchHeadPt.x;
      entry.lastY = this.scratchHeadPt.y;
      entry.lastOk = ok;
      entry.lastZ = zHead;
    } else {
      entry.lastOk = false;
      entry.lastZ = zHead;
    }

    const haMid = haHead - spanRad * 0.5;
    const zMid = sinDec * sinLat + cosDec * cosLat * Math.cos(haMid);
    const haTail = haHead - spanRad;
    const zTail = sinDec * sinLat + cosDec * cosLat * Math.cos(haTail);
    if (zHead < -0.04 && zMid < -0.04 && zTail < -0.04) {
      entry.segments.length = 0;
      return false;
    }

    const segs = entry.segments;
    const targetLen = steps + 1;
    while (segs.length < targetLen) {
      segs.push({ x: 0, y: 0, ok: false, z: 0, lstRad: 0 });
    }
    segs.length = targetLen;

    let anyVisible = false;
    let prevHa = 0;
    let prevVz = -1;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const lstSample = lstNowRad - (1 - u) * spanRad;
      const ha = lstSample - raRad;
      const cosHa = Math.cos(ha);
      const sinHa = Math.sin(ha);
      const vx = -sinHa * cosDec;
      const vy = sinDec * cosLat - cosDec * sinLat * cosHa;
      const vz = sinDec * sinLat + cosDec * cosLat * cosHa;
      const slot = segs[i];
      slot.lstRad = lstSample;

      if (vz < -0.004) {
        // Interpolate exact horizon crossing when transitioning across vz = 0
        if (i > 0 && prevVz > 0.002) {
          const frac = prevVz / (prevVz - vz);
          const crossHa = prevHa + (ha - prevHa) * frac;
          const cCos = Math.cos(crossHa);
          const cSin = Math.sin(crossHa);
          const cOk = projectUnitVecInto(
            slot,
            -cSin * cosDec,
            sinDec * cosLat - cosDec * sinLat * cCos,
            0,
            basis,
            cx,
            cy,
            focalPx,
            width,
            height
          );
          if (cOk) anyVisible = true;
        } else {
          slot.x = 0;
          slot.y = 0;
          slot.ok = false;
          slot.z = vz;
        }
      } else {
        const ok = projectUnitVecInto(slot, vx, vy, vz, basis, cx, cy, focalPx, width, height);
        if (ok) anyVisible = true;
      }
      prevHa = ha;
      prevVz = vz;
    }

    if (!anyVisible) {
      segs.length = 0;
      return false;
    }
    return true;
  }

  /**
   * Renders tapered multi-band diurnal arcs from already-cached screen-space path segments.
   * Requires zero spherical trigonometry or camera projection calls.
   */
  private strokeCachedSegmentsTo(
    destCtx: Offscreen2DContext,
    entries: ActiveTrailObject[],
    width: number,
    height: number,
    dpr: number,
    clearFirst: boolean,
    skyScale: number
  ): void {
    const maxJump = Math.max(width, height) * 0.42;

    destCtx.save();
    destCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (clearFirst) {
      destCtx.clearRect(0, 0, width, height);
    }
    destCtx.lineCap = 'round';
    destCtx.lineJoin = 'round';

    for (const entry of entries) {
      const pts = entry.segments;
      const lastIdx = pts.length - 1;
      if (lastIdx < 1) continue;

      let peakZ = -1;
      for (let i = 0; i <= lastIdx; i++) {
        if (pts[i].z > peakZ) peakZ = pts[i].z;
      }
      const horizFade = smoothstep(-0.01, 0.22, peakZ);
      const alphaScale = entry.baseAlpha * skyScale * horizFade;
      if (alphaScale < 0.025) continue;

      if (entry.glowBloom) {
        const startIdx = Math.floor(lastIdx * 0.42);
        destCtx.strokeStyle = entry.color;
        destCtx.globalAlpha = alphaScale * 0.24;
        destCtx.lineWidth = entry.baseWidth * 3.1;
        destCtx.beginPath();
        let pen = false;
        let px = 0;
        let py = 0;
        for (let i = startIdx; i <= lastIdx; i++) {
          const pt = pts[i];
          if (pt.ok) {
            if (!pen || Math.hypot(pt.x - px, pt.y - py) > maxJump) {
              destCtx.moveTo(pt.x, pt.y);
              pen = true;
            } else {
              destCtx.lineTo(pt.x, pt.y);
            }
            px = pt.x;
            py = pt.y;
          } else {
            pen = false;
          }
        }
        destCtx.stroke();
      }

      destCtx.strokeStyle = entry.color;
      for (const [u0, u1, aMult, wMult] of TRAIL_BANDS) {
        const i0 = Math.max(0, Math.floor(u0 * lastIdx));
        const i1 = Math.min(lastIdx, Math.ceil(u1 * lastIdx));
        if (i1 <= i0) continue;

        destCtx.globalAlpha = alphaScale * aMult;
        destCtx.lineWidth = Math.max(0.45, entry.baseWidth * wMult);
        destCtx.beginPath();
        let pen = false;
        let px = 0;
        let py = 0;
        for (let i = i0; i <= i1; i++) {
          const pt = pts[i];
          if (pt.ok) {
            if (!pen || Math.hypot(pt.x - px, pt.y - py) > maxJump) {
              destCtx.moveTo(pt.x, pt.y);
              pen = true;
            } else {
              destCtx.lineTo(pt.x, pt.y);
            }
            px = pt.x;
            py = pt.y;
          } else {
            pen = false;
          }
        }
        destCtx.stroke();
      }
    }

    destCtx.globalAlpha = 1;
    destCtx.restore();
  }

  /**
   * Computes ONLY the new ΔLST path segment(s) for an active object, updates its cached
   * segment queue (evicting expired tail vertices), and strokes the incremental delta onto octx.
   */
  private appendIncrementalObject(
    octx: Offscreen2DContext,
    entry: ActiveTrailObject,
    frame: StarTrailBufferFrame,
    startLst: number,
    deltaLstRad: number,
    lstNowRad: number,
    absSpanRad: number,
    substeps: number,
    sinLat: number,
    cosLat: number,
    maxJump: number,
    drawToCanvas: boolean
  ): void {
    const { raRad, sinDec, cosDec } = entry.src;
    const { basis, cx, cy, focalPx, width, height } = frame;

    let prevX = entry.lastX;
    let prevY = entry.lastY;
    let prevOk = entry.lastOk;
    let peakZ = entry.lastZ;
    let segCount = 0;

    const segPts = this.scratchSegPts;
    segPts[0].x = prevX;
    segPts[0].y = prevY;
    segPts[0].ok = prevOk;
    segPts[0].z = entry.lastZ;
    segPts[0].lstRad = startLst;

    for (let s = 1; s <= substeps; s++) {
      const lst = startLst + (deltaLstRad * s) / substeps;
      const ha = lst - raRad;
      const cosHa = Math.cos(ha);
      const sinHa = Math.sin(ha);
      const vz = sinDec * sinLat + cosDec * cosLat * cosHa;
      if (vz > peakZ) peakZ = vz;

      const dst = segPts[s];
      dst.lstRad = lst;
      if (vz < -0.015) {
        dst.x = 0;
        dst.y = 0;
        dst.ok = false;
        dst.z = vz;
        prevOk = false;
      } else {
        const ok = projectUnitVecInto(
          dst,
          -sinHa * cosDec,
          sinDec * cosLat - cosDec * sinLat * cosHa,
          vz,
          basis,
          cx,
          cy,
          focalPx,
          width,
          height
        );
        if (ok && prevOk && Math.hypot(dst.x - prevX, dst.y - prevY) <= maxJump) {
          segCount++;
        }
        prevX = dst.x;
        prevY = dst.y;
        prevOk = ok;
      }
    }

    const lastPt = segPts[substeps];
    entry.lastX = lastPt.x;
    entry.lastY = lastPt.y;
    entry.lastOk = lastPt.ok;
    entry.lastZ = sinDec * sinLat + cosDec * cosLat * Math.cos(lstNowRad - raRad);

    // Update per-object cached screen-space segment history (keeping tail trimmed to span)
    const segs = entry.segments;
    for (let s = 1; s <= substeps; s++) {
      const p = segPts[s];
      if (segs.length === 0 && p.ok && segPts[0].ok) {
        segs.push({
          x: segPts[0].x,
          y: segPts[0].y,
          ok: segPts[0].ok,
          z: segPts[0].z,
          lstRad: segPts[0].lstRad,
        });
      }
      if (segs.length > 0 || p.ok) {
        segs.push({ x: p.x, y: p.y, ok: p.ok, z: p.z, lstRad: p.lstRad });
      }
    }
    const maxAgeRad = absSpanRad * 1.08;
    let trimCount = 0;
    while (
      trimCount < segs.length - 2 &&
      (Math.abs(wrapDeltaRad(lstNowRad - segs[trimCount].lstRad)) > maxAgeRad ||
        segs.length - trimCount > MAX_CACHED_SEGMENTS_PER_OBJECT)
    ) {
      trimCount++;
    }
    if (trimCount > 0) {
      segs.splice(0, trimCount);
    }

    if (!drawToCanvas || segCount === 0) return;

    const horizFade = smoothstep(-0.01, 0.22, peakZ);
    const alphaScale = entry.baseAlpha * horizFade;
    if (alphaScale < 0.025) return;

    if (entry.glowBloom) {
      octx.strokeStyle = entry.color;
      octx.globalAlpha = alphaScale * 0.24;
      octx.lineWidth = entry.baseWidth * 3.1;
      octx.beginPath();
      for (let s = 1; s <= substeps; s++) {
        const a = segPts[s - 1];
        const b = segPts[s];
        if (a.ok && b.ok && Math.hypot(b.x - a.x, b.y - a.y) <= maxJump) {
          octx.moveTo(a.x, a.y);
          octx.lineTo(b.x, b.y);
        }
      }
      octx.stroke();
    }

    octx.strokeStyle = entry.color;
    octx.globalAlpha = alphaScale * 0.96;
    octx.lineWidth = Math.max(0.45, entry.baseWidth);
    octx.beginPath();
    for (let s = 1; s <= substeps; s++) {
      const a = segPts[s - 1];
      const b = segPts[s];
      if (a.ok && b.ok && Math.hypot(b.x - a.x, b.y - a.y) <= maxJump) {
        octx.moveTo(a.x, a.y);
        octx.lineTo(b.x, b.y);
      }
    }
    octx.stroke();
  }

  /**
   * Synchronizes the offscreen buffer for the current Sky Dome frame and composites it onto
   * the main canvas in a single GPU-accelerated blit.
   */
  public renderAndComposite(
    mainCtx: CanvasRenderingContext2D,
    frame: StarTrailBufferFrame
  ): StarTrailCacheMode {
    const {
      width,
      height,
      dpr,
      lat,
      lon,
      date,
      viewAzDeg,
      viewAltDeg,
      fovDeg,
      selectedObjectId,
      spanMin,
      skyVisibility,
      entranceAlpha,
    } = frame;

    if (Math.abs(spanMin) < 1) {
      return 'off';
    }

    const latRad = lat * D2R;
    const sinLat = Math.sin(latRad);
    const cosLat = Math.cos(latRad);
    const lstNowRad = localSiderealTimeDeg(date, lon) * D2R;
    const spanRad = spanMin * SIDEREAL_DEG_PER_MIN * D2R;
    const absSpanRad = Math.abs(spanRad);
    const spanSign = spanMin >= 0 ? 1 : -1;
    const maxJump = Math.max(width, height) * 0.42;

    const bufW = Math.max(1, Math.round(width * dpr));
    const bufH = Math.max(1, Math.round(height * dpr));

    if (!this.ensureSurface(bufW, bufH) || !this.surface || !this.octx) {
      // Direct fallback for headless environments without offscreen canvas support
      if (entranceAlpha > 0.002) {
        this.rebuildActiveCatalog(lat, selectedObjectId);
        this.selectedTargetObject = this.buildSelectedTargetObject(selectedObjectId, date);
        const steps = clamp(Math.ceil(Math.abs(spanMin) / 6.5), 14, 36);
        const combined = this.selectedTargetObject
          ? [...this.activeObjects, this.selectedTargetObject]
          : this.activeObjects;
        for (const obj of combined) {
          this.seedObjectSegments(obj, frame, lstNowRad, spanRad, steps, sinLat, cosLat);
        }
        this.strokeCachedSegmentsTo(
          mainCtx,
          combined,
          width,
          height,
          dpr,
          false,
          skyVisibility * entranceAlpha
        );
      }
      return 'direct';
    }

    const staticMatch =
      this.valid &&
      this.width === width &&
      this.height === height &&
      this.dpr === dpr &&
      Math.abs(this.lat - lat) < 1e-4 &&
      Math.abs(this.lon - lon) < 1e-4 &&
      Math.abs(this.viewAzDeg - viewAzDeg) < 1e-3 &&
      Math.abs(this.viewAltDeg - viewAltDeg) < 1e-3 &&
      Math.abs(this.fovDeg - fovDeg) < 1e-3 &&
      this.selectedObjectId === selectedObjectId &&
      this.spanSign === spanSign;

    const deltaLstRad = staticMatch ? wrapDeltaRad(lstNowRad - this.lastLstRad) : 0;
    const deltaMin = deltaLstRad / (SIDEREAL_DEG_PER_MIN * D2R);
    const spanDiff = Math.abs(spanMin - this.seededSpanMin);

    const canSkipDraw =
      staticMatch && Math.abs(deltaLstRad) < 0.00035 && spanDiff < 1.5;

    const canIncremental =
      staticMatch &&
      !canSkipDraw &&
      Math.abs(deltaMin) <= 35 &&
      deltaMin * spanSign >= 0;

    let mode: StarTrailCacheMode;

    if (canSkipDraw) {
      // Zero-recalc cache hit: single GPU blit from secondary offscreen buffer
      mode = 'hit';
    } else if (canIncremental) {
      mode = 'incremental';
      const octx = this.octx;
      const absDeltaMin = Math.abs(deltaMin);
      this.accumulatedFadeMin += absDeltaMin;
      this.accumulatedDriftMin += absDeltaMin;

      // Refresh selected Solar System body instantaneous RA/Dec for accurate orbital delta
      if (this.selectedTargetObject && this.selectedTargetObject.isDynamicSolar && selectedObjectId) {
        const selObj = CELESTIAL_CATALOG.find((o) => o.id === selectedObjectId);
        if (selObj) {
          const eqSel = getObjectEquatorial(selObj, date);
          const decRad = eqSel.decDeg * D2R;
          this.selectedTargetObject.src.raRad = eqSel.raDeg * D2R;
          this.selectedTargetObject.src.decRad = decRad;
          this.selectedTargetObject.src.sinDec = Math.sin(decRad);
          this.selectedTargetObject.src.cosDec = Math.cos(decRad);
        }
      }

      const needsCrispSegmentRefresh =
        spanDiff > 22 || this.accumulatedDriftMin >= Math.abs(spanMin) * 2.4;
      const substeps = clamp(Math.ceil(absDeltaMin / 4), 1, 8);
      const startLst = this.lastLstRad;

      if (needsCrispSegmentRefresh) {
        // Append latest delta to cached segment queues, then re-stroke cleanly from cached
        // screen-space segments with zero full-arc spherical trig recalculation
        if (absDeltaMin > 0.05) {
          for (const entry of this.activeObjects) {
            this.appendIncrementalObject(
              octx,
              entry,
              frame,
              startLst,
              deltaLstRad,
              lstNowRad,
              absSpanRad,
              substeps,
              sinLat,
              cosLat,
              maxJump,
              false
            );
          }
          if (this.selectedTargetObject) {
            this.appendIncrementalObject(
              octx,
              this.selectedTargetObject,
              frame,
              startLst,
              deltaLstRad,
              lstNowRad,
              absSpanRad,
              substeps,
              sinLat,
              cosLat,
              maxJump,
              false
            );
          }
        }
        const combined = this.selectedTargetObject
          ? [...this.activeObjects, this.selectedTargetObject]
          : this.activeObjects;
        this.strokeCachedSegmentsTo(octx, combined, width, height, dpr, true, 1);
        this.seededSpanMin = spanMin;
        this.accumulatedFadeMin = 0;
        this.accumulatedDriftMin = 0;
      } else {
        // Pure incremental delta-append onto offscreen canvas buffer
        octx.save();
        octx.setTransform(dpr, 0, 0, dpr, 0, 0);

        const fadeAlpha =
          1 - Math.exp((-3.0 * this.accumulatedFadeMin) / Math.max(15, Math.abs(spanMin)));
        if (fadeAlpha >= 0.032) {
          octx.globalCompositeOperation = 'destination-out';
          octx.fillStyle = `rgba(0, 0, 0, ${clamp(fadeAlpha, 0.032, 0.45)})`;
          octx.fillRect(0, 0, width, height);
          octx.globalCompositeOperation = 'source-over';
          this.accumulatedFadeMin = 0;
        }

        octx.lineCap = 'round';
        octx.lineJoin = 'round';

        for (const entry of this.activeObjects) {
          this.appendIncrementalObject(
            octx,
            entry,
            frame,
            startLst,
            deltaLstRad,
            lstNowRad,
            absSpanRad,
            substeps,
            sinLat,
            cosLat,
            maxJump,
            true
          );
        }
        if (this.selectedTargetObject) {
          this.appendIncrementalObject(
            octx,
            this.selectedTargetObject,
            frame,
            startLst,
            deltaLstRad,
            lstNowRad,
            absSpanRad,
            substeps,
            sinLat,
            cosLat,
            maxJump,
            true
          );
        }

        octx.globalAlpha = 1;
        octx.restore();
      }

      this.lastLstRad = lstNowRad;
    } else {
      // Full cache seed/rebuild on camera pan/zoom, resize, location change, or large time jump
      mode = 'rebuild';
      const needsCatalogFilter =
        !this.valid ||
        Math.abs(this.lat - lat) >= 1e-4 ||
        this.selectedObjectId !== selectedObjectId ||
        this.activeObjects.length === 0;

      if (needsCatalogFilter) {
        this.rebuildActiveCatalog(lat, selectedObjectId);
      }

      this.selectedTargetObject = this.buildSelectedTargetObject(selectedObjectId, date);
      const combined = this.selectedTargetObject
        ? [...this.activeObjects, this.selectedTargetObject]
        : this.activeObjects;
      const steps = clamp(Math.ceil(Math.abs(spanMin) / 6.5), 14, 36);

      for (const entry of combined) {
        this.seedObjectSegments(entry, frame, lstNowRad, spanRad, steps, sinLat, cosLat);
      }

      this.strokeCachedSegmentsTo(this.octx, combined, width, height, dpr, true, 1);

      this.valid = true;
      this.width = width;
      this.height = height;
      this.dpr = dpr;
      this.lat = lat;
      this.lon = lon;
      this.viewAzDeg = viewAzDeg;
      this.viewAltDeg = viewAltDeg;
      this.fovDeg = fovDeg;
      this.selectedObjectId = selectedObjectId;
      this.spanSign = spanSign;
      this.seededSpanMin = spanMin;
      this.lastLstRad = lstNowRad;
      this.accumulatedFadeMin = 0;
      this.accumulatedDriftMin = 0;
    }

    // Single GPU blit of the cached offscreen star-trail buffer onto the main Sky Dome canvas
    if (entranceAlpha > 0.002) {
      mainCtx.save();
      mainCtx.globalAlpha = skyVisibility * entranceAlpha;
      mainCtx.drawImage(this.surface, 0, 0, width, height);
      mainCtx.restore();
    }

    return mode;
  }
}

// Per-target-context offscreen star-trail buffer registry (WeakMap auto-frees temporary export canvases)
const STAR_TRAIL_BUFFERS = new WeakMap<CanvasRenderingContext2D, StarTrailOffscreenBuffer>();

function getOrCreateTrailBuffer(targetCtx: CanvasRenderingContext2D): StarTrailOffscreenBuffer {
  let buffer = STAR_TRAIL_BUFFERS.get(targetCtx);
  if (!buffer) {
    buffer = new StarTrailOffscreenBuffer();
    STAR_TRAIL_BUFFERS.set(targetCtx, buffer);
  }
  return buffer;
}

/** Releases cached offscreen star-trail segments associated with a 2D context */
export function clearStarTrailCache(targetCtx: CanvasRenderingContext2D): void {
  const buffer = STAR_TRAIL_BUFFERS.get(targetCtx);
  if (buffer) {
    buffer.invalidate();
    STAR_TRAIL_BUFFERS.delete(targetCtx);
  }
}

// Precomputed Galactic Equator band points in J2000 (RA, Dec) for a realistic Milky Way sweep
const MILKY_WAY_POINTS: Array<{ ra: number; dec: number; brightness: number }> = (() => {
  // North Galactic Pole (J2000): RA = 192.8595 deg, Dec = +27.1284 deg; l_NCP = 122.932 deg
  const raNGP = 192.8595 * D2R;
  const decNGP = 27.1284 * D2R;
  const lNCP = 122.932 * D2R;
  const pts: Array<{ ra: number; dec: number; brightness: number }> = [];
  const steps = 90;
  for (let i = 0; i < steps; i++) {
    const lDeg = (i / steps) * 360;
    const l = lDeg * D2R;
    const b = 0;
    const sinDec = Math.sin(b) * Math.sin(decNGP) + Math.cos(b) * Math.cos(decNGP) * Math.cos(lNCP - l);
    const dec = Math.asin(clamp(sinDec, -1, 1));
    const y = Math.cos(b) * Math.sin(lNCP - l);
    const x = Math.sin(b) * Math.cos(decNGP) - Math.cos(b) * Math.sin(decNGP) * Math.cos(lNCP - l);
    const ra = wrapDeg360((Math.atan2(y, x) + raNGP) * (180 / Math.PI));
    // Brightest near Galactic Center (l ~ 0 / 360) and Cygnus (l ~ 75)
    const distGC = Math.min(lDeg, 360 - lDeg);
    const gcBoost = Math.exp(-Math.pow(distGC / 55, 2));
    const cygBoost = 0.55 * Math.exp(-Math.pow((lDeg - 75) / 45, 2));
    const carBoost = 0.5 * Math.exp(-Math.pow((lDeg - 290) / 45, 2));
    pts.push({
      ra,
      dec: dec * (180 / Math.PI),
      brightness: 0.25 + 0.75 * clamp(gcBoost + cygBoost + carBoost, 0, 1),
    });
  }
  return pts;
})();

// Convert horizontal (alt, az) to local 3D unit vector: x=East, y=North, z=Up
function altAzToVec(altDeg: number, azDeg: number): Vec3 {
  const a = altDeg * D2R;
  const z = azDeg * D2R;
  const ca = Math.cos(a);
  return {
    x: ca * Math.sin(z),
    y: ca * Math.cos(z),
    z: Math.sin(a),
  };
}

function makeCameraBasis(viewAzDeg: number, viewAltDeg: number): CameraBasis {
  const fwd = altAzToVec(viewAltDeg, viewAzDeg);
  // Camera right = normalize(fwd x worldUp)
  // Note: worldUp = (0,0,1). fwd x up = (fwd.y, -fwd.x, 0)
  const rLen = Math.hypot(fwd.y, fwd.x);
  const right: Vec3 =
    rLen > 1e-5
      ? { x: fwd.y / rLen, y: -fwd.x / rLen, z: 0 }
      : { x: Math.cos(viewAzDeg * D2R), y: -Math.sin(viewAzDeg * D2R), z: 0 };
  // Camera up = right x fwd
  const up: Vec3 = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };
  return { fwd, right, up };
}

export function renderSkyDome(params: SkyRenderParams): SkyRenderOutput {
  const {
    ctx,
    width,
    height,
    dpr,
    lat,
    lon,
    date,
    viewAzDeg,
    viewAltDeg,
    fovDeg,
    selectedObjectId,
    hoveredObjectId,
    layers,
    lang,
    timeSec = 0,
    starTrailSpanMinutes,
    starTrailOpacity = 1,
    observerWorldId = 'earth',
  } = params;

  const isOffWorld = observerWorldId !== 'earth';
  const worldProfile = getWorldProfile(observerWorldId);
  const isZeroHorizon = observerWorldId === 'jwst_l2';

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const labelQueue: QueuedLabel[] = [];
  /** Queue a label with the current font, colour and alpha; placement happens once all objects are drawn. */
  const queueLabel = (
    text: string,
    ax: number,
    ay: number,
    opts: {
      clearance: number;
      belowOffset: number;
      priority: number;
      preferred?: LabelSide;
      fixed?: boolean;
      mustShow?: boolean;
    }
  ) => {
    labelQueue.push({
      text,
      font: ctx.font,
      fill: ctx.fillStyle,
      alpha: ctx.globalAlpha,
      transform: ctx.getTransform(),
      ax,
      ay,
      clearance: opts.clearance,
      belowOffset: opts.belowOffset,
      preferred: opts.preferred ?? 'below',
      fixed: opts.fixed ?? false,
      mustShow: opts.mustShow ?? false,
      priority: opts.priority,
    });
  };

  const cx = width / 2;
  const cy = height / 2;
  // Stereographic focal scale: matches vertical FOV cleanly across wide & narrow zoom
  const halfFovRad = (clamp(fovDeg, 14, 120) * D2R) / 2;
  const focalPx = (Math.min(width, height) * 0.52) / (2 * Math.tan(halfFovRad / 2));

  const basis = makeCameraBasis(viewAzDeg, viewAltDeg);

  // Project local horizontal unit vector (x=East, y=North, z=Up) via stereographic camera projection
  const projectUnitVec = (
    x: number,
    y: number,
    z: number
  ): { x: number; y: number; visible: boolean; dot: number } => {
    const dot = x * basis.fwd.x + y * basis.fwd.y + z * basis.fwd.z;
    if (dot < -0.55) {
      return { x: -9999, y: -9999, visible: false, dot };
    }
    const vx = x * basis.right.x + y * basis.right.y + z * basis.right.z;
    const vy = x * basis.up.x + y * basis.up.y + z * basis.up.z;
    const denom = 1 + dot;
    if (denom <= 0.12) return { x: -9999, y: -9999, visible: false, dot };
    const k = (2 * focalPx) / denom;
    const sx = cx + vx * k;
    const sy = cy - vy * k;
    const visible = dot > -0.15 && sx > -140 && sx < width + 140 && sy > -140 && sy < height + 140;
    return { x: sx, y: sy, visible, dot };
  };

  // Project horizontal (alt, az) via true spherical stereographic camera projection
  const projectAltAz = (
    altDeg: number,
    azDeg: number
  ): { x: number; y: number; visible: boolean; dot: number } => {
    const v = altAzToVec(altDeg, azDeg);
    return projectUnitVec(v.x, v.y, v.z);
  };

  const projectRaDec = (raDeg: number, decDeg: number) => {
    const hz = isOffWorld
      ? equatorialToWorldHorizontal(raDeg, decDeg, observerWorldId, lat, lon, date)
      : equatorialToHorizontal(raDeg, decDeg, lat, lon, date);
    return { ...projectAltAz(hz.altDeg, hz.azDeg), altDeg: hz.altDeg, azDeg: hz.azDeg };
  };

  // Compute Sun position for realistic atmospheric sky dome & twilight scattering
  const offWorldSun = isOffWorld ? getBodyApparentFromWorld('sun', observerWorldId, date) : null;
  const sunEq = offWorldSun
    ? { raDeg: offWorldSun.raDeg, decDeg: offWorldSun.decDeg }
    : sunEquatorial(date);
  const sunDistAU = offWorldSun ? offWorldSun.distAU : 1.0;
  const sunHz = isOffWorld
    ? equatorialToWorldHorizontal(sunEq.raDeg, sunEq.decDeg, observerWorldId, lat, lon, date)
    : equatorialToHorizontal(sunEq.raDeg, sunEq.decDeg, lat, lon, date);
  const sunAltDeg = sunHz.altDeg;

  const hasAtmo = layers.atmosphere && worldProfile.hasAtmosphere;
  const dayMix = hasAtmo ? smoothstep(-6, 12, sunAltDeg) : 0;
  const twilightMix = hasAtmo
    ? smoothstep(-18, -3, sunAltDeg) * (1 - smoothstep(2, 16, sunAltDeg))
    : 0;
  const rawStarVis = hasAtmo ? 1 - smoothstep(-10, 4, sunAltDeg) : 1;
  // Titan's methane haze is optically cleared in simulation so Saturn & bright stars remain observable (explicitly disclosed)
  const starVisibility =
    observerWorldId === 'titan' && hasAtmo ? Math.max(0.42, rawStarVis) : rawStarVis;

  // 1. DYNAMIC ATMOSPHERIC SKY GRADIENT (Earth Rayleigh, Mars Dust, Titan Haze, or Vacuum)
  let zenithR: number;
  let zenithG: number;
  let zenithB: number;
  let horizR: number;
  let horizG: number;
  let horizB: number;

  if (!isOffWorld) {
    zenithR = Math.round(lerp(5, lerp(11, 16, dayMix), Math.max(dayMix, twilightMix * 0.6)));
    zenithG = Math.round(lerp(7, lerp(20, 48, dayMix), Math.max(dayMix, twilightMix * 0.6)));
    zenithB = Math.round(lerp(13, lerp(44, 102, dayMix), Math.max(dayMix, twilightMix * 0.6)));
    horizR = Math.round(lerp(11, 76, dayMix) + twilightMix * 88);
    horizG = Math.round(lerp(17, 134, dayMix) + twilightMix * 42);
    horizB = Math.round(lerp(31, 198, dayMix) + twilightMix * 26);
  } else if (hasAtmo) {
    const [dzR, dzG, dzB] = worldProfile.daySkyZenith;
    const [dhR, dhG, dhB] = worldProfile.daySkyHorizon;
    const scatterMix = Math.max(dayMix, twilightMix * 0.52);
    zenithR = Math.round(lerp(5, dzR, scatterMix));
    zenithG = Math.round(lerp(7, dzG, scatterMix));
    zenithB = Math.round(lerp(13, dzB, scatterMix));
    horizR = Math.round(lerp(10, dhR, scatterMix));
    horizG = Math.round(lerp(12, dhG, scatterMix));
    horizB = Math.round(lerp(20, dhB, scatterMix));
  } else {
    // Airless / Deep-Space Vacuum Sky: crisp #05070D deep space even in noon sunlight
    zenithR = 4;
    zenithG = 6;
    zenithB = 12;
    horizR = 7;
    horizG = 10;
    horizB = 18;
  }

  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  skyGrad.addColorStop(0, `rgb(${zenithR}, ${zenithG}, ${zenithB})`);
  skyGrad.addColorStop(
    0.72,
    `rgb(${Math.round(lerp(zenithR, horizR, 0.55))}, ${Math.round(lerp(zenithG, horizG, 0.55))}, ${Math.round(lerp(zenithB, horizB, 0.55))})`
  );
  skyGrad.addColorStop(1, `rgb(${clamp(horizR, 0, 255)}, ${clamp(horizG, 0, 255)}, ${clamp(horizB, 0, 255)})`);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // Solar horizon glow during twilight & daylight (Mars produces famous forward-scattered blue sunset!)
  const sunProj = projectAltAz(sunHz.altDeg, sunHz.azDeg);
  if (hasAtmo && sunAltDeg > -18 && sunProj.dot > -0.3) {
    const glowR = Math.max(width, height) * (0.42 + twilightMix * 0.25);
    const sg = ctx.createRadialGradient(sunProj.x, sunProj.y, 0, sunProj.x, sunProj.y, glowR);
    if (observerWorldId === 'mars') {
      if (twilightMix > 0.2) {
        // Martian Mie forward scattering: subtle steel-blue sunset glow around solar disc
        sg.addColorStop(0, `rgba(147, 197, 253, ${0.34 * twilightMix})`);
        sg.addColorStop(0.35, `rgba(180, 142, 124, ${0.18 * twilightMix})`);
        sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        sg.addColorStop(0, `rgba(255, 224, 190, ${0.24 * dayMix})`);
        sg.addColorStop(0.45, `rgba(196, 128, 86, ${0.12 * dayMix})`);
        sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
    } else if (twilightMix > 0.25) {
      sg.addColorStop(0, `rgba(251, 146, 60, ${0.36 * twilightMix})`);
      sg.addColorStop(0.35, `rgba(217, 119, 87, ${0.18 * twilightMix})`);
      sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      sg.addColorStop(0, `rgba(254, 243, 199, ${0.28 * dayMix})`);
      sg.addColorStop(0.4, `rgba(125, 211, 252, ${0.12 * dayMix})`);
      sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, width, height);
  }

  // 2. MILKY WAY GALACTIC PLANE (visible under dark skies)
  if (starVisibility > 0.25) {
    ctx.save();
    for (const mp of MILKY_WAY_POINTS) {
      const p = projectRaDec(mp.ra, mp.dec);
      if (!p.visible || p.altDeg < -4) continue;
      const altAtten = smoothstep(-2, 16, p.altDeg);
      const radius = focalPx * 0.18;
      const alpha = 0.055 * mp.brightness * starVisibility * altAtten;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      g.addColorStop(0, `rgba(148, 178, 232, ${alpha})`);
      g.addColorStop(0.5, `rgba(116, 138, 196, ${alpha * 0.45})`);
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3. COORDINATE GRIDS (Alt/Az & Equatorial RA/Dec)
  if (layers.equatorialGrid) {
    ctx.save();
    ctx.strokeStyle = 'rgba(129, 140, 248, 0.14)';
    ctx.lineWidth = 0.85;
    // Declination circles (-60 to +60 every 30 deg)
    for (let dec = -60; dec <= 60; dec += 30) {
      ctx.beginPath();
      let pen = false;
      for (let ra = 0; ra <= 360; ra += 6) {
        const p = projectRaDec(ra, dec);
        if (p.visible && p.dot > 0.05) {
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
    // Right Ascension meridians every 2 hours (30 deg)
    for (let ra = 0; ra < 360; ra += 30) {
      ctx.beginPath();
      let pen = false;
      for (let dec = -80; dec <= 80; dec += 6) {
        const p = projectRaDec(ra, dec);
        if (p.visible && p.dot > 0.05) {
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

  if (layers.altAzGrid) {
    ctx.save();
    ctx.strokeStyle = dayMix > 0.5 ? 'rgba(255, 255, 255, 0.16)' : 'rgba(148, 163, 184, 0.13)';
    ctx.lineWidth = 0.85;
    ctx.setLineDash([2, 4]);
    for (let alt = 15; alt <= 75; alt += 15) {
      ctx.beginPath();
      let pen = false;
      for (let az = 0; az <= 360; az += 5) {
        const p = projectAltAz(alt, az);
        if (p.visible && p.dot > 0.05) {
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
    for (let az = 0; az < 360; az += 30) {
      ctx.beginPath();
      let pen = false;
      for (let alt = 0; alt <= 88; alt += 4) {
        const p = projectAltAz(alt, az);
        if (p.visible && p.dot > 0.05) {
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

  // 4. ECLIPTIC PLANE CURVE
  if (layers.ecliptic) {
    const eps = obliquityRad(daysSinceJ2000(date));
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    let pen = false;
    for (let lonDeg = 0; lonDeg <= 360; lonDeg += 4) {
      const eq = eclipticToEquatorial(lonDeg * D2R, 0, eps);
      const p = projectRaDec(eq.raDeg, eq.decDeg);
      if (p.visible && p.dot > 0.05 && p.altDeg > -6) {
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
    ctx.restore();
  }

  // 4.5. DIURNAL STAR TRAILS (activated when celestial grid is toggled)
  // Delegated to StarTrailOffscreenBuffer to cache projected path segments per active object
  // and composite via a single GPU blit during smooth time-lapse playback in .sky-dome-view.
  const starTrailsActive = layers.equatorialGrid || layers.altAzGrid;
  const entranceAlpha = clamp(starTrailOpacity, 0, 1);
  const shouldCompositeTrails = starTrailsActive || entranceAlpha > 0.002;
  const effectiveTrailSpanMin = shouldCompositeTrails ? (starTrailSpanMinutes ?? 90) : 0;
  let trailCacheMode: StarTrailCacheMode = 'off';

  if (!shouldCompositeTrails) {
    const existingBuffer = STAR_TRAIL_BUFFERS.get(ctx);
    if (existingBuffer) existingBuffer.invalidate();
  } else if (Math.abs(effectiveTrailSpanMin) >= 1) {
    const trailSkyVis = Math.max(selectedObjectId === 'sun' ? 0.44 : 0.22, starVisibility);
    const trailBuffer = getOrCreateTrailBuffer(ctx);
    trailCacheMode = trailBuffer.renderAndComposite(ctx, {
      width,
      height,
      dpr,
      lat,
      lon,
      date,
      viewAzDeg,
      viewAltDeg,
      fovDeg,
      basis,
      cx,
      cy,
      focalPx,
      selectedObjectId,
      spanMin: effectiveTrailSpanMin,
      skyVisibility: trailSkyVis,
      entranceAlpha,
    });

    // Calibrated Celestial Pole rotation pivot(s) (settles softly into focus just behind the trail entrance)
    const poleEntranceAlpha = smoothstep(0.18, 1.0, entranceAlpha);
    const polesToDraw = Math.abs(lat) < 2.0 ? [90, -90] : [lat >= 0 ? 90 : -90];
    if (poleEntranceAlpha > 0.01) {
      for (const poleDec of polesToDraw) {
        const poleProj = projectRaDec(0, poleDec);
        if (!poleProj.visible || poleProj.altDeg < -0.8) continue;
        ctx.save();
        const poleAlpha =
          smoothstep(-0.8, 4.5, poleProj.altDeg) * Math.max(0.45, starVisibility) * poleEntranceAlpha;
        ctx.globalAlpha = poleAlpha;
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.68)';
        ctx.lineWidth = 0.95;

        // Dashed concentric polar rotation ring
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.arc(poleProj.x, poleProj.y, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Minimalist calibrated crosshair
        ctx.beginPath();
        ctx.moveTo(poleProj.x - 8, poleProj.y);
        ctx.lineTo(poleProj.x - 3, poleProj.y);
        ctx.moveTo(poleProj.x + 3, poleProj.y);
        ctx.lineTo(poleProj.x + 8, poleProj.y);
        ctx.moveTo(poleProj.x, poleProj.y - 8);
        ctx.lineTo(poleProj.x, poleProj.y - 3);
        ctx.moveTo(poleProj.x, poleProj.y + 3);
        ctx.lineTo(poleProj.x, poleProj.y + 8);
        ctx.stroke();

        ctx.font = '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillStyle = 'rgba(125, 211, 252, 0.85)';
        ctx.textAlign = 'center';
        const poleLabel =
          poleDec > 0
            ? `${lang === 'zh' ? '北天极' : 'NCP'} · +${Math.max(0, lat).toFixed(1)}°`
            : `${lang === 'zh' ? '南天极' : 'SCP'} · ${Math.min(0, lat).toFixed(1)}°`;
        ctx.fillText(poleLabel, poleProj.x, poleProj.y - 24);
        ctx.restore();
      }
    }
  }

  // 5. BACKGROUND CELESTIAL SPHERE STARFIELD
  if (starVisibility > 0.04) {
    ctx.save();
    for (const st of FIELD_STARS) {
      const p = projectRaDec(st.ra, st.dec);
      if (!p.visible || (!isZeroHorizon && p.altDeg < 0)) continue;
      const horizExtinct = isZeroHorizon || !hasAtmo ? 1 : smoothstep(0, 14, p.altDeg);
      const brightness = clamp((6.4 - st.mag) / 4.2, 0.14, 1);
      const twinkle = hasAtmo ? 0.82 + 0.18 * Math.sin(timeSec * 1.4 + st.phase) : 1.0;
      const alpha = starVisibility * horizExtinct * brightness * twinkle * 0.85;
      if (alpha < 0.03) continue;
      const r = 0.55 + brightness * 1.25;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = st.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  const hitTargets: SkyHitTarget[] = [];

  // 6. CONSTELLATION STICK FIGURES / ARTISTIC ILLUSTRATED OVERLAYS & MEMBER STARS
  const showConstLines = layers.constellations;
  const showConstArt =
    layers.constellationArt !== undefined
      ? layers.constellationArt
      : layers.constellations && layers.constellationStyle === 'artistic';

  if ((showConstLines || showConstArt) && starVisibility > 0.06) {
    const maxDim = Math.max(width, height);
    ctx.save();
    for (const c of CONSTELLATION_FIGURES) {
      const isSelected = selectedObjectId === c.id;
      const isHovered = hoveredObjectId === c.id;
      const projected = c.stars.map((st) => projectRaDec(st.ra, st.dec));

      if (showConstArt) {
        drawArtisticConstellationOverlay(
          ctx,
          c,
          projected,
          starVisibility,
          isSelected,
          isHovered,
          maxDim
        );
      }

      // Classic stick figures (softened to delicate guides when paired with artistic overlays)
      if (showConstLines) {
        ctx.strokeStyle = showConstArt
          ? isSelected
            ? `rgba(244, 189, 121, ${0.65 * starVisibility})`
            : isHovered
            ? `rgba(125, 211, 252, ${0.42 * starVisibility})`
            : `rgba(148, 179, 224, ${0.14 * starVisibility})`
          : isSelected
          ? `rgba(56, 189, 248, ${0.85 * starVisibility})`
          : isHovered
          ? `rgba(125, 211, 252, ${0.65 * starVisibility})`
          : `rgba(148, 179, 224, ${0.26 * starVisibility})`;
        ctx.lineWidth = isSelected ? 1.5 : showConstArt ? 0.75 : 0.95;

        for (const [i0, i1] of c.edges) {
          const a = projected[i0];
          const b = projected[i1];
          if (!a || !b || !a.visible || !b.visible) continue;
          if (a.altDeg < -2 && b.altDeg < -2) continue;
          if (Math.hypot(a.x - b.x, a.y - b.y) > maxDim * 0.9) continue;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Draw constellation anchor stars
      for (let i = 0; i < c.stars.length; i++) {
        const st = c.stars[i];
        const sp = projected[i];
        if (!sp.visible || sp.altDeg < 0) continue;
        const r = clamp(2.6 - st.mag * 0.35, 1.0, showConstArt ? 3.1 : 2.8);
        ctx.fillStyle = isSelected
          ? `rgba(224, 242, 254, ${0.95 * starVisibility})`
          : showConstArt
          ? `rgba(244, 212, 160, ${0.88 * starVisibility})`
          : `rgba(226, 236, 250, ${0.78 * starVisibility})`;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Label & hit target at constellation center
      const cp = projectRaDec(c.centerRaDeg, c.centerDecDeg);
      if (cp.visible && cp.altDeg > 1) {
        hitTargets.push({
          id: c.id,
          x: cp.x,
          y: cp.y,
          radius: 26,
          name: lang === 'zh' ? c.nameZh : c.nameEn,
        });
        if (layers.labels) {
          ctx.font = isSelected
            ? '600 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif'
            : '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
          ctx.fillStyle = isSelected
            ? `rgba(64, 156, 255, ${0.95 * starVisibility})`
            : showConstArt
            ? `rgba(255, 179, 64, ${0.72 * starVisibility})`
            : `rgba(152, 152, 157, ${0.6 * starVisibility})`;
          queueLabel(lang === 'zh' ? c.nameZh : c.nameEn, cp.x, cp.y, {
            clearance: 0,
            belowOffset: 0,
            priority: isSelected ? 10000 : 200,
            fixed: true,
            mustShow: isSelected,
          });
        }
      }
    }
    ctx.restore();
  }

  // 7. CATALOG DEEP-SKY OBJECTS, NAMED BRIGHT STARS, EARTH (WHEN OFF-WORLD) & SOLAR SYSTEM BODIES
  let selectedScreen: SkyRenderOutput['selectedScreen'] = null;

  // Render Earth in the sky when observing from Moon, Mars, Mercury, Europa, Titan, Ceres, or JWST L2!
  if (isOffWorld) {
    const earthApp = getBodyApparentFromWorld('earth', observerWorldId, date);
    if (earthApp) {
      const ep = projectRaDec(earthApp.raDeg, earthApp.decDeg);
      const earthVisible = ep.visible && (isZeroHorizon || ep.altDeg > -2.5);
      if (earthVisible) {
        const distKm = earthApp.distAU * AU_KM;
        const angRad = Math.atan2(6371, Math.max(10_000, distKm)); // angular radius in rad
        // Stereographic pixel radius (clamped so Earth is clearly rendered from Mars while true-sized from Moon!)
        const truePx = focalPx * Math.tan(angRad);
        const er = observerWorldId === 'moon' || observerWorldId === 'jwst_l2'
          ? clamp(truePx * 1.15, 10, 88)
          : clamp(truePx, 4.5, 12);

        const aboveFactor = isZeroHorizon ? 1 : smoothstep(-1.2, 4, ep.altDeg);
        ctx.save();
        ctx.globalAlpha = aboveFactor;
        // Atmospheric sapphire halo
        const eg = ctx.createRadialGradient(ep.x, ep.y, er * 0.65, ep.x, ep.y, er * 2.5);
        eg.addColorStop(0, 'rgba(96, 197, 255, 0.42)');
        eg.addColorStop(0.5, 'rgba(56, 140, 235, 0.16)');
        eg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, er * 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Dark limb
        ctx.fillStyle = '#0B182E';
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, er, 0, Math.PI * 2);
        ctx.fill();

        // Sunlit sapphire ocean + cloud crescent/gibbous phase
        ctx.save();
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, er, 0, Math.PI * 2);
        ctx.clip();
        const sunDirX = sunProj.x - ep.x;
        const sunDirY = sunProj.y - ep.y;
        const sLen = Math.hypot(sunDirX, sunDirY) || 1;
        const gx = ep.x + (sunDirX / sLen) * er * 0.45;
        const gy = ep.y + (sunDirY / sLen) * er * 0.45;
        const earthGrad = ctx.createRadialGradient(gx, gy, er * 0.1, ep.x, ep.y, er * 1.15);
        earthGrad.addColorStop(0, '#D8F1FF');
        earthGrad.addColorStop(0.45, '#3898EC');
        earthGrad.addColorStop(0.85, '#123A78');
        earthGrad.addColorStop(1, '#071326');
        ctx.fillStyle = earthGrad;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, er, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = 'rgba(125, 211, 252, 0.48)';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, er, 0, Math.PI * 2);
        ctx.stroke();

        if (layers.labels) {
          const angDeg = ((angRad * 2) * 180) / Math.PI;
          ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
          ctx.fillStyle = '#0A84FF';
          queueLabel(
            `${lang === 'zh' ? '地球' : 'Earth'}${angDeg >= 0.15 ? ` · ${angDeg.toFixed(2)}°` : ''}`,
            ep.x,
            ep.y,
            { clearance: er + 2, belowOffset: er + 15, priority: 880 }
          );
        }
        ctx.restore();
      }
    }
  }

  for (const obj of CELESTIAL_CATALOG) {
    if (obj.category === 'constellation') {
      if (selectedObjectId === obj.id) {
        const cp = projectRaDec(obj.raDeg ?? 0, obj.decDeg ?? 0);
        selectedScreen = {
          x: cp.x,
          y: cp.y,
          inView:
            cp.visible &&
            (isZeroHorizon || cp.altDeg > 0) &&
            cp.x > 0 &&
            cp.x < width &&
            cp.y > 0 &&
            cp.y < height,
          altDeg: cp.altDeg,
          azDeg: cp.azDeg,
        };
      }
      continue;
    }

    // Do not render the observer's own world inside its own sky!
    if (isOffWorld && obj.id === observerWorldId) continue;

    const isDeepSky =
      obj.category === 'galaxy' ||
      obj.category === 'nebula' ||
      obj.category === 'cluster' ||
      obj.category === 'exoplanet' ||
      obj.category === 'exotic';
    if (isDeepSky && !layers.deepSky && selectedObjectId !== obj.id) continue;

    const eq = getObjectEquatorialForObserver(obj, date, observerWorldId);
    if (!eq) continue;
    const offWorldDistAU = isOffWorld && eq.distanceKm !== null ? eq.distanceKm / AU_KM : null;

    const p = projectRaDec(eq.raDeg, eq.decDeg);
    const isSelected = selectedObjectId === obj.id;
    const isHovered = hoveredObjectId === obj.id;

    if (isSelected) {
      selectedScreen = {
        x: p.x,
        y: p.y,
        inView: p.visible && p.x > 0 && p.x < width && p.y > 0 && p.y < height,
        altDeg: p.altDeg,
        azDeg: p.azDeg,
      };
    }

    if (!p.visible) continue;
    // Allow slightly below-horizon faint markers ONLY if selected or zero-horizon orbital viewpoint
    if (!isZeroHorizon && p.altDeg < -0.6 && !isSelected) continue;

    const aboveFactor = isZeroHorizon ? 1 : p.altDeg >= 0 ? smoothstep(-0.5, 4, p.altDeg) : 0.28;
    const name = lang === 'zh' ? obj.nameZh : obj.nameEn;

    if (obj.id === 'sun') {
      // Scale Sun apparent disc realistically by 1 / distAU (2.6× on Mercury, 0.65× on Mars, 0.19× on Europa)
      const distScale = clamp(1 / Math.max(0.28, sunDistAU), 0.36, 2.75);
      const sunR = clamp(12 * (60 / fovDeg) * distScale, 5.5, 44);
      const corona = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, sunR * 4.5);
      corona.addColorStop(0, 'rgba(255, 250, 224, 0.98)');
      corona.addColorStop(0.22, 'rgba(253, 224, 71, 0.52)');
      corona.addColorStop(0.55, 'rgba(245, 158, 11, 0.16)');
      corona.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = corona;
      ctx.beginPath();
      ctx.arc(p.x, p.y, sunR * 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFBEB';
      ctx.beginPath();
      ctx.arc(p.x, p.y, sunR, 0, Math.PI * 2);
      ctx.fill();

      hitTargets.push({ id: obj.id, x: p.x, y: p.y, radius: Math.max(20, sunR + 8), name });
      if (layers.labels || isSelected || isHovered) {
        ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillStyle = '#FEF3C7';
        queueLabel(isOffWorld ? `${name} · ${sunDistAU.toFixed(2)} AU` : name, p.x, p.y, {
          clearance: sunR + 2,
          belowOffset: belowLabelOffset(sunR + 16, isSelected),
          priority: isSelected || isHovered ? 10000 : 900,
          mustShow: isSelected || isHovered,
        });
      }
      continue;
    }

    if (obj.id === 'moon') {
      const phaseFraction = eq.phaseFraction ?? 0;
      const moonDistScale =
        isOffWorld && offWorldDistAU ? clamp(0.00257 / Math.max(0.001, offWorldDistAU), 0.25, 1.4) : 1;
      const mr = clamp(10.5 * (60 / fovDeg) * moonDistScale, 3.2, 24);
      const mg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, mr * 3.4);
      mg.addColorStop(0, `rgba(226, 232, 240, ${0.32 * aboveFactor})`);
      mg.addColorStop(1, 'rgba(226, 232, 240, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, mr * 3.4, 0, Math.PI * 2);
      ctx.fill();

      // Earthshine dark hemisphere
      ctx.fillStyle = 'rgba(28, 36, 52, 0.92)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, mr, 0, Math.PI * 2);
      ctx.fill();

      // Lit lunar hemisphere from live phaseFraction
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, mr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#F1F5F9';
      const litOffset = (1 - phaseFraction * 2) * mr;
      ctx.beginPath();
      ctx.arc(p.x - litOffset * 0.65, p.y, mr * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, mr, 0, Math.PI * 2);
      ctx.stroke();

      hitTargets.push({ id: obj.id, x: p.x, y: p.y, radius: Math.max(18, mr + 8), name });
      if (layers.labels || isSelected || isHovered) {
        ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
        queueLabel(isOffWorld ? name : `${name} · ${Math.round(phaseFraction * 100)}%`, p.x, p.y, {
          clearance: mr + 2,
          belowOffset: belowLabelOffset(mr + 15, isSelected),
          priority: isSelected || isHovered ? 10000 : 890,
          mustShow: isSelected || isHovered,
        });
      }
      continue;
    }

    // Planets & Voyager 1 (including dramatic true-angular giant discs when observing from Europa or Titan!)
    if (obj.category === 'solar') {
      const planetVis =
        obj.id === 'venus' || obj.id === 'jupiter' || (isOffWorld && (obj.id === 'saturn' || obj.id === 'jupiter'))
          ? Math.max(0.45, starVisibility)
          : Math.max(0.18, starVisibility);
      const alpha = planetVis * aboveFactor;
      if (alpha < 0.06 && !isSelected) continue;

      // Check for looming parent gas giant from Europa (Jupiter ~12°) or Titan (Saturn ~5.5° globe + 12.5° rings)
      const isLoomingJupiter = observerWorldId === 'europa' && obj.id === 'jupiter' && offWorldDistAU;
      const isLoomingSaturn = observerWorldId === 'titan' && obj.id === 'saturn' && offWorldDistAU;

      if (isLoomingJupiter || isLoomingSaturn) {
        const bodyRadiusKm = isLoomingJupiter ? 69_911 : 58_232;
        const angRad = Math.atan2(bodyRadiusKm, Math.max(100_000, (offWorldDistAU ?? 0.005) * AU_KM));
        const giantR = clamp(focalPx * Math.tan(angRad), 28, Math.min(width, height) * 0.34);

        ctx.save();
        ctx.globalAlpha = alpha;

        if (isLoomingSaturn) {
          // Back rings behind Saturn
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(-0.34);
          ctx.strokeStyle = 'rgba(234, 212, 155, 0.58)';
          ctx.lineWidth = Math.max(3, giantR * 0.22);
          ctx.beginPath();
          ctx.ellipse(0, 0, giantR * 2.05, giantR * 0.42, 0, Math.PI, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Banded planetary disc
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, giantR, 0, Math.PI * 2);
        ctx.clip();
        const bandGrad = ctx.createLinearGradient(p.x, p.y - giantR, p.x, p.y + giantR);
        if (isLoomingJupiter) {
          bandGrad.addColorStop(0, '#9E856A');
          bandGrad.addColorStop(0.22, '#DFC8A7');
          bandGrad.addColorStop(0.38, '#B87C56');
          bandGrad.addColorStop(0.5, '#EAD9BC');
          bandGrad.addColorStop(0.66, '#A96B49');
          bandGrad.addColorStop(0.82, '#D7C09D');
          bandGrad.addColorStop(1, '#7D6853');
        } else {
          bandGrad.addColorStop(0, '#B9A378');
          bandGrad.addColorStop(0.35, '#E8D5A7');
          bandGrad.addColorStop(0.65, '#CBB485');
          bandGrad.addColorStop(1, '#8C7B58');
        }
        ctx.fillStyle = bandGrad;
        ctx.fillRect(p.x - giantR, p.y - giantR, giantR * 2, giantR * 2);

        // Subtle limb darkening & sun-side shading
        const shadeGrad = ctx.createRadialGradient(
          p.x - giantR * 0.25,
          p.y - giantR * 0.2,
          giantR * 0.1,
          p.x,
          p.y,
          giantR * 1.15
        );
        shadeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
        shadeGrad.addColorStop(0.72, 'rgba(6, 10, 18, 0.28)');
        shadeGrad.addColorStop(1, 'rgba(4, 7, 13, 0.86)');
        ctx.fillStyle = shadeGrad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, giantR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        if (isLoomingSaturn) {
          // Front rings across Saturn
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(-0.34);
          ctx.strokeStyle = 'rgba(244, 224, 174, 0.72)';
          ctx.lineWidth = Math.max(3, giantR * 0.22);
          ctx.beginPath();
          ctx.ellipse(0, 0, giantR * 2.05, giantR * 0.42, 0, 0, Math.PI);
          ctx.stroke();
          ctx.restore();
        }

        if (layers.labels || isSelected || isHovered) {
          const angDeg = ((angRad * 2) * 180) / Math.PI;
          ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
          ctx.fillStyle = isSelected ? '#0A84FF' : '#FF9F0A';
          queueLabel(`${name} · ${angDeg.toFixed(1)}°`, p.x, p.y, {
            clearance: giantR + 2,
            belowOffset: belowLabelOffset(giantR + 18, isSelected),
            priority: isSelected || isHovered ? 10000 : 870,
            mustShow: isSelected || isHovered,
          });
        }
        ctx.restore();
        hitTargets.push({ id: obj.id, x: p.x, y: p.y, radius: Math.max(24, giantR), name });
        continue;
      }

      // Bodies too faint for the naked eye are marked by position only, not drawn as glowing discs.
      const belowEyeLimit = eq.mag !== null && eq.mag > 6.5;
      const pr =
        obj.id === 'voyager1'
          ? 3.2
          : belowEyeLimit
          ? 3.4
          : clamp(4.8 + (1 - clamp((eq.mag ?? 2) + 2, 0, 8) / 8) * 3.2, 3.8, 7.6);
      if (!belowEyeLimit) {
        const pg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, pr * 3.5);
        pg.addColorStop(0, obj.color);
        pg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha = alpha * 0.45;
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, pr * 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      if (obj.id === 'voyager1') {
        ctx.strokeStyle = '#93C5FD';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(p.x - 5, p.y);
        ctx.lineTo(p.x + 5, p.y);
        ctx.moveTo(p.x, p.y - 5);
        ctx.lineTo(p.x, p.y + 5);
        ctx.stroke();
      } else if (belowEyeLimit) {
        ctx.strokeStyle = obj.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = obj.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, pr, 0, Math.PI * 2);
        ctx.fill();

        if (obj.id === 'saturn') {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(-0.38);
          ctx.strokeStyle = 'rgba(234, 212, 155, 0.85)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(0, 0, pr * 2.3, pr * 0.65, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (layers.labels || isSelected || isHovered) {
        ctx.font = isSelected ? '600 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif' : '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillStyle = isSelected ? '#0A84FF' : 'rgba(241, 245, 249, 0.9)';
        queueLabel(name, p.x, p.y, {
          clearance: pr + 2,
          belowOffset: belowLabelOffset(pr + 14, isSelected),
          priority: isSelected || isHovered ? 10000 : 800 - (eq.mag ?? 12) * 5,
          mustShow: isSelected || isHovered,
        });
      }
      ctx.restore();

      hitTargets.push({ id: obj.id, x: p.x, y: p.y, radius: 18, name });
      continue;
    }

    // Named Bright Stars
    if (obj.category === 'star') {
      const alpha = starVisibility * aboveFactor;
      if (alpha < 0.05 && !isSelected) continue;
      const mag = obj.mag ?? 1.2;
      const sr = clamp(4.2 - mag * 0.85, 1.8, 5.2);

      ctx.save();
      ctx.globalAlpha = alpha;
      // Soft Airy halo
      const sg = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, sr * 4.2);
      sg.addColorStop(0, obj.color);
      sg.addColorStop(0.35, `${obj.color}55`);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(p.x, p.y, sr * 4.2, 0, Math.PI * 2);
      ctx.fill();

      // Subtle diffraction spikes for very bright stars (mag < 0.6)
      if (mag < 0.65) {
        ctx.strokeStyle = `${obj.color}88`;
        ctx.lineWidth = 0.85;
        const spk = sr * 3.4;
        ctx.beginPath();
        ctx.moveTo(p.x - spk, p.y);
        ctx.lineTo(p.x + spk, p.y);
        ctx.moveTo(p.x, p.y - spk);
        ctx.lineTo(p.x, p.y + spk);
        ctx.stroke();
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(p.x, p.y, sr * 0.72, 0, Math.PI * 2);
      ctx.fill();

      if ((layers.labels && (mag < 1.1 || fovDeg < 68)) || isSelected || isHovered) {
        ctx.font = isSelected ? '600 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif' : '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillStyle = isSelected ? '#0A84FF' : 'rgba(226, 232, 240, 0.82)';
        queueLabel(name, p.x, p.y, {
          clearance: sr + 1,
          belowOffset: belowLabelOffset(sr + 14, isSelected),
          priority: isSelected || isHovered ? 10000 : 600 - mag * 20,
          preferred: 'right',
          mustShow: isSelected || isHovered,
        });
      }
      ctx.restore();

      hitTargets.push({ id: obj.id, x: p.x, y: p.y, radius: 16, name });
      continue;
    }

    // Deep-Sky Objects: Galaxies, Nebulae, Star Clusters
    if (isDeepSky) {
      const alpha = starVisibility * aboveFactor;
      if (alpha < 0.08 && !isSelected) continue;

      ctx.save();
      ctx.globalAlpha = isSelected ? Math.max(0.85, alpha) : alpha * 0.9;

      if (obj.category === 'galaxy') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(-0.48);
        const rx = clamp(12 * (65 / fovDeg), 8, 22);
        const ry = rx * 0.44;
        const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
        gg.addColorStop(0, 'rgba(226, 217, 255, 0.65)');
        gg.addColorStop(0.55, 'rgba(129, 140, 248, 0.22)');
        gg.addColorStop(1, 'rgba(129, 140, 248, 0)');
        ctx.fillStyle = gg;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isSelected ? '#0A84FF' : 'rgba(165, 180, 252, 0.62)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx * 0.85, ry * 0.85, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (obj.category === 'nebula') {
        const nr = clamp(11 * (65 / fovDeg), 8, 22);
        const ng = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, nr * 1.45);
        ng.addColorStop(0, `${obj.color}88`);
        ng.addColorStop(0.55, `${obj.accentColor || '#0A84FF'}33`);
        ng.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = ng;
        ctx.beginPath();
        ctx.arc(p.x, p.y, nr * 1.45, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isSelected ? '#0A84FF' : `${obj.color}99`;
        ctx.lineWidth = 0.9;
        ctx.setLineDash([2, 2]);
        ctx.strokeRect(p.x - nr * 0.6, p.y - nr * 0.6, nr * 1.2, nr * 1.2);
        ctx.setLineDash([]);
      } else if (obj.category === 'exoplanet') {
        // Exoplanet host star: diamond orbital marker
        const dr = clamp(8.5 * (65 / fovDeg), 6.5, 15);
        ctx.strokeStyle = isSelected ? '#0A84FF' : 'rgba(96, 197, 255, 0.78)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - dr);
        ctx.lineTo(p.x + dr, p.y);
        ctx.lineTo(p.x, p.y + dr);
        ctx.lineTo(p.x - dr, p.y);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = obj.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (obj.category === 'exotic') {
        // Black hole, pulsar, or quasar: relativistic lensing ring
        const er = clamp(10 * (65 / fovDeg), 7.5, 17);
        const eg = ctx.createRadialGradient(p.x, p.y, er * 0.2, p.x, p.y, er * 1.6);
        eg.addColorStop(0, 'rgba(5, 7, 13, 0.95)');
        eg.addColorStop(0.45, `${obj.color}AA`);
        eg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = eg;
        ctx.beginPath();
        ctx.arc(p.x, p.y, er * 1.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isSelected ? '#0A84FF' : '#8E8CFF';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, er * 0.65, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Cluster: dotted circle + mini star pinpoints
        const cr = clamp(9.5 * (65 / fovDeg), 7, 18);
        ctx.strokeStyle = isSelected ? '#0A84FF' : 'rgba(253, 224, 71, 0.62)';
        ctx.lineWidth = 0.9;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, cr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = obj.color;
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2 + 0.4;
          const dist = cr * (k % 2 === 0 ? 0.35 : 0.62);
          ctx.beginPath();
          ctx.arc(p.x + Math.cos(ang) * dist, p.y + Math.sin(ang) * dist, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (layers.labels || isSelected || isHovered) {
        ctx.font = isSelected ? '600 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif' : '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
        ctx.fillStyle = isSelected ? '#0A84FF' : 'rgba(196, 210, 232, 0.78)';
        // The designation prefix (e.g. "Exoplanet") is English-only; Chinese names stand alone.
        queueLabel(lang === 'zh' ? name : obj.designation.split('·')[0].trim() + ' ' + name, p.x, p.y, {
          clearance: 7,
          belowOffset: belowLabelOffset(20, isSelected),
          priority: isSelected || isHovered ? 10000 : 400 - (obj.mag ?? 10) * 5,
          preferred: 'right',
          mustShow: isSelected || isHovered,
        });
      }
      ctx.restore();

      hitTargets.push({ id: obj.id, x: p.x, y: p.y, radius: 18, name });
    }
  }

  placeQueuedLabels(ctx, labelQueue, width, height, params.reservedRects ?? []);

  // 8. OBSERVATORY HORIZON SILHOUETTE & CARDINAL COMPASS RING
  ctx.save();
  const horizonPts: Array<{ x: number; y: number }> = [];
  for (let az = 0; az <= 360; az += 3) {
    const hp = projectAltAz(0, az);
    if (hp.dot > -0.2) {
      horizonPts.push({ x: hp.x, y: hp.y });
    }
  }

  // Fill below-horizon ground plane gently when horizon is visible
  const groundSamples: Array<{ x: number; y: number }> = [];
  for (let sx = -40; sx <= width + 40; sx += 24) {
    // Find horizon y along screen column via binary search in altitude isn't needed; sample azimuth around viewAz
    groundSamples.push({ x: sx, y: height + 20 });
  }
  // Draw crisp horizon line segments (dashed orbital plane reference when in JWST L2 deep space)
  ctx.strokeStyle = isZeroHorizon
    ? 'rgba(154, 140, 255, 0.22)'
    : dayMix > 0.5
    ? 'rgba(255, 255, 255, 0.35)'
    : 'rgba(96, 197, 255, 0.28)';
  ctx.lineWidth = isZeroHorizon ? 0.85 : 1.1;
  if (isZeroHorizon) ctx.setLineDash([4, 8]);
  ctx.beginPath();
  let hPen = false;
  let prevX = 0;
  let prevY = 0;
  for (let az = 0; az <= 360; az += 2) {
    const hp = projectAltAz(0, az);
    if (hp.visible && hp.dot > 0.04) {
      if (!hPen || Math.hypot(hp.x - prevX, hp.y - prevY) > 220) {
        ctx.moveTo(hp.x, hp.y);
        hPen = true;
      } else {
        ctx.lineTo(hp.x, hp.y);
      }
      prevX = hp.x;
      prevY = hp.y;
    } else {
      hPen = false;
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle world-matched ground veil below horizon (omitted for JWST L2 deep-space viewpoint!)
  const horizCenter = projectAltAz(0, viewAzDeg);
  if (!isZeroHorizon && horizCenter.visible && horizCenter.y < height + 80) {
    const gy = clamp(horizCenter.y, -20, height);
    const groundGrad = ctx.createLinearGradient(0, gy, 0, height);
    if (isOffWorld) {
      groundGrad.addColorStop(0, `${worldProfile.horizonTint}D4`);
      groundGrad.addColorStop(0.35, `${worldProfile.horizonTint}F2`);
      groundGrad.addColorStop(1, '#04060B');
    } else {
      groundGrad.addColorStop(0, 'rgba(6, 9, 16, 0.72)');
      groundGrad.addColorStop(0.28, 'rgba(5, 7, 13, 0.92)');
      groundGrad.addColorStop(1, 'rgba(4, 6, 11, 0.98)');
    }
    ctx.fillStyle = groundGrad;
    ctx.beginPath();
    let started = false;
    const visPts: Array<{ x: number; y: number }> = [];
    for (let azOff = -110; azOff <= 110; azOff += 4) {
      const azVal = wrapDeg360(viewAzDeg + azOff);
      // Gentle deterministic relief silhouette for off-world crater/ridge horizons
      const reliefDeg = isOffWorld
        ? (Math.sin(azVal * 0.14) * 0.7 + Math.cos(azVal * 0.37) * 0.45 + 0.5) * 0.9
        : 0;
      const hp = projectAltAz(reliefDeg, azVal);
      if (hp.dot > 0.08) visPts.push({ x: hp.x, y: hp.y });
    }
    if (visPts.length >= 2) {
      visPts.sort((a, b) => a.x - b.x);
      ctx.moveTo(visPts[0].x - 80, height + 20);
      for (const pt of visPts) {
        if (!started) {
          ctx.lineTo(pt.x, pt.y);
          started = true;
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
      }
      ctx.lineTo(visPts[visPts.length - 1].x + 80, height + 20);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Cardinal & intercardinal horizon markers
  const cardinals = [
    { az: 0, label: lang === 'zh' ? '北 N' : 'N', major: true },
    { az: 45, label: 'NE', major: false },
    { az: 90, label: lang === 'zh' ? '东 E' : 'E', major: true },
    { az: 135, label: 'SE', major: false },
    { az: 180, label: lang === 'zh' ? '南 S' : 'S', major: true },
    { az: 225, label: 'SW', major: false },
    { az: 270, label: lang === 'zh' ? '西 W' : 'W', major: true },
    { az: 315, label: 'NW', major: false },
  ];
  for (const card of cardinals) {
    const cp = projectAltAz(0, card.az);
    if (!cp.visible || cp.dot < 0.1 || cp.x < 18 || cp.x > width - 18 || cp.y < 18 || cp.y > height - 18) {
      continue;
    }
    ctx.strokeStyle = card.major ? 'rgba(56, 189, 248, 0.7)' : 'rgba(148, 163, 184, 0.4)';
    ctx.lineWidth = card.major ? 1.4 : 1;
    ctx.beginPath();
    ctx.moveTo(cp.x, cp.y - 5);
    ctx.lineTo(cp.x, cp.y + 5);
    ctx.stroke();

    ctx.font = card.major
      ? '600 11px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif'
      : '500 10.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';
    ctx.fillStyle = card.major ? '#0A84FF' : 'rgba(148, 163, 184, 0.72)';
    ctx.textAlign = 'center';
    ctx.fillText(card.label, cp.x, cp.y + 18);
  }
  ctx.restore();

  // 9. INTERACTIVE TRACKING RETICLE ON SELECTED CELESTIAL OBJECT
  if (selectedScreen) {
    if (selectedScreen.inView) {
      const pulse = 1 + 0.08 * Math.sin(timeSec * 3.2);
      const r = 18 * pulse;
      const br = 6;
      ctx.save();
      ctx.strokeStyle = '#0A84FF';
      ctx.lineWidth = 1.4;
      const { x, y } = selectedScreen;
      // 4 calibrated corner reticle brackets
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (const [sx, sy] of corners) {
        ctx.beginPath();
        ctx.moveTo(x + sx * r, y + sy * (r - br));
        ctx.lineTo(x + sx * r, y + sy * r);
        ctx.lineTo(x + sx * (r - br), y + sy * r);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      // Edge directional pointer guiding user toward the selected object
      const dx = selectedScreen.x - cx;
      const dy = selectedScreen.y - cy;
      const ang = Math.atan2(dy, dx);
      const pad = 42;
      const rx = cx - pad;
      const ry = cy - pad;
      const scale = Math.min(rx / Math.max(1e-4, Math.abs(Math.cos(ang))), ry / Math.max(1e-4, Math.abs(Math.sin(ang))));
      const ex = cx + Math.cos(ang) * scale;
      const ey = cy + Math.sin(ang) * scale;

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = '#0A84FF';
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-4, -5);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Subtle top/bottom vignette for HUD legibility
  const topScrim = ctx.createLinearGradient(0, 0, 0, 84);
  topScrim.addColorStop(0, 'rgba(7, 9, 15, 0.58)');
  topScrim.addColorStop(1, 'rgba(7, 9, 15, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, 84);

  ctx.restore();
  return { hitTargets, sunAltDeg, selectedScreen, starTrailsActive, trailCacheMode };
}
