import { Maximize2, Minimize2, Plus } from 'lucide-react';
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type MapMouseEvent,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useRef } from 'react';

setWorkerUrl(maplibreWorkerUrl);
import type {
  CameraSettings,
  JooChiatLandmark,
  RoutedLeg,
  RouteStop,
  SunTelemetry,
} from '../types/photowalk.ts';
import { destinationLatLng } from '../utils/geo.ts';
import { computeOpticalFov } from '../utils/optics.ts';

interface Map2DPanelProps {
  isSplit: boolean;
  isHidden: boolean;
  rightOpen: boolean;
  center: { lat: number; lng: number };
  walkerLat: number;
  walkerLng: number;
  cameraHeadingDeg: number;
  cameraSettings: CameraSettings;
  telemetry: SunTelemetry;
  stops: RouteStop[];
  legs: RoutedLeg[];
  landmarks: JooChiatLandmark[];
  activeStopIndex: number;
  dropMode: boolean;
  onToggleDropMode: () => void;
  onToggleSplit: () => void;
  onSelectStop: (index: number) => void;
  onSelectLandmark: (landmark: JooChiatLandmark) => void;
  onMoveStop: (index: number, lat: number, lng: number) => void;
  onAddStopAt: (lat: number, lng: number) => void;
  onMoveWalker: (lat: number, lng: number) => void;
}

function applyReadableDarkPalette(map: MapLibreMap) {
  const safePaint = (
    layerId: string,
    prop: 'background-color' | 'fill-color' | 'fill-outline-color' | 'line-color',
    val: string,
  ) => {
    try {
      if (map.getLayer(layerId)) {
        map.setPaintProperty(layerId, prop, val);
      }
    } catch {
      // ignore layer mismatches across style updates
    }
  };

  safePaint('background', 'background-color', '#171b22');
  safePaint('water', 'fill-color', '#1a324d');
  safePaint('waterway', 'line-color', '#1a324d');
  safePaint('landuse_park', 'fill-color', '#21352a');
  safePaint('landcover_wood', 'fill-color', '#21352a');
  safePaint('building', 'fill-color', '#252b35');
  safePaint('building', 'fill-outline-color', '#343c4a');
  safePaint('highway_path', 'line-color', '#5d6776');
  safePaint('highway_minor', 'line-color', '#3c4350');
  safePaint('highway_major_casing', 'line-color', '#4f5869');
  safePaint('highway_major_inner', 'line-color', '#323844');
}

export function Map2DPanel(props: Map2DPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const loadedRef = useRef(false);
  const markersRef = useRef<Marker[]>([]);
  const lastFitKeyRef = useRef('');
  const propsRef = useRef(props);

  useEffect(() => {
    propsRef.current = props;
  });

  const syncGeoJsonLayers = useCallback(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const p = propsRef.current;

    const routeCoords: [number, number][] = [];
    if (p.legs.length > 0) {
      for (const leg of p.legs) {
        for (const c of leg.coordinates) routeCoords.push(c);
      }
    } else {
      for (const s of p.stops) routeCoords.push([s.lng, s.lat]);
    }
    const routeSrc = map.getSource('photowalk-route') as GeoJSONSource | undefined;
    routeSrc?.setData({
      type: 'FeatureCollection',
      features:
        routeCoords.length >= 2
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: routeCoords },
              },
            ]
          : [],
    });

    const rayLengthM = 520;
    const rays: Array<{
      type: 'Feature';
      properties: { color: string; width: number; opacity: number };
      geometry: { type: 'LineString'; coordinates: [[number, number], [number, number]] };
    }> = [];

    const pushRay = (az: number | null, color: string, width: number, opacity: number) => {
      if (az === null) return;
      const dest = destinationLatLng(p.walkerLat, p.walkerLng, az, rayLengthM);
      rays.push({
        type: 'Feature',
        properties: { color, width, opacity },
        geometry: {
          type: 'LineString',
          coordinates: [
            [p.walkerLng, p.walkerLat],
            [dest.lng, dest.lat],
          ],
        },
      });
    };

    pushRay(p.telemetry.sunTimes.sunriseAzimuthDeg, '#f2a93b', 2.4, 0.8);
    pushRay(p.telemetry.sunTimes.sunsetAzimuthDeg, '#e86f4a', 2.4, 0.8);
    pushRay(
      p.telemetry.azimuthDeg,
      '#ffd166',
      3.4,
      p.telemetry.altitudeDeg >= -1 ? 0.98 : 0.48,
    );
    if (p.telemetry.altitudeDeg > 0) {
      pushRay(p.telemetry.shadowAzimuthDeg, '#5b9bd5', 2.4, 0.88);
    }

    const raysSrc = map.getSource('photopills-rays') as GeoJSONSource | undefined;
    raysSrc?.setData({ type: 'FeatureCollection', features: rays });

    const fov = computeOpticalFov(
      p.cameraSettings.sensor,
      p.cameraSettings.focalLengthMm,
      p.cameraSettings.aspectRatio,
    );
    const fovDist = 220;
    const halfH = fov.hFovDeg * 0.5;
    const leftEdge = destinationLatLng(
      p.walkerLat,
      p.walkerLng,
      p.cameraHeadingDeg - halfH,
      fovDist,
    );
    const midEdge = destinationLatLng(
      p.walkerLat,
      p.walkerLng,
      p.cameraHeadingDeg,
      fovDist,
    );
    const rightEdge = destinationLatLng(
      p.walkerLat,
      p.walkerLng,
      p.cameraHeadingDeg + halfH,
      fovDist,
    );

    const fovSrc = map.getSource('camera-fov') as GeoJSONSource | undefined;
    fovSrc?.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [p.walkerLng, p.walkerLat],
                [leftEdge.lng, leftEdge.lat],
                [midEdge.lng, midEdge.lat],
                [rightEdge.lng, rightEdge.lat],
                [p.walkerLng, p.walkerLat],
              ],
            ],
          },
        },
      ],
    });

    const walkerSrc = map.getSource('walker-pos') as GeoJSONSource | undefined;
    walkerSrc?.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [p.walkerLng, p.walkerLat] },
        },
      ],
    });

    const lmSrc = map.getSource('joo-chiat-landmarks') as GeoJSONSource | undefined;
    lmSrc?.setData({
      type: 'FeatureCollection',
      features: p.landmarks.map((lm) => ({
        type: 'Feature',
        properties: { id: lm.id, name: lm.name },
        geometry: { type: 'Point', coordinates: [lm.lng, lm.lat] },
      })),
    });
  }, []);

  const fitMapToStops = useCallback((instant = false) => {
    const map = mapRef.current;
    if (!map) return;
    const p = propsRef.current;
    if (p.stops.length === 0) return;

    if (p.stops.length === 1) {
      map.flyTo({
        center: [p.stops[0].lng, p.stops[0].lat],
        zoom: p.isSplit ? 15.2 : 14.5,
        duration: instant ? 0 : 450,
      });
      return;
    }

    const bounds = new LngLatBounds();
    for (const s of p.stops) {
      bounds.extend([s.lng, s.lat]);
    }
    const padding = p.isSplit
      ? {
          top: 84,
          bottom: 138,
          left: 44,
          right: p.rightOpen && window.innerWidth > 920 ? 304 : 44,
        }
      : { top: 48, bottom: 30, left: 26, right: 26 };

    map.fitBounds(bounds, {
      padding,
      maxZoom: p.isSplit ? 15.4 : 14.5,
      duration: instant ? 0 : 500,
    });
  }, []);

  // Initialize single MapLibre instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const initialCenter = propsRef.current.center;
    const map = new MapLibreMap({
      container: el,
      style: 'https://tiles.openfreemap.org/styles/dark',
      center: [initialCenter.lng, initialCenter.lat],
      zoom: 14.2,
      attributionControl: false,
      canvasContextAttributes: {
        antialias: true,
        preserveDrawingBuffer: true,
      },
    });
    mapRef.current = map;

    map.on('error', () => {
      // Ignore transient tile cancellation errors during fast city switches
    });

    map.on('load', () => {
      loadedRef.current = true;
      applyReadableDarkPalette(map);

      map.addSource('photowalk-route', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'photowalk-route-casing',
        type: 'line',
        source: 'photowalk-route',
        paint: {
          'line-color': '#0b1411',
          'line-width': 6,
          'line-opacity': 0.85,
        },
      });
      map.addLayer({
        id: 'photowalk-route-line',
        type: 'line',
        source: 'photowalk-route',
        paint: {
          'line-color': '#3eb489',
          'line-width': 3.5,
          'line-opacity': 0.96,
        },
      });

      map.addSource('photopills-rays', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'photopills-rays-layer',
        type: 'line',
        source: 'photopills-rays',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['get', 'width'],
          'line-opacity': ['get', 'opacity'],
        },
      });

      map.addSource('camera-fov', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'camera-fov-fill',
        type: 'fill',
        source: 'camera-fov',
        paint: {
          'fill-color': '#3eb489',
          'fill-opacity': 0.24,
        },
      });
      map.addLayer({
        id: 'camera-fov-outline',
        type: 'line',
        source: 'camera-fov',
        paint: {
          'line-color': '#3eb489',
          'line-width': 1.6,
          'line-opacity': 0.9,
        },
      });

      map.addSource('walker-pos', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'walker-pos-ring',
        type: 'circle',
        source: 'walker-pos',
        paint: {
          'circle-radius': 7.5,
          'circle-color': '#ffffff',
          'circle-stroke-width': 2.5,
          'circle-stroke-color': '#3eb489',
        },
      });

      map.addSource('joo-chiat-landmarks', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: 'joo-chiat-landmarks-circle',
        type: 'circle',
        source: 'joo-chiat-landmarks',
        paint: {
          'circle-radius': 4.5,
          'circle-color': '#f2a93b',
          'circle-stroke-width': 1.2,
          'circle-stroke-color': '#101216',
          'circle-opacity': 0.9,
        },
      });

      syncGeoJsonLayers();
      fitMapToStops(true);
    });

    map.on('click', (e: MapMouseEvent) => {
      const p = propsRef.current;
      const lmHits = map.getLayer('joo-chiat-landmarks-circle')
        ? map.queryRenderedFeatures(e.point, { layers: ['joo-chiat-landmarks-circle'] })
        : [];
      if (lmHits.length > 0 && !p.dropMode) {
        const hitId = lmHits[0].properties?.id;
        const found = p.landmarks.find((l) => l.id === hitId);
        if (found) {
          p.onSelectLandmark(found);
          return;
        }
      }
      if (p.dropMode) {
        p.onAddStopAt(e.lngLat.lat, e.lngLat.lng);
      } else {
        p.onMoveWalker(e.lngLat.lat, e.lngLat.lng);
      }
    });

    const resizeObs = new ResizeObserver(() => {
      map.resize();
      map.triggerRepaint();
    });
    resizeObs.observe(el);

    return () => {
      resizeObs.disconnect();
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      loadedRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [syncGeoJsonLayers, fitMapToStops]);

  // Fit bounds when city changes or Split Map toggles (with post-transition resize)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const key = `${props.center.lat.toFixed(4)}:${props.center.lng.toFixed(4)}:${props.isSplit}:${props.rightOpen}`;
    if (lastFitKeyRef.current !== key) {
      lastFitKeyRef.current = key;
      if (loadedRef.current) {
        map.resize();
        fitMapToStops(false);
      }
      const t = window.setTimeout(() => {
        if (!loadedRef.current) return;
        map.resize();
        fitMapToStops(true);
        syncGeoJsonLayers();
      }, 280);
      return () => window.clearTimeout(t);
    }
  }, [
    props.center.lat,
    props.center.lng,
    props.isSplit,
    props.rightOpen,
    fitMapToStops,
    syncGeoJsonLayers,
  ]);

  // Sync GeoJSON sources whenever telemetry, route, walker, landmarks, or camera changes
  useEffect(() => {
    syncGeoJsonLayers();
  }, [
    syncGeoJsonLayers,
    props.stops,
    props.legs,
    props.landmarks,
    props.walkerLat,
    props.walkerLng,
    props.cameraHeadingDeg,
    props.cameraSettings,
    props.telemetry,
  ]);

  // Sync Draggable Numbered Stop Markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = props.stops.map((stop, idx) => {
      const isActive = idx === props.activeStopIndex;
      const el = document.createElement('button');
      el.type = 'button';
      el.title = `${idx + 1}. ${stop.name}`;
      el.style.width = '22px';
      el.style.height = '22px';
      el.style.borderRadius = '50%';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.style.fontSize = '11px';
      el.style.fontWeight = '700';
      el.style.cursor = 'pointer';
      el.style.background = isActive ? '#f2a93b' : '#161a20';
      el.style.color = isActive ? '#101216' : '#f2f0eb';
      el.style.border = `2px solid ${isActive ? '#ffffff' : '#3eb489'}`;
      el.style.boxShadow = '0 2px 6px rgba(0,0,0,0.6)';
      el.textContent = String(idx + 1);

      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        propsRef.current.onSelectStop(idx);
      });

      const marker = new Marker({ element: el, draggable: true })
        .setLngLat([stop.lng, stop.lat])
        .addTo(map);

      marker.on('dragend', () => {
        const ll = marker.getLngLat();
        propsRef.current.onMoveStop(idx, ll.lat, ll.lng);
      });

      return marker;
    });
  }, [props.stops, props.activeStopIndex]);

  return (
    <div className={`map-panel ${props.isHidden ? 'is-hidden' : ''}`} data-testid="map-2d-panel">
      <div className="map-panel-toolbar">
        <button
          type="button"
          className={`pill-btn ${props.dropMode ? 'is-route-active' : ''}`}
          onClick={props.onToggleDropMode}
          title="Click map to drop a new photowalk stop"
        >
          <Plus size={13} />
          <span>{props.dropMode ? 'Tap Map to Place' : 'Drop Stop'}</span>
        </button>

        <button
          type="button"
          className="icon-btn"
          style={{
            background: 'rgba(18, 20, 24, 0.85)',
            border: '1px solid rgba(255,255,255,0.14)',
          }}
          onClick={props.onToggleSplit}
          title={props.isSplit ? 'Minimize map to PiP' : 'Expand to Split Map view'}
        >
          {props.isSplit ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
        </button>
      </div>

      <div ref={containerRef} className="map-panel-canvas" />

      <div className="map-legend-strip">
        <span style={{ color: '#ffd166' }}>● Sun</span>
        <span style={{ color: '#f2a93b' }}>● Rise</span>
        <span style={{ color: '#e86f4a' }}>● Set</span>
        <span style={{ color: '#5b9bd5' }}>● Shadow</span>
        <span style={{ color: '#3eb489' }}>▲ FOV</span>
      </div>
    </div>
  );
}
