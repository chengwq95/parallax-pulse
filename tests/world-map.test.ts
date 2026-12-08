import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canRotateEarthGlobe, computeScaleCenter, haversineKm, rotateEarthGlobe } from '../src/lib/astronomy';
import { isEsriPlaceholderTile } from '../src/lib/worldMap';

function sampleTile(lightnessAt: (x: number, y: number) => number) {
  const size = 32;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const lightness = lightnessAt(x, y);
      data.set([lightness, lightness, lightness, 255], (y * size + x) * 4);
    }
  }
  return { data, width: size, height: size };
}

test('Esri gray placeholders are identified from the decoded tile', () => {
  const placeholder = sampleTile((x, y) => {
    const inText = x >= 8 && x <= 23 && x % 3 !== 1 && [13, 14, 16, 17].includes(y);
    return inText ? 228 : 197;
  });
  assert.equal(isEsriPlaceholderTile(placeholder), true);
});

test('Esri tiles with real low-contrast surfaces or off-center detail stay visible', () => {
  const plain = sampleTile(() => 197);
  const terrain = sampleTile((x, y) => 186 + Math.round((x + y) / 3));
  const grayWithDetail = sampleTile((x, y) => x < 4 && y > 16 ? 228 : 197);

  for (const sample of [plain, terrain, grayWithDetail]) {
    assert.equal(isEsriPlaceholderTile(sample), false);
  }
});

test('globe dragging wraps longitude and keeps the camera upright at the poles', () => {
  assert.deepEqual(rotateEarthGlobe({ lat: 0, lon: 179 }, -10, 0), { lat: 0, lon: -171 });
  assert.deepEqual(rotateEarthGlobe({ lat: 0, lon: -179 }, 10, 0), { lat: 0, lon: 171 });
  assert.equal(rotateEarthGlobe({ lat: 87, lon: 40 }, 0, 15).lat, 89);
  assert.equal(rotateEarthGlobe({ lat: -87, lon: 40 }, 0, -15).lat, -89);
});

test('the city camera remains anchored and the Earth view can rotate', () => {
  const origin = { lat: 3.139, lon: 101.6869 };
  const target = { lat: 35.6762, lon: 139.6503 };
  const cityCenter = computeScaleCenter(origin, target, 2.31, 13622);
  assert.ok(haversineKm(origin.lat, origin.lon, cityCenter.lat, cityCenter.lon) < 0.001);
  assert.equal(canRotateEarthGlobe(2.31), false);
  assert.equal(canRotateEarthGlobe(13622), true);
  assert.equal(canRotateEarthGlobe(140000), false);
});
