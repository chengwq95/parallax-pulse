import * as THREE from 'three';
import sunPreviewUrl from '../assets/textures/sun-photosphere-preview.jpg?inline';

/**
 * Authentic Observation-Based Planetary Texture Asset Pipeline
 *
 * All 2K, 4K, and 8K maps are hosted locally under /textures/planets/ to guarantee
 * zero external runtime network failures, zero CORS blocks, and verified projection
 * (Equirectangular Plate Carrée, prime meridian centered).
 *
 * Data Attribution & Provenance:
 * - Earth Day (2K / 8K): NASA Visible Earth / Blue Marble Next Generation (Public Domain)
 * - Earth Normal & Ocean Specular (2K): NASA SRTM / Bathymetry + Three.js planetary kit (Public Domain)
 * - Earth Clouds (2K): NASA Visible Earth Global Cloud Mosaic (Historical Reference, non-live)
 * - Earth Night Lights (2K): NASA Earth Observatory VIIRS Black Marble (Public Domain)
 * - Moon Albedo (2K / 4K from 8K) & Elevation (1K): NASA LRO WAC / LOLA CGI Moon Kit (Public Domain)
 * - Mercury Albedo (2K / 4K from 8K) & Elevation (1K): NASA MESSENGER MDIS / MLA (Public Domain)
 * - Venus Cloud Deck (2K): NASA Mariner 10 / JAXA Akatsuki UV-calibrated visible reference (CC-BY 4.0)
 * - Venus Radar Surface (2K): NASA Magellan SAR Global Mosaic (Public Domain; Radar Mode only)
 * - Mars Albedo (2K / 4K from 8K) & Elevation (1K): NASA Viking / MGS / MOLA (Public Domain)
 * - Jupiter (2K / 4K): NASA Cassini / Juno Cylindrical Mosaic (CC-BY 4.0 / Solar System Scope)
 * - Saturn (2K / 4K) & Rings (2K RGBA): NASA Cassini ISS / Radial Optical Depth (CC-BY 4.0)
 * - Uranus (2K) & Neptune (2K): NASA Voyager 2 (Neptune calibrated in shader to Irwin et al. 2024 natural colour)
 * - Pluto (1K) & Relief (1K): Historical HST / New Horizons albedo reference
 */

export interface PlanetaryAssetProvenance {
  bodyId: string;
  baseRes: string;
  hdRes: string | null;
  missionEn: string;
  missionZh: string;
  mapsAvailable: string[];
  notesEn: string;
  notesZh: string;
}

export const PLANETARY_ASSET_PROVENANCE: Record<string, PlanetaryAssetProvenance> = {
  sun: {
    bodyId: 'sun',
    baseRes: '2048×1024',
    hdRes: null,
    missionEn: 'SDO/HMI Photosphere + Multi-Wavelength Synthesis',
    missionZh: 'SDO/HMI 光球实测基础 + 多波段物理合成',
    mapsAvailable: ['Photosphere 2K', 'Eddington Limb Darkening', 'H-α / 304Å / 171Å Shaders'],
    notesEn: 'Granulation convection & multi-wavelength filters are physically parameterized; active regions are non-live.',
    notesZh: '米粒对流与多波段滤镜基于物理参数模拟，非实时太阳活动影像。',
  },
  mercury: {
    bodyId: 'mercury',
    baseRes: '2048×1024',
    hdRes: '4096×2048',
    missionEn: 'NASA MESSENGER MDIS / MLA Global Mosaic',
    missionZh: 'NASA 信使号 (MESSENGER) 全球镶嵌图',
    mapsAvailable: ['Albedo 2K/4K', 'Elevation 1K', 'Sobel Normal Map', 'Regolith BRDF'],
    notesEn: 'Airless silicate regolith shaded with Lommel-Seeliger / Oren-Nayar backscatter; zero atmosphere.',
    notesZh: '无大气硅酸盐风化层，采用 Lommel-Seeliger / Oren-Nayar 反向散射，无大气光晕。',
  },
  venus: {
    bodyId: 'venus',
    baseRes: '2048×1024',
    hdRes: null,
    missionEn: 'Mariner 10 / Akatsuki Clouds · Magellan SAR Radar (Toggle)',
    missionZh: '水手10号 / 拂晓号云层 · 麦哲伦号合成孔径雷达（可切换）',
    mapsAvailable: ['Visible Cloud Deck 2K', 'Magellan SAR Radar 2K', 'Rayleigh/Mie Sulfuric Haze'],
    notesEn: 'Ordinary visible mode renders opaque cream H₂SO₄ clouds; toggle Radar Surface for Magellan SAR topography.',
    notesZh: '可见光模式仅呈现致密淡奶油色硫酸云层；开启雷达模式可观测麦哲伦号穿透云层的地表。',
  },
  earth: {
    bodyId: 'earth',
    baseRes: '2048×1024',
    hdRes: '8192×4096',
    missionEn: 'NASA Blue Marble · SRTM Normal · VIIRS Black Marble · Visible Earth',
    missionZh: 'NASA 蓝色弹珠 · SRTM 法线 · VIIRS 夜间灯光 · Visible Earth 云层',
    mapsAvailable: ['Day Albedo 2K/8K', 'Normal 2K', 'Ocean Specular 2K', 'Clouds 2K (Historical)', 'Night Lights 2K'],
    notesEn: 'Cloud map is a historical NASA Visible Earth composite with simulated zonal drift (not live satellite feed).',
    notesZh: '云层为 NASA Visible Earth 历史复合影像配合模拟纬向漂移（非实时气象卫星云图）。',
  },
  moon: {
    bodyId: 'moon',
    baseRes: '2048×1024',
    hdRes: '4096×2048',
    missionEn: 'NASA LRO WAC / LOLA CGI Moon Kit',
    missionZh: 'NASA 月球勘测轨道器 (LRO) / LOLA 地形套件',
    mapsAvailable: ['Albedo 2K/4K', 'LOLA Elevation 1K', 'Sobel Normal Map', 'Lunar Regolith BRDF'],
    notesEn: 'Airless regolith opposition-surge photometry; zero atmospheric shell; real Earth eclipse umbra support.',
    notesZh: '无大气月壤冲日效应光度模型，无大气外壳，支持真实地球本影/半影月食。',
  },
  mars: {
    bodyId: 'mars',
    baseRes: '2048×1024',
    hdRes: '4096×2048',
    missionEn: 'NASA Viking / Mars Global Surveyor (MGS) / MOLA',
    missionZh: 'NASA 海盗号 / 火星全球勘测者 / MOLA 激光高程',
    mapsAvailable: ['Albedo 2K/4K', 'MOLA Elevation 1K', 'Sobel Normal Map', 'Thin Dusty Atmosphere'],
    notesEn: 'Features authentic Valles Marineris, Olympus Mons, Tharsis, and polar caps with tenuous CO₂ dust Mie haze.',
    notesZh: '包含水手号峡谷、奥林匹斯山与极地冰盖，搭配稀薄二氧化碳尘埃米氏散射薄雾。',
  },
  jupiter: {
    bodyId: 'jupiter',
    baseRes: '2048×1024',
    hdRes: '4096×2048',
    missionEn: 'NASA Cassini / Juno Cylindrical Mosaic',
    missionZh: 'NASA 卡西尼号 / 朱诺号圆柱投影镶嵌图',
    mapsAvailable: ['Cloud Albedo 2K/4K', 'Minnaert Limb Scattering', 'Galilean Moon Eclipse Shadows'],
    notesEn: 'Cloud bands & Great Red Spot from Cassini/Juno imagery; subtle differential zonal flow is simulated.',
    notesZh: '条带与大红斑源自卡西尼/朱诺号实拍；微弱的较差纬向云流为模拟动画。',
  },
  saturn: {
    bodyId: 'saturn',
    baseRes: '2048×1024',
    hdRes: '4096×2048',
    missionEn: 'NASA Cassini ISS Albedo & Radial Ring Optical Depth',
    missionZh: 'NASA 卡西尼号云层与光环径向光学厚度数据',
    mapsAvailable: ['Cloud Albedo 2K/4K', 'Ring Optical Depth 2K RGBA', 'Ring-on-Planet & Planet-on-Ring Shadows'],
    notesEn: 'Analytical C/B/Cassini/A/Encke ring shadows cast onto oblate cloud tops plus forward/backscattering.',
    notesZh: '精确解析投影 C/B/卡西尼缝/A/恩克缝环影至扁球云顶，并含前/后向散射相函数。',
  },
  uranus: {
    bodyId: 'uranus',
    baseRes: '2048×1024',
    hdRes: null,
    missionEn: 'NASA Voyager 2 Natural Cyan-Green Reference',
    missionZh: 'NASA 旅行者2号自然青绿色实测参考',
    mapsAvailable: ['Albedo 2K', 'Oblate 0.977 Geometry', 'Faint Epsilon Ring System'],
    notesEn: 'Authentic 97.77° axial obliquity, subtle methane haze limb, and tenuous narrow icy rings.',
    notesZh: '真实 97.77° 极端自转倾角、柔和甲烷薄雾临边与微弱窄冰环。',
  },
  neptune: {
    bodyId: 'neptune',
    baseRes: '2048×1024',
    hdRes: null,
    missionEn: 'Voyager 2 + Irwin et al. (2024, MNRAS) Natural Colour Calibration',
    missionZh: '旅行者2号 + Irwin 等 (2024) 真实自然色校准',
    mapsAvailable: ['Albedo 2K', 'Natural-Colour Calibrated Shader', 'Methane Cirrus Haze'],
    notesEn: 'Scientific mode recalibrates contrast-stretched Voyager blue toward authentic pale greenish-blue.',
    notesZh: '科学模式将早期高反差深蓝校准为 2024 年最新确认的淡青蓝色真实反射色。',
  },
  pluto: {
    bodyId: 'pluto',
    baseRes: '1000×500',
    hdRes: null,
    missionEn: 'NASA Albedo & Elevation Reference',
    missionZh: 'NASA 冥王星反照率与地形参考',
    mapsAvailable: ['Albedo 1K', 'Elevation 1K', 'Sobel Normal Map'],
    notesEn: 'Tenuous nitrogen frost highlands and dark tholin basins.',
    notesZh: '氮冰平原与暗色托林盆地地貌参考。',
  },
};

interface TextureUrlSpec {
  base2k: string;
  preview?: string;
  hd?: string;
  isColor: boolean;
}

type AlbedoTier = 'preview' | '2k' | 'hd';

const BODY_ALBEDO_URLS: Record<string, TextureUrlSpec> = {
  sun: { base2k: '/textures/planets/sun_2k.jpg', preview: sunPreviewUrl, isColor: true },
  mercury: { base2k: '/textures/planets/mercury_2k.jpg', hd: '/textures/planets/hd/mercury_4k.jpg', isColor: true },
  venus: { base2k: '/textures/planets/venus_atmo_2k.jpg', isColor: true },
  venus_radar: { base2k: '/textures/planets/venus_radar_2k.jpg', isColor: true },
  earth: { base2k: '/textures/planets/earth_day_2k.jpg', hd: '/textures/planets/hd/earth_day_8k.jpg', isColor: true },
  earth_normal: { base2k: '/textures/planets/earth_normal_2k.jpg', isColor: false },
  earth_specular: { base2k: '/textures/planets/earth_specular_2k.jpg', isColor: false },
  earth_clouds: { base2k: '/textures/planets/earth_clouds_2k.jpg', isColor: true },
  earth_night: { base2k: '/textures/planets/earth_night_2k.jpg', isColor: true },
  moon: { base2k: '/textures/planets/moon_2k.jpg', hd: '/textures/planets/hd/moon_4k.jpg', isColor: true },
  mars: { base2k: '/textures/planets/mars_2k.jpg', hd: '/textures/planets/hd/mars_4k.jpg', isColor: true },
  jupiter: { base2k: '/textures/planets/jupiter_2k.jpg', hd: '/textures/planets/hd/jupiter_8k.jpg', isColor: true },
  saturn: { base2k: '/textures/planets/saturn_2k.jpg', hd: '/textures/planets/hd/saturn_8k.jpg', isColor: true },
  saturn_ring: { base2k: '/textures/planets/saturn_ring_2k.png', isColor: true },
  uranus: { base2k: '/textures/planets/uranus_2k.jpg', isColor: true },
  neptune: { base2k: '/textures/planets/neptune_2k.jpg', isColor: true },
  pluto: { base2k: '/textures/planets/pluto_1k.jpg', isColor: true },
};

const BODY_BUMP_URLS: Record<string, string> = {
  mercury: '/textures/planets/mercury_bump_1k.jpg',
  moon: '/textures/planets/moon_bump_1k.jpg',
  mars: '/textures/planets/mars_bump_1k.jpg',
  pluto: '/textures/planets/pluto_bump_1k.jpg',
};

/**
 * Generates a seamless tangent-space Normal Map directly from an authentic NASA
 * equirectangular heightfield (MOLA / LOLA / MESSENGER) using a wrapped 3×3 Sobel operator.
 */
export function synthesizeNormalMapFromHeightImage(
  img: HTMLImageElement | HTMLCanvasElement,
  strength: number,
  anisotropy: number
): THREE.CanvasTexture {
  const w = Math.min(1024, img.width || 512);
  const h = Math.min(512, img.height || 256);

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sCtx = srcCanvas.getContext('2d')!;
  sCtx.drawImage(img, 0, 0, w, h);
  const srcData = sCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const oCtx = outCanvas.getContext('2d')!;
  const outImg = oCtx.createImageData(w, h);
  const out = outImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = Math.max(0, Math.min(h - 1, y));
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    // Attenuate longitudinal gradient slightly near poles to prevent pinch artifacts
    const latFrac = Math.sin((y / Math.max(1, h - 1)) * Math.PI);
    const poleAtten = 0.25 + 0.75 * latFrac;
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength * poleAtten;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;

      let nx = -dX;
      let ny = -dY;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  oCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export interface PlanetaryTextureCallbacks {
  onAlbedoLoaded: (key: string, tex: THREE.Texture, isHd: boolean) => void;
  onPreviewError?: (key: string) => void;
  onNormalLoaded: (bodyId: string, normalTex: THREE.Texture, heightTex: THREE.Texture) => void;
}

export class ProgressivePlanetaryAssetManager {
  private loader = new THREE.TextureLoader();
  private loadedTextures = new Map<string, THREE.Texture>();
  private loadingKeys = new Set<string>();
  private hdLoadedBodies = new Set<string>();
  private hdLoadingBodies = new Set<string>();
  private disposed = false;
  private maxAnisotropy: number;
  private callbacks: PlanetaryTextureCallbacks;

  constructor(maxAnisotropy: number, callbacks: PlanetaryTextureCallbacks) {
    this.maxAnisotropy = Math.min(16, Math.max(1, maxAnisotropy));
    this.callbacks = callbacks;
  }

  public setMaxAnisotropy(aniso: number) {
    this.maxAnisotropy = Math.min(16, Math.max(1, aniso));
    for (const tex of this.loadedTextures.values()) {
      tex.anisotropy = this.maxAnisotropy;
      tex.needsUpdate = true;
    }
  }

  public isHdLoaded(bodyId: string): boolean {
    return this.hdLoadedBodies.has(bodyId);
  }

  public getActiveResolutionLabel(bodyId: string): string {
    const prov = PLANETARY_ASSET_PROVENANCE[bodyId];
    if (!prov) return 'Procedural Reference';
    if (bodyId === 'sun' && !this.loadedTextures.has('sun:2k')) {
      return this.loadedTextures.has('sun:preview') ? '512×256' : 'Procedural Reference';
    }
    if (this.hdLoadedBodies.has(bodyId) && prov.hdRes) {
      return `${prov.hdRes} HD`;
    }
    return prov.baseRes;
  }

  /**
   * Decodes the bundled Sun preview while the full-resolution maps load.
   */
  public preloadBaseTier(priorityBodyId?: string) {
    this.loadKey('sun', 'preview');
    const order = [
      'sun',
      ...(priorityBodyId ? [priorityBodyId] : []),
      'earth',
      'earth_normal',
      'earth_specular',
      'earth_clouds',
      'earth_night',
      'moon',
      'mars',
      'jupiter',
      'saturn',
      'saturn_ring',
      'venus',
      'mercury',
      'uranus',
      'neptune',
      'pluto',
      'venus_radar',
    ];

    const seen = new Set<string>();
    for (const key of order) {
      if (seen.has(key)) continue;
      seen.add(key);
      this.loadKey(key, '2k');
    }

    // Load authentic NASA elevation maps and generate Sobel tangent-space normal maps
    for (const [bodyId, url] of Object.entries(BODY_BUMP_URLS)) {
      this.loadElevationAndNormal(bodyId, url);
    }
  }

  /**
   * Lazily streams 4K/8K HD planetary observation maps ONLY when the user focuses
   * or zooms close to a specific body under High/Ultra/Cinematic/Surface settings.
   */
  public requestHdUpgrade(bodyId: string) {
    if (this.disposed) return;
    if (this.hdLoadedBodies.has(bodyId) || this.hdLoadingBodies.has(bodyId)) return;
    const spec = BODY_ALBEDO_URLS[bodyId];
    if (!spec?.hd) return;
    this.hdLoadingBodies.add(bodyId);
    this.loadKey(bodyId, 'hd');
  }

  private loadKey(key: string, tier: AlbedoTier) {
    if (this.disposed) return;
    const spec = BODY_ALBEDO_URLS[key];
    if (!spec) return;
    const url = tier === 'preview' ? spec.preview : tier === 'hd' ? spec.hd : spec.base2k;
    if (!url) return;
    const cacheKey = `${key}:${tier}`;
    const isHd = tier === 'hd';
    if (this.loadingKeys.has(cacheKey) || this.loadedTextures.has(cacheKey)) return;
    this.loadingKeys.add(cacheKey);

    this.loader.load(
      url,
      (tex) => {
        this.loadingKeys.delete(cacheKey);
        if (this.disposed || (tier === 'preview' && this.loadedTextures.has(`${key}:2k`))) {
          tex.dispose();
          return;
        }
        tex.wrapS = key === 'saturn_ring' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.colorSpace = spec.isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.anisotropy = this.maxAnisotropy;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;

        this.loadedTextures.set(cacheKey, tex);
        if (isHd) {
          this.hdLoadedBodies.add(key);
          this.hdLoadingBodies.delete(key);
        }
        this.callbacks.onAlbedoLoaded(key, tex, isHd);
        if (tier === '2k' && spec.preview) {
          const previewKey = `${key}:preview`;
          this.loadedTextures.get(previewKey)?.dispose();
          this.loadedTextures.delete(previewKey);
        }
      },
      undefined,
      () => {
        this.loadingKeys.delete(cacheKey);
        if (isHd) this.hdLoadingBodies.delete(key);
        if (!this.disposed && tier === 'preview') this.callbacks.onPreviewError?.(key);
      }
    );
  }

  private loadElevationAndNormal(bodyId: string, url: string) {
    if (this.disposed) return;
    const cacheKey = `${bodyId}:elev`;
    if (this.loadingKeys.has(cacheKey)) return;
    this.loadingKeys.add(cacheKey);

    this.loader.load(
      url,
      (heightTex) => {
        if (this.disposed) {
          heightTex.dispose();
          return;
        }
        heightTex.wrapS = THREE.RepeatWrapping;
        heightTex.wrapT = THREE.ClampToEdgeWrapping;
        heightTex.colorSpace = THREE.NoColorSpace;
        heightTex.anisotropy = this.maxAnisotropy;
        heightTex.needsUpdate = true;
        this.loadedTextures.set(cacheKey, heightTex);

        const strength =
          bodyId === 'moon' ? 3.2 : bodyId === 'mercury' ? 3.0 : bodyId === 'mars' ? 2.8 : 2.2;
        const normalTex = synthesizeNormalMapFromHeightImage(
          heightTex.image as HTMLImageElement,
          strength,
          this.maxAnisotropy
        );
        this.loadedTextures.set(`${bodyId}:normal`, normalTex);
        this.callbacks.onNormalLoaded(bodyId, normalTex, heightTex);
      },
      undefined,
      () => {
        this.loadingKeys.delete(cacheKey);
      }
    );
  }

  public dispose() {
    this.disposed = true;
    for (const tex of this.loadedTextures.values()) {
      tex.dispose();
    }
    this.loadedTextures.clear();
    this.loadingKeys.clear();
    this.hdLoadedBodies.clear();
    this.hdLoadingBodies.clear();
  }
}
