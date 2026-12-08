import type { ConstellationLineDef } from './celestialCatalog';

export interface ProjectedStarPt {
  x: number;
  y: number;
  visible: boolean;
  altDeg: number;
}

interface ConstellationArtSpec {
  src: string;
  /** Indices into ConstellationLineDef.stars for 2-star similarity alignment + 3rd parity check */
  starA: number;
  starB: number;
  starC: number;
  /** Normalized [0..1, 0..1] anchor coordinates on the square generated illustration */
  imgA: [number, number];
  imgB: [number, number];
  imgC: [number, number];
  /** Fine scale tuning multiplier around the two-star span */
  scaleBoost?: number;
  /** Base opacity multiplier when visible in dark sky */
  opacity?: number;
}

/**
 * Generated Uranometria-style illustrated constellation plates anchored to real J2000 stars.
 * Pure pitch-black (#000000) backgrounds are pre-processed with black-floor crushing and
 * soft radial edge feathering so `screen` compositing floats seamlessly over the night sky.
 */
export const CONSTELLATION_ART_SPECS: Record<string, ConstellationArtSpec> = {
  'const-orion': {
    src: '/src/assets/images/orion.jpg',
    starA: 0, // Betelgeuse (left shoulder)
    starB: 6, // Rigel (lower-right leg/foot)
    starC: 1, // Bellatrix (right shoulder)
    imgA: [0.385, 0.325],
    imgB: [0.620, 0.780],
    imgC: [0.552, 0.348],
    scaleBoost: 1.0,
    opacity: 0.78,
  },
  'const-ursa-major': {
    src: '/src/assets/images/ursa-major.jpg',
    starA: 0, // Dubhe (upper bowl near head)
    starB: 6, // Alkaid (tip of tail)
    starC: 1, // Merak (lower bowl)
    imgA: [0.435, 0.422],
    imgB: [0.908, 0.228],
    imgC: [0.482, 0.500],
    scaleBoost: 1.02,
    opacity: 0.78,
  },
  'const-cassiopeia': {
    src: '/src/assets/images/cassiopeia.jpg',
    starA: 0, // Caph (left W tip)
    starB: 4, // Segin (right W tip)
    starC: 2, // Gamma Cas (central W peak)
    imgA: [0.360, 0.545],
    imgB: [0.695, 0.615],
    imgC: [0.550, 0.580],
    scaleBoost: 0.96,
    opacity: 0.76,
  },
  'const-cygnus': {
    src: '/src/assets/images/cygnus.jpg',
    starA: 0, // Deneb (tail)
    starB: 2, // Albireo (head/beak)
    starC: 3, // Fawaris (left wing)
    imgA: [0.325, 0.685],
    imgB: [0.745, 0.275],
    imgC: [0.348, 0.325],
    scaleBoost: 1.02,
    opacity: 0.80,
  },
  'const-scorpius': {
    src: '/src/assets/images/zodiac/scorpius.jpg',
    starA: 0, // Graffias (upper claw)
    starB: 5, // Sargas (tail curve bottom)
    starC: 2, // Antares (heart)
    imgA: [0.320, 0.275],
    imgB: [0.715, 0.755],
    imgC: [0.455, 0.528],
    scaleBoost: 1.0,
    opacity: 0.80,
  },
  'const-leo': {
    src: '/src/assets/images/zodiac/leo.jpg',
    starA: 0, // Regulus (chest heart)
    starB: 6, // Denebola (tail tip)
    starC: 3, // Adhafera (top of mane)
    imgA: [0.315, 0.490],
    imgB: [0.800, 0.375],
    imgC: [0.320, 0.220],
    scaleBoost: 1.02,
    opacity: 0.80,
  },
  // Artwork landmarks use the padded image coordinates. Star indices refer to ZODIAC_FIGURES.
  'const-aries': {
    src: '/src/assets/images/zodiac/aries.jpg',
    starA: 0,
    starB: 3,
    starC: 1,
    imgA: [0.3568, 0.3313],
    imgB: [0.752, 0.575],
    imgC: [0.6373, 0.4108],
    opacity: 0.72,
  },
  'const-taurus': {
    src: '/src/assets/images/zodiac/taurus.jpg',
    starA: 0,
    starB: 3,
    starC: 4,
    imgA: [0.4962, 0.5],
    imgB: [0.326, 0.1895],
    imgC: [0.2337, 0.359],
    opacity: 0.72,
  },
  'const-gemini': {
    src: '/src/assets/images/zodiac/gemini.jpg',
    starA: 0,
    starB: 3,
    starC: 2,
    imgA: [0.5398, 0.2105],
    imgB: [0.599, 0.7505],
    imgC: [0.3343, 0.7572],
    opacity: 0.69,
  },
  'const-cancer': {
    src: '/src/assets/images/zodiac/cancer.jpg',
    starA: 3,
    starB: 4,
    starC: 0,
    imgA: [0.4805, 0.2097],
    imgB: [0.6965, 0.6943],
    imgC: [0.299, 0.6575],
    opacity: 0.72,
  },
  'const-virgo': {
    src: '/src/assets/images/zodiac/virgo.jpg',
    starA: 0,
    starB: 7,
    starC: 5,
    imgA: [0.7295, 0.2938],
    imgB: [0.203, 0.6073],
    imgC: [0.4385, 0.65],
    opacity: 0.68,
  },
  'const-libra': {
    src: '/src/assets/images/zodiac/libra.jpg',
    starA: 2,
    starB: 5,
    starC: 0,
    imgA: [0.4932, 0.2375],
    imgB: [0.3583, 0.7145],
    imgC: [0.6035, 0.6552],
    opacity: 0.72,
  },
  'const-ophiuchus': {
    src: '/src/assets/images/zodiac/ophiuchus.jpg',
    starA: 3,
    starB: 15,
    starC: 13,
    imgA: [0.4228, 0.2045],
    imgB: [0.3372, 0.7835],
    imgC: [0.6455, 0.7512],
    opacity: 0.69,
  },
  'const-sagittarius': {
    src: '/src/assets/images/zodiac/sagittarius.jpg',
    starA: 4,
    starB: 10,
    starC: 22,
    imgA: [0.7318, 0.3395],
    imgB: [0.2923, 0.6537],
    imgC: [0.521, 0.2765],
    opacity: 0.70,
  },
  'const-capricornus': {
    src: '/src/assets/images/zodiac/capricornus.jpg',
    starA: 0,
    starB: 6,
    starC: 4,
    imgA: [0.7325, 0.302],
    imgB: [0.2472, 0.3867],
    imgC: [0.473, 0.6605],
    opacity: 0.72,
  },
  'const-aquarius': {
    src: '/src/assets/images/zodiac/aquarius.jpg',
    starA: 3,
    starB: 14,
    starC: 0,
    imgA: [0.4183, 0.3545],
    imgB: [0.2427, 0.701],
    imgC: [0.7505, 0.4888],
    opacity: 0.69,
  },
  'const-pisces': {
    src: '/src/assets/images/zodiac/pisces.jpg',
    starA: 1,
    starB: 21,
    starC: 6,
    imgA: [0.4213, 0.2435],
    imgB: [0.7662, 0.5142],
    imgC: [0.218, 0.6125],
    opacity: 0.72,
  },
};

interface CachedArtPlate {
  status: 'loading' | 'ready' | 'error';
  canvas: HTMLCanvasElement | null;
  size: number;
}

const plateCache = new Map<string, CachedArtPlate>();
let onPlateReadyCb: (() => void) | null = null;

export function setConstellationArtReadyCallback(cb: (() => void) | null): void {
  onPlateReadyCb = cb;
}

function buildFeatheredPlate(img: HTMLImageElement, targetSize = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = targetSize;
  c.height = targetSize;
  const g = c.getContext('2d');
  if (!g) return c;

  g.drawImage(img, 0, 0, targetSize, targetSize);
  const imgData = g.getImageData(0, 0, targetSize, targetSize);
  const d = imgData.data;
  const half = targetSize * 0.5;

  // Crush subtle JPEG dark floor to pure black & softly feather outer edges
  for (let y = 0; y < targetSize; y++) {
    const dy = (y - half) / half;
    for (let x = 0; x < targetSize; x++) {
      const dx = (x - half) / half;
      const idx = (y * targetSize + x) * 4;
      const r = d[idx];
      const gr = d[idx + 1];
      const b = d[idx + 2];
      const maxC = Math.max(r, gr, b);
      // Black floor gate removes any dark-grey JPEG compression square against deep space
      const floorFactor = maxC <= 14 ? 0 : Math.min(1, (maxC - 14) / 28);
      // Radial circular vignette near border (0.82..0.99)
      const rad = Math.hypot(dx, dy);
      const edgeMask = rad <= 0.82 ? 1 : rad >= 0.99 ? 0 : 1 - (rad - 0.82) / 0.17;
      const k = floorFactor * edgeMask * edgeMask;
      d[idx] = Math.min(255, Math.round(r * k * 1.08));
      d[idx + 1] = Math.min(255, Math.round(gr * k * 1.08));
      d[idx + 2] = Math.min(255, Math.round(b * k * 1.08));
      d[idx + 3] = 255;
    }
  }
  g.putImageData(imgData, 0, 0);
  return c;
}

function getOrLoadArtPlate(constId: string): CachedArtPlate | null {
  const spec = CONSTELLATION_ART_SPECS[constId];
  if (!spec) return null;

  const existing = plateCache.get(constId);
  if (existing) return existing;

  if (typeof Image === 'undefined' || typeof document === 'undefined') return null;

  const entry: CachedArtPlate = { status: 'loading', canvas: null, size: 512 };
  plateCache.set(constId, entry);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.referrerPolicy = 'no-referrer';
  img.onload = () => {
    try {
      entry.canvas = buildFeatheredPlate(img, 512);
      entry.status = 'ready';
      onPlateReadyCb?.();
    } catch {
      entry.status = 'error';
    }
  };
  img.onerror = () => {
    entry.status = 'error';
  };
  img.src = spec.src;
  return entry;
}

/**
 * Draws an artistic, illustrated overlay for a constellation anchored to its projected stars.
 * Falls back to luminous star-atlas curves while a plate loads or cannot be projected.
 */
export function drawArtisticConstellationOverlay(
  ctx: CanvasRenderingContext2D,
  c: ConstellationLineDef,
  projected: ProjectedStarPt[],
  starVisibility: number,
  isSelected: boolean,
  isHovered: boolean,
  maxViewportDim: number
): boolean {
  const spec = CONSTELLATION_ART_SPECS[c.id];
  if (spec) {
    const pA = projected[spec.starA];
    const pB = projected[spec.starB];
    const pC = projected[spec.starC];
    if (
      pA?.visible &&
      pB?.visible &&
      (pA.altDeg > -6 || pB.altDeg > -6)
    ) {
      const dxScr = pB.x - pA.x;
      const dyScr = pB.y - pA.y;
      const distScr = Math.hypot(dxScr, dyScr);
      // Guard against stereographic wrap-around or extreme off-screen blowups
      if (distScr >= 16 && distScr <= maxViewportDim * 1.15) {
        const plate = getOrLoadArtPlate(c.id);
        const size = plate?.size ?? 512;
        const axImg = spec.imgA[0] * size;
        const ayImg = spec.imgA[1] * size;
        const bxImg = spec.imgB[0] * size;
        const byImg = spec.imgB[1] * size;
        const dxImg = bxImg - axImg;
        const dyImg = byImg - ayImg;
        const distImg = Math.hypot(dxImg, dyImg);

        if (plate?.status === 'ready' && plate.canvas && distImg > 8) {
          const thetaScr = Math.atan2(dyScr, dxScr);
          const thetaImg = Math.atan2(dyImg, dxImg);
          const scale = (distScr / distImg) * (spec.scaleBoost ?? 1.0);

          // 3-star parity check: ensure the figure stays right-side-up in both hemispheres
          let mirrorPerp = false;
          if (pC?.visible) {
            const cxImg = spec.imgC[0] * size;
            const cyImg = spec.imgC[1] * size;
            const crossImg = dxImg * (cyImg - ayImg) - dyImg * (cxImg - axImg);
            const crossScr = dxScr * (pC.y - pA.y) - dyScr * (pC.x - pA.x);
            if (Math.abs(crossImg) > 25 && crossImg * crossScr < 0) {
              mirrorPerp = true;
            }
          }

          const baseAlpha = spec.opacity ?? 0.78;
          const alpha =
            starVisibility *
            (isSelected
              ? Math.min(0.95, baseAlpha + 0.16)
              : isHovered
              ? Math.min(0.90, baseAlpha + 0.10)
              : baseAlpha);

          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.translate(pA.x, pA.y);
          ctx.rotate(thetaScr);
          if (mirrorPerp) {
            ctx.scale(1, -1);
          }
          ctx.rotate(-thetaImg);
          ctx.scale(scale, scale);
          ctx.drawImage(plate.canvas, -axImg, -ayImg, size, size);
          ctx.restore();
          return true;
        }
      }
    }
  }

  // Keep an engraved overlay available for figures without a visible illustration.
  drawProceduralAtlasArt(ctx, c, projected, starVisibility, isSelected, isHovered, maxViewportDim);
  return true;
}

function drawProceduralAtlasArt(
  ctx: CanvasRenderingContext2D,
  c: ConstellationLineDef,
  projected: ProjectedStarPt[],
  starVisibility: number,
  isSelected: boolean,
  isHovered: boolean,
  maxViewportDim: number
): void {
  const validPts = projected.filter((p) => p.visible && p.altDeg > -4);
  if (validPts.length < 2) return;

  let cx = 0;
  let cy = 0;
  for (const p of validPts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= validPts.length;
  cy /= validPts.length;

  let maxR = 0;
  for (const p of validPts) {
    maxR = Math.max(maxR, Math.hypot(p.x - cx, p.y - cy));
  }
  if (maxR < 10 || maxR > maxViewportDim * 0.72) return;

  const boost = isSelected ? 1.35 : isHovered ? 1.15 : 1.0;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  // Ethereal star-atlas nebula wash behind the constellation
  const nebulaGrad = ctx.createRadialGradient(cx, cy, maxR * 0.08, cx, cy, maxR * 1.42);
  nebulaGrad.addColorStop(0, `rgba(96, 197, 255, ${0.15 * starVisibility * boost})`);
  nebulaGrad.addColorStop(0.55, `rgba(244, 189, 121, ${0.075 * starVisibility * boost})`);
  nebulaGrad.addColorStop(1, 'rgba(5, 7, 13, 0)');
  ctx.fillStyle = nebulaGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 1.42, 0, Math.PI * 2);
  ctx.fill();

  // Luminous golden/cosmic-blue sweeping filigree curves connecting the edges
  for (let eIdx = 0; eIdx < c.edges.length; eIdx++) {
    const [i0, i1] = c.edges[eIdx];
    const a = projected[i0];
    const b = projected[i1];
    if (!a || !b || !a.visible || !b.visible) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len < 4 || len > maxViewportDim * 0.85) continue;

    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5;
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const bow = len * (eIdx % 2 === 0 ? 0.16 : -0.14);

    // Outer cosmic-blue luminous ribbon
    ctx.strokeStyle = `rgba(96, 197, 255, ${0.34 * starVisibility * boost})`;
    ctx.lineWidth = isSelected ? 2.4 : 1.7;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx + nx * bow, my + ny * bow, b.x, b.y);
    ctx.stroke();

    // Inner antique-gold counter-curve
    ctx.strokeStyle = `rgba(244, 189, 121, ${0.30 * starVisibility * boost})`;
    ctx.lineWidth = isSelected ? 1.3 : 0.95;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx - nx * bow * 0.68, my - ny * bow * 0.68, b.x, b.y);
    ctx.stroke();
  }

  // Constellation-specific engraved celestial motif accents
  if (c.id === 'const-crux' && projected[0]?.visible && projected[1]?.visible) {
    // Southern Cross compass astrolabe halo
    ctx.strokeStyle = `rgba(244, 189, 121, ${0.28 * starVisibility * boost})`;
    ctx.lineWidth = 1.0;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (c.id === 'const-lyra' && projected[1]?.visible && projected[2]?.visible && projected[3]?.visible && projected[4]?.visible) {
    // Golden harp strings inside the Lyra parallelogram
    ctx.strokeStyle = `rgba(244, 189, 121, ${0.26 * starVisibility * boost})`;
    ctx.lineWidth = 0.8;
    for (let t = 0.25; t <= 0.75; t += 0.25) {
      const x1 = projected[1].x + (projected[4].x - projected[1].x) * t;
      const y1 = projected[1].y + (projected[4].y - projected[1].y) * t;
      const x2 = projected[2].x + (projected[3].x - projected[2].x) * t;
      const y2 = projected[2].y + (projected[3].y - projected[2].y) * t;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  } else if (c.id === 'const-taurus' && projected[0]?.visible && projected[3]?.visible && projected[4]?.visible) {
    // Sweeping celestial bull horn arcs extending smoothly beyond Elnath & Zeta Tauri
    ctx.strokeStyle = `rgba(244, 189, 121, ${0.32 * starVisibility * boost})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, maxR * 0.52, 0, Math.PI * 2);
    ctx.stroke();
  } else if (c.id === 'const-pegasus' && projected[0]?.visible && projected[1]?.visible && projected[2]?.visible && projected[3]?.visible) {
    // Great Square winged celestial crest arcs
    ctx.strokeStyle = `rgba(96, 197, 255, ${0.24 * starVisibility * boost})`;
    ctx.lineWidth = 1.0;
    for (let ring = 0.65; ring <= 1.05; ring += 0.2) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * ring, -Math.PI * 0.3, Math.PI * 0.55);
      ctx.stroke();
    }
  }

  // Four-point diamond starburst glints on each member star
  for (let i = 0; i < c.stars.length; i++) {
    const sp = projected[i];
    if (!sp?.visible || sp.altDeg < 0) continue;
    const st = c.stars[i];
    const flare = Math.max(4, Math.min(13, (3.2 - st.mag * 0.55) * 3.4));
    ctx.strokeStyle =
      st.mag < 1.5
        ? `rgba(244, 189, 121, ${0.72 * starVisibility * boost})`
        : `rgba(186, 230, 253, ${0.52 * starVisibility * boost})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(sp.x - flare, sp.y);
    ctx.lineTo(sp.x + flare, sp.y);
    ctx.moveTo(sp.x, sp.y - flare);
    ctx.lineTo(sp.x, sp.y + flare);
    ctx.stroke();
  }

  ctx.restore();
}
