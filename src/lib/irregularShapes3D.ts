import * as THREE from 'three';

/**
 * Procedural Irregular 3D Shape Models for Asteroids, Comets, and Small Natural Satellites
 *
 * Replaces plain spheres for non-hydrostatic small bodies with physically proportioned
 * triaxial ellipsoids and low-order spherical-harmonic surface depressions (e.g., Phobos
 * Stickney crater, Vesta Rheasilvia basin, Halley bilobed nucleus, 'Oumuamua elongated body).
 */

function hash3(x: number, y: number, z: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise3(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz, seed);
  const n100 = hash3(ix + 1, iy, iz, seed);
  const n010 = hash3(ix, iy + 1, iz, seed);
  const n110 = hash3(ix + 1, iy + 1, iz, seed);
  const n001 = hash3(ix, iy, iz + 1, seed);
  const n101 = hash3(ix + 1, iy, iz + 1, seed);
  const n011 = hash3(ix, iy + 1, iz + 1, seed);
  const n111 = hash3(ix + 1, iy + 1, iz + 1, seed);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;

  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return nxy0 + (nxy1 - nxy0) * uz;
}

function fbm3(x: number, y: number, z: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * smoothNoise3(x * freq, y * freq, z * freq, seed + i * 31);
    freq *= 2.05;
    amp *= 0.5;
  }
  return sum;
}

export interface IrregularBodySpec {
  axes: [number, number, number]; // Normalized triaxial ratios (a, b, c)
  lumpiness: number; // Low-frequency irregularity
  craterDepth: number; // Medium-frequency crater/ridge relief
  bilobed?: boolean; // Contact-binary / peanut neck pinch (1P/Halley)
  giantBasinDir?: [number, number, number]; // Major impact basin (Stickney on Phobos, Rheasilvia on Vesta)
  giantBasinRadiusRad?: number;
  giantBasinDepth?: number;
  seed: number;
}

export const IRREGULAR_BODY_SPECS: Record<string, IrregularBodySpec> = {
  // Mars Moons (true triaxial ratios: Phobos 13.0×11.4×9.1 km, Deimos 7.8×6.0×5.1 km)
  phobos: {
    axes: [1.18, 0.83, 1.03],
    lumpiness: 0.14,
    craterDepth: 0.08,
    giantBasinDir: [0.85, 0.15, 0.5], // Stickney crater (~9 km diameter)
    giantBasinRadiusRad: 0.62,
    giantBasinDepth: 0.24,
    seed: 3101,
  },
  deimos: {
    axes: [1.24, 0.82, 0.96],
    lumpiness: 0.12,
    craterDepth: 0.045,
    seed: 3102,
  },
  // Main Belt Protoplanets (4 Vesta 286×279×223 km with Rheasilvia south polar basin; 2 Pallas)
  vesta: {
    axes: [1.09, 0.85, 1.06],
    lumpiness: 0.075,
    craterDepth: 0.055,
    giantBasinDir: [0.05, -0.98, 0.18], // Rheasilvia south-pole giant basin
    giantBasinRadiusRad: 0.72,
    giantBasinDepth: 0.18,
    seed: 4004,
  },
  pallas: {
    axes: [1.07, 0.94, 0.99],
    lumpiness: 0.085,
    craterDepth: 0.065,
    seed: 4002,
  },
  // Comets & Interstellar Objects (1P/Halley bilobed ~15×8×8 km; 'Oumuamua elongated; NEOWISE)
  halley: {
    axes: [1.48, 0.78, 0.82],
    lumpiness: 0.16,
    craterDepth: 0.09,
    bilobed: true,
    seed: 1986,
  },
  neowise: {
    axes: [1.28, 0.84, 0.92],
    lumpiness: 0.18,
    craterDepth: 0.095,
    seed: 2020,
  },
  oumuamua: {
    axes: [1.85, 0.44, 0.56],
    lumpiness: 0.13,
    craterDepth: 0.06,
    seed: 2017,
  },
};

/**
 * Generates an irregular displaced BufferGeometry from a subdivided sphere,
 * preserving seamless equirectangular UVs and recomputing smooth vertex normals.
 */
export function createIrregularBodyGeometry(
  spec: IrregularBodySpec,
  widthSegs = 40,
  heightSegs = 28
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, widthSegs, heightSegs);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const basinVec = spec.giantBasinDir
    ? new THREE.Vector3(...spec.giantBasinDir).normalize()
    : null;
  const dir = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();

    const nLow = fbm3(dir.x * 1.9 + 3, dir.y * 1.9 + 3, dir.z * 1.9 + 3, spec.seed, 3) - 0.5;
    const nHigh = fbm3(dir.x * 5.4 - 2, dir.y * 5.4 + 4, dir.z * 5.4 - 1, spec.seed + 77, 3) - 0.5;

    let r = 1.0 + nLow * spec.lumpiness * 2.0 + nHigh * spec.craterDepth * 1.6;

    // Contact-binary bilobed waist pinch (1P/Halley)
    if (spec.bilobed) {
      const pinch = Math.exp(-Math.pow(dir.x / 0.34, 2));
      r *= 1.0 - 0.28 * pinch;
    }

    // Major named impact basin depression with subtle raised rim (Stickney / Rheasilvia)
    if (basinVec && spec.giantBasinRadiusRad && spec.giantBasinDepth) {
      const ang = Math.acos(Math.max(-1, Math.min(1, dir.dot(basinVec))));
      const u = ang / spec.giantBasinRadiusRad;
      if (u < 1.25) {
        const bowl = u < 1.0 ? -Math.cos(u * Math.PI * 0.5) * spec.giantBasinDepth : 0;
        const rim = Math.exp(-Math.pow((u - 1.02) / 0.14, 2)) * spec.giantBasinDepth * 0.28;
        r += bowl + rim;
      }
    }

    pos.setXYZ(
      i,
      dir.x * r * spec.axes[0],
      dir.y * r * spec.axes[1],
      dir.z * r * spec.axes[2]
    );
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Authentic planetary oblateness (polar-to-equatorial radius ratio = 1 - f).
 */
export const PLANETARY_OBLATENESS: Record<string, number> = {
  saturn: 0.902, // f = 0.09796
  jupiter: 0.935, // f = 0.06487
  uranus: 0.977, // f = 0.0229
  neptune: 0.983, // f = 0.0171
  mars: 0.9935, // f = 0.00648
  earth: 0.9966, // f = 0.00335
};
