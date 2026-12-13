/**
 * Framework-free Facade Light Engine & Street-Canyon Solar Simulator.
 * Zero external dependencies — works in browser, Node, Web Workers, or any bundler.
 *
 * Expects a `SunFn` returning solar angles in DEGREES with azimuth measured
 * clockwise from true North (0 = N, 90 = E, 180 = S, 270 = W) and altitude
 * in degrees above the horizon.
 *
 * Adapting common sun libraries:
 *
 * 1) `suncalc` v1 (returns radians, with azimuth measured clockwise from South):
 * ```ts
 * import SunCalc from 'suncalc';
 * const sunFnV1: SunFn = (date, lat, lng) => {
 *   const pos = SunCalc.getPosition(date, lat, lng);
 *   return {
 *     azimuthDeg: ((pos.azimuth * 180) / Math.PI + 180 + 360) % 360,
 *     altitudeDeg: (pos.altitude * 180) / Math.PI,
 *   };
 * };
 * ```
 *
 * 2) `suncalc` v2 (returns degrees, azimuth already clockwise from North):
 * ```ts
 * import { getPosition } from 'suncalc';
 * const sunFnV2: SunFn = (date, lat, lng) => {
 *   const pos = getPosition(date, lat, lng);
 *   return {
 *     azimuthDeg: ((pos.azimuth % 360) + 360) % 360,
 *     altitudeDeg: pos.altitude,
 *   };
 * };
 * ```
 */

export type SunFn = (
  date: Date,
  lat: number,
  lng: number,
) => { azimuthDeg: number; altitudeDeg: number };

export type FacadeState = 'full' | 'upper' | 'shade';

export interface CanyonOptions {
  canyonWidthM?: number;
  oppositeHeightM?: number;
  stepMinutes?: number;
}

export interface TimeWindow {
  startMin: number;
  endMin: number;
  label: string;
}

export interface FacadeSideLight {
  side: 'A' | 'B';
  facingCardinal: string;
  buildingSideCardinal: string;
  normalDeg: number;
  state: FacadeState;
  stateLabel: string;
  incidenceDeg: number;
  shadowHeightM: number;
  litFraction: number;
}

export interface StreetFacadeLight {
  streetBearingDeg: number;
  sunAzimuthDeg: number;
  sunAltitudeDeg: number;
  facades: [FacadeSideLight, FacadeSideLight];
  litFacade: FacadeSideLight | null;
}

export interface FacadeSideWindows {
  side: 'A' | 'B';
  facingCardinal: string;
  buildingSideCardinal: string;
  normalDeg: number;
  wholeFacade: TimeWindow[];
  upperFloors: TimeWindow[];
  summary: string;
}

export interface StreetFacadeWindows {
  streetBearingDeg: number;
  facades: [FacadeSideWindows, FacadeSideWindows];
}

export interface RoadPolyline {
  name: string;
  /** Ordered [lng, lat] pairs matching GeoJSON convention */
  coordinates: [number, number][];
}

export interface NearestStreetResult {
  name: string;
  bearingDeg: number;
  distanceM: number;
}

export interface LightDescription {
  label: string;
  shortLabel: string;
  description: string;
  relativeAngleDeg: number;
}

export interface NoteMismatchWarning {
  keyword: string;
  message: string;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const CARDINALS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const CARDINALS_16 = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

export function normalizeDeg360(deg: number): number {
  const n = deg % 360;
  return n < 0 ? n + 360 : n;
}

export function normalizeStreetBearing(deg: number): number {
  const n = deg % 180;
  return n < 0 ? n + 180 : n;
}

function signedAngleDiff(aDeg: number, bDeg: number): number {
  return ((aDeg - bDeg + 540) % 360) - 180;
}

export function cardinal8(deg: number): string {
  const norm = normalizeDeg360(deg);
  return CARDINALS_8[Math.round(norm / 45) % 8];
}

function cardinal16(deg: number): string {
  const norm = normalizeDeg360(deg);
  return CARDINALS_16[Math.round(norm / 22.5) % 16];
}

export function formatTimeHHMM(minutesOfDay: number): string {
  const wrapped = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function facadeStateLabel(state: FacadeState): string {
  if (state === 'full') return 'Whole facade lit';
  if (state === 'upper') return 'Upper floors lit';
  return 'In shade';
}

function evaluateSide(
  side: 'A' | 'B',
  normalDeg: number,
  sunAzimuthDeg: number,
  sunAltitudeDeg: number,
  canyonWidthM: number,
  oppositeHeightM: number,
): FacadeSideLight {
  const norm = normalizeDeg360(normalDeg);
  const facingCardinal = cardinal8(norm);
  const buildingSideCardinal = cardinal8(norm + 180);

  const rel = signedAngleDiff(sunAzimuthDeg, norm);
  const incidenceDeg = Math.abs(rel);
  const cosInc = Math.cos(incidenceDeg * DEG_TO_RAD);

  if (sunAltitudeDeg <= 0 || cosInc <= 0.01) {
    return {
      side,
      facingCardinal,
      buildingSideCardinal,
      normalDeg: norm,
      state: 'shade',
      stateLabel: 'In shade',
      incidenceDeg: Math.round(incidenceDeg),
      shadowHeightM: oppositeHeightM,
      litFraction: 0,
    };
  }

  // Opposite row casts shadow onto target facade: ray drops by (W / cosInc) * tan(alt)
  const litDropM = (canyonWidthM / cosInc) * Math.tan(sunAltitudeDeg * DEG_TO_RAD);
  const shadowHeightM = Math.max(0, oppositeHeightM - litDropM);
  const litFraction = Math.max(0, Math.min(1, 1 - shadowHeightM / Math.max(1, oppositeHeightM)));
  const state: FacadeState = shadowHeightM <= 0 ? 'full' : 'upper';

  return {
    side,
    facingCardinal,
    buildingSideCardinal,
    normalDeg: norm,
    state,
    stateLabel: facadeStateLabel(state),
    incidenceDeg: Math.round(incidenceDeg),
    shadowHeightM: Math.round(shadowHeightM * 10) / 10,
    litFraction: Math.round(litFraction * 100) / 100,
  };
}

/**
 * Evaluates instantaneous direct sun and street-canyon shadow height on both
 * sides of a street given its axis bearing ([0, 180) deg).
 */
export function facadeLight(
  date: Date,
  lat: number,
  lng: number,
  streetBearingDeg: number,
  sunFn: SunFn,
  opts?: CanyonOptions,
): StreetFacadeLight {
  const canyonWidthM = Math.max(2, opts?.canyonWidthM ?? 12);
  const oppositeHeightM = Math.max(2, opts?.oppositeHeightM ?? 9);
  const axis = normalizeStreetBearing(streetBearingDeg);
  const { azimuthDeg, altitudeDeg } = sunFn(date, lat, lng);
  const sunAzimuthDeg = normalizeDeg360(azimuthDeg);

  const sideA = evaluateSide('A', axis + 90, sunAzimuthDeg, altitudeDeg, canyonWidthM, oppositeHeightM);
  const sideB = evaluateSide('B', axis + 270, sunAzimuthDeg, altitudeDeg, canyonWidthM, oppositeHeightM);

  let litFacade: FacadeSideLight | null = null;
  if (sideA.state !== 'shade' && sideB.state === 'shade') {
    litFacade = sideA;
  } else if (sideB.state !== 'shade' && sideA.state === 'shade') {
    litFacade = sideB;
  } else if (sideA.state !== 'shade' && sideB.state !== 'shade') {
    litFacade = sideA.litFraction >= sideB.litFraction ? sideA : sideB;
  }

  return {
    streetBearingDeg: Math.round(axis * 10) / 10,
    sunAzimuthDeg,
    sunAltitudeDeg: altitudeDeg,
    facades: [sideA, sideB],
    litFacade,
  };
}

function buildSideWindows(
  states: FacadeState[],
  stepMinutes: number,
  sampleSide: FacadeSideLight,
): FacadeSideWindows {
  const wholeFacade: TimeWindow[] = [];
  const upperFloors: TimeWindow[] = [];

  let i = 0;
  while (i < states.length) {
    const st = states[i];
    if (st === 'shade') {
      i++;
      continue;
    }
    const startMin = i * stepMinutes;
    let j = i;
    while (j + 1 < states.length && states[j + 1] === st) {
      j++;
    }
    const nextState = j + 1 < states.length ? states[j + 1] : 'shade';
    // Seamless boundary when transitioning directly between full <-> upper lit states;
    // end at the last sunlit sample when transitioning into shade.
    const endMin =
      nextState !== 'shade' && nextState !== st
        ? Math.min(1440, (j + 1) * stepMinutes)
        : j * stepMinutes;

    const win: TimeWindow = {
      startMin,
      endMin,
      label: `${formatTimeHHMM(startMin)}–${formatTimeHHMM(endMin)}`,
    };
    if (st === 'full') wholeFacade.push(win);
    else upperFloors.push(win);
    i = j + 1;
  }

  const parts: string[] = [];
  if (wholeFacade.length > 0) {
    parts.push(`whole facade ${wholeFacade.map((w) => w.label).join(', ')}`);
  }
  if (upperFloors.length > 0) {
    parts.push(`upper floors only ${upperFloors.map((w) => w.label).join(', ')}`);
  }
  const body = parts.length > 0 ? parts.join(' · ') : 'in shade all day';

  return {
    side: sampleSide.side,
    facingCardinal: sampleSide.facingCardinal,
    buildingSideCardinal: sampleSide.buildingSideCardinal,
    normalDeg: sampleSide.normalDeg,
    wholeFacade,
    upperFloors,
    summary: `${sampleSide.facingCardinal}-facing (${sampleSide.buildingSideCardinal} side): ${body}`,
  };
}

/**
 * Scans a full 24-hour local day starting at `localMidnightUtc` to compute
 * direct-sun and upper-floor-only time windows for both sides of a street.
 */
export function facadeWindows(
  localMidnightUtc: Date,
  lat: number,
  lng: number,
  streetBearingDeg: number,
  sunFn: SunFn,
  opts?: CanyonOptions,
): StreetFacadeWindows {
  const stepMinutes = Math.max(1, Math.min(30, opts?.stepMinutes ?? 5));
  const totalSteps = Math.floor(1440 / stepMinutes);
  const statesA: FacadeState[] = new Array(totalSteps);
  const statesB: FacadeState[] = new Array(totalSteps);

  let sampleA!: FacadeSideLight;
  let sampleB!: FacadeSideLight;

  const baseMs = localMidnightUtc.getTime();
  for (let i = 0; i < totalSteps; i++) {
    const res = facadeLight(
      new Date(baseMs + i * stepMinutes * 60_000),
      lat,
      lng,
      streetBearingDeg,
      sunFn,
      opts,
    );
    statesA[i] = res.facades[0].state;
    statesB[i] = res.facades[1].state;
    if (i === 0) {
      sampleA = res.facades[0];
      sampleB = res.facades[1];
    }
  }

  return {
    streetBearingDeg: Math.round(normalizeStreetBearing(streetBearingDeg) * 10) / 10,
    facades: [
      buildSideWindows(statesA, stepMinutes, sampleA),
      buildSideWindows(statesB, stepMinutes, sampleB),
    ],
  };
}

/**
 * Finds the nearest named road polyline within `maxDistanceM` (default 35 m)
 * and returns its undirected street axis bearing in [0, 180) deg.
 */
export function nearestStreet(
  lat: number,
  lng: number,
  roads: RoadPolyline[],
  maxDistanceM = 35,
): NearestStreetResult | null {
  const mPerLat = 110574;
  const mPerLng = 111320 * Math.cos(lat * DEG_TO_RAD);

  let bestDist = Infinity;
  let bestName = '';
  let bestBearing = 0;

  for (const road of roads) {
    const cleanName = road.name.trim();
    if (!cleanName || road.coordinates.length < 2) continue;

    for (let i = 0; i < road.coordinates.length - 1; i++) {
      const [lng1, lat1] = road.coordinates[i];
      const [lng2, lat2] = road.coordinates[i + 1];
      const x1 = (lng1 - lng) * mPerLng;
      const y1 = (lat1 - lat) * mPerLat;
      const x2 = (lng2 - lng) * mPerLng;
      const y2 = (lat2 - lat) * mPerLat;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-4) continue;

      const t = Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / lenSq));
      const px = x1 + t * dx;
      const py = y1 + t * dy;
      const dist = Math.hypot(px, py);

      if (dist < bestDist) {
        bestDist = dist;
        bestName = cleanName;
        bestBearing = normalizeStreetBearing(Math.atan2(dx, dy) * RAD_TO_DEG);
      }
    }
  }

  if (bestDist <= maxDistanceM && bestName) {
    return {
      name: bestName,
      bearingDeg: Math.round(bestBearing * 10) / 10,
      distanceM: Math.round(bestDist * 10) / 10,
    };
  }
  return null;
}

/**
 * Altitude-aware lighting relationship description for camera heading vs sun.
 * Ensures phrasing reflects real solar elevation (e.g., never calls 44° sun "long shadows").
 */
export function describeLight(
  sunAzimuthDeg: number,
  sunAltitudeDeg: number,
  cameraHeadingDeg: number,
): LightDescription {
  const diff = signedAngleDiff(sunAzimuthDeg, cameraHeadingDeg);
  const absDiff = Math.abs(diff);
  const rel = Math.round(absDiff);

  if (sunAltitudeDeg < -6) {
    return {
      label: 'Night / Deep Twilight',
      shortLabel: 'TWILIGHT',
      relativeAngleDeg: rel,
      description: 'Direct sun has ended; artificial streetlamps and interior glow lead.',
    };
  }
  if (sunAltitudeDeg < -0.5) {
    return {
      label: 'Blue Hour Ambient',
      shortLabel: 'TWILIGHT',
      relativeAngleDeg: rel,
      description: 'Sun is below the horizon; cool ambient sky balances warm five-foot-way lanterns.',
    };
  }

  // High sun (above 60 deg)
  if (sunAltitudeDeg > 60) {
    return {
      label: 'High Overhead Top-Light',
      shortLabel: 'OVERHEAD',
      relativeAngleDeg: rel,
      description:
        'Steep overhead sun (>60°) casts tight vertical shadows directly under eaves and cornices.',
    };
  }

  // Sun angle band: Low golden/warm (-0.5..12°), Mid directional (12..30°), High daylight (30..60°)
  const isLow = sunAltitudeDeg <= 12;
  const isHigh = sunAltitudeDeg > 30;

  if (absDiff <= 28) {
    return {
      label: isLow ? 'Golden Direct Backlit' : isHigh ? 'High-Sun Backlit' : 'Direct Backlit',
      shortLabel: 'BACKLIT',
      relativeAngleDeg: rel,
      description: isLow
        ? 'Low sun directly ahead silhouettes rooflines with warm halo flare and long shadows toward you.'
        : isHigh
          ? 'High sun ahead darkens facing facades; expose for highlights or shoot sky silhouettes.'
          : 'Sun ahead creates rim-lit rooflines with medium shadows cast toward the camera.',
    };
  }

  if (absDiff <= 65) {
    return {
      label: isLow ? '3/4 Golden Rim-Light' : isHigh ? '3/4 Overhead Edge-Light' : '3/4 Rim Backlit',
      shortLabel: 'RIM LIT',
      relativeAngleDeg: rel,
      description: isLow
        ? 'Low angled sun grazes window shutters with warm highlights and long canyon shadows.'
        : isHigh
          ? 'High 3/4 sun puts near facades under crisp cornice shadows with bright rooftop rims.'
          : 'Directional 3/4 light brings subtle rim contrast while opposing building rows hold mid-height shade.',
    };
  }

  if (absDiff <= 115) {
    return {
      label: isLow
        ? 'Low Golden Cross-Light'
        : isHigh
          ? 'High-Sun Cross-Light'
          : 'Cross / Side-Lit Relief',
      shortLabel: 'SIDELIT',
      relativeAngleDeg: rel,
      description: isLow
        ? 'Warm low cross-light carves reliefs across one facade while casting long shadows into the opposite row.'
        : isHigh
          ? 'Steep midday cross-light lights one side cleanly with short, high-contrast cornice shadows.'
          : 'Clear directional side-light rakes window stucco and pilasters with balanced diagonal shadows.',
    };
  }

  if (absDiff <= 152) {
    return {
      label: isLow
        ? 'Warm 3/4 Front-Light'
        : isHigh
          ? 'High 3/4 Key-Light'
          : '3/4 Sculpted Front-Light',
      shortLabel: '3/4 FRONT',
      relativeAngleDeg: rel,
      description: isLow
        ? 'Warm low key light from over your shoulder illuminates facade colors with gentle texture.'
        : isHigh
          ? 'High 3/4 key light evenly illuminates facades while eaves and arches hold compact downward shadows.'
          : 'Balanced directional front key reveals pastel paintwork and window depth cleanly.',
    };
  }

  return {
    label: isLow ? 'Golden Direct Front-Lit' : isHigh ? 'High-Sun Front-Lit' : 'Direct Front-Lit',
    shortLabel: 'FRONTLIT',
    relativeAngleDeg: rel,
    description: isLow
      ? 'Low warm sun behind the camera saturates building colors with minimal shadow clutter.'
      : isHigh
        ? 'Sun behind you at steep altitude lights the entire facade clearly with short under-eave shadows.'
        : 'Sun is behind the camera; cleanly lit facades with crisp architectural color fidelity.',
  };
}

/**
 * Generates the live, non-editable facade + standing-position summary line for a route stop.
 */
export function generateStopLightSummary(
  facade: StreetFacadeLight,
  shadowRatio: number | null,
): string {
  if (facade.sunAltitudeDeg <= -0.5) {
    return 'Both facades in shade · ambient twilight · Best for lantern glow & street reflections';
  }
  if (facade.sunAltitudeDeg <= 0) {
    return 'Sun on horizon · ambient sky light · Stand under open sky for balanced dusk color';
  }

  const shadowText = shadowRatio !== null ? `shadow ${shadowRatio.toFixed(1)}×` : 'ambient sky';
  if (facade.litFacade) {
    const lf = facade.litFacade;
    const stateDesc = lf.state === 'full' ? 'whole facade lit' : 'upper floors lit';
    const standSide = lf.facingCardinal;
    return `${lf.facingCardinal}-facing (${lf.buildingSideCardinal} side) ${stateDesc} · ${shadowText} · Stand on ${standSide} side for sun behind you`;
  }

  const backCardinal = cardinal16(facade.sunAzimuthDeg);
  return `Both facades at grazing angle · ${shadowText} · Stand toward ${backCardinal} side for sun behind you`;
}

/**
 * Flags user stop notes mentioning sunrise/setting sun/golden/warm when
 * the stop's scheduled arrival time does not match that solar condition.
 */
export function checkNoteLightMismatch(
  note: string,
  sunAltitudeDeg: number,
  arriveMinutes: number,
  solarNoonMinutes: number | null,
): NoteMismatchWarning | null {
  const lower = note.toLowerCase();
  if (!lower.trim()) return null;

  const noon = solarNoonMinutes ?? 780;
  const altStr = `${sunAltitudeDeg >= 0 ? '+' : ''}${Math.round(sunAltitudeDeg)}°`;
  const timeStr = formatTimeHHMM(arriveMinutes);

  if (/\bsetting\s+sun\b/.test(lower)) {
    if (arriveMinutes < noon + 45 || sunAltitudeDeg > 14 || sunAltitudeDeg < -6) {
      return {
        keyword: 'setting sun',
        message: `Note mentions "setting sun", but arrival at ${timeStr} has sun at ${altStr}.`,
      };
    }
  }
  if (/\bsunrise\b/.test(lower)) {
    if (arriveMinutes > noon - 45 || sunAltitudeDeg > 14 || sunAltitudeDeg < -6) {
      return {
        keyword: 'sunrise',
        message: `Note mentions "sunrise", but arrival at ${timeStr} is outside morning sunrise light (${altStr}).`,
      };
    }
  }
  if (/\bgolden\b/.test(lower)) {
    if (sunAltitudeDeg < -1 || sunAltitudeDeg > 12) {
      return {
        keyword: 'golden',
        message: `Note mentions "golden", but arrival at ${timeStr} is outside Golden Hour (sun ${altStr}).`,
      };
    }
  }
  if (/\bwarm\b/.test(lower)) {
    if (sunAltitudeDeg < -1 || sunAltitudeDeg > 20) {
      return {
        keyword: 'warm',
        message: `Note mentions "warm", but arrival at ${timeStr} has high/dark light (sun ${altStr}).`,
      };
    }
  }

  return null;
}
