import {
  AU_KM,
  type CelestialTargetId,
  type PlanetKey,
  type RiseTransitSetResult,
  computeRiseTransitSet,
  formatDistance,
  moonApparentMagnitude,
  moonEquatorial,
  planetGeocentric,
  sunEquatorial,
  voyager1DistanceKm,
} from './astronomy';
import { getSolarBodyEquatorial } from './orbitalMechanics';
import type { Lang } from './i18n';
import type { ObservationSite } from './observation';
import { equatorialToWorldHorizontal, getBodyApparentFromWorld, type ObserverWorldId } from './offWorldObserver';
import { getLocalObservationDay, type ObservationDay } from './places';
import { ZODIAC_CATALOG, ZODIAC_FIGURES } from './zodiacConstellations';

export { ZODIAC_CATALOG };

export type CelestialCategory =
  | 'solar'
  | 'star'
  | 'constellation'
  | 'galaxy'
  | 'nebula'
  | 'cluster'
  | 'exoplanet'
  | 'exotic';

export interface CelestialObjectDef {
  id: string;
  nameEn: string;
  nameZh: string;
  designation: string; // e.g. "M31", "α CMa", "Sol III-a"
  category: CelestialCategory;
  // For fixed J2000 sky objects; solar system bodies compute RA/Dec live
  raDeg?: number;
  decDeg?: number;
  mag?: number;
  distanceLy?: number;
  spectralOrType: string;
  constellation?: string;
  aliases?: readonly string[];
  color: string;
  accentColor?: string;
  solarTargetId?: CelestialTargetId;
  summaryEn: string;
  summaryZh: string;
  angularSize?: string;
  factsEn: Array<{ label: string; value: string }>;
  factsZh: Array<{ label: string; value: string }>;
}

export interface ConstellationLineDef {
  id: string;
  nameEn: string;
  nameZh: string;
  centerRaDeg: number;
  centerDecDeg: number;
  stars: Array<{ ra: number; dec: number; mag: number; name?: string }>;
  edges: Array<[number, number]>;
}

export function matchesCelestialQuery(obj: CelestialObjectDef, query: string): boolean {
  const haystack = [obj.nameEn, obj.nameZh, obj.designation, obj.spectralOrType, obj.category, ...(obj.aliases ?? [])];
  return haystack.join(' ').toLowerCase().includes(query.trim().toLowerCase());
}

export const CELESTIAL_CATALOG: CelestialObjectDef[] = [
  // ================= SOLAR SYSTEM =================
  {
    id: 'sun',
    nameEn: 'The Sun',
    nameZh: '太阳',
    designation: 'Sol · G2V',
    category: 'solar',
    mag: -26.74,
    spectralOrType: 'G2V Main-Sequence Star',
    color: '#FDE68A',
    accentColor: '#F59E0B',
    solarTargetId: 'sun',
    angularSize: '31.9′',
    summaryEn: 'Our G-type main-sequence star driving Earth’s day-night terminator, twilight cycles, and planetary orbits.',
    summaryZh: '驱动地球昼夜晨昏线与行星公转的 G2V 主序星。',
    factsEn: [
      { label: 'Diameter', value: '1,392,680 km' },
      { label: 'Surface Temp', value: '5,772 K' },
      { label: 'Light Travel', value: '8m 19s' },
    ],
    factsZh: [
      { label: '直径', value: '1,392,680 km' },
      { label: '表面温度', value: '5,772 K' },
      { label: '光行时间', value: '8 分 19 秒' },
    ],
  },
  {
    id: 'moon',
    nameEn: 'The Moon',
    nameZh: '月球',
    designation: 'Luna · Earth I',
    category: 'solar',
    mag: -12.6,
    spectralOrType: 'Natural Satellite',
    color: '#E5E7EB',
    accentColor: '#94A3B8',
    solarTargetId: 'moon',
    angularSize: '31.1′',
    summaryEn: 'Earth’s tidally locked companion, tracked with live geocentric distance, ecliptic latitude, and sunlit phase.',
    summaryZh: '地球的潮汐锁定天然卫星，实时计算月地距离与月相照明比例。',
    factsEn: [
      { label: 'Diameter', value: '3,474.8 km' },
      { label: 'Synodic Month', value: '29.53 days' },
      { label: 'Light Travel', value: '1.28 s' },
    ],
    factsZh: [
      { label: '直径', value: '3,474.8 km' },
      { label: '朔望周期', value: '29.53 天' },
      { label: '光行时间', value: '1.28 秒' },
    ],
  },
  {
    id: 'mercury',
    nameEn: 'Mercury',
    nameZh: '水星',
    designation: 'Planet I',
    category: 'solar',
    spectralOrType: 'Terrestrial Planet',
    color: '#B8B1A6',
    accentColor: '#78716C',
    solarTargetId: 'mercury',
    angularSize: '5″–13″',
    summaryEn: 'The innermost, swiftest world of the Solar System, visible low near the horizon shortly after sunset or before dawn.',
    summaryZh: '太阳系最内侧且公转最快的行星，常在日落后或日出前贴近地平线出现。',
    factsEn: [
      { label: 'Orbital Period', value: '87.97 days' },
      { label: 'Mean Radius', value: '2,439.7 km' },
      { label: 'Eccentricity', value: '0.2056' },
    ],
    factsZh: [
      { label: '公转周期', value: '87.97 天' },
      { label: '平均半径', value: '2,439.7 km' },
      { label: '偏心率', value: '0.2056' },
    ],
  },
  {
    id: 'venus',
    nameEn: 'Venus',
    nameZh: '金星',
    designation: 'Planet II',
    category: 'solar',
    spectralOrType: 'Terrestrial Planet',
    color: '#F3DFAC',
    accentColor: '#D97706',
    solarTargetId: 'venus',
    angularSize: '10″–66″',
    summaryEn: 'Shrouded in reflective sulfuric-acid clouds, Venus outshines every star and planet in Earth’s twilight sky.',
    summaryZh: '浓密反光云层使其成为除日月外夜空中最明亮的天体。',
    factsEn: [
      { label: 'Orbital Period', value: '224.7 days' },
      { label: 'Mean Radius', value: '6,051.8 km' },
      { label: 'Albedo', value: '0.76' },
    ],
    factsZh: [
      { label: '公转周期', value: '224.7 天' },
      { label: '平均半径', value: '6,051.8 km' },
      { label: '反照率', value: '0.76' },
    ],
  },
  {
    id: 'mars',
    nameEn: 'Mars',
    nameZh: '火星',
    designation: 'Planet IV',
    category: 'solar',
    spectralOrType: 'Terrestrial Planet',
    color: '#DC6B45',
    accentColor: '#9A3412',
    solarTargetId: 'mars',
    angularSize: '4″–25″',
    summaryEn: 'The iron-oxide desert planet, tracked along its eccentric J2000 orbit with live Earth-to-Mars light delay.',
    summaryZh: '富含氧化铁的红色行星，按 J2000 真实偏心轨道实时定位。',
    factsEn: [
      { label: 'Orbital Period', value: '686.98 days' },
      { label: 'Mean Radius', value: '3,389.5 km' },
      { label: 'Moons', value: 'Phobos, Deimos' },
    ],
    factsZh: [
      { label: '公转周期', value: '686.98 天' },
      { label: '平均半径', value: '3,389.5 km' },
      { label: '卫星', value: '火卫一、火卫二' },
    ],
  },
  {
    id: 'jupiter',
    nameEn: 'Jupiter',
    nameZh: '木星',
    designation: 'Planet V',
    category: 'solar',
    spectralOrType: 'Gas Giant',
    color: '#DFBE96',
    accentColor: '#B45309',
    solarTargetId: 'jupiter',
    angularSize: '30″–50″',
    summaryEn: 'The Solar System’s largest planet, exhibiting equatorial cloud belts and four bright Galilean moons in binoculars.',
    summaryZh: '太阳系体积最大的气态巨行星，双筒望远镜即可分辨其四颗伽利略卫星。',
    factsEn: [
      { label: 'Orbital Period', value: '11.86 years' },
      { label: 'Mean Radius', value: '69,911 km' },
      { label: 'Rotation', value: '9h 55m' },
    ],
    factsZh: [
      { label: '公转周期', value: '11.86 年' },
      { label: '平均半径', value: '69,911 km' },
      { label: '自转周期', value: '9 小时 55 分' },
    ],
  },
  {
    id: 'saturn',
    nameEn: 'Saturn',
    nameZh: '土星',
    designation: 'Planet VI',
    category: 'solar',
    spectralOrType: 'Ringed Gas Giant',
    color: '#EAD49B',
    accentColor: '#CA8A04',
    solarTargetId: 'saturn',
    angularSize: '15″–21″',
    summaryEn: 'Encircled by icy rings spanning 282,000 km, Saturn is an unmistakable pale-gold jewel in small telescopes.',
    summaryZh: '拥有横跨 28.2 万公里冰质光环的淡金色巨行星。',
    factsEn: [
      { label: 'Orbital Period', value: '29.45 years' },
      { label: 'Mean Radius', value: '58,232 km' },
      { label: 'Ring Span', value: '282,000 km' },
    ],
    factsZh: [
      { label: '公转周期', value: '29.45 年' },
      { label: '平均半径', value: '58,232 km' },
      { label: '光环跨度', value: '282,000 km' },
    ],
  },
  {
    id: 'uranus',
    nameEn: 'Uranus',
    nameZh: '天王星',
    designation: 'Planet VII',
    category: 'solar',
    spectralOrType: 'Ice Giant',
    color: '#8CD7DF',
    accentColor: '#0891B2',
    solarTargetId: 'uranus',
    angularSize: '3.7″',
    summaryEn: 'An ice giant tilted 97.8° onto its side, glowing a pale cyan-green from upper-atmosphere methane absorption.',
    summaryZh: '自转轴倾斜 97.8° 的冰巨星，因大气甲烷吸收红光而呈淡青色。',
    factsEn: [
      { label: 'Orbital Period', value: '84.0 years' },
      { label: 'Axial Tilt', value: '97.77°' },
      { label: 'Mean Radius', value: '25,362 km' },
    ],
    factsZh: [
      { label: '公转周期', value: '84.0 年' },
      { label: '轴倾角', value: '97.77°' },
      { label: '平均半径', value: '25,362 km' },
    ],
  },
  {
    id: 'neptune',
    nameEn: 'Neptune',
    nameZh: '海王星',
    designation: 'Planet VIII',
    category: 'solar',
    spectralOrType: 'Ice Giant',
    color: '#6088EB',
    accentColor: '#2563EB',
    solarTargetId: 'neptune',
    angularSize: '2.3″',
    summaryEn: 'The most distant major planet at 30 AU, swept by supersonic winds over 2,000 km/h in deep cobalt atmosphere.',
    summaryZh: '距太阳 30 天文单位的最外侧行星，大气风暴风速超过每小时 2,000 公里。',
    factsEn: [
      { label: 'Orbital Period', value: '164.8 years' },
      { label: 'Mean Radius', value: '24,622 km' },
      { label: 'Light Travel', value: '~4h 10m' },
    ],
    factsZh: [
      { label: '公转周期', value: '164.8 年' },
      { label: '平均半径', value: '24,622 km' },
      { label: '光行时间', value: '约 4 小时 10 分' },
    ],
  },
  {
    id: 'voyager1',
    nameEn: 'Voyager 1',
    nameZh: '旅行者 1 号',
    designation: 'NASA Interstellar Probe',
    category: 'solar',
    raDeg: 258.5,
    decDeg: 12.1,
    mag: 38,
    spectralOrType: 'Interstellar Spacecraft',
    constellation: 'Ophiuchus',
    color: '#93C5FD',
    accentColor: '#0A84FF',
    solarTargetId: 'voyager1',
    summaryEn: 'Humanity’s farthest emissary, cruising through interstellar medium past 166 AU in the direction of Ophiuchus.',
    summaryZh: '人类飞得最远的探测器，正朝蛇夫座方向在 166 天文单位外的星际空间航行。',
    factsEn: [
      { label: 'Launched', value: 'Sep 5, 1977' },
      { label: 'Speed', value: '16.9 km/s' },
      { label: 'One-Way Radio', value: '~23h 05m' },
    ],
    factsZh: [
      { label: '发射日期', value: '1977 年 9 月 5 日' },
      { label: '巡航速度', value: '16.9 km/s' },
      { label: '单程无线电', value: '约 23 小时 5 分' },
    ],
  },
  {
    id: 'earth',
    nameEn: 'Earth',
    nameZh: '地球',
    designation: 'Terra · Planet III',
    category: 'solar',
    spectralOrType: 'Terrestrial Planet',
    color: '#60A5FA',
    accentColor: '#2563EB',
    summaryEn: 'Our home planet orbiting the Sun at 1.000 AU (e = 0.0167), tilted 23.44° to produce seasons and tracked around the Earth–Moon barycenter.',
    summaryZh: '距太阳 1.000 天文单位的类地行星，自转轴倾角 23.44°，与月球共同绕地月质心运动。',
    factsEn: [
      { label: 'Semi-Major Axis', value: '1.0000 AU' },
      { label: 'Axial Tilt', value: '23.44°' },
      { label: 'Mean Speed', value: '29.78 km/s' },
    ],
    factsZh: [
      { label: '轨道半长轴', value: '1.0000 AU' },
      { label: '自转轴倾角', value: '23.44°' },
      { label: '平均公转速度', value: '29.78 km/s' },
    ],
  },
  {
    id: 'pluto',
    nameEn: 'Pluto',
    nameZh: '冥王星',
    designation: '134340 Pluto · Dwarf Planet',
    category: 'solar',
    spectralOrType: 'Kuiper Belt Dwarf Planet',
    color: '#D6C2AE',
    accentColor: '#A67C52',
    summaryEn: 'A resonant 2:3 Kuiper Belt dwarf planet on an eccentric (e = 0.249), 17.1° inclined orbit, partnered in a binary dance with Charon.',
    summaryZh: '位于柯伊伯带的矮行星，轨道偏心率 0.249、倾角 17.1°，与卡戎构成双星系统。',
    factsEn: [
      { label: 'Orbital Period', value: '247.9 years' },
      { label: 'Eccentricity', value: '0.2488' },
      { label: 'Inclination', value: '17.14°' },
    ],
    factsZh: [
      { label: '公转周期', value: '247.9 年' },
      { label: '偏心率', value: '0.2488' },
      { label: '轨道倾角', value: '17.14°' },
    ],
  },
  {
    id: 'ceres',
    nameEn: '1 Ceres',
    nameZh: '谷神星',
    designation: '1 Ceres · Dwarf Planet',
    category: 'solar',
    spectralOrType: 'Main-Belt Dwarf Planet',
    color: '#A8A29E',
    accentColor: '#78716C',
    summaryEn: 'The largest body in the main asteroid belt between Mars and Jupiter, accounting for roughly one-third of the belt’s total mass.',
    summaryZh: '火星与木星之间主小行星带中质量最大的天体与唯一矮行星。',
    factsEn: [
      { label: 'Semi-Major Axis', value: '2.767 AU' },
      { label: 'Orbital Period', value: '4.60 years' },
      { label: 'Inclination', value: '10.59°' },
    ],
    factsZh: [
      { label: '半长轴', value: '2.767 AU' },
      { label: '公转周期', value: '4.60 年' },
      { label: '轨道倾角', value: '10.59°' },
    ],
  },
  {
    id: 'vesta',
    nameEn: '4 Vesta',
    nameZh: '灶神星',
    designation: '4 Vesta · Asteroid',
    category: 'solar',
    spectralOrType: 'Differentiated Protoplanet',
    color: '#C7C1B8',
    accentColor: '#9CA3AF',
    summaryEn: 'The brightest main-belt asteroid and second most massive body in the belt, preserving a differentiated metallic core and silicate crust.',
    summaryZh: '主小行星带中最明亮的小行星，拥有分异金属核的古老原行星遗迹。',
    factsEn: [
      { label: 'Semi-Major Axis', value: '2.362 AU' },
      { label: 'Orbital Period', value: '3.63 years' },
      { label: 'Mean Radius', value: '262.7 km' },
    ],
    factsZh: [
      { label: '半长轴', value: '2.362 AU' },
      { label: '公转周期', value: '3.63 年' },
      { label: '平均半径', value: '262.7 km' },
    ],
  },
  {
    id: 'pallas',
    nameEn: '2 Pallas',
    nameZh: '智神星',
    designation: '2 Pallas · Asteroid',
    category: 'solar',
    spectralOrType: 'High-Inclination Asteroid',
    color: '#B4B9C2',
    accentColor: '#64748B',
    summaryEn: 'A massive main-belt asteroid notable for its steep 34.8° orbital inclination and pronounced eccentricity of 0.231.',
    summaryZh: '以高达 34.8° 的轨道倾角和 0.231 偏心率著称的大型主带小行星。',
    factsEn: [
      { label: 'Semi-Major Axis', value: '2.773 AU' },
      { label: 'Inclination', value: '34.83°' },
      { label: 'Eccentricity', value: '0.2305' },
    ],
    factsZh: [
      { label: '半长轴', value: '2.773 AU' },
      { label: '轨道倾角', value: '34.83°' },
      { label: '偏心率', value: '0.2305' },
    ],
  },
  {
    id: 'eris',
    nameEn: '136199 Eris',
    nameZh: '阋神星',
    designation: '136199 Eris · Dwarf Planet',
    category: 'solar',
    spectralOrType: 'Scattered-Disk Dwarf Planet',
    color: '#E2E8F0',
    accentColor: '#94A3B8',
    summaryEn: 'A highly inclined (44.0°), eccentric (e = 0.436) scattered-disk dwarf planet more massive than Pluto.',
    summaryZh: '轨道倾角达 44°、偏心率 0.436 的离散盘矮行星，质量略高于冥王星。',
    factsEn: [
      { label: 'Orbital Period', value: '559.1 years' },
      { label: 'Eccentricity', value: '0.436' },
      { label: 'Inclination', value: '44.04°' },
    ],
    factsZh: [
      { label: '公转周期', value: '559.1 年' },
      { label: '偏心率', value: '0.436' },
      { label: '轨道倾角', value: '44.04°' },
    ],
  },
  {
    id: 'halley',
    nameEn: '1P/Halley',
    nameZh: '哈雷彗星',
    designation: '1P/Halley · Periodic Comet',
    category: 'solar',
    spectralOrType: 'Retrograde Periodic Comet',
    color: '#7DD3FC',
    accentColor: '#0A84FF',
    summaryEn: 'The archetype short-period comet on a retrograde (i = 162.3°), ultra-eccentric (e = 0.967) orbit, plunging to 54.6 km/s at perihelion.',
    summaryZh: '逆行轨道（倾角 162.3°）、超高偏心率（e = 0.967）的著名周期彗星，近日点速度高达 54.6 km/s。',
    factsEn: [
      { label: 'Period', value: '75.3 years' },
      { label: 'Eccentricity', value: '0.9671' },
      { label: 'Next Perihelion', value: 'July 2061' },
    ],
    factsZh: [
      { label: '回归周期', value: '75.3 年' },
      { label: '偏心率', value: '0.9671' },
      { label: '下次近日点', value: '2061 年 7 月' },
    ],
  },
  {
    id: 'neowise',
    nameEn: 'C/2020 F3 (NEOWISE)',
    nameZh: '新智彗星 (NEOWISE)',
    designation: 'C/2020 F3 · Long-Period Comet',
    category: 'solar',
    spectralOrType: 'Retrograde Comet',
    color: '#BAE6FD',
    accentColor: '#FBBF24',
    summaryEn: 'Visible to the naked eye in July 2020, NEOWISE follows a highly elongated retrograde ellipse (e = 0.9992, i = 128.9°). It passes within 0.295 AU of the Sun.',
    summaryZh: '新智彗星在 2020 年 7 月肉眼可见。它沿非常狭长的逆行椭圆运行（e = 0.9992，倾角 128.9°），近日点距太阳约 0.295 天文单位。',
    factsEn: [
      { label: 'Perihelion', value: '0.295 AU' },
      { label: 'Eccentricity', value: '0.9992' },
      { label: 'Inclination', value: '128.94°' },
    ],
    factsZh: [
      { label: '近日点', value: '0.295 AU' },
      { label: '偏心率', value: '0.9992' },
      { label: '轨道倾角', value: '128.94°' },
    ],
  },
  {
    id: 'oumuamua',
    nameEn: '1I/ʻOumuamua',
    nameZh: '奥陌陌 (1I/ʻOumuamua)',
    designation: '1I/2017 U1 · Interstellar',
    category: 'solar',
    spectralOrType: 'Hyperbolic Interstellar Object',
    color: '#FCA5A5',
    accentColor: '#EF4444',
    summaryEn: 'The first confirmed interstellar visitor detected passing through the Solar System on an unbound hyperbolic trajectory (e = 1.201, v∞ ≈ 26.4 km/s).',
    summaryZh: '人类发现的首颗星际天体，以双曲线逃逸轨道（e = 1.201）掠过内太阳系。',
    factsEn: [
      { label: 'Trajectory', value: 'Hyperbolic (e = 1.201)' },
      { label: 'Perihelion', value: '0.256 AU (Sep 2017)' },
      { label: 'Peak Speed', value: '≈87 km/s' },
    ],
    factsZh: [
      { label: '轨道类型', value: '双曲线 (e = 1.201)' },
      { label: '近日点', value: '0.256 AU (2017年9月)' },
      { label: '峰值速度', value: '约 87 km/s' },
    ],
  },

  // ================= MAJOR STARS =================
  {
    id: 'sirius',
    nameEn: 'Sirius',
    nameZh: '天狼星',
    designation: 'α Canis Majoris',
    category: 'star',
    raDeg: 101.287,
    decDeg: -16.716,
    mag: -1.46,
    distanceLy: 8.6,
    spectralOrType: 'A1V Binary Star',
    constellation: 'Canis Major',
    color: '#CFE4FF',
    summaryEn: 'The brightest star in Earth’s night sky, an intensely luminous blue-white binary only 8.6 light-years away.',
    summaryZh: '夜空中最亮的恒星，距离地球仅 8.6 光年的蓝白色双星系统。',
    factsEn: [
      { label: 'Distance', value: '8.60 ly' },
      { label: 'Spectral Class', value: 'A1V + DA2' },
      { label: 'Luminosity', value: '25.4 L☉' },
    ],
    factsZh: [
      { label: '距离', value: '8.60 光年' },
      { label: '光谱型', value: 'A1V + DA2' },
      { label: '光度', value: '25.4 倍太阳' },
    ],
  },
  {
    id: 'canopus',
    nameEn: 'Canopus',
    nameZh: '老人星',
    designation: 'α Carinae',
    category: 'star',
    raDeg: 95.988,
    decDeg: -52.696,
    mag: -0.74,
    distanceLy: 310,
    spectralOrType: 'A9II Bright Giant',
    constellation: 'Carina',
    color: '#F5F7FF',
    summaryEn: 'The second-brightest star in the sky and primary southern navigation beacon used by interplanetary spacecraft.',
    summaryZh: '全天第二亮恒星，也是深空航天器常用的南天导航基准星。',
    factsEn: [
      { label: 'Distance', value: '310 ly' },
      { label: 'Luminosity', value: '10,700 L☉' },
      { label: 'Constellation', value: 'Carina' },
    ],
    factsZh: [
      { label: '距离', value: '310 光年' },
      { label: '光度', value: '10,700 倍太阳' },
      { label: '所属星座', value: '船底座' },
    ],
  },
  {
    id: 'arcturus',
    nameEn: 'Arcturus',
    nameZh: '大角星',
    designation: 'α Boötis',
    category: 'star',
    raDeg: 213.915,
    decDeg: 19.182,
    mag: -0.05,
    distanceLy: 36.7,
    spectralOrType: 'K1.5III Orange Giant',
    constellation: 'Boötes',
    color: '#FFCA8A',
    summaryEn: 'Brightest star in the northern celestial hemisphere, an ancient orange giant sweeping across the Galactic disk.',
    summaryZh: '北天最亮的恒星，一颗正穿越银河盘面的古老橙色巨星。',
    factsEn: [
      { label: 'Distance', value: '36.7 ly' },
      { label: 'Radius', value: '25.4 R☉' },
      { label: 'Constellation', value: 'Boötes' },
    ],
    factsZh: [
      { label: '距离', value: '36.7 光年' },
      { label: '半径', value: '25.4 倍太阳' },
      { label: '所属星座', value: '牧夫座' },
    ],
  },
  {
    id: 'vega',
    nameEn: 'Vega',
    nameZh: '织女星',
    designation: 'α Lyrae',
    category: 'star',
    raDeg: 279.235,
    decDeg: 38.784,
    mag: 0.03,
    distanceLy: 25.04,
    spectralOrType: 'A0V Rapid Rotator',
    constellation: 'Lyra',
    color: '#D4E7FF',
    summaryEn: 'Cornerstone of the Summer Triangle and historical zero-point of astronomical magnitude calibration.',
    summaryZh: '夏季大三角顶点之一，曾是天文星等零点标定基准星。',
    factsEn: [
      { label: 'Distance', value: '25.0 ly' },
      { label: 'Rotation', value: '12.5 hours' },
      { label: 'Constellation', value: 'Lyra' },
    ],
    factsZh: [
      { label: '距离', value: '25.0 光年' },
      { label: '自转周期', value: '12.5 小时' },
      { label: '所属星座', value: '天琴座' },
    ],
  },
  {
    id: 'capella',
    nameEn: 'Capella',
    nameZh: '五车二',
    designation: 'α Aurigae',
    category: 'star',
    raDeg: 79.172,
    decDeg: 45.998,
    mag: 0.08,
    distanceLy: 42.9,
    spectralOrType: 'G8III + G0III Quadruple',
    constellation: 'Auriga',
    color: '#FFE9B8',
    summaryEn: 'A golden quadruple star system dominated by two matched yellow giants orbiting each other every 104 days.',
    summaryZh: '由两颗金黄色巨星主导的四合星系统，互绕周期 104 天。',
    factsEn: [
      { label: 'Distance', value: '42.9 ly' },
      { label: 'System', value: 'Quadruple star' },
      { label: 'Constellation', value: 'Auriga' },
    ],
    factsZh: [
      { label: '距离', value: '42.9 光年' },
      { label: '星系结构', value: '四合星' },
      { label: '所属星座', value: '御夫座' },
    ],
  },
  {
    id: 'rigel',
    nameEn: 'Rigel',
    nameZh: '参宿七',
    designation: 'β Orionis',
    category: 'star',
    raDeg: 78.634,
    decDeg: -8.202,
    mag: 0.13,
    distanceLy: 863,
    spectralOrType: 'B8Ia Blue Supergiant',
    constellation: 'Orion',
    color: '#B6D5FF',
    summaryEn: 'Orion’s blazing blue-white supergiant foot, radiating roughly 120,000 times the energy of our Sun.',
    summaryZh: '猎户座西南角的蓝超巨星，辐射能量约为太阳的 12 万倍。',
    factsEn: [
      { label: 'Distance', value: '863 ly' },
      { label: 'Luminosity', value: '~120,000 L☉' },
      { label: 'Constellation', value: 'Orion' },
    ],
    factsZh: [
      { label: '距离', value: '863 光年' },
      { label: '光度', value: '约 120,000 倍太阳' },
      { label: '所属星座', value: '猎户座' },
    ],
  },
  {
    id: 'betelgeuse',
    nameEn: 'Betelgeuse',
    nameZh: '参宿四',
    designation: 'α Orionis',
    category: 'star',
    raDeg: 88.793,
    decDeg: 7.407,
    mag: 0.42,
    distanceLy: 548,
    spectralOrType: 'M1-2 Red Supergiant',
    constellation: 'Orion',
    color: '#FF9868',
    summaryEn: 'An immense pulsating red supergiant marking Orion’s shoulder—large enough to swallow Jupiter’s orbit.',
    summaryZh: '猎户座东北肩上的巨大红超巨星，体积足以吞没木星轨道。',
    factsEn: [
      { label: 'Distance', value: '~548 ly' },
      { label: 'Radius', value: '~764 R☉' },
      { label: 'Constellation', value: 'Orion' },
    ],
    factsZh: [
      { label: '距离', value: '约 548 光年' },
      { label: '半径', value: '约 764 倍太阳' },
      { label: '所属星座', value: '猎户座' },
    ],
  },
  {
    id: 'procyon',
    nameEn: 'Procyon',
    nameZh: '南河三',
    designation: 'α Canis Minoris',
    category: 'star',
    raDeg: 114.825,
    decDeg: 5.225,
    mag: 0.34,
    distanceLy: 11.46,
    spectralOrType: 'F5IV-V Subgiant',
    constellation: 'Canis Minor',
    color: '#FFF4DC',
    summaryEn: 'One of Earth’s closest luminous neighbors and anchor of the Winter Triangle alongside Sirius and Betelgeuse.',
    summaryZh: '冬季大三角的顶点之一，距离地球仅 11.5 光年的黄白色次巨星。',
    factsEn: [
      { label: 'Distance', value: '11.5 ly' },
      { label: 'Spectral Class', value: 'F5IV-V' },
      { label: 'Constellation', value: 'Canis Minor' },
    ],
    factsZh: [
      { label: '距离', value: '11.5 光年' },
      { label: '光谱型', value: 'F5IV-V' },
      { label: '所属星座', value: '小犬座' },
    ],
  },
  {
    id: 'altair',
    nameEn: 'Altair',
    nameZh: '牛郎星',
    designation: 'α Aquilae',
    category: 'star',
    raDeg: 297.696,
    decDeg: 8.868,
    mag: 0.76,
    distanceLy: 16.73,
    spectralOrType: 'A7V Oblate Star',
    constellation: 'Aquila',
    color: '#E6F0FF',
    summaryEn: 'Spinning once every 9 hours, Altair bulges 20% wider at its equator than at its poles.',
    summaryZh: '每 9 小时自转一周的快速旋转恒星，赤道半径比极半径宽出约 20%。',
    factsEn: [
      { label: 'Distance', value: '16.7 ly' },
      { label: 'Rotation', value: '8.9 hours' },
      { label: 'Constellation', value: 'Aquila' },
    ],
    factsZh: [
      { label: '距离', value: '16.7 光年' },
      { label: '自转周期', value: '8.9 小时' },
      { label: '所属星座', value: '天鹰座' },
    ],
  },
  {
    id: 'aldebaran',
    nameEn: 'Aldebaran',
    nameZh: '毕宿五',
    designation: 'α Tauri',
    category: 'star',
    raDeg: 68.98,
    decDeg: 16.509,
    mag: 0.86,
    distanceLy: 65.3,
    spectralOrType: 'K5III Orange Giant',
    constellation: 'Taurus',
    color: '#FFB47B',
    summaryEn: 'The fiery amber eye of Taurus, sitting in the foreground of the Hyades open star cluster.',
    summaryZh: '金牛座耀眼的橙红之眼，位于毕星团前景方向。',
    factsEn: [
      { label: 'Distance', value: '65.3 ly' },
      { label: 'Radius', value: '44 R☉' },
      { label: 'Constellation', value: 'Taurus' },
    ],
    factsZh: [
      { label: '距离', value: '65.3 光年' },
      { label: '半径', value: '44 倍太阳' },
      { label: '所属星座', value: '金牛座' },
    ],
  },
  {
    id: 'antares',
    nameEn: 'Antares',
    nameZh: '心宿二',
    designation: 'α Scorpii',
    category: 'star',
    raDeg: 247.352,
    decDeg: -26.432,
    mag: 0.96,
    distanceLy: 550,
    spectralOrType: 'M1.5Iab Red Supergiant',
    constellation: 'Scorpius',
    color: '#FF8559',
    summaryEn: 'The ruby heart of Scorpius, whose name means “Rival of Mars” for its deep crimson glow near the ecliptic.',
    summaryZh: '天蝎座炽红的心脏，因在黄道附近色泽如火星而被称为“火星对手”。',
    factsEn: [
      { label: 'Distance', value: '550 ly' },
      { label: 'Radius', value: '~680 R☉' },
      { label: 'Constellation', value: 'Scorpius' },
    ],
    factsZh: [
      { label: '距离', value: '550 光年' },
      { label: '半径', value: '约 680 倍太阳' },
      { label: '所属星座', value: '天蝎座' },
    ],
  },
  {
    id: 'spica',
    nameEn: 'Spica',
    nameZh: '角宿一',
    designation: 'α Virginis',
    category: 'star',
    raDeg: 201.298,
    decDeg: -11.161,
    mag: 0.97,
    distanceLy: 250,
    spectralOrType: 'B1III-IV Close Binary',
    constellation: 'Virgo',
    color: '#B5D2FF',
    summaryEn: 'Two hot blue giant stars locked in a tight 4-day dance so close that gravity distorts both into eggs.',
    summaryZh: '两颗炙热蓝巨星组成的密近双星，互绕周期仅 4 天。',
    factsEn: [
      { label: 'Distance', value: '250 ly' },
      { label: 'Orbital Period', value: '4.01 days' },
      { label: 'Constellation', value: 'Virgo' },
    ],
    factsZh: [
      { label: '距离', value: '250 光年' },
      { label: '双星周期', value: '4.01 天' },
      { label: '所属星座', value: '室女座' },
    ],
  },
  {
    id: 'deneb',
    nameEn: 'Deneb',
    nameZh: '天津四',
    designation: 'α Cygni',
    category: 'star',
    raDeg: 310.358,
    decDeg: 45.28,
    mag: 1.25,
    distanceLy: 2615,
    spectralOrType: 'A2Ia White Supergiant',
    constellation: 'Cygnus',
    color: '#E5F0FF',
    summaryEn: 'One of the most intrinsically luminous stars visible to the unaided eye, shining across 2,600 light-years.',
    summaryZh: '肉眼可见光度最高的恒星之一，横跨 2,600 光年仍闪耀天鹅座之尾。',
    factsEn: [
      { label: 'Distance', value: '~2,615 ly' },
      { label: 'Luminosity', value: '~196,000 L☉' },
      { label: 'Constellation', value: 'Cygnus' },
    ],
    factsZh: [
      { label: '距离', value: '约 2,615 光年' },
      { label: '光度', value: '约 196,000 倍太阳' },
      { label: '所属星座', value: '天鹅座' },
    ],
  },
  {
    id: 'polaris',
    nameEn: 'Polaris',
    nameZh: '北极星',
    designation: 'α Ursae Minoris',
    category: 'star',
    raDeg: 37.954,
    decDeg: 89.264,
    mag: 1.98,
    distanceLy: 433,
    spectralOrType: 'F7Ib Cepheid Supergiant',
    constellation: 'Ursa Minor',
    color: '#FFF2CC',
    summaryEn: 'Our northern celestial pole star—a pulsating yellow Cepheid supergiant situated within 0.74° of true north.',
    summaryZh: '距北天极仅 0.74° 的黄超巨星与造父变星，数百年来指引北方航向。',
    factsEn: [
      { label: 'Distance', value: '433 ly' },
      { label: 'Polar Offset', value: '0.74°' },
      { label: 'Constellation', value: 'Ursa Minor' },
    ],
    factsZh: [
      { label: '距离', value: '433 光年' },
      { label: '极轴偏移', value: '0.74°' },
      { label: '所属星座', value: '小熊座' },
    ],
  },
  {
    id: 'alpha-centauri',
    nameEn: 'Alpha Centauri',
    nameZh: '半人马座 α（南门二）',
    designation: 'α Centauri AB',
    category: 'star',
    raDeg: 219.902,
    decDeg: -60.834,
    mag: -0.27,
    distanceLy: 4.37,
    spectralOrType: 'G2V + K1V Triple System',
    constellation: 'Centaurus',
    color: '#FFF0C2',
    summaryEn: 'The nearest star system to Earth, comprising Sun-like stars A & B plus red dwarf Proxima Centauri at 4.24 ly.',
    summaryZh: '距离太阳系最近的恒星系统，包含类太阳双星与 4.24 光年外的比邻星。',
    factsEn: [
      { label: 'Distance', value: '4.37 ly' },
      { label: 'Spectral Class', value: 'G2V + K1V' },
      { label: 'Constellation', value: 'Centaurus' },
    ],
    factsZh: [
      { label: '距离', value: '4.37 光年' },
      { label: '光谱型', value: 'G2V + K1V' },
      { label: '所属星座', value: '半人马座' },
    ],
  },
  {
    id: 'fomalhaut',
    nameEn: 'Fomalhaut',
    nameZh: '北落师门',
    designation: 'α Piscis Austrini',
    category: 'star',
    raDeg: 344.413,
    decDeg: -29.622,
    mag: 1.16,
    distanceLy: 25.1,
    spectralOrType: 'A3V Debris-Disk Star',
    constellation: 'Piscis Austrinus',
    color: '#DDEEFF',
    summaryEn: 'A solitary bright autumn star encircled by a massive icy Kuiper-like debris ring imaged directly by JWST.',
    summaryZh: '秋夜南天的孤星，周围环绕着韦伯望远镜直接成像的庞大尘埃碎片盘。',
    factsEn: [
      { label: 'Distance', value: '25.1 ly' },
      { label: 'Age', value: '~440 Myr' },
      { label: 'Constellation', value: 'Piscis Austrinus' },
    ],
    factsZh: [
      { label: '距离', value: '25.1 光年' },
      { label: '年龄', value: '约 4.4 亿年' },
      { label: '所属星座', value: '南鱼座' },
    ],
  },

  // ================= CONSTELLATIONS =================
  {
    id: 'const-orion',
    nameEn: 'Orion',
    nameZh: '猎户座',
    designation: 'Ori · The Hunter',
    category: 'constellation',
    raDeg: 83.8,
    decDeg: 0.5,
    spectralOrType: 'Equatorial Constellation',
    color: '#7DD3FC',
    summaryEn: 'Straddling the celestial equator, Orion’s hourglass frame and three-star belt are recognizable from every inhabited continent.',
    summaryZh: '横跨天球赤道的标志性星座，其三星腰带在全球各地皆可轻松辨认。',
    factsEn: [
      { label: 'Area', value: '594 sq deg' },
      { label: 'Brightest', value: 'Rigel (0.13)' },
      { label: 'Best Season', value: 'Jan–Mar' },
    ],
    factsZh: [
      { label: '天区面积', value: '594 平方度' },
      { label: '最亮星', value: '参宿七 (0.13)' },
      { label: '最佳观测季', value: '1–3 月' },
    ],
  },
  {
    id: 'const-ursa-major',
    nameEn: 'Ursa Major',
    nameZh: '大熊座',
    designation: 'UMa · The Great Bear',
    category: 'constellation',
    raDeg: 178.0,
    decDeg: 55.0,
    spectralOrType: 'Northern Constellation',
    color: '#93C5FD',
    summaryEn: 'Home to the Big Dipper asterism, whose pointer stars Dubhe and Merak lead straight to Polaris.',
    summaryZh: '包含著名的北斗七星，天枢与天璇连线直指北极星。',
    factsEn: [
      { label: 'Area', value: '1,280 sq deg' },
      { label: 'Brightest', value: 'Alioth (1.77)' },
      { label: 'Rank', value: '3rd largest' },
    ],
    factsZh: [
      { label: '天区面积', value: '1,280 平方度' },
      { label: '最亮星', value: '玉衡 (1.77)' },
      { label: '面积排名', value: '全天第 3' },
    ],
  },
  {
    id: 'const-cassiopeia',
    nameEn: 'Cassiopeia',
    nameZh: '仙后座',
    designation: 'Cas · The Queen',
    category: 'constellation',
    raDeg: 15.0,
    decDeg: 60.0,
    spectralOrType: 'Circumpolar Northern',
    color: '#A5B4FC',
    summaryEn: 'A bold “W” embedded directly in the northern Milky Way, rich with open star clusters.',
    summaryZh: '镶嵌在北天银河中的醒目 W 形星座，富含疏散星团。',
    factsEn: [
      { label: 'Area', value: '598 sq deg' },
      { label: 'Brightest', value: 'Schedar (2.23)' },
      { label: 'Best Season', value: 'Oct–Dec' },
    ],
    factsZh: [
      { label: '天区面积', value: '598 平方度' },
      { label: '最亮星', value: '王良四 (2.23)' },
      { label: '最佳观测季', value: '10–12 月' },
    ],
  },
  {
    id: 'const-cygnus',
    nameEn: 'Cygnus',
    nameZh: '天鹅座',
    designation: 'Cyg · Northern Cross',
    category: 'constellation',
    raDeg: 306.0,
    decDeg: 41.0,
    spectralOrType: 'Milky Way Constellation',
    color: '#7DD3FC',
    summaryEn: 'Soaring down the dense central plane of the summer Milky Way, anchored by Deneb and gold-blue binary Albireo.',
    summaryZh: '展翅飞翔于夏季银河主干上的星座，由天津四与双星辇道增七勾勒而成。',
    factsEn: [
      { label: 'Area', value: '804 sq deg' },
      { label: 'Brightest', value: 'Deneb (1.25)' },
      { label: 'Best Season', value: 'Jul–Oct' },
    ],
    factsZh: [
      { label: '天区面积', value: '804 平方度' },
      { label: '最亮星', value: '天津四 (1.25)' },
      { label: '最佳观测季', value: '7–10 月' },
    ],
  },
  {
    id: 'const-crux',
    nameEn: 'Crux',
    nameZh: '南十字座',
    designation: 'Cru · Southern Cross',
    category: 'constellation',
    raDeg: 186.5,
    decDeg: -60.2,
    spectralOrType: 'Southern Constellation',
    color: '#93C5FD',
    summaryEn: 'Smallest yet most iconic southern constellation, pointing directly toward the South Celestial Pole.',
    summaryZh: '面积最小却最富盛名的南天星座，长轴指向南天极。',
    factsEn: [
      { label: 'Area', value: '68 sq deg' },
      { label: 'Brightest', value: 'Acrux (0.76)' },
      { label: 'Best Season', value: 'Apr–Jun' },
    ],
    factsZh: [
      { label: '天区面积', value: '68 平方度' },
      { label: '最亮星', value: '十字架二 (0.76)' },
      { label: '最佳观测季', value: '4–6 月' },
    ],
  },

  ...ZODIAC_CATALOG,

  // ================= GALAXIES =================
  {
    id: 'm31',
    nameEn: 'Andromeda Galaxy',
    nameZh: '仙女座星系',
    designation: 'M31 · NGC 224',
    category: 'galaxy',
    raDeg: 10.685,
    decDeg: 41.269,
    mag: 3.44,
    distanceLy: 2537000,
    spectralOrType: 'SA(s)b Spiral Galaxy',
    constellation: 'Andromeda',
    color: '#E2D9FF',
    accentColor: '#818CF8',
    angularSize: '178′ × 63′',
    summaryEn: 'Our nearest giant spiral neighbor (~1 trillion stars), visible to the naked eye under dark skies at 2.5 million light-years.',
    summaryZh: '距银河系最近的大型旋涡星系，包含约一万亿颗恒星，暗夜肉眼可见。',
    factsEn: [
      { label: 'Distance', value: '2.54M ly' },
      { label: 'Diameter', value: '152,000 ly' },
      { label: 'Apparent Size', value: '3° × 1°' },
    ],
    factsZh: [
      { label: '距离', value: '254 万光年' },
      { label: '直径', value: '15.2 万光年' },
      { label: '视大小', value: '3° × 1°' },
    ],
  },
  {
    id: 'm33',
    nameEn: 'Triangulum Galaxy',
    nameZh: '三角座星系',
    designation: 'M33 · NGC 598',
    category: 'galaxy',
    raDeg: 23.462,
    decDeg: 30.66,
    mag: 5.72,
    distanceLy: 2730000,
    spectralOrType: 'SA(s)cd Spiral Galaxy',
    constellation: 'Triangulum',
    color: '#C7D2FE',
    accentColor: '#6366F1',
    angularSize: '71′ × 42′',
    summaryEn: 'Third-largest member of the Local Group, showcasing face-on spiral arms laced with star-forming H II regions.',
    summaryZh: '本星系群第三大成员，正面舒展的旋臂点缀着大量恒星诞生区。',
    factsEn: [
      { label: 'Distance', value: '2.73M ly' },
      { label: 'Diameter', value: '61,100 ly' },
      { label: 'Magnitude', value: '5.72' },
    ],
    factsZh: [
      { label: '距离', value: '273 万光年' },
      { label: '直径', value: '6.1 万光年' },
      { label: '星等', value: '5.72' },
    ],
  },
  {
    id: 'm51',
    nameEn: 'Whirlpool Galaxy',
    nameZh: '涡状星系',
    designation: 'M51 · NGC 5194',
    category: 'galaxy',
    raDeg: 202.47,
    decDeg: 47.195,
    mag: 8.4,
    distanceLy: 23500000,
    spectralOrType: 'Grand-Design Spiral',
    constellation: 'Canes Venatici',
    color: '#DDD6FE',
    accentColor: '#A78BFA',
    angularSize: '11.2′ × 6.9′',
    summaryEn: 'A textbook grand-design spiral interacting gravitationally with its companion NGC 5195 near the handle of the Big Dipper.',
    summaryZh: '位于北斗斗柄附近的经典宏伟旋涡星系，正与伴星系 NGC 5195 发生引力潮汐作用。',
    factsEn: [
      { label: 'Distance', value: '23.5M ly' },
      { label: 'Diameter', value: '76,900 ly' },
      { label: 'Magnitude', value: '8.4' },
    ],
    factsZh: [
      { label: '距离', value: '2,350 万光年' },
      { label: '直径', value: '7.7 万光年' },
      { label: '星等', value: '8.4' },
    ],
  },
  {
    id: 'm104',
    nameEn: 'Sombrero Galaxy',
    nameZh: '草帽星系',
    designation: 'M104 · NGC 4594',
    category: 'galaxy',
    raDeg: 189.998,
    decDeg: -11.623,
    mag: 8.0,
    distanceLy: 29300000,
    spectralOrType: 'Edge-On Spiral Galaxy',
    constellation: 'Virgo',
    color: '#FEF3C7',
    accentColor: '#F59E0B',
    angularSize: '8.7′ × 3.5′',
    summaryEn: 'Viewed nearly edge-on, M104 displays a luminous central bulge bisected by a crisp dark equatorial dust lane.',
    summaryZh: '近乎侧向地球的星系，明亮核球被清晰的暗色尘埃带横穿。',
    factsEn: [
      { label: 'Distance', value: '29.3M ly' },
      { label: 'Diameter', value: '49,000 ly' },
      { label: 'Magnitude', value: '8.0' },
    ],
    factsZh: [
      { label: '距离', value: '2,930 万光年' },
      { label: '直径', value: '4.9 万光年' },
      { label: '星等', value: '8.0' },
    ],
  },
  {
    id: 'lmc',
    nameEn: 'Large Magellanic Cloud',
    nameZh: '大麦哲伦星系',
    designation: 'LMC · ESO 56-115',
    category: 'galaxy',
    raDeg: 80.894,
    decDeg: -69.756,
    mag: 0.9,
    distanceLy: 163000,
    spectralOrType: 'Magellanic Spiral Satellite',
    constellation: 'Dorado / Mensa',
    color: '#DBEAFE',
    accentColor: '#60A5FA',
    angularSize: '10.7° × 9.1°',
    summaryEn: 'A luminous satellite galaxy of the Milky Way dominating the deep southern sky and hosting the Tarantula Nebula.',
    summaryZh: '南天夜空最壮观的银河系伴星系，孕育着巨大的蜘蛛星云。',
    factsEn: [
      { label: 'Distance', value: '163,000 ly' },
      { label: 'Diameter', value: '32,200 ly' },
      { label: 'Magnitude', value: '0.9' },
    ],
    factsZh: [
      { label: '距离', value: '16.3 万光年' },
      { label: '直径', value: '3.2 万光年' },
      { label: '星等', value: '0.9' },
    ],
  },

  // ================= NEBULAE =================
  {
    id: 'm42',
    nameEn: 'Orion Nebula',
    nameZh: '猎户座大星云',
    designation: 'M42 · NGC 1976',
    category: 'nebula',
    raDeg: 83.822,
    decDeg: -5.391,
    mag: 4.0,
    distanceLy: 1344,
    spectralOrType: 'Diffuse Emission Nebula',
    constellation: 'Orion',
    color: '#F472B6',
    accentColor: '#0A84FF',
    angularSize: '85′ × 60′',
    summaryEn: 'The closest massive star-forming nursery to Earth, glowing softly to the unaided eye in Orion’s sword.',
    summaryZh: '距地球最近的大质量恒星诞生摇篮，位于猎户座佩剑中央，肉眼可见。',
    factsEn: [
      { label: 'Distance', value: '1,344 ly' },
      { label: 'Span', value: '24 ly across' },
      { label: 'Core Stars', value: 'Trapezium Cluster' },
    ],
    factsZh: [
      { label: '距离', value: '1,344 光年' },
      { label: '跨度', value: '24 光年' },
      { label: '核心星群', value: '四边形星团' },
    ],
  },
  {
    id: 'm8',
    nameEn: 'Lagoon Nebula',
    nameZh: '礁湖星云',
    designation: 'M8 · NGC 6523',
    category: 'nebula',
    raDeg: 270.904,
    decDeg: -24.387,
    mag: 6.0,
    distanceLy: 4100,
    spectralOrType: 'Giant H II Emission Cloud',
    constellation: 'Sagittarius',
    color: '#FB7185',
    accentColor: '#F59E0B',
    angularSize: '90′ × 40′',
    summaryEn: 'A sprawling interstellar cloud near the Galactic Center bisected by a dark dust lane and illuminated by young O-type stars.',
    summaryZh: '位于人马座银河中心方向的巨大电离氢云，被新生炽热恒星点亮。',
    factsEn: [
      { label: 'Distance', value: '4,100 ly' },
      { label: 'Span', value: '110 × 50 ly' },
      { label: 'Magnitude', value: '6.0' },
    ],
    factsZh: [
      { label: '距离', value: '4,100 光年' },
      { label: '跨度', value: '110 × 50 光年' },
      { label: '星等', value: '6.0' },
    ],
  },
  {
    id: 'm57',
    nameEn: 'Ring Nebula',
    nameZh: '环状星云',
    designation: 'M57 · NGC 6720',
    category: 'nebula',
    raDeg: 283.396,
    decDeg: 33.029,
    mag: 8.8,
    distanceLy: 2567,
    spectralOrType: 'Planetary Nebula',
    constellation: 'Lyra',
    color: '#2DD4BF',
    accentColor: '#F472B6',
    angularSize: '1.4′ × 1.0′',
    summaryEn: 'A glowing ionized shell expelled by a dying Sun-like star in Lyra, revealing a hot white dwarf at its center.',
    summaryZh: '天琴座内一颗类太阳恒星晚年抛射出的发光气体环壳，中心隐现炽热白矮星。',
    factsEn: [
      { label: 'Distance', value: '2,567 ly' },
      { label: 'Diameter', value: '2.6 ly' },
      { label: 'Magnitude', value: '8.8' },
    ],
    factsZh: [
      { label: '距离', value: '2,567 光年' },
      { label: '直径', value: '2.6 光年' },
      { label: '星等', value: '8.8' },
    ],
  },
  {
    id: 'm1',
    nameEn: 'Crab Nebula',
    nameZh: '蟹状星云',
    designation: 'M1 · NGC 1952',
    category: 'nebula',
    raDeg: 83.633,
    decDeg: 22.015,
    mag: 8.4,
    distanceLy: 6500,
    spectralOrType: 'Supernova Remnant & Pulsar',
    constellation: 'Taurus',
    color: '#0A84FF',
    accentColor: '#F97316',
    angularSize: '6′ × 4′',
    summaryEn: 'Expanding debris of the bright supernova recorded in 1054 AD, powered by a pulsar spinning 30 times every second.',
    summaryZh: '公元 1054 年天关客星超新星爆发的遗迹，中心脉冲星每秒自转 30 次。',
    factsEn: [
      { label: 'Distance', value: '6,500 ly' },
      { label: 'Supernova', value: '1054 AD' },
      { label: 'Pulsar Rate', value: '30.2 Hz' },
    ],
    factsZh: [
      { label: '距离', value: '6,500 光年' },
      { label: '爆发年份', value: '公元 1054 年' },
      { label: '脉冲频率', value: '30.2 Hz' },
    ],
  },
  {
    id: 'm16',
    nameEn: 'Eagle Nebula',
    nameZh: '鹰状星云',
    designation: 'M16 · NGC 6611',
    category: 'nebula',
    raDeg: 274.7,
    decDeg: -13.817,
    mag: 6.0,
    distanceLy: 5700,
    spectralOrType: 'Emission Nebula & Open Cluster',
    constellation: 'Serpens',
    color: '#F59E0B',
    accentColor: '#0A84FF',
    angularSize: '35′ × 28′',
    summaryEn: 'Active star-forming region housing the towering molecular gas columns known as the Pillars of Creation.',
    summaryZh: '孕育着著名“创生之柱”分子气体柱的活跃恒星诞生星云。',
    factsEn: [
      { label: 'Distance', value: '5,700 ly' },
      { label: 'Span', value: '70 × 55 ly' },
      { label: 'Magnitude', value: '6.0' },
    ],
    factsZh: [
      { label: '距离', value: '5,700 光年' },
      { label: '跨度', value: '70 × 55 光年' },
      { label: '星等', value: '6.0' },
    ],
  },
  {
    id: 'ngc3372',
    nameEn: 'Carina Nebula',
    nameZh: '船底座大星云',
    designation: 'NGC 3372',
    category: 'nebula',
    raDeg: 161.265,
    decDeg: -59.868,
    mag: 1.0,
    distanceLy: 8500,
    spectralOrType: 'Giant Emission Nebula',
    constellation: 'Carina',
    color: '#FB923C',
    accentColor: '#0A84FF',
    angularSize: '120′ × 120′',
    summaryEn: 'One of the largest diffuse nebulae in our sky—four times wider than Orion Nebula—home to hypergiant Eta Carinae.',
    summaryZh: '全天最庞大的弥漫星云之一，视面积为猎户座星云四倍，内含海山二特超巨星。',
    factsEn: [
      { label: 'Distance', value: '8,500 ly' },
      { label: 'Span', value: '300 ly' },
      { label: 'Magnitude', value: '1.0' },
    ],
    factsZh: [
      { label: '距离', value: '8,500 光年' },
      { label: '跨度', value: '300 光年' },
      { label: '星等', value: '1.0' },
    ],
  },

  // ================= STAR CLUSTERS =================
  {
    id: 'm45',
    nameEn: 'Pleiades',
    nameZh: '昴星团（七姊妹）',
    designation: 'M45 · Seven Sisters',
    category: 'cluster',
    raDeg: 56.75,
    decDeg: 24.117,
    mag: 1.6,
    distanceLy: 444,
    spectralOrType: 'Open Star Cluster',
    constellation: 'Taurus',
    color: '#7DD3FC',
    accentColor: '#BAE6FD',
    angularSize: '110′',
    summaryEn: 'A shimmering cluster of hot, young blue B-type stars passing through a veil of wispy interstellar reflection dust.',
    summaryZh: '金牛座中闪耀的年轻蓝白色疏散星团，正穿行于细腻的星际反射尘埃中。',
    factsEn: [
      { label: 'Distance', value: '444 ly' },
      { label: 'Age', value: '~100 Myr' },
      { label: 'Stars', value: '>1,000' },
    ],
    factsZh: [
      { label: '距离', value: '444 光年' },
      { label: '年龄', value: '约 1 亿年' },
      { label: '成员星', value: '超过 1,000 颗' },
    ],
  },
  {
    id: 'm13',
    nameEn: 'Hercules Cluster',
    nameZh: '武仙座球状星团',
    designation: 'M13 · NGC 6205',
    category: 'cluster',
    raDeg: 250.423,
    decDeg: 36.461,
    mag: 5.8,
    distanceLy: 22200,
    spectralOrType: 'Globular Star Cluster',
    constellation: 'Hercules',
    color: '#FEF08A',
    accentColor: '#F59E0B',
    angularSize: '20′',
    summaryEn: 'A tightly bound sphere of roughly 300,000 ancient stars orbiting high in the Milky Way halo.',
    summaryZh: '由约 30 万颗古老恒星致密汇聚而成的北天最著名球状星团。',
    factsEn: [
      { label: 'Distance', value: '22,200 ly' },
      { label: 'Diameter', value: '145 ly' },
      { label: 'Age', value: '11.65 Gyr' },
    ],
    factsZh: [
      { label: '距离', value: '22,200 光年' },
      { label: '直径', value: '145 光年' },
      { label: '年龄', value: '116.5 亿年' },
    ],
  },
  {
    id: 'omega-centauri',
    nameEn: 'Omega Centauri',
    nameZh: '半人马座 ω 星团',
    designation: 'NGC 5139',
    category: 'cluster',
    raDeg: 201.697,
    decDeg: -47.479,
    mag: 3.9,
    distanceLy: 17090,
    spectralOrType: 'Giant Globular Cluster',
    constellation: 'Centaurus',
    color: '#FDE68A',
    accentColor: '#EAB308',
    angularSize: '36′',
    summaryEn: 'The largest globular cluster in the Milky Way—packing 10 million stars, likely the stripped core of a dwarf galaxy.',
    summaryZh: '银河系中最大的球状星团，拥有约 1,000 万颗恒星，疑为矮星系核心遗迹。',
    factsEn: [
      { label: 'Distance', value: '17,090 ly' },
      { label: 'Stars', value: '~10 million' },
      { label: 'Magnitude', value: '3.9' },
    ],
    factsZh: [
      { label: '距离', value: '17,090 光年' },
      { label: '成员星', value: '约 1,000 万颗' },
      { label: '星等', value: '3.9' },
    ],
  },
  {
    id: 'm44',
    nameEn: 'Beehive Cluster',
    nameZh: '蜂巢星团（鬼星团）',
    designation: 'M44 · Praesepe',
    category: 'cluster',
    raDeg: 130.1,
    decDeg: 19.667,
    mag: 3.7,
    distanceLy: 577,
    spectralOrType: 'Open Star Cluster',
    constellation: 'Cancer',
    color: '#E0F2FE',
    accentColor: '#0A84FF',
    angularSize: '95′',
    summaryEn: 'One of the nearest open star clusters to Earth, easily resolved into dozens of sparkling stars in binoculars.',
    summaryZh: '距太阳系最近的疏散星团之一，双筒望远镜中宛如熠熠生辉的星群。',
    factsEn: [
      { label: 'Distance', value: '577 ly' },
      { label: 'Age', value: '~600 Myr' },
      { label: 'Stars', value: '~1,000' },
    ],
    factsZh: [
      { label: '距离', value: '577 光年' },
      { label: '年龄', value: '约 6 亿年' },
      { label: '成员星', value: '约 1,000 颗' },
    ],
  },
  {
    id: 'double-cluster',
    nameEn: 'Double Cluster',
    nameZh: '英仙座双星团',
    designation: 'NGC 869 & NGC 884',
    category: 'cluster',
    raDeg: 34.74,
    decDeg: 57.133,
    mag: 3.7,
    distanceLy: 7500,
    spectralOrType: 'Twin Open Clusters',
    constellation: 'Perseus',
    color: '#BAE6FD',
    accentColor: '#818CF8',
    angularSize: '60′',
    summaryEn: 'Two dazzling young supergiant-rich open clusters sitting side by side in the Perseus arm of the Milky Way.',
    summaryZh: '并排闪耀在银河英仙旋臂上的双生年轻疏散星团。',
    factsEn: [
      { label: 'Distance', value: '7,500 ly' },
      { label: 'Age', value: '12.8 Myr' },
      { label: 'Constellation', value: 'Perseus' },
    ],
    factsZh: [
      { label: '距离', value: '7,500 光年' },
      { label: '年龄', value: '1,280 万年' },
      { label: '所属星座', value: '英仙座' },
    ],
  },

  // ================= EXOPLANETS (NASA EXOPLANET ARCHIVE) =================
  {
    id: 'proxima-b',
    nameEn: 'Proxima Centauri b',
    nameZh: '比邻星 b',
    designation: 'Exoplanet · α Cen C b',
    category: 'exoplanet',
    raDeg: 217.429,
    decDeg: -62.679,
    mag: 11.13,
    distanceLy: 4.2465,
    spectralOrType: 'Temperate Terrestrial Exoplanet (M5.5Ve host)',
    constellation: 'Centaurus',
    color: '#0A84FF',
    accentColor: '#FF9F0A',
    summaryEn: 'Closest known exoplanet to Earth (4.25 ly), orbiting within the habitable zone of red dwarf Proxima Centauri every 11.19 days.',
    summaryZh: '已知距地球最近的系外行星（4.25 光年），位于红矮星比邻星宜居带内，公转周期 11.19 天。',
    factsEn: [
      { label: 'Distance', value: '4.2465 ly (Gaia DR3)' },
      { label: 'Min Mass', value: '1.07 M⊕' },
      { label: 'Orbital Period', value: '11.186 days' },
    ],
    factsZh: [
      { label: '距离', value: '4.2465 光年 (Gaia DR3)' },
      { label: '最小质量', value: '1.07 倍地球' },
      { label: '公转周期', value: '11.186 天' },
    ],
  },
  {
    id: 'trappist-1e',
    nameEn: 'TRAPPIST-1e',
    nameZh: 'TRAPPIST-1e',
    designation: 'Exoplanet · 2MASS J2306-0502 e',
    category: 'exoplanet',
    raDeg: 346.622,
    decDeg: -5.041,
    mag: 18.8,
    distanceLy: 40.66,
    spectralOrType: 'Earth-Sized Rocky Exoplanet (M8V host)',
    constellation: 'Aquarius',
    color: '#0A84FF',
    accentColor: '#8E8CFF',
    summaryEn: 'Fourth of seven resonant Earth-sized worlds orbiting an ultra-cool dwarf star; prime JWST atmospheric spectroscopy target.',
    summaryZh: '超冷红矮星七行星共振系统中的第四颗类地行星，为韦布望远镜大气光谱重点目标。',
    factsEn: [
      { label: 'Distance', value: '40.66 ly' },
      { label: 'Radius / Mass', value: '0.92 R⊕ · 0.69 M⊕' },
      { label: 'Orbital Period', value: '6.101 days' },
    ],
    factsZh: [
      { label: '距离', value: '40.66 光年' },
      { label: '半径 / 质量', value: '0.92 R⊕ · 0.69 M⊕' },
      { label: '公转周期', value: '6.101 天' },
    ],
  },
  {
    id: '51-peg-b',
    nameEn: '51 Pegasi b (Dimidium)',
    nameZh: '飞马座 51b',
    designation: 'Exoplanet · HD 217014 b',
    category: 'exoplanet',
    raDeg: 344.367,
    decDeg: 20.769,
    mag: 5.49,
    distanceLy: 50.6,
    spectralOrType: 'Hot Jupiter Exoplanet (G2IV host)',
    constellation: 'Pegasus',
    color: '#FF9F0A',
    accentColor: '#EF4444',
    summaryEn: 'First exoplanet discovered around a main-sequence star (Mayor & Queloz, 1995; Nobel Prize 2019), orbiting in 4.23 days.',
    summaryZh: '1995 年人类首次在类太阳主序星周围发现的系外行星（2019 诺贝尔物理学奖），公转仅 4.23 天。',
    factsEn: [
      { label: 'Distance', value: '50.6 ly' },
      { label: 'Min Mass', value: '0.47 MJ (150 M⊕)' },
      { label: 'Orbital Period', value: '4.231 days' },
    ],
    factsZh: [
      { label: '距离', value: '50.6 光年' },
      { label: '最小质量', value: '0.47 木星质量' },
      { label: '公转周期', value: '4.231 天' },
    ],
  },

  // ================= EXOTIC: BLACK HOLES, PULSARS, QUASARS & SNRs =================
  {
    id: 'sgr-a-star',
    nameEn: 'Sagittarius A*',
    nameZh: '人马座 A*',
    designation: 'Sgr A* · Galactic Center SMBH',
    category: 'exotic',
    raDeg: 266.4168,
    decDeg: -29.0078,
    mag: 14.0,
    distanceLy: 26670,
    spectralOrType: 'Supermassive Black Hole (4.3×10⁶ M☉)',
    constellation: 'Sagittarius',
    color: '#FF9F0A',
    accentColor: '#8E8CFF',
    summaryEn: 'The 4.3-million-solar-mass supermassive black hole anchoring the Milky Way core, directly imaged at 1.3 mm by the Event Horizon Telescope (2022).',
    summaryZh: '位于银河系中心的 430 万倍太阳质量超大质量黑洞，2022 年由事件视界望远镜直接成像。',
    factsEn: [
      { label: 'Distance', value: '26,670 ly (GRAVITY)' },
      { label: 'Mass', value: '4.30 × 10⁶ M☉' },
      { label: 'Event Horizon', value: '25.4M km diameter' },
    ],
    factsZh: [
      { label: '距离', value: '26,670 光年' },
      { label: '质量', value: '430 万倍太阳质量' },
      { label: '视界直径', value: '约 2,540 万公里' },
    ],
  },
  {
    id: 'm87-star',
    nameEn: 'M87* (Powehi)',
    nameZh: 'M87* 黑洞',
    designation: 'NGC 4486 Core · Virgo A',
    category: 'exotic',
    raDeg: 187.7059,
    decDeg: 12.3911,
    mag: 8.6,
    distanceLy: 53500000,
    spectralOrType: 'Supermassive Black Hole (6.5×10⁹ M☉)',
    constellation: 'Virgo',
    color: '#FF9F0A',
    accentColor: '#F97316',
    angularSize: '7.2′ (host galaxy)',
    summaryEn: 'Colossal 6.5-billion-solar-mass black hole launching a 5,000-ly relativistic plasma jet; first black hole shadow ever imaged (EHT 2019).',
    summaryZh: '质量达 65 亿倍太阳的巨型黑洞，喷射长达 5,000 光年的相对论喷流，2019 年首张黑洞照片主角。',
    factsEn: [
      { label: 'Distance', value: '53.5M ly' },
      { label: 'Mass', value: '6.5 × 10⁹ M☉' },
      { label: 'Event Horizon', value: '~38B km (255 AU)' },
    ],
    factsZh: [
      { label: '距离', value: '5,350 万光年' },
      { label: '质量', value: '65 亿倍太阳质量' },
      { label: '视界直径', value: '约 255 天文单位' },
    ],
  },
  {
    id: 'cygnus-x1',
    nameEn: 'Cygnus X-1',
    nameZh: '天鹅座 X-1',
    designation: 'HDE 226868 · X-Ray Binary',
    category: 'exotic',
    raDeg: 299.5903,
    decDeg: 35.2016,
    mag: 8.95,
    distanceLy: 7200,
    spectralOrType: 'Stellar-Mass Black Hole (21.2 M☉)',
    constellation: 'Cygnus',
    color: '#0A84FF',
    accentColor: '#8E8CFF',
    summaryEn: 'First widely accepted black hole candidate, accreting superheated stellar wind from blue supergiant companion HDE 226868 in a 5.6-day orbit.',
    summaryZh: '首个获学界广泛确认的恒星级黑洞，与蓝超巨星伴星组成 5.6 天周期 X 射线双星。',
    factsEn: [
      { label: 'Distance', value: '7,200 ly (VLBA)' },
      { label: 'Black Hole Mass', value: '21.2 M☉' },
      { label: 'Spin Parameter', value: 'a* > 0.9985' },
    ],
    factsZh: [
      { label: '距离', value: '7,200 光年' },
      { label: '黑洞质量', value: '21.2 倍太阳' },
      { label: '自旋参数', value: 'a* > 0.9985' },
    ],
  },
  {
    id: 'crab-pulsar',
    nameEn: 'Crab Pulsar',
    nameZh: '蟹状星云脉冲星',
    designation: 'PSR B0531+21 · M1 Core',
    category: 'exotic',
    raDeg: 83.6331,
    decDeg: 22.0145,
    mag: 16.5,
    distanceLy: 6500,
    spectralOrType: 'Young Neutron Star (30.2 Hz Pulsar)',
    constellation: 'Taurus',
    color: '#0A84FF',
    accentColor: '#A78BFA',
    summaryEn: 'A city-sized (~20 km) neutron star spinning 30.2 times every second at the heart of the Crab Nebula supernova remnant observed in 1054 CE.',
    summaryZh: '位于公元 1054 年超新星遗迹蟹状星云核心的中子星，直径约 20 公里，每秒高速自转 30.2 圈。',
    factsEn: [
      { label: 'Distance', value: '6,500 ly' },
      { label: 'Spin Period', value: '33.5 ms (30.2 Hz)' },
      { label: 'Diameter', value: '~20 km (~1.4 M☉)' },
    ],
    factsZh: [
      { label: '距离', value: '6,500 光年' },
      { label: '自转周期', value: '33.5 毫秒' },
      { label: '直径', value: '约 20 公里（~1.4 M☉）' },
    ],
  },
  {
    id: 'quasar-3c273',
    nameEn: 'Quasar 3C 273',
    nameZh: '类星体 3C 273',
    designation: '3C 273 · PGC 41121 (z = 0.158)',
    category: 'exotic',
    raDeg: 187.2779,
    decDeg: 2.0524,
    mag: 12.9,
    distanceLy: 2443000000,
    spectralOrType: 'Luminous Active Galactic Nucleus (Quasar)',
    constellation: 'Virgo',
    color: '#8E8CFF',
    accentColor: '#0A84FF',
    summaryEn: 'First quasar ever identified (Maarten Schmidt, 1963) and the optically brightest in Earth’s sky — shining 4 trillion times brighter than the Sun from 2.4 billion ly away.',
    summaryZh: '1963 年首颗被证认的类星体，也是光学最亮的类星体，距地球 24.4 亿光年，光度为太阳 4 万亿倍。',
    factsEn: [
      { label: 'Distance', value: '2.44 Billion ly (z=0.158)' },
      { label: 'Luminosity', value: '~4 × 10¹² L☉' },
      { label: 'Apparent Mag', value: '12.9 (Amateur 200mm scope)' },
    ],
    factsZh: [
      { label: '距离', value: '24.4 亿光年 (z=0.158)' },
      { label: '光度', value: '约 4 万亿倍太阳' },
      { label: '视星等', value: '12.9 等（200mm 口径可见）' },
    ],
  },
  {
    id: 'veil-nebula',
    nameEn: 'Veil Nebula',
    nameZh: '面纱星云',
    designation: 'NGC 6960 / 6992 · Cygnus Loop',
    category: 'nebula',
    raDeg: 311.4,
    decDeg: 30.7,
    mag: 7.0,
    distanceLy: 2400,
    spectralOrType: 'Supernova Remnant (~10,000–20,000 yr)',
    constellation: 'Cygnus',
    color: '#0A84FF',
    accentColor: '#F472B6',
    angularSize: '180′ × 180′',
    summaryEn: 'Expanding gossamer shockwave filaments from a massive star that exploded ~15,000 years ago, spanning 3 full degrees across Cygnus.',
    summaryZh: '约 1.5 万年前大质量恒星超新星爆发留下的纤细激波遗迹，在天鹅座横跨 3° 天区。',
    factsEn: [
      { label: 'Distance', value: '2,400 ly (Gaia)' },
      { label: 'Physical Span', value: '~130 ly' },
      { label: 'Filter Tip', value: 'O III / UHC filter' },
    ],
    factsZh: [
      { label: '距离', value: '2,400 光年 (Gaia)' },
      { label: '物理跨度', value: '约 130 光年' },
      { label: '观测建议', value: '配合 O III 或 UHC 滤镜' },
    ],
  },
];

export interface PhysicalComparisonMetrics {
  diameterKm: number | null;
  diameterLabel: string;
  massLabel: string;
  tempKLabel: string;
  periodLabel: string;
  provenance: string;
}

const PHYSICAL_METRICS_BY_ID: Record<string, PhysicalComparisonMetrics> = {
  sun: { diameterKm: 1_392_680, diameterLabel: '1,392,680 km (109 D⊕)', massLabel: '1.00 M☉ (332,950 M⊕)', tempKLabel: '5,772 K', periodLabel: '25.05 d (eq. rot)', provenance: 'IAU 2015 Nominal Constants' },
  mercury: { diameterKm: 4_879.4, diameterLabel: '4,879 km (0.38 D⊕)', massLabel: '0.055 M⊕', tempKLabel: '440 K mean', periodLabel: '87.97 d orbit', provenance: 'NASA JPL Planetary Fact Sheet' },
  venus: { diameterKm: 12_103.6, diameterLabel: '12,104 km (0.95 D⊕)', massLabel: '0.815 M⊕', tempKLabel: '737 K surface', periodLabel: '224.70 d orbit', provenance: 'NASA JPL Planetary Fact Sheet' },
  earth: { diameterKm: 12_742, diameterLabel: '12,742 km (1.00 D⊕)', massLabel: '1.000 M⊕', tempKLabel: '288 K mean', periodLabel: '365.256 d orbit', provenance: 'WGS84 / IAU 2015' },
  moon: { diameterKm: 3_474.8, diameterLabel: '3,475 km (0.27 D⊕)', massLabel: '0.0123 M⊕', tempKLabel: '220 K mean', periodLabel: '27.32 d sidereal', provenance: 'NASA LRO / JPL DE440' },
  mars: { diameterKm: 6_779, diameterLabel: '6,779 km (0.53 D⊕)', massLabel: '0.107 M⊕', tempKLabel: '210 K mean', periodLabel: '686.98 d orbit', provenance: 'NASA JPL Planetary Fact Sheet' },
  jupiter: { diameterKm: 139_822, diameterLabel: '139,822 km (10.97 D⊕)', massLabel: '317.8 M⊕', tempKLabel: '165 K (1 bar)', periodLabel: '11.86 yr orbit', provenance: 'NASA Juno / JPL Fact Sheet' },
  saturn: { diameterKm: 116_464, diameterLabel: '116,464 km (9.14 D⊕)', massLabel: '95.16 M⊕', tempKLabel: '134 K (1 bar)', periodLabel: '29.45 yr orbit', provenance: 'NASA Cassini / JPL Fact Sheet' },
  uranus: { diameterKm: 50_724, diameterLabel: '50,724 km (3.98 D⊕)', massLabel: '14.54 M⊕', tempKLabel: '76 K (1 bar)', periodLabel: '84.02 yr orbit', provenance: 'Voyager 2 / JPL Fact Sheet' },
  neptune: { diameterKm: 49_244, diameterLabel: '49,244 km (3.86 D⊕)', massLabel: '17.15 M⊕', tempKLabel: '72 K (1 bar)', periodLabel: '164.79 yr orbit', provenance: 'Voyager 2 / JPL Fact Sheet' },
  pluto: { diameterKm: 2_376.6, diameterLabel: '2,377 km (0.19 D⊕)', massLabel: '0.0022 M⊕', tempKLabel: '44 K surface', periodLabel: '247.94 yr orbit', provenance: 'NASA New Horizons / IAU' },
  ceres: { diameterKm: 939.4, diameterLabel: '939 km (0.07 D⊕)', massLabel: '0.00016 M⊕', tempKLabel: '168 K mean', periodLabel: '4.60 yr orbit', provenance: 'NASA Dawn / JPL SBDB' },
  'proxima-b': { diameterKm: 13_600, diameterLabel: '~13,600 km (~1.07 D⊕ est.)', massLabel: '≥1.07 M⊕', tempKLabel: '~234 K eq.', periodLabel: '11.19 d orbit', provenance: 'NASA Exoplanet Archive (Anglada-Escudé 2016)' },
  'trappist-1e': { diameterKm: 11_720, diameterLabel: '11,720 km (0.92 D⊕)', massLabel: '0.692 M⊕', tempKLabel: '~251 K eq.', periodLabel: '6.10 d orbit', provenance: 'NASA Exoplanet Archive (Agol et al. 2021)' },
  '51-peg-b': { diameterKm: 170_000, diameterLabel: '~170,000 km (~1.2 DJ est.)', massLabel: '≥150 M⊕ (0.47 MJ)', tempKLabel: '~1,284 K eq.', periodLabel: '4.23 d orbit', provenance: 'NASA Exoplanet Archive (Mayor & Queloz 1995)' },
  sirius: { diameterKm: 2_380_000, diameterLabel: '2.38M km (1.71 D☉)', massLabel: '2.06 M☉', tempKLabel: '9,940 K', periodLabel: '50.13 yr binary', provenance: 'SIMBAD / Gaia DR3 / Hipparcos' },
  betelgeuse: { diameterKm: 1_060_000_000, diameterLabel: '~1.06B km (~764 D☉)', massLabel: '~16.5–19 M☉', tempKLabel: '~3,600 K', periodLabel: '~400 d pulsation', provenance: 'Joyce et al. 2020 / VLTI Interferometry' },
  'sgr-a-star': { diameterKm: 25_400_000, diameterLabel: '25.4M km (event horizon)', massLabel: '4.30 × 10⁶ M☉', tempKLabel: 'Accretion >10¹⁰ K', periodLabel: 'ISCO ~4–30 min', provenance: 'Event Horizon Telescope (2022) / GRAVITY' },
  'm87-star': { diameterKm: 38_400_000_000, diameterLabel: '38.4B km (~255 AU horizon)', massLabel: '6.5 × 10⁹ M☉', tempKLabel: 'Accretion >10¹⁰ K', periodLabel: 'ISCO ~days', provenance: 'Event Horizon Telescope (2019)' },
  'cygnus-x1': { diameterKm: 125, diameterLabel: '~125 km (event horizon)', massLabel: '21.2 M☉', tempKLabel: 'X-ray disk ~10⁷ K', periodLabel: '5.60 d binary', provenance: 'Miller-Jones et al. 2021 (VLBA)' },
  'crab-pulsar': { diameterKm: 20, diameterLabel: '~20 km (neutron star)', massLabel: '~1.4 M☉', tempKLabel: '~1.6 × 10⁶ K', periodLabel: '33.5 ms spin', provenance: 'ATNF Pulsar Catalogue / Chandra' },
  'quasar-3c273': { diameterKm: 5_200_000_000, diameterLabel: '~5.2B km (SMBH horizon est.)', massLabel: '~8.86 × 10⁸ M☉', tempKLabel: 'AGN disk ~10⁵ K', periodLabel: 'Redshift z = 0.158', provenance: 'GRAVITY Collaboration 2018 / NED' },
};

export function getPhysicalComparisonMetrics(obj: CelestialObjectDef): PhysicalComparisonMetrics {
  const known = PHYSICAL_METRICS_BY_ID[obj.id];
  if (known) return known;
  return {
    diameterKm: null,
    diameterLabel: obj.angularSize ? `${obj.angularSize} apparent` : 'Cataloged deep-sky / stellar',
    massLabel: obj.category === 'galaxy' ? '10¹⁰–10¹² M☉ (typ.)' : 'Cataloged',
    tempKLabel: obj.spectralOrType,
    periodLabel: obj.constellation ? `Constellation: ${obj.constellation}` : 'J2000 ICRS',
    provenance:
      obj.category === 'solar'
        ? 'NASA JPL Ephemeris / VSOP87'
        : obj.category === 'exoplanet'
        ? 'NASA Exoplanet Archive'
        : 'SIMBAD / Gaia DR3 / Messier-NGC',
  };
}

// Real J2000 star coordinates for major constellation stick figures in the Sky Dome
export const CONSTELLATION_FIGURES: ConstellationLineDef[] = [
  {
    id: 'const-orion',
    nameEn: 'Orion',
    nameZh: '猎户座',
    centerRaDeg: 83.8,
    centerDecDeg: 1.5,
    stars: [
      { ra: 88.79, dec: 7.41, mag: 0.42, name: 'Betelgeuse' }, // 0
      { ra: 81.28, dec: 6.35, mag: 1.64, name: 'Bellatrix' }, // 1
      { ra: 83.0, dec: -0.3, mag: 2.23, name: 'Mintaka' }, // 2
      { ra: 84.05, dec: -1.2, mag: 1.69, name: 'Alnilam' }, // 3
      { ra: 85.19, dec: -1.94, mag: 1.77, name: 'Alnitak' }, // 4
      { ra: 86.94, dec: -9.67, mag: 2.09, name: 'Saiph' }, // 5
      { ra: 78.63, dec: -8.2, mag: 0.13, name: 'Rigel' }, // 6
      { ra: 83.78, dec: 9.93, mag: 3.39, name: 'Meissa' }, // 7
    ],
    edges: [
      [0, 7], [7, 1], [0, 4], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [5, 6],
    ],
  },
  {
    id: 'const-ursa-major',
    nameEn: 'Ursa Major',
    nameZh: '大熊座',
    centerRaDeg: 185,
    centerDecDeg: 55.5,
    stars: [
      { ra: 165.93, dec: 61.75, mag: 1.79, name: 'Dubhe' }, // 0
      { ra: 165.46, dec: 56.38, mag: 2.37, name: 'Merak' }, // 1
      { ra: 178.46, dec: 53.69, mag: 2.44, name: 'Phecda' }, // 2
      { ra: 183.86, dec: 57.03, mag: 3.31, name: 'Megrez' }, // 3
      { ra: 193.51, dec: 55.96, mag: 1.77, name: 'Alioth' }, // 4
      { ra: 200.98, dec: 54.93, mag: 2.27, name: 'Mizar' }, // 5
      { ra: 206.89, dec: 49.31, mag: 1.86, name: 'Alkaid' }, // 6
    ],
    edges: [
      [0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6],
    ],
  },
  {
    id: 'const-cassiopeia',
    nameEn: 'Cassiopeia',
    nameZh: '仙后座',
    centerRaDeg: 15,
    centerDecDeg: 60.5,
    stars: [
      { ra: 2.29, dec: 59.15, mag: 2.27, name: 'Caph' },
      { ra: 10.13, dec: 56.54, mag: 2.23, name: 'Schedar' },
      { ra: 14.18, dec: 60.72, mag: 2.47, name: 'Gamma Cas' },
      { ra: 21.45, dec: 60.24, mag: 2.68, name: 'Ruchbah' },
      { ra: 28.6, dec: 63.67, mag: 3.38, name: 'Segin' },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4]],
  },
  {
    id: 'const-cygnus',
    nameEn: 'Cygnus',
    nameZh: '天鹅座',
    centerRaDeg: 306,
    centerDecDeg: 40,
    stars: [
      { ra: 310.36, dec: 45.28, mag: 1.25, name: 'Deneb' }, // 0
      { ra: 305.56, dec: 40.26, mag: 2.23, name: 'Sadr' }, // 1
      { ra: 292.68, dec: 27.96, mag: 3.05, name: 'Albireo' }, // 2
      { ra: 296.24, dec: 45.13, mag: 2.87, name: 'Fawaris' }, // 3
      { ra: 311.55, dec: 33.97, mag: 2.48, name: 'Gienah' }, // 4
    ],
    edges: [[0, 1], [1, 2], [3, 1], [1, 4]],
  },
  {
    id: 'const-crux',
    nameEn: 'Crux',
    nameZh: '南十字座',
    centerRaDeg: 186.5,
    centerDecDeg: -60.2,
    stars: [
      { ra: 186.65, dec: -63.1, mag: 0.76, name: 'Acrux' },
      { ra: 187.79, dec: -57.11, mag: 1.63, name: 'Gacrux' },
      { ra: 191.93, dec: -59.69, mag: 1.25, name: 'Mimosa' },
      { ra: 183.79, dec: -58.75, mag: 2.79, name: 'Imai' },
    ],
    edges: [[0, 1], [2, 3]],
  },
  {
    id: 'const-lyra',
    nameEn: 'Lyra',
    nameZh: '天琴座',
    centerRaDeg: 282,
    centerDecDeg: 36,
    stars: [
      { ra: 279.23, dec: 38.78, mag: 0.03, name: 'Vega' },
      { ra: 281.19, dec: 37.6, mag: 4.34 },
      { ra: 282.52, dec: 33.36, mag: 3.52 },
      { ra: 284.74, dec: 32.69, mag: 3.24 },
      { ra: 283.63, dec: 36.9, mag: 4.3 },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]],
  },
  {
    id: 'const-canis-major',
    nameEn: 'Canis Major',
    nameZh: '大犬座',
    centerRaDeg: 103,
    centerDecDeg: -22,
    stars: [
      { ra: 101.29, dec: -16.72, mag: -1.46, name: 'Sirius' },
      { ra: 95.67, dec: -17.96, mag: 1.98, name: 'Mirzam' },
      { ra: 104.66, dec: -28.97, mag: 1.5, name: 'Adhara' },
      { ra: 107.1, dec: -26.39, mag: 1.84, name: 'Wezen' },
      { ra: 111.02, dec: -29.3, mag: 2.45, name: 'Aludra' },
    ],
    edges: [[1, 0], [0, 3], [3, 2], [3, 4]],
  },
  {
    id: 'const-pegasus',
    nameEn: 'Pegasus',
    nameZh: '飞马座',
    centerRaDeg: 348,
    centerDecDeg: 21,
    stars: [
      { ra: 346.19, dec: 15.21, mag: 2.49, name: 'Markab' },
      { ra: 345.94, dec: 28.08, mag: 2.42, name: 'Scheat' },
      { ra: 2.1, dec: 29.09, mag: 2.06, name: 'Alpheratz' },
      { ra: 3.31, dec: 15.18, mag: 2.83, name: 'Algenib' },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
  },
  ...ZODIAC_FIGURES,
];

interface CelestialSnapshotDetails {
  obj: CelestialObjectDef;
  mag: number | null;
  distanceKm: number | null;
  distanceText: string;
  phaseFraction?: number;
  phaseLabel?: string;
  visibleAboveHorizon: boolean;
  visibilityKind: 'visible' | 'daylight_glare' | 'below_horizon' | 'sun_up' | 'unavailable';
  visibilityLabel: string;
  rts: RiseTransitSetResult | null;
}

export type CelestialLiveSnapshot = CelestialSnapshotDetails & (
  | { positionAvailable: true; raDeg: number; decDeg: number; altDeg: number; azDeg: number }
  | { positionAvailable: false; raDeg: null; decDeg: null; altDeg: null; azDeg: null }
);

export function getObjectEquatorial(
  obj: CelestialObjectDef,
  date: Date
): {
  raDeg: number;
  decDeg: number;
  mag: number | null;
  distanceKm: number | null;
  phaseFraction?: number;
  phaseNameEn?: string;
  phaseNameZh?: string;
} {
  if (obj.id === 'sun') {
    const s = sunEquatorial(date);
    return { raDeg: s.raDeg, decDeg: s.decDeg, mag: -26.7, distanceKm: s.distanceKm };
  }
  if (obj.id === 'moon') {
    const m = moonEquatorial(date);
    return {
      raDeg: m.raDeg,
      decDeg: m.decDeg,
      mag: Number(moonApparentMagnitude(date).toFixed(1)),
      distanceKm: m.distanceKm,
      phaseFraction: m.phaseFraction,
      phaseNameEn: m.phaseNameEn,
      phaseNameZh: m.phaseNameZh,
    };
  }
  if (obj.id === 'voyager1') {
    return {
      raDeg: obj.raDeg ?? 258.5,
      decDeg: obj.decDeg ?? 12.1,
      mag: null,
      distanceKm: voyager1DistanceKm(date),
    };
  }
  if (obj.category === 'solar') {
    if (obj.solarTargetId && obj.solarTargetId !== 'voyager1') {
      const p = planetGeocentric(obj.solarTargetId as PlanetKey, date);
      return {
        raDeg: p.raDeg,
        decDeg: p.decDeg,
        mag: p.apparentMag,
        distanceKm: p.distanceKm,
        phaseFraction: p.phaseFraction,
      };
    }
    const sb = getSolarBodyEquatorial(obj.id, date);
    if (sb) {
      return {
        raDeg: sb.raDeg,
        decDeg: sb.decDeg,
        mag: sb.mag,
        distanceKm: sb.distanceKm,
        phaseFraction: sb.phaseFraction ?? undefined,
      };
    }
  }
  return {
    raDeg: obj.raDeg ?? 0,
    decDeg: obj.decDeg ?? 0,
    mag: obj.mag ?? null,
    distanceKm: null,
  };
}

export function getObjectEquatorialForObserver(
  obj: CelestialObjectDef,
  date: Date,
  worldId: ObserverWorldId
): ReturnType<typeof getObjectEquatorial> | null {
  if (obj.id === worldId) return null;
  if (worldId === 'earth' || obj.category !== 'solar') return getObjectEquatorial(obj, date);

  const body = getBodyApparentFromWorld(obj.id, worldId, date);
  if (!body) return null;
  return {
    raDeg: body.raDeg,
    decDeg: body.decDeg,
    mag: null,
    distanceKm: body.distAU * AU_KM,
    phaseFraction: body.phaseFraction,
  };
}

export function computeObjectRiseTransitSet(
  obj: CelestialObjectDef,
  observer: ObservationSite,
  day: ObservationDay
): RiseTransitSetResult | null {
  if (observer.worldId !== 'earth') return null;
  const { lat, lon } = observer.place;
  return computeRiseTransitSet(
    (date) => {
      const eq = getObjectEquatorial(obj, date);
      return equatorialToWorldHorizontal(eq.raDeg, eq.decDeg, 'earth', lat, lon, date).altDeg;
    },
    day,
    obj.id === 'sun' ? -0.833 : -0.566
  );
}

export function computeCelestialSnapshot(
  obj: CelestialObjectDef,
  observer: ObservationSite,
  date: Date,
  lang: Lang,
  includeRts = true
): CelestialLiveSnapshot {
  const { worldId, place, weather } = observer;
  const { lat, lon } = place;
  const eq = getObjectEquatorialForObserver(obj, date, worldId);
  if (!eq) {
    return {
      obj,
      positionAvailable: false,
      raDeg: null,
      decDeg: null,
      altDeg: null,
      azDeg: null,
      mag: null,
      distanceKm: null,
      distanceText: '—',
      visibleAboveHorizon: false,
      visibilityKind: 'unavailable',
      visibilityLabel: lang === 'zh' ? '此站点无位置数据' : 'Position unavailable at this site',
      rts: null,
    };
  }

  const hz = equatorialToWorldHorizontal(eq.raDeg, eq.decDeg, worldId, lat, lon, date);
  const visibleAboveHorizon = worldId === 'jwst_l2' || hz.altDeg > 0;
  let visibilityKind: CelestialLiveSnapshot['visibilityKind'] = 'below_horizon';
  let visibilityLabel = lang === 'zh' ? '地平线以下' : 'Below horizon';

  if (visibleAboveHorizon) {
    if (worldId === 'jwst_l2') {
      visibilityKind = 'visible';
      visibilityLabel = lang === 'zh' ? '空间视角' : 'Space viewpoint';
    } else if (obj.id === 'sun') {
      visibilityKind = 'sun_up';
      visibilityLabel = lang === 'zh' ? '地平线上' : 'Above horizon';
    } else {
      const sun = worldId === 'earth' && obj.id !== 'moon' && (eq.mag ?? 99) > -3
        ? sunEquatorial(date)
        : null;
      const inDaylight = sun && equatorialToWorldHorizontal(sun.raDeg, sun.decDeg, worldId, lat, lon, date).altDeg > -4;
      visibilityKind = inDaylight ? 'daylight_glare' : 'visible';
      visibilityLabel = lang === 'zh'
        ? inDaylight ? '地平线上（白昼强光）' : '地平线上'
        : inDaylight ? 'Up · daylight glare' : 'Above horizon';
    }
  }

  let distanceText = '—';
  if (eq.distanceKm !== null) {
    if (eq.distanceKm > AU_KM * 0.25) {
      const au = eq.distanceKm / AU_KM;
      distanceText = `${au >= 10 ? au.toFixed(1) : au.toFixed(2)} AU`;
    } else {
      distanceText = formatDistance(eq.distanceKm, lang);
    }
  } else if (obj.distanceLy !== undefined) {
    if (obj.distanceLy >= 1e6) {
      distanceText =
        lang === 'zh'
          ? `${(obj.distanceLy / 1e4).toFixed(0)} 万光年`
          : `${(obj.distanceLy / 1e6).toFixed(2)}M ly`;
    } else if (obj.distanceLy >= 1000) {
      distanceText =
        lang === 'zh'
          ? `${Math.round(obj.distanceLy).toLocaleString('en-US')} 光年`
          : `${Math.round(obj.distanceLy).toLocaleString('en-US')} ly`;
    } else {
      distanceText =
        lang === 'zh' ? `${obj.distanceLy.toFixed(1)} 光年` : `${obj.distanceLy.toFixed(1)} ly`;
    }
  }

  const rts = includeRts && worldId === 'earth'
    ? computeObjectRiseTransitSet(obj, observer, getLocalObservationDay(date, place, weather))
    : null;

  return {
    obj,
    positionAvailable: true,
    raDeg: eq.raDeg,
    decDeg: eq.decDeg,
    altDeg: hz.altDeg,
    azDeg: hz.azDeg,
    mag: eq.mag,
    distanceKm: eq.distanceKm,
    distanceText,
    phaseFraction: eq.phaseFraction,
    phaseLabel: eq.phaseNameEn ? (lang === 'zh' ? eq.phaseNameZh : eq.phaseNameEn) : undefined,
    visibleAboveHorizon,
    visibilityKind,
    visibilityLabel,
    rts,
  };
}
