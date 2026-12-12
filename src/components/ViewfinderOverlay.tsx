import { useEffect, useRef, useState } from 'react';
import type { CameraSettings, SunTelemetry } from '../types/photowalk.ts';
import { normalizeHeadingDeg, normalizeSigned180 } from '../utils/geo.ts';
import {
  computeOpticalFov,
  computeViewfinderBox,
  SENSOR_SPECS,
  type SafeInsets,
} from '../utils/optics.ts';
import { azimuthToCardinal } from '../utils/solar.ts';

interface ViewfinderOverlayProps {
  cameraSettings: CameraSettings;
  cameraHeadingDeg: number;
  cameraPitchDeg: number;
  telemetry: SunTelemetry;
  safeInsets?: SafeInsets;
}

export function ViewfinderOverlay({
  cameraSettings,
  cameraHeadingDeg,
  cameraPitchDeg,
  telemetry,
  safeInsets,
}: ViewfinderOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 960, height: 640 });

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const update = () => {
      setSize({
        width: el.clientWidth || 960,
        height: el.clientHeight || 640,
      });
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  if (!cameraSettings.viewfinderVisible) return null;

  const box = computeViewfinderBox(
    size.width,
    size.height,
    cameraSettings.aspectRatio,
    safeInsets,
  );
  const fov = computeOpticalFov(
    cameraSettings.sensor,
    cameraSettings.focalLengthMm,
    cameraSettings.aspectRatio,
  );
  const spec = SENSOR_SPECS[cameraSettings.sensor];

  // Compass tape ticks within +/- 55 degrees of current heading
  const tapeWidth = Math.min(360, box.width * 0.82);
  const tapeHalfDeg = 55;
  const pxPerDeg = tapeWidth / (tapeHalfDeg * 2);
  const baseDeg = Math.floor((cameraHeadingDeg - tapeHalfDeg) / 5) * 5;
  const ticks: Array<{ deg: number; x: number; label: string | null; major: boolean }> = [];

  for (let d = baseDeg; d <= cameraHeadingDeg + tapeHalfDeg + 5; d += 5) {
    const rel = normalizeSigned180(d - cameraHeadingDeg);
    if (Math.abs(rel) > tapeHalfDeg) continue;
    const norm = Math.round(normalizeHeadingDeg(d));
    const major = norm % 15 === 0;
    let label: string | null = null;
    if (norm === 0) label = 'N';
    else if (norm === 45) label = 'NE';
    else if (norm === 90) label = 'E';
    else if (norm === 135) label = 'SE';
    else if (norm === 180) label = 'S';
    else if (norm === 225) label = 'SW';
    else if (norm === 270) label = 'W';
    else if (norm === 315) label = 'NW';
    else if (norm % 30 === 0) label = String(norm);
    ticks.push({
      deg: norm,
      x: tapeWidth * 0.5 + rel * pxPerDeg,
      label,
      major,
    });
  }

  const sunRel = normalizeSigned180(telemetry.azimuthDeg - cameraHeadingDeg);
  const sunX = tapeWidth * 0.5 + Math.max(-tapeHalfDeg, Math.min(tapeHalfDeg, sunRel)) * pxPerDeg;
  const sunOffEdge = Math.abs(sunRel) > tapeHalfDeg;

  const pitchOffsetPx = Math.max(-36, Math.min(36, cameraPitchDeg * 1.1));

  return (
    <div ref={hostRef} className="evf-layer" aria-hidden="true">
      {/* Aspect Ratio Letterboxing / Pillarboxing Matte */}
      <div className="evf-matte" style={{ top: 0, left: 0, right: 0, height: box.top }} />
      <div
        className="evf-matte"
        style={{ top: box.top + box.height, left: 0, right: 0, bottom: 0 }}
      />
      <div
        className="evf-matte"
        style={{ top: box.top, left: 0, width: box.left, height: box.height }}
      />
      <div
        className="evf-matte"
        style={{
          top: box.top,
          left: box.left + box.width,
          right: 0,
          height: box.height,
        }}
      />

      {/* Inscribed Framing Box */}
      <div
        className="evf-frame"
        style={{
          left: box.left,
          top: box.top,
          width: box.width,
          height: box.height,
        }}
      >
        <span className="evf-corner tl" />
        <span className="evf-corner tr" />
        <span className="evf-corner bl" />
        <span className="evf-corner br" />

        {/* Composition Grids */}
        {cameraSettings.compositionGuide !== 'none' && (
          <svg
            width="100%"
            height="100%"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            style={{ position: 'absolute', inset: 0 }}
          >
            {cameraSettings.compositionGuide === 'thirds' && (
              <g stroke="rgba(255,255,255,0.22)" strokeWidth="0.24" vectorEffect="non-scaling-stroke">
                <line x1="33.33" y1="0" x2="33.33" y2="100" />
                <line x1="66.67" y1="0" x2="66.67" y2="100" />
                <line x1="0" y1="33.33" x2="100" y2="33.33" />
                <line x1="0" y1="66.67" x2="100" y2="66.67" />
              </g>
            )}
            {cameraSettings.compositionGuide === 'golden' && (
              <g stroke="rgba(242,169,59,0.28)" strokeWidth="0.24" vectorEffect="non-scaling-stroke">
                <line x1="38.2" y1="0" x2="38.2" y2="100" />
                <line x1="61.8" y1="0" x2="61.8" y2="100" />
                <line x1="0" y1="38.2" x2="100" y2="38.2" />
                <line x1="0" y1="61.8" x2="100" y2="61.8" />
              </g>
            )}
            {cameraSettings.compositionGuide === 'crosshair' && (
              <g stroke="rgba(255,255,255,0.34)" strokeWidth="0.3" vectorEffect="non-scaling-stroke">
                <line x1="46" y1="50" x2="54" y2="50" />
                <line x1="50" y1="45" x2="50" y2="55" />
                <circle cx="50" cy="50" r="2.2" fill="none" />
              </g>
            )}
          </svg>
        )}

        {/* Horizon Pitch Gauge in Center */}
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: 84,
            height: 2,
            transform: `translate(-50%, calc(-50% + ${pitchOffsetPx}px))`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ width: 22, height: 1, background: 'rgba(242, 240, 235, 0.5)' }} />
          <span
            className="mono"
            style={{
              fontSize: 9.5,
              color: Math.abs(cameraPitchDeg) < 1 ? '#3eb489' : 'rgba(242, 240, 235, 0.72)',
              textShadow: '0 1px 2px rgba(0,0,0,0.8)',
            }}
          >
            {cameraPitchDeg >= 0 ? `+${Math.round(cameraPitchDeg)}°` : `${Math.round(cameraPitchDeg)}°`}
          </span>
          <span style={{ width: 22, height: 1, background: 'rgba(242, 240, 235, 0.5)' }} />
        </div>

        {/* Top Heading Compass Tape */}
        <div className="evf-compass-tape" style={{ width: tapeWidth }}>
          <svg width={tapeWidth} height={30}>
            {ticks.map((t, i) => (
              <g key={`${t.deg}-${i}`} transform={`translate(${t.x}, 0)`}>
                <line
                  x1={0}
                  y1={t.major ? 19 : 23}
                  x2={0}
                  y2={29}
                  stroke={t.major ? 'rgba(242,240,235,0.62)' : 'rgba(255,255,255,0.28)'}
                  strokeWidth={1}
                />
                {t.label && (
                  <text
                    x={0}
                    y={13}
                    textAnchor="middle"
                    fill={t.label === 'N' ? '#e86f4a' : '#d2d5dc'}
                    fontSize={9.5}
                    fontFamily="JetBrains Mono, monospace"
                    fontWeight={t.label.length <= 2 ? 700 : 500}
                  >
                    {t.label}
                  </text>
                )}
              </g>
            ))}

            {/* Sun Direction Indicator Diamond */}
            <g transform={`translate(${sunX}, 22)`}>
              <polygon
                points="0,-5 4.5,0 0,5 -4.5,0"
                fill={telemetry.altitudeDeg >= -0.5 ? '#f2a93b' : '#5b9bd5'}
                opacity={sunOffEdge ? 0.55 : 1}
              />
            </g>

            {/* Center Heading Index Triangle */}
            <polygon
              points={`${tapeWidth * 0.5 - 4},0 ${tapeWidth * 0.5 + 4},0 ${tapeWidth * 0.5},5`}
              fill="#f2f0eb"
            />
          </svg>
        </div>

        {/* Bottom EVF Optical Readout */}
        <div className="evf-readout-bar mono">
          <span>
            {cameraSettings.focalLengthMm}mm
            {box.width >= 520 &&
            cameraSettings.sensor !== 'full-frame' &&
            cameraSettings.sensor !== 'smartphone'
              ? ` (${fov.equiv35mm}mm)`
              : ''}
          </span>
          {box.width >= 480 && (
            <>
              <span style={{ color: '#6c717b' }}>·</span>
              <span>{spec.shortLabel}</span>
            </>
          )}
          {box.width >= 340 && (
            <>
              <span style={{ color: '#6c717b' }}>·</span>
              <span>
                {box.width < 520
                  ? `${Math.round(fov.hFovDeg)}°×${Math.round(fov.vFovDeg)}°`
                  : `${fov.hFovDeg.toFixed(1)}°×${fov.vFovDeg.toFixed(1)}°`}
              </span>
            </>
          )}
          <span style={{ color: '#6c717b' }}>·</span>
          <span style={{ color: telemetry.phase.color }}>{telemetry.kelvin}K</span>
          <span style={{ color: '#6c717b' }}>·</span>
          <span>
            {Math.round(normalizeHeadingDeg(cameraHeadingDeg))}° {azimuthToCardinal(cameraHeadingDeg)}
          </span>
          <span style={{ color: '#6c717b' }}>·</span>
          <span style={{ color: '#f2a93b' }}>{telemetry.subjectLighting.shortLabel}</span>
        </div>
      </div>
    </div>
  );
}
