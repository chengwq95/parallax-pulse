import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  CELESTIAL_CATALOG,
  CONSTELLATION_FIGURES,
  computeCelestialSnapshot,
  matchesCelestialQuery,
  ZODIAC_CATALOG,
} from '../src/lib/celestialCatalog';
import { CONSTELLATION_ART_SPECS } from '../src/lib/constellationArt';
import { createObservationSite } from '../src/lib/observation';
import { advanceObservationClock, MAX_OBSERVATION_MS, MIN_OBSERVATION_MS } from '../src/lib/observationTime';
import { getSitesForWorld } from '../src/lib/offWorldObserver';
import {
  angularSeparationDeg,
  cloudCoverAt,
  extendedObjectsVisible,
  fetchCloudForecast,
  isInForecastWindow,
  skyLimitingMagnitude,
} from '../src/lib/observingWeather';
import {
  auditSolarSystemCatalog,
  computeBodyOrbitalState,
  getApsidesEclipticAU,
  sampleOrbitalTrajectoryAU,
  solveConicState,
  SOLAR_SYSTEM_BODIES,
  type Vec3AU,
} from '../src/lib/orbitalMechanics';
import {
  celestialToPlace,
  getLocalObservationDay,
  loadFavoritePlaces,
  loadPlacePair,
  loadRecentPlaces,
  resolveLocalObservationDate,
  reverseGeocodePlace,
  searchWorldwidePlaces,
  type PlacePoint,
} from '../src/lib/places';
import { solarBodyUsesReticle, solarBodyUsesSelectionRing } from '../src/lib/renderQuality';
import { generateShareableObservatoryLink, parseShareableObservatoryLink } from '../src/lib/shareLink';

const newYork: PlacePoint = {
  kind: 'earth', nameEn: 'New York', nameZh: '纽约', lat: 40.71, lon: -74.01,
  tz: 'America/New_York', source: 'preset',
};

test('Far Enough share links keep the selected earth or celestial destination', () => {
  const base = {
    viewMode: 'scale' as const,
    lat: 3.139891,
    lon: 101.686955,
    placeName: 'Kuala Lumpur',
    placeNameZh: '吉隆坡',
    date: new Date('2026-12-08T08:00:00Z'),
    targetId: 'saturn',
    altitudeKm: 35000,
  };
  const parseRoundTrip = (scaleDestination: PlacePoint) => {
    const url = generateShareableObservatoryLink({ ...base, scaleDestination }, 'https://example.test/');
    return parseShareableObservatoryLink(new URL(url).search);
  };

  const earthView = parseRoundTrip(newYork);
  assert.equal(earthView?.viewMode, 'scale');
  assert.equal(earthView.lat, base.lat);
  assert.equal(earthView.placeNameZh, '吉隆坡');
  assert.equal(earthView.altitudeKm, base.altitudeKm);
  assert.deepEqual(earthView.scaleDestination, { ...newYork, source: 'map' });

  const moon = celestialToPlace('moon');
  assert.deepEqual(parseRoundTrip(moon)?.scaleDestination, moon);
  assert.deepEqual(parseShareableObservatoryLink('?view=scale'), { viewMode: 'scale' });
  assert.equal(parseShareableObservatoryLink('?view=scale&toBody=invalid&toLat=91&toLon=0')?.scaleDestination, undefined);
});

test('the thirteen zodiac constellations have searchable atlas entries and valid sky figures', () => {
  const ids = [
    'const-aries', 'const-taurus', 'const-gemini', 'const-cancer', 'const-leo', 'const-virgo',
    'const-libra', 'const-scorpius', 'const-ophiuchus', 'const-sagittarius', 'const-capricornus',
    'const-aquarius', 'const-pisces',
  ];
  assert.deepEqual(ZODIAC_CATALOG.map((obj) => obj.id), ids);
  for (const obj of ZODIAC_CATALOG) {
    assert.equal(CELESTIAL_CATALOG.filter(({ id }) => id === obj.id).length, 1);
    assert.ok(matchesCelestialQuery(obj, obj.nameZh));
    assert.ok(matchesCelestialQuery(obj, obj.nameEn));
    const figures = CONSTELLATION_FIGURES.filter(({ id }) => id === obj.id);
    assert.equal(figures.length, 1);
    const [figure] = figures;
    assert.equal(figure.centerRaDeg, obj.raDeg);
    assert.equal(figure.centerDecDeg, obj.decDeg);
    assert.ok(figure.edges.length > 0);
    assert.ok(figure.edges.every(([a, b]) => a !== b && figure.stars[a] && figure.stars[b]));
    assert.ok(figure.stars.every(({ ra, dec, mag }) => ra >= 0 && ra < 360 && Math.abs(dec) <= 90 && Number.isFinite(mag)));
  }

  for (const [id, alias] of [
    ['const-aries', '牡羊座'], ['const-virgo', '处女座'],
    ['const-sagittarius', '射手座'], ['const-aquarius', '水瓶座'],
  ]) {
    assert.ok(matchesCelestialQuery(ZODIAC_CATALOG.find((obj) => obj.id === id)!, alias));
  }
  assert.equal(parseShareableObservatoryLink('?view=sky&target=const-ophiuchus')?.targetId, 'const-ophiuchus');
});

test('each zodiac constellation has an illustration with valid star and image anchors', () => {
  const root = new URL('../', import.meta.url);
  for (const { id } of ZODIAC_CATALOG) {
    const spec = CONSTELLATION_ART_SPECS[id];
    const figure = CONSTELLATION_FIGURES.find((entry) => entry.id === id)!;
    assert.ok(spec, `Missing illustration for ${id}`);
    assert.equal(spec.src, `/src/assets/images/zodiac/${id.slice('const-'.length)}.jpg`);
    const starIndices = [spec.starA, spec.starB, spec.starC];
    assert.equal(new Set(starIndices).size, 3);
    assert.ok(starIndices.every((index) => Number.isInteger(index) && figure.stars[index]));
    const imageAnchors = [spec.imgA, spec.imgB, spec.imgC];
    assert.ok(imageAnchors.every((point) => point.every((axis) => axis > 0 && axis < 1)));

    const artwork = readFileSync(new URL(spec.src.slice(1), root));
    assert.equal(artwork.readUInt16BE(0), 0xffd8, `Invalid JPEG for ${id}`);
  }
});

test('NEOWISE has a closed elliptical orbit without a sharp turn at either apsis', () => {
  const comet = SOLAR_SYSTEM_BODIES.find((body) => body.id === 'neowise')!;
  const points = sampleOrbitalTrajectoryAU(comet, new Date('2020-07-03T16:00:00Z'), 220);
  const first = points[0];
  const last = points[points.length - 1];
  const length = ({ x, y, z }: Vec3AU) => Math.hypot(x, y, z);
  const subtract = (a: Vec3AU, b: Vec3AU) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
  assert.ok(length(subtract(last, first)) < 1e-9);
  assert.ok(Math.abs(length(first) - comet.a * (1 - comet.e)) < 1e-9);
  assert.ok(Math.abs(Math.max(...points.map(length)) - comet.a * (1 + comet.e)) < 1e-9);

  const size = points.length - 1;
  const minTurnCosine = Math.cos(3 * Math.PI / 180);
  for (let i = 0; i < size; i++) {
    const incoming = subtract(points[i], points[(i + size - 1) % size]);
    const outgoing = subtract(points[(i + 1) % size], points[i]);
    const dot = incoming.x * outgoing.x + incoming.y * outgoing.y + incoming.z * outgoing.z;
    assert.ok(dot / (length(incoming) * length(outgoing)) >= minTurnCosine, `Sharp turn at orbit vertex ${i}`);
  }
});

test('ʻOumuamua reaches the published JPL perihelion on the observation clock', () => {
  const body = SOLAR_SYSTEM_BODIES.find(({ id }) => id === 'oumuamua')!;
  const perihelion = new Date('2017-09-09T12:09:23Z');
  const state = solveConicState(body, perihelion);
  assert.ok(Math.abs(state.trueAnomalyDeg) < 1e-8);
  assert.ok(Math.abs(Math.hypot(state.posAU.x, state.posAU.y, state.posAU.z) - 0.255911581) < 1e-8);
  assert.equal(getApsidesEclipticAU(body, perihelion).aphelion, null);
});

test('ʻOumuamua’s open orbit line covers the full observation clock', () => {
  const body = SOLAR_SYSTEM_BODIES.find(({ id }) => id === 'oumuamua')!;
  const observation = new Date('2026-12-07T00:00:00Z');
  const radius = ({ x, y, z }: Vec3AU) => Math.hypot(x, y, z);
  const points = sampleOrbitalTrajectoryAU(body, observation, 220);
  const first = points[0];
  const last = points[points.length - 1];
  const earliest = solveConicState(body, new Date(MIN_OBSERVATION_MS));
  const latest = solveConicState(body, new Date(MAX_OBSERVATION_MS));
  assert.ok(Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z) > 1);
  assert.ok(earliest.trueAnomalyDeg < 0 && latest.trueAnomalyDeg > 0);
  assert.ok(radius(first) >= radius(earliest.posAU) - 1e-8);
  assert.ok(radius(last) >= radius(latest.posAU) - 1e-8);
  const currentRadius = radius(solveConicState(body, observation).posAU);
  assert.ok(currentRadius > 48 && currentRadius < radius(last));
});

test('playback advances through the final UTC day and stops at both endpoints', () => {
  const lastEvening = Date.UTC(2250, 11, 31, 23, 50);
  assert.deepEqual(advanceObservationClock(lastEvening, 60_000), {
    timeMs: Date.UTC(2250, 11, 31, 23, 51), reachedEnd: false,
  });
  assert.deepEqual(advanceObservationClock(lastEvening, 900_000), {
    timeMs: MAX_OBSERVATION_MS, reachedEnd: true,
  });
  assert.deepEqual(advanceObservationClock(MIN_OBSERVATION_MS + 60_000, -60_000), {
    timeMs: MIN_OBSERVATION_MS, reachedEnd: true,
  });
  assert.deepEqual(advanceObservationClock(MAX_OBSERVATION_MS, -60_000), {
    timeMs: MAX_OBSERVATION_MS - 60_000, reachedEnd: false,
  });
});

test('share links preserve the final minute of the supported UTC range', () => {
  const date = new Date('2250-12-31T23:59:30Z');
  const shared = generateShareableObservatoryLink({
    viewMode: 'sky', date, lat: newYork.lat, lon: newYork.lon, targetId: 'jupiter',
  }, 'https://example.test/');
  assert.equal(parseShareableObservatoryLink(new URL(shared).search)?.date?.getTime(), date.getTime());
  assert.equal(parseShareableObservatoryLink('?date=2251-01-01T00:00:00Z')?.date?.getTime(), MAX_OBSERVATION_MS);
  assert.equal(parseShareableObservatoryLink('?date=1799-12-31T23:59:59Z')?.date?.getTime(), MIN_OBSERVATION_MS);
});

test('damaged saved places fall back independently and valid legacy records remain usable', (t) => {
  const legacyPlace = {
    kind: 'earth', nameZh: '东京', lat: 35.68, lon: 139.69, tz: 'Asia/Tokyo',
    countryEn: { invalid: true }, placeCategory: 7, bbox: [35, 36, 'invalid', 140],
  };
  const brokenPlace = { kind: 'earth', nameEn: 'Missing coordinate', lat: null, lon: 0 };
  const moon = { kind: 'celestial', celestialId: 'moon' };
  const values = new Map([
    ['farEnough.pair.v2', JSON.stringify({ from: brokenPlace, to: legacyPlace })],
    ['farEnough.favorites.v2', JSON.stringify([null, brokenPlace, newYork, legacyPlace])],
    ['farEnough.recents.v2', JSON.stringify([false, legacyPlace, moon])],
  ]);
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: (key: string) => values.get(key) ?? null },
  });
  t.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const { from, to } = loadPlacePair();
  assert.equal(from.nameEn, 'San Francisco');
  assert.equal(to.nameEn, '东京');
  assert.equal(to.lon, 139.69);
  assert.equal(to.tz, 'Asia/Tokyo');
  assert.equal(to.bbox, undefined);
  assert.equal(to.countryEn, undefined);
  assert.equal(to.placeCategory, undefined);
  assert.deepEqual(loadFavoritePlaces().map((place) => place.nameEn), ['New York', '东京']);
  assert.deepEqual(loadRecentPlaces().map((place) => place.nameEn), ['东京']);

  values.set('farEnough.pair.v2', JSON.stringify({ from: newYork, to: moon }));
  assert.equal(loadPlacePair().to.celestialId, 'moon');
  assert.equal(loadPlacePair().from.lat, newYork.lat);
  values.set('farEnough.favorites.v2', '{invalid json');
  assert.deepEqual(loadFavoritePlaces(), []);
});

test('dates use the destination offset and preserve local time across seasons', () => {
  const winter = new Date('2026-01-15T23:00:00Z');
  const summerWallTime = Date.UTC(2026, 6, 15, 18);
  assert.equal(resolveLocalObservationDate(summerWallTime, newYork, null, winter)?.toISOString(),
    '2026-07-15T22:00:00.000Z');
});

test('skipped and repeated hours follow the local clock and calendar day length', () => {
  const spring = new Date('2026-03-08T16:00:00Z');
  const autumn = new Date('2026-11-01T17:00:00Z');
  assert.equal(resolveLocalObservationDate(Date.UTC(2026, 2, 8, 2, 30), newYork, null), null);
  assert.equal(resolveLocalObservationDate(Date.UTC(2026, 10, 1, 1, 30), newYork, null)?.toISOString(),
    '2026-11-01T05:30:00.000Z');
  assert.equal(resolveLocalObservationDate(Date.UTC(2026, 10, 1, 1, 30), newYork, null, autumn)?.toISOString(),
    '2026-11-01T06:30:00.000Z');
  const shortDay = getLocalObservationDay(spring, newYork, null);
  const longDay = getLocalObservationDay(autumn, newYork, null);
  assert.equal(shortDay.endMs - shortDay.startMs, 23 * 3600_000);
  assert.equal(longDay.endMs - longDay.startMs, 25 * 3600_000);
});

test('a lunar observer sees Earth with lunar distance and no Earth rise and set schedule', () => {
  const date = new Date('2026-07-15T22:00:00Z');
  const site = getSitesForWorld('moon')[0];
  const observer = createObservationSite('moon', site, newYork, null);
  const earth = CELESTIAL_CATALOG.find((obj) => obj.id === 'earth')!;
  const moon = CELESTIAL_CATALOG.find((obj) => obj.id === 'moon')!;
  const ephemeris = computeCelestialSnapshot(earth, observer, date, 'en');
  assert.equal(observer.place.tz, 'UTC');
  assert.equal(observer.place.lat, site.lat);
  assert.equal(observer.weather, null);
  assert.ok(ephemeris.positionAvailable);
  assert.ok(ephemeris.distanceKm !== null && ephemeris.distanceKm > 350_000 && ephemeris.distanceKm < 420_000);
  assert.equal(ephemeris.rts, null);
  assert.equal(computeCelestialSnapshot(moon, observer, date, 'en').positionAvailable, false);
});

test('share links restore the chosen planetary station and Earth timezone', () => {
  const site = getSitesForWorld('moon')[1];
  const common = { viewMode: 'sky' as const, date: new Date('2026-07-15T22:00:00Z'), targetId: 'earth' };
  const lunarLink = generateShareableObservatoryLink({
    ...common, worldId: 'moon', siteId: site.id, lat: site.lat, lon: site.lon,
  }, 'https://example.test/');
  const earthLink = generateShareableObservatoryLink({
    ...common, lat: newYork.lat, lon: newYork.lon, timeZone: newYork.tz,
  }, 'https://example.test/');
  const parsed = parseShareableObservatoryLink(new URL(lunarLink).search);
  assert.equal(parsed?.worldId, 'moon');
  assert.equal(parsed?.siteId, site.id);
  assert.equal(parseShareableObservatoryLink(new URL(earthLink).search)?.timeZone, 'America/New_York');
});

test('cloud coverage is matched to the selected UTC hour and unknown hours stay unavailable', async ({ mock }) => {
  const firstHour = Date.UTC(2026, 6, 15, 22) / 1000;
  const request = mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get('hourly'), 'cloud_cover');
    assert.equal(url.searchParams.get('timeformat'), 'unixtime');
    return Response.json({ hourly: { time: [firstHour, firstHour + 3600, firstHour + 7200], cloud_cover: [0, 87, null] } });
  });
  const forecast = await fetchCloudForecast(newYork.lat, newYork.lon);
  assert.equal(cloudCoverAt(forecast, new Date('2026-07-15T22:59:00Z')), 0);
  assert.equal(cloudCoverAt(forecast, new Date('2026-07-15T23:30:00Z')), 87);
  assert.equal(cloudCoverAt(forecast, new Date('2026-07-16T00:01:00Z')), null);
  assert.equal(isInForecastWindow(new Date('2026-07-22T00:00:00Z'), firstHour * 1000), false);
  assert.equal(cloudCoverAt(forecast, new Date('1986-02-09T00:00:00Z')), null);
  await fetchCloudForecast(newYork.lat, newYork.lon);
  assert.equal(request.mock.callCount(), 1);
});

test('Photon alone serves autocomplete and address resolution preserves the chosen pin', async ({ mock }) => {
  const routes: string[] = [];
  const languages: (string | null)[] = [];
  mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, 'photon.komoot.io');
    routes.push(url.pathname);
    languages.push(url.searchParams.get('lang'));
    return Response.json({ features: [{ geometry: { coordinates: [-74, 40.74] }, properties: { name: 'Observatory' } }] });
  });
  const [match] = await searchWorldwidePlaces('Observatory', 'en');
  assert.equal(match.nameEn, 'Observatory');
  await searchWorldwidePlaces('北京天文馆', 'zh');
  const pin = await reverseGeocodePlace(40.710123, -74.010123, 'en', 'map');
  assert.equal(pin?.lat, 40.710123);
  assert.equal(pin?.lon, -74.010123);
  assert.deepEqual(routes, ['/api', '/api', '/reverse']);
  assert.deepEqual(languages, ['en', 'default', 'en']);
});

test('Venus has no satellite or duplicate ID and the selection ring never overlaps its reticle', () => {
  const report = auditSolarSystemCatalog();
  assert.equal(report.valid, true);
  assert.equal(report.venusMoonCount, 0);
  assert.deepEqual(report.duplicateIds, []);
  for (const diameter of [0, 6, 8, 9.9]) {
    assert.equal(solarBodyUsesReticle(diameter), true);
    assert.equal(solarBodyUsesSelectionRing(diameter, false), false);
  }
  assert.equal(solarBodyUsesReticle(10), false);
  assert.equal(solarBodyUsesSelectionRing(10, false), true);
  assert.equal(solarBodyUsesSelectionRing(140, true), false);
});

test('the planner hides faint and extended targets in a bright sky', () => {
  // Daylight: Venus (-4.8) is still visible to the eye, Vega (0.0) only through a telescope.
  assert.ok(skyLimitingMagnitude(20, 'naked_eye') >= -4.8);
  assert.ok(skyLimitingMagnitude(20, 'naked_eye') < 0);
  assert.ok(skyLimitingMagnitude(20, 'telescope') >= 0);
  assert.ok(skyLimitingMagnitude(20, 'telescope') < 2);
  // The limit only gets deeper as the Sun goes down.
  let prev = -Infinity;
  for (const alt of [10, -3, -9, -15, -30]) {
    const limit = skyLimitingMagnitude(alt, 'naked_eye');
    assert.ok(limit > prev);
    prev = limit;
  }
  assert.equal(extendedObjectsVisible(-3), false);
  assert.equal(extendedObjectsVisible(-12), true);
  assert.ok(Math.abs(angularSeparationDeg(10, 0, 20, 0) - 10) < 1e-9);
  assert.ok(Math.abs(angularSeparationDeg(0, 90, 123, 0) - 90) < 1e-9);
});

test('the Moon is far fainter near new moon than at full moon', () => {
  const site = createObservationSite('earth', null, newYork, null);
  const moon = CELESTIAL_CATALOG.find((obj) => obj.id === 'moon');
  assert.ok(moon);
  const nearNew = computeCelestialSnapshot(moon, site, new Date('2026-12-08T17:23:00Z'), 'en', false).mag;
  const nearFull = computeCelestialSnapshot(moon, site, new Date('2026-12-24T01:28:00Z'), 'en', false).mag;
  assert.ok(nearNew !== null && nearFull !== null);
  assert.ok(nearFull < -12.5);
  assert.ok(nearNew > -5);
});

test('small bodies get a real brightness, so faint ones are not recommended', () => {
  const date = new Date('2026-12-09T05:30:00Z');
  const mag = (id: string) => computeBodyOrbitalState(id, date)?.apparentMag ?? null;
  // Ceres and Vesta sit in binocular range; Eris and the long-gone comets and 'Oumuamua do not.
  for (const id of ['ceres', 'vesta']) {
    const m = mag(id);
    assert.ok(m !== null && m > 5 && m < 9.5, `${id} ${m}`);
  }
  for (const id of ['eris', 'halley', 'neowise', 'oumuamua']) {
    const m = mag(id);
    assert.ok(m !== null && m > 15, `${id} ${m}`);
  }
});
