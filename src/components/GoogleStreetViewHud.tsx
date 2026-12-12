import { AlertCircle, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { loadGoogleMapsScript } from '../services/googleMaps.ts';
import type {
  CameraSettings,
  RouteStop,
  SunPathSample,
  SunTelemetry,
  WalkTimeline,
} from '../types/photowalk.ts';
import { drawArSolarOverlay } from '../utils/arProjection.ts';
import { normalizeHeadingDeg } from '../utils/geo.ts';
import { computeOpticalFov } from '../utils/optics.ts';

interface GoogleStreetViewHudProps {
  apiKey: string;
  walkerLat: number;
  walkerLng: number;
  cameraHeadingDeg: number;
  cameraPitchDeg: number;
  cameraSettings: CameraSettings;
  telemetry: SunTelemetry;
  dayPath: SunPathSample[];
  stops: RouteStop[];
  timeline: WalkTimeline;
  onLookChange: (headingDeg: number, pitchDeg: number) => void;
  onMoveWalker: (lat: number, lng: number) => void;
  onFallbackToOsm: () => void;
}

export function GoogleStreetViewHud(props: GoogleStreetViewHudProps) {
  const panoHostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const panoRef = useRef<any>(null);
  const internalSyncRef = useRef(false);

  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [simulateTint, setSimulateTint] = useState(true);

  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });

  useEffect(() => {
    let mounted = true;
    const host = panoHostRef.current;
    if (!host || !props.apiKey.trim()) return;

    const initState = propsRef.current;
    loadGoogleMapsScript(props.apiKey)
      .then((google) => {
        if (!mounted || !host) return;
        const svService = new google.maps.StreetViewService();
        const pano = new google.maps.StreetViewPanorama(host, {
          position: { lat: initState.walkerLat, lng: initState.walkerLng },
          pov: { heading: initState.cameraHeadingDeg, pitch: initState.cameraPitchDeg },
          zoom: 1,
          addressControl: false,
          fullscreenControl: false,
          motionTracking: false,
          enableCloseButton: false,
        });
        panoRef.current = pano;

        svService.getPanorama(
          { location: { lat: initState.walkerLat, lng: initState.walkerLng }, radius: 120 },
          (_data: any, svStatus: string) => {
            if (!mounted) return;
            if (svStatus === 'OK') {
              setStatus('ready');
            } else {
              setStatus('unavailable');
            }
          },
        );

        pano.addListener('pov_changed', () => {
          if (internalSyncRef.current) return;
          const pov = pano.getPov();
          if (pov) {
            propsRef.current.onLookChange(
              normalizeHeadingDeg(pov.heading),
              Math.max(-55, Math.min(75, pov.pitch)),
            );
          }
        });

        pano.addListener('position_changed', () => {
          if (internalSyncRef.current) return;
          const pos = pano.getPosition();
          if (pos) {
            propsRef.current.onMoveWalker(pos.lat(), pos.lng());
          }
        });
      })
      .catch((err) => {
        if (!mounted) return;
        setStatus('error');
        setErrorMsg((err as Error).message || 'Could not initialize Google Street View');
      });

    return () => {
      mounted = false;
      panoRef.current = null;
    };
  }, [props.apiKey]);

  // Sync walker position updates into Street View
  useEffect(() => {
    const pano = panoRef.current;
    if (!pano) return;
    const pos = pano.getPosition?.();
    if (
      !pos ||
      Math.abs(pos.lat() - props.walkerLat) > 0.0001 ||
      Math.abs(pos.lng() - props.walkerLng) > 0.0001
    ) {
      internalSyncRef.current = true;
      pano.setPosition({ lat: props.walkerLat, lng: props.walkerLng });
      window.setTimeout(() => {
        internalSyncRef.current = false;
      }, 60);
    }
  }, [props.walkerLat, props.walkerLng]);

  // Draw synchronized Sun Path HUD canvas on top of Street View
  useEffect(() => {
    const host = panoHostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(300, host.clientWidth);
      const h = Math.max(300, host.clientHeight);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const fov = computeOpticalFov(
        props.cameraSettings.sensor,
        props.cameraSettings.focalLengthMm,
        props.cameraSettings.aspectRatio,
      );
      drawArSolarOverlay(ctx, {
        width: w,
        height: h,
        headingDeg: props.cameraHeadingDeg,
        pitchDeg: props.cameraPitchDeg,
        hFovDeg: fov.hFovDeg,
        vFovDeg: fov.vFovDeg,
        telemetry: props.telemetry,
        dayPath: props.dayPath,
        walkerLat: props.walkerLat,
        walkerLng: props.walkerLng,
        stops: props.stops,
        timeline: props.timeline,
        drawSimulatedBackdrop: false,
      });
      ctx.restore();
    };

    render();
    const obs = new ResizeObserver(render);
    obs.observe(host);
    return () => obs.disconnect();
  }, [
    props.walkerLat,
    props.walkerLng,
    props.cameraHeadingDeg,
    props.cameraPitchDeg,
    props.cameraSettings,
    props.telemetry,
    props.dayPath,
    props.stops,
    props.timeline,
  ]);

  const alt = props.telemetry.altitudeDeg;
  const panoFilter = !simulateTint
    ? 'none'
    : alt < -3
      ? 'brightness(0.45) saturate(0.85) hue-rotate(18deg)'
      : alt <= 6
        ? 'sepia(0.28) saturate(1.22) brightness(0.92)'
        : 'none';

  return (
    <div className="sv-container">
      <div ref={panoHostRef} className="sv-pano" style={{ filter: panoFilter }} />
      <canvas ref={canvasRef} className="sv-sun-hud-canvas" />

      <div className="sv-status-banner">
        {status === 'unavailable' || status === 'error' ? (
          <>
            <AlertCircle size={14} color="#e86f4a" />
            <span>
              {status === 'unavailable'
                ? 'No Street View panorama at this pedestrian spot.'
                : errorMsg}
            </span>
            <button type="button" className="pill-btn is-active" onClick={props.onFallbackToOsm}>
              Switch to OSM 3D
            </button>
          </>
        ) : (
          <>
            <Sun size={14} color="#f2a93b" />
            <span>Street View + Sun Path HUD</span>
            <button
              type="button"
              className={`pill-btn ${simulateTint ? 'is-active' : ''}`}
              onClick={() => setSimulateTint((v) => !v)}
            >
              {simulateTint ? 'Light Tint On' : 'Raw Pano'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
