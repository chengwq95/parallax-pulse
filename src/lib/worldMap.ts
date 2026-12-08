import { clamp } from './astronomy';

export type MapProvider = 'esri' | 'esriStreet';
export type MapStyleMode = 'auto' | 'satellite' | 'street';

export function mercatorYNorm(latDeg: number): number {
  const lat = clamp(latDeg, -85.05112878, 85.05112878) * Math.PI / 180;
  return (1 - Math.asinh(Math.tan(lat)) / Math.PI) / 2;
}

export const MAP_PROVIDERS: Record<
  MapProvider,
  {
    url: (z: number, x: number, y: number) => string;
    maxZ: number;
  }
> = {
  esri: {
    url: (z, x, y) =>
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}?blankTile=false`,
    maxZ: 19,
  },
  esriStreet: {
    url: (z, x, y) =>
      `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}?blankTile=false`,
    maxZ: 18,
  },
};

const ALTERNATE_PROVIDER: Record<MapProvider, MapProvider> = { esri: 'esriStreet', esriStreet: 'esri' };
const TILE_SAMPLE_SIZE = 32;
const MAX_PARENT_DEPTH = 6;

interface TileRecord {
  img: HTMLImageElement | null;
  loading: boolean;
  unavailable: boolean;
  lowDetail: boolean;
}

export function isEsriPlaceholderTile({ data, width, height }: Pick<ImageData, 'data' | 'width' | 'height'>): boolean {
  // The Esri placeholder is a light gray field with two centered lines of white text.
  const gray = data[0];
  if (gray < 150 || gray > 230 || Math.abs(data[1] - gray) > 6 || Math.abs(data[2] - gray) > 6) return false;

  let background = 0;
  let upperText = 0;
  let lowerText = 0;
  let outsideText = 0;
  for (let y = 0; y < height; y++) {
    const row = (y + 0.5) / height;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const darkest = Math.min(data[i], data[i + 1], data[i + 2]);
      const lightest = Math.max(data[i], data[i + 1], data[i + 2]);
      if (darkest >= gray - 7 && lightest <= gray + 7) background++;
      if (darkest < gray + 18) continue;

      const column = (x + 0.5) / width;
      if (column < 0.19 || column > 0.81 || row < 0.37 || row > 0.61) outsideText++;
      else if (row < 0.49) upperText++;
      else lowerText++;
    }
  }

  const count = width * height;
  return background >= count * 0.9 && upperText >= count * 0.004 && lowerText >= count * 0.004
    && outsideText <= (upperText + lowerText) * 0.1;
}

// Simplified real landmass polygons [lon, lat] for instant offline/pre-load Earth sphere fallback
const LAND_POLYGONS: Array<Array<[number, number]>> = [
  // North America
  [
    [-168, 66], [-152, 70], [-128, 70], [-108, 69], [-88, 68], [-78, 62],
    [-64, 60], [-55, 52], [-64, 44], [-75, 36], [-81, 25], [-84, 30],
    [-97, 26], [-96, 18], [-88, 15], [-83, 10], [-78, 8], [-86, 12],
    [-105, 20], [-112, 29], [-118, 34], [-124, 42], [-125, 49], [-136, 58],
    [-150, 60], [-164, 56],
  ],
  // Greenland
  [
    [-44, 60], [-52, 66], [-58, 76], [-42, 82], [-22, 80], [-18, 72], [-34, 64],
  ],
  // South America
  [
    [-78, 9], [-72, 11], [-62, 10], [-50, 1], [-35, -6], [-39, -15],
    [-42, -23], [-53, -34], [-65, -42], [-68, -54], [-74, -50], [-72, -35],
    [-71, -18], [-81, -5], [-79, 2],
  ],
  // Europe
  [
    [-9, 37], [-9, 43], [-2, 44], [-4, 48], [2, 51], [8, 54], [10, 58],
    [18, 60], [20, 66], [28, 71], [42, 68], [58, 68], [60, 56], [46, 48],
    [38, 45], [28, 41], [23, 37], [16, 40], [12, 45], [5, 43], [-5, 36],
  ],
  // UK & Ireland
  [[-6, 50], [-5, 58], [1, 58], [2, 51]],
  // Africa
  [
    [-17, 15], [-13, 28], [-6, 36], [10, 37], [12, 33], [24, 32], [33, 31],
    [43, 12], [51, 11], [42, -2], [40, -15], [33, -26], [20, -35], [15, -26],
    [12, -12], [9, 4], [-7, 5], [-16, 11],
  ],
  // Madagascar
  [[44, -25], [49, -13], [50, -16], [47, -25]],
  // Asia
  [
    [28, 41], [42, 42], [48, 30], [56, 25], [60, 22], [68, 24], [73, 16],
    [77, 8], [82, 16], [88, 22], [95, 16], [100, 13], [103, 2], [105, 10],
    [109, 14], [108, 21], [116, 23], [122, 31], [120, 39], [129, 36],
    [131, 43], [141, 52], [140, 58], [160, 60], [174, 66], [160, 70],
    [130, 72], [100, 76], [74, 72], [60, 68], [58, 56], [46, 48], [38, 45],
  ],
  // Japan
  [[130, 31], [136, 35], [141, 40], [145, 44], [141, 43], [137, 37], [131, 33]],
  // Indonesia / Borneo / Sumatra
  [[96, 5], [105, -6], [115, -8], [117, 4], [110, 2], [101, -2]],
  // Australia
  [
    [114, -22], [122, -17], [131, -12], [137, -12], [142, -11], [146, -18],
    [153, -27], [150, -37], [141, -38], [135, -34], [124, -34], [115, -34],
    [113, -26],
  ],
  // New Zealand
  [[167, -46], [174, -41], [178, -37], [173, -35], [171, -43]],
  // Antarctica
  [
    [-180, -72], [-120, -73], [-60, -64], [0, -70], [60, -68], [120, -67],
    [180, -72], [180, -90], [-180, -90],
  ],
];

export interface GlobeTextureBuffer {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  isMercator: boolean;
  isLiveSatellite: boolean;
}

export class WorldMapStore {
  private tileCache = new Map<string, TileRecord>();
  private tileQueue: Array<{ provider: MapProvider; z: number; x: number; y: number; key: string }> = [];
  private inflight = 0;
  private inspectCanvas: HTMLCanvasElement;
  private inspectCtx: CanvasRenderingContext2D | null;
  private onChange: () => void;
  private viewportLevel = '';
  private highestLoadedZoom: Record<MapProvider, number> = { esri: 0, esriStreet: 0 };

  public networkErrors = 0;
  public usedHighZoomFallback = false;
  public streetCenterLowDetail = false;
  public globeTex: GlobeTextureBuffer;

  private worldCanvas: HTMLCanvasElement;
  private worldCtx: CanvasRenderingContext2D | null;
  private worldTilesLoaded = 0;
  private worldMosaicStarted = false;
  private overviewCanvas: HTMLCanvasElement;
  private overviewStarted = false;

  constructor(onChange: () => void) {
    this.onChange = onChange;
    this.inspectCanvas = document.createElement('canvas');
    this.inspectCanvas.width = TILE_SAMPLE_SIZE;
    this.inspectCanvas.height = TILE_SAMPLE_SIZE;
    this.inspectCtx = this.inspectCanvas.getContext('2d', { willReadFrequently: true });

    this.worldCanvas = document.createElement('canvas');
    this.worldCanvas.width = 1024;
    this.worldCanvas.height = 1024;
    this.worldCtx = this.worldCanvas.getContext('2d', { willReadFrequently: true });

    this.overviewCanvas = document.createElement('canvas');
    this.globeTex = this.buildFallbackGlobeTexture();
  }

  private buildFallbackGlobeTexture(): GlobeTextureBuffer {
    const w = 512;
    const h = 512;
    const c = this.overviewCanvas;
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) {
      return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h, isMercator: true, isLiveSatellite: false };
    }

    // Deep archival ocean gradient
    const ocean = ctx.createLinearGradient(0, 0, 0, h);
    ocean.addColorStop(0, '#1C3042');
    ocean.addColorStop(0.18, '#17324A');
    ocean.addColorStop(0.5, '#13304A');
    ocean.addColorStop(0.82, '#17324A');
    ocean.addColorStop(1, '#263847');
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, w, h);

    // Subtle bathymetry bands
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 0; y < h; y += 24) {
      ctx.fillRect(0, y, w, 1);
    }

    // Continents
    ctx.fillStyle = '#4B6353';
    ctx.strokeStyle = '#6C806A';
    ctx.lineWidth = 1.2;
    for (const poly of LAND_POLYGONS) {
      ctx.beginPath();
      poly.forEach(([lon, lat], idx) => {
        const px = ((lon + 180) / 360) * w;
        const py = mercatorYNorm(lat) * h;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Warm arid belt subtly tinted
    const desert = ctx.createRadialGradient(w * 0.56, h * 0.38, 10, w * 0.56, h * 0.38, w * 0.14);
    desert.addColorStop(0, 'rgba(176, 152, 108, 0.45)');
    desert.addColorStop(1, 'rgba(176, 152, 108, 0)');
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = desert;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';

    const imgData = ctx.getImageData(0, 0, w, h);
    return {
      data: imgData.data,
      width: w,
      height: h,
      isMercator: true,
      isLiveSatellite: false,
    };
  }

  public prepareOverview(needsGlobeMosaic: boolean): void {
    if (!this.overviewStarted) {
      this.overviewStarted = true;
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => {
        const ctx = this.overviewCanvas.getContext('2d');
        if (!ctx) return;
        const { naturalWidth: width, naturalHeight: height } = image;
        this.overviewCanvas.width = width;
        this.overviewCanvas.height = height;
        ctx.drawImage(image, 0, 0);
        if (!this.globeTex.isLiveSatellite) {
          this.globeTex = {
            data: ctx.getImageData(0, 0, width, height).data,
            width,
            height,
            isMercator: true,
            isLiveSatellite: false,
          };
        }
        this.onChange();
      };
      image.src = '/textures/maps/earth-mercator.jpg';
    }
    if (needsGlobeMosaic) this.loadEsriWorldMosaic();
  }

  private loadEsriWorldMosaic(): void {
    if (this.worldMosaicStarted || !this.worldCtx) return;
    this.worldMosaicStarted = true;
    const z = 2; // 4x4 = 16 tiles -> 1024x1024 Mercator world
    const n = 1 << z;
    this.worldCtx.fillStyle = '#13283C';
    this.worldCtx.fillRect(0, 0, 1024, 1024);

    for (let ty = 0; ty < n; ty++) {
      for (let tx = 0; tx < n; tx++) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          if (!this.worldCtx || this.inspectTile(img, 'esri', z).unavailable) return;
          try {
            this.worldCtx.drawImage(img, tx * 256, ty * 256, 256, 256);
            this.worldTilesLoaded++;
            if (this.worldTilesLoaded === 16) {
              const pixels = this.worldCtx.getImageData(0, 0, 1024, 1024);
              this.globeTex = {
                data: pixels.data,
                width: 1024,
                height: 1024,
                isMercator: true,
                isLiveSatellite: true,
              };
              this.onChange();
            }
          } catch {
            // CORS tainted or unavailable; keep built-in archival Earth raster
          }
        };
        img.src = MAP_PROVIDERS.esri.url(z, tx, ty);
      }
    }
  }

  private keyFor(provider: MapProvider, z: number, x: number, y: number): string {
    return `${provider}:${z}/${x}/${y}`;
  }

  public prioritizeZoom(provider: MapProvider, z: number, allowAlternateProvider: boolean): void {
    const level = `${provider}:${z}:${allowAlternateProvider}`;
    if (level === this.viewportLevel) return;
    this.viewportLevel = level;
    this.tileQueue = this.tileQueue.filter((tile) => {
      if ((tile.provider === provider || allowAlternateProvider) && tile.z >= z - 2 && tile.z <= z) return true;
      this.tileCache.delete(tile.key);
      return false;
    });
  }

  private inspectTile(img: HTMLImageElement, provider: MapProvider, z: number): {
    unavailable: boolean;
    lowDetail: boolean;
  } {
    if (!this.inspectCtx) return { unavailable: false, lowDetail: false };
    try {
      const size = TILE_SAMPLE_SIZE;
      this.inspectCtx.clearRect(0, 0, size, size);
      this.inspectCtx.drawImage(img, 0, 0, size, size);
      const sample = this.inspectCtx.getImageData(0, 0, size, size);
      if (isEsriPlaceholderTile(sample)) return { unavailable: true, lowDetail: false };
      if (provider !== 'esriStreet' || z < 15) return { unavailable: false, lowDetail: false };

      let sum = 0;
      let sum2 = 0;
      const count = size * size;
      for (let i = 0; i < sample.data.length; i += 4) {
        const lightness = (sample.data[i] + sample.data[i + 1] + sample.data[i + 2]) / 3;
        sum += lightness;
        sum2 += lightness * lightness;
      }
      const mean = sum / count;
      const variance = Math.max(0, sum2 / count - mean * mean);
      // A valid Esri street tile can lack road detail in rural areas or over water.
      return { unavailable: false, lowDetail: variance < 45 };
    } catch {
      return { unavailable: false, lowDetail: false };
    }
  }

  public requestVisibleTile(
    provider: MapProvider, z: number, x: number, y: number, allowAlternateProvider: boolean, needsOverview: boolean,
  ): void {
    const n = 1 << z;
    if (y < 0 || y >= n) return;
    const xx = ((x % n) + n) % n;
    if (needsOverview && z > 3) this.requestTile(provider, z - 2, xx >> 2, y >> 2);
    this.requestTile(provider, z, xx, y);
    if (!this.tileCache.get(this.keyFor(provider, z, xx, y))?.unavailable) return;

    if (allowAlternateProvider) this.requestBestFallback(ALTERNATE_PROVIDER[provider], z, xx, y, 0);
    this.requestBestFallback(provider, z, xx, y, 1);
  }

  private requestBestFallback(provider: MapProvider, z: number, x: number, y: number, minimumDepth: number): void {
    const start = Math.max(minimumDepth, z - MAP_PROVIDERS[provider].maxZ);
    for (let depth = start; depth <= Math.min(z - 2, MAX_PARENT_DEPTH); depth++) {
      const level = z - depth;
      const parentX = x >> depth;
      const parentY = y >> depth;
      if (this.tileCache.get(this.keyFor(provider, level, parentX, parentY))?.unavailable) continue;
      this.requestTile(provider, level, parentX, parentY);
      break;
    }
  }

  private requestTile(provider: MapProvider, z: number, x: number, y: number): void {
    const key = this.keyFor(provider, z, x, y);
    if (this.tileCache.has(key)) return;

    if (this.tileCache.size > 480) {
      const iter = this.tileCache.keys();
      for (let i = 0; i < 120; i++) {
        const old = iter.next().value;
        if (!old) break;
        this.tileCache.delete(old);
      }
    }

    this.tileCache.set(key, { img: null, loading: false, unavailable: false, lowDetail: false });
    this.tileQueue.push({ provider, z, x, y, key });
    this.pump();
  }

  private pump(): void {
    while (this.inflight < 6 && this.tileQueue.length > 0) {
      const item = this.tileQueue.shift()!;
      const rec = this.tileCache.get(item.key);
      if (!rec || rec.img || rec.loading) continue;
      rec.loading = true;
      this.inflight++;

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        this.inflight--;
        rec.loading = false;
        this.networkErrors = Math.max(0, this.networkErrors - 1);
        const { unavailable, lowDetail } = this.inspectTile(img, item.provider, item.z);
        rec.unavailable = unavailable;
        rec.lowDetail = lowDetail;
        if (unavailable) {
          this.usedHighZoomFallback = true;
        } else {
          rec.img = img;
          this.highestLoadedZoom[item.provider] = Math.max(this.highestLoadedZoom[item.provider], item.z);
        }
        this.onChange();
        this.pump();
      };
      img.onerror = () => {
        this.inflight--;
        rec.loading = false;
        rec.unavailable = true;
        this.networkErrors++;
        this.onChange();
        this.pump();
      };
      img.src = MAP_PROVIDERS[item.provider].url(item.z, item.x, item.y);
    }
  }

  public isTileLowDetail(provider: MapProvider, z: number, x: number, y: number): boolean {
    const n = 1 << z;
    if (y < 0 || y >= n) return false;
    const xx = ((x % n) + n) % n;
    const rec = this.tileCache.get(this.keyFor(provider, z, xx, y));
    return !!(rec && rec.lowDetail);
  }

  public drawTile(
    ctx: CanvasRenderingContext2D,
    provider: MapProvider,
    z: number,
    x: number,
    y: number,
    dx: number,
    dy: number,
    size: number,
    allowAlternateProvider: boolean
  ): 'detail' | 'cached' | 'overview' {
    const n = 1 << z;
    if (y < 0 || y >= n) return 'overview';
    const xx = ((x % n) + n) % n;
    const exact = this.tileCache.get(this.keyFor(provider, z, xx, y))?.img;
    if (exact) {
      ctx.drawImage(exact, dx, dy, size, size);
      return 'detail';
    }

    const providers: MapProvider[] = allowAlternateProvider ? [provider, ALTERNATE_PROVIDER[provider]] : [provider];
    const overview = this.worldTilesLoaded === 16 ? this.worldCanvas : this.overviewCanvas;
    const sub = overview.width / n;
    ctx.drawImage(overview, xx * sub, y * sub, sub, sub, dx, dy, size, size);

    let hasCachedDetail = false;
    // Crop a geographically matching tile at the same or a coarser level.
    for (let depth = 0; depth <= Math.min(z - 2, MAX_PARENT_DEPTH); depth++) {
      const divisor = 1 << depth;
      const parentX = xx >> depth;
      const parentY = y >> depth;
      const parent = providers
        .map((source) => this.tileCache.get(this.keyFor(source, z - depth, parentX, parentY))?.img)
        .find(Boolean);
      if (!parent) continue;
      const sourceWidth = parent.naturalWidth / divisor;
      const sourceHeight = parent.naturalHeight / divisor;
      ctx.drawImage(parent, (xx % divisor) * sourceWidth, (y % divisor) * sourceHeight,
        sourceWidth, sourceHeight, dx, dy, size, size);
      hasCachedDetail = true;
      break;
    }

    // A zoom-out can still show the finer tiles already on screen.
    const highestZoom = Math.max(...providers.map((source) => this.highestLoadedZoom[source]));
    for (let depth = 1; depth <= Math.min(highestZoom - z, 3); depth++) {
      const count = 1 << depth;
      const childSize = size / count;
      for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
          for (const source of providers) {
            const child = this.tileCache.get(this.keyFor(source, z + depth, xx * count + col, y * count + row))?.img;
            if (!child) continue;
            ctx.drawImage(child, dx + col * childSize, dy + row * childSize, childSize, childSize);
            hasCachedDetail = true;
            break;
          }
        }
      }
    }
    return hasCachedDetail ? 'cached' : 'overview';
  }

  public resolveProvider(altitudeKm: number, mode: MapStyleMode): MapProvider {
    if (mode === 'satellite') return 'esri';
    if (mode === 'street') return 'esriStreet';
    // Auto mode: use street map at street scale unless the street tiles at center have no road detail
    if (altitudeKm < 0.42 && !this.streetCenterLowDetail) return 'esriStreet';
    return 'esri';
  }

  public get isOffline(): boolean {
    return this.networkErrors >= 8;
  }

  public resetBlankWarning(): void {
    this.usedHighZoomFallback = false;
    this.streetCenterLowDetail = false;
  }

  public clampZoom(provider: MapProvider, z: number): number {
    return clamp(z, 2, MAP_PROVIDERS[provider].maxZ);
  }
}
