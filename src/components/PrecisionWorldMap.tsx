import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { wrapLon } from '../lib/astronomy';
import {
  DARK_SKY_OBSERVATORIES,
  DARK_SKY_PLACES,
  type DarkSkyPlace,
  type EclipseOverlayData,
  type ObservatorySite,
  computeEclipseMapOverlay,
  sublunarExactLatLon,
  subsolarExactLatLon,
  subsolarUnitVector,
} from '../lib/geoAstronomy';
import type { Lang } from '../lib/i18n';

export type PrecisionMapStyle = 'dark' | 'satellite' | 'hybrid' | 'light' | 'terrain' | 'night';

export interface AstroMapOverlayOptions {
  terminator: boolean;
  civilTwilight: boolean;
  nauticalTwilight: boolean;
  astroTwilight: boolean;
  lightPollution: boolean;
  observatories: boolean;
  darkSkyPlaces: boolean;
  eclipses: boolean;
  subsolarSublunar: boolean;
  graticule: boolean;
}

export interface PrecisionWorldMapHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  recenterOnPin: (zoom?: number) => void;
  resetGlobalView: () => void;
  flyToCoord: (lat: number, lon: number, zoom?: number) => void;
  fitBbox: (bbox: [number, number, number, number], fallbackLat: number, fallbackLon: number) => void;
  invalidateSize: () => void;
}

interface PrecisionWorldMapProps {
  lang: Lang;
  pinCoord: { lat: number; lon: number };
  mapStyle: PrecisionMapStyle;
  overlays: AstroMapOverlayOptions;
  observationDate: Date;
  onPinCommit: (lat: number, lon: number, zoom: number) => void;
  onPinDragLive?: (lat: number, lon: number) => void;
  onSelectObservatory: (site: ObservatorySite) => void;
  onSelectDarkSkyPlace: (site: DarkSkyPlace) => void;
  onHoverCoord?: (coord: { lat: number; lon: number } | null) => void;
  onZoomChange?: (zoom: number) => void;
  onEclipseData?: (data: EclipseOverlayData) => void;
}

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;
const MAP_MAX_ZOOM = 19;

const NASA_VIIRS_URL =
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png';
const NASA_VIIRS_ATTR = 'Night Lights: NASA EOSDIS GIBS (VIIRS Black Marble)';
const ESRI_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function createStreetLayer(dark = false): L.TileLayer {
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: MAP_MAX_ZOOM,
    referrerPolicy: 'strict-origin-when-cross-origin',
    updateWhenIdle: true,
    updateWhenZooming: false,
    attribution: OSM_CREDIT,
    className: dark ? 'precision-dark-tiles' : '',
  });
}

function createSatelliteLayer(): L.TileLayer {
  return L.tileLayer(`${ESRI_TILES}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, {
    maxZoom: MAP_MAX_ZOOM,
    maxNativeZoom: 18,
    attribution: 'Imagery &copy; Esri, Vantor, Earthstar Geographics and the GIS User Community',
  });
}

function createNightLightsLayer(opacity: number, zIndex = 2): L.TileLayer {
  return L.tileLayer(NASA_VIIRS_URL, {
    maxZoom: MAP_MAX_ZOOM,
    maxNativeZoom: 8,
    opacity,
    className: 'viirs-night-layer',
    attribution: NASA_VIIRS_ATTR,
    zIndex,
  });
}

function buildBaseLayersForStyle(style: PrecisionMapStyle): L.TileLayer[] {
  switch (style) {
    case 'satellite':
      return [createSatelliteLayer()];
    case 'hybrid':
      return [
        createSatelliteLayer(),
        L.tileLayer(`${ESRI_TILES}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, {
          maxZoom: MAP_MAX_ZOOM,
          maxNativeZoom: 18,
          opacity: 0.72,
        }),
        L.tileLayer(`${ESRI_TILES}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, {
          maxZoom: MAP_MAX_ZOOM,
          maxNativeZoom: 18,
          opacity: 0.92,
          attribution: `Reference data &copy; Esri, HERE, Garmin and the GIS User Community, ${OSM_CREDIT}`,
        }),
      ];
    case 'light':
      return [createStreetLayer()];
    case 'terrain':
      return [
        L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
          subdomains: 'abc',
          maxZoom: MAP_MAX_ZOOM,
          maxNativeZoom: 17,
          attribution: `${OSM_CREDIT}, SRTM &middot; &copy; OpenTopoMap (CC BY-SA)`,
        }),
      ];
    case 'night':
      return [createStreetLayer(true), createNightLightsLayer(0.88)];
    case 'dark':
    default:
      return [createStreetLayer(true)];
  }
}

function createPrecisionPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'precision-pin-icon',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `
      <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;cursor:grab;">
        <div style="position:absolute;width:28px;height:28px;border-radius:9999px;border:1.5px solid rgba(56,189,248,0.92);background:rgba(56,189,248,0.12);box-shadow:0 0 0 3px rgba(4,7,14,0.65);"></div>
        <div style="position:absolute;width:36px;height:1px;background:rgba(56,189,248,0.85);"></div>
        <div style="position:absolute;width:1px;height:36px;background:rgba(56,189,248,0.85);"></div>
        <div style="position:relative;width:7px;height:7px;border-radius:9999px;background:#38BDF8;border:1.5px solid #04070E;"></div>
      </div>
    `,
  });
}

function createObservatoryIcon(): L.DivIcon {
  return L.divIcon({
    className: 'obs-site-icon',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<div style="width:12px;height:12px;border-radius:9999px;border:1.5px solid #F59E0B;background:rgba(245,158,11,0.32);box-shadow:0 0 0 2px rgba(4,7,14,0.75);"></div>`,
  });
}

function createDarkSkyIcon(): L.DivIcon {
  return L.divIcon({
    className: 'ida-site-icon',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<div style="width:11px;height:11px;transform:rotate(45deg);border:1.5px solid #34D399;background:rgba(52,211,153,0.28);box-shadow:0 0 0 2px rgba(4,7,14,0.75);"></div>`,
  });
}

function chooseGraticuleStep(zoom: number): number {
  if (zoom <= 2) return 30;
  if (zoom <= 4) return 15;
  if (zoom <= 6) return 5;
  if (zoom <= 8) return 2;
  if (zoom <= 10) return 0.5;
  if (zoom <= 12) return 0.2;
  if (zoom <= 14) return 0.05;
  if (zoom <= 16) return 0.01;
  return 0.002;
}

function formatGraticuleDeg(val: number, isLat: boolean, step: number): string {
  const hemi = isLat ? (val >= 0 ? 'N' : 'S') : val >= 0 ? 'E' : 'W';
  const abs = Math.abs(val);
  if (abs < 1e-6) return isLat ? '0° EQ' : '0° PM';
  const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : step >= 0.01 ? 2 : 3;
  return `${abs.toFixed(digits)}°${hemi}`;
}

export const PrecisionWorldMap = forwardRef<PrecisionWorldMapHandle, PrecisionWorldMapProps>(
  function PrecisionWorldMap(
    {
      lang,
      pinCoord,
      mapStyle,
      overlays,
      observationDate,
      onPinCommit,
      onPinDragLive,
      onSelectObservatory,
      onSelectDarkSkyPlace,
      onHoverCoord,
      onZoomChange,
      onEclipseData,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const astroCanvasRef = useRef<HTMLCanvasElement>(null);
    const offscreenShadeRef = useRef<HTMLCanvasElement | null>(null);

    const mapRef = useRef<L.Map | null>(null);
    const baseGroupRef = useRef<L.LayerGroup | null>(null);
    const lightPollLayerRef = useRef<L.TileLayer | null>(null);
    const obsGroupRef = useRef<L.LayerGroup | null>(null);
    const idaGroupRef = useRef<L.LayerGroup | null>(null);
    const pinMarkerRef = useRef<L.Marker | null>(null);
    const eclipseCacheRef = useRef<{ epochHour: number; data: EclipseOverlayData } | null>(null);

    // Keep latest reactive props accessible inside Leaflet event callbacks without re-creating the map
    const latestRef = useRef({
      lang,
      pinCoord,
      mapStyle,
      overlays,
      observationDate,
      onPinCommit,
      onPinDragLive,
      onSelectObservatory,
      onSelectDarkSkyPlace,
      onHoverCoord,
      onZoomChange,
      onEclipseData,
    });
    latestRef.current = {
      lang,
      pinCoord,
      mapStyle,
      overlays,
      observationDate,
      onPinCommit,
      onPinDragLive,
      onSelectObservatory,
      onSelectDarkSkyPlace,
      onHoverCoord,
      onZoomChange,
      onEclipseData,
    };

    const redrawAstroOverlayRef = useRef<() => void>(() => {});

    // Imperative map navigation API
    useImperativeHandle(ref, () => ({
      zoomIn: () => {
        mapRef.current?.zoomIn();
      },
      zoomOut: () => {
        mapRef.current?.zoomOut();
      },
      recenterOnPin: (zoom?: number) => {
        const m = mapRef.current;
        if (!m) return;
        const { lat, lon } = latestRef.current.pinCoord;
        const targetZoom = zoom ?? Math.max(m.getZoom(), 9);
        m.flyTo([lat, lon], targetZoom, { duration: 0.75 });
      },
      resetGlobalView: () => {
        mapRef.current?.flyTo([18, 12], 2.2, { duration: 0.8 });
      },
      flyToCoord: (lat: number, lon: number, zoom = 12) => {
        mapRef.current?.flyTo([lat, lon], zoom, { duration: 0.85 });
      },
      fitBbox: (bbox: [number, number, number, number], fallbackLat: number, fallbackLon: number) => {
        const m = mapRef.current;
        if (!m) return;
        const [south, north, west, east] = bbox;
        const spanLat = Math.abs(north - south);
        const spanLon = Math.abs(east - west);
        if (spanLat < 0.002 && spanLon < 0.002) {
          m.flyTo([fallbackLat, fallbackLon], 16, { duration: 0.85 });
          return;
        }
        // Guard against antimeridian-wrapping bboxes
        if (spanLon > 180) {
          m.flyTo([fallbackLat, fallbackLon], 5, { duration: 0.85 });
          return;
        }
        m.flyToBounds(
          [
            [Math.max(-85, south), west],
            [Math.min(85, north), east],
          ],
          { padding: [48, 48], maxZoom: 16, duration: 0.85 }
        );
      },
      invalidateSize: () => {
        mapRef.current?.invalidateSize({ animate: false });
        redrawAstroOverlayRef.current();
      },
    }));

    // Initialize Leaflet map once on mount
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const initPin = latestRef.current.pinCoord;
      const map = L.map(container, {
        center: [initPin.lat, initPin.lon],
        zoom: 4,
        minZoom: 2,
        maxZoom: MAP_MAX_ZOOM,
        zoomControl: false, // We provide crisp floating astronomy HUD controls
        attributionControl: true,
        worldCopyJump: true, // Seamless antimeridian crossing
        maxBounds: [
          [-85.05, -540],
          [85.05, 540],
        ],
        maxBoundsViscosity: 0.85,
        wheelDebounceTime: 25,
        wheelPxPerZoomLevel: 85,
        zoomSnap: 0.25,
        zoomDelta: 1,
      });

      L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 140 }).addTo(map);

      const baseGroup = L.layerGroup().addTo(map);
      const obsGroup = L.layerGroup().addTo(map);
      const idaGroup = L.layerGroup().addTo(map);

      const pinMarker = L.marker([initPin.lat, initPin.lon], {
        icon: createPrecisionPinIcon(),
        draggable: true,
        title: lang === 'zh' ? '观测点，可拖动' : 'Selected location, draggable',
        alt: lang === 'zh' ? '观测点' : 'Selected location',
        zIndexOffset: 1000,
      }).addTo(map);

      pinMarker.on('drag', () => {
        const ll = pinMarker.getLatLng();
        const clampedLat = Math.max(-85.05, Math.min(85.05, ll.lat));
        const wrappedLon = wrapLon(ll.lng);
        latestRef.current.onPinDragLive?.(clampedLat, wrappedLon);
      });

      pinMarker.on('dragend', () => {
        const ll = pinMarker.getLatLng();
        const clampedLat = Math.max(-85.05, Math.min(85.05, ll.lat));
        const wrappedLon = wrapLon(ll.lng);
        pinMarker.setLatLng([clampedLat, wrappedLon]);
        latestRef.current.onPinCommit(clampedLat, wrappedLon, map.getZoom());
      });

      // Clean click places the pin; dragging/panning/pinch-zooming NEVER triggers click!
      map.on('click', (ev: L.LeafletMouseEvent) => {
        const clampedLat = Math.max(-85.05, Math.min(85.05, ev.latlng.lat));
        const wrappedLon = wrapLon(ev.latlng.lng);
        pinMarker.setLatLng([clampedLat, wrappedLon]);
        latestRef.current.onPinCommit(clampedLat, wrappedLon, map.getZoom());
      });

      map.on('mousemove', (ev: L.LeafletMouseEvent) => {
        const clampedLat = Math.max(-85.05, Math.min(85.05, ev.latlng.lat));
        latestRef.current.onHoverCoord?.({ lat: clampedLat, lon: wrapLon(ev.latlng.lng) });
      });
      map.on('mouseout', () => {
        latestRef.current.onHoverCoord?.(null);
      });

      mapRef.current = map;
      baseGroupRef.current = baseGroup;
      obsGroupRef.current = obsGroup;
      idaGroupRef.current = idaGroup;
      pinMarkerRef.current = pinMarker;

      // Dedicated real-time geospatial astronomical overlay renderer synced to Leaflet's exact projection
      const drawAstroCanvas = () => {
        const canvas = astroCanvasRef.current;
        if (!canvas) return;
        const size = map.getSize();
        const w = Math.max(1, Math.round(size.x));
        const h = Math.max(1, Math.round(size.y));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const bufW = Math.round(w * dpr);
        const bufH = Math.round(h * dpr);
        if (canvas.width !== bufW || canvas.height !== bufH) {
          canvas.width = bufW;
          canvas.height = bufH;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const { overlays: ov, observationDate: obsDate, lang: curLang } = latestRef.current;
        const zoom = map.getZoom();

        const needsShading =
          ov.terminator ||
          ov.civilTwilight ||
          ov.nauticalTwilight ||
          ov.astroTwilight ||
          ov.eclipses;

        const subSun = subsolarExactLatLon(obsDate);
        const [sx, sy, sz] = subsolarUnitVector(subSun);

        // Compute or reuse cached eclipse data for current hour
        let eclipseData: EclipseOverlayData | null = null;
        if (ov.eclipses) {
          const epochHour = Math.floor(obsDate.getTime() / 3_600_000);
          if (eclipseCacheRef.current?.epochHour === epochHour) {
            eclipseData = eclipseCacheRef.current.data;
          } else {
            eclipseData = computeEclipseMapOverlay(obsDate);
            eclipseCacheRef.current = { epochHour, data: eclipseData };
            latestRef.current.onEclipseData?.(eclipseData);
          }
        }

        // 1. Geographically locked Solar Terminator, Twilight Bands & Eclipse Visibility Shading
        if (needsShading) {
          const step = zoom <= 5 ? 5 : 7;
          const gw = Math.max(2, Math.ceil(w / step) + 1);
          const gh = Math.max(2, Math.ceil(h / step) + 1);

          let off = offscreenShadeRef.current;
          if (!off) {
            off = document.createElement('canvas');
            offscreenShadeRef.current = off;
          }
          if (off.width !== gw || off.height !== gh) {
            off.width = gw;
            off.height = gh;
          }
          const octx = off.getContext('2d');
          if (octx) {
            const img = octx.createImageData(gw, gh);
            const data = img.data;

            // Precompute latitude per row & longitude per column directly from Leaflet projection!
            const rowLatCos = new Float64Array(gh);
            const rowLatSin = new Float64Array(gh);
            for (let gy = 0; gy < gh; gy++) {
              const py = Math.min(h, gy * step);
              const ll = map.containerPointToLatLng([0, py]);
              const latR = Math.max(-85.05, Math.min(85.05, ll.lat)) * D2R;
              rowLatCos[gy] = Math.cos(latR);
              rowLatSin[gy] = Math.sin(latR);
            }

            const colLonCos = new Float64Array(gw);
            const colLonSin = new Float64Array(gw);
            for (let gx = 0; gx < gw; gx++) {
              const px = Math.min(w, gx * step);
              const ll = map.containerPointToLatLng([px, 0]);
              const lonR = ll.lng * D2R;
              colLonCos[gx] = Math.cos(lonR);
              colLonSin[gx] = Math.sin(lonR);
            }

            // Precompute eclipse unit vectors if active
            const hasLunar = Boolean(ov.eclipses && eclipseData?.lunar);
            const hasSolar = Boolean(ov.eclipses && eclipseData?.solar);
            const [lx, ly, lz] = hasLunar
              ? subsolarUnitVector({
                  lat: eclipseData!.lunar!.sublunarLat,
                  lon: eclipseData!.lunar!.sublunarLon,
                })
              : [0, 0, 0];
            const [ex, ey, ez] = hasSolar
              ? subsolarUnitVector({
                  lat: eclipseData!.solar!.peakLat,
                  lon: eclipseData!.solar!.peakLon,
                })
              : [0, 0, 0];
            const solarCosRad = hasSolar
              ? Math.cos(eclipseData!.solar!.penumbraRadiusDeg * D2R)
              : 1;

            const sinTerm = Math.sin(-0.833 * D2R);
            const sinCiv = Math.sin(-6 * D2R);
            const sinNaut = Math.sin(-12 * D2R);
            const sinAstro = Math.sin(-18 * D2R);

            for (let gy = 0; gy < gh; gy++) {
              const cl = rowLatCos[gy];
              const sl = rowLatSin[gy];
              const rowOff = gy * gw;
              for (let gx = 0; gx < gw; gx++) {
                const wx = cl * colLonCos[gx];
                const wy = sl;
                const wz = cl * colLonSin[gx];
                const sinAlt = wx * sx + wy * sy + wz * sz;

                let r = 0;
                let g = 0;
                let b = 0;
                let a = 0;

                if (sinAlt < sinTerm) {
                  if (sinAlt >= sinCiv) {
                    if (ov.civilTwilight) {
                      r = 245;
                      g = 158;
                      b = 11;
                      a = 48;
                    } else if (ov.terminator) {
                      r = 8;
                      g = 15;
                      b = 34;
                      a = 72;
                    }
                  } else if (sinAlt >= sinNaut) {
                    if (ov.nauticalTwilight) {
                      r = 37;
                      g = 99;
                      b = 235;
                      a = 70;
                    } else if (ov.terminator) {
                      r = 6;
                      g = 12;
                      b = 28;
                      a = 104;
                    }
                  } else if (sinAlt >= sinAstro) {
                    if (ov.astroTwilight) {
                      r = 67;
                      g = 56;
                      b = 202;
                      a = 90;
                    } else if (ov.terminator) {
                      r = 4;
                      g = 8;
                      b = 22;
                      a = 128;
                    }
                  } else if (ov.terminator || ov.astroTwilight) {
                    // True astronomical night (< -18 deg)
                    r = 2;
                    g = 5;
                    b = 14;
                    a = 136;
                  }
                }

                // Lunar Eclipse Visibility Hemisphere (Moon above horizon at peak)
                if (hasLunar) {
                  const lDot = wx * lx + wy * ly + wz * lz;
                  if (lDot > 0.0) {
                    const edge = lDot < 0.08 ? 0.55 : 0.2;
                    r = Math.min(255, Math.round(r * (1 - edge) + 239 * edge));
                    g = Math.min(255, Math.round(g * (1 - edge) + 68 * edge));
                    b = Math.min(255, Math.round(b * (1 - edge) + 68 * edge));
                    a = Math.max(a, lDot < 0.06 ? 115 : 52);
                  }
                }

                // Solar Eclipse Penumbral Visibility Zone
                if (hasSolar) {
                  const sDot = wx * ex + wy * ey + wz * ez;
                  if (sDot > solarCosRad) {
                    const edge = sDot < solarCosRad + 0.04 ? 0.65 : 0.24;
                    r = Math.min(255, Math.round(r * (1 - edge) + 250 * edge));
                    g = Math.min(255, Math.round(g * (1 - edge) + 204 * edge));
                    b = Math.min(255, Math.round(b * (1 - edge) + 21 * edge));
                    a = Math.max(a, sDot < solarCosRad + 0.03 ? 130 : 62);
                  }
                }

                const idx = (rowOff + gx) * 4;
                data[idx] = r;
                data[idx + 1] = g;
                data[idx + 2] = b;
                data[idx + 3] = a;
              }
            }
            octx.putImageData(img, 0, 0);
            ctx.save();
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(off, 0, 0, w, h);
            ctx.restore();
          }

          // Crisp solar terminator boundary curve (-0.833 deg) when terminator is toggled
          if (ov.terminator) {
            const subLatR = subSun.lat * D2R;
            const subLonDeg = subSun.lon;
            const tanDec = Math.tan(subLatR);
            if (Math.abs(tanDec) > 1e-4) {
              ctx.save();
              ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              let started = false;
              for (let px = 0; px <= w; px += 4) {
                const lonDeg = map.containerPointToLatLng([px, h / 2]).lng;
                const dLonR = (lonDeg - subLonDeg) * D2R;
                const termLat = Math.atan(-Math.cos(dLonR) / tanDec) * R2D;
                const pt = map.latLngToContainerPoint([
                  Math.max(-85, Math.min(85, termLat)),
                  lonDeg,
                ]);
                if (!started) {
                  ctx.moveTo(pt.x, pt.y);
                  started = true;
                } else {
                  ctx.lineTo(pt.x, pt.y);
                }
              }
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        // 2. Solar Eclipse Central Shadow Track & Peak Marker
        if (ov.eclipses && eclipseData?.solar && eclipseData.solar.centralPath.length > 1) {
          const path = eclipseData.solar.centralPath;
          ctx.save();
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.92)';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          // Draw across visible world copies (-360, 0, +360) for seamless antimeridian display
          for (const wrapShift of [-360, 0, 360]) {
            ctx.beginPath();
            let prevX: number | null = null;
            for (let i = 0; i < path.length; i++) {
              const p = path[i];
              const pt = map.latLngToContainerPoint([p.lat, p.lon + wrapShift]);
              if (prevX === null || Math.abs(pt.x - prevX) > w * 0.45) {
                ctx.moveTo(pt.x, pt.y);
              } else {
                ctx.lineTo(pt.x, pt.y);
              }
              prevX = pt.x;
            }
            ctx.stroke();
          }
          ctx.restore();
        }

        // 3. Adaptive Latitude & Longitude Graticule (with Equator, Tropics, Polar Circles)
        if (ov.graticule) {
          const step = chooseGraticuleStep(zoom);
          const bounds = map.getBounds();
          const minLat = Math.max(-85, Math.floor(bounds.getSouth() / step) * step);
          const maxLat = Math.min(85, Math.ceil(bounds.getNorth() / step) * step);
          const minLon = Math.floor(bounds.getWest() / step) * step;
          const maxLon = Math.ceil(bounds.getEast() / step) * step;

          ctx.save();
          ctx.font = '10px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';

          // Meridians (Longitude)
          for (let lon = minLon; lon <= maxLon + step * 0.5; lon += step) {
            const wrapped = wrapLon(lon);
            const pt = map.latLngToContainerPoint([0, lon]);
            if (pt.x < -2 || pt.x > w + 2) continue;
            const isPrime = Math.abs(wrapped) < 1e-4;
            const isAnti = Math.abs(Math.abs(wrapped) - 180) < 1e-4;
            ctx.strokeStyle = isPrime
              ? 'rgba(56, 189, 248, 0.42)'
              : isAnti
              ? 'rgba(245, 158, 11, 0.4)'
              : 'rgba(148, 163, 184, 0.18)';
            ctx.lineWidth = isPrime || isAnti ? 1.25 : 1;
            ctx.beginPath();
            ctx.moveTo(pt.x, 0);
            ctx.lineTo(pt.x, h);
            ctx.stroke();

            if (pt.x > 36 && pt.x < w - 56) {
              ctx.fillStyle = isPrime ? 'rgba(125, 211, 252, 0.85)' : 'rgba(148, 163, 184, 0.72)';
              ctx.fillText(formatGraticuleDeg(wrapped, false, step), pt.x + 4, h - 10);
            }
          }

          // Parallels (Latitude)
          for (let lat = minLat; lat <= maxLat + step * 0.5; lat += step) {
            const pt = map.latLngToContainerPoint([lat, 0]);
            if (pt.y < -2 || pt.y > h + 2) continue;
            const isEq = Math.abs(lat) < 1e-4;
            ctx.strokeStyle = isEq ? 'rgba(56, 189, 248, 0.45)' : 'rgba(148, 163, 184, 0.18)';
            ctx.lineWidth = isEq ? 1.25 : 1;
            ctx.beginPath();
            ctx.moveTo(0, pt.y);
            ctx.lineTo(w, pt.y);
            ctx.stroke();

            if (pt.y > 68 && pt.y < h - 36) {
              ctx.fillStyle = isEq ? 'rgba(125, 211, 252, 0.85)' : 'rgba(148, 163, 184, 0.72)';
              ctx.fillText(formatGraticuleDeg(lat, true, step), 8, pt.y - 4);
            }
          }

          // Tropics & Polar Circles at overview zooms
          if (zoom <= 6) {
            const specials = [
              { lat: 23.436, label: curLang === 'zh' ? '北回归线' : 'Tropic of Cancer' },
              { lat: -23.436, label: curLang === 'zh' ? '南回归线' : 'Tropic of Capricorn' },
              { lat: 66.564, label: curLang === 'zh' ? '北极圈' : 'Arctic Circle' },
              { lat: -66.564, label: curLang === 'zh' ? '南极圈' : 'Antarctic Circle' },
            ];
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.24)';
            for (const sp of specials) {
              const pt = map.latLngToContainerPoint([sp.lat, 0]);
              if (pt.y < 10 || pt.y > h - 10) continue;
              ctx.beginPath();
              ctx.moveTo(0, pt.y);
              ctx.lineTo(w, pt.y);
              ctx.stroke();
            }
          }

          ctx.restore();
        }

        // 4. Subsolar & Sublunar Zenith Points (across visible world copies)
        if (ov.subsolarSublunar) {
          const subMoon = sublunarExactLatLon(obsDate);
          ctx.save();
          ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, "Segoe UI", "PingFang SC", sans-serif';

          for (const wrapShift of [-360, 0, 360]) {
            // Subsolar point
            const sp = map.latLngToContainerPoint([subSun.lat, subSun.lon + wrapShift]);
            if (sp.x > -24 && sp.x < w + 24 && sp.y > -24 && sp.y < h + 24) {
              ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, 13, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#FBBF24';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fillStyle = '#FEF08A';
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, 3.2, 0, Math.PI * 2);
              ctx.fill();

              const sunLbl =
                curLang === 'zh'
                  ? `太阳直射 ${subSun.lat.toFixed(1)}°, ${subSun.lon.toFixed(1)}°`
                  : `Subsolar ${subSun.lat.toFixed(1)}°, ${subSun.lon.toFixed(1)}°`;
              ctx.fillStyle = '#FDE68A';
              ctx.fillText(sunLbl, sp.x + 12, sp.y + 4);
            }

            // Sublunar point
            const mp = map.latLngToContainerPoint([subMoon.lat, subMoon.lon + wrapShift]);
            if (mp.x > -24 && mp.x < w + 24 && mp.y > -24 && mp.y < h + 24) {
              ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
              ctx.beginPath();
              ctx.arc(mp.x, mp.y, 12, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#E2E8F0';
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(mp.x, mp.y, 6.5, 0, Math.PI * 2);
              ctx.stroke();
              ctx.fillStyle = '#F8FAFC';
              ctx.beginPath();
              ctx.arc(mp.x, mp.y, 2.8, 0, Math.PI * 2);
              ctx.fill();

              const moonLbl =
                curLang === 'zh'
                  ? `月球天顶 ${subMoon.lat.toFixed(1)}°, ${subMoon.lon.toFixed(1)}°`
                  : `Sublunar ${subMoon.lat.toFixed(1)}°, ${subMoon.lon.toFixed(1)}°`;
              ctx.fillStyle = '#E2E8F0';
              ctx.fillText(moonLbl, mp.x + 12, mp.y + 4);
            }
          }
          ctx.restore();
        }
      };

      redrawAstroOverlayRef.current = drawAstroCanvas;

      const onMapMoveOrZoom = () => {
        drawAstroCanvas();
        latestRef.current.onZoomChange?.(map.getZoom());
      };

      map.on('move', onMapMoveOrZoom);
      map.on('zoom', onMapMoveOrZoom);
      map.on('moveend', onMapMoveOrZoom);
      map.on('zoomend', onMapMoveOrZoom);
      map.on('resize', onMapMoveOrZoom);

      const ro = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
        drawAstroCanvas();
      });
      ro.observe(container);

      // Initial render
      latestRef.current.onZoomChange?.(map.getZoom());
      drawAstroCanvas();

      return () => {
        ro.disconnect();
        map.off();
        map.remove();
        mapRef.current = null;
        baseGroupRef.current = null;
        lightPollLayerRef.current = null;
        obsGroupRef.current = null;
        idaGroupRef.current = null;
        pinMarkerRef.current = null;
      };
    }, []);

    // Switch Base Map Tile Style dynamically (preserving exact zoom & coordinates)
    useEffect(() => {
      const baseGroup = baseGroupRef.current;
      if (!baseGroup) return;
      baseGroup.clearLayers();
      const layers = buildBaseLayersForStyle(mapStyle);
      for (const layer of layers) {
        layer.addTo(baseGroup);
      }
    }, [mapStyle]);

    // Toggle NASA GIBS VIIRS Light Pollution / Dark-Sky tile overlay independently
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;
      const shouldShowOverlay = overlays.lightPollution && mapStyle !== 'night';
      if (shouldShowOverlay) {
        if (!lightPollLayerRef.current) {
          lightPollLayerRef.current = createNightLightsLayer(0.72, 350);
        }
        if (!map.hasLayer(lightPollLayerRef.current)) {
          lightPollLayerRef.current.addTo(map);
        }
      } else if (lightPollLayerRef.current && map.hasLayer(lightPollLayerRef.current)) {
        map.removeLayer(lightPollLayerRef.current);
      }
    }, [overlays.lightPollution, mapStyle]);

    // Toggle Interactive Dark-Sky Observatories Layer
    useEffect(() => {
      const obsGroup = obsGroupRef.current;
      if (!obsGroup) return;
      obsGroup.clearLayers();
      if (!overlays.observatories) return;
      const icon = createObservatoryIcon();
      for (const site of DARK_SKY_OBSERVATORIES) {
        const title = lang === 'zh' ? site.nameZh : site.nameEn;
        const marker = L.marker([site.lat, site.lon], { icon, title, alt: title });
        const note = lang === 'zh' ? site.noteZh : site.noteEn;
        marker.bindTooltip(
          `<div style="font-weight:600;color:#FBBF24;">${title}</div><div style="color:#94A3B8;font-size:10px;margin-top:2px;">${note}</div>`,
          { direction: 'top', offset: [0, -6], className: 'astro-map-tooltip' }
        );
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          latestRef.current.onSelectObservatory(site);
        });
        marker.addTo(obsGroup);
      }
    }, [overlays.observatories, lang]);

    // Toggle Interactive International Dark Sky Places (IDA) Layer
    useEffect(() => {
      const idaGroup = idaGroupRef.current;
      if (!idaGroup) return;
      idaGroup.clearLayers();
      if (!overlays.darkSkyPlaces) return;
      const icon = createDarkSkyIcon();
      for (const place of DARK_SKY_PLACES) {
        const title = lang === 'zh' ? place.nameZh : place.nameEn;
        const marker = L.marker([place.lat, place.lon], { icon, title, alt: title });
        const sub =
          lang === 'zh'
            ? `IDA 认证暗夜${place.designation === 'Reserve' ? '保护区' : place.designation === 'Park' ? '公园' : '圣地'} (${place.certifiedYear})`
            : `IDA Dark Sky ${place.designation} (${place.certifiedYear})`;
        marker.bindTooltip(
          `<div style="font-weight:600;color:#34D399;">${title}</div><div style="color:#94A3B8;font-size:10px;margin-top:2px;">${sub}</div>`,
          { direction: 'top', offset: [0, -6], className: 'astro-map-tooltip' }
        );
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          latestRef.current.onSelectDarkSkyPlace(place);
        });
        marker.addTo(idaGroup);
      }
    }, [overlays.darkSkyPlaces, lang]);

    // Sync pin marker position cleanly when pinCoord changes from search/coords/GPS
    useEffect(() => {
      const marker = pinMarkerRef.current;
      if (!marker) return;
      const cur = marker.getLatLng();
      if (Math.abs(cur.lat - pinCoord.lat) > 1e-7 || Math.abs(wrapLon(cur.lng) - pinCoord.lon) > 1e-7) {
        marker.setLatLng([pinCoord.lat, pinCoord.lon]);
      }
    }, [pinCoord.lat, pinCoord.lon]);

    // Redraw astronomical overlays whenever toggles, simulation date, or language change
    useEffect(() => {
      redrawAstroOverlayRef.current();
    }, [overlays, observationDate, lang]);

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#1C1C1E]">
        {/* Genuine Tile-Based Interactive Leaflet Geospatial Viewport */}
        <div
          ref={containerRef}
          className="precision-map-container h-full w-full"
          aria-label={
            lang === 'zh'
              ? '高精度交互式全球天文观测地图'
              : 'High-precision interactive global astronomical map'
          }
        />

        {/* Geographically Locked Astronomical Canvas Overlay (Terminator, Twilight, Eclipses, Subsolar/Sublunar, Graticule) */}
        <canvas
          ref={astroCanvasRef}
          className="pointer-events-none absolute inset-0 z-[420] h-full w-full"
          aria-hidden="true"
        />
      </div>
    );
  }
);
