import * as Astronomy from 'astronomy-engine';
import type { Lang } from './i18n';
import type { ObservationDay } from './places';

const ROT_EQJ_TO_ECL = Astronomy.Rotation_EQJ_ECL();
const GEOCENTRIC_OBS = new Astronomy.Observer(0, 0, 0);

const PLANET_KEY_TO_BODY: Record<PlanetKey, Astronomy.Body> = {
  mercury: Astronomy.Body.Mercury,
  venus: Astronomy.Body.Venus,
  mars: Astronomy.Body.Mars,
  jupiter: Astronomy.Body.Jupiter,
  saturn: Astronomy.Body.Saturn,
  uranus: Astronomy.Body.Uranus,
  neptune: Astronomy.Body.Neptune,
};

export const EARTH_RADIUS_KM = 6371.0088;
export const MOON_RADIUS_KM = 1737.4;
export const SUN_RADIUS_KM = 696340;
export const AU_KM = 149597870.7;
export const LIGHT_YEAR_KM = 9.4607304725808e12;
export const SPEED_OF_LIGHT_KMS = 299792.458;
export const FOV_DEG = 46;
export const TAN_HALF_FOV = Math.tan(((FOV_DEG / 2) * Math.PI) / 180);
export const MIN_ALTITUDE_KM = 0.045; // 45 metres
export const MAX_ALTITUDE_KM = 3.6e10; // 36 billion km (~240 AU, frames Voyager 1 cleanly)

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface OrbitalElements {
  key: PlanetKey;
  nameEn: string;
  nameZh: string;
  radiusKm: number;
  a: number; // semi-major axis (AU)
  e: number; // eccentricity
  i: number; // inclination (deg)
  Om: number; // longitude of ascending node (deg)
  w: number; // argument of perihelion (deg)
  L0: number; // mean longitude at J2000 (deg)
  P: number; // orbital period (days)
  color: string;
  absMagH: number; // absolute magnitude for apparent mag estimate
  ring?: boolean;
}

export type PlanetKey =
  | 'mercury'
  | 'venus'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune';

export type CelestialTargetId =
  | 'sun'
  | 'moon'
  | 'mercury'
  | 'venus'
  | 'mars'
  | 'jupiter'
  | 'saturn'
  | 'uranus'
  | 'neptune'
  | 'voyager1';

// Standard J2000 osculating orbital elements (NASA JPL approximate positions)
export const EARTH_ELEMENTS = {
  a: 1.00000011,
  e: 0.0167086,
  i: 0.00005,
  Om: -11.26064,
  w: 114.20783,
  L0: 100.46435,
  P: 365.25636,
};

export const PLANETS: OrbitalElements[] = [
  {
    key: 'mercury',
    nameEn: 'Mercury',
    nameZh: '水星',
    radiusKm: 2439.7,
    a: 0.387098,
    e: 0.20563,
    i: 7.005,
    Om: 48.331,
    w: 29.125,
    L0: 252.25084,
    P: 87.969,
    color: '#B5AEA5',
    absMagH: -0.6,
  },
  {
    key: 'venus',
    nameEn: 'Venus',
    nameZh: '金星',
    radiusKm: 6051.8,
    a: 0.723332,
    e: 0.006772,
    i: 3.39458,
    Om: 76.68,
    w: 54.884,
    L0: 181.97973,
    P: 224.701,
    color: '#EBD39D',
    absMagH: -4.4,
  },
  {
    key: 'mars',
    nameEn: 'Mars',
    nameZh: '火星',
    radiusKm: 3389.5,
    a: 1.523679,
    e: 0.0934,
    i: 1.85,
    Om: 49.558,
    w: 286.502,
    L0: 355.45332,
    P: 686.98,
    color: '#D86A43',
    absMagH: -1.52,
  },
  {
    key: 'jupiter',
    nameEn: 'Jupiter',
    nameZh: '木星',
    radiusKm: 69911,
    a: 5.2044,
    e: 0.0489,
    i: 1.303,
    Om: 100.464,
    w: 273.867,
    L0: 34.40438,
    P: 4332.59,
    color: '#DCBA90',
    absMagH: -9.4,
  },
  {
    key: 'saturn',
    nameEn: 'Saturn',
    nameZh: '土星',
    radiusKm: 58232,
    a: 9.5826,
    e: 0.0565,
    i: 2.485,
    Om: 113.665,
    w: 339.392,
    L0: 49.94432,
    P: 10759.22,
    color: '#E7D19A',
    absMagH: -8.88,
    ring: true,
  },
  {
    key: 'uranus',
    nameEn: 'Uranus',
    nameZh: '天王星',
    radiusKm: 25362,
    a: 19.1914,
    e: 0.046381,
    i: 0.773,
    Om: 74.006,
    w: 96.999,
    L0: 313.23218,
    P: 30685.4,
    color: '#8CD7DF',
    absMagH: -7.19,
  },
  {
    key: 'neptune',
    nameEn: 'Neptune',
    nameZh: '海王星',
    radiusKm: 24622,
    a: 30.07,
    e: 0.009456,
    i: 1.77,
    Om: 131.784,
    w: 273.187,
    L0: 304.88003,
    P: 60189,
    color: '#6088EB',
    absMagH: -6.87,
  },
];

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export function wrapDeg360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * D2R;
  const dLon = (lon2 - lon1) * D2R;
  const p1 = lat1 * D2R;
  const p2 = lat2 * D2R;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(p1) * Math.cos(p2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function chordDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const v1 = latLonToUnit(lat1, lon1);
  const v2 = latLonToUnit(lat2, lon2);
  return Math.hypot(v1.x - v2.x, v1.y - v2.y, v1.z - v2.z) * EARTH_RADIUS_KM;
}

export function initialBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p1 = lat1 * D2R;
  const p2 = lat2 * D2R;
  const dLon = (lon2 - lon1) * D2R;
  const y = Math.sin(dLon) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dLon);
  return ((Math.atan2(y, x) * R2D) + 360) % 360;
}

export function compassLabel(deg: number, lang: Lang): string {
  const dirsEn = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const dirsZh = ['正北', '东北', '正东', '东南', '正南', '西南', '正西', '西北'];
  const idx = Math.round(((wrapDeg360(deg)) / 45)) % 8;
  return lang === 'zh' ? dirsZh[idx] : dirsEn[idx];
}

export function destinationPoint(
  lat: number,
  lon: number,
  bearingDeg: number,
  distKm: number
): { lat: number; lon: number } {
  const delta = distKm / EARTH_RADIUS_KM;
  const theta = bearingDeg * D2R;
  const p1 = lat * D2R;
  const l1 = lon * D2R;
  const p2 = Math.asin(
    Math.sin(p1) * Math.cos(delta) + Math.cos(p1) * Math.sin(delta) * Math.cos(theta)
  );
  const l2 =
    l1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(p1),
      Math.cos(delta) - Math.sin(p1) * Math.sin(p2)
    );
  return { lat: p2 * R2D, lon: wrapLon(l2 * R2D) };
}

export function latLonToUnit(lat: number, lon: number): Vec3 {
  const p = lat * D2R;
  const l = lon * D2R;
  return {
    x: Math.cos(p) * Math.cos(l),
    y: Math.sin(p),
    z: Math.cos(p) * Math.sin(l),
  };
}

export function unitToLatLon(v: Vec3): { lat: number; lon: number } {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return {
    lat: Math.asin(clamp(v.y / len, -1, 1)) * R2D,
    lon: Math.atan2(v.z, v.x) * R2D,
  };
}

export function slerpLatLon(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  t: number
): { lat: number; lon: number } {
  const a = latLonToUnit(lat1, lon1);
  const b = latLonToUnit(lat2, lon2);
  const dot = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1);

  if (dot < -0.995) {
    const midLon = wrapLon(lon1 + 90);
    const midLat = clamp(lat1 * 0.25, -45, 45);
    if (t <= 0.5) return slerpLatLon(lat1, lon1, midLat, midLon, t * 2);
    return slerpLatLon(midLat, midLon, lat2, lon2, (t - 0.5) * 2);
  }

  const omega = Math.acos(dot);
  if (omega < 1e-6) return { lat: lat1, lon: lon1 };
  const sinO = Math.sin(omega);
  const w1 = Math.sin((1 - t) * omega) / sinO;
  const w2 = Math.sin(t * omega) / sinO;
  return unitToLatLon({
    x: a.x * w1 + b.x * w2,
    y: a.y * w1 + b.y * w2,
    z: a.z * w1 + b.z * w2,
  });
}

export function greatCircleArc(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  segments = 64
): Array<{ lat: number; lon: number }> {
  const pts: Array<{ lat: number; lon: number }> = [];
  for (let i = 0; i <= segments; i++) {
    pts.push(slerpLatLon(lat1, lon1, lat2, lon2, i / segments));
  }
  return pts;
}

// =========================================================================
// POSITIONAL ASTRONOMY (Meeus / JPL Approximate Ephemeris)
// =========================================================================

export function dateToJD(date = new Date()): number {
  return date.getTime() / 86400000 + 2440587.5;
}

export function daysSinceJ2000(date = new Date()): number {
  return (date.getTime() - J2000_MS) / 86400000;
}

export function obliquityRad(days: number): number {
  return (23.439291 - 3.563e-7 * days) * D2R;
}

// Greenwich Mean Sidereal Time (degrees)
export function gmstDeg(date = new Date()): number {
  const d = daysSinceJ2000(date);
  return wrapDeg360(280.46061837 + 360.98564736629 * d);
}

// Local Sidereal Time (degrees)
export function localSiderealTimeDeg(date: Date, lonDeg: number): number {
  return wrapDeg360(gmstDeg(date) + lonDeg);
}

export function eclipticToEquatorial(
  lonRad: number,
  latRad: number,
  epsRad: number
): { raDeg: number; decDeg: number } {
  const sinLon = Math.sin(lonRad);
  const cosLon = Math.cos(lonRad);
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinEps = Math.sin(epsRad);
  const cosEps = Math.cos(epsRad);

  const sinDec = sinLat * cosEps + cosLat * sinEps * sinLon;
  const dec = Math.asin(clamp(sinDec, -1, 1));
  const y = sinLon * cosEps - Math.tan(latRad) * sinEps;
  const ra = Math.atan2(y, cosLon);
  return { raDeg: wrapDeg360(ra * R2D), decDeg: dec * R2D };
}

export function equatorialToHorizontal(
  raDeg: number,
  decDeg: number,
  latDeg: number,
  lonDeg: number,
  date: Date
): { altDeg: number; azDeg: number } {
  const lst = localSiderealTimeDeg(date, lonDeg);
  const haRad = (lst - raDeg) * D2R;
  const decRad = decDeg * D2R;
  const latRad = latDeg * D2R;

  const sinAlt =
    Math.sin(decRad) * Math.sin(latRad) +
    Math.cos(decRad) * Math.cos(latRad) * Math.cos(haRad);
  const alt = Math.asin(clamp(sinAlt, -1, 1));

  const y = -Math.sin(haRad) * Math.cos(decRad);
  const x =
    Math.sin(decRad) * Math.cos(latRad) -
    Math.cos(decRad) * Math.sin(latRad) * Math.cos(haRad);
  const az = wrapDeg360(Math.atan2(y, x) * R2D);

  return { altDeg: alt * R2D, azDeg: az };
}

export function keplerHelioXY_Km(
  el: Pick<OrbitalElements, 'a' | 'e' | 'i' | 'Om' | 'w' | 'L0' | 'P'>,
  days: number
): { x: number; y: number; z: number } {
  const M0 = ((el.L0 - (el.Om + el.w)) % 360) * D2R;
  let M = M0 + ((360 / el.P) * days) * D2R;
  M = ((((M + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  let E = M;
  for (let k = 0; k < 8; k++) {
    E -= (E - el.e * Math.sin(E) - M) / (1 - el.e * Math.cos(E));
  }
  const xv = el.a * (Math.cos(E) - el.e);
  const yv = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
  const w = el.w * D2R;
  const inc = el.i * D2R;
  const Om = el.Om * D2R;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  const cO = Math.cos(Om);
  const sO = Math.sin(Om);
  const x1 = xv * cw - yv * sw;
  const y1 = xv * sw + yv * cw;
  const X = x1 * cO - y1 * ci * sO;
  const Y = x1 * sO + y1 * ci * cO;
  const Z = y1 * si;
  return { x: X * AU_KM, y: Y * AU_KM, z: Z * AU_KM };
}

export function orbitEllipsePointsKm(
  el: Pick<OrbitalElements, 'a' | 'e' | 'i' | 'Om' | 'w'>,
  steps = 128
): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  const w = el.w * D2R;
  const inc = el.i * D2R;
  const Om = el.Om * D2R;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const ci = Math.cos(inc);
  const cO = Math.cos(Om);
  const sO = Math.sin(Om);
  for (let k = 0; k <= steps; k++) {
    const E = (k / steps) * Math.PI * 2;
    const xv = el.a * (Math.cos(E) - el.e);
    const yv = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E);
    const x1 = xv * cw - yv * sw;
    const y1 = xv * sw + yv * cw;
    const X = x1 * cO - y1 * ci * sO;
    const Y = x1 * sO + y1 * ci * cO;
    pts.push({ x: X * AU_KM, y: Y * AU_KM });
  }
  return pts;
}

// Geocentric Sun equatorial position via VSOP87 / astronomy-engine (validated ±1' vs JPL DE405/DE440)
export function sunEquatorial(date = new Date()): {
  raDeg: number;
  decDeg: number;
  distanceKm: number;
  eclLonDeg: number;
} {
  const t = Astronomy.MakeTime(date);
  const eq = Astronomy.Equator(Astronomy.Body.Sun, t, GEOCENTRIC_OBS, false, true);
  const ecl = Astronomy.SunPosition(t);
  return {
    raDeg: wrapDeg360(eq.ra * 15),
    decDeg: eq.dec,
    distanceKm: eq.dist * AU_KM,
    eclLonDeg: wrapDeg360(ecl.elon),
  };
}

// High-precision lunar equatorial coordinates + distance + phase via ELP2000 / astronomy-engine
export function moonEquatorial(date = new Date()): {
  raDeg: number;
  decDeg: number;
  distanceKm: number;
  phaseFraction: number;
  phaseAngleRad: number;
  phaseNameEn: string;
  phaseNameZh: string;
  angularDiamArcmin: number;
} {
  const t = Astronomy.MakeTime(date);
  const eq = Astronomy.Equator(Astronomy.Body.Moon, t, GEOCENTRIC_OBS, false, true);
  const illum = Astronomy.Illumination(Astronomy.Body.Moon, t);
  const degElong = wrapDeg360(Astronomy.MoonPhase(t));
  const distanceKm = eq.dist * AU_KM;
  const phaseFraction = illum.phase_fraction;

  let phaseNameEn = 'New Moon';
  let phaseNameZh = '新月';
  if (degElong < 22.5 || degElong >= 337.5) {
    phaseNameEn = 'New Moon';
    phaseNameZh = '新月';
  } else if (degElong < 67.5) {
    phaseNameEn = 'Waxing Crescent';
    phaseNameZh = '娥眉月';
  } else if (degElong < 112.5) {
    phaseNameEn = 'First Quarter';
    phaseNameZh = '上弦月';
  } else if (degElong < 157.5) {
    phaseNameEn = 'Waxing Gibbous';
    phaseNameZh = '盈凸月';
  } else if (degElong < 202.5) {
    phaseNameEn = 'Full Moon';
    phaseNameZh = '满月';
  } else if (degElong < 247.5) {
    phaseNameEn = 'Waning Gibbous';
    phaseNameZh = '亏凸月';
  } else if (degElong < 292.5) {
    phaseNameEn = 'Last Quarter';
    phaseNameZh = '下弦月';
  } else {
    phaseNameEn = 'Waning Crescent';
    phaseNameZh = '残月';
  }

  const angularDiamArcmin = 2 * Math.atan(MOON_RADIUS_KM / distanceKm) * R2D * 60;

  return {
    raDeg: wrapDeg360(eq.ra * 15),
    decDeg: eq.dec,
    distanceKm,
    phaseFraction,
    phaseAngleRad: degElong * D2R,
    phaseNameEn,
    phaseNameZh,
    angularDiamArcmin,
  };
}

// Backwards-compatible lunar ephemeris helper
export function moonEphemeris(date = new Date()): {
  distanceKm: number;
  phaseFraction: number;
  phaseAngleRad: number;
} {
  const m = moonEquatorial(date);
  return {
    distanceKm: m.distanceKm,
    phaseFraction: m.phaseFraction,
    phaseAngleRad: m.phaseAngleRad,
  };
}

// High-precision heliocentric J2000 ecliptic position in km via VSOP87
export function planetHelioEclKm(
  key: PlanetKey | 'earth',
  date = new Date()
): { x: number; y: number; z: number } {
  const t = Astronomy.MakeTime(date);
  const body = key === 'earth' ? Astronomy.Body.Earth : PLANET_KEY_TO_BODY[key];
  const eqj = Astronomy.HelioVector(body, t);
  const ecl = Astronomy.RotateVector(ROT_EQJ_TO_ECL, eqj);
  return { x: ecl.x * AU_KM, y: ecl.y * AU_KM, z: ecl.z * AU_KM };
}

// Geocentric equatorial coordinates, distance & apparent magnitude via VSOP87 / Mallama-Hilton photometry
export function planetGeocentric(
  key: PlanetKey,
  date = new Date()
): {
  raDeg: number;
  decDeg: number;
  distanceKm: number;
  distanceAu: number;
  apparentMag: number;
  phaseFraction: number;
} {
  const t = Astronomy.MakeTime(date);
  const body = PLANET_KEY_TO_BODY[key];
  const eq = Astronomy.Equator(body, t, GEOCENTRIC_OBS, false, true);
  const illum = Astronomy.Illumination(body, t);

  return {
    raDeg: wrapDeg360(eq.ra * 15),
    decDeg: eq.dec,
    distanceKm: eq.dist * AU_KM,
    distanceAu: eq.dist,
    apparentMag: Number(illum.mag.toFixed(2)),
    phaseFraction: illum.phase_fraction,
  };
}

// Approximate current heliocentric distance of Voyager 1 (~166.0 AU on Jan 1, 2026, +3.57 AU/yr)
export function voyager1DistanceKm(date = new Date()): number {
  const yearsSince2026 = (date.getTime() - Date.UTC(2026, 0, 1)) / (365.25 * 86400000);
  const distAu = 166.0 + yearsSince2026 * 3.57;
  return distAu * AU_KM;
}

export function celestialTargetDistanceKm(target: CelestialTargetId, date = new Date()): number {
  if (target === 'sun') return sunEquatorial(date).distanceKm;
  if (target === 'moon') return moonEquatorial(date).distanceKm;
  if (target === 'voyager1') return voyager1DistanceKm(date);
  return planetGeocentric(target, date).distanceKm;
}

// Real UTC subsolar point (lat/lon where Sun is directly overhead at `date`)
/** Apparent visual magnitude of the Moon, from its distance and phase angle. */
export function moonApparentMagnitude(date: Date): number {
  return Astronomy.Illumination(Astronomy.Body.Moon, Astronomy.MakeTime(date)).mag;
}

export function subsolarLatLon(date = new Date()): { lat: number; lon: number } {
  const sun = sunEquatorial(date);
  const gmst = gmstDeg(date);
  const lon = wrapLon(sun.raDeg - gmst);
  return { lat: sun.decDeg, lon };
}

// =========================================================================
// RISE / TRANSIT / SET SOLVER & 24-HOUR ALTITUDE PROFILE
// =========================================================================

export interface RiseTransitSetResult {
  rise: Date | null;
  transit: Date | null;
  set: Date | null;
  maxAltDeg: number;
  minAltDeg: number;
  status: 'rises_sets' | 'circumpolar' | 'never_rises';
}

export function computeRiseTransitSet(
  getAltDeg: (d: Date) => number,
  day: ObservationDay,
  horizonDeg = -0.566
): RiseTransitSetResult {
  const { startMs, endMs } = day;
  const steps = Math.ceil((endMs - startMs) / 900_000);
  const stepMs = (endMs - startMs) / steps;
  let prevAlt = getAltDeg(new Date(startMs));
  let maxAlt = prevAlt;
  let minAlt = prevAlt;
  let transitMs = startMs;
  let riseMs: number | null = null;
  let setMs: number | null = null;

  const bisectCrossing = (t0: number, t1: number, rising: boolean): number => {
    let a = t0;
    let b = t1;
    for (let k = 0; k < 10; k++) {
      const m = (a + b) / 2;
      const alt = getAltDeg(new Date(m));
      if ((alt >= horizonDeg) === rising) {
        b = m;
      } else {
        a = m;
      }
    }
    return (a + b) / 2;
  };

  for (let i = 1; i <= steps; i++) {
    const t = startMs + i * stepMs;
    const alt = getAltDeg(new Date(t));
    if (alt > maxAlt) {
      maxAlt = alt;
      transitMs = t;
    }
    if (alt < minAlt) {
      minAlt = alt;
    }
    if (riseMs === null && prevAlt < horizonDeg && alt >= horizonDeg) {
      riseMs = bisectCrossing(t - stepMs, t, true);
    }
    if (setMs === null && prevAlt >= horizonDeg && alt < horizonDeg) {
      setMs = bisectCrossing(t - stepMs, t, false);
    }
    prevAlt = alt;
  }

  let status: RiseTransitSetResult['status'] = 'rises_sets';
  if (minAlt >= horizonDeg) status = 'circumpolar';
  else if (maxAlt < horizonDeg) status = 'never_rises';

  return {
    rise: riseMs !== null ? new Date(riseMs) : null,
    transit: new Date(transitMs),
    set: setMs !== null ? new Date(setMs) : null,
    maxAltDeg: maxAlt,
    minAltDeg: minAlt,
    status,
  };
}

export interface AltitudeSample {
  dayFraction: number;
  date: Date;
  altDeg: number;
  sunAltDeg: number;
}

export function sampleAltitudeCurve(
  getAltDeg: (d: Date) => number,
  lat: number,
  lon: number,
  day: ObservationDay,
  steps = 48
): AltitudeSample[] {
  const samples: AltitudeSample[] = [];
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const d = new Date(day.startMs + frac * (day.endMs - day.startMs));
    const sun = sunEquatorial(d);
    const sunH = equatorialToHorizontal(sun.raDeg, sun.decDeg, lat, lon, d);
    samples.push({
      dayFraction: frac,
      date: d,
      altDeg: getAltDeg(d),
      sunAltDeg: sunH.altDeg,
    });
  }
  return samples;
}

export type SkyPhase = 'daylight' | 'civil' | 'nautical' | 'astronomical' | 'night';

export function skyPhaseFromSunAlt(sunAltDeg: number): SkyPhase {
  if (sunAltDeg >= 0) return 'daylight';
  if (sunAltDeg >= -6) return 'civil';
  if (sunAltDeg >= -12) return 'nautical';
  if (sunAltDeg >= -18) return 'astronomical';
  return 'night';
}

export function formatRA(raDeg: number): string {
  const totalSec = Math.round((wrapDeg360(raDeg) / 15) * 3600);
  const h = Math.floor(totalSec / 3600) % 24;
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export function formatDec(decDeg: number): string {
  const sign = decDeg >= 0 ? '+' : '−';
  const totalArcsec = Math.round(Math.abs(decDeg) * 3600);
  const d = Math.floor(totalArcsec / 3600);
  const m = Math.floor((totalArcsec % 3600) / 60);
  const s = totalArcsec % 60;
  return `${sign}${String(d).padStart(2, '0')}° ${String(m).padStart(2, '0')}′ ${String(s).padStart(2, '0')}″`;
}

// =========================================================================
// CAMERA SCALE & FORMATTERS
// =========================================================================

export const EARTH_GLOBE_FULL_ALTITUDE_KM = 3600;
export const EARTH_GLOBE_FADE_ALTITUDE_KM = 140000;

export interface EarthGlobeCenter {
  lat: number;
  lon: number;
}

export function canRotateEarthGlobe(altitudeKm: number): boolean {
  return altitudeKm >= EARTH_GLOBE_FULL_ALTITUDE_KM && altitudeKm < EARTH_GLOBE_FADE_ALTITUDE_KM;
}

export function earthGlobeRadiusPx(altitudeKm: number, heightPx: number): number {
  const angularRadius = Math.asin(clamp(EARTH_RADIUS_KM / (EARTH_RADIUS_KM + altitudeKm), 0.0001, 0.999));
  return (Math.tan(angularRadius) * heightPx) / (2 * TAN_HALF_FOV);
}

export function computeScaleCenter(
  from: EarthGlobeCenter, to: EarthGlobeCenter | null, altitudeKm: number, fitAltitudeKm: number,
): EarthGlobeCenter {
  // Keep the origin in view until the ground footprint can accommodate the pan toward the target.
  if (!to) return { lat: from.lat, lon: from.lon };
  const glide = smoothstep(0.3, 0.88, altitudeKm / fitAltitudeKm);
  return slerpLatLon(from.lat, from.lon, to.lat, to.lon, glide * 0.5);
}

export function rotateEarthGlobe(center: EarthGlobeCenter, dragXDeg: number, dragYDeg: number): EarthGlobeCenter {
  const cosLat = Math.max(0.35, Math.cos(center.lat * D2R));
  return {
    lat: clamp(center.lat + dragYDeg, -89, 89),
    lon: wrapLon(center.lon - dragXDeg / cosLat),
  };
}

export function computeFitAltitudeKm(params: {
  distanceKm: number;
  chordKm: number;
  isCelestial: boolean;
  aspect: number;
}): number {
  const { distanceKm, chordKm, isCelestial, aspect } = params;
  const usableHalfSpan = 0.62 * Math.min(1, aspect);

  if (isCelestial) {
    const fitH = (distanceKm * 0.78) / (TAN_HALF_FOV * Math.max(0.55, usableHalfSpan));
    return clamp(fitH, 450000, MAX_ALTITUDE_KM * 0.92);
  }

  if (distanceKm < 0.08) {
    return clamp(Math.max(0.11, distanceKm * 3.1), MIN_ALTITUDE_KM, MAX_ALTITUDE_KM);
  }

  if (distanceKm > 10500) {
    const globeFit = (EARTH_RADIUS_KM * 1.48) / (TAN_HALF_FOV * Math.max(0.55, Math.min(1, aspect)));
    return clamp(globeFit, 18500, 38000);
  }

  const spanKm = Math.max(chordKm, distanceKm * 0.92);
  const rawH = (spanKm * 0.68) / (TAN_HALF_FOV * Math.max(0.52, usableHalfSpan));
  return clamp(rawH, 0.11, 34000);
}

export function formatDistance(km: number, lang: Lang): string {
  if (!Number.isFinite(km)) return '—';
  if (km < 1) {
    const m = km * 1000;
    const val = m < 10 ? m.toFixed(1) : Math.round(m).toLocaleString('en-US');
    return `${val} m`;
  }
  if (km < 10) return `${km.toFixed(2)} km`;
  if (km < 1e6) return `${Math.round(km).toLocaleString('en-US')} km`;
  if (lang === 'zh') {
    if (km < 1e8) return `${(km / 1e4).toFixed(1)} 万 km`;
    return `${(km / 1e8).toFixed(2)} 亿 km`;
  }
  if (km < 1e9) return `${(km / 1e6).toFixed(km < 1e7 ? 2 : 1)}M km`;
  return `${(km / 1e9).toFixed(2)}B km`;
}

export function formatLightTime(km: number, lang: Lang): string {
  if (!Number.isFinite(km) || km <= 0) return '0 ms';
  const sec = km / SPEED_OF_LIGHT_KMS;
  if (sec < 0.001) return `${(sec * 1e6).toFixed(1)} µs`;
  if (sec < 1) return `${(sec * 1000).toFixed(1)} ms`;
  if (sec < 60) return `${sec.toFixed(2)} s`;
  if (sec < 3600) {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return lang === 'zh' ? `${m} 分 ${s} 秒` : `${m}m ${s}s`;
  }
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return lang === 'zh' ? `${h} 小时 ${m} 分` : `${h}h ${m}m`;
}

export function scaleStageKey(
  altitudeKm: number
): 'street' | 'city' | 'region' | 'continent' | 'earth' | 'lunar' | 'inner' | 'outer' | 'interstellar' {
  if (altitudeKm < 0.8) return 'street';
  if (altitudeKm < 45) return 'city';
  if (altitudeKm < 650) return 'region';
  if (altitudeKm < 3400) return 'continent';
  if (altitudeKm < 80000) return 'earth';
  if (altitudeKm < 3e6) return 'lunar';
  if (altitudeKm < 5e8) return 'inner';
  if (altitudeKm < 1.2e10) return 'outer';
  return 'interstellar';
}
