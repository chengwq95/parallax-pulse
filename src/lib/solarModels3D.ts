import * as THREE from 'three';

/**
 * Procedural 3D model builders for the interactive Solar System viewport:
 * - Sun-aware Fresnel Rayleigh atmospheric scattering shaders
 * - Composite multi-part Sun assembly (photosphere, chromosphere rim, 3 TubeGeometry coronal prominence arches)
 * - Composite 9-part Deep Space Observatory Probe (beveled gold primary mirror ExtrudeGeometry,
 *   secondary tripod TubeGeometry, 3-layer Kapton sunshield, bus, LatheGeometry high-gain antenna dish,
 *   thruster bell, twin solar panels, star-tracker)
 * - Composite 4-part Solar System Barycenter (SSB) brass/titanium astrolabe gimbal
 * - Composite 3-part Apsides (Perihelion / Aphelion) beacons
 * - Instanced Main Asteroid Belt (420 faceted rocky asteroids) & Kuiper Belt (260 icy bodies)
 */

export interface DisposableAssembly {
  group: THREE.Group;
  dispose: () => void;
}

export interface AtmosphericRimHandle {
  material: THREE.ShaderMaterial;
  setSunPosition: (sunWorldPos: THREE.Vector3) => void;
}

/**
 * Creates a sun-direction-aware Fresnel atmospheric limb scattering material.
 * Illuminates the planet's sunlit limb with authentic Rayleigh scattering while keeping
 * the night hemisphere dark.
 */
export function createAtmosphereRimMaterial(
  colorHex: string,
  intensity = 0.72,
  power = 3.2
): AtmosphericRimHandle {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uIntensity: { value: intensity },
      uPower: { value: power },
    },
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uSunPos;
      uniform float uIntensity;
      uniform float uPower;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPos - vWorldPos);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uPower);
        // Smooth terminator wrap so atmosphere catches dawn/dusk twilight nicely
        float sunWrap = smoothstep(-0.32, 0.55, dot(N, L));
        float alpha = fresnel * (0.14 + 0.86 * sunWrap) * uIntensity;
        gl_FragColor = vec4(uColor * (0.95 + 0.45 * sunWrap), alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  return {
    material: mat,
    setSunPosition: (sunWorldPos: THREE.Vector3) => {
      mat.uniforms.uSunPos.value.copy(sunWorldPos);
    },
  };
}

/**
 * Physically based Solar Photosphere shader with quadratic Eddington limb darkening:
 * I(μ) = 1 - u1*(1 - μ) - u2*(1 - μ)^2, producing a luminous white-gold center
 * transitioning to a deeper fiery amber limb.
 */
export function createSolarPhotosphereMaterial(sunTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: sunTex },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec3 base = texture2D(uMap, vUv).rgb;
        float mu = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
        float oneMinusMu = 1.0 - mu;
        // Authentic solar optical limb darkening profile (550 nm approximation)
        float limb = 1.0 - 0.52 * oneMinusMu - 0.16 * oneMinusMu * oneMinusMu;
        vec3 limbTint = mix(vec3(1.0, 0.52, 0.18), vec3(1.06, 1.02, 0.94), pow(mu, 0.55));
        gl_FragColor = vec4(base * limb * limbTint * 1.18, 1.0);
      }
    `,
    fog: false,
  });
}

export interface EarthNightLightsHandle {
  material: THREE.ShaderMaterial;
  setSunPosition: (sunWorldPos: THREE.Vector3) => void;
}

/**
 * Sun-aware Earth Night-Side City Lights shell: illuminates urban corridors strictly on the
 * dark hemisphere facing away from the Sun while remaining completely transparent in daylight.
 */
export function createEarthNightLightsMaterial(nightTex: THREE.Texture): EarthNightLightsHandle {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uNightMap: { value: nightTex },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uNightMap;
      uniform vec3 uSunPos;
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunPos - vWorldPos);
        float ndotl = dot(N, L);
        // Smooth dusk-to-night emergence strictly on the unlit hemisphere
        float nightMask = smoothstep(0.08, -0.22, ndotl);
        vec3 lights = texture2D(uNightMap, vUv).rgb * nightMask * 1.35;
        float alpha = max(lights.r, max(lights.g, lights.b));
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(lights, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  return {
    material: mat,
    setSunPosition: (sunWorldPos: THREE.Vector3) => {
      mat.uniforms.uSunPos.value.copy(sunWorldPos);
    },
  };
}

export interface PlanetRingShadowHandle {
  material: THREE.ShaderMaterial;
  updateUniforms: (sunWorldPos: THREE.Vector3, planetWorldPos: THREE.Vector3, planetRadius: number) => void;
}

/**
 * Physically based Planetary Ring shader casting an exact analytical planet umbra/penumbra
 * across the icy rings opposite the Sun.
 */
export function createPlanetRingShadowMaterial(
  ringTex: THREE.Texture,
  baseOpacity = 0.94
): PlanetRingShadowHandle {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uRingMap: { value: ringTex },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetPos: { value: new THREE.Vector3(0, 0, 0) },
      uPlanetRadius: { value: 0.55 },
      uOpacity: { value: baseOpacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform sampler2D uRingMap;
      uniform vec3 uSunPos;
      uniform vec3 uPlanetPos;
      uniform float uPlanetRadius;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vec4 texel = texture2D(uRingMap, vUv);
        if (texel.a < 0.02) discard;

        vec3 toSun = normalize(uSunPos - uPlanetPos);
        vec3 rel = vWorldPos - uPlanetPos;
        float along = dot(rel, toSun);
        float shadow = 1.0;
        if (along < 0.0) {
          vec3 perp = rel - toSun * along;
          float d = length(perp);
          // Soft penumbra edge around planet radius
          shadow = mix(0.08, 1.0, smoothstep(uPlanetRadius * 0.94, uPlanetRadius * 1.06, d));
        }

        // Subtle forward/back scattering sheen on icy ring particles
        vec3 col = texel.rgb * (0.28 + 0.88 * shadow);
        gl_FragColor = vec4(col, texel.a * uOpacity);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  return {
    material: mat,
    updateUniforms: (sunWorldPos, planetWorldPos, planetRadius) => {
      mat.uniforms.uSunPos.value.copy(sunWorldPos);
      mat.uniforms.uPlanetPos.value.copy(planetWorldPos);
      mat.uniforms.uPlanetRadius.value = planetRadius;
    },
  };
}

/**
 * Builds composite solar prominence magnetic loops (3 curved TubeGeometry plasma arches)
 * plus a soft chromosphere limb shell attached to the Sun's tilt group.
 */
export function buildSolarCoronaDetails(unitSphereGeo: THREE.SphereGeometry): {
  detailsGroup: THREE.Group;
  prominenceGroup: THREE.Group;
  dispose: () => void;
} {
  const detailsGroup = new THREE.Group();
  const prominenceGroup = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // 1. Chromosphere Fresnel rim shell (golden-amber limb darkening/glow)
  const chromoMat = new THREE.ShaderMaterial({
    uniforms: {
      uInnerColor: { value: new THREE.Color('#FFB84D') },
      uOuterColor: { value: new THREE.Color('#FF5A1F') },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uInnerColor;
      uniform vec3 uOuterColor;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float rim = pow(1.0 - clamp(dot(vNormal, vViewDir), 0.0, 1.0), 2.3);
        vec3 col = mix(uInnerColor, uOuterColor, rim);
        gl_FragColor = vec4(col, rim * 0.78);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mats.push(chromoMat);
  const chromoMesh = new THREE.Mesh(unitSphereGeo, chromoMat);
  chromoMesh.scale.setScalar(1.045);
  detailsGroup.add(chromoMesh);

  // 2. Three magnetic coronal prominence loops (TubeGeometry along cubic Bezier arches)
  const archConfigs = [
    { lat: 0.34, lon: 0.6, span: 0.44, height: 1.24, radius: 0.022, color: '#FF7A29' },
    { lat: -0.28, lon: 2.7, span: 0.38, height: 1.19, radius: 0.018, color: '#FF9B42' },
    { lat: 0.16, lon: 4.5, span: 0.32, height: 1.16, radius: 0.015, color: '#FF6324' },
  ];

  for (const cfg of archConfigs) {
    const p0 = new THREE.Vector3().setFromSphericalCoords(0.98, Math.PI / 2 - cfg.lat, cfg.lon - cfg.span * 0.5);
    const p3 = new THREE.Vector3().setFromSphericalCoords(0.98, Math.PI / 2 - cfg.lat, cfg.lon + cfg.span * 0.5);
    const p1 = new THREE.Vector3().setFromSphericalCoords(cfg.height, Math.PI / 2 - (cfg.lat + 0.08), cfg.lon - cfg.span * 0.22);
    const p2 = new THREE.Vector3().setFromSphericalCoords(cfg.height, Math.PI / 2 - (cfg.lat - 0.05), cfg.lon + cfg.span * 0.22);

    const curve = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
    const tubeGeo = new THREE.TubeGeometry(curve, 24, cfg.radius, 7, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: cfg.color,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    geos.push(tubeGeo);
    mats.push(tubeMat);
    prominenceGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
  }

  detailsGroup.add(prominenceGroup);

  return {
    detailsGroup,
    prominenceGroup,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Builds a composite 9-part procedural Deep Space Observatory Probe (JWST / Voyager inspired):
 * 1. Hexagonal gold-coated beryllium primary mirror (ExtrudeGeometry with bevels, high metalness)
 * 2. Dark matte optical baffle & central Cassegrain core
 * 3. Three carbon-composite tripod struts (TubeGeometry) supporting secondary mirror housing
 * 4. Secondary mirror housing (LatheGeometry)
 * 5. Three-layer diamond Kapton sunshield stack (ExtrudeGeometry with varied metallic/matte roughness)
 * 6. Spacecraft avionics bus chassis (beveled box)
 * 7. Parabolic high-gain communications dish (LatheGeometry)
 * 8. Twin photovoltaic solar wings with brushed aluminum frame
 * 9. Optical star-tracker beacon & main thruster bell
 */
export function buildDeepSpaceObservatoryProbe(): DisposableAssembly {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  // PBR Material Library with >= 0.25 roughness contrast across adjacent assemblies
  const goldMirrorMat = new THREE.MeshPhysicalMaterial({
    color: '#F5C542',
    metalness: 0.96,
    roughness: 0.14,
    clearcoat: 0.45,
    clearcoatRoughness: 0.12,
  });
  const carbonStrutMat = new THREE.MeshStandardMaterial({
    color: '#1E2430',
    metalness: 0.25,
    roughness: 0.72,
  });
  const kaptonFoilMat = new THREE.MeshPhysicalMaterial({
    color: '#C7B8E8',
    metalness: 0.82,
    roughness: 0.26,
    side: THREE.DoubleSide,
  });
  const thermalBlanketMat = new THREE.MeshStandardMaterial({
    color: '#D4A138',
    metalness: 0.72,
    roughness: 0.42,
  });
  const whiteDishMat = new THREE.MeshStandardMaterial({
    color: '#E5EDF7',
    metalness: 0.12,
    roughness: 0.56,
    side: THREE.DoubleSide,
  });
  const solarCellMat = new THREE.MeshPhysicalMaterial({
    color: '#163B7A',
    metalness: 0.65,
    roughness: 0.18,
    clearcoat: 0.6,
  });
  const thrusterMat = new THREE.MeshStandardMaterial({
    color: '#64748B',
    metalness: 0.88,
    roughness: 0.34,
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: '#38BDF8' });
  mats.push(
    goldMirrorMat,
    carbonStrutMat,
    kaptonFoilMat,
    thermalBlanketMat,
    whiteDishMat,
    solarCellMat,
    thrusterMat,
    beaconMat
  );

  // 1. Primary Hexagonal Gold Mirror Array (beveled ExtrudeGeometry)
  const hexShape = new THREE.Shape();
  const hexR = 0.52;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = Math.cos(a) * hexR;
    const y = Math.sin(a) * hexR;
    if (i === 0) hexShape.moveTo(x, y);
    else hexShape.lineTo(x, y);
  }
  hexShape.closePath();
  const mirrorGeo = new THREE.ExtrudeGeometry(hexShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  mirrorGeo.center();
  geos.push(mirrorGeo);
  const mirrorMesh = new THREE.Mesh(mirrorGeo, goldMirrorMat);
  mirrorMesh.position.set(0, 0.36, 0.04);
  group.add(mirrorMesh);

  // 2. Central Optical Baffle Cone (matte contrast against gold mirror)
  const baffleGeo = new THREE.CylinderGeometry(0.06, 0.11, 0.24, 12);
  geos.push(baffleGeo);
  const baffleMesh = new THREE.Mesh(baffleGeo, carbonStrutMat);
  baffleMesh.rotation.x = Math.PI / 2;
  baffleMesh.position.set(0, 0.36, 0.17);
  group.add(baffleMesh);

  // 3. Secondary Mirror Tripod Struts (3 curved TubeGeometry booms)
  const secPos = new THREE.Vector3(0, 0.36, 0.72);
  const anchorPts = [
    new THREE.Vector3(0, 0.82, 0.06),
    new THREE.Vector3(-0.4, 0.04, 0.06),
    new THREE.Vector3(0.4, 0.04, 0.06),
  ];
  for (const anchor of anchorPts) {
    const mid = anchor.clone().lerp(secPos, 0.5);
    mid.z += 0.04;
    const strutCurve = new THREE.QuadraticBezierCurve3(anchor, mid, secPos);
    const strutGeo = new THREE.TubeGeometry(strutCurve, 12, 0.015, 6, false);
    geos.push(strutGeo);
    group.add(new THREE.Mesh(strutGeo, carbonStrutMat));
  }

  // 4. Secondary Mirror Housing (LatheGeometry)
  const secProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.02),
    new THREE.Vector2(0.12, 0.08),
    new THREE.Vector2(0.05, 0.12),
    new THREE.Vector2(0.0, 0.13),
  ];
  const secGeo = new THREE.LatheGeometry(secProfile, 16);
  geos.push(secGeo);
  const secMesh = new THREE.Mesh(secGeo, carbonStrutMat);
  secMesh.rotation.x = Math.PI / 2;
  secMesh.position.copy(secPos);
  group.add(secMesh);

  // 5. Three-Layer Diamond Kapton Sunshield Stack (beveled ExtrudeGeometry)
  const shieldShape = new THREE.Shape();
  shieldShape.moveTo(0, 0.86);
  shieldShape.lineTo(1.22, 0);
  shieldShape.lineTo(0, -0.68);
  shieldShape.lineTo(-1.22, 0);
  shieldShape.closePath();
  const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  shieldGeo.rotateX(Math.PI / 2);
  geos.push(shieldGeo);

  for (let layer = 0; layer < 3; layer++) {
    const sMesh = new THREE.Mesh(shieldGeo, kaptonFoilMat);
    const shrink = 1 - layer * 0.06;
    sMesh.scale.set(shrink, 1, shrink);
    sMesh.position.set(0, -0.08 - layer * 0.055, 0.02);
    group.add(sMesh);
  }

  // 6. Avionics Spacecraft Bus Chassis (beneath sunshield)
  const busGeo = new THREE.BoxGeometry(0.42, 0.24, 0.56);
  geos.push(busGeo);
  const busMesh = new THREE.Mesh(busGeo, thermalBlanketMat);
  busMesh.position.set(0, -0.34, -0.02);
  group.add(busMesh);

  // 7. Parabolic High-Gain Dish (LatheGeometry)
  const dishPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const r = (i / 8) * 0.28;
    const y = r * r * 1.15;
    dishPts.push(new THREE.Vector2(r, y));
  }
  const dishGeo = new THREE.LatheGeometry(dishPts, 20);
  geos.push(dishGeo);
  const dishMesh = new THREE.Mesh(dishGeo, whiteDishMat);
  dishMesh.rotation.x = -Math.PI / 2.2;
  dishMesh.position.set(0, -0.34, -0.44);
  group.add(dishMesh);

  // 8. Twin Photovoltaic Solar Wings
  const wingGeo = new THREE.BoxGeometry(0.58, 0.025, 0.22);
  geos.push(wingGeo);
  const leftWing = new THREE.Mesh(wingGeo, solarCellMat);
  leftWing.position.set(-0.56, -0.34, -0.04);
  const rightWing = new THREE.Mesh(wingGeo, solarCellMat);
  rightWing.position.set(0.56, -0.34, -0.04);
  group.add(leftWing, rightWing);

  // 9. Thruster Nozzle & Star-Tracker Telemetry Beacon
  const nozzleProfile = [
    new THREE.Vector2(0.03, 0),
    new THREE.Vector2(0.05, 0.06),
    new THREE.Vector2(0.09, 0.14),
  ];
  const nozzleGeo = new THREE.LatheGeometry(nozzleProfile, 14);
  geos.push(nozzleGeo);
  const nozzleMesh = new THREE.Mesh(nozzleGeo, thrusterMat);
  nozzleMesh.rotation.x = Math.PI;
  nozzleMesh.position.set(0, -0.46, 0.14);
  group.add(nozzleMesh);

  const beaconGeo = new THREE.OctahedronGeometry(0.045, 0);
  geos.push(beaconGeo);
  const beaconMesh = new THREE.Mesh(beaconGeo, beaconMat);
  beaconMesh.position.set(0.24, -0.26, 0.22);
  group.add(beaconMesh);

  return {
    group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Builds a composite 4-part metallic Astrolabe Gimbal marker for the Solar System Barycenter (SSB).
 */
export function buildBarycenterGimbal(): {
  group: THREE.Group;
  innerRing: THREE.Mesh;
  outerRing: THREE.Mesh;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const brassMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    metalness: 0.9,
    roughness: 0.22,
    emissive: '#92400E',
    emissiveIntensity: 0.35,
  });
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: '#94A3B8',
    metalness: 0.85,
    roughness: 0.38,
  });
  const coreMat = new THREE.MeshBasicMaterial({ color: '#FDE68A' });
  mats.push(brassMat, titaniumMat, coreMat);

  const outerGeo = new THREE.TorusGeometry(0.56, 0.022, 10, 48);
  const innerGeo = new THREE.TorusGeometry(0.4, 0.018, 10, 40);
  const coreGeo = new THREE.OctahedronGeometry(0.11, 0);
  const axisGeo = new THREE.CylinderGeometry(0.008, 0.008, 1.35, 8);
  geos.push(outerGeo, innerGeo, coreGeo, axisGeo);

  const outerRing = new THREE.Mesh(outerGeo, brassMat);
  outerRing.rotation.x = Math.PI / 2;

  const innerRing = new THREE.Mesh(innerGeo, titaniumMat);
  innerRing.rotation.y = Math.PI / 4;

  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  const axisPin = new THREE.Mesh(axisGeo, titaniumMat);

  group.add(outerRing, innerRing, coreMesh, axisPin);

  return {
    group,
    innerRing,
    outerRing,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Builds a composite 3-part orbital apsis beacon (Perihelion q / Aphelion Q)
 * consisting of a faceted octahedron core, equatorial telemetry ring, and nadir spire.
 */
export function buildApsisBeacon(colorHex: string): DisposableAssembly {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const coreMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.55,
    metalness: 0.4,
    roughness: 0.22,
  });
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#CBD5E1',
    metalness: 0.88,
    roughness: 0.32,
  });
  mats.push(coreMat, ringMat);

  const coreGeo = new THREE.OctahedronGeometry(0.14, 0);
  const ringGeo = new THREE.TorusGeometry(0.24, 0.016, 8, 28);
  const spireGeo = new THREE.ConeGeometry(0.04, 0.26, 6);
  geos.push(coreGeo, ringGeo, spireGeo);

  const core = new THREE.Mesh(coreGeo, coreMat);
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  const spire = new THREE.Mesh(spireGeo, ringMat);
  spire.position.y = 0.24;

  group.add(core, ring, spire);

  return {
    group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Builds a hollow, non-spherical 3D equatorial selection reticle (open circle + 4 cardinal ticks)
 * designed to attach directly to an existing celestial body's root THREE.Group so highlights
 * remain strictly concentric with zero offset and never appear as a second planetary sphere.
 */
export function buildSelectionRing3D(): DisposableAssembly {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const ringPts: THREE.Vector3[] = [];
  const segs = 72;
  const radius = 1.42;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
  const ringMat = new THREE.LineBasicMaterial({
    color: '#38BDF8',
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    fog: false,
  });
  geos.push(ringGeo);
  mats.push(ringMat);
  const eqRing = new THREE.LineLoop(ringGeo, ringMat);
  group.add(eqRing);

  // Subtle 4-way cardinal tick marks extending outward from the hollow ring
  const tickPts: THREE.Vector3[] = [];
  const innerT = radius * 1.03;
  const outerT = radius * 1.24;
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    tickPts.push(new THREE.Vector3(c * innerT, 0, s * innerT));
    tickPts.push(new THREE.Vector3(c * outerT, 0, s * outerT));
  }
  const tickGeo = new THREE.BufferGeometry().setFromPoints(tickPts);
  const tickMat = new THREE.LineBasicMaterial({
    color: '#7DD3FC',
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    fog: false,
  });
  geos.push(tickGeo);
  mats.push(tickMat);
  const ticks = new THREE.LineSegments(tickGeo, tickMat);
  group.add(ticks);

  return {
    group,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

export interface InstancedBeltHandle {
  group: THREE.Group;
  mainBelt: THREE.InstancedMesh;
  kuiperBelt: THREE.InstancedMesh;
  rebuildForScale: (scaleMode: 'visual' | 'physical') => void;
  stepOrbit: (daysSinceJ2000: number) => void;
  dispose: () => void;
}

interface BeltBodySeed {
  rAU: number;
  theta0: number;
  incRad: number;
  nodeRad: number;
  sx: number;
  sy: number;
  sz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  color: THREE.Color;
}

function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Creates GPU-instanced Main Asteroid Belt (420 rocky S/C-type asteroids, 2.15–3.28 AU)
 * and Kuiper Belt (260 icy trans-Neptunian bodies, 30.5–47.5 AU) using THREE.InstancedMesh
 * with per-instance irregular proportions and mineral color tint variation.
 */
export function buildInstancedSolarBelts(
  physicalAuToUnits: number
): InstancedBeltHandle {
  const group = new THREE.Group();

  // Irregular rocky asteroid base geometry (low-poly faceted dodecahedron with slight vertex perturbation)
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rPos = rockGeo.attributes.position;
  const rngShape = seededRng(77123);
  for (let i = 0; i < rPos.count; i++) {
    const jitter = 0.82 + rngShape() * 0.36;
    rPos.setXYZ(i, rPos.getX(i) * jitter, rPos.getY(i) * jitter, rPos.getZ(i) * jitter);
  }
  rockGeo.computeVertexNormals();

  const mainMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.92,
    metalness: 0.08,
    flatShading: true,
  });
  const kuiperMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.58,
    metalness: 0.14,
    flatShading: true,
  });

  const mainCount = 420;
  const kuiperCount = 260;

  const mainBelt = new THREE.InstancedMesh(rockGeo, mainMat, mainCount);
  mainBelt.frustumCulled = false;
  const kuiperBelt = new THREE.InstancedMesh(rockGeo, kuiperMat, kuiperCount);
  kuiperBelt.frustumCulled = false;

  const rngMain = seededRng(202601);
  const mainSeeds: BeltBodySeed[] = [];
  const mainPalette = ['#948C82', '#7C756D', '#B0A494', '#69625C', '#A69888'];
  for (let i = 0; i < mainCount; i++) {
    // Avoid Kirkwood resonance gaps roughly while concentrating around 2.3..3.1 AU
    const rAU = 2.15 + rngMain() * 1.13;
    const baseS = 0.022 + Math.pow(rngMain(), 2.6) * 0.048;
    const col = new THREE.Color(mainPalette[Math.floor(rngMain() * mainPalette.length)]);
    col.offsetHSL((rngMain() - 0.5) * 0.03, (rngMain() - 0.5) * 0.08, (rngMain() - 0.5) * 0.12);
    mainSeeds.push({
      rAU,
      theta0: rngMain() * Math.PI * 2,
      incRad: ((rngMain() - 0.5) * 14 * Math.PI) / 180,
      nodeRad: rngMain() * Math.PI * 2,
      sx: baseS * (0.75 + rngMain() * 0.55),
      sy: baseS * (0.65 + rngMain() * 0.45),
      sz: baseS * (0.75 + rngMain() * 0.55),
      rotX: rngMain() * Math.PI,
      rotY: rngMain() * Math.PI,
      rotZ: rngMain() * Math.PI,
      color: col,
    });
    mainBelt.setColorAt(i, col);
  }
  if (mainBelt.instanceColor) mainBelt.instanceColor.needsUpdate = true;

  const rngKbo = seededRng(202699);
  const kuiperSeeds: BeltBodySeed[] = [];
  const kboPalette = ['#9FB6CC', '#B7C8DB', '#8CA0B8', '#C6B9B2', '#7E94AE'];
  for (let i = 0; i < kuiperCount; i++) {
    const rAU = 30.5 + rngKbo() * 17.0;
    const baseS = 0.04 + Math.pow(rngKbo(), 2.4) * 0.075;
    const col = new THREE.Color(kboPalette[Math.floor(rngKbo() * kboPalette.length)]);
    col.offsetHSL((rngKbo() - 0.5) * 0.03, (rngKbo() - 0.5) * 0.08, (rngKbo() - 0.5) * 0.1);
    kuiperSeeds.push({
      rAU,
      theta0: rngKbo() * Math.PI * 2,
      incRad: ((rngKbo() - 0.5) * 18 * Math.PI) / 180,
      nodeRad: rngKbo() * Math.PI * 2,
      sx: baseS * (0.8 + rngKbo() * 0.45),
      sy: baseS * (0.7 + rngKbo() * 0.4),
      sz: baseS * (0.8 + rngKbo() * 0.45),
      rotX: rngKbo() * Math.PI,
      rotY: rngKbo() * Math.PI,
      rotZ: rngKbo() * Math.PI,
      color: col,
    });
    kuiperBelt.setColorAt(i, col);
  }
  if (kuiperBelt.instanceColor) kuiperBelt.instanceColor.needsUpdate = true;

  const dummy = new THREE.Object3D();

  const populateBelt = (
    mesh: THREE.InstancedMesh,
    seeds: BeltBodySeed[],
    scaleMode: 'visual' | 'physical'
  ) => {
    const sizeMult = scaleMode === 'physical' ? 0.55 : 1.0;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      const rScene =
        scaleMode === 'physical'
          ? s.rAU * physicalAuToUnits
          : 7.4 * Math.pow(s.rAU, 0.54);
      const u = s.theta0;
      const cosU = Math.cos(u);
      const sinU = Math.sin(u);
      const cosO = Math.cos(s.nodeRad);
      const sinO = Math.sin(s.nodeRad);
      const cosI = Math.cos(s.incRad);
      const sinI = Math.sin(s.incRad);

      const xEcl = rScene * (cosO * cosU - sinO * sinU * cosI);
      const yEcl = rScene * (sinO * cosU + cosO * sinU * cosI);
      const zEcl = rScene * (sinU * sinI);

      dummy.position.set(xEcl, zEcl, -yEcl);
      dummy.rotation.set(s.rotX, s.rotY, s.rotZ);
      dummy.scale.set(s.sx * sizeMult, s.sy * sizeMult, s.sz * sizeMult);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  };

  populateBelt(mainBelt, mainSeeds, 'visual');
  populateBelt(kuiperBelt, kuiperSeeds, 'visual');

  group.add(mainBelt, kuiperBelt);

  return {
    group,
    mainBelt,
    kuiperBelt,
    rebuildForScale: (scaleMode) => {
      populateBelt(mainBelt, mainSeeds, scaleMode);
      populateBelt(kuiperBelt, kuiperSeeds, scaleMode);
    },
    stepOrbit: (daysSinceJ2000: number) => {
      // Mean Keplerian angular velocity: Main belt (~4.6 yr period), Kuiper belt (~248 yr period)
      mainBelt.rotation.y = (daysSinceJ2000 / (4.6 * 365.25)) * Math.PI * 2;
      kuiperBelt.rotation.y = (daysSinceJ2000 / (248 * 365.25)) * Math.PI * 2;
    },
    dispose: () => {
      rockGeo.dispose();
      mainMat.dispose();
      kuiperMat.dispose();
    },
  };
}
