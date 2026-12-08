import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(x * freq, y * freq, seed + i * 19.3);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function makeCanvasTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createBandedGasGiantTexture(
  bands: Array<[number, string]>,
  seed: number,
  anisotropy: number,
  options?: { greatRedSpot?: boolean; darkSpot?: boolean; turbulence?: number }
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  for (const [stop, color] of bands) {
    grad.addColorStop(stop, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Zonal jet-stream turbulence streaks
  const rng = mulberry32(seed);
  const turb = options?.turbulence ?? 1;
  for (let i = 0; i < Math.round(110 * turb); i++) {
    const y = rng() * h;
    const x = rng() * w;
    const len = 35 + rng() * 140;
    const thick = 1 + rng() * 3.5;
    const bright = rng() > 0.5;
    ctx.fillStyle = bright
      ? `rgba(255, 248, 232, ${(0.04 + rng() * 0.08) * turb})`
      : `rgba(52, 34, 22, ${(0.05 + rng() * 0.09) * turb})`;
    ctx.beginPath();
    ctx.ellipse(x, y, len * 0.5, thick, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle wavy shear between equatorial belts
  ctx.lineWidth = 1.4;
  for (let b = 0; b < 6; b++) {
    const y0 = h * (0.2 + b * 0.12);
    ctx.strokeStyle = b % 2 === 0 ? 'rgba(255,244,218,0.09)' : 'rgba(72,42,20,0.12)';
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const wave = Math.sin((x / w) * Math.PI * 6 + b * 1.4) * (2.2 * turb);
      if (x === 0) ctx.moveTo(x, y0 + wave);
      else ctx.lineTo(x, y0 + wave);
    }
    ctx.stroke();
  }

  if (options?.greatRedSpot) {
    const gx = w * 0.62;
    const gy = h * 0.62;
    const grsGrad = ctx.createRadialGradient(gx, gy, 2, gx, gy, 24);
    grsGrad.addColorStop(0, 'rgba(205, 84, 52, 0.92)');
    grsGrad.addColorStop(0.55, 'rgba(186, 76, 46, 0.78)');
    grsGrad.addColorStop(0.82, 'rgba(232, 164, 120, 0.45)');
    grsGrad.addColorStop(1, 'rgba(220, 170, 128, 0)');
    ctx.fillStyle = grsGrad;
    ctx.beginPath();
    ctx.ellipse(gx, gy, 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (options?.darkSpot) {
    const dx = w * 0.38;
    const dy = h * 0.58;
    const dsGrad = ctx.createRadialGradient(dx, dy, 2, dx, dy, 18);
    dsGrad.addColorStop(0, 'rgba(20, 42, 112, 0.72)');
    dsGrad.addColorStop(0.7, 'rgba(32, 64, 148, 0.32)');
    dsGrad.addColorStop(1, 'rgba(32, 64, 148, 0)');
    ctx.fillStyle = dsGrad;
    ctx.beginPath();
    ctx.ellipse(dx, dy, 18, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    // Methane companion cirrus
    ctx.fillStyle = 'rgba(226, 242, 255, 0.36)';
    ctx.beginPath();
    ctx.ellipse(dx + 6, dy - 7, 13, 2.2, -0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  return makeCanvasTexture(canvas, anisotropy, true);
}

function createRockyCraterTexture(
  baseRgb: [number, number, number],
  darkRgb: [number, number, number],
  highlightRgb: [number, number, number],
  seed: number,
  anisotropy: number,
  options?: { polarCaps?: boolean; heartFeature?: boolean; craterCount?: number }
): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let py = 0; py < h; py++) {
    const v = py / (h - 1);
    const lat = (0.5 - v) * Math.PI; // -pi/2..pi/2
    const absLat = Math.abs(lat) / (Math.PI / 2);
    for (let px = 0; px < w; px++) {
      const u = px / w;
      // Seamless longitude sampling via cylindrical projection into 2D noise
      const nx = Math.cos(u * Math.PI * 2) * 2.2 + 4.5;
      const ny = Math.sin(u * Math.PI * 2) * 2.2 + v * 4.4;
      const n1 = fbm(nx, ny, seed, 4);
      const n2 = fbm(nx * 2.4 + 9, ny * 2.4 - 3, seed + 37, 3);
      const mix = Math.max(0, Math.min(1, n1 * 0.72 + n2 * 0.28));

      let r = darkRgb[0] + (baseRgb[0] - darkRgb[0]) * mix;
      let g = darkRgb[1] + (baseRgb[1] - darkRgb[1]) * mix;
      let b = darkRgb[2] + (baseRgb[2] - darkRgb[2]) * mix;

      if (mix > 0.66) {
        const hi = (mix - 0.66) / 0.34;
        r += (highlightRgb[0] - r) * hi * 0.55;
        g += (highlightRgb[1] - g) * hi * 0.55;
        b += (highlightRgb[2] - b) * hi * 0.55;
      }

      if (options?.polarCaps && absLat > 0.84 - n2 * 0.08) {
        const cap = Math.min(1, (absLat - (0.84 - n2 * 0.08)) * 9);
        r += (240 - r) * cap;
        g += (243 - g) * cap;
        b += (248 - b) * cap;
      }

      const idx = (py * w + px) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(255, r)));
      data[idx + 1] = Math.round(Math.max(0, Math.min(255, g)));
      data[idx + 2] = Math.round(Math.max(0, Math.min(255, b)));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Pluto's bright Sputnik Planitia / Tombaugh Regio heart
  if (options?.heartFeature) {
    const grad = ctx.createRadialGradient(w * 0.54, h * 0.52, 2, w * 0.54, h * 0.52, 27);
    grad.addColorStop(0, 'rgba(244, 236, 224, 0.92)');
    grad.addColorStop(0.65, 'rgba(224, 206, 186, 0.65)');
    grad.addColorStop(1, 'rgba(196, 166, 138, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(w * 0.54, h * 0.52, 26, 17, -0.15, 0, Math.PI * 2);
    ctx.fill();
  }

  // Impact crater shading for the reference texture
  const rng = mulberry32(seed + 911);
  const count = options?.craterCount ?? 65;
  for (let i = 0; i < count; i++) {
    const cx = rng() * w;
    const cy = 7 + rng() * (h - 14);
    const rad = 1 + Math.pow(rng(), 2.2) * 8;
    ctx.fillStyle = `rgba(18, 16, 15, ${0.14 + rng() * 0.22})`;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(245, 240, 232, ${0.12 + rng() * 0.16})`;
    ctx.lineWidth = Math.max(0.35, rad * 0.12);
    ctx.beginPath();
    ctx.arc(cx - rad * 0.08, cy - rad * 0.08, rad * 0.96, 0, Math.PI * 2);
    ctx.stroke();
  }

  return makeCanvasTexture(canvas, anisotropy, true);
}

function createEarthTextures(anisotropy: number): {
  surface: THREE.CanvasTexture;
  clouds: THREE.CanvasTexture;
  night: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  // Approximate continental centers (lat, lon, rx, ry) so Earth looks immediately familiar
  const continents: Array<[number, number, number, number]> = [
    [42, -100, 32, 20], // North America
    [-16, -60, 18, 24], // South America
    [52, 18, 22, 13], // Europe
    [6, 22, 22, 26], // Africa
    [46, 86, 46, 24], // Asia
    [-25, 134, 16, 12], // Australia
    [72, -42, 13, 8], // Greenland
  ];

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(w, h);
  const rData = rImg.data;

  for (let py = 0; py < h; py++) {
    const v = py / (h - 1);
    const latDeg = 90 - v * 180;
    const absLat = Math.abs(latDeg) / 90;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const lonDeg = u * 360 - 180;
      const nx = Math.cos(u * Math.PI * 2) * 2.5 + 5;
      const ny = Math.sin(u * Math.PI * 2) * 2.5 + v * 5;
      const detail = fbm(nx, ny, 404, 4);
      const micro = fbm(nx * 2.8, ny * 2.8, 707, 3);

      let landMask = -0.34 + detail * 0.56;
      for (const [clat, clon, rx, ry] of continents) {
        let dl = lonDeg - clon;
        if (dl > 180) dl -= 360;
        if (dl < -180) dl += 360;
        const d2 = (dl / rx) ** 2 + ((latDeg - clat) / ry) ** 2;
        if (d2 < 1.8) {
          landMask += Math.exp(-d2 * 1.45) * 0.72;
        }
      }
      if (latDeg < -70) landMask += (-70 - latDeg) * 0.04;

      let r = 14;
      let g = 46;
      let b = 98;
      let roughVal = 58; // Glossy ocean specular (~0.23 roughness)

      if (absLat > 0.87 - detail * 0.06) {
        // Polar ice sheet
        r = 232;
        g = 240;
        b = 248;
        roughVal = 198;
      } else if (landMask > 0.34) {
        // Landmass biome (arid desert belt near +/-25 deg, green temperate/tropical, rocky high)
        const desert = Math.exp(-(((Math.abs(latDeg) - 24) / 14) ** 2)) * (0.4 + micro * 0.6);
        const greenR = 38 + micro * 36;
        const greenG = 86 + detail * 44;
        const greenB = 46 + micro * 22;
        const aridR = 166 + micro * 38;
        const aridG = 142 + micro * 26;
        const aridB = 98 + micro * 18;
        r = greenR + (aridR - greenR) * desert;
        g = greenG + (aridG - greenG) * desert;
        b = greenB + (aridB - greenB) * desert;
        roughVal = Math.round(212 + micro * 34); // Matte continents (~0.83..0.96 roughness)
      } else {
        // Deep & shelf ocean
        const shelf = Math.max(0, (landMask - 0.14) / 0.2);
        r = 12 + shelf * 14 + detail * 8;
        g = 42 + shelf * 46 + detail * 16;
        b = 96 + shelf * 52 + detail * 20;
      }

      const idx = (py * w + px) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(255, r)));
      data[idx + 1] = Math.round(Math.max(0, Math.min(255, g)));
      data[idx + 2] = Math.round(Math.max(0, Math.min(255, b)));
      data[idx + 3] = 255;

      rData[idx] = roughVal;
      rData[idx + 1] = roughVal;
      rData[idx + 2] = roughVal;
      rData[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Separate translucent cloud deck
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = w;
  cloudCanvas.height = h;
  const cCtx = cloudCanvas.getContext('2d')!;
  const cImg = cCtx.createImageData(w, h);
  const cData = cImg.data;
  for (let py = 0; py < h; py++) {
    const v = py / (h - 1);
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const nx = Math.cos(u * Math.PI * 2) * 3.1 + 12;
      const ny = Math.sin(u * Math.PI * 2) * 3.1 + v * 6.2;
      const c = fbm(nx, ny, 909, 4);
      const alpha = c > 0.54 ? Math.min(220, Math.round(((c - 0.54) / 0.34) * 230)) : 0;
      const idx = (py * w + px) * 4;
      cData[idx] = 245;
      cData[idx + 1] = 249;
      cData[idx + 2] = 255;
      cData[idx + 3] = alpha;
    }
  }
  cCtx.putImageData(cImg, 0, 0);

  // Procedural Earth Night-Side City Lights (warm sodium-amber urban hubs along continental coastlines)
  const nightCanvas = document.createElement('canvas');
  nightCanvas.width = w;
  nightCanvas.height = h;
  const nCtx = nightCanvas.getContext('2d')!;
  nCtx.fillStyle = '#000000';
  nCtx.fillRect(0, 0, w, h);

  const cityHubs: Array<[number, number, number, number]> = [
    // [lat, lon, spreadDeg, intensity]
    [40.7, -74.0, 11, 1.0], // US Northeast
    [34.0, -118.2, 8, 0.85], // US West Coast
    [41.8, -87.6, 10, 0.8], // US Midwest
    [51.5, 4.5, 12, 1.0], // Western Europe
    [45.5, 11.5, 10, 0.9], // Northern Italy / Central Europe
    [55.7, 37.6, 9, 0.78], // Moscow / Eastern Europe
    [30.0, 31.2, 5, 0.9], // Nile Delta
    [28.6, 77.2, 12, 0.95], // Northern India
    [19.0, 72.8, 9, 0.82], // Western India
    [31.2, 121.4, 12, 1.0], // East China
    [39.9, 116.4, 10, 0.95], // North China
    [23.1, 113.3, 8, 0.9], // Pearl River Delta
    [35.7, 139.7, 7, 1.0], // Tokyo / Honshu
    [37.5, 127.0, 5, 0.9], // Seoul
    [-23.5, -46.6, 7, 0.82], // Sao Paulo / Rio
    [-34.6, -58.4, 6, 0.7], // Buenos Aires
    [-33.8, 151.2, 6, 0.72], // SE Australia
    [1.3, 103.8, 7, 0.78], // Singapore / Java
  ];
  const nRng = mulberry32(40499);
  for (const [hLat, hLon, spread, inten] of cityHubs) {
    const cx = ((hLon + 180) / 360) * w;
    const cy = ((90 - hLat) / 180) * h;
    const radPx = (spread / 360) * w;
    const g = nCtx.createRadialGradient(cx, cy, 0.5, cx, cy, radPx);
    g.addColorStop(0, `rgba(255, 212, 138, ${0.72 * inten})`);
    g.addColorStop(0.42, `rgba(244, 174, 88, ${0.32 * inten})`);
    g.addColorStop(1, 'rgba(244, 174, 88, 0)');
    nCtx.fillStyle = g;
    nCtx.beginPath();
    nCtx.arc(cx, cy, radPx, 0, Math.PI * 2);
    nCtx.fill();

    // Fine metropolitan point clusters
    for (let k = 0; k < 22; k++) {
      const ang = nRng() * Math.PI * 2;
      const dist = Math.pow(nRng(), 0.7) * radPx * 0.9;
      const sx = cx + Math.cos(ang) * dist;
      const sy = cy + Math.sin(ang) * dist * 0.72;
      const dotR = 0.225 + nRng() * 0.55;
      nCtx.fillStyle = `rgba(255, 224, 166, ${(0.35 + nRng() * 0.55) * inten})`;
      nCtx.beginPath();
      nCtx.arc(sx, sy, dotR, 0, Math.PI * 2);
      nCtx.fill();
    }
  }

  return {
    surface: makeCanvasTexture(canvas, anisotropy, true),
    clouds: makeCanvasTexture(cloudCanvas, anisotropy, true),
    night: makeCanvasTexture(nightCanvas, anisotropy, true),
    roughness: makeCanvasTexture(roughCanvas, anisotropy, false),
  };
}

function createSunTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let py = 0; py < h; py++) {
    const v = py / (h - 1);
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const nx = Math.cos(u * Math.PI * 2) * 4.0 + 3;
      const ny = Math.sin(u * Math.PI * 2) * 4.0 + v * 8.0;
      const n = fbm(nx, ny, 108, 4);
      const fine = fbm(nx * 3.2, ny * 3.2, 211, 3);
      const gran = n * 0.65 + fine * 0.35;
      // Match the warm channel balance of the local photosphere image on slow or failed loads.
      const hot = Math.max(0, gran - 0.55);
      const r = Math.round(223 + gran * 37 + hot * 25);
      const g = Math.round(89 + gran * 96 + hot * 55);
      const b = Math.round(10 + gran * 58 + hot * 40);
      const idx = (py * w + px) * 4;
      data[idx] = Math.min(255, r);
      data[idx + 1] = Math.min(255, g);
      data[idx + 2] = Math.min(255, b);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle magnetic active regions / sunspot groups
  const rng = mulberry32(5772);
  for (let i = 0; i < 12; i++) {
    const x = rng() * w;
    const y = h * (0.28 + rng() * 0.44);
    const rad = 1 + rng() * 2;
    ctx.fillStyle = 'rgba(130, 52, 8, 0.35)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  return makeCanvasTexture(canvas, anisotropy, true);
}

export function createRingTexture(kind: 'saturn' | 'uranus', anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'saturn') {
    for (let x = 0; x < w; x++) {
      const t = x / (w - 1); // 0 = inner edge, 1 = outer edge
      let alpha = 0;
      let r = 232;
      let g = 212;
      let b = 172;

      if (t < 0.16) {
        // C Ring (faint dusky inner ring)
        alpha = (t / 0.16) * 0.24;
        r = 175;
        g = 158;
        b = 132;
      } else if (t < 0.56) {
        // B Ring (bright dense icy bands)
        const ripple = 0.85 + 0.15 * Math.sin(t * 140) * Math.cos(t * 53);
        alpha = (0.74 + 0.22 * Math.sin((t - 0.16) * Math.PI * 2.5)) * ripple;
        r = 242;
        g = 224;
        b = 184;
      } else if (t < 0.635) {
        // Cassini Division (distinct dark gap)
        alpha = 0.04;
      } else if (t < 0.94) {
        // A Ring with Encke Gap around 0.86
        const encke = Math.abs(t - 0.86) < 0.012 ? 0.08 : 1;
        const ripple = 0.88 + 0.12 * Math.sin(t * 180);
        alpha = 0.56 * encke * ripple;
        r = 224;
        g = 207;
        b = 174;
      } else {
        // Outer F Ring wisps
        alpha = Math.max(0, (1 - (t - 0.94) / 0.06) * 0.18);
      }

      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      ctx.fillRect(x, 0, 1, h);
    }
  } else {
    // Uranus faint icy rings (epsilon ring near outer edge)
    for (let x = 0; x < w; x++) {
      const t = x / (w - 1);
      const band1 = Math.exp(-(((t - 0.35) / 0.035) ** 2)) * 0.14;
      const band2 = Math.exp(-(((t - 0.62) / 0.025) ** 2)) * 0.18;
      const eps = Math.exp(-(((t - 0.86) / 0.028) ** 2)) * 0.32;
      const alpha = Math.min(0.42, band1 + band2 + eps);
      ctx.fillStyle = `rgba(176, 228, 238, ${alpha.toFixed(3)})`;
      ctx.fillRect(x, 0, 1, h);
    }
  }

  const tex = makeCanvasTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createRadialGlowTexture(
  innerColor: string,
  midColor: string,
  outerColor: string
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.28, midColor);
  grad.addColorStop(0.68, outerColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface SolarTextureAtlas {
  bodies: Record<string, THREE.CanvasTexture>;
  earthClouds: THREE.CanvasTexture;
  earthNight: THREE.CanvasTexture;
  earthRoughness: THREE.CanvasTexture;
  saturnRing: THREE.CanvasTexture;
  uranusRing: THREE.CanvasTexture;
  sunCorona: THREE.CanvasTexture;
  cometComa: THREE.CanvasTexture;
  dispose: () => void;
}

function buildSolarFallbackTextures(): Omit<SolarTextureAtlas, 'dispose'> {
  const aniso = 1;
  const earth = createEarthTextures(aniso);

  const mercury = createRockyCraterTexture([166, 159, 150], [92, 87, 82], [208, 202, 194], 101, aniso, {
    craterCount: 110,
  });
  const mars = createRockyCraterTexture([212, 106, 68], [122, 54, 34], [238, 154, 114], 404, aniso, {
    polarCaps: true,
    craterCount: 55,
  });
  const pluto = createRockyCraterTexture([196, 174, 152], [116, 78, 62], [238, 224, 210], 909, aniso, {
    heartFeature: true,
    craterCount: 40,
  });
  const ceres = createRockyCraterTexture([154, 150, 144], [94, 90, 86], [218, 216, 214], 1001, aniso, {
    craterCount: 85,
  });
  const vesta = createRockyCraterTexture([178, 172, 162], [108, 102, 95], [220, 216, 208], 1002, aniso, {
    craterCount: 75,
  });
  const pallas = createRockyCraterTexture([148, 152, 158], [88, 92, 98], [192, 198, 206], 1003, aniso, {
    craterCount: 70,
  });
  const eris = createRockyCraterTexture([218, 222, 228], [150, 156, 168], [246, 248, 252], 1004, aniso, {
    craterCount: 35,
  });
  const moon = createRockyCraterTexture([188, 188, 192], [108, 110, 118], [226, 228, 232], 1101, aniso, {
    craterCount: 95,
  });
  const halley = createRockyCraterTexture([102, 106, 114], [48, 52, 58], [164, 172, 184], 1201, aniso, {
    craterCount: 40,
  });
  const neowise = createRockyCraterTexture([144, 140, 134], [74, 70, 66], [210, 204, 194], 1202, aniso, {
    craterCount: 35,
  });
  const oumuamua = createRockyCraterTexture([168, 92, 74], [96, 48, 38], [212, 138, 116], 1203, aniso, {
    craterCount: 25,
  });

  const bodies: Record<string, THREE.CanvasTexture> = {
    sun: createSunTexture(aniso),
    mercury: mercury,
    venus: createBandedGasGiantTexture(
      [
        [0, '#D7BE88'],
        [0.24, '#EAD29B'],
        [0.5, '#F5E2B6'],
        [0.76, '#E4C88D'],
        [1, '#CEB279'],
      ],
      202,
      aniso,
      { turbulence: 0.75 }
    ),
    earth: earth.surface,
    mars: mars,
    jupiter: createBandedGasGiantTexture(
      [
        [0, '#8D7E6E'],
        [0.14, '#C8B294'],
        [0.24, '#B07B52'],
        [0.34, '#E8DAC4'],
        [0.43, '#A76A43'],
        [0.52, '#EFE4D2'],
        [0.62, '#BA7648'],
        [0.74, '#DFCEB4'],
        [0.86, '#A6886C'],
        [1, '#7D7268'],
      ],
      505,
      aniso,
      { greatRedSpot: true, turbulence: 1.2 }
    ),
    saturn: createBandedGasGiantTexture(
      [
        [0, '#A89B7A'],
        [0.18, '#D7C598'],
        [0.35, '#ECDCA8'],
        [0.5, '#F2E5BC'],
        [0.66, '#E1CD96'],
        [0.84, '#C7B484'],
        [1, '#9E9274'],
      ],
      606,
      aniso,
      { turbulence: 0.55 }
    ),
    uranus: createBandedGasGiantTexture(
      [
        [0, '#A8E2E8'],
        [0.25, '#8AD2DB'],
        [0.5, '#7BC9D4'],
        [0.75, '#89D3DC'],
        [1, '#A4DFE6'],
      ],
      707,
      aniso,
      { turbulence: 0.2 }
    ),
    neptune: createBandedGasGiantTexture(
      [
        [0, '#3C62C8'],
        [0.22, '#4C74DF'],
        [0.48, '#5B84EB'],
        [0.72, '#3F65CF'],
        [1, '#2D4EA8'],
      ],
      808,
      aniso,
      { darkSpot: true, turbulence: 0.65 }
    ),
    pluto: pluto,
    ceres: ceres,
    vesta: vesta,
    pallas: pallas,
    eris: eris,
    moon: moon,
    halley: halley,
    neowise: neowise,
    oumuamua: oumuamua,
  };

  const saturnRing = createRingTexture('saturn', aniso);
  const uranusRing = createRingTexture('uranus', aniso);
  const sunCorona = createRadialGlowTexture(
    'rgba(255, 252, 235, 0.95)',
    'rgba(255, 196, 86, 0.42)',
    'rgba(245, 128, 28, 0.08)'
  );
  const cometComa = createRadialGlowTexture(
    'rgba(224, 248, 255, 0.92)',
    'rgba(116, 214, 255, 0.36)',
    'rgba(56, 189, 248, 0.04)'
  );

  return {
    bodies,
    earthClouds: earth.clouds,
    earthNight: earth.night,
    earthRoughness: earth.roughness,
    saturnRing,
    uranusRing,
    sunCorona,
    cometComa,
  };
}

let solarFallbackTextures: Omit<SolarTextureAtlas, 'dispose'> | undefined;

export function createSolarTextureAtlas(maxAnisotropy: number): SolarTextureAtlas {
  const source = solarFallbackTextures ??= buildSolarFallbackTextures();
  const anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  const sceneTextures: THREE.CanvasTexture[] = [];
  const clone = (original: THREE.CanvasTexture) => {
    // Canvas pixels are immutable and shared. Each scene owns its GPU textures.
    const texture = original.clone();
    texture.anisotropy = anisotropy;
    sceneTextures.push(texture);
    return texture;
  };

  return {
    bodies: Object.fromEntries(Object.entries(source.bodies).map(([id, texture]) => [id, clone(texture)])),
    earthClouds: clone(source.earthClouds),
    earthNight: clone(source.earthNight),
    earthRoughness: clone(source.earthRoughness),
    saturnRing: clone(source.saturnRing),
    uranusRing: clone(source.uranusRing),
    sunCorona: clone(source.sunCorona),
    cometComa: clone(source.cometComa),
    dispose: () => sceneTextures.forEach((texture) => texture.dispose()),
  };
}
