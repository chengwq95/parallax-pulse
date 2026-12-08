export type RenderQualityPreset = 'low' | 'medium' | 'high' | 'ultra' | 'cinematic' | 'custom';

export type RenderDisplayMode = 'scientific' | 'cinematic' | 'surface' | 'enhanced';

export type SunWavelengthMode = 'photosphere' | 'halpha' | 'euv304' | 'euv171';

export type TextureQualityTier = '1k' | '2k' | '4k_hd';

export type GeometryDetailTier = 'low' | 'medium' | 'high' | 'ultra';

export type AtmosphereQualityTier = 'off' | 'standard' | 'physical';

export interface RenderQualitySettings {
  preset: RenderQualityPreset;
  displayMode: RenderDisplayMode;
  textureQuality: TextureQualityTier;
  geometryDetail: GeometryDetailTier;
  atmosphereQuality: AtmosphereQualityTier;
  cloudsEnabled: boolean;
  shadowsEnabled: boolean;
  antialiasing: boolean;
  resolutionScale: number; // 0.75 | 1.0 | 1.5 | 2.0
  postProcessing: boolean;
  exposure: number; // 0.65 .. 1.80
  venusRadarMode: boolean; // false = visible-light clouds, true = Magellan SAR radar surface
  sunWavelength: SunWavelengthMode;
}

export interface QualityPresetProfile {
  labelEn: string;
  labelZh: string;
  textureQuality: TextureQualityTier;
  geometryDetail: GeometryDetailTier;
  atmosphereQuality: AtmosphereQualityTier;
  cloudsEnabled: boolean;
  shadowsEnabled: boolean;
  antialiasing: boolean;
  resolutionScale: number;
  postProcessing: boolean;
}

export const QUALITY_PRESET_PROFILES: Record<Exclude<RenderQualityPreset, 'custom'>, QualityPresetProfile> = {
  low: {
    labelEn: 'Low',
    labelZh: '低',
    textureQuality: '1k',
    geometryDetail: 'low',
    atmosphereQuality: 'standard',
    cloudsEnabled: false,
    shadowsEnabled: false,
    antialiasing: false,
    resolutionScale: 0.75,
    postProcessing: false,
  },
  medium: {
    labelEn: 'Medium',
    labelZh: '中',
    textureQuality: '2k',
    geometryDetail: 'medium',
    atmosphereQuality: 'standard',
    cloudsEnabled: true,
    shadowsEnabled: true,
    antialiasing: true,
    resolutionScale: 1.0,
    postProcessing: false,
  },
  high: {
    labelEn: 'High',
    labelZh: '高',
    textureQuality: '2k',
    geometryDetail: 'high',
    atmosphereQuality: 'physical',
    cloudsEnabled: true,
    shadowsEnabled: true,
    antialiasing: true,
    resolutionScale: 1.5,
    postProcessing: true,
  },
  ultra: {
    labelEn: 'Ultra',
    labelZh: '超高',
    textureQuality: '4k_hd',
    geometryDetail: 'ultra',
    atmosphereQuality: 'physical',
    cloudsEnabled: true,
    shadowsEnabled: true,
    antialiasing: true,
    resolutionScale: 2.0,
    postProcessing: true,
  },
  cinematic: {
    labelEn: 'Cinematic',
    labelZh: '电影级',
    textureQuality: '4k_hd',
    geometryDetail: 'ultra',
    atmosphereQuality: 'physical',
    cloudsEnabled: true,
    shadowsEnabled: true,
    antialiasing: true,
    resolutionScale: 2.0,
    postProcessing: true,
  },
};

export interface DisplayModeProfile {
  id: RenderDisplayMode;
  labelEn: string;
  labelZh: string;
  shortEn: string;
  shortZh: string;
  descEn: string;
  descZh: string;
  defaultExposure: number;
  nightSideFloor: number; // Physically grounded vacuum darkness vs subtle exploration lift
  atmoBoost: number;
  bloomStrength: number;
  bloomThreshold: number;
  naturalNeptuneCalib: number; // 1.0 = Irwin et al. 2024 authentic pale cyan-blue; 0.35 = lightly enhanced
  distanceIrradianceStrength: number; // How strongly solar flux falls off with heliocentric distance
  preferHdTextures: boolean;
}

export const DISPLAY_MODE_PROFILES: Record<RenderDisplayMode, DisplayModeProfile> = {
  scientific: {
    id: 'scientific',
    labelEn: 'Scientific',
    labelZh: '科学真实',
    shortEn: 'Scientific',
    shortZh: '科学',
    descEn: 'Physically grounded solar illumination, true vacuum night darkness, authentic Irwin-2024 Neptune natural colour, zero decorative glare.',
    descZh: '物理太阳光照、真实深空暗面、Irwin 2024 海王星真实自然色，无装饰性泛光。',
    defaultExposure: 1.04,
    nightSideFloor: 0.004,
    atmoBoost: 1.0,
    bloomStrength: 0.14,
    bloomThreshold: 1.18,
    naturalNeptuneCalib: 1.0,
    distanceIrradianceStrength: 0.55,
    preferHdTextures: true,
  },
  cinematic: {
    id: 'cinematic',
    labelEn: 'Cinematic',
    labelZh: '电影视觉',
    shortEn: 'Cinematic',
    shortZh: '电影',
    descEn: 'Balanced ACES filmic exposure, rich twilight Rayleigh/Mie scattering, and subtle HDR solar corona bloom without altering orbital physics.',
    descZh: '均衡 ACES 电影曝光、晨昏瑞利/米氏散射与克制的太阳 HDR 辉光，保持轨道物理完全不变。',
    defaultExposure: 1.18,
    nightSideFloor: 0.018,
    atmoBoost: 1.24,
    bloomStrength: 0.34,
    bloomThreshold: 1.02,
    naturalNeptuneCalib: 0.88,
    distanceIrradianceStrength: 0.28,
    preferHdTextures: true,
  },
  surface: {
    id: 'surface',
    labelEn: 'Surface Exploration',
    labelZh: '地貌抵近',
    shortEn: 'Surface',
    shortZh: '抵近',
    descEn: 'Maximizes 4K/8K surface texture streaming, terrain normal relief, and low-orbit spacecraft camera proximity.',
    descZh: '优先流式加载 4K/8K 实测地貌贴图、增强法线起伏，并解锁近轨抵近巡航相机。',
    defaultExposure: 1.12,
    nightSideFloor: 0.024,
    atmoBoost: 1.05,
    bloomStrength: 0.18,
    bloomThreshold: 1.15,
    naturalNeptuneCalib: 0.95,
    distanceIrradianceStrength: 0.18,
    preferHdTextures: true,
  },
  enhanced: {
    id: 'enhanced',
    labelEn: 'Enhanced Visibility',
    labelZh: '增强可见',
    shortEn: 'Enhanced',
    shortZh: '增强',
    descEn: 'Lifts night-hemisphere legibility and keeps distant orbital markers prominent (clearly separated from 1:1 physical photometry).',
    descZh: '适度提亮暗面可读性并突出远距天体标记（与 1:1 真实光度明确区分）。',
    defaultExposure: 1.26,
    nightSideFloor: 0.095,
    atmoBoost: 1.15,
    bloomStrength: 0.22,
    bloomThreshold: 1.12,
    naturalNeptuneCalib: 0.72,
    distanceIrradianceStrength: 0.08,
    preferHdTextures: false,
  },
};

export const SUN_WAVELENGTH_MODES: Array<{
  id: SunWavelengthMode;
  labelEn: string;
  labelZh: string;
  band: string;
  instrument: string;
}> = [
  {
    id: 'photosphere',
    labelEn: 'Photosphere (Visible)',
    labelZh: '光球层（可见光）',
    band: '5500 Å',
    instrument: 'SDO/HMI Continuum',
  },
  {
    id: 'halpha',
    labelEn: 'Chromosphere H-α',
    labelZh: '色球层 H-α',
    band: '6563 Å',
    instrument: 'GONG / Solar H-α',
  },
  {
    id: 'euv304',
    labelEn: 'Transition Region He II',
    labelZh: '过渡区 He II 极紫外',
    band: '304 Å',
    instrument: 'SDO/AIA 304 Å (False Colour)',
  },
  {
    id: 'euv171',
    labelEn: 'Quiet Corona Fe IX',
    labelZh: '日冕 Fe IX 极紫外',
    band: '171 Å',
    instrument: 'SDO/AIA 171 Å (False Colour)',
  },
];

export function getSphereSegmentsForDetail(detail: GeometryDetailTier): {
  primaryW: number;
  primaryH: number;
  moonW: number;
  moonH: number;
  ringSegs: number;
} {
  switch (detail) {
    case 'low':
      return { primaryW: 48, primaryH: 32, moonW: 24, moonH: 16, ringSegs: 96 };
    case 'medium':
      return { primaryW: 72, primaryH: 48, moonW: 32, moonH: 22, ringSegs: 128 };
    case 'high':
      return { primaryW: 96, primaryH: 64, moonW: 40, moonH: 28, ringSegs: 160 };
    case 'ultra':
      return { primaryW: 128, primaryH: 88, moonW: 48, moonH: 34, ringSegs: 192 };
  }
}

export function createInitialQualitySettings(isSoftwareGl = false): RenderQualitySettings {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const preset: Exclude<RenderQualityPreset, 'custom'> = isSoftwareGl
    ? 'medium'
    : cores >= 8 && dpr >= 1.5
    ? 'ultra'
    : 'high';
  const profile = QUALITY_PRESET_PROFILES[preset];
  const displayMode: RenderDisplayMode = 'scientific';
  return {
    preset,
    displayMode,
    textureQuality: profile.textureQuality,
    geometryDetail: profile.geometryDetail,
    atmosphereQuality: profile.atmosphereQuality,
    cloudsEnabled: profile.cloudsEnabled,
    shadowsEnabled: profile.shadowsEnabled,
    antialiasing: profile.antialiasing,
    resolutionScale: isSoftwareGl ? 1.0 : profile.resolutionScale,
    postProcessing: isSoftwareGl ? false : profile.postProcessing,
    exposure: DISPLAY_MODE_PROFILES[displayMode].defaultExposure,
    venusRadarMode: false,
    sunWavelength: 'photosphere',
  };
}

export function applyQualityPreset(
  prev: RenderQualitySettings,
  preset: Exclude<RenderQualityPreset, 'custom'>
): RenderQualitySettings {
  const p = QUALITY_PRESET_PROFILES[preset];
  const nextDisplay = preset === 'cinematic' ? 'cinematic' : prev.displayMode;
  return {
    ...prev,
    preset,
    displayMode: nextDisplay,
    textureQuality: p.textureQuality,
    geometryDetail: p.geometryDetail,
    atmosphereQuality: p.atmosphereQuality,
    cloudsEnabled: p.cloudsEnabled,
    shadowsEnabled: p.shadowsEnabled,
    antialiasing: p.antialiasing,
    resolutionScale: p.resolutionScale,
    postProcessing: p.postProcessing,
    exposure:
      preset === 'cinematic'
        ? DISPLAY_MODE_PROFILES.cinematic.defaultExposure
        : prev.exposure,
  };
}

export function applyDisplayMode(
  prev: RenderQualitySettings,
  mode: RenderDisplayMode
): RenderQualitySettings {
  const dp = DISPLAY_MODE_PROFILES[mode];
  return {
    ...prev,
    displayMode: mode,
    exposure: dp.defaultExposure,
    textureQuality: mode === 'surface' ? '4k_hd' : prev.textureQuality,
    geometryDetail: mode === 'surface' ? 'ultra' : prev.geometryDetail,
  };
}

const SOLAR_RETICLE_DIAMETER_PX = 10;

export function solarBodyUsesReticle(apparentDiameterPx: number): boolean {
  return apparentDiameterPx < SOLAR_RETICLE_DIAMETER_PX;
}

export function solarBodyUsesSelectionRing(apparentDiameterPx: number, surfaceMode: boolean): boolean {
  return !solarBodyUsesReticle(apparentDiameterPx) && apparentDiameterPx < (surfaceMode ? 120 : 280);
}
