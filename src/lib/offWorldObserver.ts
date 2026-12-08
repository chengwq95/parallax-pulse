import * as Astronomy from 'astronomy-engine';
import { equatorialToHorizontal } from './astronomy';
import {
  AU_KM,
  NATURAL_MOONS,
  SOLAR_SYSTEM_BODIES,
  type Vec3AU,
  computeBodyOrbitalState,
  computeMoonOffsetEclipticAU,
} from './orbitalMechanics';

export type ObserverWorldId =
  | 'earth'
  | 'moon'
  | 'mars'
  | 'mercury'
  | 'europa'
  | 'titan'
  | 'ceres'
  | 'jwst_l2';

export interface ObserverSitePreset {
  id: string;
  worldId: ObserverWorldId;
  nameEn: string;
  nameZh: string;
  regionEn: string;
  regionZh: string;
  lat: number;
  lon: number;
  elevationM: number;
  noteEn: string;
  noteZh: string;
}

export interface ObserverWorldProfile {
  id: ObserverWorldId;
  nameEn: string;
  nameZh: string;
  kind: 'planet' | 'moon' | 'dwarf' | 'spacecraft';
  parentId?: string;
  radiusKm: number;
  gravityMs2: number;
  axialTiltDeg: number;
  rotationPeriodHours: number; // Sidereal rotation (negative = retrograde)
  atmosphereLabelEn: string;
  atmosphereLabelZh: string;
  hasAtmosphere: boolean;
  /** RGB triplet for daytime zenith sky scattering (reconstructed from mission photometry) */
  daySkyZenith: [number, number, number];
  /** RGB triplet for daytime horizon sky scattering */
  daySkyHorizon: [number, number, number];
  /** Ground / horizon silhouette color */
  horizonTint: string;
  /** True if terrain/sky dome aesthetic is reconstructed from mission/radiative models */
  environmentDisclosureEn: string;
  environmentDisclosureZh: string;
  defaultSiteId: string;
}

export const OBSERVER_WORLDS: ObserverWorldProfile[] = [
  {
    id: 'earth',
    nameEn: 'Earth',
    nameZh: '地球',
    kind: 'planet',
    radiusKm: 6371.0,
    gravityMs2: 9.807,
    axialTiltDeg: 23.44,
    rotationPeriodHours: 23.9345,
    atmosphereLabelEn: 'N₂/O₂ Rayleigh Atmosphere (1.01 bar)',
    atmosphereLabelZh: '氮氧瑞利大气（1.01 巴）',
    hasAtmosphere: true,
    daySkyZenith: [26, 74, 152],
    daySkyHorizon: [110, 162, 224],
    horizonTint: '#0A101B',
    environmentDisclosureEn: 'Real-time topocentric astrometry from Earth surface (VSOP87/ELP2000).',
    environmentDisclosureZh: '基于地球表面的实时站心天体测量（VSOP87/ELP2000）。',
    defaultSiteId: 'earth-current',
  },
  {
    id: 'moon',
    nameEn: 'The Moon',
    nameZh: '月球',
    kind: 'moon',
    parentId: 'earth',
    radiusKm: 1737.4,
    gravityMs2: 1.62,
    axialTiltDeg: 6.68,
    rotationPeriodHours: 655.728,
    atmosphereLabelEn: 'Surface-Bounded Exosphere (Vacuum — Stars Visible in Daylight)',
    atmosphereLabelZh: '近真空外逸层（白昼亦可直视满天星辰）',
    hasAtmosphere: false,
    daySkyZenith: [3, 5, 10],
    daySkyHorizon: [6, 9, 16],
    horizonTint: '#161A22',
    environmentDisclosureEn:
      'Selenocentric sky geometry computed from ELP2000/VSOP87 vectors; lunar horizon silhouette is an artistic elevation profile.',
    environmentDisclosureZh:
      '月面星空方位由 ELP2000/VSOP87 实时矢量解算；地平地形轮廓为科学示意重建。',
    defaultSiteId: 'moon-tranquility',
  },
  {
    id: 'mars',
    nameEn: 'Mars',
    nameZh: '火星',
    kind: 'planet',
    radiusKm: 3389.5,
    gravityMs2: 3.721,
    axialTiltDeg: 25.19,
    rotationPeriodHours: 24.6229,
    atmosphereLabelEn: 'CO₂ + Iron-Oxide Dust Aerosol (0.006 bar — Butterscotch Day / Blue Sunset)',
    atmosphereLabelZh: '稀薄二氧化碳含尘大气（0.006 巴 · 琥珀白昼与蓝色日落）',
    hasAtmosphere: true,
    daySkyZenith: [118, 72, 52],
    daySkyHorizon: [182, 126, 86],
    horizonTint: '#26140E',
    environmentDisclosureEn:
      'Areocentric sky vectors derived from VSOP87 Mars ephemeris; atmospheric dust scattering reconstructed from NASA Mars rover photometry.',
    environmentDisclosureZh:
      '火面星体方位基于 VSOP87 实时星历；大气尘埃散射色度依据火星车实测光度模型重建。',
    defaultSiteId: 'mars-jezero',
  },
  {
    id: 'mercury',
    nameEn: 'Mercury',
    nameZh: '水星',
    kind: 'planet',
    radiusKm: 2439.7,
    gravityMs2: 3.7,
    axialTiltDeg: 0.03,
    rotationPeriodHours: 1407.6,
    atmosphereLabelEn: 'Ultra-Thin Exosphere (Vacuum — 2.6× Larger Apparent Sun)',
    atmosphereLabelZh: '极稀薄外逸层（真空 · 视太阳直径约为地球 2.6 倍）',
    hasAtmosphere: false,
    daySkyZenith: [3, 4, 9],
    daySkyHorizon: [7, 8, 13],
    horizonTint: '#1B1917',
    environmentDisclosureEn:
      'Hermocentric sky geometry computed from VSOP87 Mercury state; horizon profile is a reconstructed cratered rim.',
    environmentDisclosureZh:
      '水星表面天体位置基于 VSOP87 星历解算；环形山地平轮廓为科学示意重建。',
    defaultSiteId: 'mercury-caloris',
  },
  {
    id: 'europa',
    nameEn: 'Europa (Jupiter II)',
    nameZh: '木卫二（欧罗巴）',
    kind: 'moon',
    parentId: 'jupiter',
    radiusKm: 1560.8,
    gravityMs2: 1.315,
    axialTiltDeg: 3.13,
    rotationPeriodHours: 85.228,
    atmosphereLabelEn: 'Tenuous O₂ Exosphere (Vacuum — Looming 12° Wide Jupiter)',
    atmosphereLabelZh: '极稀薄氧外逸层（真空 · 木星视直径可达约 12°）',
    hasAtmosphere: false,
    daySkyZenith: [3, 5, 11],
    daySkyHorizon: [7, 11, 20],
    horizonTint: '#151D2B',
    environmentDisclosureEn:
      'Sky coordinates computed from Jupiter + Europa analytical orbital model; icy chaos-terrain horizon is reconstructed.',
    environmentDisclosureZh:
      '天体坐标基于木星与木卫二轨道模型计算；冰壳地平轮廓为科学示意重建。',
    defaultSiteId: 'europa-conamara',
  },
  {
    id: 'titan',
    nameEn: 'Titan (Saturn VI)',
    nameZh: '土卫六（泰坦）',
    kind: 'moon',
    parentId: 'saturn',
    radiusKm: 2574.7,
    gravityMs2: 1.352,
    axialTiltDeg: 26.73,
    rotationPeriodHours: 382.68,
    atmosphereLabelEn: 'Dense N₂/CH₄ Organic Haze (1.45 bar — Amber Twilight View)',
    atmosphereLabelZh: '浓密氮气与甲烷有机霾层（1.45 巴 · 橙金漫射天光）',
    hasAtmosphere: true,
    daySkyZenith: [112, 76, 30],
    daySkyHorizon: [168, 116, 48],
    horizonTint: '#24180B',
    environmentDisclosureEn:
      'Sky geometry computed from Saturn + Titan ephemeris; optical haze is partially cleared in simulation so Saturn and stars remain legible.',
    environmentDisclosureZh:
      '星体方位基于土星与土卫六实时星历；仿真对浓厚甲烷霾作了光学透视处理以便观察土星与星辰。',
    defaultSiteId: 'titan-huygens',
  },
  {
    id: 'ceres',
    nameEn: '1 Ceres',
    nameZh: '谷神星',
    kind: 'dwarf',
    radiusKm: 469.7,
    gravityMs2: 0.28,
    axialTiltDeg: 4.0,
    rotationPeriodHours: 9.074,
    atmosphereLabelEn: 'Airless Main-Belt Dwarf Planet (9.07h Rapid Rotation)',
    atmosphereLabelZh: '无大气主带矮行星（9.07 小时快速自转）',
    hasAtmosphere: false,
    daySkyZenith: [3, 4, 10],
    daySkyHorizon: [7, 9, 15],
    horizonTint: '#17191F',
    environmentDisclosureEn:
      'Ceresocentric sky computed from JPL SBDB osculating orbital elements; crater horizon is a reconstructed silhouette.',
    environmentDisclosureZh:
      '谷神星表面星空基于 JPL SBDB 瞬时轨道根数计算；地平轮廓为示意重建。',
    defaultSiteId: 'ceres-occator',
  },
  {
    id: 'jwst_l2',
    nameEn: 'JWST (Sun–Earth L2)',
    nameZh: '韦布望远镜（日地 L2 点）',
    kind: 'spacecraft',
    parentId: 'earth',
    radiusKm: 0.01,
    gravityMs2: 0,
    axialTiltDeg: 23.44,
    rotationPeriodHours: 23.9345,
    atmosphereLabelEn: 'Deep-Space Orbital Viewpoint (1.5M km Anti-Solar Halo Orbit)',
    atmosphereLabelZh: '深空轨道视点（距地球 150 万公里 L2 晕轨道）',
    hasAtmosphere: false,
    daySkyZenith: [2, 4, 9],
    daySkyHorizon: [3, 5, 11],
    horizonTint: '#060911',
    environmentDisclosureEn:
      'Orbital sky calculated from approximate Sun–Earth L2 anti-solar station (1.5M km beyond Earth). No ground horizon.',
    environmentDisclosureZh:
      '轨道视点按日地 L2 反日向约 150 万公里位置计算，无行星地平遮挡。',
    defaultSiteId: 'jwst-halo',
  },
];

export const OFFWORLD_SITE_PRESETS: ObserverSitePreset[] = [
  // MOON
  {
    id: 'moon-tranquility',
    worldId: 'moon',
    nameEn: 'Statio Tranquillitatis (Apollo 11)',
    nameZh: '静海基地（阿波罗 11 号）',
    regionEn: 'Mare Tranquillitatis · Near Side',
    regionZh: '静海 · 月球正面',
    lat: 0.67408,
    lon: 23.47297,
    elevationM: -1900,
    noteEn: 'First crewed lunar landing site (1969); Earth hangs steadily high in the lunar sky.',
    noteZh: '1969 年人类首次登月着陆点，地球常年高悬在月空固定方位。',
  },
  {
    id: 'moon-tycho',
    worldId: 'moon',
    nameEn: 'Tycho Crater Rim',
    nameZh: '第谷环形山缘',
    regionEn: 'Southern Lunar Highlands',
    regionZh: '月球南部高地',
    lat: -43.31,
    lon: -11.36,
    elevationM: 2100,
    noteEn: 'Prominent 85 km ray crater formed ~108 Ma with dramatic central peak.',
    noteZh: '形成于约 1.08 亿年前的 85 公里辐射纹大陨石坑。',
  },
  {
    id: 'moon-shackleton',
    worldId: 'moon',
    nameEn: 'Shackleton Crater Rim',
    nameZh: '沙克尔顿环形山缘',
    regionEn: 'Lunar South Pole (Artemis Region)',
    regionZh: '月球南极（阿尔忒弥斯探测区）',
    lat: -89.54,
    lon: 129.78,
    elevationM: 1800,
    noteEn: 'Near-perpetual grazing sunlight along the rim beside permanently shadowed water-ice traps.',
    noteZh: '山脊几乎常年沐浴低角阳光，紧邻永久阴影区水冰冷阱。',
  },
  // MARS
  {
    id: 'mars-jezero',
    worldId: 'mars',
    nameEn: 'Jezero Crater (Perseverance)',
    nameZh: '杰泽罗陨石坑（毅力号）',
    regionEn: 'Isidis Planitia Western Margin',
    regionZh: '伊西迪斯平原西缘',
    lat: 18.38,
    lon: 77.58,
    elevationM: -2570,
    noteEn: 'Ancient river delta explored by NASA Perseverance rover & Ingenuity helicopter.',
    noteZh: 'NASA 毅力号火星车与机智号直升机探索的古老三角洲湖盆。',
  },
  {
    id: 'mars-olympus',
    worldId: 'mars',
    nameEn: 'Olympus Mons Caldera',
    nameZh: '奥林匹斯山破火山口',
    regionEn: 'Tharsis Volcanic Province',
    regionZh: '塔尔西斯火山区',
    lat: 18.65,
    lon: -133.8,
    elevationM: 21229,
    noteEn: 'Tallest planetary shield volcano in the Solar System, rising above most Martian dust.',
    noteZh: '太阳系最高盾状火山，峰顶高出大部分火星低层尘暴。',
  },
  {
    id: 'mars-gale',
    worldId: 'mars',
    nameEn: 'Gale Crater (Curiosity)',
    nameZh: '盖尔陨石坑（好奇号）',
    regionEn: 'Aeolis Palus / Mount Sharp',
    regionZh: '埃俄利斯沼 / 夏普山',
    lat: -4.5895,
    lon: 137.4417,
    elevationM: -4501,
    noteEn: 'Site of Curiosity’s multi-decade climb up the layered sediments of Aeolis Mons.',
    noteZh: '好奇号火星车持续攀登夏普山沉积岩层的科学基地。',
  },
  {
    id: 'mars-valles',
    worldId: 'mars',
    nameEn: 'Coprates Chasma Overlook',
    nameZh: '科普拉特斯峡谷观测点',
    regionEn: 'Valles Marineris Canyon System',
    regionZh: '水手号峡谷系统',
    lat: -13.4,
    lon: -61.0,
    elevationM: -3200,
    noteEn: '4,000 km tectonic rift system spanning a fifth of Mars’s circumference.',
    noteZh: '绵延 4000 公里的巨型构造峡谷带。',
  },
  // MERCURY
  {
    id: 'mercury-caloris',
    worldId: 'mercury',
    nameEn: 'Caloris Planitia Rim',
    nameZh: '卡洛里斯盆地边缘',
    regionEn: 'Hot Longitude Basin',
    regionZh: '近日热经度盆地',
    lat: 30.5,
    lon: -170.2,
    elevationM: -1200,
    noteEn: '1,550 km impact basin experiencing double sunrises near perihelion due to 3:2 spin-orbit resonance.',
    noteZh: '直径 1550 公里大撞击盆地，受 3:2 自转轨道共振影响在近日点可出现双日出。',
  },
  // EUROPA
  {
    id: 'europa-conamara',
    worldId: 'europa',
    nameEn: 'Conamara Chaos (Sub-Jovian)',
    nameZh: '康纳马拉混沌区（朝木面）',
    regionEn: 'Sub-Jovian Hemisphere',
    regionZh: '木卫二朝向木星半球',
    lat: 9.7,
    lon: 0.0,
    elevationM: 0,
    noteEn: 'Tidally locked face where Jupiter spans ~12° across the sky (23× Earth’s full Moon).',
    noteZh: '潮汐锁定朝木面，木星在天空中横跨约 12°（约为地球满月视直径的 23 倍）。',
  },
  // TITAN
  {
    id: 'titan-huygens',
    worldId: 'titan',
    nameEn: 'Huygens Landing Site',
    nameZh: '惠更斯号着陆点',
    regionEn: 'Shangri-La Dark Plain',
    regionZh: '香格里拉暗色平原',
    lat: -10.2,
    lon: -167.6,
    elevationM: 0,
    noteEn: 'ESA Huygens probe touchdown site (Jan 2005) amidst water-ice pebbles and liquid methane drainage.',
    noteZh: '2005 年欧空局惠更斯号着陆点，周围分布水冰砾石与液态甲烷冲沟。',
  },
  // CERES
  {
    id: 'ceres-occator',
    worldId: 'ceres',
    nameEn: 'Occator Crater (Cerealia Facula)',
    nameZh: '奥卡托陨石坑（亮斑区）',
    regionEn: 'Main Asteroid Belt',
    regionZh: '主小行星带',
    lat: 19.82,
    lon: -120.67,
    elevationM: -2100,
    noteEn: 'Bright sodium-carbonate cryovolcanic salt domes mapped by NASA Dawn spacecraft.',
    noteZh: 'NASA 黎明号探测器测绘的碳酸钠冰火山亮盐丘。',
  },
  // JWST L2
  {
    id: 'jwst-halo',
    worldId: 'jwst_l2',
    nameEn: 'Sun–Earth L2 Halo Orbit',
    nameZh: '日地 L2 晕轨道视点',
    regionEn: '1.5M km Anti-Solar Station',
    regionZh: '反日向 150 万公里深空站位',
    lat: 0,
    lon: 0,
    elevationM: 1_500_000_000,
    noteEn: 'Sun, Earth, and Moon stay clustered behind the five-layer sunshield, unveiling an unobstructed infrared cosmos.',
    noteZh: '太阳、地球与月球齐聚遮阳罩后方，展现无地平遮挡的深空全天视野。',
  },
];

export function getWorldProfile(worldId: ObserverWorldId): ObserverWorldProfile {
  return OBSERVER_WORLDS.find((w) => w.id === worldId) ?? OBSERVER_WORLDS[0];
}

export function getSitesForWorld(worldId: ObserverWorldId): ObserverSitePreset[] {
  return OFFWORLD_SITE_PRESETS.filter((s) => s.worldId === worldId);
}

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const ROT_ECL_TO_EQJ = Astronomy.Rotation_ECL_EQJ();
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

/**
 * Returns the heliocentric J2000 Ecliptic position (AU) of the selected observer world at `date`.
 */
export function getObserverWorldHelioEclAU(worldId: ObserverWorldId, date: Date): Vec3AU {
  const fallbackEarth: Vec3AU = { x: 1, y: 0, z: 0 };
  if (worldId === 'earth') {
    return computeBodyOrbitalState('earth', date)?.helioEclAU ?? fallbackEarth;
  }
  if (worldId === 'moon') {
    const earth = computeBodyOrbitalState('earth', date)?.helioEclAU ?? fallbackEarth;
    const moonDef = NATURAL_MOONS.find((m) => m.id === 'moon')!;
    const off = computeMoonOffsetEclipticAU(moonDef, date);
    return { x: earth.x + off.x, y: earth.y + off.y, z: earth.z + off.z };
  }
  if (worldId === 'europa' || worldId === 'titan') {
    const moonDef = NATURAL_MOONS.find((m) => m.id === worldId)!;
    const parent = computeBodyOrbitalState(moonDef.parentId, date)?.helioEclAU ?? fallbackEarth;
    const off = computeMoonOffsetEclipticAU(moonDef, date);
    return { x: parent.x + off.x, y: parent.y + off.y, z: parent.z + off.z };
  }
  if (worldId === 'jwst_l2') {
    const earth = computeBodyOrbitalState('earth', date)?.helioEclAU ?? fallbackEarth;
    const r = Math.hypot(earth.x, earth.y, earth.z) || 1;
    const l2AU = 1_500_000 / AU_KM;
    return {
      x: earth.x + (earth.x / r) * l2AU,
      y: earth.y + (earth.y / r) * l2AU,
      z: earth.z + (earth.z / r) * l2AU,
    };
  }
  return computeBodyOrbitalState(worldId, date)?.helioEclAU ?? fallbackEarth;
}

/**
 * Computes the apparent J2000 Equatorial (RA, Dec) and distance (AU) of a solar-system body
 * as seen from ANY supported observer world (Moon, Mars, Mercury, Europa, Titan, Ceres, JWST L2).
 */
export function getBodyApparentFromWorld(
  targetId: string,
  worldId: ObserverWorldId,
  date: Date
): { raDeg: number; decDeg: number; distAU: number; phaseFraction?: number } | null {
  if (targetId === worldId) return null;

  const obsPos = getObserverWorldHelioEclAU(worldId, date);
  let tgtPos: Vec3AU | null = null;

  if (targetId === 'sun') {
    tgtPos = { x: 0, y: 0, z: 0 };
  } else if (SOLAR_SYSTEM_BODIES.some((b) => b.id === targetId)) {
    tgtPos = computeBodyOrbitalState(targetId, date)?.helioEclAU ?? null;
  } else {
    const moonDef = NATURAL_MOONS.find((m) => m.id === targetId);
    if (moonDef) {
      const parent = computeBodyOrbitalState(moonDef.parentId, date)?.helioEclAU ?? null;
      if (parent) {
        const off = computeMoonOffsetEclipticAU(moonDef, date);
        tgtPos = { x: parent.x + off.x, y: parent.y + off.y, z: parent.z + off.z };
      }
    }
  }

  if (!tgtPos) return null;

  const dx = tgtPos.x - obsPos.x;
  const dy = tgtPos.y - obsPos.y;
  const dz = tgtPos.z - obsPos.z;
  const distAU = Math.hypot(dx, dy, dz);
  if (distAU < 1e-10) return null;

  const t = Astronomy.MakeTime(date);
  const eq = Astronomy.RotateVector(ROT_ECL_TO_EQJ, new Astronomy.Vector(dx, dy, dz, t));
  const raDeg = ((Math.atan2(eq.y, eq.x) * R2D) + 360) % 360;
  const decDeg = Math.asin(Math.max(-1, Math.min(1, eq.z / distAU))) * R2D;
  const sunDistance = Math.hypot(tgtPos.x, tgtPos.y, tgtPos.z);
  const cosPhase = sunDistance > 0
    ? (tgtPos.x * dx + tgtPos.y * dy + tgtPos.z * dz) / (sunDistance * distAU)
    : undefined;
  const phaseFraction = cosPhase === undefined ? undefined : (1 + Math.max(-1, Math.min(1, cosPhase))) / 2;
  return { raDeg, decDeg, distAU, phaseFraction };
}

const parentRaCache = new Map<ObserverWorldId, { time: number; raDeg: number }>();

/**
 * Computes approximate local sidereal time (degrees) on an off-world body using its
 * sidereal rotation period and longitude. For tidally locked moons (Moon, Europa, Titan),
 * longitude 0° faces the parent body.
 */
export function worldLocalSiderealDeg(
  worldId: ObserverWorldId,
  lonDeg: number,
  date: Date
): number {
  const profile = getWorldProfile(worldId);
  const hoursSinceJ2000 = (date.getTime() - J2000_MS) / 3_600_000;

  if (worldId === 'moon' || worldId === 'europa' || worldId === 'titan') {
    // Orient prime meridian (lon = 0°) toward the parent planet so tidally locked skies show parent high at lon=0°!
    const parentId = profile.parentId ?? 'earth';
    const time = date.getTime();
    let parent = parentRaCache.get(worldId);
    if (parent?.time !== time) {
      const app = getBodyApparentFromWorld(parentId, worldId, date);
      parent = app ? { time, raDeg: app.raDeg } : undefined;
      if (parent) parentRaCache.set(worldId, parent);
    }
    if (parent) {
      return ((parent.raDeg + lonDeg) % 360 + 360) % 360;
    }
  }

  const degPerHour = 360 / profile.rotationPeriodHours;
  return (((280.46 + hoursSinceJ2000 * degPerHour + lonDeg) % 360) + 360) % 360;
}

/**
 * Transforms J2000 Equatorial (RA, Dec) into local horizontal (Azimuth, Altitude) on any observer world.
 */
export function equatorialToWorldHorizontal(
  raDeg: number,
  decDeg: number,
  worldId: ObserverWorldId,
  latDeg: number,
  lonDeg: number,
  date: Date
): { azDeg: number; altDeg: number } {
  if (worldId === 'earth') return equatorialToHorizontal(raDeg, decDeg, latDeg, lonDeg, date);

  const lstDeg = worldLocalSiderealDeg(worldId, lonDeg, date);
  const haRad = ((lstDeg - raDeg) * D2R);
  const decRad = decDeg * D2R;
  const latRad = latDeg * D2R;

  const sinAlt =
    Math.sin(decRad) * Math.sin(latRad) + Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  const y = -Math.sin(haRad) * Math.cos(decRad);
  const x =
    Math.cos(latRad) * Math.sin(decRad) - Math.sin(latRad) * Math.cos(decRad) * Math.cos(haRad);
  const azDeg = ((Math.atan2(y, x) * R2D) + 360) % 360;

  return { azDeg, altDeg: altRad * R2D };
}
