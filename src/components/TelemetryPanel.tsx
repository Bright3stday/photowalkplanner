import { Camera, Sun, X } from 'lucide-react';
import type {
  AspectRatioKey,
  AtmospherePreset,
  CameraSettings,
  CanyonSettings,
  CompositionGuide,
  SensorFormat,
  SunTelemetry,
} from '../types/photowalk.ts';
import { DEG2RAD } from '../utils/geo.ts';
import { computeOpticalFov, FOCAL_PRESETS_MM, SENSOR_SPECS } from '../utils/optics.ts';
import { formatMinutesHHMM } from '../utils/solar.ts';

interface TelemetryPanelProps {
  open: boolean;
  telemetry: SunTelemetry;
  atmosphere: AtmospherePreset;
  cameraHeadingDeg: number;
  cameraSettings: CameraSettings;
  canyonSettings: CanyonSettings;
  onClose: () => void;
  onChangeAtmosphere: (a: AtmospherePreset) => void;
  onJumpToMinutes: (minutes: number) => void;
  onUpdateCamera: (patch: Partial<CameraSettings>) => void;
  onChangeCanyon: (next: CanyonSettings) => void;
}

const ATMOSPHERES: Array<{ id: AtmospherePreset; label: string }> = [
  { id: 'clear', label: 'Clear' },
  { id: 'hazy', label: 'Hazy' },
  { id: 'cloudy', label: 'Cloudy' },
  { id: 'overcast', label: 'Overcast' },
];

const ASPECTS: AspectRatioKey[] = ['3:2', '4:3', '16:9', '4:5', '1:1'];
const GUIDES: Array<{ id: CompositionGuide; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'thirds', label: 'Thirds' },
  { id: 'golden', label: 'Golden' },
  { id: 'crosshair', label: 'Level' },
];
const EYE_HEIGHTS = [
  { label: '0.5m Low', value: 0.5 },
  { label: '1.65m Eye', value: 1.65 },
  { label: '3.5m Bridge', value: 3.5 },
  { label: '18m Roof', value: 18 },
];

export function TelemetryPanel({
  open,
  telemetry,
  atmosphere,
  cameraHeadingDeg,
  cameraSettings,
  canyonSettings,
  onClose,
  onChangeAtmosphere,
  onJumpToMinutes,
  onUpdateCamera,
  onChangeCanyon,
}: TelemetryPanelProps) {
  const fov = computeOpticalFov(
    cameraSettings.sensor,
    cameraSettings.focalLengthMm,
    cameraSettings.aspectRatio,
  );

  // Polar SVG coordinates for mini Sun-vs-Camera compass
  const cx = 34;
  const cy = 34;
  const r = 24;
  const sunRad = telemetry.azimuthDeg * DEG2RAD;
  const sunX = cx + Math.sin(sunRad) * r;
  const sunY = cy - Math.cos(sunRad) * r;

  const shRad = telemetry.shadowAzimuthDeg * DEG2RAD;
  const shX = cx + Math.sin(shRad) * (r * 0.78);
  const shY = cy - Math.cos(shRad) * (r * 0.78);

  const halfFovRad = Math.min(60, fov.hFovDeg * 0.5) * DEG2RAD;
  const camLeftRad = cameraHeadingDeg * DEG2RAD - halfFovRad;
  const camRightRad = cameraHeadingDeg * DEG2RAD + halfFovRad;
  const wedgePath = `M ${cx} ${cy} L ${cx + Math.sin(camLeftRad) * r} ${cy - Math.cos(camLeftRad) * r} A ${r} ${r} 0 0 1 ${cx + Math.sin(camRightRad) * r} ${cy - Math.cos(camRightRad) * r} Z`;

  return (
    <aside
      className={`telemetry-panel hud-panel ${open ? '' : 'is-collapsed'}`}
      aria-label="Solar Telemetry and Camera Optics"
    >
      <div className="panel-header">
        <div className="panel-title-row">
          <Sun size={14} color="#f2a93b" />
          <span>Light &amp; Optics</span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Collapse Telemetry Panel">
          <X size={14} />
        </button>
      </div>

      <div className="telemetry-body hud-scroll">
        {/* Solar Phase + Metrics */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
            <span className="section-label">Solar Ephemeris</span>
            <span className="phase-chip">
              <span className="badge-dot" style={{ background: telemetry.phase.color }} />
              <span>{telemetry.phase.shortLabel}</span>
            </span>
          </div>

          <div className="telemetry-metrics-grid">
            <div className="metric-cell">
              <div className="metric-label">Azimuth / Alt</div>
              <div className="metric-value mono">
                {Math.round(telemetry.azimuthDeg)}° {telemetry.cardinal} ·{' '}
                {telemetry.altitudeDeg >= 0 ? '+' : ''}
                {telemetry.altitudeDeg.toFixed(1)}°
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-label">Color Temp / EV</div>
              <div className="metric-value mono">
                {telemetry.kelvin}K · EV {telemetry.evEstimate}
              </div>
            </div>
            <div className="metric-cell" style={{ gridColumn: '1 / -1' }}>
              <div className="metric-label">Shadow Cast (10m building)</div>
              <div className="metric-value mono" style={{ fontSize: 12 }}>
                {telemetry.shadowRatio !== null
                  ? `${telemetry.shadowRatio.toFixed(1)}× (${Math.round(telemetry.shadowRatio * 10)}m → ${Math.round(telemetry.shadowAzimuthDeg)}°)`
                  : 'Sun below horizon (ambient sky)'}
              </div>
            </div>
          </div>
        </div>

        {/* Mini Sun vs Camera Compass */}
        <div className="compass-relation-card">
          <svg width="68" height="68" viewBox="0 0 68 68" style={{ flexShrink: 0 }}>
            <circle cx={cx} cy={cy} r={r} fill="rgba(0,0,0,0.28)" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />
            <text x={cx} y="7.5" textAnchor="middle" fill="#e86f4a" fontSize="8" fontWeight="700">
              N
            </text>
            <path d={wedgePath} fill="rgba(62, 180, 137, 0.25)" stroke="#3eb489" strokeWidth="1" />
            {telemetry.altitudeDeg > 0 && (
              <line x1={cx} y1={cy} x2={shX} y2={shY} stroke="#5b9bd5" strokeWidth="1.5" strokeDasharray="3 2" />
            )}
            <line x1={cx} y1={cy} x2={sunX} y2={sunY} stroke="#f2a93b" strokeWidth="1.5" />
            <circle
              cx={sunX}
              cy={sunY}
              r="4.2"
              fill={telemetry.altitudeDeg >= -0.5 ? '#f2a93b' : '#5b9bd5'}
              stroke="#121418"
              strokeWidth="1"
            />
            <circle cx={cx} cy={cy} r="2.5" fill="#f2f0eb" />
          </svg>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#f2f0eb' }}>
              {telemetry.subjectLighting.label}
            </div>
            <div style={{ fontSize: 10.5, color: '#9ca0a8', marginTop: 2 }}>
              {telemetry.subjectLighting.description}
            </div>
          </div>
        </div>

        {/* Atmosphere Conditions */}
        <div>
          <div className="section-label" style={{ marginBottom: 5 }}>
            Sky Atmosphere
          </div>
          <div className="chip-grid">
            {ATMOSPHERES.map((a) => (
              <button
                key={a.id}
                type="button"
                className={`choice-chip ${atmosphere === a.id ? 'is-selected' : ''}`}
                onClick={() => onChangeAtmosphere(a.id)}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>

        {/* Clickable Solar Windows */}
        <div>
          <div className="section-label" style={{ marginBottom: 5 }}>
            Jump to Light Window
          </div>
          <div className="solar-windows-grid">
            {telemetry.windows.map((w) => (
              <button
                key={w.id}
                type="button"
                disabled={w.minutes === null}
                className="solar-window-chip"
                onClick={() => w.minutes !== null && onJumpToMinutes(w.minutes)}
                title={w.label}
              >
                <span className="solar-window-label" style={{ color: w.color }}>
                  {w.shortLabel}
                </span>
                <span className="solar-window-time mono">
                  {w.minutes !== null ? formatMinutesHHMM(w.minutes) : '—'}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Street Canyon Settings (feeds facadeLight & facadeWindows) */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <span className="section-label">Street Canyon</span>
            <span className="mono" style={{ fontSize: 10.5, color: '#9ca0a8' }}>
              H/W {(canyonSettings.oppositeHeightM / canyonSettings.canyonWidthM).toFixed(2)}
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
            <span className="field-label">Canyon Width</span>
            <span className="mono" style={{ fontSize: 11, color: '#f2a93b', fontWeight: 600 }}>
              {canyonSettings.canyonWidthM} m
            </span>
          </div>
          <input
            id="canyon-width-slider"
            type="range"
            min={8}
            max={20}
            step={1}
            value={canyonSettings.canyonWidthM}
            onChange={(e) =>
              onChangeCanyon({
                ...canyonSettings,
                canyonWidthM: Number(e.target.value),
              })
            }
            className="precision-slider"
            aria-label="Canyon width in meters"
            style={{ marginBottom: 8 }}
          />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
            <span className="field-label">Opposite Row Height</span>
            <span className="mono" style={{ fontSize: 11, color: '#f2a93b', fontWeight: 600 }}>
              {canyonSettings.oppositeHeightM} m
            </span>
          </div>
          <input
            id="opposite-height-slider"
            type="range"
            min={6}
            max={20}
            step={1}
            value={canyonSettings.oppositeHeightM}
            onChange={(e) =>
              onChangeCanyon({
                ...canyonSettings,
                oppositeHeightM: Number(e.target.value),
              })
            }
            className="precision-slider"
            aria-label="Opposite row height in meters"
          />
        </div>

        {/* Virtual Camera & Optics */}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
            <span className="panel-title-row" style={{ fontSize: 11.5 }}>
              <Camera size={13} color="#f2a93b" />
              <span>Virtual Camera</span>
            </span>
            <span className="mono" style={{ fontSize: 10.5, color: '#9ca0a8' }}>
              {fov.hFovDeg.toFixed(0)}°×{fov.vFovDeg.toFixed(0)}°
            </span>
          </div>

          <div className="toggle-row" style={{ marginTop: 4 }}>
            <span>Viewfinder EVF frame</span>
            <button
              type="button"
              role="switch"
              aria-checked={cameraSettings.viewfinderVisible}
              className={`switch-btn ${cameraSettings.viewfinderVisible ? 'is-on' : ''}`}
              onClick={() =>
                onUpdateCamera({ viewfinderVisible: !cameraSettings.viewfinderVisible })
              }
            >
              <span className="switch-knob" />
            </button>
          </div>

          <div className="toggle-row" style={{ marginTop: 6 }}>
            <span>3D sky sun path arc</span>
            <button
              type="button"
              role="switch"
              aria-checked={cameraSettings.showSunArc}
              className={`switch-btn ${cameraSettings.showSunArc ? 'is-on' : ''}`}
              onClick={() => onUpdateCamera({ showSunArc: !cameraSettings.showSunArc })}
            >
              <span className="switch-knob" />
            </button>
          </div>

          <div className="toggle-row" style={{ marginTop: 6, marginBottom: 8 }}>
            <span>3D facade photo pins</span>
            <button
              type="button"
              role="switch"
              aria-checked={cameraSettings.showPhotoPins}
              className={`switch-btn ${cameraSettings.showPhotoPins ? 'is-on' : ''}`}
              onClick={() => onUpdateCamera({ showPhotoPins: !cameraSettings.showPhotoPins })}
            >
              <span className="switch-knob" />
            </button>
          </div>

          <div className="section-label" style={{ marginBottom: 4 }}>
            Sensor Format
          </div>
          <div className="chip-grid" style={{ marginBottom: 8 }}>
            {(Object.keys(SENSOR_SPECS) as SensorFormat[]).map((s) => (
              <button
                key={s}
                type="button"
                className={`choice-chip ${cameraSettings.sensor === s ? 'is-selected' : ''}`}
                onClick={() => onUpdateCamera({ sensor: s })}
              >
                {SENSOR_SPECS[s].shortLabel}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <span className="section-label">Focal Length</span>
            <span className="mono" style={{ fontSize: 11.5, color: '#f2a93b', fontWeight: 600 }}>
              {cameraSettings.focalLengthMm}mm
            </span>
          </div>
          <input
            type="range"
            min={14}
            max={200}
            step={1}
            value={cameraSettings.focalLengthMm}
            onChange={(e) => onUpdateCamera({ focalLengthMm: Number(e.target.value) })}
            className="precision-slider"
            style={{ marginBottom: 6 }}
          />
          <div className="chip-grid" style={{ marginBottom: 8 }}>
            {FOCAL_PRESETS_MM.map((f) => (
              <button
                key={f}
                type="button"
                className={`choice-chip mono ${cameraSettings.focalLengthMm === f ? 'is-selected' : ''}`}
                onClick={() => onUpdateCamera({ focalLengthMm: f })}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="section-label" style={{ marginBottom: 4 }}>
            Aspect &amp; Guides
          </div>
          <div className="chip-grid" style={{ marginBottom: 6 }}>
            {ASPECTS.map((ar) => (
              <button
                key={ar}
                type="button"
                className={`choice-chip mono ${cameraSettings.aspectRatio === ar ? 'is-selected' : ''}`}
                onClick={() => onUpdateCamera({ aspectRatio: ar })}
              >
                {ar}
              </button>
            ))}
          </div>
          <div className="chip-grid" style={{ marginBottom: 8 }}>
            {GUIDES.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`choice-chip ${cameraSettings.compositionGuide === g.id ? 'is-selected' : ''}`}
                onClick={() => onUpdateCamera({ compositionGuide: g.id })}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="section-label" style={{ marginBottom: 4 }}>
            Camera Height
          </div>
          <div className="chip-grid">
            {EYE_HEIGHTS.map((eh) => (
              <button
                key={eh.value}
                type="button"
                className={`choice-chip ${Math.abs(cameraSettings.eyeHeightM - eh.value) < 0.1 ? 'is-selected' : ''}`}
                onClick={() => onUpdateCamera({ eyeHeightM: eh.value })}
              >
                {eh.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
