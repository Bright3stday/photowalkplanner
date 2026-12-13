import type {
  PhotowalkPreset,
  RoutedLeg,
  RouteStop,
  StopSchedule,
  WalkTimeline,
} from '../types/photowalk.ts';
import { bearingDeg, haversineMeters, normalizeHeadingDeg } from './geo.ts';
import { formatMinutesHHMM, getSunTelemetry } from './solar.ts';

export function buildWalkTimeline(
  stops: RouteStop[],
  legs: RoutedLeg[],
  startMinutes: number,
  walkingSpeedKmh: number,
  dateStr: string,
  utcOffsetMinutes: number,
): WalkTimeline {
  const speedMetersPerMin = Math.max(10, (walkingSpeedKmh * 1000) / 60);
  const schedules: StopSchedule[] = [];

  let cursorMinutes = startMinutes;
  let cumulativeDistanceM = 0;
  let totalWalkMinutes = 0;
  let totalDwellMinutes = 0;

  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    if (i > 0) {
      const prev = stops[i - 1];
      const matchingLeg = legs.find(
        (l) => l.fromStopId === prev.id && l.toStopId === stop.id,
      );
      const dist =
        matchingLeg?.distanceMeters ?? haversineMeters(prev.lat, prev.lng, stop.lat, stop.lng);
      const walkMins = dist / speedMetersPerMin;
      cumulativeDistanceM += dist;
      totalWalkMinutes += walkMins;
      cursorMinutes += walkMins;
    }

    const arriveMinutes = cursorMinutes;
    const dwell = Math.max(0, stop.dwellMinutes);
    const departMinutes = arriveMinutes + dwell;
    if (i < stops.length - 1) {
      cursorMinutes = departMinutes;
    } else {
      cursorMinutes = departMinutes;
    }
    totalDwellMinutes += dwell;

    const tel = getSunTelemetry(
      dateStr,
      arriveMinutes,
      stop.lat,
      stop.lng,
      utcOffsetMinutes,
      'clear',
      stop.headingDeg,
    );

    schedules.push({
      stopId: stop.id,
      arriveMinutes,
      departMinutes,
      cumulativeDistanceM,
      arrivalPhase: tel.phase,
      arrivalSunAzimuthDeg: tel.azimuthDeg,
      arrivalSunAltitudeDeg: tel.altitudeDeg,
    });
  }

  return {
    stops: schedules,
    totalDistanceM: cumulativeDistanceM,
    totalWalkMinutes,
    totalDwellMinutes,
    totalMinutes: totalWalkMinutes + totalDwellMinutes,
    endMinutes: schedules.length > 0 ? schedules[schedules.length - 1].departMinutes : startMinutes,
  };
}

export interface RouteSample {
  lat: number;
  lng: number;
  bearingDeg: number;
  distanceMeters: number;
  syncedMinutes: number;
  activeStopIndex: number;
  activeLegIndex: number;
  isDwelling: boolean;
}

export function sampleRouteAtProgress(
  stops: RouteStop[],
  legs: RoutedLeg[],
  timeline: WalkTimeline,
  progress01: number,
): RouteSample | null {
  if (stops.length === 0) return null;
  if (stops.length === 1) {
    const s = stops[0];
    const sched = timeline.stops[0];
    return {
      lat: s.lat,
      lng: s.lng,
      bearingDeg: s.headingDeg,
      distanceMeters: 0,
      syncedMinutes: sched ? sched.arriveMinutes : 0,
      activeStopIndex: 0,
      activeLegIndex: 0,
      isDwelling: true,
    };
  }

  const p = Math.max(0, Math.min(1, progress01));
  const totalDist = Math.max(1, timeline.totalDistanceM);
  const targetDist = p * totalDist;

  // Build cumulative distances along stops
  let legIndex = 0;
  for (let i = 0; i < stops.length - 1; i++) {
    const nextSched = timeline.stops[i + 1];
    if (nextSched && targetDist <= nextSched.cumulativeDistanceM + 1e-6) {
      legIndex = i;
      break;
    }
    legIndex = i;
  }

  const fromStop = stops[legIndex];
  const toStop = stops[legIndex + 1];
  const fromSched = timeline.stops[legIndex];
  const toSched = timeline.stops[legIndex + 1];

  const legStartDist = fromSched?.cumulativeDistanceM ?? 0;
  const legEndDist = toSched?.cumulativeDistanceM ?? totalDist;
  const legSpan = Math.max(0.01, legEndDist - legStartDist);
  const legFrac = Math.max(0, Math.min(1, (targetDist - legStartDist) / legSpan));

  const matchingLeg = legs.find(
    (l) => l.fromStopId === fromStop.id && l.toStopId === toStop.id,
  );
  const polyCoords: [number, number][] =
    matchingLeg && matchingLeg.coordinates.length >= 2
      ? matchingLeg.coordinates
      : [
          [fromStop.lng, fromStop.lat],
          [toStop.lng, toStop.lat],
        ];

  // Sample polyline proportionally by cumulative segment length
  const segLens: number[] = [];
  let polyTotal = 0;
  for (let i = 0; i < polyCoords.length - 1; i++) {
    const d = haversineMeters(
      polyCoords[i][1],
      polyCoords[i][0],
      polyCoords[i + 1][1],
      polyCoords[i + 1][0],
    );
    segLens.push(d);
    polyTotal += d;
  }

  const targetPolyDist = legFrac * Math.max(0.01, polyTotal);
  let acc = 0;
  let lat = fromStop.lat;
  let lng = fromStop.lng;
  let brg = bearingDeg(fromStop.lat, fromStop.lng, toStop.lat, toStop.lng);

  for (let i = 0; i < segLens.length; i++) {
    const segD = segLens[i];
    if (acc + segD >= targetPolyDist || i === segLens.length - 1) {
      const t = segD > 1e-4 ? Math.max(0, Math.min(1, (targetPolyDist - acc) / segD)) : 0;
      const [lng1, lat1] = polyCoords[i];
      const [lng2, lat2] = polyCoords[i + 1];
      lat = lat1 + (lat2 - lat1) * t;
      lng = lng1 + (lng2 - lng1) * t;
      if (segD > 0.2) {
        brg = bearingDeg(lat1, lng1, lat2, lng2);
      }
      break;
    }
    acc += segD;
  }

  const departM = fromSched?.departMinutes ?? 0;
  const arriveM = toSched?.arriveMinutes ?? departM;
  const syncedMinutes = departM + (arriveM - departM) * legFrac;

  const activeStopIndex = legFrac > 0.92 ? legIndex + 1 : legIndex;

  return {
    lat,
    lng,
    bearingDeg: normalizeHeadingDeg(brg),
    distanceMeters: targetDist,
    syncedMinutes,
    activeStopIndex,
    activeLegIndex: legIndex,
    isDwelling: legFrac < 0.01 || legFrac > 0.99,
  };
}

export function getStopProgress01(timeline: WalkTimeline, stopIndex: number): number {
  if (timeline.stops.length <= 1 || timeline.totalDistanceM <= 0) return 0;
  const clamped = Math.max(0, Math.min(timeline.stops.length - 1, stopIndex));
  return Math.max(
    0,
    Math.min(1, timeline.stops[clamped].cumulativeDistanceM / timeline.totalDistanceM),
  );
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportWalkToGpx(
  walkName: string,
  stops: RouteStop[],
  legs: RoutedLeg[],
  timeline: WalkTimeline,
  dateStr: string,
  utcOffsetMinutes: number,
): string {
  const wpts = stops
    .map((s, idx) => {
      const sched = timeline.stops[idx];
      const timeTag = sched ? `${formatMinutesHHMM(sched.arriveMinutes)} (${sched.arrivalPhase.shortLabel})` : '';
      const desc = [timeTag, `Heading ${Math.round(s.headingDeg)}°`, s.focalLengthMm ? `${s.focalLengthMm}mm` : '', s.notes]
        .filter(Boolean)
        .join(' · ');
      return `  <wpt lat="${s.lat.toFixed(6)}" lon="${s.lng.toFixed(6)}">
    <name>${escapeXml(`${idx + 1}. ${s.name}`)}</name>
    <desc>${escapeXml(desc)}</desc>
  </wpt>`;
    })
    .join('\n');

  const trackPoints: string[] = [];
  if (legs.length > 0) {
    for (const leg of legs) {
      for (const [lng, lat] of leg.coordinates) {
        trackPoints.push(`      <trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"></trkpt>`);
      }
    }
  } else {
    for (const s of stops) {
      trackPoints.push(`      <trkpt lat="${s.lat.toFixed(6)}" lon="${s.lng.toFixed(6)}"></trkpt>`);
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="PhotoWalk Planner" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeXml(walkName)}</name>
    <desc>${escapeXml(`Planned for ${dateStr} (UTC${utcOffsetMinutes >= 0 ? '+' : ''}${(utcOffsetMinutes / 60).toFixed(1).replace(/\.0$/, '')})`)}</desc>
  </metadata>
${wpts}
  <trk>
    <name>${escapeXml(walkName)}</name>
    <trkseg>
${trackPoints.join('\n')}
    </trkseg>
  </trk>
</gpx>`;
}

export interface SerializedWalk {
  version: 1;
  name: string;
  city: string;
  center: { lat: number; lng: number };
  dateStr: string;
  startMinutes: number;
  utcOffsetMinutes: number;
  walkingSpeedKmh: number;
  stops: RouteStop[];
}

export function exportWalkToJson(payload: SerializedWalk): string {
  return JSON.stringify(payload, null, 2);
}

export function parseWalkFromJson(raw: string): SerializedWalk | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SerializedWalk>;
    if (
      !parsed ||
      !Array.isArray(parsed.stops) ||
      parsed.stops.length === 0 ||
      !parsed.center ||
      typeof parsed.center.lat !== 'number' ||
      typeof parsed.center.lng !== 'number'
    ) {
      return null;
    }
    const validStops: RouteStop[] = parsed.stops.map((s, idx) => ({
      id: typeof s.id === 'string' && s.id ? s.id : `imported-${idx + 1}`,
      name: typeof s.name === 'string' && s.name ? s.name : `Stop ${idx + 1}`,
      lat: Number(s.lat),
      lng: Number(s.lng),
      dwellMinutes: typeof s.dwellMinutes === 'number' ? s.dwellMinutes : 10,
      headingDeg: typeof s.headingDeg === 'number' ? s.headingDeg : 0,
      pitchDeg: typeof s.pitchDeg === 'number' ? s.pitchDeg : 2,
      focalLengthMm: typeof s.focalLengthMm === 'number' ? s.focalLengthMm : 35,
      streetName: typeof s.streetName === 'string' && s.streetName ? s.streetName : undefined,
      streetBearingDeg:
        typeof s.streetBearingDeg === 'number' && Number.isFinite(s.streetBearingDeg)
          ? s.streetBearingDeg
          : undefined,
      notes: typeof s.notes === 'string' ? s.notes : '',
    }));
    return {
      version: 1,
      name: typeof parsed.name === 'string' ? parsed.name : 'Imported PhotoWalk',
      city: typeof parsed.city === 'string' ? parsed.city : 'Custom City',
      center: { lat: parsed.center.lat, lng: parsed.center.lng },
      dateStr: typeof parsed.dateStr === 'string' ? parsed.dateStr : '2026-12-12',
      startMinutes: typeof parsed.startMinutes === 'number' ? parsed.startMinutes : 1020,
      utcOffsetMinutes: typeof parsed.utcOffsetMinutes === 'number' ? parsed.utcOffsetMinutes : 0,
      walkingSpeedKmh: typeof parsed.walkingSpeedKmh === 'number' ? parsed.walkingSpeedKmh : 4.2,
      stops: validStops,
    };
  } catch {
    return null;
  }
}

export function presetToDefaultDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type PresetLike = PhotowalkPreset;
