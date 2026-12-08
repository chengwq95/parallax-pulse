import * as THREE from 'three';
import type { SunWavelengthMode } from './renderQuality';

/**
 * Physically Based Celestial GLSL Shaders
 *
 * All shaders operate strictly in Linear RGB space and finish with Three.js
 * `<tonemapping_fragment>` + `<colorspace_fragment>` so ACES Filmic tone mapping,
 * HDR bloom thresholds, and sRGB output stay scientifically calibrated.
 *
 * All vertex & fragment shaders include Three.js logarithmic depth buffer chunks
 * for jitter-free rendering across astronomical distances.
 */

const GLSL_LOGDEPTH_V_PARS = `#include <common>\n#include <logdepthbuf_pars_vertex>`;
const GLSL_LOGDEPTH_V_MAIN = `#include <logdepthbuf_vertex>`;
const GLSL_LOGDEPTH_F_PARS = `#include <common>\n#include <logdepthbuf_pars_fragment>`;
const GLSL_LOGDEPTH_F_MAIN = `#include <logdepthbuf_fragment>`;

const GLSL_COTANGENT_NORMAL = `
vec3 perturbNormalArb(vec3 surfPos, vec3 surfNorm, vec3 mapN, vec2 uv, float normalStrength) {
  vec3 q0 = dFdx(surfPos);
  vec3 q1 = dFdy(surfPos);
  vec2 st0 = dFdx(uv);
  vec2 st1 = dFdy(uv);
  float det = st0.x * st1.y - st1.x * st0.y;
  if (abs(det) < 1e-8) return surfNorm;
  float invDet = 1.0 / det;
  vec3 T = (q0 * st1.y - q1 * st0.y) * invDet;
  vec3 B = (-q0 * st1.x + q1 * st0.x) * invDet;
  float tLen = length(T);
  float bLen = length(B);
  if (tLen < 1e-6 || bLen < 1e-6) return surfNorm;
  T /= tLen;
  B /= bLen;
  vec3 nSample = mapN * 2.0 - 1.0;
  nSample.xy *= normalStrength;
  return normalize(T * nSample.x + B * nSample.y + surfNorm * nSample.z);
}
`;

const GLSL_ECLIPSE_FN = `
// Analytical ray-sphere solar eclipse umbra/penumbra factor (1.0 = unoccluded, 0.04 = deep umbra)
float computeEclipseFactor(vec3 fragPos, vec3 sunPos, vec3 casterPos, float casterRad, float activeFlag) {
  if (activeFlag < 0.5 || casterRad <= 0.0) return 1.0;
  vec3 toSun = sunPos - fragPos;
  float sunDist = length(toSun);
  if (sunDist < 1e-5) return 1.0;
  vec3 L = toSun / sunDist;
  vec3 toCaster = casterPos - fragPos;
  float proj = dot(toCaster, L);
  if (proj <= 0.0 || proj >= sunDist) return 1.0;
  vec3 closest = toCaster - L * proj;
  float perpDist = length(closest);
  // Subtle penumbra softening proportional to distance from shadow caster
  float penumbra = max(casterRad * 0.14, proj * 0.0046);
  return mix(0.03, 1.0, smoothstep(casterRad - penumbra * 0.45, casterRad + penumbra, perpDist));
}
`;

export interface PlanetShaderCommonUniforms {
  setSunPosition: (sunWorldPos: THREE.Vector3) => void;
  setLightingParams: (params: {
    nightFloor: number;
    irradiance: number;
    shadowsEnabled: boolean;
    atmoBoost?: number;
    normalStrength?: number;
    neptuneNatural?: number;
    cloudDrift?: number;
    cloudsVisible?: boolean;
  }) => void;
  setEclipseCasters?: (
    c1Pos: THREE.Vector3,
    c1Rad: number,
    c1Active: boolean,
    c2Pos?: THREE.Vector3,
    c2Rad?: number,
    c2Active?: boolean
  ) => void;
}

// =========================================================================
// 1. ROCKY / REGOLITH WORLD SHADER (Moon, Mercury, Mars, Pluto, Small Bodies)
// =========================================================================

export interface RockyWorldHandle extends PlanetShaderCommonUniforms {
  material: THREE.ShaderMaterial;
  setAlbedoMap: (tex: THREE.Texture) => void;
  setNormalMap: (tex: THREE.Texture) => void;
}

export function createRockyWorldMaterial(options: {
  albedoMap: THREE.Texture;
  normalMap?: THREE.Texture | null;
  regolithFactor: number; // 0.85 Moon/Mercury (Lommel-Seeliger), 0.32 Mars, 0.55 asteroids
  roughness: number; // 0.85 .. 0.98
  normalStrength: number;
  atmoColor?: string; // Mars thin dusty haze ONLY; undefined for airless Moon/Mercury!
  atmoStrength?: number; // 0.0 for airless worlds
  tintHex?: string;
}): RockyWorldHandle {
  // Neutral 1x1 flat normal map fallback (0.5, 0.5, 1.0)
  const flatNormalData = new Uint8Array([128, 128, 255, 255]);
  const fallbackNormal = new THREE.DataTexture(flatNormalData, 1, 1);
  fallbackNormal.colorSpace = THREE.NoColorSpace;
  fallbackNormal.needsUpdate = true;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uAlbedoMap: { value: options.albedoMap },
      uNormalMap: { value: options.normalMap ?? fallbackNormal },
      uHasNormalMap: { value: options.normalMap ? 1.0 : 0.0 },
      uNormalStrength: { value: options.normalStrength },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uTint: { value: new THREE.Color(options.tintHex ?? '#FFFFFF') },
      uRegolithFactor: { value: options.regolithFactor },
      uRoughness: { value: options.roughness },
      uNightFloor: { value: 0.004 },
      uIrradiance: { value: 1.0 },
      uAtmoColor: { value: new THREE.Color(options.atmoColor ?? '#000000') },
      uAtmoStrength: { value: options.atmoStrength ?? 0.0 },
      uAtmoBoost: { value: 1.0 },
      uShadowsEnabled: { value: 1.0 },
      uCaster1Pos: { value: new THREE.Vector3() },
      uCaster1Rad: { value: 0.0 },
      uCaster1Active: { value: 0.0 },
      uCaster2Pos: { value: new THREE.Vector3() },
      uCaster2Rad: { value: 0.0 },
      uCaster2Active: { value: 0.0 },
    },
    vertexShader: `
      ${GLSL_LOGDEPTH_V_PARS}
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        ${GLSL_LOGDEPTH_V_MAIN}
      }
    `,
    fragmentShader: `
      ${GLSL_LOGDEPTH_F_PARS}
      ${GLSL_COTANGENT_NORMAL}
      ${GLSL_ECLIPSE_FN}

      uniform sampler2D uAlbedoMap;
      uniform sampler2D uNormalMap;
      uniform float uHasNormalMap;
      uniform float uNormalStrength;
      uniform vec3 uSunPos;
      uniform vec3 uTint;
      uniform float uRegolithFactor;
      uniform float uRoughness;
      uniform float uNightFloor;
      uniform float uIrradiance;
      uniform vec3 uAtmoColor;
      uniform float uAtmoStrength;
      uniform float uAtmoBoost;
      uniform float uShadowsEnabled;
      uniform vec3 uCaster1Pos;
      uniform float uCaster1Rad;
      uniform float uCaster1Active;
      uniform vec3 uCaster2Pos;
      uniform float uCaster2Rad;
      uniform float uCaster2Active;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      // Oren-Nayar rough matte diffuse (eliminates plastic Lambertian sheen on rock/dust)
      float orenNayarDiffuse(vec3 L, vec3 V, vec3 N, float roughness) {
        float ndotl = max(dot(N, L), 0.0);
        float ndotv = max(dot(N, V), 0.0);
        float sigma2 = roughness * roughness;
        float A = 1.0 - 0.5 * (sigma2 / (sigma2 + 0.33));
        float B = 0.45 * (sigma2 / (sigma2 + 0.09));
        vec3 Lp = normalize(L - N * ndotl + vec3(1e-6));
        vec3 Vp = normalize(V - N * ndotv + vec3(1e-6));
        float gamma = max(0.0, dot(Lp, Vp));
        float sinAlpha = sqrt(max(0.0, 1.0 - min(ndotl, ndotv) * min(ndotl, ndotv)));
        float tanBeta = sqrt(max(0.0, 1.0 - max(ndotl, ndotv) * max(ndotl, ndotv))) / max(max(ndotl, ndotv), 0.05);
        return ndotl * (A + B * gamma * sinAlpha * min(tanBeta, 2.5));
      }

      void main() {
        ${GLSL_LOGDEPTH_F_MAIN}
        vec3 albedo = texture2D(uAlbedoMap, vUv).rgb * uTint;
        vec3 Ng = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPos - vWorldPos);

        vec3 N = Ng;
        if (uHasNormalMap > 0.5) {
          vec3 mapN = texture2D(uNormalMap, vUv).xyz;
          N = perturbNormalArb(vWorldPos, Ng, mapN, vUv, uNormalStrength);
        }

        // Geometric horizon self-shadowing mask so crater normals never catch light past the true terminator
        float geoDot = dot(Ng, L);
        float horizonMask = smoothstep(-0.04, 0.08, geoDot);

        float ndotl = max(dot(N, L), 0.0);
        float ndotv = max(dot(N, V), 0.02);

        // Oren-Nayar rough terrain diffuse
        float onDiff = orenNayarDiffuse(L, V, N, uRoughness);

        // Lommel-Seeliger regolith photometry (authentic flat full-moon brightness & sharp crater relief)
        float lsDiff = (ndotl / (ndotl + ndotv * 0.85 + 0.08)) * 1.48;
        // Subtle Hapke opposition backscatter surge when camera is aligned with Sun
        float phaseCos = clamp(dot(V, L), -1.0, 1.0);
        float oppSurge = 1.0 + 0.14 * uRegolithFactor * pow(max(0.0, phaseCos), 8.0);

        float diffuse = mix(onDiff, lsDiff, uRegolithFactor) * oppSurge * horizonMask;

        // Analytical solar/lunar eclipse shadowing
        float ecl = 1.0;
        if (uShadowsEnabled > 0.5) {
          ecl *= computeEclipseFactor(vWorldPos, uSunPos, uCaster1Pos, uCaster1Rad, uCaster1Active);
          ecl *= computeEclipseFactor(vWorldPos, uSunPos, uCaster2Pos, uCaster2Rad, uCaster2Active);
        }

        // Deep space solar illumination (warm-neutral 5778K solar white)
        vec3 sunColor = vec3(1.0, 0.985, 0.96) * 2.65 * uIrradiance;
        vec3 lit = albedo * sunColor * diffuse * ecl;

        // Physically calibrated night-side floor (near-zero vacuum darkness in Scientific mode)
        vec3 nightAmb = albedo * vec3(0.75, 0.82, 0.96) * uNightFloor;
        vec3 color = lit + nightAmb;

        // Thin dusty atmosphere aerial perspective (Mars ONLY; strictly 0.0 for Moon & Mercury)
        if (uAtmoStrength > 0.001) {
          float fresnel = pow(1.0 - clamp(dot(Ng, V), 0.0, 1.0), 3.0);
          float dayWrap = smoothstep(-0.18, 0.45, geoDot);
          float twilight = exp(-pow((geoDot - 0.02) / 0.14, 2.0));
          // Mars dusty salmon scatter + subtle blue Rayleigh twilight tint right at terminator
          vec3 dustScatter = uAtmoColor * fresnel * dayWrap * uAtmoStrength * uAtmoBoost * ecl;
          vec3 blueTwilight = vec3(0.45, 0.58, 0.82) * fresnel * twilight * uAtmoStrength * 0.28 * uAtmoBoost * ecl;
          color += (dustScatter + blueTwilight) * uIrradiance;
        }

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    fog: false,
  });

  // Dispose tiny 1x1 texture when material is disposed
  const origDispose = mat.dispose.bind(mat);
  mat.dispose = () => {
    fallbackNormal.dispose();
    origDispose();
  };

  return {
    material: mat,
    setAlbedoMap: (tex) => {
      mat.uniforms.uAlbedoMap.value = tex;
    },
    setNormalMap: (tex) => {
      mat.uniforms.uNormalMap.value = tex;
      mat.uniforms.uHasNormalMap.value = 1.0;
    },
    setSunPosition: (pos) => {
      mat.uniforms.uSunPos.value.copy(pos);
    },
    setLightingParams: (p) => {
      mat.uniforms.uNightFloor.value = p.nightFloor;
      mat.uniforms.uIrradiance.value = p.irradiance;
      mat.uniforms.uShadowsEnabled.value = p.shadowsEnabled ? 1.0 : 0.0;
      if (p.atmoBoost !== undefined) mat.uniforms.uAtmoBoost.value = p.atmoBoost;
      if (p.normalStrength !== undefined) mat.uniforms.uNormalStrength.value = p.normalStrength;
    },
    setEclipseCasters: (c1Pos, c1Rad, c1Active, c2Pos, c2Rad, c2Active) => {
      mat.uniforms.uCaster1Pos.value.copy(c1Pos);
      mat.uniforms.uCaster1Rad.value = c1Rad;
      mat.uniforms.uCaster1Active.value = c1Active ? 1.0 : 0.0;
      if (c2Pos) {
        mat.uniforms.uCaster2Pos.value.copy(c2Pos);
        mat.uniforms.uCaster2Rad.value = c2Rad ?? 0;
        mat.uniforms.uCaster2Active.value = c2Active ? 1.0 : 0.0;
      }
    },
  };
}

// =========================================================================
// 2. MULTI-LAYER EARTH SURFACE & CLOUD DECK SHADERS
// =========================================================================

export interface EarthSurfaceHandle extends PlanetShaderCommonUniforms {
  material: THREE.ShaderMaterial;
  setDayMap: (tex: THREE.Texture) => void;
  setNormalMap: (tex: THREE.Texture) => void;
  setSpecularMap: (tex: THREE.Texture) => void;
  setCloudMap: (tex: THREE.Texture) => void;
  setNightMap: (tex: THREE.Texture) => void;
}

export function createEarthSurfaceMaterial(maps: {
  dayMap: THREE.Texture;
  normalMap: THREE.Texture;
  specularMap: THREE.Texture;
  cloudMap: THREE.Texture;
  nightMap: THREE.Texture;
}): EarthSurfaceHandle {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uDayMap: { value: maps.dayMap },
      uNormalMap: { value: maps.normalMap },
      uSpecularMap: { value: maps.specularMap },
      uCloudMap: { value: maps.cloudMap },
      uNightMap: { value: maps.nightMap },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uCloudOffset: { value: 0.0 },
      uCloudsVisible: { value: 1.0 },
      uNormalStrength: { value: 1.35 },
      uNightFloor: { value: 0.004 },
      uIrradiance: { value: 1.0 },
      uAtmoBoost: { value: 1.0 },
      uShadowsEnabled: { value: 1.0 },
      uMoonPos: { value: new THREE.Vector3() },
      uMoonRad: { value: 0.0 },
      uMoonActive: { value: 0.0 },
    },
    vertexShader: `
      ${GLSL_LOGDEPTH_V_PARS}
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        ${GLSL_LOGDEPTH_V_MAIN}
      }
    `,
    fragmentShader: `
      ${GLSL_LOGDEPTH_F_PARS}
      ${GLSL_COTANGENT_NORMAL}
      ${GLSL_ECLIPSE_FN}

      uniform sampler2D uDayMap;
      uniform sampler2D uNormalMap;
      uniform sampler2D uSpecularMap;
      uniform sampler2D uCloudMap;
      uniform sampler2D uNightMap;
      uniform vec3 uSunPos;
      uniform float uCloudOffset;
      uniform float uCloudsVisible;
      uniform float uNormalStrength;
      uniform float uNightFloor;
      uniform float uIrradiance;
      uniform float uAtmoBoost;
      uniform float uShadowsEnabled;
      uniform vec3 uMoonPos;
      uniform float uMoonRad;
      uniform float uMoonActive;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        ${GLSL_LOGDEPTH_F_MAIN}
        vec3 Ng = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPos - vWorldPos);

        vec3 dayAlbedo = texture2D(uDayMap, vUv).rgb;
        float oceanMask = texture2D(uSpecularMap, vUv).r;
        // Apply tangent-space terrain normals strictly on land (keep oceans smooth liquid mirror)
        vec3 mapN = texture2D(uNormalMap, vUv).xyz;
        vec3 terrainN = perturbNormalArb(vWorldPos, Ng, mapN, vUv, uNormalStrength * (1.0 - oceanMask * 0.92));
        vec3 N = normalize(mix(terrainN, Ng, oceanMask * 0.85));

        float geoDot = dot(Ng, L);
        float ndotl = max(dot(N, L), 0.0);
        float ndotv = max(dot(Ng, V), 0.0);

        // Solar eclipse umbra cast by the Moon onto Earth's surface
        float eclipse = 1.0;
        if (uShadowsEnabled > 0.5) {
          eclipse = computeEclipseFactor(vWorldPos, uSunPos, uMoonPos, uMoonRad, uMoonActive);
        }

        // Subtle cloud shadow projected onto ocean/land slightly shifted opposite Sun
        float cloudShadow = 1.0;
        if (uCloudsVisible > 0.5 && uShadowsEnabled > 0.5) {
          vec2 cloudUv = vec2(fract(vUv.x + uCloudOffset - 0.0028), vUv.y);
          float cDensity = texture2D(uCloudMap, cloudUv).r;
          cloudShadow = 1.0 - smoothstep(0.18, 0.85, cDensity) * 0.42;
        }

        // Terminator sunset warm scattering curve (authentic Rayleigh atmospheric path absorption)
        float twilightBand = exp(-pow((geoDot - 0.04) / 0.16, 2.0));
        vec3 sunTint = mix(vec3(1.0, 0.985, 0.955), vec3(1.0, 0.52, 0.24), twilightBand * 0.52);

        // Diffuse lighting (matte continents, slightly deeper ocean water scatter)
        float horizonWrap = smoothstep(-0.06, 0.08, geoDot);
        vec3 diffuse = dayAlbedo * sunTint * ndotl * horizonWrap * cloudShadow * eclipse * 2.55 * uIrradiance;

        // Physically calibrated ocean solar sunglint (GGX-like broad + tight water sparkle + Schlick Fresnel)
        vec3 H = normalize(L + V);
        float ndoth = max(dot(Ng, H), 0.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, H), 0.0, 1.0), 5.0);
        float specTight = pow(ndoth, 110.0) * 1.65;
        float specBroad = pow(ndoth, 22.0) * 0.28;
        vec3 oceanGlint = sunTint * (specTight + specBroad) * (0.28 + 0.72 * fresnel) * oceanMask * smoothstep(0.0, 0.22, geoDot) * cloudShadow * eclipse * uIrradiance;

        // Aerial Rayleigh blue perspective over sunlit limb (Earth seen through atmosphere from orbit)
        float limb = pow(1.0 - ndotv, 2.75);
        float dayLimb = smoothstep(-0.14, 0.52, geoDot);
        vec3 aerialBlue = vec3(0.22, 0.52, 0.98) * limb * dayLimb * 0.48 * uAtmoBoost * eclipse * uIrradiance;
        vec3 sunsetRim = vec3(0.96, 0.38, 0.14) * pow(1.0 - ndotv, 2.0) * twilightBand * 0.34 * uAtmoBoost * eclipse * uIrradiance;

        // NASA VIIRS Black Marble Night-Side City Lights (strictly on the dark hemisphere)
        float nightMask = smoothstep(0.04, -0.22, geoDot);
        vec3 rawLights = texture2D(uNightMap, vUv).rgb;
        // Soften city lights slightly beneath thick cloud decks for orbital authenticity
        float cloudVeil = 1.0;
        if (uCloudsVisible > 0.5) {
          vec2 cUvHere = vec2(fract(vUv.x + uCloudOffset), vUv.y);
          cloudVeil = 1.0 - smoothstep(0.25, 0.92, texture2D(uCloudMap, cUvHere).r) * 0.55;
        }
        vec3 cityLights = rawLights * vec3(1.08, 0.88, 0.62) * nightMask * cloudVeil * 1.45;

        vec3 nightAmb = dayAlbedo * vec3(0.45, 0.58, 0.85) * uNightFloor;
        vec3 color = diffuse + oceanGlint + aerialBlue + sunsetRim + cityLights + nightAmb;

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    fog: false,
  });

  return {
    material: mat,
    setDayMap: (t) => { mat.uniforms.uDayMap.value = t; },
    setNormalMap: (t) => { mat.uniforms.uNormalMap.value = t; },
    setSpecularMap: (t) => { mat.uniforms.uSpecularMap.value = t; },
    setCloudMap: (t) => { mat.uniforms.uCloudMap.value = t; },
    setNightMap: (t) => { mat.uniforms.uNightMap.value = t; },
    setSunPosition: (pos) => { mat.uniforms.uSunPos.value.copy(pos); },
    setLightingParams: (p) => {
      mat.uniforms.uNightFloor.value = p.nightFloor;
      mat.uniforms.uIrradiance.value = p.irradiance;
      mat.uniforms.uShadowsEnabled.value = p.shadowsEnabled ? 1.0 : 0.0;
      if (p.atmoBoost !== undefined) mat.uniforms.uAtmoBoost.value = p.atmoBoost;
      if (p.normalStrength !== undefined) mat.uniforms.uNormalStrength.value = p.normalStrength;
      if (p.cloudDrift !== undefined) mat.uniforms.uCloudOffset.value = p.cloudDrift;
      if (p.cloudsVisible !== undefined) mat.uniforms.uCloudsVisible.value = p.cloudsVisible ? 1.0 : 0.0;
    },
    setEclipseCasters: (c1Pos, c1Rad, c1Active) => {
      mat.uniforms.uMoonPos.value.copy(c1Pos);
      mat.uniforms.uMoonRad.value = c1Rad;
      mat.uniforms.uMoonActive.value = c1Active ? 1.0 : 0.0;
    },
  };
}

export interface EarthCloudsHandle {
  material: THREE.ShaderMaterial;
  setCloudMap: (tex: THREE.Texture) => void;
  setSunPosition: (sunPos: THREE.Vector3) => void;
  setParams: (nightFloor: number, irradiance: number, cloudOffset: number) => void;
}

export function createEarthCloudsMaterial(cloudMap: THREE.Texture): EarthCloudsHandle {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uCloudMap: { value: cloudMap },
      uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      uCloudOffset: { value: 0.0 },
      uNightFloor: { value: 0.004 },
      uIrradiance: { value: 1.0 },
    },
    vertexShader: `
      ${GLSL_LOGDEPTH_V_PARS}
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        ${GLSL_LOGDEPTH_V_MAIN}
      }
    `,
    fragmentShader: `
      ${GLSL_LOGDEPTH_F_PARS}
      uniform sampler2D uCloudMap;
      uniform vec3 uSunPos;
      uniform float uCloudOffset;
      uniform float uNightFloor;
      uniform float uIrradiance;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        ${GLSL_LOGDEPTH_F_MAIN}
        vec2 uv = vec2(fract(vUv.x + uCloudOffset), vUv.y);
        vec4 cTex = texture2D(uCloudMap, uv);
        // Support both RGBA alpha cloud maps (fallback) and luminance JPEG cloud maps (NASA Visible Earth 2K)
        float lum = dot(cTex.rgb, vec3(0.299, 0.587, 0.114));
        float density = smoothstep(0.08, 0.88, lum * cTex.a);
        if (density < 0.015) discard;

        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunPos - vWorldPos);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndotl = dot(N, L);

        // Soft cloud forward/multiple scattering across the twilight terminator
        float cloudLight = smoothstep(-0.12, 0.65, ndotl);
        float twilight = exp(-pow((ndotl - 0.01) / 0.14, 2.0));
        float forwardScatter = pow(max(0.0, dot(V, -L)), 5.0) * twilight * 0.35;

        vec3 dayCol = vec3(0.97, 0.985, 1.0) * 2.25 * uIrradiance;
        vec3 sunsetCol = vec3(1.0, 0.56, 0.30) * 1.45 * uIrradiance;
        vec3 col = mix(dayCol, sunsetCol, twilight * 0.55) * (cloudLight + forwardScatter);
        col += vec3(0.18, 0.24, 0.36) * uNightFloor * 0.6;

        // Keep night-side clouds softly opaque only on sunlit side so city lights shine through gaps cleanly
        float alpha = density * mix(0.24, 0.92, smoothstep(-0.18, 0.15, ndotl));
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
  });

  return {
    material: mat,
    setCloudMap: (t) => { mat.uniforms.uCloudMap.value = t; },
    setSunPosition: (pos) => { mat.uniforms.uSunPos.value.copy(pos); },
    setParams: (nightFloor, irradiance, cloudOffset) => {
      mat.uniforms.uNightFloor.value = nightFloor;
      mat.uniforms.uIrradiance.value = irradiance;
      mat.uniforms.uCloudOffset.value = cloudOffset;
    },
  };
}

// =========================================================================
// 3. GAS GIANT & VENUS CLOUD DECK SHADER (Minnaert + Ring Shadows + Moon Eclipses)
// =========================================================================

export interface GasGiantHandle extends PlanetShaderCommonUniforms {
  material: THREE.ShaderMaterial;
  setAlbedoMap: (tex: THREE.Texture) => void;
  setAltRadarMap?: (tex: THREE.Texture) => void;
  setRadarMode?: (enabled: boolean) => void;
  setRingShadowMap?: (tex: THREE.Texture) => void;
  updateRingPlane?: (planetPos: THREE.Vector3, ringNormal: THREE.Vector3, planetRadius: number) => void;
}

export function createGasGiantMaterial(options: {
  albedoMap: THREE.Texture;
  altRadarMap?: THREE.Texture | null;
  ringMap?: THREE.Texture | null;
  ringInnerRatio?: number;
  ringOuterRatio?: number;
  minnaertK: number; // ~0.72-0.84 for thick cloud scattering
  limbHazeColor: string;
  limbHazeStrength: number;
  isNeptune?: boolean;
  isJupiter?: boolean;
  isVenus?: boolean;
}): GasGiantHandle {
  const emptyTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  emptyTex.needsUpdate = true;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uAlbedoMap: { value: options.albedoMap },
      uRadarMap: { value: options.altRadarMap ?? options.albedoMap },
      uRadarMode: { value: 0.0 },
      uRingMap: { value: options.ringMap ?? emptyTex },
      uHasRings: { value: options.ringMap ? 1.0 : 0.0 },
      uRingInner: { value: options.ringInnerRatio ?? 1.25 },
      uRingOuter: { value: options.ringOuterRatio ?? 2.3 },
      uPlanetPos: { value: new THREE.Vector3() },
      uRingNormal: { value: new THREE.Vector3(0, 1, 0) },
      uPlanetRadius: { value: 0.55 },
      uSunPos: { value: new THREE.Vector3() },
      uMinnaertK: { value: options.minnaertK },
      uLimbColor: { value: new THREE.Color(options.limbHazeColor) },
      uLimbStrength: { value: options.limbHazeStrength },
      uAtmoBoost: { value: 1.0 },
      uNightFloor: { value: 0.004 },
      uIrradiance: { value: 1.0 },
      uShadowsEnabled: { value: 1.0 },
      uIsNeptune: { value: options.isNeptune ? 1.0 : 0.0 },
      uNeptuneNatural: { value: 1.0 },
      uIsJupiter: { value: options.isJupiter ? 1.0 : 0.0 },
      uIsVenus: { value: options.isVenus ? 1.0 : 0.0 },
      uCloudDrift: { value: 0.0 },
      uCaster1Pos: { value: new THREE.Vector3() },
      uCaster1Rad: { value: 0.0 },
      uCaster1Active: { value: 0.0 },
      uCaster2Pos: { value: new THREE.Vector3() },
      uCaster2Rad: { value: 0.0 },
      uCaster2Active: { value: 0.0 },
    },
    vertexShader: `
      ${GLSL_LOGDEPTH_V_PARS}
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
        ${GLSL_LOGDEPTH_V_MAIN}
      }
    `,
    fragmentShader: `
      ${GLSL_LOGDEPTH_F_PARS}
      ${GLSL_ECLIPSE_FN}

      uniform sampler2D uAlbedoMap;
      uniform sampler2D uRadarMap;
      uniform float uRadarMode;
      uniform sampler2D uRingMap;
      uniform float uHasRings;
      uniform float uRingInner;
      uniform float uRingOuter;
      uniform vec3 uPlanetPos;
      uniform vec3 uRingNormal;
      uniform float uPlanetRadius;
      uniform vec3 uSunPos;
      uniform float uMinnaertK;
      uniform vec3 uLimbColor;
      uniform float uLimbStrength;
      uniform float uAtmoBoost;
      uniform float uNightFloor;
      uniform float uIrradiance;
      uniform float uShadowsEnabled;
      uniform float uIsNeptune;
      uniform float uNeptuneNatural;
      uniform float uIsJupiter;
      uniform float uIsVenus;
      uniform float uCloudDrift;
      uniform vec3 uCaster1Pos;
      uniform float uCaster1Rad;
      uniform float uCaster1Active;
      uniform vec3 uCaster2Pos;
      uniform float uCaster2Rad;
      uniform float uCaster2Active;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        ${GLSL_LOGDEPTH_F_MAIN}
        vec2 uv = vUv;

        // Subtle simulated differential zonal jet-stream flow (Jupiter bands / Venus super-rotation)
        if (uIsJupiter > 0.5 && abs(uCloudDrift) > 0.00001) {
          float latBand = sin(vUv.y * 28.0) * 0.5 + cos(vUv.y * 13.0) * 0.5;
          uv.x = fract(vUv.x + uCloudDrift * latBand * 0.06);
        } else if (uIsVenus > 0.5 && uRadarMode < 0.5 && abs(uCloudDrift) > 0.00001) {
          float eqJet = sin(vUv.y * 3.14159);
          uv.x = fract(vUv.x - uCloudDrift * (0.25 + 0.75 * eqJet) * 0.08);
        }

        vec3 albedo = texture2D(uAlbedoMap, uv).rgb;

        // Venus Magellan SAR Radar mode (strictly labelled non-visible-light surface exploration)
        if (uIsVenus > 0.5 && uRadarMode > 0.5) {
          vec3 radarRaw = texture2D(uRadarMap, vUv).rgb;
          albedo = mix(albedo, radarRaw * vec3(1.08, 0.88, 0.64), uRadarMode);
        }

        // Neptune Irwin et al. (2024, MNRAS) natural pale greenish-blue calibration
        if (uIsNeptune > 0.5 && uNeptuneNatural > 0.01) {
          float lum = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
          // Gently desaturate overstated Voyager stretch & shift blue toward true pale cyan-blue
          vec3 naturalBase = vec3(
            mix(albedo.r, lum * 0.72 + 0.14, 0.62),
            mix(albedo.g, lum * 0.96 + 0.18, 0.55),
            mix(albedo.b, lum * 1.08 + 0.20, 0.45)
          );
          albedo = mix(albedo, naturalBase * 1.18, uNeptuneNatural);
        }

        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunPos - vWorldPos);

        float ndotlRaw = dot(N, L);
        float ndotl = max(ndotlRaw, 0.0);
        float ndotv = max(dot(N, V), 0.04);

        // Minnaert limb-darkened cloud scattering (authentic gas-giant/thick-cloud photometry)
        float minnaert = pow(max(ndotl, 0.0001), uMinnaertK) * pow(ndotv, uMinnaertK - 1.0);
        // Clamp extreme grazing boost & smoothly roll off across terminator
        float cloudDiff = min(minnaert, 1.35) * smoothstep(-0.04, 0.08, ndotlRaw);
        if (uIsVenus > 0.5 && uRadarMode > 0.5) {
          // Radar backscatter responds more uniformly across terrain slopes
          cloudDiff = mix(cloudDiff, 0.35 + 0.65 * ndotl, uRadarMode);
        }

        // Analytical Saturn / Uranus Ring Shadow cast directly onto the planet's cloud tops!
        float ringShadow = 1.0;
        if (uHasRings > 0.5 && uShadowsEnabled > 0.5 && ndotlRaw > -0.02) {
          vec3 rN = normalize(uRingNormal);
          float denom = dot(L, rN);
          if (abs(denom) > 1e-4) {
            float t = dot(uPlanetPos - vWorldPos, rN) / denom;
            if (t > 0.0) {
              vec3 hitPt = vWorldPos + L * t;
              float rRatio = length(hitPt - uPlanetPos) / max(uPlanetRadius, 1e-6);
              if (rRatio >= uRingInner && rRatio <= uRingOuter) {
                float uRing = (rRatio - uRingInner) / max(1e-4, uRingOuter - uRingInner);
                float ringAlpha = texture2D(uRingMap, vec2(uRing, 0.5)).a;
                // Thick B-ring casts deep shadow; Cassini Division lets a bright stripe of sunlight through!
                ringShadow = 1.0 - clamp(ringAlpha * 0.92, 0.0, 0.88);
              }
            }
          }
        }

        // Galilean moon eclipses on Jupiter (Io / Europa transit shadows)
        float moonShadow = 1.0;
        if (uShadowsEnabled > 0.5) {
          moonShadow *= computeEclipseFactor(vWorldPos, uSunPos, uCaster1Pos, uCaster1Rad, uCaster1Active);
          moonShadow *= computeEclipseFactor(vWorldPos, uSunPos, uCaster2Pos, uCaster2Rad, uCaster2Active);
        }

        vec3 sunColor = vec3(1.0, 0.985, 0.955) * 2.5 * uIrradiance;
        vec3 lit = albedo * sunColor * cloudDiff * ringShadow * moonShadow;

        // Subtle atmospheric limb haze on sunlit side
        float limb = pow(1.0 - ndotv, 3.2);
        float dayWrap = smoothstep(-0.16, 0.45, ndotlRaw);
        vec3 limbHaze = uLimbColor * limb * dayWrap * uLimbStrength * uAtmoBoost * ringShadow * moonShadow * uIrradiance;
        if (uIsVenus > 0.5 && uRadarMode > 0.5) {
          limbHaze *= (1.0 - uRadarMode * 0.85);
        }

        vec3 nightAmb = albedo * vec3(0.65, 0.72, 0.88) * uNightFloor;
        vec3 color = lit + limbHaze + nightAmb;

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    fog: false,
  });

  const origDispose = mat.dispose.bind(mat);
  mat.dispose = () => {
    emptyTex.dispose();
    origDispose();
  };

  return {
    material: mat,
    setAlbedoMap: (t) => { mat.uniforms.uAlbedoMap.value = t; },
    setAltRadarMap: (t) => { mat.uniforms.uRadarMap.value = t; },
    setRadarMode: (enabled) => { mat.uniforms.uRadarMode.value = enabled ? 1.0 : 0.0; },
    setRingShadowMap: (t) => {
      mat.uniforms.uRingMap.value = t;
      mat.uniforms.uHasRings.value = 1.0;
    },
    updateRingPlane: (planetPos, ringNormal, planetRadius) => {
      mat.uniforms.uPlanetPos.value.copy(planetPos);
      mat.uniforms.uRingNormal.value.copy(ringNormal);
      mat.uniforms.uPlanetRadius.value = planetRadius;
    },
    setSunPosition: (pos) => { mat.uniforms.uSunPos.value.copy(pos); },
    setLightingParams: (p) => {
      mat.uniforms.uNightFloor.value = p.nightFloor;
      mat.uniforms.uIrradiance.value = p.irradiance;
      mat.uniforms.uShadowsEnabled.value = p.shadowsEnabled ? 1.0 : 0.0;
      if (p.atmoBoost !== undefined) mat.uniforms.uAtmoBoost.value = p.atmoBoost;
      if (p.neptuneNatural !== undefined) mat.uniforms.uNeptuneNatural.value = p.neptuneNatural;
      if (p.cloudDrift !== undefined) mat.uniforms.uCloudDrift.value = p.cloudDrift;
    },
    setEclipseCasters: (c1Pos, c1Rad, c1Active, c2Pos, c2Rad, c2Active) => {
      mat.uniforms.uCaster1Pos.value.copy(c1Pos);
      mat.uniforms.uCaster1Rad.value = c1Rad;
      mat.uniforms.uCaster1Active.value = c1Active ? 1.0 : 0.0;
      if (c2Pos) {
        mat.uniforms.uCaster2Pos.value.copy(c2Pos);
        mat.uniforms.uCaster2Rad.value = c2Rad ?? 0;
        mat.uniforms.uCaster2Active.value = c2Active ? 1.0 : 0.0;
      }
    },
  };
}

// =========================================================================
// 4. PHYSICAL VOLUMETRIC RAYLEIGH + MIE ATMOSPHERE SHELL (BackSide Ray March)
// =========================================================================

export interface PhysicalAtmosphereHandle {
  material: THREE.ShaderMaterial;
  updateUniforms: (
    sunWorldPos: THREE.Vector3,
    planetWorldPos: THREE.Vector3,
    planetRadius: number,
    outerRadius: number,
    atmoBoost: number,
    irradiance: number,
    highQuality: boolean
  ) => void;
}

export interface AtmosphereScatteringSpec {
  rayleighColor: string; // Primary short-wavelength Rayleigh color
  sunsetColor: string; // Reddened long-path terminator color
  mieColor: string; // Forward-scatter solar halo tint
  density: number; // Optical thickness multiplier
  scaleHeightFrac: number; // Scale height relative to shell thickness (0.18..0.38)
  mieG: number; // Henyey-Greenstein asymmetry (0.65..0.86)
  outerScale: number; // Outer atmosphere radius ratio (e.g. 1.036 Earth, 1.024 Mars)
}

export const PHYSICAL_ATMOSPHERE_SPECS: Record<string, AtmosphereScatteringSpec> = {
  earth: {
    rayleighColor: '#3B8CFF',
    sunsetColor: '#FF6B2B',
    mieColor: '#FFE8C8',
    density: 1.25,
    scaleHeightFrac: 0.25,
    mieG: 0.78,
    outerScale: 1.038,
  },
  venus: {
    rayleighColor: '#F3D496',
    sunsetColor: '#E5944E',
    mieColor: '#FFF0CC',
    density: 1.15,
    scaleHeightFrac: 0.34,
    mieG: 0.72,
    outerScale: 1.032,
  },
  mars: {
    rayleighColor: '#D97B4E',
    sunsetColor: '#6E8CC2', // Authentic Martian blue-tinted twilight!
    mieColor: '#F2B184',
    density: 0.62,
    scaleHeightFrac: 0.28,
    mieG: 0.74,
    outerScale: 1.024,
  },
  jupiter: {
    rayleighColor: '#D8BE9B',
    sunsetColor: '#C48A5E',
    mieColor: '#F8E7CE',
    density: 0.44,
    scaleHeightFrac: 0.26,
    mieG: 0.68,
    outerScale: 1.022,
  },
  saturn: {
    rayleighColor: '#E3D0A0',
    sunsetColor: '#C69D63',
    mieColor: '#FAF0D4',
    density: 0.44,
    scaleHeightFrac: 0.26,
    mieG: 0.68,
    outerScale: 1.022,
  },
  uranus: {
    rayleighColor: '#7FD8E4',
    sunsetColor: '#4BA4BD',
    mieColor: '#D0F5FA',
    density: 0.68,
    scaleHeightFrac: 0.3,
    mieG: 0.68,
    outerScale: 1.026,
  },
  neptune: {
    rayleighColor: '#6EB8E6',
    sunsetColor: '#3C7EC4',
    mieColor: '#CCE8FF',
    density: 0.72,
    scaleHeightFrac: 0.3,
    mieG: 0.7,
    outerScale: 1.028,
  },
  titan: {
    rayleighColor: '#E69A42',
    sunsetColor: '#B85A1E',
    mieColor: '#FFD699',
    density: 1.15,
    scaleHeightFrac: 0.38,
    mieG: 0.76,
    outerScale: 1.055,
  },
};

/**
 * Analytical volumetric Rayleigh + Mie atmospheric scattering shell rendered on BackSide.
 * Integrates optical depth through exponential density scale height along the view ray,
 * producing authentic horizon limb glow, sunlit forward-scatter Mie halo, and sunset reddening
 * while keeping the night side naturally dark.
 */
export function createPhysicalAtmosphereMaterial(spec: AtmosphereScatteringSpec): PhysicalAtmosphereHandle {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSunPos: { value: new THREE.Vector3() },
      uPlanetPos: { value: new THREE.Vector3() },
      uPlanetRadius: { value: 0.27 },
      uOuterRadius: { value: 0.28 },
      uRayleighColor: { value: new THREE.Color(spec.rayleighColor) },
      uSunsetColor: { value: new THREE.Color(spec.sunsetColor) },
      uMieColor: { value: new THREE.Color(spec.mieColor) },
      uDensity: { value: spec.density },
      uScaleHeightFrac: { value: spec.scaleHeightFrac },
      uMieG: { value: spec.mieG },
      uAtmoBoost: { value: 1.0 },
      uIrradiance: { value: 1.0 },
      uHighQuality: { value: 1.0 },
    },
    vertexShader: `
      ${GLSL_LOGDEPTH_V_PARS}
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        ${GLSL_LOGDEPTH_V_MAIN}
      }
    `,
    fragmentShader: `
      ${GLSL_LOGDEPTH_F_PARS}
      uniform vec3 uSunPos;
      uniform vec3 uPlanetPos;
      uniform float uPlanetRadius;
      uniform float uOuterRadius;
      uniform vec3 uRayleighColor;
      uniform vec3 uSunsetColor;
      uniform vec3 uMieColor;
      uniform float uDensity;
      uniform float uScaleHeightFrac;
      uniform float uMieG;
      uniform float uAtmoBoost;
      uniform float uIrradiance;
      uniform float uHighQuality;

      varying vec3 vWorldPos;

      vec2 raySphereIntersect(vec3 ro, vec3 rd, float r) {
        float b = dot(ro, rd);
        float c = dot(ro, ro) - r * r;
        float h = b * b - c;
        if (h < 0.0) return vec2(-1.0);
        h = sqrt(h);
        return vec2(-b - h, -b + h);
      }

      void main() {
        ${GLSL_LOGDEPTH_F_MAIN}
        vec3 ro = cameraPosition - uPlanetPos;
        vec3 rd = normalize(vWorldPos - cameraPosition);
        vec3 L = normalize(uSunPos - uPlanetPos);

        vec2 outerHit = raySphereIntersect(ro, rd, uOuterRadius);
        if (outerHit.y < 0.0) discard;

        float tStart = max(0.0, outerHit.x);
        float tEnd = outerHit.y;

        // Stop ray if it hits the solid planet body
        vec2 innerHit = raySphereIntersect(ro, rd, uPlanetRadius * 0.996);
        bool hitsPlanet = innerHit.x > 0.0;
        if (hitsPlanet) {
          tEnd = min(tEnd, innerHit.x);
        }
        float segLen = tEnd - tStart;
        if (segLen <= 0.0) discard;

        float thickness = max(uOuterRadius - uPlanetRadius, 1e-6);
        float scaleH = thickness * uScaleHeightFrac;

        // Henyey-Greenstein Mie forward scattering & Rayleigh phase
        float cosTheta = dot(rd, L);
        float rayleighPhase = 0.75 * (1.0 + cosTheta * cosTheta);
        float g = uMieG;
        float g2 = g * g;
        float miePhase = (1.0 - g2) / (4.0 * 3.14159 * pow(max(0.05, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
        miePhase = min(miePhase, 3.8);

        // Optical depth integration (6 steps in Physical mode, 3 steps in Standard mode)
        const int MAX_STEPS = 6;
        int steps = uHighQuality > 0.5 ? 6 : 3;
        float stepLen = segLen / float(steps);

        vec3 accumRayleigh = vec3(0.0);
        vec3 accumMie = vec3(0.0);
        float optDepthView = 0.0;

        for (int i = 0; i < MAX_STEPS; i++) {
          if (i >= steps) break;
          float t = tStart + (float(i) + 0.5) * stepLen;
          vec3 samplePos = ro + rd * t;
          float alt = max(0.0, length(samplePos) - uPlanetRadius);
          float localDens = exp(-alt / scaleH);
          float segOpt = localDens * (stepLen / thickness);
          optDepthView += segOpt;

          // Solar illumination & sunset reddening along the terminator
          vec3 up = normalize(samplePos);
          float sunElev = dot(up, L);
          float dayFactor = smoothstep(-0.24, 0.32, sunElev);
          float sunsetFactor = exp(-pow((sunElev + 0.02) / 0.22, 2.0));

          // Transmittance along view path
          float viewTrans = exp(-optDepthView * 1.15);
          vec3 scatterTint = mix(uRayleighColor, uSunsetColor, sunsetFactor * 0.72);
          accumRayleigh += scatterTint * segOpt * dayFactor * viewTrans;
          accumMie += uMieColor * segOpt * dayFactor * viewTrans * (0.45 + 0.55 * sunsetFactor);
        }

        // Smooth edge feather at outer atmosphere rim so there is zero hard silhouette ring
        vec3 midPos = ro + rd * (tStart + segLen * 0.5);
        float edgeNorm = clamp((length(midPos) - uPlanetRadius) / thickness, 0.0, 1.0);
        float outerFeather = hitsPlanet ? 1.0 : smoothstep(1.0, 0.08, edgeNorm);

        vec3 totalScatter =
          (accumRayleigh * rayleighPhase * 0.95 + accumMie * miePhase * 0.28) *
          uDensity * uAtmoBoost * outerFeather * uIrradiance;

        float alpha = clamp(length(totalScatter) * 1.1, 0.0, 0.95);
        if (alpha < 0.002) discard;

        gl_FragColor = vec4(totalScatter, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
  });

  return {
    material: mat,
    updateUniforms: (sunWorldPos, planetWorldPos, planetRadius, outerRadius, atmoBoost, irradiance, highQuality) => {
      mat.uniforms.uSunPos.value.copy(sunWorldPos);
      mat.uniforms.uPlanetPos.value.copy(planetWorldPos);
      mat.uniforms.uPlanetRadius.value = planetRadius;
      mat.uniforms.uOuterRadius.value = outerRadius;
      mat.uniforms.uAtmoBoost.value = atmoBoost;
      mat.uniforms.uIrradiance.value = irradiance;
      mat.uniforms.uHighQuality.value = highQuality ? 1.0 : 0.0;
    },
  };
}

// =========================================================================
// 5. PHYSICALLY BASED SATURN & URANUS RING SHADER (Forward/Backscatter + Oblate Umbra)
// =========================================================================

export interface PhysicalRingHandle {
  material: THREE.ShaderMaterial;
  setRingMap: (tex: THREE.Texture) => void;
  updateUniforms: (params: {
    sunWorldPos: THREE.Vector3;
    planetWorldPos: THREE.Vector3;
    ringNormal: THREE.Vector3;
    planetRadius: number;
    nightFloor: number;
    irradiance: number;
    shadowsEnabled: boolean;
  }) => void;
}

export function createPhysicalRingMaterial(options: {
  ringMap: THREE.Texture;
  baseOpacity: number;
  oblateness: number; // 0.902 Saturn, 0.977 Uranus
  isSaturn: boolean;
}): PhysicalRingHandle {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uRingMap: { value: options.ringMap },
      uSunPos: { value: new THREE.Vector3() },
      uPlanetPos: { value: new THREE.Vector3() },
      uRingNormal: { value: new THREE.Vector3(0, 1, 0) },
      uPlanetRadius: { value: 0.55 },
      uOblateness: { value: options.oblateness },
      uOpacity: { value: options.baseOpacity },
      uNightFloor: { value: 0.004 },
      uIrradiance: { value: 1.0 },
      uShadowsEnabled: { value: 1.0 },
      uIsSaturn: { value: options.isSaturn ? 1.0 : 0.0 },
    },
    vertexShader: `
      ${GLSL_LOGDEPTH_V_PARS}
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
        ${GLSL_LOGDEPTH_V_MAIN}
      }
    `,
    fragmentShader: `
      ${GLSL_LOGDEPTH_F_PARS}
      uniform sampler2D uRingMap;
      uniform vec3 uSunPos;
      uniform vec3 uPlanetPos;
      uniform vec3 uRingNormal;
      uniform float uPlanetRadius;
      uniform float uOblateness;
      uniform float uOpacity;
      uniform float uNightFloor;
      uniform float uIrradiance;
      uniform float uShadowsEnabled;
      uniform float uIsSaturn;

      varying vec2 vUv;
      varying vec3 vWorldPos;

      void main() {
        ${GLSL_LOGDEPTH_F_MAIN}
        vec4 texel = texture2D(uRingMap, vUv);
        if (texel.a < 0.015) discard;

        // Fine procedural micro-ringlet modulation (adds crisp close-up Cassini ringlets without replacing real divisions)
        float microRinglets = 1.0;
        if (uIsSaturn > 0.5) {
          float u = vUv.x;
          microRinglets = 0.92 + 0.08 * sin(u * 620.0) * cos(u * 215.0 + 1.2);
        }

        vec3 toSun = normalize(uSunPos - vWorldPos);
        vec3 toCam = normalize(cameraPosition - vWorldPos);
        vec3 rN = normalize(uRingNormal);

        // Exact analytical oblate-spheroid planet shadow on the rings
        float shadow = 1.0;
        if (uShadowsEnabled > 0.5) {
          vec3 rel = vWorldPos - uPlanetPos;
          float along = dot(rel, toSun);
          if (along < 0.0) {
            vec3 perp = rel - toSun * along;
            // Account for polar flattening along ring normal
            float yComp = dot(perp, rN);
            vec3 eqComp = perp - rN * yComp;
            float scaledDist = length(eqComp + rN * (yComp / max(0.5, uOblateness)));
            float pen = uPlanetRadius * 0.035;
            shadow = mix(0.012, 1.0, smoothstep(uPlanetRadius - pen, uPlanetRadius + pen, scaledDist));
          }
        }

        // Phase angle scattering: icy particles show opposition surge (backscatter) AND backlit Mie forward scatter
        float cosPhase = dot(toCam, toSun);
        float backscatter = 1.0 + 0.34 * pow(max(0.0, cosPhase), 6.0);
        // Backlit translucent icy scatter when camera looks toward the Sun through the rings
        float forwardScatter = pow(max(0.0, -cosPhase), 4.0) * (1.0 - texel.a * 0.55) * 0.85;

        // Check if camera and Sun are on the same side of the ring plane (lit side vs unlit translucent side)
        float sunSide = dot(rN, toSun);
        float camSide = dot(rN, toCam);
        float sameSide = sunSide * camSide >= 0.0 ? 1.0 : 0.42;
        float solarIncidence = 0.42 + 0.58 * clamp(abs(sunSide) * 2.2, 0.0, 1.0);

        vec3 sunColor = vec3(1.0, 0.98, 0.94) * 2.15 * uIrradiance;
        vec3 lit = texel.rgb * microRinglets * sunColor * solarIncidence * sameSide * (backscatter + forwardScatter) * shadow;
        vec3 nightAmb = texel.rgb * uNightFloor * 0.85;

        vec3 col = lit + nightAmb;
        gl_FragColor = vec4(col, clamp(texel.a * uOpacity, 0.0, 0.98));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    fog: false,
  });

  return {
    material: mat,
    setRingMap: (tex) => {
      mat.uniforms.uRingMap.value = tex;
    },
    updateUniforms: (p) => {
      mat.uniforms.uSunPos.value.copy(p.sunWorldPos);
      mat.uniforms.uPlanetPos.value.copy(p.planetWorldPos);
      mat.uniforms.uRingNormal.value.copy(p.ringNormal);
      mat.uniforms.uPlanetRadius.value = p.planetRadius;
      mat.uniforms.uNightFloor.value = p.nightFloor;
      mat.uniforms.uIrradiance.value = p.irradiance;
      mat.uniforms.uShadowsEnabled.value = p.shadowsEnabled ? 1.0 : 0.0;
    },
  };
}

// =========================================================================
// 6. MULTI-WAVELENGTH SCIENTIFIC SUN PHOTOSPHERE / CHROMOSPHERE / EUV SHADER
// =========================================================================

export interface MultiWavelengthSunHandle {
  material: THREE.ShaderMaterial;
  setTexture: (tex: THREE.Texture) => void;
  setWavelengthMode: (mode: SunWavelengthMode) => void;
  setTime: (elapsedSec: number) => void;
}

const WAVELENGTH_INDEX: Record<SunWavelengthMode, number> = {
  photosphere: 0,
  halpha: 1,
  euv304: 2,
  euv171: 3,
};

export function createMultiWavelengthSunMaterial(sunTex: THREE.Texture): MultiWavelengthSunHandle {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: sunTex },
      uTime: { value: 0 },
      uMode: { value: 0 },
    },
    vertexShader: `
      ${GLSL_LOGDEPTH_V_PARS}
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vObjPos;
      void main() {
        vUv = uv;
        vObjPos = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
        ${GLSL_LOGDEPTH_V_MAIN}
      }
    `,
    fragmentShader: `
      ${GLSL_LOGDEPTH_F_PARS}
      uniform sampler2D uMap;
      uniform float uTime;
      uniform float uMode;

      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vObjPos;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      float fbm3(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise3(p);
          p = p * 2.04 + vec3(0.13, 0.27, 0.19);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        ${GLSL_LOGDEPTH_F_MAIN}
        vec3 baseTex = texture2D(uMap, vUv).rgb;
        float mu = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
        float oneMinusMu = 1.0 - mu;

        // Animated 3D convection granulation cells (seamless on sphere)
        float t = uTime * 0.06;
        float gran = fbm3(vObjPos * 26.0 + vec3(t, -t * 0.7, t * 0.5));
        float superGran = fbm3(vObjPos * 7.5 + vec3(-t * 0.25, t * 0.2, 0.0));
        float activeRegion = fbm3(vObjPos * 5.2 + vec3(1.4, -0.8, 0.6));
        float activeBelt = exp(-pow((abs(vObjPos.y) - 0.28) / 0.18, 2.0));

        vec3 col = vec3(1.0);

        if (uMode < 0.5) {
          // 0: VISIBLE PHOTOSPHERE (5500 Å) — authentic Eddington limb darkening + subtle sunspot umbrae
          float limb = 1.0 - 0.52 * oneMinusMu - 0.16 * oneMinusMu * oneMinusMu;
          float spotMask = smoothstep(0.76, 0.86, activeRegion * activeBelt);
          float granulation = 0.88 + 0.24 * gran;
          vec3 limbTint = mix(vec3(1.0, 0.48, 0.14), vec3(1.04, 1.0, 0.94), pow(mu, 0.52));
          // HDR > 1.0 peak so selective bloom triggers softly only on the Sun
          col = baseTex * granulation * limb * limbTint * (1.0 - spotMask * 0.68) * 1.95;
        } else if (uMode < 1.5) {
          // 1: CHROMOSPHERE H-ALPHA (6563 Å) — deep crimson chromospheric network, plage, dark filaments
          float filament = smoothstep(0.68, 0.76, fbm3(vObjPos * 10.0 + vec3(3.1, 1.2, -0.9)));
          float plage = smoothstep(0.62, 0.82, activeRegion * activeBelt);
          float limbBright = 0.62 + 0.38 * mu + 0.25 * pow(oneMinusMu, 2.5);
          vec3 baseH = mix(vec3(0.42, 0.04, 0.01), vec3(1.0, 0.24, 0.05), gran * 0.65 + superGran * 0.35);
          baseH = mix(baseH, vec3(1.35, 0.78, 0.32), plage * 0.85);
          baseH *= (1.0 - filament * 0.55);
          col = baseH * limbBright * 1.85;
        } else if (uMode < 2.5) {
          // 2: EUV 304 Å He II (SDO/AIA Transition Region False-Colour)
          float network = pow(gran * 0.5 + superGran * 0.5, 1.35);
          float loops = smoothstep(0.55, 0.82, activeRegion * activeBelt);
          float limbBright = 0.72 + 0.58 * pow(oneMinusMu, 1.9);
          vec3 c304 = mix(vec3(0.22, 0.02, 0.0), vec3(1.15, 0.34, 0.04), network);
          c304 += vec3(1.4, 0.92, 0.36) * loops * 0.95;
          col = c304 * limbBright * 1.75;
        } else {
          // 3: EUV 171 Å Fe IX (SDO/AIA Quiet Corona Magnetic Loops False-Colour)
          float striations = fbm3(vObjPos * vec3(16.0, 6.0, 16.0) + vec3(t * 0.4));
          float activeLoop = smoothstep(0.54, 0.82, activeRegion * activeBelt);
          float limbBright = 0.68 + 0.72 * pow(oneMinusMu, 1.7);
          vec3 c171 = mix(vec3(0.18, 0.07, 0.01), vec3(1.12, 0.72, 0.16), striations * 0.7 + gran * 0.3);
          c171 += vec3(1.5, 1.32, 0.72) * activeLoop * 0.92;
          col = c171 * limbBright * 1.7;
        }

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    fog: false,
  });

  return {
    material: mat,
    setTexture: (tex) => { mat.uniforms.uMap.value = tex; },
    setWavelengthMode: (mode) => { mat.uniforms.uMode.value = WAVELENGTH_INDEX[mode]; },
    setTime: (elapsedSec) => { mat.uniforms.uTime.value = elapsedSec; },
  };
}
