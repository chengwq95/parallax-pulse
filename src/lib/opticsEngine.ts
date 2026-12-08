export interface TelescopePreset {
  id: string;
  nameEn: string;
  nameZh: string;
  apertureMm: number;
  focalLengthMm: number;
  typeEn: string;
  typeZh: string;
}

export interface EyepiecePreset {
  id: string;
  label: string;
  focalLengthMm: number;
  afovDeg: number;
}

export interface CameraSensorPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  pixelUm: number;
}

export const TELESCOPE_PRESETS: TelescopePreset[] = [
  { id: 'bino-10x50', nameEn: '10×50 Binoculars (Single Tube)', nameZh: '10×50 双筒望远镜（单筒等效）', apertureMm: 50, focalLengthMm: 200, typeEn: 'Binoculars', typeZh: '双筒望远镜' },
  { id: 'apo-80', nameEn: '80mm f/6 ED Refractor', nameZh: '80mm f/6 消色差折射镜', apertureMm: 80, focalLengthMm: 480, typeEn: 'Wide-Field APO', typeZh: '广域复消色差折射' },
  { id: 'newt-150', nameEn: '150mm f/5 Newtonian (6")', nameZh: '150mm f/5 牛顿反射镜（6寸）', apertureMm: 150, focalLengthMm: 750, typeEn: 'Reflector', typeZh: '牛顿反射镜' },
  { id: 'dob-200', nameEn: '200mm f/6 Dobsonian (8")', nameZh: '200mm f/6 道布森望远镜（8寸）', apertureMm: 200, focalLengthMm: 1200, typeEn: 'Dobsonian', typeZh: '道布森反射镜' },
  { id: 'sct-203', nameEn: '203mm f/10 Schmidt-Cassegrain (8")', nameZh: '203mm f/10 施密特-卡塞格林（8寸）', apertureMm: 203, focalLengthMm: 2032, typeEn: 'SCT', typeZh: '施卡折返镜' },
  { id: 'sct-280', nameEn: '280mm f/10 SCT (11")', nameZh: '280mm f/10 大口径施卡（11寸）', apertureMm: 280, focalLengthMm: 2800, typeEn: 'Observatory SCT', typeZh: '台级施卡' },
];

export const EYEPIECE_PRESETS: EyepiecePreset[] = [
  { id: 'pl-32', label: '32mm Plössl (52°)', focalLengthMm: 32, afovDeg: 52 },
  { id: 'uw-24', label: '24mm Wide (68°)', focalLengthMm: 24, afovDeg: 68 },
  { id: 'uw-14', label: '14mm Ultra-Wide (82°)', focalLengthMm: 14, afovDeg: 82 },
  { id: 'pl-10', label: '10mm Plössl (52°)', focalLengthMm: 10, afovDeg: 52 },
  { id: 'hr-6', label: '6mm Planetary (60°)', focalLengthMm: 6, afovDeg: 60 },
];

export const CAMERA_SENSOR_PRESETS: CameraSensorPreset[] = [
  { id: 'full-frame', name: 'Full Frame 36×24mm (e.g. IMX455 / Sony A7)', widthMm: 36.0, heightMm: 24.0, pixelUm: 3.76 },
  { id: 'aps-c', name: 'APS-C 23.5×15.7mm (e.g. IMX571)', widthMm: 23.5, heightMm: 15.7, pixelUm: 3.76 },
  { id: 'mft', name: 'Micro Four Thirds 17.6×13.3mm (IMX294)', widthMm: 17.6, heightMm: 13.3, pixelUm: 4.63 },
  { id: 'one-inch', name: '1" CMOS 13.2×8.8mm (IMX533 Square/1")', widthMm: 11.3, heightMm: 11.3, pixelUm: 3.76 },
  { id: 'planetary', name: 'Planetary 1/2.8" CMOS (IMX585)', widthMm: 11.1, heightMm: 6.28, pixelUm: 2.9 },
];

export interface OpticalComputation {
  focalRatio: number;
  effectiveFocalLengthMm: number;
  magnification: number;
  maxUsefulMag: number;
  overMagnified: boolean;
  exitPupilMm: number;
  tfovDeg: number;
  tfovArcmin: number;
  dawesLimitArcsec: number;
  rayleighLimitArcsec: number;
  limitingMagDarkSky: number;
  lightGatheringVsEye: number;
  sensorFovWidthArcmin: number;
  sensorFovHeightArcmin: number;
  imageScaleArcsecPerPx: number;
  samplingNoteEn: string;
  samplingNoteZh: string;
}

/**
 * Computes exact geometric optics & diffraction-limited performance metrics.
 * Never exaggerates visual resolution beyond Dawes diffraction and atmospheric seeing (~1.5"-2.5").
 */
export function computeOpticalMetrics(params: {
  apertureMm: number;
  focalLengthMm: number;
  barlowFactor: number;
  eyepieceMm: number;
  eyepieceAfovDeg: number;
  sensor: CameraSensorPreset;
}): OpticalComputation {
  const D = Math.max(20, params.apertureMm);
  const fEff = Math.max(50, params.focalLengthMm * params.barlowFactor);
  const focalRatio = fEff / D;
  const magnification = fEff / Math.max(2, params.eyepieceMm);
  const maxUsefulMag = Math.round(D * 2.0); // Standard 2x per mm aperture diffraction ceiling
  const exitPupilMm = D / magnification;
  const tfovDeg = params.eyepieceAfovDeg / magnification;
  const tfovArcmin = tfovDeg * 60;
  const dawesLimitArcsec = 116 / D;
  const rayleighLimitArcsec = 138 / D;
  const limitingMagDarkSky = 2.0 + 5 * Math.log10(D);
  const lightGatheringVsEye = (D / 7) ** 2;

  const sensorFovWidthArcmin = ((2 * Math.atan(params.sensor.widthMm / (2 * fEff))) * 180 / Math.PI) * 60;
  const sensorFovHeightArcmin = ((2 * Math.atan(params.sensor.heightMm / (2 * fEff))) * 180 / Math.PI) * 60;
  const imageScaleArcsecPerPx = (params.sensor.pixelUm / fEff) * 206.265;

  let samplingNoteEn = 'Well-sampled for typical 2″–3″ astronomical seeing (0.67″–2.0″/px).';
  let samplingNoteZh = '采样率适配常规 2″–3″ 视宁度（0.67″–2.0″/像素）。';
  if (imageScaleArcsecPerPx < 0.5) {
    samplingNoteEn = 'Oversampled for deep-sky; suited for lucky-imaging planetary capture or 2×2 binning.';
    samplingNoteZh = '深空过采样；适合行星幸运成像或开启 2×2 像素合并。';
  } else if (imageScaleArcsecPerPx > 2.5) {
    samplingNoteEn = 'Undersampled wide-field framing; ideal for extended nebulae and Milky Way mosaics.';
    samplingNoteZh = '广域欠采样；适合大视场星云与银河拼接摄影。';
  }

  return {
    focalRatio,
    effectiveFocalLengthMm: fEff,
    magnification,
    maxUsefulMag,
    overMagnified: magnification > maxUsefulMag,
    exitPupilMm,
    tfovDeg,
    tfovArcmin,
    dawesLimitArcsec,
    rayleighLimitArcsec,
    limitingMagDarkSky,
    lightGatheringVsEye,
    sensorFovWidthArcmin,
    sensorFovHeightArcmin,
    imageScaleArcsecPerPx,
    samplingNoteEn,
    samplingNoteZh,
  };
}

/**
 * Parses an angular size string like "178′ × 63′", "31.1′", or "45″" into arcminutes for FOV framing.
 */
export function parseAngularSizeArcmin(raw?: string): { majorArcmin: number; minorArcmin: number } {
  if (!raw) return { majorArcmin: 0.5, minorArcmin: 0.5 };
  const matches = [...raw.matchAll(/(\d+(?:\.\d+)?)\s*(°|′|'|″|")/g)];
  if (matches.length === 0) return { majorArcmin: 0.5, minorArcmin: 0.5 };
  const toArcmin = (val: number, unit: string) => {
    if (unit === '°') return val * 60;
    if (unit === '″' || unit === '"') return val / 60;
    return val;
  };
  const v1 = toArcmin(Number(matches[0][1]), matches[0][2]);
  const v2 = matches.length > 1 ? toArcmin(Number(matches[1][1]), matches[1][2]) : v1;
  return { majorArcmin: Math.max(v1, v2), minorArcmin: Math.min(v1, v2) };
}
