import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Footprints,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { useState } from 'react';
import type { RouteStop, SunTelemetry, WalkTimeline } from '../types/photowalk.ts';
import { formatUtcOffset } from '../utils/geo.ts';
import { getStopProgress01 } from '../utils/routeTimeline.ts';
import {
  formatMinutesHHMM,
  getDailyLightGradientCss,
  shiftDateStr,
} from '../utils/solar.ts';

interface TimeWalkDockProps {
  dateStr: string;
  minutesOfDay: number;
  utcOffsetMinutes: number;
  telemetry: SunTelemetry;
  stops: RouteStop[];
  timeline: WalkTimeline;
  activeStopIndex: number;
  routeProgress: number;
  isPlayingWalk: boolean;
  isPlayingSolar: boolean;
  onChangeMinutes: (minutes: number) => void;
  onChangeDate: (dateStr: string) => void;
  onScrubRoute: (progress01: number) => void;
  onToggleWalkPlay: () => void;
  onToggleSolarPlay: () => void;
  onSelectStop: (index: number) => void;
}

const SEASONAL_QUICK = [
  { label: 'Mar Eq', monthDay: '03-20' },
  { label: 'Jun Sol', monthDay: '06-21' },
  { label: 'Sep Eq', monthDay: '09-22' },
  { label: 'Dec Sol', monthDay: '12-21' },
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  const mon = SHORT_MONTHS[m - 1];
  return mon && Number.isFinite(d) ? `${mon} ${d}` : dateStr;
}

export function TimeWalkDock({
  dateStr,
  minutesOfDay,
  utcOffsetMinutes,
  telemetry,
  stops,
  timeline,
  activeStopIndex,
  routeProgress,
  isPlayingWalk,
  isPlayingSolar,
  onChangeMinutes,
  onChangeDate,
  onScrubRoute,
  onToggleWalkPlay,
  onToggleSolarPlay,
  onSelectStop,
}: TimeWalkDockProps) {
  const [mobileDateOpen, setMobileDateOpen] = useState(false);

  const gradientCss = getDailyLightGradientCss(telemetry.sunTimes);
  const year = dateStr.slice(0, 4) || '2026';

  const tickPct = (m: number | null) =>
    m === null ? null : `${Math.max(0, Math.min(100, (m / 1440) * 100)).toFixed(2)}%`;

  const sunrisePct = tickPct(telemetry.sunTimes.sunrise);
  const noonPct = tickPct(telemetry.sunTimes.solarNoon);
  const sunsetPct = tickPct(telemetry.sunTimes.sunset);

  const currentDistKm = ((routeProgress * timeline.totalDistanceM) / 1000).toFixed(2);
  const totalDistKm = (timeline.totalDistanceM / 1000).toFixed(2);

  return (
    <section className="time-walk-dock hud-panel" aria-label="Time and Route Simulation Controls">
      {/* Walk Progress Scrubber (when >= 2 stops) */}
      {stops.length >= 2 && (
        <div className="dock-row">
          <button
            id="play-walk-btn"
            type="button"
            className={`dock-play-btn ${isPlayingWalk ? 'is-playing' : ''}`}
            onClick={onToggleWalkPlay}
            title="Walk smoothly along planned route"
          >
            {isPlayingWalk ? <Pause size={12} /> : <Play size={12} />}
            <Footprints size={12} />
          </button>

          <button
            type="button"
            className="icon-btn"
            style={{ width: 24, height: 24 }}
            onClick={() => onSelectStop(Math.max(0, activeStopIndex - 1))}
            title="Previous stop"
            aria-label="Previous stop"
          >
            <SkipBack size={12} />
          </button>

          <div className="route-track-wrap">
            {timeline.stops.map((s, idx) => (
              <span
                key={s.stopId}
                className="route-track-dot"
                style={{
                  left: `${getStopProgress01(timeline, idx) * 100}%`,
                  background: idx === activeStopIndex ? '#f2a93b' : '#3eb489',
                }}
              />
            ))}
            <input
              id="route-progress-slider"
              type="range"
              min={0}
              max={1000}
              value={Math.round(routeProgress * 1000)}
              onChange={(e) => onScrubRoute(Number(e.target.value) / 1000)}
              className="precision-slider"
              aria-label="Route walking progress"
            />
          </div>

          <button
            type="button"
            className="icon-btn"
            style={{ width: 24, height: 24 }}
            onClick={() => onSelectStop(Math.min(stops.length - 1, activeStopIndex + 1))}
            title="Next stop"
            aria-label="Next stop"
          >
            <SkipForward size={12} />
          </button>

          <div className="dock-time-readout mono" style={{ fontSize: 11, color: '#3eb489' }}>
            <span className="dist-full">
              {currentDistKm}/{totalDistKm}km
            </span>
            <span className="dist-short">
              {activeStopIndex + 1}/{stops.length}
            </span>
          </div>
        </div>
      )}

      {/* 24-Hour Solar Light-Band Scrubber */}
      <div className="dock-row">
        <button
          id="play-solar-btn"
          type="button"
          className={`dock-play-btn ${isPlayingSolar ? 'is-playing' : ''}`}
          onClick={onToggleSolarPlay}
          title="Animate sunlight across the day (Space)"
        >
          {isPlayingSolar ? <Pause size={12} /> : <Play size={12} />}
          <span>Day</span>
        </button>

        <div className="solar-band-wrap">
          <div className="solar-band-track" style={{ background: gradientCss }} />
          {sunrisePct && (
            <span
              className="solar-band-tick"
              style={{ left: sunrisePct, background: '#f2a93b' }}
              title="Sunrise"
            />
          )}
          {noonPct && (
            <span
              className="solar-band-tick"
              style={{ left: noonPct, background: '#f2f0eb', opacity: 0.7 }}
              title="Solar Noon"
            />
          )}
          {sunsetPct && (
            <span
              className="solar-band-tick"
              style={{ left: sunsetPct, background: '#e86f4a' }}
              title="Sunset"
            />
          )}
          <input
            id="solar-time-slider"
            type="range"
            min={0}
            max={1439}
            step={1}
            value={Math.round(((minutesOfDay % 1440) + 1440) % 1440)}
            onChange={(e) => onChangeMinutes(Number(e.target.value))}
            className="solar-band-input"
            aria-label="Simulate time of day"
          />
        </div>

        <button
          id="mobile-date-toggle-btn"
          type="button"
          className={`dock-date-toggle mono ${mobileDateOpen ? 'is-active' : ''}`}
          onClick={() => setMobileDateOpen((v) => !v)}
          aria-label="Toggle date and season controls"
          title="Select date or solstice"
        >
          <Calendar size={11} />
          <span>{formatShortDate(dateStr)}</span>
        </button>

        <div className="dock-time-readout mono">
          <span className="badge-dot" style={{ background: telemetry.phase.color }} />
          <span>{formatMinutesHHMM(minutesOfDay)}</span>
        </div>
      </div>

      {/* Date & Seasonal Quick Controls */}
      <div className={`dock-date-row ${mobileDateOpen ? 'is-mobile-open' : ''}`}>
        <div className="dock-date-controls">
          <button
            type="button"
            className="step-mini-btn"
            onClick={() => onChangeDate(shiftDateStr(dateStr, -1))}
            title="Previous day"
          >
            <ChevronLeft size={12} />
          </button>
          <input
            type="date"
            className="date-input-pill mono"
            value={dateStr}
            onChange={(e) => e.target.value && onChangeDate(e.target.value)}
            aria-label="Simulation date"
          />
          <button
            type="button"
            className="step-mini-btn"
            onClick={() => onChangeDate(shiftDateStr(dateStr, 1))}
            title="Next day"
          >
            <ChevronRight size={12} />
          </button>
          <span className="mono" style={{ fontSize: 10.5, color: '#6c717b', marginLeft: 4 }}>
            {formatUtcOffset(utcOffsetMinutes)}
          </span>
        </div>

        <div className="dock-date-controls">
          {SEASONAL_QUICK.map((sq) => {
            const targetDate = `${year}-${sq.monthDay}`;
            return (
              <button
                key={sq.label}
                type="button"
                className={`choice-chip ${dateStr === targetDate ? 'is-selected' : ''}`}
                style={{ padding: '2px 6px', fontSize: 10 }}
                onClick={() => onChangeDate(targetDate)}
              >
                {sq.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
