import * as Astronomy from 'astronomy-engine';
import { MAX_OBSERVATION_MS, MIN_OBSERVATION_MS } from './observationTime';
import type { ObservationDay } from './places';

export const AU_KM = 149_597_870.7;
export const SOLAR_RADIUS_KM = 696_340;
export const SECONDS_PER_DAY = 86_400;
export const AU_PER_DAY_TO_KM_S = AU_KM / SECONDS_PER_DAY;
/** Solar gravitational parameter μ = GM_sun in AU^3 / day^2 (IAU 2015 / Gaussian k^2) */
export const MU_SUN_AU3_DAY2 = 2.959122082855911e-4;
/** Solar gravitational parameter μ = GM_sun in km^3 / s^2 */
export const MU_SUN_KM3_S2 = 1.32712440018e11;
/** J2000 mean obliquity of the ecliptic (degrees) */
export const J2000_OBLIQUITY_DEG = 23.439291111;

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const ROT_EQJ_TO_ECL = Astronomy.Rotation_EQJ_ECL();
const ROT_ECL_TO_EQJ = Astronomy.Rotation_ECL_EQJ();

export type BodyKind = 'star' | 'planet' | 'dwarf' | 'asteroid' | 'comet' | 'interstellar' | 'moon';
export type EphemerisSource = 'vsop87_jpl' | 'jpl_sbdb_kepler' | 'analytical_moon';
export type TrajectoryType = 'elliptical' | 'parabolic' | 'hyperbolic';

export interface Vec3AU {
  x: number; // Ecliptic J2000 +X (vernal equinox) in AU
  y: number; // Ecliptic J2000 +Y (90 deg ecliptic lon) in AU
  z: number; // Ecliptic J2000 +Z (ecliptic north) in AU
}

export type SmallBodyMagnitudeModel =
  | { kind: 'asteroid'; H: number; G: number }
  | { kind: 'comet'; M1: number; K1: number };

/**
 * Apparent visual magnitude of an asteroid (IAU H-G system) or a comet
 * (total-magnitude law m = M1 + 5 log Δ + K1 log r).
 */
export function smallBodyApparentMagnitude(
  model: SmallBodyMagnitudeModel,
  helioDistAU: number,
  geoDistAU: number,
  phaseAngleDeg: number
): number {
  if (model.kind === 'comet') {
    return model.M1 + 5 * Math.log10(geoDistAU) + model.K1 * Math.log10(helioDistAU);
  }
  const tanHalf = Math.tan((phaseAngleDeg * Math.PI) / 360);
  const phi1 = Math.exp(-3.33 * Math.pow(tanHalf, 0.63));
  const phi2 = Math.exp(-1.87 * Math.pow(tanHalf, 1.22));
  return model.H + 5 * Math.log10(helioDistAU * geoDistAU)
    - 2.5 * Math.log10((1 - model.G) * phi1 + model.G * phi2);
}

export interface OrbitalElementSet {
  id: string;
  nameEn: string;
  nameZh: string;
  designation: string;
  kind: BodyKind;
  ephemerisSource: EphemerisSource;
  astronomyBody?: Astronomy.Body;
  /** Brightness model for small bodies (JPL SBDB photometric parameters). */
  magnitudeModel?: SmallBodyMagnitudeModel;
  color: string;
  accentColor: string;
  // Authentic J2000 / JPL SBDB osculating orbital elements
  a: number; // Semi-major axis in AU (negative for hyperbolic e > 1)
  e: number; // Eccentricity (0 <= e < 1 elliptical, e == 1 parabolic, e > 1 hyperbolic)
  i: number; // Inclination to J2000 ecliptic (deg)
  Om: number; // Longitude of ascending node Ω (deg)
  w: number; // Argument of periapsis ω (deg)
  M0: number; // Mean anomaly at epoch (deg; 0 at perihelion passage epochJD for comets/hyperbolic)
  epochJD: number; // Reference Julian Date (2451545.0 = J2000.0)
  q?: number; // Perihelion distance in AU (required for parabolic/hyperbolic)
  periodDays: number; // Sidereal orbital period in days (Infinity for hyperbolic)
  // Secular precession rates per Julian century (Standish / JPL 1800–2050)
  dOmPerCentury?: number; // deg / century
  dwPerCentury?: number; // deg / century
  dePerCentury?: number; // / century
  diPerCentury?: number; // deg / century
  // Physical properties (IAU / NASA Fact Sheets)
  radiusKm: number; // Volumetric mean radius in km
  axialTiltDeg: number; // Obliquity to orbit in deg (> 90 deg = retrograde rotation)
  rotationPeriodHours: number; // Sidereal rotation period in hours (negative = retrograde)
  hasRings?: boolean;
  ringInnerRatio?: number; // In units of planet radius
  ringOuterRatio?: number;
  massRatioSun?: number; // Body mass / Solar mass (for perturbation disclosure)
  parentId?: string; // For natural satellites
  accuracyNoteEn: string;
  accuracyNoteZh: string;
}

export interface OrbitalState {
  id: string;
  kind: BodyKind;
  ephemerisSource: EphemerisSource;
  trajectoryType: TrajectoryType;
  /** Heliocentric J2000 Ecliptic position in AU */
  helioEclAU: Vec3AU;
  /** Solar System Barycentric J2000 Ecliptic position in AU */
  baryEclAU: Vec3AU;
  /** Heliocentric J2000 Ecliptic velocity vector in km/s */
  velKmS: Vec3AU;
  /** Instantaneous heliocentric speed in km/s */
  speedKmS: number;
  /** Instantaneous heliocentric distance r in AU */
  helioDistAU: number;
  /** Geocentric distance Δ in AU */
  geoDistAU: number;
  /** Geocentric J2000 equatorial RA (deg) & Dec (deg) */
  raDeg: number;
  decDeg: number;
  /** Derived osculating orbital parameters at epoch */
  aAU: number;
  bAU: number; // Semi-minor axis (for hyperbolic: |a| * sqrt(e^2 - 1))
  eccentricity: number;
  inclinationDeg: number;
  ascendingNodeDeg: number;
  argPeriapsisDeg: number;
  perihelionAU: number;
  aphelionAU: number | null; // null for parabolic / hyperbolic
  periodDays: number | null;
  meanAnomalyDeg: number;
  eccentricAnomalyDeg: number;
  trueAnomalyDeg: number;
  perihelionSpeedKmS: number;
  aphelionSpeedKmS: number | null;
  axialTiltDeg: number;
  rotationPeriodHours: number;
  isRetrogradeRotation: boolean;
  /** Apparent geocentric motion & photometry */
  apparentMag: number | null;
  phaseFraction: number | null;
  phaseAngleDeg: number | null;
  elongationDeg: number | null;
  elongationSide: 'morning' | 'evening' | null;
  isApparentRetrograde: boolean | null;
  eclipticLonRateDegDay: number | null;
  ringTiltDeg: number | null;
}

export interface MoonOrbitalDef {
  id: string;
  parentId: string;
  nameEn: string;
  nameZh: string;
  color: string;
  radiusKm: number;
  semiMajorKm: number;
  eccentricity: number;
  inclinationDeg: number; // Relative to parent's equatorial plane (or ecliptic for Moon)
  periodDays: number; // Negative for retrograde orbits (e.g. Triton)
  phase0Deg: number; // Mean longitude at J2000
  ephemerisSource: EphemerisSource;
}

export interface TwilightSchedule {
  civilDawn: Date | null;
  civilDusk: Date | null;
  nauticalDawn: Date | null;
  nauticalDusk: Date | null;
  astroDawn: Date | null;
  astroDusk: Date | null;
  sunrise: Date | null;
  sunset: Date | null;
}

export interface UpcomingEventsSummary {
  nextSolarEclipse: { date: Date; kind: string; obscuration: number | null } | null;
  nextLunarEclipse: { date: Date; kind: string; obscuration: number | null } | null;
  closestConjunction: {
    bodyA: string;
    bodyB: string;
    separationDeg: number;
    labelEn: string;
    labelZh: string;
  } | null;
}

const J2000_JD = 2451545.0;

function wrap360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function wrap180(deg: number): number {
  const w = wrap360(deg);
  return w > 180 ? w - 360 : w;
}

export function dateToJulianDate(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

// JPL SBDB orbit 16: JD 2458006.007321375 TDB, approximately 12:09:23 UTC.
export const OUMUAMUA_PERIHELION_UTC = '2017-09-09T12:09:23Z';

/**
 * Authoritative J2000 / NASA JPL Horizons & Small-Body Database catalog
 * Major planets use VSOP87 / ELP2000 (astronomy-engine) for live 3D vectors & perturbations,
 * paired with Standish/JPL secular osculating elements for orbital geometry & precession telemetry.
 */
export const SOLAR_SYSTEM_BODIES: OrbitalElementSet[] = [
  {
    id: 'sun',
    nameEn: 'The Sun',
    nameZh: '太阳',
    designation: 'Sol · G2V',
    kind: 'star',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Sun,
    color: '#FDE68A',
    accentColor: '#F59E0B',
    a: 0,
    e: 0,
    i: 0,
    Om: 0,
    w: 0,
    M0: 0,
    epochJD: J2000_JD,
    periodDays: 0,
    radiusKm: 696_340,
    axialTiltDeg: 7.25,
    rotationPeriodHours: 609.12, // 25.38 days sidereal equatorial
    massRatioSun: 1,
    accuracyNoteEn: 'VSOP87 / JPL DE405-validated barycentric reflex motion (SSB offset up to ~2.1 R☉).',
    accuracyNoteZh: '基于 VSOP87 / JPL 验证的太阳系质心反冲运动（太阳偏离质心可达约 2.1 个太阳半径）。',
  },
  {
    id: 'mercury',
    nameEn: 'Mercury',
    nameZh: '水星',
    designation: 'Planet I',
    kind: 'planet',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Mercury,
    color: '#B8B1A6',
    accentColor: '#78716C',
    a: 0.38709927,
    e: 0.20563593,
    i: 7.00497902,
    Om: 48.33076593,
    w: 29.12703035,
    M0: 174.79252722,
    epochJD: J2000_JD,
    periodDays: 87.9691,
    dOmPerCentury: -0.12534081,
    dwPerCentury: 0.15995913, // Includes general relativistic + planetary perihelion precession
    dePerCentury: 0.00001906,
    diPerCentury: -0.00594749,
    radiusKm: 2_439.7,
    axialTiltDeg: 0.034,
    rotationPeriodHours: 1407.6,
    massRatioSun: 1.6601e-7,
    accuracyNoteEn: 'VSOP87 full planetary perturbation series validated within ±1′ of JPL DE440.',
    accuracyNoteZh: '采用 VSOP87 行星摄动级数，与 NASA JPL DE440 偏差在 ±1 角分以内。',
  },
  {
    id: 'venus',
    nameEn: 'Venus',
    nameZh: '金星',
    designation: 'Planet II',
    kind: 'planet',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Venus,
    color: '#F3DFAC',
    accentColor: '#D97706',
    a: 0.72333566,
    e: 0.00677672,
    i: 3.39467605,
    Om: 76.67984255,
    w: 54.92262463,
    M0: 50.37663232,
    epochJD: J2000_JD,
    periodDays: 224.7008,
    dOmPerCentury: -0.27769418,
    dwPerCentury: 0.04440558,
    dePerCentury: -0.00004107,
    diPerCentury: -0.0007889,
    radiusKm: 6_051.8,
    axialTiltDeg: 177.36, // Retrograde axial spin
    rotationPeriodHours: -5832.5,
    massRatioSun: 2.4478e-6,
    accuracyNoteEn: 'VSOP87 full planetary perturbation series validated within ±1′ of JPL DE440.',
    accuracyNoteZh: '采用 VSOP87 行星摄动级数，与 NASA JPL DE440 偏差在 ±1 角分以内。',
  },
  {
    id: 'earth',
    nameEn: 'Earth',
    nameZh: '地球',
    designation: 'Planet III · Terra',
    kind: 'planet',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Earth,
    color: '#60A5FA',
    accentColor: '#0A84FF',
    a: 1.00000261,
    e: 0.01671123,
    i: 0.00001531,
    Om: 0.0,
    w: 102.93768193,
    M0: 357.52910918,
    epochJD: J2000_JD,
    periodDays: 365.25636,
    dOmPerCentury: 0.0,
    dwPerCentury: 0.32327364,
    dePerCentury: -0.00004392,
    diPerCentury: -0.01294668,
    radiusKm: 6_371.0,
    axialTiltDeg: 23.4393,
    rotationPeriodHours: 23.93447,
    massRatioSun: 3.0035e-6,
    accuracyNoteEn: 'VSOP87 Earth-Moon barycenter + ELP2000 lunar reflex validated against JPL DE440.',
    accuracyNoteZh: '基于 VSOP87 地月质心与 ELP2000 月球反冲模型，经 JPL DE440 校验。',
  },
  {
    id: 'mars',
    nameEn: 'Mars',
    nameZh: '火星',
    designation: 'Planet IV',
    kind: 'planet',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Mars,
    color: '#DC6B45',
    accentColor: '#9A3412',
    a: 1.52371034,
    e: 0.0933941,
    i: 1.84969142,
    Om: 49.55953891,
    w: 286.49683198,
    M0: 19.39019754,
    epochJD: J2000_JD,
    periodDays: 686.9796,
    dOmPerCentury: -0.29257343,
    dwPerCentury: 0.44441088,
    dePerCentury: 0.00007882,
    diPerCentury: -0.00813131,
    radiusKm: 3_389.5,
    axialTiltDeg: 25.19,
    rotationPeriodHours: 24.6229,
    massRatioSun: 3.2272e-7,
    accuracyNoteEn: 'VSOP87 full planetary perturbation series validated within ±1′ of JPL DE440.',
    accuracyNoteZh: '采用 VSOP87 行星摄动级数，与 NASA JPL DE440 偏差在 ±1 角分以内。',
  },
  {
    id: 'ceres',
    nameEn: '1 Ceres',
    nameZh: '谷神星',
    designation: 'Dwarf Planet · Main Belt',
    kind: 'dwarf',
    ephemerisSource: 'jpl_sbdb_kepler',
    magnitudeModel: { kind: 'asteroid', H: 3.34, G: 0.12 },
    color: '#9CA3AF',
    accentColor: '#6B7280',
    // NASA JPL Small-Body Database J2000 osculating elements (Epoch JD 2460400.5 = 2024-03-31)
    a: 2.7671825,
    e: 0.0789122,
    i: 10.58779,
    Om: 80.25498,
    w: 73.28561,
    M0: 108.1652,
    epochJD: 2460400.5,
    periodDays: 1681.28,
    radiusKm: 469.7,
    axialTiltDeg: 4.0,
    rotationPeriodHours: 9.074,
    accuracyNoteEn: 'JPL Small-Body Database two-body osculating elements (ignores minor Jovian perturbations over multi-decade spans).',
    accuracyNoteZh: '基于 NASA JPL 小天体数据库二体瞬时轨道根数（跨数十年时未计入微弱木星摄动）。',
  },
  {
    id: 'vesta',
    nameEn: '4 Vesta',
    nameZh: '灶神星',
    designation: 'Asteroid · Main Belt',
    kind: 'asteroid',
    ephemerisSource: 'jpl_sbdb_kepler',
    magnitudeModel: { kind: 'asteroid', H: 3.25, G: 0.32 },
    color: '#CBD5E1',
    accentColor: '#94A3B8',
    // NASA JPL Small-Body Database osculating elements (Epoch JD 2460400.5)
    a: 2.3615126,
    e: 0.0894391,
    i: 7.14191,
    Om: 103.7113,
    w: 151.6621,
    M0: 299.418,
    epochJD: 2460400.5,
    periodDays: 1325.49,
    radiusKm: 262.7,
    axialTiltDeg: 29.0,
    rotationPeriodHours: 5.342,
    accuracyNoteEn: 'JPL Small-Body Database two-body osculating elements (accurate to ~0.1° near epoch).',
    accuracyNoteZh: '基于 NASA JPL 小天体数据库二体轨道根数（历元附近精度约 0.1°）。',
  },
  {
    id: 'pallas',
    nameEn: '2 Pallas',
    nameZh: '智神星',
    designation: 'Asteroid · High-Inclination',
    kind: 'asteroid',
    ephemerisSource: 'jpl_sbdb_kepler',
    magnitudeModel: { kind: 'asteroid', H: 4.11, G: 0.11 },
    color: '#A8B3C4',
    accentColor: '#64748B',
    // NASA JPL Small-Body Database osculating elements (Epoch JD 2460400.5)
    a: 2.771795,
    e: 0.230511,
    i: 34.9258, // Famously steep 34.9 deg inclination!
    Om: 172.9188,
    w: 310.8732,
    M0: 151.312,
    epochJD: 2460400.5,
    periodDays: 1685.49,
    radiusKm: 256.0,
    axialTiltDeg: 84.0,
    rotationPeriodHours: 7.813,
    accuracyNoteEn: 'JPL Small-Body Database two-body osculating elements showcasing authentic 34.9° orbital inclination.',
    accuracyNoteZh: '基于 NASA JPL 小天体数据库轨道根数，真实呈现 34.9° 高倾角轨道。',
  },
  {
    id: 'jupiter',
    nameEn: 'Jupiter',
    nameZh: '木星',
    designation: 'Planet V',
    kind: 'planet',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Jupiter,
    color: '#DFBE96',
    accentColor: '#B45309',
    a: 5.202887,
    e: 0.04838624,
    i: 1.30439695,
    Om: 100.47390909,
    w: 274.25457078,
    M0: 19.66796068,
    epochJD: J2000_JD,
    periodDays: 4332.589,
    dOmPerCentury: 0.20469106,
    dwPerCentury: 0.21252668,
    dePerCentury: -0.00013253,
    diPerCentury: -0.00183714,
    radiusKm: 69_911,
    axialTiltDeg: 3.13,
    rotationPeriodHours: 9.925,
    massRatioSun: 9.5479e-4,
    accuracyNoteEn: 'VSOP87 full planetary perturbation series (including Jupiter-Saturn Great Inequality) validated against JPL DE440.',
    accuracyNoteZh: '采用 VSOP87 行星摄动级数（含木土大不等摄动），经 JPL DE440 校验。',
  },
  {
    id: 'saturn',
    nameEn: 'Saturn',
    nameZh: '土星',
    designation: 'Planet VI',
    kind: 'planet',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Saturn,
    color: '#EAD49B',
    accentColor: '#CA8A04',
    a: 9.53667594,
    e: 0.05386179,
    i: 2.48599187,
    Om: 113.66242448,
    w: 338.93645383,
    M0: 317.35536592,
    epochJD: J2000_JD,
    periodDays: 10759.22,
    dOmPerCentury: -0.28867794,
    dwPerCentury: -0.41897216,
    dePerCentury: -0.00050991,
    diPerCentury: 0.00193609,
    radiusKm: 58_232,
    axialTiltDeg: 26.73,
    rotationPeriodHours: 10.656,
    hasRings: true,
    ringInnerRatio: 1.24,
    ringOuterRatio: 2.33,
    massRatioSun: 2.8588e-4,
    accuracyNoteEn: 'VSOP87 full planetary perturbation series with live ring-plane tilt validated against JPL DE440.',
    accuracyNoteZh: '采用 VSOP87 行星摄动级数并实时计算土星环倾角，经 JPL DE440 校验。',
  },
  {
    id: 'uranus',
    nameEn: 'Uranus',
    nameZh: '天王星',
    designation: 'Planet VII',
    kind: 'planet',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Uranus,
    color: '#8CD7DF',
    accentColor: '#0891B2',
    a: 19.18916464,
    e: 0.04725744,
    i: 0.77263783,
    Om: 74.01692503,
    w: 96.93735127,
    M0: 142.28382821,
    epochJD: J2000_JD,
    periodDays: 30688.5,
    dOmPerCentury: 0.04240589,
    dwPerCentury: 0.40805281,
    dePerCentury: -0.00004397,
    diPerCentury: -0.00242939,
    radiusKm: 25_362,
    axialTiltDeg: 97.77, // Sideways retrograde spin!
    rotationPeriodHours: -17.24,
    hasRings: true,
    ringInnerRatio: 1.55,
    ringOuterRatio: 2.02,
    massRatioSun: 4.3662e-5,
    accuracyNoteEn: 'VSOP87 planetary perturbation ephemeris validated within ±1′ of JPL DE440.',
    accuracyNoteZh: '采用 VSOP87 行星摄动星历，与 JPL DE440 偏差在 ±1 角分以内。',
  },
  {
    id: 'neptune',
    nameEn: 'Neptune',
    nameZh: '海王星',
    designation: 'Planet VIII',
    kind: 'planet',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Neptune,
    color: '#6B93F5',
    accentColor: '#2563EB',
    a: 30.06992276,
    e: 0.00859048,
    i: 1.77004347,
    Om: 131.78422574,
    w: 273.18053653,
    M0: 259.91520804,
    epochJD: J2000_JD,
    periodDays: 60195.0,
    dOmPerCentury: -0.00508664,
    dwPerCentury: -0.32241464,
    dePerCentury: 0.00005105,
    diPerCentury: 0.00035372,
    radiusKm: 24_622,
    axialTiltDeg: 28.32,
    rotationPeriodHours: 16.11,
    massRatioSun: 5.1514e-5,
    accuracyNoteEn: 'VSOP87 planetary perturbation ephemeris validated within ±1′ of JPL DE440.',
    accuracyNoteZh: '采用 VSOP87 行星摄动星历，与 JPL DE440 偏差在 ±1 角分以内。',
  },
  {
    id: 'pluto',
    nameEn: 'Pluto',
    nameZh: '冥王星',
    designation: '134340 Pluto · Dwarf Planet',
    kind: 'dwarf',
    ephemerisSource: 'vsop87_jpl',
    astronomyBody: Astronomy.Body.Pluto,
    color: '#D6C3B0',
    accentColor: '#A68A74',
    a: 39.48211675,
    e: 0.2488273,
    i: 17.14001206,
    Om: 110.30393684,
    w: 113.76349464,
    M0: 14.882,
    epochJD: J2000_JD,
    periodDays: 90560.0,
    dOmPerCentury: -0.01183482,
    dwPerCentury: -0.02026,
    radiusKm: 1_188.3,
    axialTiltDeg: 122.53, // Retrograde spin
    rotationPeriodHours: -153.29,
    accuracyNoteEn: 'JPL-validated numerical integration model (astronomy-engine Pluto ephemeris, 1700–2300 AD).',
    accuracyNoteZh: '采用经 JPL 校验的冥王星数值星历模型（1700–2300 年有效）。',
  },
  {
    id: 'eris',
    nameEn: '136199 Eris',
    nameZh: '阋神星',
    designation: 'Scattered-Disc Dwarf Planet',
    kind: 'dwarf',
    ephemerisSource: 'jpl_sbdb_kepler',
    magnitudeModel: { kind: 'asteroid', H: -1.25, G: 0.15 },
    color: '#E2E8F0',
    accentColor: '#94A3B8',
    // NASA JPL SBDB osculating elements (Epoch JD 2460400.5)
    a: 67.864,
    e: 0.43607,
    i: 44.04,
    Om: 35.951,
    w: 151.639,
    M0: 209.42,
    epochJD: 2460400.5,
    periodDays: 204_199,
    radiusKm: 1_163,
    axialTiltDeg: 78.0,
    rotationPeriodHours: 25.9,
    accuracyNoteEn: 'JPL Small-Body Database osculating Keplerian elements (high 44° inclination scattered-disc orbit).',
    accuracyNoteZh: '基于 NASA JPL 小天体数据库瞬时轨道根数（44° 高倾角离散盘轨道）。',
  },
  {
    id: 'halley',
    nameEn: '1P/Halley',
    nameZh: '哈雷彗星',
    designation: 'Periodic Comet · Retrograde',
    kind: 'comet',
    ephemerisSource: 'jpl_sbdb_kepler',
    magnitudeModel: { kind: 'comet', M1: 5.5, K1: 8 },
    color: '#7DD3FC',
    accentColor: '#0A84FF',
    // NASA JPL SBDB J2000 elements (1986 perihelion passage Tp = JD 2446467.395 = 1986-02-05.9 UTC)
    a: 17.834144,
    e: 0.9671429,
    i: 162.26269, // True retrograde orbit!
    Om: 58.42008,
    w: 111.33249,
    M0: 0,
    epochJD: 2446467.395,
    q: 0.585978,
    periodDays: 27_510.0, // ~75.32 years (next perihelion ~2061)
    radiusKm: 5.5,
    axialTiltDeg: 0,
    rotationPeriodHours: 52.8,
    accuracyNoteEn: 'JPL SBDB osculating two-body ellipse (Tp 1986-02-05; non-gravitational outgassing & planetary perturbations shift 2061 perihelion by ~months).',
    accuracyNoteZh: '基于 NASA JPL 小天体数据库二体椭圆轨道（1986 年近日点；非引力喷流与行星摄动会影响 2061 年回归时刻）。',
  },
  {
    id: 'neowise',
    nameEn: 'C/2020 F3 (NEOWISE)',
    nameZh: '新智彗星',
    designation: 'Long-Period Comet · Highly Eccentric Ellipse',
    kind: 'comet',
    ephemerisSource: 'jpl_sbdb_kepler',
    magnitudeModel: { kind: 'comet', M1: 6.5, K1: 8 },
    color: '#BAE6FD',
    accentColor: '#0284C7',
    // NASA JPL SBDB osculating elements (Tp = JD 2459034.179 = 2020-07-03.68 UTC)
    a: 358.4,
    e: 0.9991779,
    i: 128.9375,
    Om: 61.0104,
    w: 37.2784,
    M0: 0,
    epochJD: 2459034.179,
    q: 0.29467,
    periodDays: 2_478_000,
    radiusKm: 2.5,
    axialTiltDeg: 0,
    rotationPeriodHours: 7.6,
    accuracyNoteEn: 'JPL SBDB highly eccentric osculating ellipse (e = 0.9992, perihelion 2020-07-03 at 0.295 AU).',
    accuracyNoteZh: '基于 NASA JPL 的高偏心率椭圆轨道（偏心率 0.9992，2020 年 7 月 3 日经过近日点，距太阳 0.295 AU）。',
  },
  {
    id: 'oumuamua',
    nameEn: '1I/ʻOumuamua',
    nameZh: '奥陌陌星际天体',
    designation: 'Interstellar · Hyperbolic (e = 1.20)',
    kind: 'interstellar',
    ephemerisSource: 'jpl_sbdb_kepler',
    magnitudeModel: { kind: 'asteroid', H: 22.1, G: 0.15 },
    color: '#FCA5A5',
    accentColor: '#EF4444',
    // JPL SBDB orbit 16, with mean anomaly measured from perihelion on the UTC clock.
    a: -1.272345007,
    e: 1.201133796,
    i: 122.741706,
    Om: 24.596910,
    w: 241.810536,
    M0: 0,
    epochJD: dateToJulianDate(new Date(OUMUAMUA_PERIHELION_UTC)),
    q: 0.255911581,
    periodDays: Infinity,
    radiusKm: 0.115,
    axialTiltDeg: 0,
    rotationPeriodHours: 7.3,
    accuracyNoteEn: 'Two-body approximation using JPL SBDB orbit 16. Perihelion on September 9, 2017.',
    accuracyNoteZh: '采用 JPL 小天体数据库第 16 号轨道解作二体近似。2017 年 9 月 9 日经过近日点。',
  },
];

export const NATURAL_MOONS: MoonOrbitalDef[] = [
  {
    id: 'moon',
    parentId: 'earth',
    nameEn: 'Moon',
    nameZh: '月球',
    color: '#E5E7EB',
    radiusKm: 1_737.4,
    semiMajorKm: 384_400,
    eccentricity: 0.0549,
    inclinationDeg: 5.145,
    periodDays: 27.32166,
    phase0Deg: 218.3,
    ephemerisSource: 'vsop87_jpl',
  },
  {
    id: 'phobos',
    parentId: 'mars',
    nameEn: 'Phobos',
    nameZh: '火卫一',
    color: '#A8A29E',
    radiusKm: 11.27,
    semiMajorKm: 9_376,
    eccentricity: 0.0151,
    inclinationDeg: 1.09,
    periodDays: 0.31891,
    phase0Deg: 92,
    ephemerisSource: 'analytical_moon',
  },
  {
    id: 'deimos',
    parentId: 'mars',
    nameEn: 'Deimos',
    nameZh: '火卫二',
    color: '#C7BFB5',
    radiusKm: 6.2,
    semiMajorKm: 23_463,
    eccentricity: 0.00033,
    inclinationDeg: 0.93,
    periodDays: 1.263,
    phase0Deg: 210,
    ephemerisSource: 'analytical_moon',
  },
  {
    id: 'io',
    parentId: 'jupiter',
    nameEn: 'Io',
    nameZh: '木卫一',
    color: '#FDE047',
    radiusKm: 1_821.6,
    semiMajorKm: 421_700,
    eccentricity: 0.0041,
    inclinationDeg: 0.05,
    periodDays: 1.76914,
    phase0Deg: 106,
    ephemerisSource: 'vsop87_jpl',
  },
  {
    id: 'europa',
    parentId: 'jupiter',
    nameEn: 'Europa',
    nameZh: '木卫二',
    color: '#E0F2FE',
    radiusKm: 1_560.8,
    semiMajorKm: 671_034,
    eccentricity: 0.009,
    inclinationDeg: 0.47,
    periodDays: 3.55118,
    phase0Deg: 175,
    ephemerisSource: 'vsop87_jpl',
  },
  {
    id: 'ganymede',
    parentId: 'jupiter',
    nameEn: 'Ganymede',
    nameZh: '木卫三',
    color: '#D6D3D1',
    radiusKm: 2_634.1,
    semiMajorKm: 1_070_412,
    eccentricity: 0.0013,
    inclinationDeg: 0.2,
    periodDays: 7.15455,
    phase0Deg: 44,
    ephemerisSource: 'vsop87_jpl',
  },
  {
    id: 'callisto',
    parentId: 'jupiter',
    nameEn: 'Callisto',
    nameZh: '木卫四',
    color: '#A8A29E',
    radiusKm: 2_410.3,
    semiMajorKm: 1_882_709,
    eccentricity: 0.0074,
    inclinationDeg: 0.19,
    periodDays: 16.68902,
    phase0Deg: 292,
    ephemerisSource: 'vsop87_jpl',
  },
  {
    id: 'enceladus',
    parentId: 'saturn',
    nameEn: 'Enceladus',
    nameZh: '土卫二',
    color: '#F8FAFC',
    radiusKm: 252.1,
    semiMajorKm: 237_948,
    eccentricity: 0.0047,
    inclinationDeg: 0.02,
    periodDays: 1.37022,
    phase0Deg: 128,
    ephemerisSource: 'analytical_moon',
  },
  {
    id: 'titan',
    parentId: 'saturn',
    nameEn: 'Titan',
    nameZh: '土卫六',
    color: '#FBBF24',
    radiusKm: 2_574.7,
    semiMajorKm: 1_221_870,
    eccentricity: 0.0288,
    inclinationDeg: 0.35,
    periodDays: 15.945,
    phase0Deg: 263,
    ephemerisSource: 'analytical_moon',
  },
  {
    id: 'titania',
    parentId: 'uranus',
    nameEn: 'Titania',
    nameZh: '天卫三',
    color: '#CBD5E1',
    radiusKm: 788.4,
    semiMajorKm: 435_910,
    eccentricity: 0.0011,
    inclinationDeg: 0.34,
    periodDays: 8.70623,
    phase0Deg: 18,
    ephemerisSource: 'analytical_moon',
  },
  {
    id: 'triton',
    parentId: 'neptune',
    nameEn: 'Triton',
    nameZh: '海卫一',
    color: '#E2E8F0',
    radiusKm: 1_353.4,
    semiMajorKm: 354_759,
    eccentricity: 0.000016,
    inclinationDeg: 156.88, // Captured Kuiper Belt object in retrograde orbit!
    periodDays: -5.87685,
    phase0Deg: 141,
    ephemerisSource: 'analytical_moon',
  },
  {
    id: 'charon',
    parentId: 'pluto',
    nameEn: 'Charon',
    nameZh: '冥卫一',
    color: '#94A3B8',
    radiusKm: 606.0,
    semiMajorKm: 19_591,
    eccentricity: 0.0002,
    inclinationDeg: 0.08,
    periodDays: 6.38723,
    phase0Deg: 75,
    ephemerisSource: 'analytical_moon',
  },
];

// =========================================================================
// UNIVERSAL CONIC-SECTION SOLVER (ELLIPTICAL, PARABOLIC, HYPERBOLIC)
// =========================================================================

/** Solve Kepler's elliptical equation M = E - e*sin(E) via Newton-Raphson to <1e-12 rad */
export function solveEllipticalKepler(Mrad: number, e: number): number {
  const M = ((((Mrad + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  let E = e > 0.8 ? (M >= 0 ? Math.PI : -Math.PI) * 0.85 : M + e * Math.sin(M);
  for (let iter = 0; iter < 16; iter++) {
    const f = E - e * Math.sin(E) - M;
    const fp = 1 - e * Math.cos(E);
    const dE = f / fp;
    E -= dE;
    if (Math.abs(dE) < 1e-12) break;
  }
  return E;
}

/** Solve Hyperbolic Kepler's equation M_h = e*sinh(H) - H via Newton-Raphson to <1e-12 rad */
export function solveHyperbolicKepler(Mh: number, e: number): number {
  let H = Math.asinh(Mh / e);
  for (let iter = 0; iter < 20; iter++) {
    const f = e * Math.sinh(H) - H - Mh;
    const fp = e * Math.cosh(H) - 1;
    const dH = f / fp;
    H -= dH;
    if (Math.abs(dH) < 1e-12) break;
  }
  return H;
}

function hyperbolicMeanAnomaly(el: OrbitalElementSet, daysSinceEpoch: number): number {
  const meanMotion = Math.sqrt(MU_SUN_AU3_DAY2 / Math.abs(el.a) ** 3);
  return el.M0 * D2R + meanMotion * daysSinceEpoch;
}

/** Solve Barker's cubic equation for parabolic trajectory (e == 1): D + D^3/3 = 3 * sqrt(mu / (2 q^3)) * dt */
export function solveParabolicBarker(dtDays: number, qAU: number): { nuRad: number; rAU: number } {
  const W = 1.5 * Math.sqrt(MU_SUN_AU3_DAY2 / (2 * qAU * qAU * qAU)) * dtDays;
  const Y = Math.cbrt(W + Math.sqrt(W * W + 1));
  const D = Y - 1 / Y; // D = tan(nu / 2)
  const nuRad = 2 * Math.atan(D);
  const rAU = qAU * (1 + D * D);
  return { nuRad, rAU };
}

function perifocalToEcliptic(
  xp: number,
  yp: number,
  OmDeg: number,
  wDeg: number,
  iDeg: number
): Vec3AU {
  const Om = OmDeg * D2R;
  const w = wDeg * D2R;
  const inc = iDeg * D2R;
  const cO = Math.cos(Om);
  const sO = Math.sin(Om);
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const ci = Math.cos(inc);
  const si = Math.sin(inc);

  // Standard Gauss / Murray-Dermott perifocal -> J2000 ecliptic rotation matrix
  const Px = cO * cw - sO * sw * ci;
  const Py = sO * cw + cO * sw * ci;
  const Pz = sw * si;

  const Qx = -cO * sw - sO * cw * ci;
  const Qy = -sO * sw + cO * cw * ci;
  const Qz = cw * si;

  return {
    x: xp * Px + yp * Qx,
    y: xp * Py + yp * Qy,
    z: xp * Pz + yp * Qz,
  };
}

/**
 * Evaluates full 3D heliocentric J2000 ecliptic position, velocity, and anomalies
 * from osculating elements with secular precession rates.
 */
export function solveConicState(el: OrbitalElementSet, date: Date): {
  posAU: Vec3AU;
  velKmS: Vec3AU;
  meanAnomalyDeg: number;
  eccentricAnomalyDeg: number;
  trueAnomalyDeg: number;
  eEff: number;
  iEff: number;
  OmEff: number;
  wEff: number;
} {
  const jd = dateToJulianDate(date);
  const Tcenturies = (jd - J2000_JD) / 36525.0;
  const dtDays = jd - el.epochJD;

  const eEff = Math.max(0, el.e + (el.dePerCentury ?? 0) * Tcenturies);
  const iEff = el.i + (el.diPerCentury ?? 0) * Tcenturies;
  const OmEff = wrap360(el.Om + (el.dOmPerCentury ?? 0) * Tcenturies);
  const wEff = wrap360(el.w + (el.dwPerCentury ?? 0) * Tcenturies);

  if (Math.abs(eEff - 1.0) < 1e-6 && el.q) {
    // Parabolic (e = 1)
    const { nuRad, rAU } = solveParabolicBarker(dtDays, el.q);
    const xp = rAU * Math.cos(nuRad);
    const yp = rAU * Math.sin(nuRad);
    const p = 2 * el.q;
    const fac = Math.sqrt(MU_SUN_AU3_DAY2 / p);
    const vxp = -fac * Math.sin(nuRad);
    const vyp = fac * (1 + Math.cos(nuRad));
    const posAU = perifocalToEcliptic(xp, yp, OmEff, wEff, iEff);
    const velAUDay = perifocalToEcliptic(vxp, vyp, OmEff, wEff, iEff);
    return {
      posAU,
      velKmS: {
        x: velAUDay.x * AU_PER_DAY_TO_KM_S,
        y: velAUDay.y * AU_PER_DAY_TO_KM_S,
        z: velAUDay.z * AU_PER_DAY_TO_KM_S,
      },
      meanAnomalyDeg: 0,
      eccentricAnomalyDeg: Math.tan(nuRad / 2) * R2D,
      trueAnomalyDeg: wrap360(nuRad * R2D),
      eEff,
      iEff,
      OmEff,
      wEff,
    };
  }

  if (eEff > 1.0) {
    // Hyperbolic (e > 1, a < 0)
    const absA = Math.abs(el.a);
    const Mh = hyperbolicMeanAnomaly(el, dtDays);
    const H = solveHyperbolicKepler(Mh, eEff);
    const coshH = Math.cosh(H);
    const sinhH = Math.sinh(H);
    const rAU = absA * (eEff * coshH - 1);
    const xp = absA * (eEff - coshH);
    const yp = absA * Math.sqrt(eEff * eEff - 1) * sinhH;
    const nuRad = Math.atan2(yp, xp);

    // Exact perifocal velocity for hyperbolic orbit
    const denom = Math.max(1e-9, eEff * coshH - 1);
    const vScale = Math.sqrt(MU_SUN_AU3_DAY2 * absA) / rAU;
    const vxp = -vScale * sinhH * (rAU / (absA * denom));
    const vyp = vScale * Math.sqrt(eEff * eEff - 1) * coshH * (rAU / (absA * denom));
    const posAU = perifocalToEcliptic(xp, yp, OmEff, wEff, iEff);
    const velAUDay = perifocalToEcliptic(vxp, vyp, OmEff, wEff, iEff);
    return {
      posAU,
      velKmS: {
        x: velAUDay.x * AU_PER_DAY_TO_KM_S,
        y: velAUDay.y * AU_PER_DAY_TO_KM_S,
        z: velAUDay.z * AU_PER_DAY_TO_KM_S,
      },
      meanAnomalyDeg: Mh * R2D,
      eccentricAnomalyDeg: H * R2D,
      trueAnomalyDeg: wrap180(nuRad * R2D),
      eEff,
      iEff,
      OmEff,
      wEff,
    };
  }

  // Elliptical (0 <= e < 1)
  const nRadDay = Math.sqrt(MU_SUN_AU3_DAY2 / (el.a * el.a * el.a));
  const Mrad = el.M0 * D2R + nRadDay * dtDays;
  const E = solveEllipticalKepler(Mrad, eEff);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const sqrtOneMinusE2 = Math.sqrt(1 - eEff * eEff);
  const xp = el.a * (cosE - eEff);
  const yp = el.a * sqrtOneMinusE2 * sinE;
  const rAU = el.a * (1 - eEff * cosE);
  const nuRad = Math.atan2(yp, xp);

  const vFac = Math.sqrt(MU_SUN_AU3_DAY2 * el.a) / Math.max(1e-9, rAU);
  const vxp = -vFac * sinE;
  const vyp = vFac * sqrtOneMinusE2 * cosE;
  const posAU = perifocalToEcliptic(xp, yp, OmEff, wEff, iEff);
  const velAUDay = perifocalToEcliptic(vxp, vyp, OmEff, wEff, iEff);
  return {
    posAU,
    velKmS: {
      x: velAUDay.x * AU_PER_DAY_TO_KM_S,
      y: velAUDay.y * AU_PER_DAY_TO_KM_S,
      z: velAUDay.z * AU_PER_DAY_TO_KM_S,
    },
    meanAnomalyDeg: wrap360(Mrad * R2D),
    eccentricAnomalyDeg: wrap360(E * R2D),
    trueAnomalyDeg: wrap360(nuRad * R2D),
    eEff,
    iEff,
    OmEff,
    wEff,
  };
}

/** Generate a J2000 ecliptic orbit line in AU, with open arcs spanning the observation clock. */
export function sampleOrbitalTrajectoryAU(
  el: OrbitalElementSet,
  date: Date,
  segments = 192
): Vec3AU[] {
  if (el.id === 'sun') return [];
  const jd = dateToJulianDate(date);
  const Tcenturies = (jd - J2000_JD) / 36525.0;
  const eEff = Math.max(0, el.e + (el.dePerCentury ?? 0) * Tcenturies);
  const iEff = el.i + (el.diPerCentury ?? 0) * Tcenturies;
  const OmEff = wrap360(el.Om + (el.dOmPerCentury ?? 0) * Tcenturies);
  const wEff = wrap360(el.w + (el.dwPerCentury ?? 0) * Tcenturies);

  const pts: Vec3AU[] = [];
  if (eEff > 1.0) {
    const absA = Math.abs(el.a);
    const firstDay = dateToJulianDate(new Date(MIN_OBSERVATION_MS)) - el.epochJD;
    const lastDay = dateToJulianDate(new Date(MAX_OBSERVATION_MS)) - el.epochJD;
    const maxMeanAnomaly = Math.max(
      Math.abs(hyperbolicMeanAnomaly(el, firstDay)),
      Math.abs(hyperbolicMeanAnomaly(el, lastDay))
    );
    const hMax = solveHyperbolicKepler(maxMeanAnomaly, eEff);
    const sqrtE2m1 = Math.sqrt(eEff * eEff - 1);
    for (let k = 0; k <= segments; k++) {
      const fraction = (2 * k) / segments - 1;
      // The arc turns fastest at perihelion, where evenly spaced H would leave wide chords.
      const H = hMax * fraction * Math.abs(fraction);
      const xp = absA * (eEff - Math.cosh(H));
      const yp = absA * sqrtE2m1 * Math.sinh(H);
      pts.push(perifocalToEcliptic(xp, yp, OmEff, wEff, iEff));
    }
    return pts;
  }

  const axisRatio = Math.sqrt(Math.max(1e-9, 1 - eEff * eEff));
  const fullTurn = Math.PI * 2;
  const anomalies: number[] = [];
  for (let k = 0; k <= segments; k++) {
    anomalies.push((k / segments) * fullTurn);
  }
  if (eEff > 0.9 && eEff < 1) {
    // Equal steps in tangent direction add vertices where the two ends of a thin ellipse turn rapidly.
    // Keep the uniform eccentric-anomaly samples to cover its long sides.
    for (let k = 1; k < segments; k++) {
      const tangent = (k / segments) * fullTurn;
      const E = Math.atan2(axisRatio * Math.sin(tangent), Math.cos(tangent));
      anomalies.push(E < 0 ? E + fullTurn : E);
    }
    anomalies.sort((a, b) => a - b);
  }

  let previousAnomaly = -Infinity;
  for (const E of anomalies) {
    if (E - previousAnomaly < 1e-12) continue;
    const xp = el.a * (Math.cos(E) - eEff);
    const yp = el.a * axisRatio * Math.sin(E);
    pts.push(perifocalToEcliptic(xp, yp, OmEff, wEff, iEff));
    previousAnomaly = E;
  }
  return pts;
}

/** Exact 3D J2000 Ecliptic positions of Perihelion (q) and Aphelion (Q) */
export function getApsidesEclipticAU(
  el: OrbitalElementSet,
  date: Date
): { perihelion: Vec3AU; aphelion: Vec3AU | null } {
  const jd = dateToJulianDate(date);
  const Tcenturies = (jd - J2000_JD) / 36525.0;
  const eEff = Math.max(0, el.e + (el.dePerCentury ?? 0) * Tcenturies);
  const iEff = el.i + (el.diPerCentury ?? 0) * Tcenturies;
  const OmEff = wrap360(el.Om + (el.dOmPerCentury ?? 0) * Tcenturies);
  const wEff = wrap360(el.w + (el.dwPerCentury ?? 0) * Tcenturies);

  const q = el.q ?? el.a * (1 - eEff);
  const perihelion = perifocalToEcliptic(q, 0, OmEff, wEff, iEff);
  if (eEff >= 1.0) return { perihelion, aphelion: null };
  const Q = el.a * (1 + eEff);
  const aphelion = perifocalToEcliptic(-Q, 0, OmEff, wEff, iEff);
  return { perihelion, aphelion };
}

// =========================================================================
// LIVE VSOP87 / JPL-VALIDATED STATE COMPUTATION
// =========================================================================

function rotateEqjToEcl(v: { x: number; y: number; z: number }): Vec3AU {
  const r = Astronomy.RotateVector(ROT_EQJ_TO_ECL, new Astronomy.Vector(v.x, v.y, v.z, Astronomy.MakeTime(new Date(0))));
  return { x: r.x, y: r.y, z: r.z };
}

function rotateEclToEqj(v: Vec3AU): { x: number; y: number; z: number } {
  const r = Astronomy.RotateVector(ROT_ECL_TO_EQJ, new Astronomy.Vector(v.x, v.y, v.z, Astronomy.MakeTime(new Date(0))));
  return { x: r.x, y: r.y, z: r.z };
}

/** Solar System Barycenter offset of the Sun in J2000 Ecliptic AU */
export function getSunBarycentricStateAU(date: Date): {
  posAU: Vec3AU;
  velKmS: Vec3AU;
  distanceKm: number;
  distanceSolarRadii: number;
  offsetSolarRadii: number;
} {
  const t = Astronomy.MakeTime(date);
  const bs = Astronomy.BaryState(Astronomy.Body.Sun, t);
  const posAU = rotateEqjToEcl(bs);
  const velAU = rotateEqjToEcl({ x: bs.vx, y: bs.vy, z: bs.vz });
  const distKm = Math.hypot(posAU.x, posAU.y, posAU.z) * AU_KM;
  const solarRadii = distKm / SOLAR_RADIUS_KM;
  return {
    posAU,
    velKmS: {
      x: velAU.x * AU_PER_DAY_TO_KM_S,
      y: velAU.y * AU_PER_DAY_TO_KM_S,
      z: velAU.z * AU_PER_DAY_TO_KM_S,
    },
    distanceKm: distKm,
    distanceSolarRadii: solarRadii,
    offsetSolarRadii: solarRadii,
  };
}

/** Compute apparent geocentric ecliptic longitude rate (deg/day) to detect real retrograde motion */
function computeApparentEclLonRate(
  getGeoEcl: (d: Date) => Vec3AU,
  date: Date
): { rateDegDay: number; isRetrograde: boolean } {
  const dtHours = 12;
  const d0 = new Date(date.getTime() - dtHours * 3600000);
  const d1 = new Date(date.getTime() + dtHours * 3600000);
  const v0 = getGeoEcl(d0);
  const v1 = getGeoEcl(d1);
  const lon0 = Math.atan2(v0.y, v0.x) * R2D;
  const lon1 = Math.atan2(v1.y, v1.x) * R2D;
  const rateDegDay = wrap180(lon1 - lon0); // over 24 hours
  return { rateDegDay, isRetrograde: rateDegDay < 0 };
}

/**
 * Computes full physically realistic orbital & observational state for any body in SOLAR_SYSTEM_BODIES.
 */
export function computeBodyOrbitalState(id: string, date: Date): OrbitalState | null {
  const el = SOLAR_SYSTEM_BODIES.find((b) => b.id === id);
  if (!el) return null;

  const t = Astronomy.MakeTime(date);
  const sunBary = getSunBarycentricStateAU(date);
  const earthHelioEqj = Astronomy.HelioVector(Astronomy.Body.Earth, t);
  const earthHelioEcl = rotateEqjToEcl(earthHelioEqj);

  const trajectoryType: TrajectoryType =
    el.e > 1.000001 ? 'hyperbolic' : Math.abs(el.e - 1.0) <= 1e-6 ? 'parabolic' : 'elliptical';

  // Compute Keplerian osculating anomalies & precession elements
  const conic = el.id === 'sun' ? null : solveConicState(el, date);

  let helioEclAU: Vec3AU;
  let baryEclAU: Vec3AU;
  let velKmS: Vec3AU;
  let apparentMag: number | null = null;
  let phaseFraction: number | null = null;
  let phaseAngleDeg: number | null = null;
  let elongationDeg: number | null = null;
  let elongationSide: 'morning' | 'evening' | null = null;
  let isApparentRetrograde: boolean | null = null;
  let eclipticLonRateDegDay: number | null = null;
  let ringTiltDeg: number | null = null;

  if (el.id === 'sun') {
    helioEclAU = { x: 0, y: 0, z: 0 };
    baryEclAU = sunBary.posAU;
    velKmS = sunBary.velKmS;
    apparentMag = -26.74;
    phaseFraction = 1;
  } else if (el.astronomyBody !== undefined) {
    // Authoritative VSOP87 / JPL-validated heliocentric & barycentric 3D state vectors!
    const bState = Astronomy.BaryState(el.astronomyBody, t);
    baryEclAU = rotateEqjToEcl(bState);
    helioEclAU = {
      x: baryEclAU.x - sunBary.posAU.x,
      y: baryEclAU.y - sunBary.posAU.y,
      z: baryEclAU.z - sunBary.posAU.z,
    };
    const bVelEcl = rotateEqjToEcl({ x: bState.vx, y: bState.vy, z: bState.vz });
    velKmS = {
      x: bVelEcl.x * AU_PER_DAY_TO_KM_S - sunBary.velKmS.x,
      y: bVelEcl.y * AU_PER_DAY_TO_KM_S - sunBary.velKmS.y,
      z: bVelEcl.z * AU_PER_DAY_TO_KM_S - sunBary.velKmS.z,
    };

    if (el.id !== 'earth') {
      const illum = Astronomy.Illumination(el.astronomyBody, t);
      apparentMag = illum.mag;
      phaseFraction = illum.phase_fraction;
      phaseAngleDeg = illum.phase_angle;
      ringTiltDeg = illum.ring_tilt ?? null;

      const elong = Astronomy.Elongation(el.astronomyBody, t);
      elongationDeg = elong.elongation;
      elongationSide =
        elong.visibility === 'morning' || elong.visibility === 'evening' ? elong.visibility : null;

      const retro = computeApparentEclLonRate((d) => {
        const gv = Astronomy.GeoVector(el.astronomyBody!, Astronomy.MakeTime(d), true);
        return rotateEqjToEcl(gv);
      }, date);
      eclipticLonRateDegDay = retro.rateDegDay;
      isApparentRetrograde = retro.isRetrograde;
    }
  } else {
    // JPL SBDB osculating Keplerian (elliptical, near-parabolic, or hyperbolic)
    helioEclAU = conic!.posAU;
    baryEclAU = {
      x: helioEclAU.x + sunBary.posAU.x,
      y: helioEclAU.y + sunBary.posAU.y,
      z: helioEclAU.z + sunBary.posAU.z,
    };
    velKmS = conic!.velKmS;

    const retro = computeApparentEclLonRate((d) => {
      const st = solveConicState(el, d);
      const eH = rotateEqjToEcl(Astronomy.HelioVector(Astronomy.Body.Earth, Astronomy.MakeTime(d)));
      return {
        x: st.posAU.x - eH.x,
        y: st.posAU.y - eH.y,
        z: st.posAU.z - eH.z,
      };
    }, date);
    eclipticLonRateDegDay = retro.rateDegDay;
    isApparentRetrograde = retro.isRetrograde;

    // Solar elongation & phase angle from heliocentric triangle (Sun-Earth-Body)
    const geoVec = {
      x: helioEclAU.x - earthHelioEcl.x,
      y: helioEclAU.y - earthHelioEcl.y,
      z: helioEclAU.z - earthHelioEcl.z,
    };
    const r = Math.hypot(helioEclAU.x, helioEclAU.y, helioEclAU.z);
    const delta = Math.hypot(geoVec.x, geoVec.y, geoVec.z);
    const rEarth = Math.hypot(earthHelioEcl.x, earthHelioEcl.y, earthHelioEcl.z);
    const cosElong =
      (-earthHelioEcl.x * geoVec.x - earthHelioEcl.y * geoVec.y - earthHelioEcl.z * geoVec.z) /
      Math.max(1e-9, rEarth * delta);
    elongationDeg = Math.acos(Math.max(-1, Math.min(1, cosElong))) * R2D;
    const crossZ = -earthHelioEcl.x * geoVec.y + earthHelioEcl.y * geoVec.x;
    elongationSide = crossZ >= 0 ? 'evening' : 'morning';
    const cosPhase =
      (helioEclAU.x * geoVec.x + helioEclAU.y * geoVec.y + helioEclAU.z * geoVec.z) /
      Math.max(1e-9, r * delta);
    phaseAngleDeg = Math.acos(Math.max(-1, Math.min(1, cosPhase))) * R2D;
    phaseFraction = (1 + Math.cos(phaseAngleDeg * D2R)) / 2;
    if (el.magnitudeModel) {
      apparentMag = smallBodyApparentMagnitude(el.magnitudeModel, r, delta, phaseAngleDeg);
    }
  }

  // Geocentric vector & J2000 equatorial RA/Dec
  const geoEcl: Vec3AU = {
    x: helioEclAU.x - earthHelioEcl.x,
    y: helioEclAU.y - earthHelioEcl.y,
    z: helioEclAU.z - earthHelioEcl.z,
  };
  const geoDistAU = Math.hypot(geoEcl.x, geoEcl.y, geoEcl.z);
  const geoEqj = rotateEclToEqj(geoEcl);
  const raDeg = geoDistAU > 1e-9 ? wrap360(Math.atan2(geoEqj.y, geoEqj.x) * R2D) : 0;
  const decDeg =
    geoDistAU > 1e-9
      ? Math.asin(Math.max(-1, Math.min(1, geoEqj.z / Math.max(1e-9, geoDistAU)))) * R2D
      : 0;

  const helioDistAU = Math.hypot(helioEclAU.x, helioEclAU.y, helioEclAU.z);
  const speedKmS = Math.hypot(velKmS.x, velKmS.y, velKmS.z);

  const eEff = conic ? conic.eEff : 0;
  const qAU = el.id === 'sun' ? 0 : el.q ?? el.a * (1 - eEff);
  const QAU = el.id === 'sun' || eEff >= 1 ? null : el.a * (1 + eEff);
  const bAU =
    el.id === 'sun'
      ? 0
      : eEff < 1
      ? el.a * Math.sqrt(Math.max(0, 1 - eEff * eEff))
      : Math.abs(el.a) * Math.sqrt(Math.max(0, eEff * eEff - 1));

  // Vis-viva perihelion & aphelion speeds (km/s): v = sqrt(mu * (2/r - 1/a))
  const perihelionSpeedKmS =
    el.id === 'sun'
      ? 0
      : Math.sqrt(
          Math.max(
            0,
            MU_SUN_KM3_S2 * (2 / (qAU * AU_KM) - (Math.abs(el.a) > 1e-9 ? 1 / (el.a * AU_KM) : 0))
          )
        );
  const aphelionSpeedKmS =
    QAU !== null
      ? Math.sqrt(Math.max(0, MU_SUN_KM3_S2 * (2 / (QAU * AU_KM) - 1 / (el.a * AU_KM))))
      : null;

  // Derive osculating true anomaly from actual VSOP87 position when available
  let trueAnomalyDeg = conic ? conic.trueAnomalyDeg : 0;
  if (el.astronomyBody !== undefined && el.id !== 'sun' && conic) {
    // Project actual helioEclAU onto perifocal P and Q unit vectors for true anomaly
    const Om = conic.OmEff * D2R;
    const w = conic.wEff * D2R;
    const inc = conic.iEff * D2R;
    const Px = Math.cos(Om) * Math.cos(w) - Math.sin(Om) * Math.sin(w) * Math.cos(inc);
    const Py = Math.sin(Om) * Math.cos(w) + Math.cos(Om) * Math.sin(w) * Math.cos(inc);
    const Pz = Math.sin(w) * Math.sin(inc);
    const Qx = -Math.cos(Om) * Math.sin(w) - Math.sin(Om) * Math.cos(w) * Math.cos(inc);
    const Qy = -Math.sin(Om) * Math.sin(w) + Math.cos(Om) * Math.cos(w) * Math.cos(inc);
    const Qz = Math.cos(w) * Math.sin(inc);
    const xp = helioEclAU.x * Px + helioEclAU.y * Py + helioEclAU.z * Pz;
    const yp = helioEclAU.x * Qx + helioEclAU.y * Qy + helioEclAU.z * Qz;
    trueAnomalyDeg = wrap360(Math.atan2(yp, xp) * R2D);
  }

  return {
    id: el.id,
    kind: el.kind,
    ephemerisSource: el.ephemerisSource,
    trajectoryType,
    helioEclAU,
    baryEclAU,
    velKmS,
    speedKmS,
    helioDistAU,
    geoDistAU,
    raDeg,
    decDeg,
    aAU: el.a,
    bAU,
    eccentricity: eEff,
    inclinationDeg: conic ? conic.iEff : 0,
    ascendingNodeDeg: conic ? conic.OmEff : 0,
    argPeriapsisDeg: conic ? conic.wEff : 0,
    perihelionAU: qAU,
    aphelionAU: QAU,
    periodDays: Number.isFinite(el.periodDays) && el.periodDays > 0 ? el.periodDays : null,
    meanAnomalyDeg: conic ? conic.meanAnomalyDeg : 0,
    eccentricAnomalyDeg: conic ? conic.eccentricAnomalyDeg : 0,
    trueAnomalyDeg,
    perihelionSpeedKmS,
    aphelionSpeedKmS,
    axialTiltDeg: el.axialTiltDeg,
    rotationPeriodHours: el.rotationPeriodHours,
    isRetrogradeRotation: el.rotationPeriodHours < 0,
    apparentMag,
    phaseFraction,
    phaseAngleDeg,
    elongationDeg,
    elongationSide,
    isApparentRetrograde,
    eclipticLonRateDegDay,
    ringTiltDeg,
  };
}

/**
 * Compute natural satellite offset relative to its parent body in J2000 Ecliptic AU.
 * Uses ELP2000 for Earth's Moon and Meeus/Lieske via Astronomy.JupiterMoons for Io/Europa/Ganymede/Callisto!
 */
export function computeMoonOffsetEclipticAU(moon: MoonOrbitalDef, date: Date): Vec3AU {
  const t = Astronomy.MakeTime(date);
  if (moon.id === 'moon') {
    const geoMoon = Astronomy.GeoVector(Astronomy.Body.Moon, t, false);
    return rotateEqjToEcl(geoMoon);
  }
  if (
    moon.parentId === 'jupiter' &&
    (moon.id === 'io' || moon.id === 'europa' || moon.id === 'ganymede' || moon.id === 'callisto')
  ) {
    const jm = Astronomy.JupiterMoons(t);
    const st = jm[moon.id];
    return rotateEqjToEcl({ x: st.x, y: st.y, z: st.z });
  }

  // Analytical Keplerian orbit tilted by parent's axial obliquity + moon inclination
  const days = dateToJulianDate(date) - J2000_JD;
  const meanMotionRad = (2 * Math.PI) / moon.periodDays; // Negative period -> retrograde!
  const M = moon.phase0Deg * D2R + meanMotionRad * days;
  const E = solveEllipticalKepler(M, moon.eccentricity);
  const aAU = moon.semiMajorKm / AU_KM;
  const xp = aAU * (Math.cos(E) - moon.eccentricity);
  const yp = aAU * Math.sqrt(1 - moon.eccentricity * moon.eccentricity) * Math.sin(E);

  const parent = SOLAR_SYSTEM_BODIES.find((b) => b.id === moon.parentId);
  const tilt = (parent?.axialTiltDeg ?? 0) + moon.inclinationDeg;
  const node = parent?.Om ?? 0;
  return perifocalToEcliptic(xp, yp, node, 0, tilt);
}

/**
 * Sample a full closed orbital path for a natural satellite relative to its parent body
 * in J2000 Ecliptic AU using the exact same ephemeris model as computeMoonOffsetEclipticAU
 * (ELP2000 for Earth's Moon, Meeus/Lieske for Galilean moons, Keplerian for outer moons).
 */
export function sampleMoonOrbitOffsetEclipticAU(
  moon: MoonOrbitalDef,
  date: Date,
  segments = 64
): Vec3AU[] {
  const pts: Vec3AU[] = [];
  const periodMs = Math.abs(moon.periodDays) * 86400000;
  const baseMs = date.getTime();
  for (let i = 0; i <= segments; i++) {
    const sampleDate = new Date(baseMs + (i / segments) * periodMs);
    pts.push(computeMoonOffsetEclipticAU(moon, sampleDate));
  }
  return pts;
}

/** Authoritative data-source disclosure label for telemetry & diagnostics */
export function getEphemerisSourceLabel(source: EphemerisSource, id: string): string {
  if (id === 'moon') return 'ELP2000 / JPL DE405 (astronomy-engine)';
  if (id === 'io' || id === 'europa' || id === 'ganymede' || id === 'callisto') {
    return 'Meeus / Lieske Galilean Ephemeris';
  }
  if (id === 'pluto') return 'JPL-Validated Numerical Model (1700–2300)';
  switch (source) {
    case 'vsop87_jpl':
      return 'VSOP87 / JPL DE440-Validated';
    case 'jpl_sbdb_kepler':
      return 'NASA JPL Small-Body Database (Osculating)';
    case 'analytical_moon':
      return 'IAU / Analytical Keplerian Satellite Model';
  }
}

export interface CatalogIntegrityReport {
  valid: boolean;
  primaryBodyCount: number;
  naturalMoonCount: number;
  duplicateIds: string[];
  mercuryMoonCount: number;
  venusMoonCount: number;
  invalidParentMoons: string[];
  invalidDiameterIds: string[];
}

/**
 * Audits SOLAR_SYSTEM_BODIES and NATURAL_MOONS for unique IDs, valid parent-satellite
 * relationships, zero satellites around Mercury/Venus, and authentic positive diameters.
 */
export function auditSolarSystemCatalog(): CatalogIntegrityReport {
  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  const invalidDiameterIds: string[] = [];
  const bodyIds = new Set<string>();

  for (const b of SOLAR_SYSTEM_BODIES) {
    if (seen.has(b.id)) duplicateIds.push(b.id);
    seen.add(b.id);
    bodyIds.add(b.id);
    if (!Number.isFinite(b.radiusKm) || b.radiusKm <= 0) {
      invalidDiameterIds.push(b.id);
    }
  }

  let mercuryMoonCount = 0;
  let venusMoonCount = 0;
  const invalidParentMoons: string[] = [];

  for (const m of NATURAL_MOONS) {
    if (seen.has(m.id)) duplicateIds.push(m.id);
    seen.add(m.id);
    if (m.parentId === 'mercury') mercuryMoonCount++;
    if (m.parentId === 'venus') venusMoonCount++;
    if (!bodyIds.has(m.parentId) || m.parentId === 'sun' || m.parentId === 'mercury' || m.parentId === 'venus') {
      invalidParentMoons.push(m.id);
    }
    if (!Number.isFinite(m.radiusKm) || m.radiusKm <= 0) {
      invalidDiameterIds.push(m.id);
    }
  }

  return {
    valid:
      duplicateIds.length === 0 &&
      mercuryMoonCount === 0 &&
      venusMoonCount === 0 &&
      invalidParentMoons.length === 0 &&
      invalidDiameterIds.length === 0,
    primaryBodyCount: SOLAR_SYSTEM_BODIES.length,
    naturalMoonCount: NATURAL_MOONS.length,
    duplicateIds,
    mercuryMoonCount,
    venusMoonCount,
    invalidParentMoons,
    invalidDiameterIds,
  };
}

// =========================================================================
// LOCATION-BASED ASTRONOMICAL EVENTS (TWILIGHT, ECLIPSES, CONJUNCTIONS)
// =========================================================================

export function computeTwilightSchedule(
  lat: number,
  lon: number,
  day: ObservationDay
): TwilightSchedule {
  const observer = new Astronomy.Observer(lat, lon, 0);
  const startTime = Astronomy.MakeTime(new Date(day.startMs));
  const durationDays = (day.endMs - day.startMs) / 86_400_000;

  const findAlt = (deg: number, dir: 1 | -1): Date | null => {
    try {
      const res = Astronomy.SearchAltitude(Astronomy.Body.Sun, observer, dir, startTime, durationDays, deg);
      return res ? res.date : null;
    } catch {
      return null;
    }
  };

  return {
    sunrise: findAlt(-0.833, 1),
    sunset: findAlt(-0.833, -1),
    civilDawn: findAlt(-6, 1),
    civilDusk: findAlt(-6, -1),
    nauticalDawn: findAlt(-12, 1),
    nauticalDusk: findAlt(-12, -1),
    astroDawn: findAlt(-18, 1),
    astroDusk: findAlt(-18, -1),
  };
}

export function computeUpcomingAstronomicalEvents(date: Date): UpcomingEventsSummary {
  const t = Astronomy.MakeTime(date);
  let nextSolarEclipse: UpcomingEventsSummary['nextSolarEclipse'] = null;
  let nextLunarEclipse: UpcomingEventsSummary['nextLunarEclipse'] = null;

  try {
    const se = Astronomy.SearchGlobalSolarEclipse(t);
    nextSolarEclipse = {
      date: se.peak.date,
      kind: se.kind,
      obscuration: typeof se.obscuration === 'number' ? se.obscuration : null,
    };
  } catch {
    // out of ephemeris window
  }

  try {
    const le = Astronomy.SearchLunarEclipse(t);
    nextLunarEclipse = {
      date: le.peak.date,
      kind: le.kind,
      obscuration: typeof le.obscuration === 'number' ? le.obscuration : null,
    };
  } catch {
    // out of ephemeris window
  }

  // Check angular separation between naked-eye planets & Moon on `date` for active conjunctions
  const brightBodies: Array<{ body: Astronomy.Body; en: string; zh: string }> = [
    { body: Astronomy.Body.Moon, en: 'Moon', zh: '月球' },
    { body: Astronomy.Body.Mercury, en: 'Mercury', zh: '水星' },
    { body: Astronomy.Body.Venus, en: 'Venus', zh: '金星' },
    { body: Astronomy.Body.Mars, en: 'Mars', zh: '火星' },
    { body: Astronomy.Body.Jupiter, en: 'Jupiter', zh: '木星' },
    { body: Astronomy.Body.Saturn, en: 'Saturn', zh: '土星' },
  ];

  const unitVecs = brightBodies.map((b) => {
    const gv = Astronomy.GeoVector(b.body, t, true);
    const len = Math.hypot(gv.x, gv.y, gv.z);
    return { ...b, x: gv.x / len, y: gv.y / len, z: gv.z / len };
  });

  let closestConjunction: UpcomingEventsSummary['closestConjunction'] = null;
  let minSep = Infinity;
  for (let i = 0; i < unitVecs.length; i++) {
    for (let j = i + 1; j < unitVecs.length; j++) {
      const a = unitVecs[i];
      const b = unitVecs[j];
      const dot = Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y + a.z * b.z));
      const sep = Math.acos(dot) * R2D;
      if (sep < minSep) {
        minSep = sep;
        closestConjunction = {
          bodyA: a.en,
          bodyB: b.en,
          separationDeg: sep,
          labelEn: `${a.en} – ${b.en}`,
          labelZh: `${a.zh}与${b.zh}`,
        };
      }
    }
  }

  return { nextSolarEclipse, nextLunarEclipse, closestConjunction };
}

/**
 * Compute authoritative J2000 equatorial coordinates for any body in SOLAR_SYSTEM_BODIES
 * (used by Sky Dome, Cosmic Scale, and Rise/Transit/Set solvers).
 */
export function getSolarBodyEquatorial(
  id: string,
  date: Date
): {
  raDeg: number;
  decDeg: number;
  distanceKm: number;
  distanceAU: number;
  mag: number | null;
  phaseFraction: number | null;
} | null {
  const el = SOLAR_SYSTEM_BODIES.find((b) => b.id === id);
  if (!el) return null;

  const t = Astronomy.MakeTime(date);
  if (el.astronomyBody !== undefined && el.id !== 'earth') {
    const obs = new Astronomy.Observer(0, 0, 0);
    const eq = Astronomy.Equator(el.astronomyBody, t, obs, false, true);
    const illum = el.id !== 'sun' ? Astronomy.Illumination(el.astronomyBody, t) : null;
    return {
      raDeg: wrap360(eq.ra * 15),
      decDeg: eq.dec,
      distanceAU: eq.dist,
      distanceKm: eq.dist * AU_KM,
      mag: el.id === 'sun' ? -26.74 : illum ? illum.mag : null,
      phaseFraction: el.id === 'sun' ? 1 : illum ? illum.phase_fraction : null,
    };
  }

  const st = computeBodyOrbitalState(id, date);
  if (!st) return null;
  return {
    raDeg: st.raDeg,
    decDeg: st.decDeg,
    distanceAU: st.geoDistAU,
    distanceKm: st.geoDistAU * AU_KM,
    mag: st.apparentMag,
    phaseFraction: st.phaseFraction,
  };
}
