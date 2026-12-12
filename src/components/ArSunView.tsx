import { Compass, LocateFixed, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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

interface ArSunViewProps {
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
}

export function ArSunView({
  walkerLat,
  walkerLng,
  cameraHeadingDeg,
  cameraPitchDeg,
  cameraSettings,
  telemetry,
  dayPath,
  stops,
  timeline,
  onLookChange,
  onMoveWalker,
}: ArSunViewProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hasLiveCamera, setHasLiveCamera] = useState(false);
  const [sensorActive, setSensorActive] = useState(false);

  // Attempt live rear camera stream cleanly; fall back gracefully on desktop
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;

    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
        .then((s) => {
          if (cancelled) {
            s.getTracks().forEach((t) => t.stop());
            return;
          }
          stream = s;
          if (videoRef.current) {
            videoRef.current.srcObject = s;
            videoRef.current.play().catch(() => undefined);
          }
          setHasLiveCamera(true);
        })
        .catch(() => {
          setHasLiveCamera(false);
        });
    }

    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Device orientation compass listener when enabled (prefer absolute on Android Chrome)
  useEffect(() => {
    if (!sensorActive) return;
    let receivedAbsolute = false;
    const handleEvent = (e: DeviceOrientationEvent, isAbsoluteSource: boolean) => {
      const webkitHeading = (e as unknown as { webkitCompassHeading?: number }).webkitCompassHeading;
      if (typeof webkitHeading === 'number') {
        onLookChange(
          normalizeHeadingDeg(webkitHeading),
          Math.max(-55, Math.min(75, (e.beta ?? 90) - 90)),
        );
        return;
      }
      if (isAbsoluteSource || e.absolute) {
        receivedAbsolute = true;
      } else if (receivedAbsolute) {
        return;
      }
      if (typeof e.alpha === 'number') {
        const heading = normalizeHeadingDeg(360 - e.alpha);
        const pitch =
          typeof e.beta === 'number' ? Math.max(-55, Math.min(75, e.beta - 90)) : cameraPitchDeg;
        onLookChange(heading, pitch);
      }
    };
    const onOrient = (e: DeviceOrientationEvent) => handleEvent(e, false);
    const onOrientAbs = (e: Event) => handleEvent(e as DeviceOrientationEvent, true);
    window.addEventListener('deviceorientationabsolute', onOrientAbs);
    window.addEventListener('deviceorientation', onOrient);
    return () => {
      window.removeEventListener('deviceorientationabsolute', onOrientAbs);
      window.removeEventListener('deviceorientation', onOrient);
    };
  }, [sensorActive, cameraPitchDeg, onLookChange]);

  // Draw AR canvas frame
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(300, stage.clientWidth);
      const h = Math.max(300, stage.clientHeight);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const fov = computeOpticalFov(
        cameraSettings.sensor,
        cameraSettings.focalLengthMm,
        cameraSettings.aspectRatio,
      );
      drawArSolarOverlay(ctx, {
        width: w,
        height: h,
        headingDeg: cameraHeadingDeg,
        pitchDeg: cameraPitchDeg,
        hFovDeg: fov.hFovDeg,
        vFovDeg: fov.vFovDeg,
        telemetry,
        dayPath,
        walkerLat,
        walkerLng,
        stops,
        timeline,
        drawSimulatedBackdrop: !hasLiveCamera,
      });
      ctx.restore();
    };

    render();
    const obs = new ResizeObserver(render);
    obs.observe(stage);
    return () => obs.disconnect();
  }, [
    walkerLat,
    walkerLng,
    cameraHeadingDeg,
    cameraPitchDeg,
    cameraSettings,
    telemetry,
    dayPath,
    stops,
    timeline,
    hasLiveCamera,
  ]);

  // Pointer drag aiming on desktop / touch
  const dragRef = useRef<{ active: boolean; x: number; y: number; h: number; p: number }>({
    active: false,
    x: 0,
    y: 0,
    h: 0,
    p: 0,
  });

  const handleEnableCompass = async () => {
    const devOri = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOri?.requestPermission === 'function') {
      try {
        const res = await devOri.requestPermission();
        if (res === 'granted') setSensorActive(true);
      } catch {
        setSensorActive(false);
      }
    } else {
      setSensorActive((v) => !v);
    }
  };

  const handleGpsLocate = () => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        onMoveWalker(pos.coords.latitude, pos.coords.longitude);
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  return (
    <div
      ref={stageRef}
      className="ar-stage"
      data-testid="ar-sun-view"
      onPointerDown={(e) => {
        dragRef.current = {
          active: true,
          x: e.clientX,
          y: e.clientY,
          h: cameraHeadingDeg,
          p: cameraPitchDeg,
        };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.x;
        const dy = e.clientY - dragRef.current.y;
        onLookChange(
          normalizeHeadingDeg(dragRef.current.h - dx * 0.22),
          Math.max(-55, Math.min(75, dragRef.current.p + dy * 0.18)),
        );
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
    >
      {hasLiveCamera && (
        <video ref={videoRef} className="ar-video" playsInline muted autoPlay />
      )}
      <canvas ref={canvasRef} className="ar-overlay-canvas" />

      <div className="ar-controls-bar" onPointerDown={(e) => e.stopPropagation()}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#f2f0eb' }}>
          <Video size={13} color={hasLiveCamera ? '#3eb489' : '#f2a93b'} />
          <span>{hasLiveCamera ? 'Live AR Camera' : 'Simulated AR Horizon · Drag to aim'}</span>
        </span>
        <button
          type="button"
          className={`pill-btn ${sensorActive ? 'is-active' : ''}`}
          onClick={handleEnableCompass}
        >
          <Compass size={12} />
          <span>{sensorActive ? 'Compass On' : 'Compass'}</span>
        </button>
        <button type="button" className="pill-btn" onClick={handleGpsLocate} title="Use GPS location">
          <LocateFixed size={12} />
          <span>GPS</span>
        </button>
      </div>
    </div>
  );
}
