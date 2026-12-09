import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CheckCircle2, Crosshair, ShieldCheck, X } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Lang } from '../lib/i18n';
import {
  IRREGULAR_BODY_SPECS,
  PLANETARY_OBLATENESS,
  createIrregularBodyGeometry,
} from '../lib/irregularShapes3D';
import {
  AU_KM,
  NATURAL_MOONS,
  SOLAR_SYSTEM_BODIES,
  type CatalogIntegrityReport,
  type OrbitalElementSet,
  type Vec3AU,
  auditSolarSystemCatalog,
  computeBodyOrbitalState,
  computeMoonOffsetEclipticAU,
  getApsidesEclipticAU,
  getEphemerisSourceLabel,
  getSunBarycentricStateAU,
  sampleMoonOrbitOffsetEclipticAU,
  sampleOrbitalTrajectoryAU,
} from '../lib/orbitalMechanics';
import { ProgressivePlanetaryAssetManager } from '../lib/planetaryAssets';
import {
  type EarthCloudsHandle,
  type EarthSurfaceHandle,
  type GasGiantHandle,
  type MultiWavelengthSunHandle,
  PHYSICAL_ATMOSPHERE_SPECS,
  type PhysicalAtmosphereHandle,
  type PhysicalRingHandle,
  type RockyWorldHandle,
  createEarthCloudsMaterial,
  createEarthSurfaceMaterial,
  createGasGiantMaterial,
  createMultiWavelengthSunMaterial,
  createPhysicalAtmosphereMaterial,
  createPhysicalRingMaterial,
  createRockyWorldMaterial,
} from '../lib/planetaryShaders';
import {
  DISPLAY_MODE_PROFILES,
  type RenderQualitySettings,
  createInitialQualitySettings,
  getSphereSegmentsForDetail,
  solarBodyUsesReticle,
  solarBodyUsesSelectionRing,
} from '../lib/renderQuality';
import {
  buildApsisBeacon,
  buildBarycenterGimbal,
  buildDeepSpaceObservatoryProbe,
  buildInstancedSolarBelts,
  buildSelectionRing3D,
  buildSolarCoronaDetails,
} from '../lib/solarModels3D';
import { createSolarTextureAtlas } from '../lib/solarTextures';

export type SolarScaleMode = 'visual' | 'physical';
export type SolarFrameMode = 'heliocentric' | 'barycentric' | 'geocentric';
export type SolarCameraMode = 'perspective' | 'topdown';

export interface Solar3DLayerOptions {
  orbits: boolean;
  moons: boolean;
  smallBodies: boolean;
  axes: boolean;
  labels: boolean;
}

export type DiagnosticClassification =
  | 'star'
  | 'planet'
  | 'dwarf'
  | 'moon'
  | 'asteroid'
  | 'comet'
  | 'interstellar'
  | 'spacecraft'
  | 'reference';

export interface DiagnosticObjectRecord {
  id: string;
  nameEn: string;
  nameZh: string;
  classification: DiagnosticClassification;
  parentId: string | null;
  diameterKm: number;
  calcCoordsAU: Vec3AU;
  renderedPos: { x: number; y: number; z: number };
  renderedRadiusUnits: number;
  apparentDiameterPx: number;
  activeMeshCount: number;
  visible: boolean;
  dataSource: string;
  scaleNote: string;
}

export interface SceneDiagnosticReport {
  timestampIso: string;
  scaleMode: SolarScaleMode;
  frameMode: SolarFrameMode;
  unitConversion: string;
  catalogAudit: CatalogIntegrityReport;
  registeredCount: number;
  duplicateSceneIds: string[];
  activeMeshTotal: number;
  objects: DiagnosticObjectRecord[];
}

export interface CameraBookmarkState {
  pos: [number, number, number];
  target: [number, number, number];
}

export type SolarCameraBookmark = CameraBookmarkState;

export interface SolarSystem3DHandle {
  focusBody: (bodyId: string) => void;
  resetView: () => void;
  zoomToFit: () => void;
  captureCameraBookmark: () => CameraBookmarkState | null;
  applyCameraBookmark: (bm: CameraBookmarkState) => void;
  setCameraPose: (pos: [number, number, number], target: [number, number, number]) => void;
  captureSnapshotDataUrl: () => string | null;
}

interface SolarSystem3DViewportProps {
  obsDateMsRef: React.MutableRefObject<number>;
  selectedObjectId: string;
  scaleMode: SolarScaleMode;
  frameMode: SolarFrameMode;
  cameraMode: SolarCameraMode;
  layers: Solar3DLayerOptions;
  lang: Lang;
  autopilot?: boolean;
  qualitySettings?: RenderQualitySettings;
  diagnosticMode?: boolean;
  onCloseDiagnostics?: () => void;
  onSelectObject: (id: string) => void;
  onLiveBaryStats?: (stats: { sunOffsetKm: number; sunOffsetSolarRadii: number }) => void;
  onActiveAssetStatus?: (status: { bodyId: string; resLabel: string; hdLoaded: boolean }) => void;
}

// =========================================================================
// COORDINATE & SCALE MAPPERS (Zero-GC scratch vectors)
// =========================================================================

const PHYSICAL_AU_TO_UNITS = 12.0; // Exact linear unit scale: 1 AU = 12.0 scene units in True 1:1 Physical Scale
const SUN_EARTH_L2_OFFSET_KM = 1_500_000;
const SUN_EARTH_L2_OFFSET_AU = SUN_EARTH_L2_OFFSET_KM / AU_KM; // ~0.010027 AU anti-solar from Earth
// JWST does not sit at L2 but loops around it. NASA describes the halo orbit
// as roughly 832,000 x 250,000 km, taking about six months per loop. It is
// drawn as an ellipse of that size, perpendicular to the Sun-Earth line, with
// the long axis in the ecliptic.
const JWST_HALO_SEMI_AXIS_IN_PLANE_KM = 832_000 / 2;
const JWST_HALO_SEMI_AXIS_OUT_OF_PLANE_KM = 250_000 / 2;
const JWST_HALO_PERIOD_DAYS = 180;
// In Visual Scale the L2 distance is enlarged so the craft clears Earth's
// enlarged globe; the halo is scaled by the same factor.
const VISUAL_L2_OFFSET_UNITS = 1.08;
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vRingNormal = new THREE.Vector3();
const _vSunPos = new THREE.Vector3();
const _vEarthPos = new THREE.Vector3();
const _vProj = new THREE.Vector3();
const _vSunWorld = new THREE.Vector3();
const _vL2Dir = new THREE.Vector3();
const _vL2Lateral = new THREE.Vector3();
const _vEclipticNorth = new THREE.Vector3(0, 1, 0);
const _ndcVec2 = new THREE.Vector2();
const _upY = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();
const _zeroVec = new THREE.Vector3(0, 0, 0);

const D2R = Math.PI / 180;
const DEFAULT_QUALITY_SETTINGS = createInitialQualitySettings(false);

/**
 * Convert J2000 Ecliptic (x_ecl, y_ecl, z_ecl) in AU into Three.js right-handed
 * scene coordinates where +Y is Ecliptic North (+z_ecl) and prograde orbits run CCW from +Y.
 *
 * In 'physical' mode, uses exact 1:1 linear scaling (1 AU = 12.0 scene units) with zero fudging.
 * In 'visual' mode, applies a smooth monotonic radial compression r_vis = 7.4 * r^0.54
 * along the exact 3D direction vector. This preserves the plane and the directions to the
 * apsides, while changing the outline of the conic.
 */
function eclipticAUToScene(ecl: Vec3AU, scaleMode: SolarScaleMode, out: THREE.Vector3): THREE.Vector3 {
  const rx = ecl.x;
  const ry = ecl.z; // Ecliptic North -> +Y
  const rz = -ecl.y; // Right-handed prograde CCW from +Y

  if (scaleMode === 'physical') {
    return out.set(rx * PHYSICAL_AU_TO_UNITS, ry * PHYSICAL_AU_TO_UNITS, rz * PHYSICAL_AU_TO_UNITS);
  }

  const r = Math.hypot(rx, ry, rz);
  if (r < 1e-8) return out.set(0, 0, 0);
  const rVis = 7.4 * Math.pow(r, 0.54);
  const s = rVis / r;
  return out.set(rx * s, ry * s, rz * s);
}

/**
 * True 1:1 physical radius (exact km-to-AU-to-scene conversion with ZERO artificial floor clamp)
 * vs Enhanced Visual Scale radius for clear multi-planet overview.
 */
function bodyRadiusSceneUnits(body: OrbitalElementSet, scaleMode: SolarScaleMode): number {
  if (scaleMode === 'physical') {
    return (body.radiusKm / AU_KM) * PHYSICAL_AU_TO_UNITS;
  }
  switch (body.id) {
    case 'sun':
      return 1.58;
    case 'jupiter':
      return 0.64;
    case 'saturn':
      return 0.55;
    case 'uranus':
      return 0.36;
    case 'neptune':
      return 0.35;
    case 'earth':
      return 0.27;
    case 'venus':
      return 0.25;
    case 'mars':
      return 0.2;
    case 'mercury':
      return 0.16;
    case 'pluto':
    case 'eris':
      return 0.13;
    case 'ceres':
    case 'vesta':
    case 'pallas':
      return 0.11;
    default:
      return 0.1;
  }
}

function moonRadiusSceneUnits(
  moon: (typeof NATURAL_MOONS)[number],
  parentDef: OrbitalElementSet,
  scaleMode: SolarScaleMode
): number {
  if (scaleMode === 'physical') {
    // Exact 1:1 physical moon radius relative to 1 AU = 12.0 scene units (no artificial enlargement)
    return (moon.radiusKm / AU_KM) * PHYSICAL_AU_TO_UNITS;
  }
  const parentRad = bodyRadiusSceneUnits(parentDef, 'visual');
  return Math.max(
    0.032,
    Math.min(
      parentRad * 0.34,
      parentRad * Math.pow(moon.radiusKm / parentDef.radiusKm, 0.55) * 0.65
    )
  );
}

function createRingGeometryWithRadialUV(
  innerR: number,
  outerR: number,
  segments = 96
): THREE.RingGeometry {
  const geo = new THREE.RingGeometry(innerR, outerR, segments, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    const u = Math.max(0, Math.min(1, (r - innerR) / Math.max(1e-6, outerR - innerR)));
    uv.setXY(i, u, 0.5);
  }
  uv.needsUpdate = true;
  return geo;
}

function createStarfieldBackground(): THREE.Points {
  const count = 2600;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);

  let seed = 42019;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const tints = [
    [0.72, 0.84, 1.0],
    [0.92, 0.95, 1.0],
    [1.0, 0.96, 0.86],
    [1.0, 0.82, 0.64],
  ];

  for (let i = 0; i < count; i++) {
    const u = rand();
    const v = rand();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const rad = 1150 + rand() * 180;
    positions[i * 3] = rad * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = rad * Math.cos(phi);
    positions[i * 3 + 2] = rad * Math.sin(phi) * Math.sin(theta);

    const tint = tints[Math.floor(rand() * tints.length)];
    const brightness = 0.35 + Math.pow(rand(), 2.1) * 0.65;
    colors[i * 3] = tint[0] * brightness;
    colors[i * 3 + 1] = tint[1] * brightness;
    colors[i * 3 + 2] = tint[2] * brightness;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.PointsMaterial({
    size: 1.55,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    fog: false,
  });

  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

interface BodyNode {
  def: OrbitalElementSet;
  root: THREE.Group; // Single unique physical root at body's 3D world position
  tiltGroup: THREE.Group; // Tilted by authentic axial obliquity
  spinMesh: THREE.Mesh; // Spins at authentic sidereal rotation rate & direction
  usesSharedPrimarySphere: boolean;
  sunHandle?: MultiWavelengthSunHandle;
  earthSurfaceHandle?: EarthSurfaceHandle;
  earthCloudsHandle?: EarthCloudsHandle;
  gasGiantHandle?: GasGiantHandle;
  rockyHandle?: RockyWorldHandle;
  atmosphereHandle?: PhysicalAtmosphereHandle;
  atmosphereMesh?: THREE.Mesh;
  atmosphereOuterRatio?: number;
  cloudsMesh?: THREE.Mesh;
  ringHandle?: PhysicalRingHandle;
  ringMesh?: THREE.Mesh;
  axisLine?: THREE.Line;
  orbitLine?: THREE.Line;
  cometIonTail?: THREE.Mesh;
  cometDustTail?: THREE.Mesh;
  cometComa?: THREE.Sprite;
  lastHelioAU: Vec3AU;
  lastHelioDistAU: number;
  lastRenderedRadius: number;
  lastApparentPx: number;
}

interface MoonNode {
  def: (typeof NATURAL_MOONS)[number];
  root: THREE.Group;
  mesh: THREE.Mesh; // Single unique physical mesh for this natural satellite
  usesSharedMoonSphere: boolean;
  rockyHandle: RockyWorldHandle;
  atmosphereHandle?: PhysicalAtmosphereHandle;
  atmosphereMesh?: THREE.Mesh;
  atmosphereOuterRatio?: number;
  orbitLine: THREE.Line;
  cachedOrbitOffsetsAU: Vec3AU[];
  cachedOrbitEpochMs: number;
  lastHelioAU: Vec3AU;
  lastRenderedRadius: number;
  lastApparentPx: number;
}

interface OverlayMarkerSpec {
  id: string;
  nameEn: string;
  nameZh: string;
  kind: 'celestial' | 'moon' | 'spacecraft' | 'reference';
  isSmall: boolean;
}

interface OverlayMarkerDomRefs {
  anchor: HTMLButtonElement | null;
  reticle: HTMLSpanElement | null;
  label: HTMLSpanElement | null;
}

interface SceneRegistryEntry {
  id: string;
  nameEn: string;
  nameZh: string;
  classification: DiagnosticClassification;
  parentId: string | null;
  diameterKm: number;
  dataSource: string;
  object3D: THREE.Object3D;
}

export const SolarSystem3DViewport = forwardRef<SolarSystem3DHandle, SolarSystem3DViewportProps>(
  function SolarSystem3DViewport(
    {
      obsDateMsRef,
      selectedObjectId,
      scaleMode,
      frameMode,
      cameraMode,
      layers,
      lang,
      autopilot = false,
      qualitySettings = DEFAULT_QUALITY_SETTINGS,
      diagnosticMode = false,
      onCloseDiagnostics,
      onSelectObject,
      onLiveBaryStats,
      onActiveAssetStatus,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const [contextLost, setContextLost] = useState(false);
    const [hasRendered, setHasRendered] = useState(false);
    const [diagnosticReport, setDiagnosticReport] = useState<SceneDiagnosticReport | null>(null);
    const [diagFilter, setDiagFilter] = useState<'all' | 'planets' | 'moons' | 'small' | 'non_celestial'>('all');
    const [focusedNonCatalogId, setFocusedNonCatalogId] = useState<string | null>(null);

    // Pre-computed static list of overlay markers (strictly 1 unique anchor per registered entity)
    const overlayMarkers = useMemo<OverlayMarkerSpec[]>(() => {
      const list: OverlayMarkerSpec[] = SOLAR_SYSTEM_BODIES.map((b) => ({
        id: b.id,
        nameEn: b.nameEn,
        nameZh: b.nameZh,
        kind: 'celestial',
        isSmall:
          b.kind === 'dwarf' ||
          b.kind === 'asteroid' ||
          b.kind === 'comet' ||
          b.kind === 'interstellar',
      }));
      list.push({
        id: 'moon',
        nameEn: 'Moon',
        nameZh: '月球',
        kind: 'moon',
        isSmall: true,
      });
      list.push({
        id: 'observatory',
        nameEn: 'JWST (L2)',
        nameZh: '韦布望远镜（L2）',
        kind: 'spacecraft',
        isSmall: true,
      });
      list.push({
        id: 'ssb',
        nameEn: 'SSB',
        nameZh: '质心 SSB',
        kind: 'reference',
        isSmall: true,
      });
      return list;
    }, []);

    const markerDomRefs = useRef<Record<string, OverlayMarkerDomRefs>>({});
    const getOrCreateMarkerRef = (id: string) => {
      if (!markerDomRefs.current[id]) {
        markerDomRefs.current[id] = { anchor: null, reticle: null, label: null };
      }
      return markerDomRefs.current[id];
    };

    const propsRef = useRef({
      selectedObjectId,
      scaleMode,
      frameMode,
      cameraMode,
      layers,
      lang,
      autopilot,
      qualitySettings,
      diagnosticMode,
      onSelectObject,
      onLiveBaryStats,
      onActiveAssetStatus,
    });
    propsRef.current = {
      selectedObjectId,
      scaleMode,
      frameMode,
      cameraMode,
      layers,
      lang,
      autopilot,
      qualitySettings,
      diagnosticMode,
      onSelectObject,
      onLiveBaryStats,
      onActiveAssetStatus,
    };

    const camTransitionRef = useRef<{
      active: boolean;
      target: THREE.Vector3;
      position: THREE.Vector3;
      followBodyId: string | null;
    }>({
      active: false,
      target: new THREE.Vector3(0, 0, 0),
      position: new THREE.Vector3(0, 22, 34),
      followBodyId: null,
    });

    const bodyPositionsRef = useRef<Record<string, THREE.Vector3>>({});
    const bodyRadiiRef = useRef<Record<string, number>>({});
    const sunWorldPosRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, 0));
    const rebuildOrbitsRef = useRef<((scale: SolarScaleMode, date: Date) => void) | null>(null);
    const assetManagerRef = useRef<ProgressivePlanetaryAssetManager | null>(null);
    const prevCameraModeRef = useRef<SolarCameraMode>(cameraMode);
    const prevScaleModeRef = useRef<SolarScaleMode>(scaleMode);
    const prevFrameModeRef = useRef<SolarFrameMode>(frameMode);

    // Imperative camera focus with illumination-aware spacecraft three-quarter framing
    const requestedFocusRef = useRef<string | null>(null);
    const triggerFocusBody = (bodyId: string) => {
      const pos = bodyPositionsRef.current[bodyId];
      if (!pos) return;
      const tr = camTransitionRef.current;
      const isPhysical = propsRef.current.scaleMode === 'physical';
      const isSurfaceMode = propsRef.current.qualitySettings.displayMode === 'surface';

      if (bodyId === 'observatory') {
        setFocusedNonCatalogId('observatory');
        const dist = isPhysical ? 0.024 : 1.05;
        tr.target.copy(pos);
        if (propsRef.current.cameraMode === 'topdown') {
          tr.position.set(pos.x, pos.y + dist * 2.1, pos.z + 0.001);
        } else {
          tr.position.set(pos.x + dist * 0.78, pos.y + dist * 0.46, pos.z + dist * 0.84);
        }
        tr.followBodyId = 'observatory';
        tr.active = true;
        return;
      }

      if (bodyId === 'ssb') {
        setFocusedNonCatalogId('ssb');
        const dist = isPhysical ? 0.45 : 3.2;
        tr.target.copy(pos);
        tr.position.set(pos.x + dist * 0.65, pos.y + dist * 0.55, pos.z + dist * 0.75);
        tr.followBodyId = 'ssb';
        tr.active = true;
        return;
      }

      setFocusedNonCatalogId(null);

      // Immediately request 4K/8K HD texture upgrade if quality permits
      if (
        assetManagerRef.current &&
        (propsRef.current.qualitySettings.textureQuality === '4k_hd' || isSurfaceMode)
      ) {
        assetManagerRef.current.requestHdUpgrade(bodyId);
      }

      const def = SOLAR_SYSTEM_BODIES.find((b) => b.id === bodyId);
      const moonDef = def ? undefined : NATURAL_MOONS.find((m) => m.id === bodyId);
      if (!def && !moonDef) return;

      let r = bodyRadiiRef.current[bodyId] ?? 0.001;
      if (def) {
        r = bodyRadiusSceneUnits(def, propsRef.current.scaleMode);
      } else if (moonDef) {
        const parentDef = SOLAR_SYSTEM_BODIES.find((b) => b.id === moonDef.parentId);
        if (parentDef) {
          r = moonRadiusSceneUnits(moonDef, parentDef, propsRef.current.scaleMode);
        }
      }

      // Close-up orbital inspection distance (tighter in Surface Exploration mode for spacecraft-horizon drama)
      const ringMult = def?.hasRings ? (isSurfaceMode ? 4.4 : 5.6) : isSurfaceMode ? 2.45 : 3.85;
      const dist = isPhysical
        ? Math.max(r * ringMult, 0.00003)
        : Math.max(r * ringMult, def?.id === 'sun' ? (isSurfaceMode ? 5.6 : 8.5) : 0.62);

      tr.target.copy(pos);
      if (propsRef.current.cameraMode === 'topdown') {
        tr.position.set(
          pos.x,
          pos.y + Math.max(dist * 2.0, isPhysical ? r * 10 : 5),
          pos.z + Math.max(0.00001, dist * 0.002)
        );
      } else if (def?.id === 'sun') {
        tr.position.set(pos.x + dist * 0.72, pos.y + dist * 0.24, pos.z + dist * 0.68);
      } else {
        // Compute a photographic sunlit 3/4 terminator angle (~54° off the planet->Sun vector)
        const sunPos = sunWorldPosRef.current;
        const toSun = _vA.subVectors(sunPos, pos);
        if (toSun.lengthSq() < 1e-8) {
          toSun.set(1, 0, 0);
        } else {
          toSun.normalize();
        }
        const side = _vB.crossVectors(_upY, toSun);
        if (side.lengthSq() < 1e-6) side.set(0, 0, 1);
        else side.normalize();

        const elev = def?.hasRings ? 0.34 : isSurfaceMode ? 0.16 : 0.24;
        const sunWeight = isSurfaceMode ? 0.56 : 0.62;
        const sideWeight = 0.78;
        const camDir = _vC
          .set(
            toSun.x * sunWeight + side.x * sideWeight,
            elev,
            toSun.z * sunWeight + side.z * sideWeight
          )
          .normalize();
        tr.position.set(pos.x + camDir.x * dist, pos.y + camDir.y * dist, pos.z + camDir.z * dist);
      }

      tr.followBodyId = bodyId;
      tr.active = true;
    };

    const triggerResetView = () => {
      setFocusedNonCatalogId(null);
      const tr = camTransitionRef.current;
      const isPhysical = propsRef.current.scaleMode === 'physical';
      const isTop = propsRef.current.cameraMode === 'topdown';
      tr.target.set(0, 0, 0);
      tr.followBodyId = null;
      if (isTop) {
        tr.position.set(0, isPhysical ? 75 : 64, 0.01);
      } else {
        tr.position.set(0, isPhysical ? 24 : 25, isPhysical ? 34 : 38);
      }
      tr.active = true;
    };

    useImperativeHandle(ref, () => ({
      focusBody: (bodyId) => { requestedFocusRef.current = bodyId; },
      resetView: triggerResetView,
      zoomToFit: () => {
        const activeId = propsRef.current.selectedObjectId || 'sun';
        if (activeId && bodyPositionsRef.current[activeId]) {
          triggerFocusBody(activeId);
        } else {
          triggerResetView();
        }
      },
      captureCameraBookmark: () => {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return null;
        return {
          pos: [cam.position.x, cam.position.y, cam.position.z],
          target: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
        };
      },
      applyCameraBookmark: (bm) => {
        const tr = camTransitionRef.current;
        tr.position.set(bm.pos[0], bm.pos[1], bm.pos[2]);
        tr.target.set(bm.target[0], bm.target[1], bm.target[2]);
        tr.followBodyId = null;
        tr.active = true;
      },
      setCameraPose: (pos, target) => {
        const cam = cameraRef.current;
        const ctrl = controlsRef.current;
        if (!cam || !ctrl) return;
        camTransitionRef.current.active = false;
        camTransitionRef.current.followBodyId = null;
        cam.position.set(pos[0], pos[1], pos[2]);
        ctrl.target.set(target[0], target[1], target[2]);
        ctrl.update();
      },
      captureSnapshotDataUrl: () => {
        const renderer = rendererRef.current;
        if (!renderer) return null;
        try {
          return renderer.domElement.toDataURL('image/png');
        } catch {
          return null;
        }
      },
    }));

    // React to cameraMode / scaleMode / frameMode transitions cleanly
    useEffect(() => {
      const cameraChanged = prevCameraModeRef.current !== cameraMode;
      const scaleChanged = prevScaleModeRef.current !== scaleMode;
      const frameChanged = prevFrameModeRef.current !== frameMode;

      if (cameraChanged || scaleChanged || frameChanged) {
        prevCameraModeRef.current = cameraMode;
        prevScaleModeRef.current = scaleMode;
        prevFrameModeRef.current = frameMode;

        if (scaleChanged && rebuildOrbitsRef.current) {
          rebuildOrbitsRef.current(scaleMode, new Date(obsDateMsRef.current));
        }

        const tr = camTransitionRef.current;
        if (cameraMode === 'topdown') {
          tr.target.set(0, 0, 0);
          tr.position.set(0, scaleMode === 'physical' ? 85 : 68, 0.01);
          tr.followBodyId = null;
          tr.active = true;
        } else if (frameMode === 'geocentric') {
          tr.target.set(0, 0, 0);
          tr.position.set(0, scaleMode === 'physical' ? 14 : 18, scaleMode === 'physical' ? 22 : 28);
          tr.followBodyId = null;
          tr.active = true;
        } else if (frameMode === 'barycentric') {
          tr.target.set(0, 0, 0);
          tr.position.set(0, scaleMode === 'physical' ? 2.2 : 14, scaleMode === 'physical' ? 3.8 : 22);
          tr.followBodyId = null;
          tr.active = true;
        } else {
          triggerResetView();
        }
      }
    }, [cameraMode, scaleMode, frameMode, obsDateMsRef]);

    // Main Three.js WebGL lifecycle
    useEffect(() => {
      const container = containerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const catalogAudit = auditSolarSystemCatalog();
      const sceneRegistry = new Map<string, SceneRegistryEntry>();
      const duplicateSceneIds: string[] = [];

      const registerSceneObject = (entry: SceneRegistryEntry) => {
        if (sceneRegistry.has(entry.id)) {
          duplicateSceneIds.push(entry.id);
          return false;
        }
        entry.object3D.name = `celestial:${entry.id}`;
        entry.object3D.userData.bodyId = entry.id;
        entry.object3D.userData.classification = entry.classification;
        sceneRegistry.set(entry.id, entry);
        return true;
      };

      const isSoftwareGl = (() => {
        try {
          const gl = document.createElement('canvas').getContext('webgl2');
          if (!gl) return true;
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
          const gpu = String(gl.getParameter(param));
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          return /SwiftShader|llvmpipe|softpipe|Software|Basic Render|WARP/i.test(gpu);
        } catch {
          return false;
        }
      })();

      const initQ = propsRef.current.qualitySettings;
      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isSoftwareGl && initQ.antialiasing,
        alpha: false,
        powerPreference: 'high-performance',
        logarithmicDepthBuffer: true, // Rock-solid depth precision from 1:1 moons to outer planets
        preserveDrawingBuffer: true,
      });
      rendererRef.current = renderer;
      const initialDpr = isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio || 1, initQ.resolutionScale);
      renderer.setPixelRatio(initialDpr);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = initQ.exposure;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.shadowMap.enabled = false; // Analytical eclipse/ring shadows replace noisy shadow maps

      const scene = new THREE.Scene();
      // Deep space vacuum — ZERO distance fog (removes artificial outer-planet dimming!)
      scene.background = new THREE.Color('#020409');

      // Only the spacecraft and SSB gimbal need a reflection environment.
      let envRT: THREE.WebGLRenderTarget | null = null;
      scene.environmentIntensity = 0.22;

      const width = Math.max(1, container.clientWidth);
      const height = Math.max(1, container.clientHeight);
      renderer.setSize(width, height, false);

      const camera = new THREE.PerspectiveCamera(44, width / height, 0.0005, 5000);
      camera.position.set(0, 24, 36);
      cameraRef.current = camera;

      // Selective HDR Post-Processing Composer (hardware GPUs only; threshold > 1.0 blooms ONLY the Sun)
      let composer: EffectComposer | null = null;
      let bloomPass: UnrealBloomPass | null = null;
      if (!isSoftwareGl) {
        const hdrRT = new THREE.WebGLRenderTarget(
          Math.max(1, Math.floor(width * initialDpr)),
          Math.max(1, Math.floor(height * initialDpr)),
          { type: THREE.HalfFloatType }
        );
        composer = new EffectComposer(renderer, hdrRT);
        composer.addPass(new RenderPass(scene, camera));
        bloomPass = new UnrealBloomPass(
          new THREE.Vector2(width, height),
          DISPLAY_MODE_PROFILES[initQ.displayMode].bloomStrength,
          0.38,
          DISPLAY_MODE_PROFILES[initQ.displayMode].bloomThreshold
        );
        composer.addPass(bloomPass);
        composer.addPass(new OutputPass());
      }

      const controls = new OrbitControls(camera, canvas);
      controlsRef.current = controls;
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.065;
      controls.minDistance = 0.0002;
      controls.maxDistance = 1200;
      controls.zoomSpeed = 1.15;
      controls.rotateSpeed = 0.72;
      controls.panSpeed = 0.85;

      const onControlStart = () => {
        camTransitionRef.current.active = false;
      };
      controls.addEventListener('start', onControlStart);

      const onContextLost = (e: Event) => {
        e.preventDefault();
        setContextLost(true);
      };
      const onContextRestored = () => {
        setContextLost(false);
      };
      canvas.addEventListener('webglcontextlost', onContextLost, false);
      canvas.addEventListener('webglcontextrestored', onContextRestored, false);

      // Minimal fill light strictly for metallic spacecraft probe & instanced belts (no contradictory directional rim!)
      const spacecraftFill = new THREE.HemisphereLight('#9CC4FF', '#090D18', 0.14);
      scene.add(spacecraftFill);

      // Primary heliocentric PointLight at the Sun for spacecraft & asteroid belt illumination
      const sunLight = new THREE.PointLight('#FFF7E8', 3.4, 0, 0);
      scene.add(sunLight);

      const starfield = createStarfieldBackground();
      scene.add(starfield);

      // Ecliptic reference plane & Vernal Equinox (♈ 0°) vector group
      const axesGroup = new THREE.Group();
      scene.add(axesGroup);

      const eclGridGroup = new THREE.Group();
      axesGroup.add(eclGridGroup);

      const equinoxMat = new THREE.LineBasicMaterial({
        color: '#0A84FF',
        transparent: true,
        opacity: 0.45,
      });
      const eqLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(38, 0, 0),
      ]);
      axesGroup.add(new THREE.Line(eqLineGeo, equinoxMat));

      const northMat = new THREE.LineBasicMaterial({
        color: '#94A3B8',
        transparent: true,
        opacity: 0.28,
      });
      const northGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, -10, 0),
        new THREE.Vector3(0, 14, 0),
      ]);
      axesGroup.add(new THREE.Line(northGeo, northMat));

      // Composite 4-Part Solar System Barycenter (SSB) Astrolabe Gimbal + Sun-SSB Offset Line
      const ssbGroup = new THREE.Group();
      const ssbGimbal = buildBarycenterGimbal();
      ssbGroup.add(ssbGimbal.group);
      const ssbVecGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, 0),
      ]);
      const ssbVecLine = new THREE.Line(
        ssbVecGeo,
        new THREE.LineBasicMaterial({ color: '#FBBF24', transparent: true, opacity: 0.85 })
      );
      ssbGroup.add(ssbVecLine);
      scene.add(ssbGroup);
      bodyPositionsRef.current.ssb = new THREE.Vector3();
      registerSceneObject({
        id: 'ssb',
        nameEn: 'Solar System Barycenter (SSB)',
        nameZh: '太阳系质心 (SSB)',
        classification: 'reference',
        parentId: null,
        diameterKm: 0,
        dataSource: 'VSOP87 / JPL DE405 Barycentric Frame',
        object3D: ssbGroup,
      });

      // Composite 3-Part Perihelion (q) & Aphelion (Q) Telemetry Beacons
      const apsidesGroup = new THREE.Group();
      const periBeacon = buildApsisBeacon('#0A84FF');
      const aphBeacon = buildApsisBeacon('#F59E0B');
      const periMesh = periBeacon.group;
      const aphMesh = aphBeacon.group;
      const apsisLineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(),
      ]);
      const apsisLine = new THREE.Line(
        apsisLineGeo,
        new THREE.LineBasicMaterial({ color: '#64748B', transparent: true, opacity: 0.35 })
      );
      apsidesGroup.add(periMesh, aphMesh, apsisLine);
      apsidesGroup.visible = false;
      scene.add(apsidesGroup);

      // Composite 9-Part Procedural Deep Space Observatory Probe (Sun-Earth L2)
      const observatoryAssembly = buildDeepSpaceObservatoryProbe();
      const observatoryRoot = observatoryAssembly.group;
      scene.add(observatoryRoot);
      bodyPositionsRef.current.observatory = new THREE.Vector3();
      registerSceneObject({
        id: 'observatory',
        nameEn: 'L2 Deep Space Observatory',
        nameZh: 'L2 深空望远镜探测器',
        classification: 'spacecraft',
        parentId: 'earth',
        diameterKm: 0.021,
        dataSource: 'Sun-Earth L2 Point (+1.5M km anti-solar)',
        object3D: observatoryRoot,
      });

      const selectionRing3D = buildSelectionRing3D();
      selectionRing3D.group.visible = false;
      let currentSelectionParent: THREE.Object3D | null = null;

      const solarBelts = buildInstancedSolarBelts(PHYSICAL_AU_TO_UNITS);
      scene.add(solarBelts.group);

      // Procedural atlas used while the local surface maps load.
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const atlas = createSolarTextureAtlas(maxAniso);

      // Dynamic LOD sphere geometries
      const initSegs = getSphereSegmentsForDetail(initQ.geometryDetail);
      let currentDetailTier = initQ.geometryDetail;
      let unitSphereGeo = new THREE.SphereGeometry(1, initSegs.primaryW, initSegs.primaryH);
      let moonSphereGeo = new THREE.SphereGeometry(1, initSegs.moonW, initSegs.moonH);
      const atmoSphereGeo = new THREE.SphereGeometry(1, 64, 44);
      const coneGeo = new THREE.ConeGeometry(0.28, 3.8, 16, 1, true);
      coneGeo.translate(0, 1.9, 0);

      const orbitGroup = new THREE.Group();
      scene.add(orbitGroup);

      let solarCoronaDetails: ReturnType<typeof buildSolarCoronaDetails> | null = null;
      let sunCoronaSprite: THREE.Sprite | null = null;
      let sunOuterHaloSprite: THREE.Sprite | null = null;

      const bodyNodes: BodyNode[] = [];
      const bodyNodeMap: Record<string, BodyNode> = {};
      const disposableGeos: THREE.BufferGeometry[] = [
        atmoSphereGeo,
        coneGeo,
        eqLineGeo,
        northGeo,
        ssbVecGeo,
        apsisLineGeo,
      ];
      const disposableMats: THREE.Material[] = [
        equinoxMat,
        northMat,
        ssbVecLine.material as THREE.Material,
        apsisLine.material as THREE.Material,
      ];

      // Flat neutral normal fallback for Earth until 2K NASA SRTM normal loads (~20ms)
      const neutralEarthNormal = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
      neutralEarthNormal.colorSpace = THREE.NoColorSpace;
      neutralEarthNormal.needsUpdate = true;

      // Build strictly ONE unique physical 3D assembly per primary body in SOLAR_SYSTEM_BODIES
      for (const def of SOLAR_SYSTEM_BODIES) {
        const root = new THREE.Group();
        const registered = registerSceneObject({
          id: def.id,
          nameEn: def.nameEn,
          nameZh: def.nameZh,
          classification: def.kind,
          parentId: def.id === 'sun' ? null : 'sun',
          diameterKm: def.radiusKm * 2,
          dataSource: getEphemerisSourceLabel(def.ephemerisSource, def.id),
          object3D: root,
        });
        if (!registered) continue;
        scene.add(root);

        const tiltGroup = new THREE.Group();
        tiltGroup.rotation.z = -def.axialTiltDeg * D2R;
        root.add(tiltGroup);

        let spinMesh: THREE.Mesh;
        let usesSharedPrimarySphere = true;
        let sunHandle: MultiWavelengthSunHandle | undefined;
        let earthSurfaceHandle: EarthSurfaceHandle | undefined;
        let earthCloudsHandle: EarthCloudsHandle | undefined;
        let gasGiantHandle: GasGiantHandle | undefined;
        let rockyHandle: RockyWorldHandle | undefined;
        let atmosphereHandle: PhysicalAtmosphereHandle | undefined;
        let atmosphereMesh: THREE.Mesh | undefined;
        let atmosphereOuterRatio: number | undefined;
        let cloudsMesh: THREE.Mesh | undefined;
        let ringHandle: PhysicalRingHandle | undefined;
        let ringMesh: THREE.Mesh | undefined;
        let cometIonTail: THREE.Mesh | undefined;
        let cometDustTail: THREE.Mesh | undefined;
        let cometComa: THREE.Sprite | undefined;

        const tex = atlas.bodies[def.id] || atlas.bodies.ceres;
        const oblateness = PLANETARY_OBLATENESS[def.id] ?? 1.0;

        if (def.id === 'sun') {
          sunHandle = createMultiWavelengthSunMaterial(tex);
          disposableMats.push(sunHandle.material);
          spinMesh = new THREE.Mesh(unitSphereGeo, sunHandle.material);
          tiltGroup.add(spinMesh);

          // Prominence loops are ONLY visible in H-alpha / EUV wavelength modes (hidden in visible photosphere!)
          solarCoronaDetails = buildSolarCoronaDetails(unitSphereGeo);
          solarCoronaDetails.prominenceGroup.visible = false;
          tiltGroup.add(solarCoronaDetails.detailsGroup);

          // Restrained physical coronal glow (no oversized cartoon glare)
          const coronaMat = new THREE.SpriteMaterial({
            map: atlas.sunCorona,
            color: '#FFE6B0',
            transparent: true,
            opacity: 0.42,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false,
          });
          const outerHaloMat = new THREE.SpriteMaterial({
            map: atlas.sunCorona,
            color: '#FFB462',
            transparent: true,
            opacity: 0.12,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            fog: false,
          });
          disposableMats.push(coronaMat, outerHaloMat);
          sunCoronaSprite = new THREE.Sprite(coronaMat);
          sunCoronaSprite.scale.set(2.9, 2.9, 1);
          sunOuterHaloSprite = new THREE.Sprite(outerHaloMat);
          sunOuterHaloSprite.scale.set(5.4, 5.4, 1);
          root.add(sunCoronaSprite, sunOuterHaloSprite);
        } else if (def.id === 'earth') {
          earthSurfaceHandle = createEarthSurfaceMaterial({
            dayMap: atlas.bodies.earth,
            normalMap: neutralEarthNormal,
            specularMap: atlas.earthRoughness,
            cloudMap: atlas.earthClouds,
            nightMap: atlas.earthNight,
          });
          disposableMats.push(earthSurfaceHandle.material);
          spinMesh = new THREE.Mesh(unitSphereGeo, earthSurfaceHandle.material);
          spinMesh.scale.set(1.0, oblateness, 1.0);
          tiltGroup.add(spinMesh);

          // Independent Earth cloud deck at authentic low tropospheric altitude (1.0068R, not floating!)
          earthCloudsHandle = createEarthCloudsMaterial(atlas.earthClouds);
          disposableMats.push(earthCloudsHandle.material);
          cloudsMesh = new THREE.Mesh(unitSphereGeo, earthCloudsHandle.material);
          cloudsMesh.scale.set(1.0068, 1.0068 * oblateness, 1.0068);
          tiltGroup.add(cloudsMesh);
        } else if (
          def.id === 'venus' ||
          def.id === 'jupiter' ||
          def.id === 'saturn' ||
          def.id === 'uranus' ||
          def.id === 'neptune'
        ) {
          const isSaturn = def.id === 'saturn';
          const isUranus = def.id === 'uranus';
          gasGiantHandle = createGasGiantMaterial({
            albedoMap: tex,
            ringMap: isSaturn ? atlas.saturnRing : isUranus ? atlas.uranusRing : null,
            ringInnerRatio: def.ringInnerRatio,
            ringOuterRatio: def.ringOuterRatio,
            minnaertK: def.id === 'venus' ? 0.72 : def.id === 'uranus' || def.id === 'neptune' ? 0.8 : 0.78,
            limbHazeColor:
              def.id === 'venus'
                ? '#F3D69A'
                : def.id === 'jupiter'
                ? '#DFC4A0'
                : def.id === 'saturn'
                ? '#E6D4A4'
                : def.id === 'uranus'
                ? '#8EE2EC'
                : '#72BEEA',
            limbHazeStrength: def.id === 'venus' ? 0.42 : def.id === 'uranus' || def.id === 'neptune' ? 0.36 : 0.24,
            isNeptune: def.id === 'neptune',
            isJupiter: def.id === 'jupiter',
            isVenus: def.id === 'venus',
          });
          disposableMats.push(gasGiantHandle.material);
          spinMesh = new THREE.Mesh(unitSphereGeo, gasGiantHandle.material);
          spinMesh.scale.set(1.0, oblateness, 1.0);
          tiltGroup.add(spinMesh);
        } else {
          // Rocky, icy, airless regolith & irregular small bodies (Mercury, Mars, Pluto, Ceres, Vesta, Pallas, Eris, Comets)
          const irregSpec = IRREGULAR_BODY_SPECS[def.id];
          let bodyGeo: THREE.BufferGeometry = unitSphereGeo;
          if (irregSpec) {
            bodyGeo = createIrregularBodyGeometry(irregSpec, 42, 30);
            disposableGeos.push(bodyGeo);
            usesSharedPrimarySphere = false;
          }

          const isMars = def.id === 'mars';
          const isMercury = def.id === 'mercury';
          rockyHandle = createRockyWorldMaterial({
            albedoMap: tex,
            normalMap: null,
            regolithFactor: isMercury ? 0.86 : isMars ? 0.28 : 0.62,
            roughness: isMars ? 0.92 : 0.96,
            normalStrength: isMercury ? 1.55 : isMars ? 1.45 : 1.15,
            atmoColor: isMars ? '#D97B4E' : undefined,
            atmoStrength: isMars ? 0.38 : 0.0, // STRICTLY ZERO for Mercury, Ceres, Vesta, Pallas, Pluto, comets!
          });
          disposableMats.push(rockyHandle.material);
          spinMesh = new THREE.Mesh(bodyGeo, rockyHandle.material);
          if (usesSharedPrimarySphere) {
            spinMesh.scale.set(1.0, oblateness, 1.0);
          }
          tiltGroup.add(spinMesh);
        }

        // Attach volumetric Rayleigh + Mie atmospheric shell ONLY to worlds with substantial atmospheres
        // (Earth, Venus, Mars, Jupiter, Saturn, Uranus, Neptune — NEVER Mercury!)
        const atmSpec = PHYSICAL_ATMOSPHERE_SPECS[def.id];
        if (atmSpec) {
          atmosphereHandle = createPhysicalAtmosphereMaterial(atmSpec);
          disposableMats.push(atmosphereHandle.material);
          atmosphereOuterRatio = atmSpec.outerScale;
          atmosphereMesh = new THREE.Mesh(atmoSphereGeo, atmosphereHandle.material);
          atmosphereMesh.scale.set(
            atmSpec.outerScale,
            atmSpec.outerScale * oblateness,
            atmSpec.outerScale
          );
          tiltGroup.add(atmosphereMesh);
        }

        // Physical Ring System (Saturn & Uranus) with Henyey-Greenstein scattering & oblate planet umbra
        if (def.hasRings && def.ringInnerRatio && def.ringOuterRatio) {
          const ringGeo = createRingGeometryWithRadialUV(
            def.ringInnerRatio,
            def.ringOuterRatio,
            initSegs.ringSegs
          );
          disposableGeos.push(ringGeo);
          ringHandle = createPhysicalRingMaterial({
            ringMap: def.id === 'saturn' ? atlas.saturnRing : atlas.uranusRing,
            baseOpacity: def.id === 'saturn' ? 0.96 : 0.56,
            oblateness,
            isSaturn: def.id === 'saturn',
          });
          disposableMats.push(ringHandle.material);
          ringMesh = new THREE.Mesh(ringGeo, ringHandle.material);
          ringMesh.rotation.x = Math.PI / 2;
          tiltGroup.add(ringMesh);
        }

        // Comet coma, ion tail & dust tail
        if (def.kind === 'comet') {
          const comaMat = new THREE.SpriteMaterial({
            map: atlas.cometComa,
            color: '#9EE7FF',
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          disposableMats.push(comaMat);
          cometComa = new THREE.Sprite(comaMat);
          cometComa.scale.set(4.0, 4.0, 1);
          root.add(cometComa);

          const ionMat = new THREE.MeshBasicMaterial({
            color: '#0A84FF',
            transparent: true,
            opacity: 0.36,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          const dustMat = new THREE.MeshBasicMaterial({
            color: '#FDE68A',
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          });
          disposableMats.push(ionMat, dustMat);
          cometIonTail = new THREE.Mesh(coneGeo, ionMat);
          cometDustTail = new THREE.Mesh(coneGeo, dustMat);
          root.add(cometIonTail, cometDustTail);
        }

        let axisLine: THREE.Line | undefined;
        if (def.id !== 'sun') {
          const axGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(0, -1.75, 0),
            new THREE.Vector3(0, 1.75, 0),
          ]);
          const axMat = new THREE.LineBasicMaterial({
            color: def.rotationPeriodHours < 0 ? '#F472B6' : '#94A3B8',
            transparent: true,
            opacity: 0.65,
          });
          disposableGeos.push(axGeo);
          disposableMats.push(axMat);
          axisLine = new THREE.Line(axGeo, axMat);
          tiltGroup.add(axisLine);
        }

        const node: BodyNode = {
          def,
          root,
          tiltGroup,
          spinMesh,
          usesSharedPrimarySphere,
          sunHandle,
          earthSurfaceHandle,
          earthCloudsHandle,
          gasGiantHandle,
          rockyHandle,
          atmosphereHandle,
          atmosphereMesh,
          atmosphereOuterRatio,
          cloudsMesh,
          ringHandle,
          ringMesh,
          axisLine,
          cometIonTail,
          cometDustTail,
          cometComa,
          lastHelioAU: { x: 0, y: 0, z: 0 },
          lastHelioDistAU: 1.0,
          lastRenderedRadius: 0,
          lastApparentPx: 0,
        };
        bodyNodes.push(node);
        bodyNodeMap[def.id] = node;
        bodyPositionsRef.current[def.id] = new THREE.Vector3();
      }

      // Build Natural Moons (strictly validated: 0 satellites for Mercury & Venus; authentic irregular shapes for Phobos/Deimos; Titan atmosphere; ZERO atmosphere on Moon!)
      const moonNodes: MoonNode[] = [];
      const moonNodeMap: Record<string, MoonNode> = {};
      const moonGroup = new THREE.Group();
      scene.add(moonGroup);

      for (const mDef of NATURAL_MOONS) {
        if (mDef.parentId === 'mercury' || mDef.parentId === 'venus') continue;
        if (!bodyNodeMap[mDef.parentId]) continue;

        const irregSpec = IRREGULAR_BODY_SPECS[mDef.id];
        let mGeo: THREE.BufferGeometry = moonSphereGeo;
        let usesSharedMoonSphere = true;
        if (irregSpec) {
          mGeo = createIrregularBodyGeometry(irregSpec, 32, 22);
          disposableGeos.push(mGeo);
          usesSharedMoonSphere = false;
        }

        const isEarthsMoon = mDef.id === 'moon';
        const isTitan = mDef.id === 'titan';
        const isIcyMoon = ['europa', 'enceladus', 'triton', 'ganymede', 'rhea', 'dione', 'tethys'].includes(mDef.id);

        const rockyHandle = createRockyWorldMaterial({
          albedoMap: isEarthsMoon ? atlas.bodies.moon : atlas.bodies.ceres,
          normalMap: null,
          regolithFactor: isEarthsMoon ? 0.88 : isTitan ? 0.15 : isIcyMoon ? 0.45 : 0.78,
          roughness: isIcyMoon ? 0.72 : 0.96,
          normalStrength: isEarthsMoon ? 1.65 : 1.0,
          tintHex: isEarthsMoon ? '#FFFFFF' : mDef.color,
          atmoColor: isTitan ? '#E69A42' : undefined,
          atmoStrength: isTitan ? 0.65 : 0.0, // Strictly ZERO atmosphere on Earth's Moon!
        });
        disposableMats.push(rockyHandle.material);

        const mRoot = new THREE.Group();
        const mesh = new THREE.Mesh(mGeo, rockyHandle.material);
        mRoot.add(mesh);

        // Titan thick golden-orange tholin atmosphere
        let atmosphereHandle: PhysicalAtmosphereHandle | undefined;
        let atmosphereMesh: THREE.Mesh | undefined;
        let atmosphereOuterRatio: number | undefined;
        if (isTitan) {
          const titanSpec = PHYSICAL_ATMOSPHERE_SPECS.titan;
          atmosphereHandle = createPhysicalAtmosphereMaterial(titanSpec);
          disposableMats.push(atmosphereHandle.material);
          atmosphereOuterRatio = titanSpec.outerScale;
          atmosphereMesh = new THREE.Mesh(atmoSphereGeo, atmosphereHandle.material);
          atmosphereMesh.scale.setScalar(titanSpec.outerScale);
          mRoot.add(atmosphereMesh);
        }

        const registered = registerSceneObject({
          id: mDef.id,
          nameEn: mDef.nameEn,
          nameZh: mDef.nameZh,
          classification: 'moon',
          parentId: mDef.parentId,
          diameterKm: mDef.radiusKm * 2,
          dataSource: getEphemerisSourceLabel(mDef.ephemerisSource, mDef.id),
          object3D: mRoot,
        });
        if (!registered) {
          rockyHandle.material.dispose();
          atmosphereHandle?.material.dispose();
          continue;
        }
        mRoot.userData.parentId = mDef.parentId;
        mesh.userData.bodyId = mDef.id;
        mesh.userData.parentId = mDef.parentId;
        moonGroup.add(mRoot);

        const loopPts = new Array<THREE.Vector3>(65).fill(new THREE.Vector3());
        const mOrbitGeo = new THREE.BufferGeometry().setFromPoints(loopPts);
        const mOrbitMat = new THREE.LineBasicMaterial({
          color: mDef.periodDays < 0 ? '#F472B6' : '#64748B',
          transparent: true,
          opacity: 0.34,
        });
        disposableGeos.push(mOrbitGeo);
        disposableMats.push(mOrbitMat);
        const orbitLine = new THREE.Line(mOrbitGeo, mOrbitMat);
        moonGroup.add(orbitLine);

        const mn: MoonNode = {
          def: mDef,
          root: mRoot,
          mesh,
          usesSharedMoonSphere,
          rockyHandle,
          atmosphereHandle,
          atmosphereMesh,
          atmosphereOuterRatio,
          orbitLine,
          cachedOrbitOffsetsAU: [],
          cachedOrbitEpochMs: Number.NaN,
          lastHelioAU: { x: 0, y: 0, z: 0 },
          lastRenderedRadius: 0,
          lastApparentPx: 0,
        };
        moonNodes.push(mn);
        moonNodeMap[mDef.id] = mn;
        bodyPositionsRef.current[mDef.id] = new THREE.Vector3();
      }

      // Initialize Progressive Authentic NASA / Spacecraft Texture Loader
      const assetManager = new ProgressivePlanetaryAssetManager(maxAniso, {
        onAlbedoLoaded: (key, tex, isHd) => {
          if (key === 'sun') {
            bodyNodeMap.sun?.sunHandle?.setTexture(tex);
            startRendering();
          } else if (key === 'earth') {
            bodyNodeMap.earth?.earthSurfaceHandle?.setDayMap(tex);
          } else if (key === 'earth_normal') {
            bodyNodeMap.earth?.earthSurfaceHandle?.setNormalMap(tex);
          } else if (key === 'earth_specular') {
            bodyNodeMap.earth?.earthSurfaceHandle?.setSpecularMap(tex);
          } else if (key === 'earth_clouds') {
            bodyNodeMap.earth?.earthSurfaceHandle?.setCloudMap(tex);
            bodyNodeMap.earth?.earthCloudsHandle?.setCloudMap(tex);
          } else if (key === 'earth_night') {
            bodyNodeMap.earth?.earthSurfaceHandle?.setNightMap(tex);
          } else if (key === 'venus_radar') {
            bodyNodeMap.venus?.gasGiantHandle?.setAltRadarMap?.(tex);
          } else if (key === 'saturn_ring') {
            bodyNodeMap.saturn?.ringHandle?.setRingMap(tex);
            bodyNodeMap.saturn?.gasGiantHandle?.setRingShadowMap?.(tex);
          } else if (key === 'moon') {
            moonNodeMap.moon?.rockyHandle.setAlbedoMap(tex);
          } else if (bodyNodeMap[key]) {
            bodyNodeMap[key].gasGiantHandle?.setAlbedoMap(tex);
            bodyNodeMap[key].rockyHandle?.setAlbedoMap(tex);
          }

          const activeId = propsRef.current.selectedObjectId;
          if (propsRef.current.onActiveAssetStatus && (key === activeId || isHd)) {
            propsRef.current.onActiveAssetStatus({
              bodyId: activeId,
              resLabel: assetManager.getActiveResolutionLabel(activeId),
              hdLoaded: assetManager.isHdLoaded(activeId),
            });
          }
        },
        onPreviewError: (key) => {
          if (key === 'sun') startRendering();
        },
        onNormalLoaded: (bodyId, normalTex) => {
          if (bodyId === 'moon') {
            moonNodeMap.moon?.rockyHandle.setNormalMap(normalTex);
          } else if (bodyNodeMap[bodyId]?.rockyHandle) {
            bodyNodeMap[bodyId].rockyHandle?.setNormalMap(normalTex);
          }
        },
      });
      assetManagerRef.current = assetManager;

      // Build / Rebuild 3D orbital trajectory curves & ecliptic scale rings
      const orbitGeosByBody: Record<string, THREE.BufferGeometry> = {};
      const orbitMatsByBody: Record<string, THREE.LineBasicMaterial> = {};
      const eclRingGeos: THREE.BufferGeometry[] = [];
      const eclRingMats: THREE.LineBasicMaterial[] = [];

      const buildOrbitsForScale = (scale: SolarScaleMode, date: Date) => {
        while (eclGridGroup.children.length > 0) {
          eclGridGroup.remove(eclGridGroup.children[0]);
        }
        eclRingGeos.forEach((g) => g.dispose());
        eclRingMats.forEach((m) => m.dispose());
        eclRingGeos.length = 0;
        eclRingMats.length = 0;

        for (const rAU of [1, 5, 10, 30]) {
          const pts: THREE.Vector3[] = [];
          const segs = 96;
          for (let i = 0; i <= segs; i++) {
            const ang = (i / segs) * Math.PI * 2;
            const v = eclipticAUToScene(
              { x: rAU * Math.cos(ang), y: rAU * Math.sin(ang), z: 0 },
              scale,
              new THREE.Vector3()
            );
            pts.push(v);
          }
          const g = new THREE.BufferGeometry().setFromPoints(pts);
          const m = new THREE.LineBasicMaterial({
            color: '#334155',
            transparent: true,
            opacity: 0.25,
          });
          eclRingGeos.push(g);
          eclRingMats.push(m);
          eclGridGroup.add(new THREE.Line(g, m));
        }

        for (const node of bodyNodes) {
          if (node.def.id === 'sun') continue;
          const samplesAU = sampleOrbitalTrajectoryAU(
            node.def,
            date,
            node.def.kind === 'comet' || node.def.kind === 'interstellar' ? 220 : 160
          );
          const pts = samplesAU.map((p) => eclipticAUToScene(p, scale, new THREE.Vector3()));

          if (node.orbitLine) {
            orbitGroup.remove(node.orbitLine);
            orbitGeosByBody[node.def.id]?.dispose();
            orbitMatsByBody[node.def.id]?.dispose();
          }

          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          orbitGeosByBody[node.def.id] = geo;
          const isSmall =
            node.def.kind === 'dwarf' ||
            node.def.kind === 'asteroid' ||
            node.def.kind === 'comet' ||
            node.def.kind === 'interstellar';

          const mat = new THREE.LineBasicMaterial({
            color: node.def.color,
            transparent: true,
            opacity: isSmall ? 0.3 : 0.42,
          });
          orbitMatsByBody[node.def.id] = mat;
          const line = new THREE.Line(geo, mat);
          orbitGroup.add(line);
          node.orbitLine = line;
        }

        for (const mn of moonNodes) {
          mn.cachedOrbitEpochMs = Number.NaN;
        }

        solarBelts.rebuildForScale(scale);
      };

      buildOrbitsForScale(propsRef.current.scaleMode, new Date(obsDateMsRef.current));
      rebuildOrbitsRef.current = buildOrbitsForScale;

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // Raycasting click-to-select any 3D planet, moon, or L2 Observatory probe
      const raycaster = new THREE.Raycaster();
      const pointerDown = { x: 0, y: 0 };
      const onPointerDown = (e: PointerEvent) => {
        pointerDown.x = e.clientX;
        pointerDown.y = e.clientY;
      };
      const onPointerUp = (e: PointerEvent) => {
        if (Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) > 5) return;
        const rect = canvas.getBoundingClientRect();
        _ndcVec2.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(_ndcVec2, camera);
        const meshes: THREE.Object3D[] = bodyNodes.filter((n) => n.root.visible).map((n) => n.spinMesh);
        for (const mn of moonNodes) {
          if (mn.root.visible) meshes.push(mn.mesh);
        }
        if (observatoryRoot.visible) meshes.push(observatoryRoot);
        const hits = raycaster.intersectObjects(meshes, true);
        if (hits.length > 0) {
          let obj: THREE.Object3D | null = hits[0].object;
          while (obj && !obj.userData.bodyId) obj = obj.parent;
          if (obj?.userData.bodyId) {
            const hitId = String(obj.userData.bodyId);
            const moonDef = NATURAL_MOONS.find((m) => m.id === hitId);
            if (hitId === 'observatory' || hitId === 'ssb') {
              triggerFocusBody(hitId);
            } else if (moonDef) {
              propsRef.current.onSelectObject(moonDef.id === 'moon' ? 'moon' : moonDef.parentId);
              triggerFocusBody(hitId);
            } else {
              propsRef.current.onSelectObject(hitId);
              triggerFocusBody(hitId);
            }
          }
        }
      };
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointerup', onPointerUp);

      const syncRendererSize = () => {
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        const q = propsRef.current.qualitySettings;
        const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, q.resolutionScale);
        renderer.setPixelRatio(dpr);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        if (composer) {
          composer.setPixelRatio(dpr);
          composer.setSize(w, h);
        }
        if (bloomPass) {
          bloomPass.resolution.set(w, h);
        }
      };

      const ro = new ResizeObserver(syncRendererSize);
      ro.observe(container);

      let frameId = 0;
      let timeoutId = 0;
      let disposed = false;
      let firstFramePending = true;
      const scheduleSoftwareNext = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
            if (state === gl.UNSIGNALED) {
              timeoutId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              timeoutId = window.setTimeout(cb, 80);
            }
          };
          timeoutId = window.setTimeout(poll, 5);
        } else {
          timeoutId = window.setTimeout(cb, 80);
        }
      };

      let lastNow = performance.now();
      let startNow = lastNow;
      let lastBarySync = 0;
      let lastDiagSync = 0;
      let lastAssetStatusSync = 0;
      let lastAppliedResScale = initQ.resolutionScale;
      let probeHelioAU: Vec3AU = { x: 1.01, y: 0, z: 0 };
      let probeRenderedRadius = 0;
      let probeApparentPx = 0;
      let ssbHelioAU: Vec3AU = { x: 0, y: 0, z: 0 };

      // Labels shown this frame are placed together afterwards: each takes the
      // first of above / below / right / left that is clear of other labels and
      // of every body's marker, in order of importance, or is hidden.
      type LabelSlot = { label: HTMLSpanElement; x: number; y: number; lift: number; priority: number };
      const labelSlots: LabelSlot[] = [];
      const markerSpots: Array<{ x: number; y: number }> = [];
      const labelWidths = new WeakMap<HTMLElement, { text: string; w: number }>();
      // Hysteresis so moving labels do not jump between sides or blink: a label
      // keeps its side while that side is still (nearly) clear, and only hides
      // or reappears after the change has held for a few frames.
      const labelMemory = new WeakMap<HTMLElement, { side: number; shown: boolean; streak: number }>();
      const LABEL_SETTLE_FRAMES = 6;
      const STAY_TOLERANCE = 3;
      const MAJOR_BODIES = new Set(['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']);
      const LABEL_H = 16;
      const MARKER_R = 7;
      const resolveLabelOverlaps = () => {
        type Box = { x: number; y: number; w: number; h: number };
        const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
        const placed: Box[] = [];
        // Keep labels out from under the HTML controls floating over the view.
        const host = renderer.domElement.getBoundingClientRect();
        document.querySelectorAll<HTMLElement>('[data-canvas-reserve]').forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            placed.push({ x: r.left - host.left, y: r.top - host.top, w: r.width, h: r.height });
          }
        });
        labelSlots.sort((a, b) => b.priority - a.priority);
        for (const slot of labelSlots) {
          const text = slot.label.textContent ?? '';
          let cached = labelWidths.get(slot.label);
          if (!cached || cached.text !== text) {
            cached = { text, w: slot.label.offsetWidth };
            labelWidths.set(slot.label, cached);
          }
          const w = cached.w + 4;
          const { x, y, lift } = slot;
          const gap = lift + 3;
          const options: Array<{ box: Box; transform: string }> = [
            { box: { x: x - w / 2, y: y - lift - LABEL_H, w, h: LABEL_H }, transform: `translate3d(-50%, calc(-100% - ${lift}px), 0)` },
            { box: { x: x - w / 2, y: y + lift, w, h: LABEL_H }, transform: `translate3d(-50%, ${lift}px, 0)` },
            { box: { x: x + gap, y: y - LABEL_H / 2, w, h: LABEL_H }, transform: `translate3d(${gap}px, -50%, 0)` },
            { box: { x: x - gap - w, y: y - LABEL_H / 2, w, h: LABEL_H }, transform: `translate3d(calc(-100% - ${gap}px), -50%, 0)` },
          ];
          const isClear = (box: Box, shrink: number) => {
            const b = { x: box.x + shrink, y: box.y + shrink, w: box.w - shrink * 2, h: box.h - shrink * 2 };
            return !placed.some((o) => hit(b, o)) &&
              !markerSpots.some((m) =>
                (m.x !== x || m.y !== y) &&
                hit(b, { x: m.x - MARKER_R, y: m.y - MARKER_R, w: MARKER_R * 2, h: MARKER_R * 2 })
              );
          };
          const memory = labelMemory.get(slot.label) ?? { side: 0, shown: false, streak: 0 };
          // Keep the current side while it is still clear, with a little slack.
          let chosen = memory.shown && isClear(options[memory.side].box, STAY_TOLERANCE) ? memory.side : -1;
          if (chosen < 0) chosen = options.findIndex(({ box }) => isClear(box, 0));

          if (slot.priority >= 3) {
            // The selected body always keeps its label.
            const side = chosen < 0 ? 0 : chosen;
            slot.label.style.transform = options[side].transform;
            placed.push(options[side].box);
            labelMemory.set(slot.label, { side, shown: true, streak: 0 });
            continue;
          }

          const wantShown = chosen >= 0;
          const streak = wantShown === memory.shown ? 0 : memory.streak + 1;
          const shown = streak >= LABEL_SETTLE_FRAMES ? wantShown : memory.shown;
          const side = wantShown ? chosen : memory.side;
          if (shown) {
            slot.label.style.transform = options[side].transform;
            placed.push(options[side].box);
          } else {
            slot.label.style.display = 'none';
          }
          labelMemory.set(slot.label, { side, shown, streak: shown === wantShown ? 0 : streak });
        }
        labelSlots.length = 0;
        markerSpots.length = 0;
      };

      const updateOverlayMarker = (
        id: string,
        worldPos: THREE.Vector3,
        apparentPx: number,
        showMarker: boolean,
        showLabel: boolean,
        isSelected: boolean,
        forceReticle: boolean,
        viewW: number,
        viewH: number
      ) => {
        const dom = markerDomRefs.current[id];
        if (!dom?.anchor) return;

        if (!showMarker) {
          dom.anchor.style.display = 'none';
          return;
        }

        _vProj.copy(worldPos).project(camera);
        const inFront = _vProj.z >= -1 && _vProj.z <= 1;
        const sx = (_vProj.x * 0.5 + 0.5) * viewW;
        const sy = (-_vProj.y * 0.5 + 0.5) * viewH;
        const onScreen = inFront && sx > -48 && sx < viewW + 48 && sy > -36 && sy < viewH + 36;

        if (!onScreen) {
          dom.anchor.style.display = 'none';
          return;
        }

        dom.anchor.style.display = 'block';
        dom.anchor.style.transform = `translate3d(${sx.toFixed(2)}px, ${sy.toFixed(2)}px, 0)`;

        const showHollowReticle = forceReticle || solarBodyUsesReticle(apparentPx);
        const showText = showLabel || isSelected;
        if (!showHollowReticle && !showText) {
          dom.anchor.style.display = 'none';
          return;
        }
        if (dom.reticle) {
          dom.reticle.style.display = showHollowReticle ? 'flex' : 'none';
        }
        markerSpots.push({ x: sx, y: sy });

        if (dom.label) {
          dom.label.style.display = showText ? 'block' : 'none';
          // Sit the whole label above the body's marker, not across it.
          const verticalLift = Math.max(7, Math.min(92, Math.round(apparentPx * 0.5 + 5)));
          dom.label.style.transform = `translate3d(-50%, calc(-100% - ${verticalLift}px), 0)`;
          if (showText) {
            labelSlots.push({
              label: dom.label,
              x: sx,
              y: sy,
              lift: verticalLift,
              priority: isSelected ? 3 : MAJOR_BODIES.has(id) ? 2 : id === 'moon' || id === 'observatory' || id === 'ssb' ? 0 : 1,
            });
          }
        }
      };

      const animate = (now: number) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        const elapsedSec = (now - startNow) / 1000;
        lastNow = now;

        const p = propsRef.current;
        const q = p.qualitySettings;
        const displayProfile = DISPLAY_MODE_PROFILES[q.displayMode];
        const isPhysical = p.scaleMode === 'physical';
        const isSurfaceMode = q.displayMode === 'surface';
        const curDate = new Date(obsDateMsRef.current);
        const daysSinceJ2000 = (obsDateMsRef.current - Date.UTC(2000, 0, 1, 12, 0, 0)) / 86400000;

        // Live sync exposure, resolution scale & dynamic geometry LOD without WebGL teardown
        renderer.toneMappingExposure = q.exposure;
        if (Math.abs(q.resolutionScale - lastAppliedResScale) > 0.01) {
          lastAppliedResScale = q.resolutionScale;
          syncRendererSize();
        }
        if (q.geometryDetail !== currentDetailTier) {
          currentDetailTier = q.geometryDetail;
          const nextSegs = getSphereSegmentsForDetail(currentDetailTier);
          const nextUnitGeo = new THREE.SphereGeometry(1, nextSegs.primaryW, nextSegs.primaryH);
          const nextMoonGeo = new THREE.SphereGeometry(1, nextSegs.moonW, nextSegs.moonH);
          for (const node of bodyNodes) {
            if (node.usesSharedPrimarySphere) node.spinMesh.geometry = nextUnitGeo;
            if (node.cloudsMesh) node.cloudsMesh.geometry = nextUnitGeo;
          }
          for (const mn of moonNodes) {
            if (mn.usesSharedMoonSphere) mn.mesh.geometry = nextMoonGeo;
          }
          unitSphereGeo.dispose();
          moonSphereGeo.dispose();
          unitSphereGeo = nextUnitGeo;
          moonSphereGeo = nextMoonGeo;
        }
        if (bloomPass) {
          bloomPass.strength = displayProfile.bloomStrength;
          bloomPass.threshold = displayProfile.bloomThreshold;
        }

        // 1. Compute reference frame offset (Heliocentric / Barycentric / Geocentric)
        const sunBary = getSunBarycentricStateAU(curDate);
        const earthState = computeBodyOrbitalState('earth', curDate);
        const sunOriginEcl: Vec3AU =
          p.frameMode === 'barycentric'
            ? {
                x: sunBary.posAU.x * (p.scaleMode === 'visual' ? 28 : 1),
                y: sunBary.posAU.y * (p.scaleMode === 'visual' ? 28 : 1),
                z: sunBary.posAU.z * (p.scaleMode === 'visual' ? 28 : 1),
              }
            : { x: 0, y: 0, z: 0 };

        eclipticAUToScene(sunOriginEcl, p.scaleMode, _vSunPos);

        if (p.frameMode === 'geocentric' && earthState) {
          eclipticAUToScene(earthState.helioEclAU, p.scaleMode, _vEarthPos);
        } else {
          _vEarthPos.set(0, 0, 0);
        }

        const frameShiftX = _vSunPos.x - _vEarthPos.x;
        const frameShiftY = _vSunPos.y - _vEarthPos.y;
        const frameShiftZ = _vSunPos.z - _vEarthPos.z;
        orbitGroup.position.set(frameShiftX, frameShiftY, frameShiftZ);
        axesGroup.visible = p.layers.axes;
        axesGroup.position.set(
          p.frameMode === 'barycentric' ? 0 : frameShiftX,
          p.frameMode === 'barycentric' ? 0 : frameShiftY,
          p.frameMode === 'barycentric' ? 0 : frameShiftZ
        );

        const sunWorldX = frameShiftX;
        const sunWorldY = frameShiftY;
        const sunWorldZ = frameShiftZ;
        sunLight.position.set(sunWorldX, sunWorldY, sunWorldZ);
        _vSunWorld.set(sunWorldX, sunWorldY, sunWorldZ);
        sunWorldPosRef.current.copy(_vSunWorld);

        // Update Sun wavelength mode & subtle prominence visibility (strictly hidden in visible Photosphere!)
        const sunNode = bodyNodeMap.sun;
        if (sunNode?.sunHandle) {
          sunNode.sunHandle.setWavelengthMode(q.sunWavelength);
          sunNode.sunHandle.setTime(elapsedSec);
        }
        if (solarCoronaDetails) {
          const isSpecialBand = q.sunWavelength !== 'photosphere';
          solarCoronaDetails.prominenceGroup.visible = isSpecialBand;
          solarCoronaDetails.prominenceGroup.rotation.y = (elapsedSec * 0.08) % (Math.PI * 2);
        }
        if (sunCoronaSprite && sunOuterHaloSprite) {
          const coronaCol =
            q.sunWavelength === 'halpha'
              ? '#FF5522'
              : q.sunWavelength === 'euv304'
              ? '#FF6B20'
              : q.sunWavelength === 'euv171'
              ? '#FFBF3B'
              : '#FFE6B0';
          (sunCoronaSprite.material as THREE.SpriteMaterial).color.set(coronaCol);
          (sunCoronaSprite.material as THREE.SpriteMaterial).opacity =
            q.displayMode === 'cinematic' ? 0.48 : 0.34;
          (sunOuterHaloSprite.material as THREE.SpriteMaterial).opacity =
            q.displayMode === 'cinematic' ? 0.16 : 0.09;
        }

        solarBelts.group.visible = p.layers.smallBodies && !isPhysical;
        if (solarBelts.group.visible) {
          solarBelts.group.position.set(frameShiftX, frameShiftY, frameShiftZ);
          solarBelts.stepOrbit(daysSinceJ2000);
        }

        // Update Barycenter (SSB)
        const showSsb = p.frameMode === 'barycentric' || p.layers.axes;
        ssbGroup.visible = showSsb;
        ssbHelioAU = {
          x: -sunBary.posAU.x,
          y: -sunBary.posAU.y,
          z: -sunBary.posAU.z,
        };
        if (p.frameMode !== 'barycentric') {
          eclipticAUToScene(
            {
              x: -sunBary.posAU.x * (p.scaleMode === 'visual' ? 28 : 1),
              y: -sunBary.posAU.y * (p.scaleMode === 'visual' ? 28 : 1),
              z: -sunBary.posAU.z * (p.scaleMode === 'visual' ? 28 : 1),
            },
            p.scaleMode,
            _vA
          );
          ssbGroup.position.set(_vA.x - _vEarthPos.x, _vA.y - _vEarthPos.y, _vA.z - _vEarthPos.z);
        } else {
          ssbGroup.position.set(0, 0, 0);
        }
        bodyPositionsRef.current.ssb.copy(ssbGroup.position);

        if (showSsb) {
          ssbGimbal.innerRing.rotation.y += dt * 0.42;
          ssbGimbal.outerRing.rotation.z -= dt * 0.18;
          const ssbDistCam = camera.position.distanceTo(ssbGroup.position);
          const ssbScale = isPhysical ? Math.max(0.006, Math.min(0.45, ssbDistCam * 0.02)) : 1.0;
          ssbGimbal.group.scale.setScalar(ssbScale);

          const posAttr = ssbVecLine.geometry.attributes.position as THREE.BufferAttribute;
          posAttr.setXYZ(0, 0, 0, 0);
          posAttr.setXYZ(
            1,
            sunWorldX - ssbGroup.position.x,
            sunWorldY - ssbGroup.position.y,
            sunWorldZ - ssbGroup.position.z
          );
          posAttr.needsUpdate = true;
        }

        if (p.onLiveBaryStats && now - lastBarySync > 250) {
          lastBarySync = now;
          p.onLiveBaryStats({
            sunOffsetKm: sunBary.distanceKm,
            sunOffsetSolarRadii: sunBary.distanceSolarRadii,
          });
        }

        const viewW = Math.max(1, container.clientWidth);
        const viewH = Math.max(1, container.clientHeight);
        const pxPerUnitAtDist1 = viewH / (2 * Math.tan((camera.fov * D2R) / 2));

        // 2. Update every Solar System body's position, rotation, shader uniforms, and lazy HD streaming
        for (const node of bodyNodes) {
          const isSmall =
            node.def.kind === 'dwarf' ||
            node.def.kind === 'asteroid' ||
            node.def.kind === 'comet' ||
            node.def.kind === 'interstellar';

          const isSelected = p.selectedObjectId === node.def.id;
          const visible = !isSmall || p.layers.smallBodies || isSelected;
          node.root.visible = visible;
          if (node.orbitLine) {
            node.orbitLine.visible = visible && p.layers.orbits;
            const mat = node.orbitLine.material as THREE.LineBasicMaterial;
            mat.opacity = isSelected ? 0.92 : isSmall ? 0.26 : 0.4;
          }

          if (!visible) {
            node.lastApparentPx = 0;
            continue;
          }

          const state = computeBodyOrbitalState(node.def.id, curDate);
          if (!state) continue;

          node.lastHelioAU = state.helioEclAU;
          node.lastHelioDistAU = Math.max(0.25, state.helioDistAU);

          if (node.def.id === 'sun') {
            _vA.set(sunWorldX, sunWorldY, sunWorldZ);
          } else {
            eclipticAUToScene(state.helioEclAU, p.scaleMode, _vA);
            _vA.x += frameShiftX;
            _vA.y += frameShiftY;
            _vA.z += frameShiftZ;
          }

          node.root.position.copy(_vA);
          bodyPositionsRef.current[node.def.id].copy(_vA);

          const rad = bodyRadiusSceneUnits(node.def, p.scaleMode);
          node.root.scale.setScalar(rad);
          node.lastRenderedRadius = rad;
          bodyRadiiRef.current[node.def.id] = rad;

          const distToCam = Math.max(1e-7, camera.position.distanceTo(_vA));
          node.lastApparentPx = ((2 * rad) / distToCam) * pxPerUnitAtDist1;

          // Lazy 4K/8K HD close-up texture streaming (NEVER loaded unnecessarily for tiny distant bodies)
          if (
            (q.textureQuality === '4k_hd' || isSurfaceMode) &&
            (node.lastApparentPx > 125 || (isSelected && isSurfaceMode))
          ) {
            assetManager.requestHdUpgrade(node.def.id);
          }

          // Authentic sidereal rotation angle & direction (Venus/Uranus/Pluto spin retrograde)
          if (Math.abs(node.def.rotationPeriodHours) > 0.1) {
            const rotTurns = (daysSinceJ2000 * 24) / node.def.rotationPeriodHours;
            node.spinMesh.rotation.y = (rotTurns % 1) * Math.PI * 2;
            if (node.cloudsMesh) {
              node.cloudsMesh.rotation.y = node.spinMesh.rotation.y;
            }
          }

          // Perceptual distance-dependent solar irradiance (physically grounded with gentle camera auto-exposure curve)
          const rawFluxRatio = 1.0 / Math.max(0.18, Math.pow(node.lastHelioDistAU, 0.32));
          const irradiance = THREE.MathUtils.lerp(
            1.0,
            THREE.MathUtils.clamp(rawFluxRatio, 0.48, 1.48),
            displayProfile.distanceIrradianceStrength
          );
          const normalBoost = isSurfaceMode ? 1.42 : 1.0;
          const cloudDrift = q.cloudsEnabled ? (elapsedSec * 0.0024) % 1.0 : 0.0;

          if (node.earthSurfaceHandle) {
            node.earthSurfaceHandle.setSunPosition(_vSunWorld);
            node.earthSurfaceHandle.setLightingParams({
              nightFloor: displayProfile.nightSideFloor,
              irradiance,
              shadowsEnabled: q.shadowsEnabled,
              atmoBoost: q.atmosphereQuality === 'off' ? 0.0 : displayProfile.atmoBoost,
              normalStrength: 1.35 * normalBoost,
              cloudDrift,
              cloudsVisible: q.cloudsEnabled,
            });
          }

          if (node.cloudsMesh && node.earthCloudsHandle) {
            node.cloudsMesh.visible = q.cloudsEnabled;
            node.earthCloudsHandle.setSunPosition(_vSunWorld);
            node.earthCloudsHandle.setParams(displayProfile.nightSideFloor, irradiance, cloudDrift);
          }

          if (node.gasGiantHandle) {
            node.gasGiantHandle.setSunPosition(_vSunWorld);
            node.gasGiantHandle.setLightingParams({
              nightFloor: displayProfile.nightSideFloor,
              irradiance,
              shadowsEnabled: q.shadowsEnabled,
              atmoBoost: q.atmosphereQuality === 'off' ? 0.0 : displayProfile.atmoBoost,
              neptuneNatural: displayProfile.naturalNeptuneCalib,
              cloudDrift,
            });
            if (node.def.id === 'venus') {
              node.gasGiantHandle.setRadarMode?.(q.venusRadarMode);
            }
            if (node.ringHandle) {
              // Exact tilted equatorial ring plane normal in world space
              _vRingNormal.set(0, 1, 0).applyQuaternion(node.tiltGroup.quaternion).normalize();
              node.gasGiantHandle.updateRingPlane?.(_vA, _vRingNormal, rad);
              node.ringHandle.updateUniforms({
                sunWorldPos: _vSunWorld,
                planetWorldPos: _vA,
                ringNormal: _vRingNormal,
                planetRadius: rad,
                nightFloor: displayProfile.nightSideFloor,
                irradiance,
                shadowsEnabled: q.shadowsEnabled,
              });
            }
          }

          if (node.rockyHandle) {
            node.rockyHandle.setSunPosition(_vSunWorld);
            const baseNorm = node.def.id === 'mercury' ? 1.55 : node.def.id === 'mars' ? 1.45 : 1.15;
            node.rockyHandle.setLightingParams({
              nightFloor: displayProfile.nightSideFloor,
              irradiance,
              shadowsEnabled: q.shadowsEnabled,
              atmoBoost: q.atmosphereQuality === 'off' ? 0.0 : displayProfile.atmoBoost,
              normalStrength: baseNorm * normalBoost,
            });
          }

          if (node.atmosphereMesh && node.atmosphereHandle && node.atmosphereOuterRatio) {
            const showAtmo =
              q.atmosphereQuality !== 'off' && !(node.def.id === 'venus' && q.venusRadarMode);
            node.atmosphereMesh.visible = showAtmo;
            if (showAtmo) {
              node.atmosphereHandle.updateUniforms(
                _vSunWorld,
                _vA,
                rad,
                rad * node.atmosphereOuterRatio,
                displayProfile.atmoBoost,
                irradiance,
                q.atmosphereQuality === 'physical'
              );
            }
          }

          if (node.axisLine) {
            node.axisLine.visible = p.layers.axes;
          }

          // Dynamically orient comet ion & dust tails radially AWAY from the Sun
          if (node.cometIonTail && node.cometDustTail && node.cometComa) {
            const rAU = Math.max(0.25, state.helioDistAU);
            const activity = Math.min(1, 2.4 / (rAU * rAU));
            const showTail = activity > 0.04;
            node.cometIonTail.visible = showTail;
            node.cometDustTail.visible = showTail;
            node.cometComa.visible = activity > 0.03;

            if (activity > 0.03) {
              _vB.set(_vA.x - sunWorldX, _vA.y - sunWorldY, _vA.z - sunWorldZ).normalize();
              _quat.setFromUnitVectors(_upY, _vB);
              node.cometIonTail.quaternion.copy(_quat);

              const tailScaleY = isPhysical
                ? ((0.008 + activity * 0.08) * PHYSICAL_AU_TO_UNITS) / Math.max(1e-9, rad * 3.8)
                : 2.2 + activity * 9.5;
              const tailWidth = isPhysical
                ? (0.0012 * PHYSICAL_AU_TO_UNITS) / Math.max(1e-9, rad)
                : 0.65;
              node.cometIonTail.scale.set(tailWidth, tailScaleY, tailWidth);
              (node.cometIonTail.material as THREE.MeshBasicMaterial).opacity = 0.1 + activity * 0.38;

              _vC
                .set(
                  _vB.x - state.velKmS.x * 0.008,
                  _vB.y - state.velKmS.z * 0.008,
                  _vB.z + state.velKmS.y * 0.008
                )
                .normalize();
              _quat.setFromUnitVectors(_upY, _vC);
              node.cometDustTail.quaternion.copy(_quat);
              node.cometDustTail.scale.set(tailWidth * 1.6, tailScaleY * 0.72, tailWidth * 1.6);
              (node.cometDustTail.material as THREE.MeshBasicMaterial).opacity = 0.07 + activity * 0.25;

              const comaScale = isPhysical
                ? ((40_000 / AU_KM) * PHYSICAL_AU_TO_UNITS) / Math.max(1e-9, rad)
                : 2.2 + activity * 4.0;
              node.cometComa.scale.setScalar(comaScale);
            }
          }
        }

        // 3. Update Natural Moons around their verified parent bodies + mutual eclipses
        moonGroup.visible = p.layers.moons;
        if (p.layers.moons) {
          for (const mn of moonNodes) {
            const parentNode = bodyNodeMap[mn.def.parentId];
            if (!parentNode || !parentNode.root.visible) {
              mn.root.visible = false;
              mn.orbitLine.visible = false;
              mn.lastApparentPx = 0;
              continue;
            }
            const pPos = bodyPositionsRef.current[mn.def.parentId];
            const parentRad = bodyRadiusSceneUnits(parentNode.def, p.scaleMode);
            const offsetAU = computeMoonOffsetEclipticAU(mn.def, curDate);

            mn.lastHelioAU = {
              x: parentNode.lastHelioAU.x + offsetAU.x,
              y: parentNode.lastHelioAU.y + offsetAU.y,
              z: parentNode.lastHelioAU.z + offsetAU.z,
            };

            const moonRad = moonRadiusSceneUnits(mn.def, parentNode.def, p.scaleMode);
            mn.root.scale.setScalar(moonRad);
            mn.lastRenderedRadius = moonRad;
            bodyRadiiRef.current[mn.def.id] = moonRad;

            if (isPhysical) {
              _vB.set(
                offsetAU.x * PHYSICAL_AU_TO_UNITS,
                offsetAU.z * PHYSICAL_AU_TO_UNITS,
                -offsetAU.y * PHYSICAL_AU_TO_UNITS
              );
            } else {
              const realDistAU = Math.max(1e-7, Math.hypot(offsetAU.x, offsetAU.y, offsetAU.z));
              const ratioToParent = (realDistAU * AU_KM) / Math.max(1, parentNode.def.radiusKm);
              const visualOrbitR = parentRad * (1.55 + Math.log10(Math.max(1.5, ratioToParent)) * 1.15);
              const visualScaleRatio = visualOrbitR / realDistAU;
              _vB.set(
                offsetAU.x * visualScaleRatio,
                offsetAU.z * visualScaleRatio,
                -offsetAU.y * visualScaleRatio
              );
            }

            mn.root.visible = true;
            mn.root.position.set(pPos.x + _vB.x, pPos.y + _vB.y, pPos.z + _vB.z);
            bodyPositionsRef.current[mn.def.id].copy(mn.root.position);

            // Tidally locked synchronous rotation facing parent planet (authentic for Moon, Galilean moons, Titan, Phobos)
            mn.mesh.rotation.y = Math.atan2(-_vB.x, -_vB.z);

            const mCamDist = Math.max(1e-7, camera.position.distanceTo(mn.root.position));
            mn.lastApparentPx = ((2 * moonRad) / mCamDist) * pxPerUnitAtDist1;

            if (
              mn.def.id === 'moon' &&
              (q.textureQuality === '4k_hd' || isSurfaceMode) &&
              (mn.lastApparentPx > 110 || (p.selectedObjectId === 'moon' && isSurfaceMode))
            ) {
              assetManager.requestHdUpgrade('moon');
            }

            const parentFlux = 1.0 / Math.max(0.18, Math.pow(parentNode.lastHelioDistAU, 0.32));
            const moonIrrad = THREE.MathUtils.lerp(
              1.0,
              THREE.MathUtils.clamp(parentFlux, 0.48, 1.48),
              displayProfile.distanceIrradianceStrength
            );
            mn.rockyHandle.setSunPosition(_vSunWorld);
            mn.rockyHandle.setLightingParams({
              nightFloor: displayProfile.nightSideFloor,
              irradiance: moonIrrad,
              shadowsEnabled: q.shadowsEnabled,
              atmoBoost: q.atmosphereQuality === 'off' ? 0.0 : displayProfile.atmoBoost,
              normalStrength: (mn.def.id === 'moon' ? 1.65 : 1.0) * (isSurfaceMode ? 1.38 : 1.0),
            });
            // Parent planet casts real eclipse umbra/penumbra onto its moons (lunar eclipses & Jovian/Saturnian eclipses!)
            mn.rockyHandle.setEclipseCasters?.(pPos, parentRad, q.shadowsEnabled);

            if (mn.atmosphereMesh && mn.atmosphereHandle && mn.atmosphereOuterRatio) {
              const showTitanAtmo = q.atmosphereQuality !== 'off';
              mn.atmosphereMesh.visible = showTitanAtmo;
              if (showTitanAtmo) {
                mn.atmosphereHandle.updateUniforms(
                  _vSunWorld,
                  mn.root.position,
                  moonRad,
                  moonRad * mn.atmosphereOuterRatio,
                  displayProfile.atmoBoost,
                  moonIrrad,
                  q.atmosphereQuality === 'physical'
                );
              }
            }

            // Moon orbit line
            const parentCamDist = camera.position.distanceTo(pPos);
            const showRing = p.layers.orbits && parentCamDist < (isPhysical ? 1.8 : 34);
            mn.orbitLine.visible = showRing;
            if (showRing) {
              const refreshMs = Math.max(86400000 * 0.25, Math.abs(mn.def.periodDays) * 86400000 * 0.15);
              if (
                mn.cachedOrbitOffsetsAU.length === 0 ||
                !Number.isFinite(mn.cachedOrbitEpochMs) ||
                Math.abs(obsDateMsRef.current - mn.cachedOrbitEpochMs) > refreshMs
              ) {
                mn.cachedOrbitOffsetsAU = sampleMoonOrbitOffsetEclipticAU(mn.def, curDate, 64);
                mn.cachedOrbitEpochMs = obsDateMsRef.current;
              }
              const posAttr = mn.orbitLine.geometry.attributes.position as THREE.BufferAttribute;
              const segs = Math.min(posAttr.count - 1, mn.cachedOrbitOffsetsAU.length - 1);
              for (let i = 0; i <= segs; i++) {
                const sample = mn.cachedOrbitOffsetsAU[i];
                if (isPhysical) {
                  posAttr.setXYZ(
                    i,
                    pPos.x + sample.x * PHYSICAL_AU_TO_UNITS,
                    pPos.y + sample.z * PHYSICAL_AU_TO_UNITS,
                    pPos.z - sample.y * PHYSICAL_AU_TO_UNITS
                  );
                } else {
                  const sDist = Math.max(1e-7, Math.hypot(sample.x, sample.y, sample.z));
                  const sRatio = (sDist * AU_KM) / Math.max(1, parentNode.def.radiusKm);
                  const sVisR = parentRad * (1.55 + Math.log10(Math.max(1.5, sRatio)) * 1.15);
                  const sk = sVisR / sDist;
                  posAttr.setXYZ(i, pPos.x + sample.x * sk, pPos.y + sample.z * sk, pPos.z - sample.y * sk);
                }
              }
              posAttr.needsUpdate = true;
            }
          }

          // Pass Moon shadow caster to Earth (solar eclipse umbra) & Io/Europa casters to Jupiter!
          const earthNode = bodyNodeMap.earth;
          const lunaNode = moonNodeMap.moon;
          if (earthNode?.earthSurfaceHandle && lunaNode) {
            earthNode.earthSurfaceHandle.setEclipseCasters?.(
              lunaNode.root.position,
              lunaNode.lastRenderedRadius,
              q.shadowsEnabled && lunaNode.root.visible
            );
          }
          const jupNode = bodyNodeMap.jupiter;
          const ioNode = moonNodeMap.io;
          const europaNode = moonNodeMap.europa;
          if (jupNode?.gasGiantHandle) {
            jupNode.gasGiantHandle.setEclipseCasters?.(
              ioNode ? ioNode.root.position : _zeroVec,
              ioNode ? ioNode.lastRenderedRadius : 0,
              Boolean(q.shadowsEnabled && ioNode?.root.visible),
              europaNode ? europaNode.root.position : _zeroVec,
              europaNode ? europaNode.lastRenderedRadius : 0,
              Boolean(q.shadowsEnabled && europaNode?.root.visible)
            );
          }
        } else {
          for (const mn of moonNodes) {
            mn.lastApparentPx = 0;
          }
          bodyNodeMap.earth?.earthSurfaceHandle?.setEclipseCasters?.(_zeroVec, 0, false);
          bodyNodeMap.jupiter?.gasGiantHandle?.setEclipseCasters?.(_zeroVec, 0, false, _zeroVec, 0, false);
        }

        // 3.5. Position Deep Space Observatory Probe at Sun-Earth L2
        const earthPosWorld = bodyPositionsRef.current.earth;
        const earthHelio = bodyNodeMap.earth?.lastHelioAU;
        if (earthPosWorld) {
          _vL2Dir.set(
            earthPosWorld.x - sunWorldX,
            earthPosWorld.y - sunWorldY,
            earthPosWorld.z - sunWorldZ
          );
          if (_vL2Dir.lengthSq() > 1e-6) {
            _vL2Dir.normalize();
            const l2Offset = isPhysical ? SUN_EARTH_L2_OFFSET_AU * PHYSICAL_AU_TO_UNITS : VISUAL_L2_OFFSET_UNITS;
            const unitsPerKm = l2Offset / SUN_EARTH_L2_OFFSET_KM;
            const haloPhase = (2 * Math.PI * daysSinceJ2000) / JWST_HALO_PERIOD_DAYS;
            const haloInPlane = Math.cos(haloPhase) * JWST_HALO_SEMI_AXIS_IN_PLANE_KM * unitsPerKm;
            const haloOutOfPlane = Math.sin(haloPhase) * JWST_HALO_SEMI_AXIS_OUT_OF_PLANE_KM * unitsPerKm;
            // Sideways in the ecliptic, perpendicular to the Sun-Earth line.
            _vL2Lateral.crossVectors(_vEclipticNorth, _vL2Dir).normalize();
            observatoryRoot.position.set(
              earthPosWorld.x + _vL2Dir.x * l2Offset + _vL2Lateral.x * haloInPlane,
              earthPosWorld.y + _vL2Dir.y * l2Offset + haloOutOfPlane,
              earthPosWorld.z + _vL2Dir.z * l2Offset + _vL2Lateral.z * haloInPlane
            );
            if (earthHelio) {
              const eLen = Math.max(1e-6, Math.hypot(earthHelio.x, earthHelio.y, earthHelio.z));
              const f = (eLen + SUN_EARTH_L2_OFFSET_AU) / eLen;
              probeHelioAU = { x: earthHelio.x * f, y: earthHelio.y * f, z: earthHelio.z * f };
            }

            const isInspectingProbe = camTransitionRef.current.followBodyId === 'observatory';
            observatoryRoot.visible = !isPhysical || isInspectingProbe;
            const probeScale = isPhysical ? 0.0032 : 0.145;
            observatoryRoot.scale.setScalar(probeScale);
            probeRenderedRadius = observatoryRoot.visible ? probeScale : 0;
            observatoryRoot.lookAt(
              observatoryRoot.position.x + _vL2Dir.x,
              observatoryRoot.position.y + _vL2Dir.y,
              observatoryRoot.position.z + _vL2Dir.z
            );
            bodyPositionsRef.current.observatory.copy(observatoryRoot.position);
            bodyRadiiRef.current.observatory = probeScale;
            const pCamDist = Math.max(1e-6, camera.position.distanceTo(observatoryRoot.position));
            probeApparentPx = observatoryRoot.visible
              ? ((2 * probeScale) / pCamDist) * pxPerUnitAtDist1
              : 0;
          }
        }

        const requestedFocus = requestedFocusRef.current;
        if (requestedFocus && bodyPositionsRef.current[requestedFocus]) {
          requestedFocusRef.current = null;
          triggerFocusBody(requestedFocus);
        }

        // 3.75. Attach the single reusable 3D Equatorial Selection Reticle DIRECTLY to the selected body
        // Hide it in close-up Surface Exploration / Cinematic Zen inspection so the planet silhouette stays pure!
        const selBodyNode = bodyNodeMap[p.selectedObjectId];
        const selMoonNode = !selBodyNode ? moonNodeMap[p.selectedObjectId] : undefined;
        let desiredParent: THREE.Object3D | null = null;
        let ringScale = 1.0;
        let show3DRing = false;

        if (selBodyNode && selBodyNode.root.visible) {
          desiredParent = selBodyNode.root;
          ringScale = selBodyNode.def.hasRings ? 1.85 : 1.0;
          show3DRing = solarBodyUsesSelectionRing(selBodyNode.lastApparentPx, isSurfaceMode);
        } else if (selMoonNode && selMoonNode.root.visible) {
          desiredParent = selMoonNode.root;
          ringScale = 1.05;
          show3DRing = solarBodyUsesSelectionRing(selMoonNode.lastApparentPx, isSurfaceMode);
        }

        if (desiredParent !== currentSelectionParent) {
          if (currentSelectionParent) {
            currentSelectionParent.remove(selectionRing3D.group);
          }
          if (desiredParent) {
            desiredParent.add(selectionRing3D.group);
          }
          currentSelectionParent = desiredParent;
        }
        selectionRing3D.group.visible = show3DRing;
        if (show3DRing) {
          selectionRing3D.group.scale.setScalar(ringScale);
          selectionRing3D.group.rotation.y += dt * 0.22;
        }

        // 4. Update Perihelion (q) & Aphelion (Q) markers
        const selDef = SOLAR_SYSTEM_BODIES.find((b) => b.id === p.selectedObjectId);
        if (selDef && selDef.id !== 'sun' && p.layers.orbits) {
          const apsides = getApsidesEclipticAU(selDef, curDate);
          if (apsides) {
            apsidesGroup.visible = true;
            eclipticAUToScene(apsides.perihelion, p.scaleMode, _vA);
            periMesh.position.set(_vA.x + frameShiftX, _vA.y + frameShiftY, _vA.z + frameShiftZ);
            periMesh.rotation.y += dt * 0.6;
            const periCamDist = camera.position.distanceTo(periMesh.position);
            periMesh.scale.setScalar(
              isPhysical ? Math.max(0.003, Math.min(0.42, periCamDist * 0.016)) : 1.0
            );
            if (apsides.aphelion) {
              aphMesh.visible = true;
              apsisLine.visible = true;
              eclipticAUToScene(apsides.aphelion, p.scaleMode, _vB);
              aphMesh.position.set(_vB.x + frameShiftX, _vB.y + frameShiftY, _vB.z + frameShiftZ);
              aphMesh.rotation.y -= dt * 0.6;
              const aphCamDist = camera.position.distanceTo(aphMesh.position);
              aphMesh.scale.setScalar(
                isPhysical ? Math.max(0.003, Math.min(0.42, aphCamDist * 0.016)) : 1.0
              );
              const lAttr = apsisLine.geometry.attributes.position as THREE.BufferAttribute;
              lAttr.setXYZ(0, periMesh.position.x, periMesh.position.y, periMesh.position.z);
              lAttr.setXYZ(1, aphMesh.position.x, aphMesh.position.y, aphMesh.position.z);
              lAttr.needsUpdate = true;
            } else {
              aphMesh.visible = false;
              apsisLine.visible = false;
            }
          } else {
            apsidesGroup.visible = false;
          }
        } else {
          apsidesGroup.visible = false;
        }

        // 5. Smooth framerate-independent camera damping & Surface Exploration proximity
        const tr = camTransitionRef.current;
        if (tr.active) {
          if (tr.followBodyId && bodyPositionsRef.current[tr.followBodyId]) {
            const curBodyPos = bodyPositionsRef.current[tr.followBodyId];
            _vA.subVectors(curBodyPos, tr.target);
            tr.target.copy(curBodyPos);
            tr.position.add(_vA);
          }
          controls.target.x = THREE.MathUtils.damp(controls.target.x, tr.target.x, 5.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, tr.target.y, 5.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, tr.target.z, 5.5, dt);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, tr.position.x, 5.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, tr.position.y, 5.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, tr.position.z, 5.5, dt);

          const stopEps = isPhysical
            ? Math.max(0.00001, camera.position.distanceTo(controls.target) * 0.004)
            : 0.02;
          if (
            camera.position.distanceTo(tr.position) < stopEps &&
            controls.target.distanceTo(tr.target) < stopEps
          ) {
            tr.active = false;
          }
        }

        const camTargetDist = Math.max(1e-6, camera.position.distanceTo(controls.target));
        const activeFocusId = tr.followBodyId || p.selectedObjectId;
        const focusRad = bodyRadiiRef.current[activeFocusId] ?? (isPhysical ? 0.0004 : 0.25);
        const minOrbitMult = isSurfaceMode ? 1.24 : 1.55;
        controls.minDistance = isPhysical
          ? Math.max(0.000008, focusRad * minOrbitMult)
          : Math.max(0.14, focusRad * minOrbitMult);

        const desiredNear = isPhysical
          ? Math.max(0.000002, Math.min(0.04, camTargetDist * 0.004))
          : Math.max(0.002, Math.min(0.18, camTargetDist * 0.004));
        const desiredFar = Math.max(5000, camTargetDist * 260);
        if (
          Math.abs(desiredNear - camera.near) / Math.max(1e-7, camera.near) > 0.1 ||
          Math.abs(desiredFar - camera.far) / camera.far > 0.2
        ) {
          camera.near = desiredNear;
          camera.far = desiredFar;
          camera.updateProjectionMatrix();
        }

        // Cinematic Autopilot gentle orbital drift around target
        if (p.autopilot && !tr.active && !isSoftwareGl) {
          _vA.subVectors(camera.position, controls.target);
          const angle = dt * 0.12;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);
          const nx = _vA.x * cosA - _vA.z * sinA;
          const nz = _vA.x * sinA + _vA.z * cosA;
          camera.position.set(controls.target.x + nx, camera.position.y, controls.target.z + nz);
        }

        controls.update();

        // Render via HDR Bloom Composer on GPU when post-processing enabled, else direct render
        if (composer && q.postProcessing && !isSoftwareGl) {
          composer.render();
        } else {
          renderer.render(scene, camera);
        }
        if (firstFramePending) {
          firstFramePending = false;
          setHasRendered(true);
        } else if (!envRT && (tr.followBodyId === 'observatory' || showSsb)) {
          const room = new RoomEnvironment();
          const pmrem = new THREE.PMREMGenerator(renderer);
          try {
            envRT = pmrem.fromScene(room, 0.04);
            scene.environment = envRT.texture;
          } finally {
            pmrem.dispose();
            room.dispose();
          }
        }

        // Sync active texture provenance readout periodically (~2 Hz)
        if (p.onActiveAssetStatus && now - lastAssetStatusSync > 500) {
          lastAssetStatusSync = now;
          const focusId = p.selectedObjectId || 'earth';
          p.onActiveAssetStatus({
            bodyId: focusId,
            resLabel: assetManager.getActiveResolutionLabel(focusId),
            hdLoaded: assetManager.isHdLoaded(focusId),
          });
        }

        // 6. Direct 60fps DOM synchronization for strictly centered hollow reticles & labels
        const forceEnhancedMarkers = q.displayMode === 'enhanced';
        for (const node of bodyNodes) {
          const isSelected = p.selectedObjectId === node.def.id;
          const showAny =
            node.root.visible && (p.layers.labels || isPhysical || forceEnhancedMarkers || isSelected);
          updateOverlayMarker(
            node.def.id,
            node.root.position,
            node.lastApparentPx,
            showAny,
            (p.layers.labels || forceEnhancedMarkers || isSelected) && node.lastApparentPx < 360,
            isSelected,
            false,
            viewW,
            viewH
          );
        }

        const earthMoonNode = moonNodeMap.moon;
        if (earthMoonNode) {
          const moonSelected = p.selectedObjectId === 'moon';
          const earthCamDist = bodyPositionsRef.current.earth
            ? camera.position.distanceTo(bodyPositionsRef.current.earth)
            : Infinity;
          const showMoonMarker =
            earthMoonNode.root.visible &&
            (moonSelected || (p.layers.labels && earthCamDist < (isPhysical ? 1.2 : 12)));
          updateOverlayMarker(
            'moon',
            earthMoonNode.root.position,
            earthMoonNode.lastApparentPx,
            showMoonMarker,
            (p.layers.labels || moonSelected) && earthMoonNode.lastApparentPx < 340,
            moonSelected,
            false,
            viewW,
            viewH
          );
        }

        const earthCamDist = bodyPositionsRef.current.earth
          ? camera.position.distanceTo(bodyPositionsRef.current.earth)
          : Infinity;
        const probeFocused = tr.followBodyId === 'observatory';
        const showProbeMarker =
          probeFocused ||
          (p.layers.labels && earthCamDist < (isPhysical ? 1.8 : 14));
        updateOverlayMarker(
          'observatory',
          observatoryRoot.position,
          probeApparentPx,
          showProbeMarker,
          true,
          probeFocused,
          probeApparentPx < 14,
          viewW,
          viewH
        );

        updateOverlayMarker(
          'ssb',
          ssbGroup.position,
          0,
          showSsb && (p.layers.labels || p.frameMode === 'barycentric'),
          true,
          tr.followBodyId === 'ssb',
          true,
          viewW,
          viewH
        );
        resolveLabelOverlaps();

        // 7. Optional Diagnostic Mode Snapshot (~3.5 Hz when open)
        if (p.diagnosticMode && now - lastDiagSync > 280) {
          lastDiagSync = now;
          const objects: DiagnosticObjectRecord[] = [];
          let activeMeshTotal = 0;

          for (const node of bodyNodes) {
            const entry = sceneRegistry.get(node.def.id);
            if (!entry) continue;
            if (node.root.visible) activeMeshTotal += 1;
            objects.push({
              id: entry.id,
              nameEn: entry.nameEn,
              nameZh: entry.nameZh,
              classification: entry.classification,
              parentId: entry.parentId,
              diameterKm: entry.diameterKm,
              calcCoordsAU: node.lastHelioAU,
              renderedPos: {
                x: node.root.position.x,
                y: node.root.position.y,
                z: node.root.position.z,
              },
              renderedRadiusUnits: node.lastRenderedRadius,
              apparentDiameterPx: node.lastApparentPx,
              activeMeshCount: 1,
              visible: node.root.visible,
              dataSource: `${entry.dataSource} · ${assetManager.getActiveResolutionLabel(entry.id)}`,
              scaleNote: isPhysical
                ? solarBodyUsesReticle(node.lastApparentPx)
                  ? 'Exact 1:1 mesh + hollow sub-pixel reticle'
                  : 'Exact 1:1 physical mesh'
                : 'Enhanced Visual Scale (compressed r & enlarged diameter)',
            });
          }

          for (const mn of moonNodes) {
            const entry = sceneRegistry.get(mn.def.id);
            if (!entry) continue;
            if (mn.root.visible) activeMeshTotal += 1;
            objects.push({
              id: entry.id,
              nameEn: entry.nameEn,
              nameZh: entry.nameZh,
              classification: 'moon',
              parentId: entry.parentId,
              diameterKm: entry.diameterKm,
              calcCoordsAU: mn.lastHelioAU,
              renderedPos: {
                x: mn.root.position.x,
                y: mn.root.position.y,
                z: mn.root.position.z,
              },
              renderedRadiusUnits: mn.lastRenderedRadius,
              apparentDiameterPx: mn.lastApparentPx,
              activeMeshCount: 1,
              visible: mn.root.visible,
              dataSource: entry.dataSource,
              scaleNote: isPhysical
                ? 'Exact 1:1 physical orbit & diameter'
                : 'Visual satellite spacing outside parent radius',
            });
          }

          const probeEntry = sceneRegistry.get('observatory');
          if (probeEntry) {
            if (observatoryRoot.visible) activeMeshTotal += 1;
            objects.push({
              id: probeEntry.id,
              nameEn: probeEntry.nameEn,
              nameZh: probeEntry.nameZh,
              classification: 'spacecraft',
              parentId: probeEntry.parentId,
              diameterKm: probeEntry.diameterKm,
              calcCoordsAU: probeHelioAU,
              renderedPos: {
                x: observatoryRoot.position.x,
                y: observatoryRoot.position.y,
                z: observatoryRoot.position.z,
              },
              renderedRadiusUnits: probeRenderedRadius,
              apparentDiameterPx: probeApparentPx,
              activeMeshCount: observatoryRoot.visible ? 1 : 0,
              visible: observatoryRoot.visible,
              dataSource: probeEntry.dataSource,
              scaleNote: isPhysical
                ? observatoryRoot.visible
                  ? 'Inspection mesh (21m craft enlarged for focus)'
                  : 'True 1:1 L2 coordinate marker (21m craft sub-atomic)'
                : 'Sun-Earth L2 distance and halo enlarged about 27x to clear Earth\'s enlarged globe',
            });
          }

          const ssbEntry = sceneRegistry.get('ssb');
          if (ssbEntry) {
            objects.push({
              id: ssbEntry.id,
              nameEn: ssbEntry.nameEn,
              nameZh: ssbEntry.nameZh,
              classification: 'reference',
              parentId: null,
              diameterKm: 0,
              calcCoordsAU: ssbHelioAU,
              renderedPos: {
                x: ssbGroup.position.x,
                y: ssbGroup.position.y,
                z: ssbGroup.position.z,
              },
              renderedRadiusUnits: 0,
              apparentDiameterPx: 0,
              activeMeshCount: ssbGroup.visible ? 1 : 0,
              visible: ssbGroup.visible,
              dataSource: ssbEntry.dataSource,
              scaleNote: isPhysical
                ? 'Massless gravitational center (exact offset)'
                : 'Massless SSB reference (Sun-SSB offset ×28 in visual mode)',
            });
          }

          setDiagnosticReport({
            timestampIso: curDate.toISOString(),
            scaleMode: p.scaleMode,
            frameMode: p.frameMode,
            unitConversion: isPhysical
              ? `1 AU = ${PHYSICAL_AU_TO_UNITS.toFixed(1)} u · 1 km = ${((PHYSICAL_AU_TO_UNITS / AU_KM) * 1e6).toFixed(4)}×10⁻⁶ u (Exact 1:1)`
              : 'r_vis = 7.4 · r_AU^0.54 (Enhanced Visual Compression)',
            catalogAudit,
            registeredCount: sceneRegistry.size,
            duplicateSceneIds: [...duplicateSceneIds],
            activeMeshTotal,
            objects,
          });
        }

        if (isSoftwareGl) {
          scheduleSoftwareNext(() => animate(performance.now()));
        } else {
          frameId = requestAnimationFrame(animate);
        }
      };

      // Start with either resolution of the same photosphere image. Only a
      // failed or stalled preview needs the procedural fallback.
      let started = false;
      const startRendering = () => {
        if (started || disposed) return;
        started = true;
        clearTimeout(sunLoadDeadline);
        startNow = lastNow = performance.now();
        frameId = requestAnimationFrame(animate);
      };
      const sunLoadDeadline = window.setTimeout(startRendering, 2500);
      if (initQ.sunWavelength !== 'photosphere') startRendering();
      assetManager.preloadBaseTier(propsRef.current.selectedObjectId);

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(timeoutId);
        clearTimeout(sunLoadDeadline);
        ro.disconnect();
        controls.removeEventListener('start', onControlStart);
        controls.dispose();
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);

        if (currentSelectionParent) {
          currentSelectionParent.remove(selectionRing3D.group);
        }
        selectionRing3D.dispose();
        assetManager.dispose();
        assetManagerRef.current = null;
        composer?.dispose();
        unitSphereGeo.dispose();
        moonSphereGeo.dispose();
        neutralEarthNormal.dispose();
        Object.values(orbitGeosByBody).forEach((g) => g.dispose());
        Object.values(orbitMatsByBody).forEach((m) => m.dispose());
        eclRingGeos.forEach((g) => g.dispose());
        eclRingMats.forEach((m) => m.dispose());
        disposableGeos.forEach((g) => g.dispose());
        disposableMats.forEach((m) => m.dispose());
        solarCoronaDetails?.dispose();
        observatoryAssembly.dispose();
        ssbGimbal.dispose();
        periBeacon.dispose();
        aphBeacon.dispose();
        solarBelts.dispose();
        starfield.geometry.dispose();
        (starfield.material as THREE.Material).dispose();
        atlas.dispose();
        envRT?.dispose();
        renderer.dispose();
        rendererRef.current = null;
      };
    }, [obsDateMsRef]);

    const filteredDiagObjects = useMemo(() => {
      if (!diagnosticReport) return [];
      return diagnosticReport.objects.filter((obj) => {
        if (diagFilter === 'all') return true;
        if (diagFilter === 'planets') return obj.classification === 'star' || obj.classification === 'planet';
        if (diagFilter === 'moons') return obj.classification === 'moon';
        if (diagFilter === 'small') {
          return (
            obj.classification === 'dwarf' ||
            obj.classification === 'asteroid' ||
            obj.classification === 'comet' ||
            obj.classification === 'interstellar'
          );
        }
        return obj.classification === 'spacecraft' || obj.classification === 'reference';
      });
    }, [diagnosticReport, diagFilter]);

    const spotlightRecord = useMemo(() => {
      if (!diagnosticReport) return null;
      const targetId = focusedNonCatalogId || selectedObjectId;
      return diagnosticReport.objects.find((o) => o.id === targetId) ?? null;
    }, [diagnosticReport, focusedNonCatalogId, selectedObjectId]);

    const formatDiameter = (km: number) => {
      if (km === 0) return '— (point)';
      if (km < 1) return `${(km * 1000).toFixed(0)} m`;
      if (km >= 10000) return `${Math.round(km).toLocaleString()} km`;
      return `${km.toFixed(1)} km`;
    };

    return (
      <div
        ref={containerRef}
        className="relative h-full w-full overflow-hidden bg-[#000000] select-none"
      >
        <canvas
          ref={canvasRef}
          className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
          aria-label={
            lang === 'zh'
              ? '交互式三维太阳系轨道模拟视口'
              : 'Interactive 3D Solar System orbital simulation viewport'
          }
        />
        {!hasRendered && !contextLost && (
          <div role="status" className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-[#000000] text-sm text-starlight-muted">
            {lang === 'zh' ? '正在加载太阳表面…' : 'Loading the Sun’s surface…'}
          </div>
        )}

        {/*
          60fps Projected Screen-Space Hollow Locator Reticles & Labels.
          Every anchor is a zero-size point locked at exact (sx, sy) with transparent-center
          reticles (NEVER a solid planet-colored sphere!) that automatically hide once the
          real 3D body resolves >= 10px on screen.
        */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {overlayMarkers.map((marker) => {
            const isSelected =
              marker.kind === 'spacecraft' || marker.kind === 'reference'
                ? focusedNonCatalogId === marker.id
                : selectedObjectId === marker.id;
            const displayName = lang === 'zh' ? marker.nameZh : marker.nameEn;

            const handleMarkerClick = () => {
              if (marker.kind === 'celestial' || marker.id === 'moon') {
                onSelectObject(marker.id);
              }
              triggerFocusBody(marker.id);
            };

            return (
              <button
                key={marker.id}
                ref={(el) => {
                  getOrCreateMarkerRef(marker.id).anchor = el;
                }}
                type="button"
                aria-label={displayName}
                onClick={handleMarkerClick}
                style={{ display: 'none' }}
                className="group pointer-events-none absolute left-0 top-0 h-0 w-0 will-change-transform"
              >
                {/* Strictly centered hollow non-spherical reticle (visible only for sub-pixel bodies or spacecraft/SSB) */}
                <span
                  ref={(el) => {
                    getOrCreateMarkerRef(marker.id).reticle = el;
                  }}
                  className="pointer-events-auto absolute left-0 top-0 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-transparent group-focus-visible:ring-2 group-focus-visible:ring-[#0A84FF]"
                >
                  {marker.kind === 'spacecraft' ? (
                    <span
                      className={`block h-2.5 w-2.5 rotate-45 border bg-transparent transition-transform group-hover:scale-125 ${
                        isSelected
                          ? 'border-[#FF9F0A] shadow-[0_0_0_1px_rgba(251,191,36,0.35)]'
                          : 'border-[#FF9F0A]/80'
                      }`}
                    />
                  ) : marker.kind === 'reference' ? (
                    <span className="relative block h-3 w-3">
                      <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-[#FF9F0A]/85" />
                      <span className="absolute left-0 top-1/2 h-px w-full -translate-y-1/2 bg-[#FF9F0A]/85" />
                    </span>
                  ) : (
                    <span
                      className={`block rounded-full border bg-transparent transition-transform group-hover:scale-125 ${
                        isSelected
                          ? 'h-3.5 w-3.5 border-[#0A84FF] shadow-[0_0_0_1px_rgba(56,189,248,0.35)]'
                          : marker.kind === 'moon'
                          ? 'h-2 w-2 border-slate-300/70'
                          : 'h-2.5 w-2.5 border-white/55 group-hover:border-[#0A84FF]'
                      }`}
                    />
                  )}
                </span>

                {/* Independently positioned label strictly centered above the body (never shifts reticle!) */}
                <span
                  ref={(el) => {
                    getOrCreateMarkerRef(marker.id).label = el;
                  }}
                  className={`pointer-events-auto absolute left-0 top-0 whitespace-nowrap font-mono text-[11px] tracking-tight transition-colors group-focus-visible:text-[#409CFF] ${
                    marker.kind === 'spacecraft' || marker.kind === 'reference'
                      ? isSelected
                        ? 'font-semibold text-[#FF9F0A]'
                        : 'text-[#FF9F0A]/80 hover:text-[#FF9F0A]'
                      : isSelected
                      ? 'font-semibold text-[#409CFF]'
                      : marker.isSmall
                      ? 'text-starlight-dim hover:text-starlight'
                      : 'text-starlight-muted hover:text-starlight'
                  }`}
                >
                  {displayName}
                </span>
              </button>
            );
          })}
        </div>

        {/* Optional Astronomical Rendering & Scene Integrity Diagnostics Overlay (Opaque — zero backdrop-filter over WebGL) */}
        {diagnosticMode && diagnosticReport && (
          <div className="pointer-events-auto absolute left-4 top-16 z-20 flex max-h-[calc(100%-136px)] w-[min(460px,calc(100vw-32px))] flex-col overflow-hidden rounded-xl border border-white/[0.1] glass text-starlight shadow-2xl">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#30D158]" />
                <span className="font-display text-xs font-semibold tracking-tight">
                  {lang === 'zh' ? '天文渲染与场景完整性诊断' : 'Astronomical Scene Diagnostics'}
                </span>
              </div>
              {onCloseDiagnostics && (
                <button
                  type="button"
                  onClick={onCloseDiagnostics}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-starlight-muted hover:bg-white/[0.06] hover:text-starlight"
                  aria-label="Close diagnostics"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Integrity Audit Summary Strip */}
            <div className="grid grid-cols-2 gap-1.5 border-b border-white/[0.08] bg-[#1C1C1E] px-3.5 py-2 font-mono text-[11px]">
              <div className="flex items-center gap-1.5 text-[#30D158]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {lang === 'zh'
                    ? `唯一实体 ${diagnosticReport.registeredCount} · 重复 ${diagnosticReport.duplicateSceneIds.length}`
                    : `Unique IDs: ${diagnosticReport.registeredCount} · Duplicates: ${diagnosticReport.duplicateSceneIds.length}`}
                </span>
              </div>
              <div className="text-right text-[#30D158]/90">
                {lang === 'zh'
                  ? `水星/金星卫星: ${diagnosticReport.catalogAudit.mercuryMoonCount}/${diagnosticReport.catalogAudit.venusMoonCount}`
                  : `Mercury/Venus moons: ${diagnosticReport.catalogAudit.mercuryMoonCount}/${diagnosticReport.catalogAudit.venusMoonCount}`}
              </div>
              <div className="col-span-2 truncate text-[11px] text-starlight-muted">
                {diagnosticReport.unitConversion}
              </div>
            </div>

            {/* Selected Target Spotlight */}
            {spotlightRecord && (
              <div className="border-b border-white/[0.08] bg-[#2C2C2E] px-3.5 py-2.5 font-mono text-[11px]">
                <div className="mb-1.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#409CFF]">
                      {lang === 'zh' ? spotlightRecord.nameZh : spotlightRecord.nameEn}
                    </span>
                    <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[11px] text-starlight-muted">
                      {spotlightRecord.id} · {spotlightRecord.classification}
                    </span>
                  </div>
                  <span className="text-[#30D158]">
                    {lang === 'zh'
                      ? `网格数: ${spotlightRecord.activeMeshCount}`
                      : `Meshes: ${spotlightRecord.activeMeshCount}`}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-starlight-muted">
                  <div>
                    <span className="text-starlight-dim">Parent: </span>
                    <span className="text-starlight">{spotlightRecord.parentId ?? 'none (origin)'}</span>
                  </div>
                  <div>
                    <span className="text-starlight-dim">Diameter: </span>
                    <span className="text-starlight">{formatDiameter(spotlightRecord.diameterKm)}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-starlight-dim">Helio AU: </span>
                    <span className="text-starlight">
                      ({spotlightRecord.calcCoordsAU.x.toFixed(5)}, {spotlightRecord.calcCoordsAU.y.toFixed(5)},{' '}
                      {spotlightRecord.calcCoordsAU.z.toFixed(5)})
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-starlight-dim">Scene 3D: </span>
                    <span className="text-starlight">
                      ({spotlightRecord.renderedPos.x.toFixed(4)}, {spotlightRecord.renderedPos.y.toFixed(4)},{' '}
                      {spotlightRecord.renderedPos.z.toFixed(4)}) u · Ø {spotlightRecord.apparentDiameterPx.toFixed(1)} px
                    </span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-starlight-dim">Source: </span>
                    <span className="text-[#409CFF]/90">{spotlightRecord.dataSource}</span>
                  </div>
                  <div className="col-span-2 text-[#FF9F0A]/90">{spotlightRecord.scaleNote}</div>
                </div>
              </div>
            )}

            {/* Category Filter Tabs */}
            <div className="flex items-center gap-1 border-b border-white/[0.08] px-3 py-1.5 text-[11px]">
              {(
                [
                  { id: 'all', en: 'All', zh: '全部' },
                  { id: 'planets', en: 'Sun & Planets', zh: '恒星/行星' },
                  { id: 'moons', en: 'Moons', zh: '卫星' },
                  { id: 'small', en: 'Small Bodies', zh: '小天体' },
                  { id: 'non_celestial', en: 'Craft & Ref', zh: '探测器/参考' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDiagFilter(tab.id)}
                  className={`rounded-md px-2 py-1 font-medium transition-colors ${
                    diagFilter === tab.id
                      ? 'bg-[#0A84FF]/20 text-[#409CFF]'
                      : 'text-starlight-dim hover:text-starlight'
                  }`}
                >
                  {lang === 'zh' ? tab.zh : tab.en}
                </button>
              ))}
            </div>

            {/* Registered Scene Objects Table */}
            <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-white/[0.05] font-mono text-[11px]">
              {filteredDiagObjects.map((obj) => {
                const isSel = obj.id === selectedObjectId || obj.id === focusedNonCatalogId;
                return (
                  <button
                    key={obj.id}
                    type="button"
                    onClick={() => {
                      if (obj.classification !== 'spacecraft' && obj.classification !== 'reference') {
                        if (obj.classification === 'moon') {
                          onSelectObject(obj.id === 'moon' ? 'moon' : obj.parentId ?? 'earth');
                        } else {
                          onSelectObject(obj.id);
                        }
                      }
                      triggerFocusBody(obj.id);
                    }}
                    className={`flex w-full items-start justify-between gap-2 px-3.5 py-2 text-left transition-colors hover:bg-white/[0.04] ${
                      isSel ? 'bg-[#0A84FF]/10' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-semibold ${isSel ? 'text-[#409CFF]' : 'text-starlight'}`}>
                          {obj.id}
                        </span>
                        <span className="text-starlight-dim">·</span>
                        <span className="text-starlight-muted text-[11px]">
                          {obj.classification}
                        </span>
                        {obj.parentId && (
                          <span className="text-starlight-dim text-[11px]">→ {obj.parentId}</span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-starlight-dim">
                        {formatDiameter(obj.diameterKm)} · {obj.dataSource}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="flex items-center justify-end gap-1 text-starlight-muted">
                        <span>{obj.apparentDiameterPx.toFixed(1)}px</span>
                        <Crosshair className="h-3 w-3 text-[#409CFF]/80" />
                      </div>
                      <div className="text-[11px] text-[#30D158]/85">
                        {obj.activeMeshCount} mesh
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* WebGL Context Lost Recovery Notice */}
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#000000]/90 p-6 text-center">
            <div className="max-w-xs space-y-2 text-xs text-starlight-muted">
              <div className="font-display text-sm font-semibold text-starlight">
                {lang === 'zh' ? '3D 渲染上下文已暂停' : 'WebGL context paused'}
              </div>
              <p>
                {lang === 'zh'
                  ? '图形上下文正在自动恢复，请稍候或切换视图。'
                  : 'Restoring the 3D orbital viewport automatically.'}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }
);
