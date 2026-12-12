import {
  ArrowDown,
  ArrowUp,
  Crosshair,
  Download,
  FileJson,
  Plus,
  Route,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useRef } from 'react';
import type { RouteStop, WalkTimeline } from '../types/photowalk.ts';
import { formatUtcOffset } from '../utils/geo.ts';
import { formatMinutesHHMM, parseHHMMToMinutes } from '../utils/solar.ts';

interface RouteSidebarProps {
  open: boolean;
  dateStr: string;
  startMinutes: number;
  utcOffsetMinutes: number;
  walkingSpeedKmh: number;
  syncSunToRoute: boolean;
  stops: RouteStop[];
  timeline: WalkTimeline;
  activeStopIndex: number;
  isRouting: boolean;
  onClose: () => void;
  onChangeDate: (dateStr: string) => void;
  onChangeStartMinutes: (minutes: number) => void;
  onChangeUtcOffset: (offset: number) => void;
  onChangeSpeed: (kmh: number) => void;
  onToggleSyncSun: () => void;
  onSelectStop: (index: number) => void;
  onUpdateStop: (index: number, patch: Partial<RouteStop>) => void;
  onSaveFramingToStop: (index: number) => void;
  onMoveStopOrder: (index: number, dir: -1 | 1) => void;
  onDeleteStop: (index: number) => void;
  onAddStopHere: () => void;
  onExportGpx: () => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
}

const UTC_OFFSETS = [
  -480, -420, -360, -300, -240, -180, 0, 60, 120, 180, 240, 330, 420, 480, 540, 600, 720,
];

export function RouteSidebar({
  open,
  dateStr,
  startMinutes,
  utcOffsetMinutes,
  walkingSpeedKmh,
  syncSunToRoute,
  stops,
  timeline,
  activeStopIndex,
  isRouting,
  onClose,
  onChangeDate,
  onChangeStartMinutes,
  onChangeUtcOffset,
  onChangeSpeed,
  onToggleSyncSun,
  onSelectStop,
  onUpdateStop,
  onSaveFramingToStop,
  onMoveStopOrder,
  onDeleteStop,
  onAddStopHere,
  onExportGpx,
  onExportJson,
  onImportJsonFile,
}: RouteSidebarProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);

  const distKm = (timeline.totalDistanceM / 1000).toFixed(2);
  const totalMins = Math.round(timeline.totalMinutes);

  return (
    <aside
      className={`route-sidebar hud-panel ${open ? '' : 'is-collapsed'}`}
      aria-label="Route & Time-Synced Itinerary"
    >
      <div className="panel-header">
        <div className="panel-title-row">
          <Route size={14} color="#3eb489" />
          <span>PhotoWalk Route</span>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Collapse Route Panel">
          <X size={14} />
        </button>
      </div>

      {/* Walk Schedule Controls */}
      <div className="sidebar-section">
        <div className="section-label">Walk Schedule</div>
        <div className="schedule-grid">
          <label className="field-group">
            <span className="field-label">Date</span>
            <input
              type="date"
              className="compact-input mono"
              value={dateStr}
              onChange={(e) => e.target.value && onChangeDate(e.target.value)}
            />
          </label>
          <label className="field-group">
            <span className="field-label">Start Time</span>
            <input
              type="time"
              className="compact-input mono"
              value={formatMinutesHHMM(startMinutes)}
              onChange={(e) => {
                const parsed = parseHHMMToMinutes(e.target.value);
                if (parsed !== null) onChangeStartMinutes(parsed);
              }}
            />
          </label>
          <label className="field-group">
            <span className="field-label">Timezone</span>
            <select
              className="compact-select mono"
              value={utcOffsetMinutes}
              onChange={(e) => onChangeUtcOffset(Number(e.target.value))}
            >
              {!UTC_OFFSETS.includes(utcOffsetMinutes) && (
                <option value={utcOffsetMinutes}>{formatUtcOffset(utcOffsetMinutes)}</option>
              )}
              {UTC_OFFSETS.map((off) => (
                <option key={off} value={off}>
                  {formatUtcOffset(off)}
                </option>
              ))}
            </select>
          </label>
          <label className="field-group">
            <span className="field-label">Pace ({walkingSpeedKmh.toFixed(1)} km/h)</span>
            <input
              type="range"
              min={2.4}
              max={6.5}
              step={0.1}
              value={walkingSpeedKmh}
              onChange={(e) => onChangeSpeed(Number(e.target.value))}
              className="precision-slider"
              style={{ marginTop: 8 }}
            />
          </label>
        </div>

        <div className="toggle-row">
          <span>Auto-sync sun as you walk</span>
          <button
            id="sync-sun-toggle"
            type="button"
            role="switch"
            aria-checked={syncSunToRoute}
            className={`switch-btn ${syncSunToRoute ? 'is-on' : ''}`}
            onClick={onToggleSyncSun}
          >
            <span className="switch-knob" />
          </button>
        </div>
      </div>

      {/* Route Summary */}
      <div className="route-summary-bar mono">
        <span>
          {stops.length} stops · {distKm} km
        </span>
        <span>
          {totalMins}m total {isRouting ? '· routing…' : ''}
        </span>
      </div>

      {/* Stops List */}
      <div className="stops-list hud-scroll">
        {stops.map((stop, idx) => {
          const sched = timeline.stops[idx];
          const isActive = idx === activeStopIndex;
          return (
            <div
              key={stop.id}
              className={`stop-card ${isActive ? 'is-active' : ''}`}
              onClick={() => onSelectStop(idx)}
            >
              <div className="stop-card-top">
                <span className="stop-index-badge mono">{idx + 1}</span>
                <input
                  type="text"
                  className="stop-name-input"
                  value={stop.name}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => onUpdateStop(idx, { name: e.target.value })}
                />
              </div>

              {sched && (
                <div className="stop-meta-row">
                  <span className="mono" style={{ color: '#f2f0eb' }}>
                    {formatMinutesHHMM(sched.arriveMinutes)}
                    {stop.dwellMinutes > 0 ? `–${formatMinutesHHMM(sched.departMinutes)}` : ''}
                  </span>
                  <span className="phase-chip">
                    <span
                      className="badge-dot"
                      style={{ background: sched.arrivalPhase.color }}
                    />
                    <span>{sched.arrivalPhase.shortLabel}</span>
                  </span>
                </div>
              )}

              <textarea
                className="stop-notes-input"
                placeholder="Shot framing & lighting notes…"
                value={stop.notes}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => onUpdateStop(idx, { notes: e.target.value })}
              />

              <div className="stop-actions-row" onClick={(e) => e.stopPropagation()}>
                <div className="dwell-stepper">
                  <span>Dwell</span>
                  <button
                    type="button"
                    className="step-mini-btn"
                    onClick={() =>
                      onUpdateStop(idx, { dwellMinutes: Math.max(0, stop.dwellMinutes - 5) })
                    }
                    title="Decrease dwell by 5 minutes"
                  >
                    −
                  </button>
                  <span className="mono">{stop.dwellMinutes}m</span>
                  <button
                    type="button"
                    className="step-mini-btn"
                    onClick={() =>
                      onUpdateStop(idx, { dwellMinutes: Math.min(90, stop.dwellMinutes + 5) })
                    }
                    title="Increase dwell by 5 minutes"
                  >
                    +
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onSaveFramingToStop(idx)}
                    title="Save current camera position, heading & focal length to this stop"
                  >
                    <Crosshair size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={idx === 0}
                    onClick={() => onMoveStopOrder(idx, -1)}
                    title="Move stop earlier"
                  >
                    <ArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={idx === stops.length - 1}
                    onClick={() => onMoveStopOrder(idx, 1)}
                    title="Move stop later"
                  >
                    <ArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={stops.length <= 1}
                    onClick={() => onDeleteStop(idx)}
                    title="Remove stop"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="sidebar-footer">
        <button
          id="add-stop-here-btn"
          type="button"
          className="primary-action-btn"
          onClick={onAddStopHere}
        >
          <Plus size={14} />
          <span>Add Stop at Camera</span>
        </button>

        <div className="footer-btn-row">
          <button type="button" className="secondary-action-btn" onClick={onExportGpx}>
            <Download size={12} />
            <span>GPX</span>
          </button>
          <button type="button" className="secondary-action-btn" onClick={onExportJson}>
            <FileJson size={12} />
            <span>JSON</span>
          </button>
          <button
            type="button"
            className="secondary-action-btn"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={12} />
            <span>Import</span>
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportJsonFile(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>
    </aside>
  );
}
