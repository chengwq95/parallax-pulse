import * as Astronomy from 'astronomy-engine';
import { haversineKm, wrapLon } from './astronomy';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const ZERO_OBS = new Astronomy.Observer(0, 0, 0);

export interface SubPoint {
  lat: number;
  lon: number;
}

export interface EclipseOverlayData {
  solar: {
    kind: string;
    peakDate: Date;
    isActiveAtSimTime: boolean;
    obscuration: number | null;
    peakLat: number;
    peakLon: number;
    penumbraRadiusDeg: number;
    centralPath: Array<{ lat: number; lon: number }>;
  } | null;
  lunar: {
    kind: string;
    peakDate: Date;
    isActiveAtSimTime: boolean;
    obscuration: number | null;
    sublunarLat: number;
    sublunarLon: number;
  } | null;
}

export interface ObservatorySite {
  id: string;
  nameEn: string;
  nameZh: string;
  countryEn: string;
  countryZh: string;
  lat: number;
  lon: number;
  elevationM: number;
  tz: string;
  noteEn: string;
  noteZh: string;
}

export interface DarkSkyPlace {
  id: string;
  nameEn: string;
  nameZh: string;
  countryEn: string;
  countryZh: string;
  designation: 'Reserve' | 'Park' | 'Sanctuary';
  certifiedYear: number;
  lat: number;
  lon: number;
  elevationM: number;
  tz: string;
}

/**
 * Exact subsolar point (latitude, longitude in degrees) for any UTC date
 * using astronomy-engine apparent equatorial coordinates and GAST.
 */
export function subsolarExactLatLon(date: Date): SubPoint {
  const t = Astronomy.MakeTime(date);
  const eq = Astronomy.Equator(Astronomy.Body.Sun, t, ZERO_OBS, true, true);
  const gstHours = Astronomy.SiderealTime(t);
  return {
    lat: eq.dec,
    lon: wrapLon((eq.ra - gstHours) * 15),
  };
}

/**
 * Exact sublunar point (latitude, longitude in degrees) for any UTC date
 * using astronomy-engine ELP2000 apparent equatorial coordinates and GAST.
 */
export function sublunarExactLatLon(date: Date): SubPoint {
  const t = Astronomy.MakeTime(date);
  const eq = Astronomy.Equator(Astronomy.Body.Moon, t, ZERO_OBS, true, true);
  const gstHours = Astronomy.SiderealTime(t);
  return {
    lat: eq.dec,
    lon: wrapLon((eq.ra - gstHours) * 15),
  };
}

/**
 * Computes solar altitude (degrees) at a given geographic (lat, lon) from a precomputed
 * subsolar unit vector (sx, sy, sz) for fast canvas shading across millions of pixels.
 */
export function subsolarUnitVector(sub: SubPoint): [number, number, number] {
  const latR = sub.lat * D2R;
  const lonR = sub.lon * D2R;
  const cl = Math.cos(latR);
  return [cl * Math.cos(lonR), Math.sin(latR), cl * Math.sin(lonR)];
}

/**
 * Computes live/upcoming Solar and Lunar eclipse visibility footprints for the given
 * simulation date using astronomy-engine's global eclipse solvers.
 */
export function computeEclipseMapOverlay(date: Date): EclipseOverlayData {
  // Search starting 8 hours before simulation time so an eclipse currently underway is detected
  const searchStart = Astronomy.MakeTime(new Date(date.getTime() - 8 * 3600_000));
  const simMs = date.getTime();

  let solar: EclipseOverlayData['solar'] = null;
  let lunar: EclipseOverlayData['lunar'] = null;

  try {
    const se = Astronomy.SearchGlobalSolarEclipse(searchStart);
    const peakDate = se.peak.date;
    const isActiveAtSimTime = Math.abs(peakDate.getTime() - simMs) <= 4.5 * 3600_000;
    const subPeak = subsolarExactLatLon(peakDate);
    const peakLat =
      typeof se.latitude === 'number' && Number.isFinite(se.latitude) ? se.latitude : subPeak.lat;
    const peakLon =
      typeof se.longitude === 'number' && Number.isFinite(se.longitude)
        ? wrapLon(se.longitude)
        : subPeak.lon;

    // Sample central shadow ground track around peak (-95 min to +95 min)
    // by intersecting the Moon-to-Sun shadow axis with Earth's sphere and rotating EQJ -> EQD.
    const centralPath: Array<{ lat: number; lon: number }> = [];
    for (let dtMin = -95; dtMin <= 95; dtMin += 5) {
      const sampleDate = new Date(peakDate.getTime() + dtMin * 60_000);
      const tSample = Astronomy.MakeTime(sampleDate);
      const sunGeo = Astronomy.GeoVector(Astronomy.Body.Sun, tSample, true);
      const moonGeo = Astronomy.GeoVector(Astronomy.Body.Moon, tSample, true);

      const dx = sunGeo.x - moonGeo.x;
      const dy = sunGeo.y - moonGeo.y;
      const dz = sunGeo.z - moonGeo.z;
      const dLen = Math.hypot(dx, dy, dz);
      if (dLen < 1e-9) continue;
      const ux = dx / dLen;
      const uy = dy / dLen;
      const uz = dz / dLen;

      // Closest point on shadow axis to Earth center (origin): p = moonGeo - (moonGeo·u) u
      const mDotU = moonGeo.x * ux + moonGeo.y * uy + moonGeo.z * uz;
      const px = moonGeo.x - mDotU * ux;
      const py = moonGeo.y - mDotU * uy;
      const pz = moonGeo.z - mDotU * uz;
      const pDistAU = Math.hypot(px, py, pz);
      const earthRadiusAU = 6371.0088 / 149597870.7;

      if (pDistAU < earthRadiusAU * 0.998) {
        const sHit = Math.sqrt(Math.max(0, earthRadiusAU * earthRadiusAU - pDistAU * pDistAU));
        const hitEqj = new Astronomy.Vector(
          px + sHit * ux,
          py + sHit * uy,
          pz + sHit * uz,
          tSample
        );
        const rot = Astronomy.Rotation_EQJ_EQD(tSample);
        const hitEqd = Astronomy.RotateVector(rot, hitEqj);
        const iLen = Math.hypot(hitEqd.x, hitEqd.y, hitEqd.z);
        const dec = Math.asin(Math.max(-1, Math.min(1, hitEqd.z / iLen))) * R2D;
        const raHours = ((Math.atan2(hitEqd.y, hitEqd.x) * R2D + 360) % 360) / 15;
        const gstHours = Astronomy.SiderealTime(tSample);
        const lon = wrapLon((raHours - gstHours) * 15);
        centralPath.push({ lat: dec, lon });
      }
    }

    solar = {
      kind: se.kind,
      peakDate,
      isActiveAtSimTime,
      obscuration: typeof se.obscuration === 'number' ? se.obscuration : null,
      peakLat,
      peakLon,
      penumbraRadiusDeg: se.kind === 'partial' ? 32 : 42,
      centralPath,
    };
  } catch {
    solar = null;
  }

  try {
    const le = Astronomy.SearchLunarEclipse(searchStart);
    const peakDate = le.peak.date;
    const isActiveAtSimTime = Math.abs(peakDate.getTime() - simMs) <= 4.5 * 3600_000;
    const subLunar = sublunarExactLatLon(peakDate);
    lunar = {
      kind: le.kind,
      peakDate,
      isActiveAtSimTime,
      obscuration: typeof le.obscuration === 'number' ? le.obscuration : null,
      sublunarLat: subLunar.lat,
      sublunarLon: subLunar.lon,
    };
  } catch {
    lunar = null;
  }

  return { solar, lunar };
}

/**
 * Authoritative catalog of major professional dark-sky observatories worldwide.
 */
export const DARK_SKY_OBSERVATORIES: ObservatorySite[] = [
  {
    id: 'obs-maunakea',
    nameEn: 'Mauna Kea Observatories',
    nameZh: '莫纳克亚天文台',
    countryEn: 'United States (Hawaii)',
    countryZh: '美国（夏威夷）',
    lat: 19.820667,
    lon: -155.468056,
    elevationM: 4205,
    tz: 'Pacific/Honolulu',
    noteEn: 'Keck, Subaru, Gemini North · 4,205 m',
    noteZh: '凯克 / 昴星团 / 双子座北站 · 4,205 m',
  },
  {
    id: 'obs-paranal',
    nameEn: 'ESO Paranal Observatory (VLT)',
    nameZh: '帕拉纳尔天文台 (VLT)',
    countryEn: 'Chile',
    countryZh: '智利',
    lat: -24.627222,
    lon: -70.404167,
    elevationM: 2635,
    tz: 'America/Santiago',
    noteEn: 'Very Large Telescope · Atacama Desert',
    noteZh: '甚大望远镜 · 阿塔卡马沙漠',
  },
  {
    id: 'obs-alma',
    nameEn: 'ALMA Chajnantor Observatory',
    nameZh: '阿塔卡马大型毫米波阵 (ALMA)',
    countryEn: 'Chile',
    countryZh: '智利',
    lat: -23.023422,
    lon: -67.753796,
    elevationM: 5058,
    tz: 'America/Santiago',
    noteEn: 'Chajnantor Plateau · 5,058 m',
    noteZh: '查南托高原 · 5,058 m',
  },
  {
    id: 'obs-lasilla',
    nameEn: 'ESO La Silla Observatory',
    nameZh: '拉西拉天文台',
    countryEn: 'Chile',
    countryZh: '智利',
    lat: -29.2563,
    lon: -70.738,
    elevationM: 2400,
    tz: 'America/Santiago',
    noteEn: 'HARPS & NTT · Southern Atacama',
    noteZh: 'HARPS 系外行星光谱仪 · 智利',
  },
  {
    id: 'obs-ctio',
    nameEn: 'Cerro Tololo Inter-American Observatory',
    nameZh: '托洛洛山美洲际天文台',
    countryEn: 'Chile',
    countryZh: '智利',
    lat: -30.169661,
    lon: -70.806525,
    elevationM: 2207,
    tz: 'America/Santiago',
    noteEn: 'Blanco 4m & Vera C. Rubin nearby',
    noteZh: '布兰科 4 米望远镜 · 毗邻鲁宾天文台',
  },
  {
    id: 'obs-lapalma',
    nameEn: 'Roque de los Muchachos Observatory',
    nameZh: '穆查丘斯罗克天文台',
    countryEn: 'Spain (La Palma)',
    countryZh: '西班牙（拉帕尔马岛）',
    lat: 28.763611,
    lon: -17.894722,
    elevationM: 2396,
    tz: 'Atlantic/Canary',
    noteEn: 'Gran Telescopio Canarias (10.4 m)',
    noteZh: '加那利大型望远镜 (10.4 米)',
  },
  {
    id: 'obs-teide',
    nameEn: 'Teide Observatory',
    nameZh: '泰德天文台',
    countryEn: 'Spain (Tenerife)',
    countryZh: '西班牙（特内里费岛）',
    lat: 28.300972,
    lon: -16.510694,
    elevationM: 2390,
    tz: 'Atlantic/Canary',
    noteEn: 'IAC Solar & Nighttime Observatory',
    noteZh: '加那利天体物理研究所',
  },
  {
    id: 'obs-palomar',
    nameEn: 'Palomar Observatory',
    nameZh: '帕洛马山天文台',
    countryEn: 'United States',
    countryZh: '美国',
    lat: 33.356306,
    lon: -116.864806,
    elevationM: 1712,
    tz: 'America/Los_Angeles',
    noteEn: 'Hale 200-inch (5.1 m) Telescope',
    noteZh: '海尔 5.1 米反射望远镜',
  },
  {
    id: 'obs-kittpeak',
    nameEn: 'Kitt Peak National Observatory',
    nameZh: '基特峰国家天文台',
    countryEn: 'United States',
    countryZh: '美国',
    lat: 31.958333,
    lon: -111.596667,
    elevationM: 2096,
    tz: 'America/Phoenix',
    noteEn: 'Mayall 4m & DESI Dark Energy Survey',
    noteZh: '梅奥尔 4 米望远镜 · 索诺兰沙漠',
  },
  {
    id: 'obs-mcdonald',
    nameEn: 'McDonald Observatory',
    nameZh: '麦克唐纳天文台',
    countryEn: 'United States',
    countryZh: '美国',
    lat: 30.6715,
    lon: -104.0225,
    elevationM: 2070,
    tz: 'America/Chicago',
    noteEn: 'Hobby-Eberly 10m · Davis Mountains',
    noteZh: '霍比-埃伯利 10 米望远镜',
  },
  {
    id: 'obs-salt',
    nameEn: 'South African Astronomical Observatory (SALT)',
    nameZh: '南非大型望远镜 (SALT)',
    countryEn: 'South Africa',
    countryZh: '南非',
    lat: -32.376006,
    lon: 20.810678,
    elevationM: 1798,
    tz: 'Africa/Johannesburg',
    noteEn: 'Sutherland Plateau · Karoo Desert',
    noteZh: '萨瑟兰高原 · 卡鲁暗夜区',
  },
  {
    id: 'obs-sidingspring',
    nameEn: 'Siding Spring Observatory',
    nameZh: '赛丁泉天文台',
    countryEn: 'Australia',
    countryZh: '澳大利亚',
    lat: -31.273333,
    lon: 149.064444,
    elevationM: 1165,
    tz: 'Australia/Sydney',
    noteEn: 'Anglo-Australian Telescope · NSW',
    noteZh: '英澳 3.9 米望远镜 · 沃伦邦格尔',
  },
  {
    id: 'obs-lenghu',
    nameEn: 'Lenghu Astronomical Observatory',
    nameZh: '青海冷湖天文观测基地',
    countryEn: 'China',
    countryZh: '中国',
    lat: 38.606944,
    lon: 93.896111,
    elevationM: 4200,
    tz: 'Asia/Shanghai',
    noteEn: 'Saishiteng Mountain · Qaidam Basin',
    noteZh: '赛什腾山 · 亚洲顶级暗夜观测台址',
  },
  {
    id: 'obs-ali',
    nameEn: 'Ngari (Ali) Observatory',
    nameZh: '西藏阿里天文台',
    countryEn: 'China',
    countryZh: '中国',
    lat: 32.326389,
    lon: 80.026389,
    elevationM: 5100,
    tz: 'Asia/Shanghai',
    noteEn: 'Tibetan Plateau · 5,100 m',
    noteZh: '青藏高原高海拔天文台 · 5,100 m',
  },
  {
    id: 'obs-hanle',
    nameEn: 'Indian Astronomical Observatory (Hanle)',
    nameZh: '汉莱印度天文台',
    countryEn: 'India',
    countryZh: '印度',
    lat: 32.779444,
    lon: 78.964167,
    elevationM: 4500,
    tz: 'Asia/Kolkata',
    noteEn: 'Mount Saraswati · Ladakh Dark Sky',
    noteZh: '拉达克暗夜保护区 · 4,500 m',
  },
  {
    id: 'obs-picdumidi',
    nameEn: 'Pic du Midi Observatory',
    nameZh: '比戈尔南峰天文台',
    countryEn: 'France',
    countryZh: '法国',
    lat: 42.936389,
    lon: 0.142778,
    elevationM: 2877,
    tz: 'Europe/Paris',
    noteEn: 'French Pyrenees · 2,877 m',
    noteZh: '比利牛斯山脉 · 2,877 m',
  },
  {
    id: 'obs-mtjohn',
    nameEn: 'University of Canterbury Mt John Observatory',
    nameZh: '约翰山天文台',
    countryEn: 'New Zealand',
    countryZh: '新西兰',
    lat: -43.985278,
    lon: 170.465,
    elevationM: 1029,
    tz: 'Pacific/Auckland',
    noteEn: 'Lake Tekapo · Southern Hemisphere',
    noteZh: '特卡波湖 · 南半球黄金暗夜台址',
  },
  {
    id: 'obs-haleakala',
    nameEn: 'Haleakalā Observatory',
    nameZh: '哈雷阿卡拉天文台',
    countryEn: 'United States (Maui)',
    countryZh: '美国（毛伊岛）',
    lat: 20.7075,
    lon: -156.256944,
    elevationM: 3052,
    tz: 'Pacific/Honolulu',
    noteEn: 'Pan-STARRS & DKIST Solar Telescope',
    noteZh: '泛星计划与 DKIST 太阳望远镜',
  },
  {
    id: 'obs-greenwich',
    nameEn: 'Royal Observatory Greenwich',
    nameZh: '格林尼治皇家天文台',
    countryEn: 'United Kingdom',
    countryZh: '英国',
    lat: 51.476853,
    lon: -0.0005,
    elevationM: 46,
    tz: 'Europe/London',
    noteEn: 'Prime Meridian (0° Longitude)',
    noteZh: '本初子午线原点 (0° 经线)',
  },
];

/**
 * Certified DarkSky International (IDA) Dark Sky Reserves, Parks & Sanctuaries.
 */
export const DARK_SKY_PLACES: DarkSkyPlace[] = [
  {
    id: 'ida-aoraki',
    nameEn: 'Aoraki Mackenzie Dark Sky Reserve',
    nameZh: '奥拉基麦肯齐国际暗夜保护区',
    countryEn: 'New Zealand',
    countryZh: '新西兰',
    designation: 'Reserve',
    certifiedYear: 2012,
    lat: -44.004674,
    lon: 170.477121,
    elevationM: 710,
    tz: 'Pacific/Auckland',
  },
  {
    id: 'ida-namibrand',
    nameEn: 'NamibRand Nature Reserve',
    nameZh: '纳米布兰德暗夜保护区',
    countryEn: 'Namibia',
    countryZh: '纳米比亚',
    designation: 'Reserve',
    certifiedYear: 2012,
    lat: -25.1972,
    lon: 16.0125,
    elevationM: 1050,
    tz: 'Africa/Windhoek',
  },
  {
    id: 'ida-deathvalley',
    nameEn: 'Death Valley National Park',
    nameZh: '死亡谷国家公园暗夜公园',
    countryEn: 'United States',
    countryZh: '美国',
    designation: 'Park',
    certifiedYear: 2013,
    lat: 36.505389,
    lon: -117.079408,
    elevationM: 120,
    tz: 'America/Los_Angeles',
  },
  {
    id: 'ida-bigbend',
    nameEn: 'Big Bend National Park',
    nameZh: '大弯国家公园暗夜公园',
    countryEn: 'United States',
    countryZh: '美国',
    designation: 'Park',
    certifiedYear: 2012,
    lat: 29.2498,
    lon: -103.2502,
    elevationM: 1130,
    tz: 'America/Chicago',
  },
  {
    id: 'ida-bryce',
    nameEn: 'Bryce Canyon National Park',
    nameZh: '布莱斯峡谷国际暗夜公园',
    countryEn: 'United States',
    countryZh: '美国',
    designation: 'Park',
    certifiedYear: 2019,
    lat: 37.593038,
    lon: -112.187089,
    elevationM: 2400,
    tz: 'America/Denver',
  },
  {
    id: 'ida-jasper',
    nameEn: 'Jasper National Park',
    nameZh: '贾斯珀国家公园暗夜保护区',
    countryEn: 'Canada',
    countryZh: '加拿大',
    designation: 'Park',
    certifiedYear: 2011,
    lat: 52.873383,
    lon: -117.954294,
    elevationM: 1062,
    tz: 'America/Edmonton',
  },
  {
    id: 'ida-montmegantic',
    nameEn: 'Mont-Mégantic Dark Sky Reserve',
    nameZh: '梅甘蒂克山国际暗夜保护区',
    countryEn: 'Canada',
    countryZh: '加拿大',
    designation: 'Reserve',
    certifiedYear: 2007,
    lat: 45.4555,
    lon: -71.1528,
    elevationM: 1105,
    tz: 'America/Toronto',
  },
  {
    id: 'ida-kerry',
    nameEn: 'Kerry International Dark Sky Reserve',
    nameZh: '凯里国际暗夜保护区',
    countryEn: 'Ireland',
    countryZh: '爱尔兰',
    designation: 'Reserve',
    certifiedYear: 2014,
    lat: 51.845,
    lon: -10.223,
    elevationM: 85,
    tz: 'Europe/Dublin',
  },
  {
    id: 'ida-exmoor',
    nameEn: 'Exmoor National Park',
    nameZh: '埃克斯穆尔暗夜保护区',
    countryEn: 'United Kingdom',
    countryZh: '英国',
    designation: 'Reserve',
    certifiedYear: 2011,
    lat: 51.142,
    lon: -3.65,
    elevationM: 380,
    tz: 'Europe/London',
  },
  {
    id: 'ida-westhavelland',
    nameEn: 'Westhavelland Nature Park',
    nameZh: '西哈维兰暗夜保护区',
    countryEn: 'Germany',
    countryZh: '德国',
    designation: 'Reserve',
    certifiedYear: 2014,
    lat: 52.685,
    lon: 12.356,
    elevationM: 32,
    tz: 'Europe/Berlin',
  },
  {
    id: 'ida-alqueva',
    nameEn: 'Dark Sky Alqueva',
    nameZh: '阿尔克瓦国际暗夜保护区',
    countryEn: 'Portugal / Spain',
    countryZh: '葡萄牙 / 西班牙',
    designation: 'Reserve',
    certifiedYear: 2011,
    lat: 38.419,
    lon: -7.493,
    elevationM: 190,
    tz: 'Europe/Lisbon',
  },
  {
    id: 'ida-warrumbungle',
    nameEn: 'Warrumbungle National Park',
    nameZh: '沃伦邦格尔国际暗夜公园',
    countryEn: 'Australia',
    countryZh: '澳大利亚',
    designation: 'Park',
    certifiedYear: 2016,
    lat: -31.281,
    lon: 149.005,
    elevationM: 520,
    tz: 'Australia/Sydney',
  },
  {
    id: 'ida-iriomote',
    nameEn: 'Iriomote-Ishigaki National Park',
    nameZh: '西表石垣国际暗夜公园',
    countryEn: 'Japan',
    countryZh: '日本',
    designation: 'Park',
    certifiedYear: 2018,
    lat: 24.333,
    lon: 123.818,
    elevationM: 120,
    tz: 'Asia/Tokyo',
  },
  {
    id: 'ida-yeongyang',
    nameEn: 'Yeongyang Firefly Eco Park',
    nameZh: '英阳萤火虫国际暗夜公园',
    countryEn: 'South Korea',
    countryZh: '韩国',
    designation: 'Park',
    certifiedYear: 2015,
    lat: 36.774,
    lon: 129.218,
    elevationM: 320,
    tz: 'Asia/Seoul',
  },
  {
    id: 'ida-gabrielamistral',
    nameEn: 'Gabriela Mistral Dark Sky Sanctuary',
    nameZh: '加夫列拉·米斯特拉尔暗夜圣地',
    countryEn: 'Chile',
    countryZh: '智利',
    designation: 'Sanctuary',
    certifiedYear: 2015,
    lat: -30.244,
    lon: -70.736,
    elevationM: 2250,
    tz: 'America/Santiago',
  },
  {
    id: 'ida-rakiura',
    nameEn: 'Stewart Island / Rakiura Sanctuary',
    nameZh: '斯图尔特岛暗夜圣地',
    countryEn: 'New Zealand',
    countryZh: '新西兰',
    designation: 'Sanctuary',
    certifiedYear: 2019,
    lat: -46.897,
    lon: 168.127,
    elevationM: 45,
    tz: 'Pacific/Auckland',
  },
];

// Major urban light-dome cores used ONLY as a transparent, clearly labeled heuristic fallback
// alongside the satellite-measured NASA GIBS VIIRS Black Marble radiance layer.
const MAJOR_METRO_CORES: Array<[number, number, number]> = [
  [40.71, -74.01, 140], [34.05, -118.24, 130], [41.88, -87.63, 110], [29.76, -95.37, 100],
  [37.77, -122.42, 90], [43.65, -79.38, 95], [19.43, -99.13, 120], [-23.55, -46.63, 120],
  [-34.60, -58.38, 100], [51.51, -0.13, 135], [48.86, 2.35, 130], [52.37, 4.90, 120],
  [50.85, 4.35, 110], [52.52, 13.40, 100], [45.46, 9.19, 115], [40.42, -3.70, 95],
  [55.76, 37.62, 125], [41.01, 28.98, 110], [30.04, 31.24, 115], [25.20, 55.27, 95],
  [28.61, 77.21, 130], [19.08, 72.88, 115], [39.90, 116.41, 145], [31.23, 121.47, 155],
  [23.13, 113.26, 150], [22.32, 114.17, 110], [35.68, 139.65, 145], [34.69, 135.50, 115],
  [37.57, 126.98, 125], [1.35, 103.82, 95], [13.76, 100.50, 110], [-6.21, 106.85, 115],
  [3.14, 101.69, 95], [-33.87, 151.21, 85], [-37.81, 144.96, 85], [25.03, 121.57, 95],
];

export interface SkyDarknessEstimate {
  bortleRange: string;
  labelEn: string;
  labelZh: string;
  basisEn: string;
  basisZh: string;
  isCertifiedSite: boolean;
}

/**
 * Provides an honest, clearly labeled sky-darkness assessment distinguishing
 * certified IDA / Observatory sites from urban-proximity Bortle estimates.
 */
export function assessSkyDarkness(lat: number, lon: number): SkyDarknessEstimate {
  for (const ida of DARK_SKY_PLACES) {
    if (haversineKm(lat, lon, ida.lat, ida.lon) < 45) {
      return {
        bortleRange: 'Class 1–2',
        labelEn: 'Certified Dark Sky Site',
        labelZh: '国际认证暗夜区',
        basisEn: `IDA ${ida.designation} (${ida.nameEn})`,
        basisZh: `国际暗夜协会认证 · ${ida.nameZh}`,
        isCertifiedSite: true,
      };
    }
  }
  for (const obs of DARK_SKY_OBSERVATORIES) {
    if (obs.id !== 'obs-greenwich' && haversineKm(lat, lon, obs.lat, obs.lon) < 30) {
      return {
        bortleRange: 'Class 1–2',
        labelEn: 'Observatory-Grade Dark Sky',
        labelZh: '专业天文台级暗夜',
        basisEn: `Near ${obs.nameEn}`,
        basisZh: `毗邻 ${obs.nameZh}`,
        isCertifiedSite: true,
      };
    }
  }

  // Distance-weighted proximity heuristic against major metropolitan light domes
  let maxImpact = 0;
  for (const [mLat, mLon, radiusKm] of MAJOR_METRO_CORES) {
    const d = haversineKm(lat, lon, mLat, mLon);
    if (d < radiusKm * 2.2) {
      const impact = Math.max(0, 1 - d / (radiusKm * 1.45));
      if (impact > maxImpact) maxImpact = impact;
    }
  }

  if (maxImpact > 0.72) {
    return {
      bortleRange: 'Class 8–9',
      labelEn: 'Inner-City Sky (Est.)',
      labelZh: '城市中心光害（估算）',
      basisEn: 'Estimated · Enable NASA VIIRS layer for measured radiance',
      basisZh: '基于城市距离估算 · 可开启 NASA VIIRS 夜光图层查看卫星实测',
      isCertifiedSite: false,
    };
  }
  if (maxImpact > 0.42) {
    return {
      bortleRange: 'Class 6–7',
      labelEn: 'Suburban Sky (Est.)',
      labelZh: '近郊光害（估算）',
      basisEn: 'Estimated · Enable NASA VIIRS layer for measured radiance',
      basisZh: '基于城市距离估算 · 可开启 NASA VIIRS 夜光图层查看卫星实测',
      isCertifiedSite: false,
    };
  }
  if (maxImpact > 0.14) {
    return {
      bortleRange: 'Class 4–5',
      labelEn: 'Rural Transition (Est.)',
      labelZh: '乡村过渡区（估算）',
      basisEn: 'Estimated · Enable NASA VIIRS layer for measured radiance',
      basisZh: '基于城市距离估算 · 可开启 NASA VIIRS 夜光图层查看卫星实测',
      isCertifiedSite: false,
    };
  }
  return {
    bortleRange: 'Class 1–3',
    labelEn: 'Remote / Dark Sky (Est.)',
    labelZh: '偏远低光害区（估算）',
    basisEn: 'Estimated · Enable NASA VIIRS layer for measured radiance',
    basisZh: '基于城市距离估算 · 可开启 NASA VIIRS 夜光图层查看卫星实测',
    isCertifiedSite: false,
  };
}
