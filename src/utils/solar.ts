import { getMoonIllumination, getMoonPosition, getPosition, getTimes } from 'suncalc';
import type {
  AtmospherePreset,
  SolarPhase,
  SubjectLightingRelation,
  SunPathSample,
  SunTelemetry,
  SunWindowMark,
} from '../types/photowalk.ts';
import { DEG2RAD, normalizeHeadingDeg, normalizeSigned180 } from './geo.ts';

const CARDINALS = [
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

export function azimuthToCardinal(deg: number): string {
  const norm = normalizeHeadingDeg(deg);
  const idx = Math.round(norm / 22.5) % 16;
  return CARDINALS[idx];
}

export function parseDateParts(dateStr: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    const now = new Date();
    return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1, day: now.getUTCDate() };
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const { year, month, day } = parseDateParts(dateStr);
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function localToUtcDate(
  dateStr: string,
  minutesOfDay: number,
  utcOffsetMinutes: number,
): Date {
  const { year, month, day } = parseDateParts(dateStr);
  const utcMs =
    Date.UTC(year, month - 1, day, 0, 0, 0) + (minutesOfDay - utcOffsetMinutes) * 60_000;
  return new Date(utcMs);
}

export function utcDateToLocalMinutes(
  utcDate: Date | null | undefined,
  dateStr: string,
  utcOffsetMinutes: number,
): number | null {
  if (!utcDate || Number.isNaN(utcDate.getTime())) return null;
  const { year, month, day } = parseDateParts(dateStr);
  const localMidnightUtcMs =
    Date.UTC(year, month - 1, day, 0, 0, 0) - utcOffsetMinutes * 60_000;
  return (utcDate.getTime() - localMidnightUtcMs) / 60_000;
}

export function formatMinutesHHMM(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseHHMMToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

/**
 * Converts solar azimuth (clockwise from North: 0=N, 90=E, 180=S, 270=W)
 * and altitude (degrees above horizon) to Three.js ENU unit direction vector
 * (+X=East, +Y=Up, -Z=North).
 */
export function getSunVectorEnu(
  azimuthDeg: number,
  altitudeDeg: number,
): { x: number; y: number; z: number } {
  const az = azimuthDeg * DEG2RAD;
  const alt = altitudeDeg * DEG2RAD;
  const cosAlt = Math.cos(alt);
  return {
    x: Math.sin(az) * cosAlt,
    y: Math.sin(alt),
    z: -Math.cos(az) * cosAlt,
  };
}

export function getSolarPhase(altitudeDeg: number): SolarPhase {
  if (altitudeDeg < -6) {
    return { id: 'night', label: 'Astronomical / Night', shortLabel: 'Night', color: '#4B5B78' };
  }
  if (altitudeDeg < -4) {
    return { id: 'twilight', label: 'Nautical / Civil Dusk', shortLabel: 'Twilight', color: '#4E72A6' };
  }
  if (altitudeDeg < -0.5) {
    return { id: 'blue-hour', label: 'Blue Hour', shortLabel: 'Blue Hour', color: '#5B9BD5' };
  }
  if (altitudeDeg <= 6) {
    return { id: 'golden-hour', label: 'Golden Hour', shortLabel: 'Golden Hr', color: '#F2A93B' };
  }
  if (altitudeDeg <= 18) {
    return { id: 'soft-light', label: 'Soft Warm Light', shortLabel: 'Warm Light', color: '#E6C27A' };
  }
  if (altitudeDeg <= 45) {
    return { id: 'daylight', label: 'Balanced Daylight', shortLabel: 'Daylight', color: '#C8D3DF' };
  }
  return { id: 'harsh-midday', label: 'High Contrast Midday', shortLabel: 'Midday', color: '#E5E7EB' };
}

export function computeColorTemperatureK(
  altitudeDeg: number,
  atmosphere: AtmospherePreset,
): number {
  let baseK: number;
  if (altitudeDeg <= -6) {
    baseK = 9800;
  } else if (altitudeDeg < 0) {
    // -6 -> 0 deg transitions from 9800K deep blue hour down toward 5200K horizon
    const t = (altitudeDeg + 6) / 6;
    baseK = 9800 - t * 4600;
  } else if (altitudeDeg <= 6) {
    // 0 -> 6 deg golden hour warmth: 2300K -> 3800K
    const t = altitudeDeg / 6;
    baseK = 2300 + t * 1500;
  } else if (altitudeDeg <= 28) {
    const t = (altitudeDeg - 6) / 22;
    baseK = 3800 + t * 1650;
  } else {
    baseK = 5450 + Math.min(1, (altitudeDeg - 28) / 45) * 350;
  }

  if (atmosphere === 'hazy') {
    baseK = altitudeDeg >= 0 ? Math.max(2100, baseK - 350) : baseK - 400;
  } else if (atmosphere === 'cloudy') {
    baseK = baseK * 0.72 + 6200 * 0.28;
  } else if (atmosphere === 'overcast') {
    baseK = baseK * 0.45 + 6800 * 0.55;
  }

  return Math.round(baseK / 50) * 50;
}

export function computeShadowRatio(altitudeDeg: number): number | null {
  if (altitudeDeg <= 0.6) return null;
  const raw = 1 / Math.tan(altitudeDeg * DEG2RAD);
  return Math.min(40, Math.round(raw * 10) / 10);
}

export function computeEvEstimate(
  altitudeDeg: number,
  atmosphere: AtmospherePreset,
): number {
  let ev: number;
  if (altitudeDeg >= 20) {
    ev = 14.5 + Math.min(0.7, (altitudeDeg - 20) / 80);
  } else if (altitudeDeg >= 0) {
    ev = 10.2 + (altitudeDeg / 20) * 4.3;
  } else if (altitudeDeg >= -6) {
    ev = 4.0 + ((altitudeDeg + 6) / 6) * 6.2;
  } else {
    ev = Math.max(-2, 4.0 + (altitudeDeg + 6) * 0.5);
  }

  if (atmosphere === 'hazy') ev -= 0.6;
  if (atmosphere === 'cloudy') ev -= 1.4;
  if (atmosphere === 'overcast') ev -= 2.3;
  return Math.round(ev * 10) / 10;
}

export function getSubjectLightingRelation(
  sunAzimuthDeg: number,
  sunAltitudeDeg: number,
  cameraHeadingDeg: number,
): SubjectLightingRelation {
  const diff = normalizeSigned180(sunAzimuthDeg - cameraHeadingDeg);
  const absDiff = Math.abs(diff);

  if (sunAltitudeDeg < -0.8) {
    return {
      label: 'Ambient Twilight / City Glow',
      shortLabel: 'TWILIGHT',
      relativeAngleDeg: Math.round(absDiff),
      description: 'Sun is below horizon; sky gradient and facade lighting dominate.',
    };
  }
  if (sunAltitudeDeg > 68) {
    return {
      label: 'Overhead Top-Light',
      shortLabel: 'OVERHEAD',
      relativeAngleDeg: Math.round(absDiff),
      description: 'Short vertical shadows directly beneath cornices and awnings.',
    };
  }
  if (absDiff <= 28) {
    return {
      label: 'Direct Backlit (Into Sun)',
      shortLabel: 'BACKLIT',
      relativeAngleDeg: Math.round(absDiff),
      description: 'Strong silhouettes, rim highlights, and potential lens flare.',
    };
  }
  if (absDiff <= 65) {
    return {
      label: '3/4 Rim Backlit',
      shortLabel: 'RIM LIT',
      relativeAngleDeg: Math.round(absDiff),
      description: 'Glowing architectural edges with dramatic street-canyon depth.',
    };
  }
  if (absDiff <= 115) {
    return {
      label: 'Cross / Side-Lit Relief',
      shortLabel: 'SIDELIT',
      relativeAngleDeg: Math.round(absDiff),
      description: 'Maximum facade texture, long shadows across the street.',
    };
  }
  if (absDiff <= 152) {
    return {
      label: '3/4 Sculpted Front-Light',
      shortLabel: '3/4 FRONT',
      relativeAngleDeg: Math.round(absDiff),
      description: 'Balanced warm key light with soft modeling on facades.',
    };
  }
  return {
    label: 'Direct Front-Lit',
    shortLabel: 'FRONTLIT',
    relativeAngleDeg: Math.round(absDiff),
    description: 'Sun is behind the camera; evenly illuminated building fronts.',
  };
}

export function getSunTelemetry(
  dateStr: string,
  minutesOfDay: number,
  lat: number,
  lng: number,
  utcOffsetMinutes: number,
  atmosphere: AtmospherePreset,
  cameraHeadingDeg: number,
): SunTelemetry {
  const instant = localToUtcDate(dateStr, minutesOfDay, utcOffsetMinutes);
  // SunCalc v2 returns azimuth & altitude ALREADY IN DEGREES (0=N, 90=E, 180=S, 270=W)
  const pos = getPosition(instant, lat, lng);
  const azimuthDeg = normalizeHeadingDeg(pos.azimuth);
  const altitudeDeg = pos.altitude;

  const anchorNoon = localToUtcDate(dateStr, 12 * 60, utcOffsetMinutes);
  const rawTimes = getTimes(anchorNoon, lat, lng, 0, utcOffsetMinutes);

  const dawn = utcDateToLocalMinutes(rawTimes.dawn, dateStr, utcOffsetMinutes);
  const sunrise = utcDateToLocalMinutes(rawTimes.sunrise, dateStr, utcOffsetMinutes);
  const goldenHourEnd = utcDateToLocalMinutes(rawTimes.goldenHourEnd, dateStr, utcOffsetMinutes);
  const solarNoon = utcDateToLocalMinutes(rawTimes.solarNoon, dateStr, utcOffsetMinutes);
  const goldenHour = utcDateToLocalMinutes(rawTimes.goldenHour, dateStr, utcOffsetMinutes);
  const sunset = utcDateToLocalMinutes(rawTimes.sunset, dateStr, utcOffsetMinutes);
  const dusk = utcDateToLocalMinutes(rawTimes.dusk, dateStr, utcOffsetMinutes);

  const sunriseAzimuthDeg = rawTimes.sunrise
    ? normalizeHeadingDeg(getPosition(rawTimes.sunrise, lat, lng).azimuth)
    : null;
  const sunsetAzimuthDeg = rawTimes.sunset
    ? normalizeHeadingDeg(getPosition(rawTimes.sunset, lat, lng).azimuth)
    : null;
  const goldenAmAz = rawTimes.goldenHourEnd
    ? normalizeHeadingDeg(getPosition(rawTimes.goldenHourEnd, lat, lng).azimuth)
    : null;
  const noonAz = rawTimes.solarNoon
    ? normalizeHeadingDeg(getPosition(rawTimes.solarNoon, lat, lng).azimuth)
    : null;
  const goldenPmAz = rawTimes.goldenHour
    ? normalizeHeadingDeg(getPosition(rawTimes.goldenHour, lat, lng).azimuth)
    : null;

  const windows: SunWindowMark[] = [
    { id: 'dawn', label: 'Blue Hour AM', shortLabel: 'Blue AM', minutes: dawn, azimuthDeg: null, color: '#5B9BD5' },
    { id: 'sunrise', label: 'Sunrise', shortLabel: 'Sunrise', minutes: sunrise, azimuthDeg: sunriseAzimuthDeg, color: '#F2A93B' },
    { id: 'goldenHourEnd', label: 'Golden AM End', shortLabel: 'Gold AM', minutes: goldenHourEnd, azimuthDeg: goldenAmAz, color: '#E6C27A' },
    { id: 'solarNoon', label: 'Solar Noon', shortLabel: 'Noon', minutes: solarNoon, azimuthDeg: noonAz, color: '#C8D3DF' },
    { id: 'goldenHour', label: 'Golden PM Start', shortLabel: 'Gold PM', minutes: goldenHour, azimuthDeg: goldenPmAz, color: '#F2A93B' },
    { id: 'sunset', label: 'Sunset', shortLabel: 'Sunset', minutes: sunset, azimuthDeg: sunsetAzimuthDeg, color: '#E86F4A' },
    { id: 'dusk', label: 'Blue Hour PM End', shortLabel: 'Blue PM', minutes: dusk, azimuthDeg: null, color: '#5B9BD5' },
  ];

  const moonPos = getMoonPosition(instant, lat, lng);
  const moonIllum = getMoonIllumination(instant);

  return {
    azimuthDeg,
    altitudeDeg,
    cardinal: azimuthToCardinal(azimuthDeg),
    shadowAzimuthDeg: normalizeHeadingDeg(azimuthDeg + 180),
    shadowRatio: computeShadowRatio(altitudeDeg),
    phase: getSolarPhase(altitudeDeg),
    kelvin: computeColorTemperatureK(altitudeDeg, atmosphere),
    evEstimate: computeEvEstimate(altitudeDeg, atmosphere),
    sunTimes: {
      dawn,
      sunrise,
      goldenHourEnd,
      solarNoon,
      goldenHour,
      sunset,
      dusk,
      sunriseAzimuthDeg,
      sunsetAzimuthDeg,
    },
    windows,
    moon: {
      azimuthDeg: normalizeHeadingDeg(moonPos.azimuth),
      altitudeDeg: moonPos.altitude,
      fraction: moonIllum.fraction,
      phase: moonIllum.phase,
      waxing: moonIllum.waxing,
    },
    subjectLighting: getSubjectLightingRelation(azimuthDeg, altitudeDeg, cameraHeadingDeg),
  };
}

export function getDaySunPath(
  dateStr: string,
  lat: number,
  lng: number,
  utcOffsetMinutes: number,
  samples = 96,
): SunPathSample[] {
  const out: SunPathSample[] = [];
  for (let i = 0; i <= samples; i++) {
    const minutes = (i / samples) * 1440;
    const instant = localToUtcDate(dateStr, minutes, utcOffsetMinutes);
    const pos = getPosition(instant, lat, lng);
    const azimuthDeg = normalizeHeadingDeg(pos.azimuth);
    const altitudeDeg = pos.altitude;
    const vec = getSunVectorEnu(azimuthDeg, altitudeDeg);
    out.push({
      minutes,
      azimuthDeg,
      altitudeDeg,
      x: vec.x,
      y: vec.y,
      z: vec.z,
      phase: getSolarPhase(altitudeDeg),
    });
  }
  return out;
}

export function getDailyLightGradientCss(sunTimes: SunTelemetry['sunTimes']): string {
  const stops: Array<{ pct: number; color: string }> = [];
  const clampPct = (m: number) => Math.max(0, Math.min(100, (m / 1440) * 100));

  const dawn = sunTimes.dawn ?? 330;
  const sunrise = sunTimes.sunrise ?? dawn + 25;
  const goldEnd = sunTimes.goldenHourEnd ?? sunrise + 40;
  const noon = sunTimes.solarNoon ?? 750;
  const goldStart = sunTimes.goldenHour ?? 1080;
  const sunset = sunTimes.sunset ?? goldStart + 40;
  const dusk = sunTimes.dusk ?? sunset + 25;

  stops.push({ pct: 0, color: '#171E2C' });
  stops.push({ pct: clampPct(Math.max(0, dawn - 25)), color: '#1D283D' });
  stops.push({ pct: clampPct(dawn), color: '#396296' });
  stops.push({ pct: clampPct((dawn + sunrise) * 0.5), color: '#5A8CC2' });
  stops.push({ pct: clampPct(sunrise), color: '#E8844A' });
  stops.push({ pct: clampPct(goldEnd), color: '#F2A93B' });
  stops.push({ pct: clampPct(Math.min(noon - 40, goldEnd + 75)), color: '#99B5CC' });
  stops.push({ pct: clampPct(noon), color: '#CBD9E6' });
  stops.push({ pct: clampPct(Math.max(noon + 40, goldStart - 75)), color: '#99B5CC' });
  stops.push({ pct: clampPct(goldStart), color: '#F2A93B' });
  stops.push({ pct: clampPct(sunset), color: '#E86F4A' });
  stops.push({ pct: clampPct((sunset + dusk) * 0.5), color: '#4E7BB0' });
  stops.push({ pct: clampPct(dusk), color: '#2F4E78' });
  stops.push({ pct: clampPct(Math.min(1440, dusk + 25)), color: '#1B2538' });
  stops.push({ pct: 100, color: '#171E2C' });

  // Ensure strictly non-decreasing stop percentages
  let prev = 0;
  const formatted = stops.map((s) => {
    const p = Math.max(prev, s.pct);
    prev = p;
    return `${s.color} ${p.toFixed(1)}%`;
  });

  return `linear-gradient(90deg, ${formatted.join(', ')})`;
}

/**
 * Generates an RGB color and relative lux intensity for Three.js DirectionalLight
 * from sun altitude and atmosphere preset.
 */
export function getThreeSunAppearance(
  altitudeDeg: number,
  atmosphere: AtmospherePreset,
): { hex: string; intensity: number; ambientIntensity: number; fogColor: string; skyTint: string } {
  const kelvin = computeColorTemperatureK(altitudeDeg, atmosphere);

  // Warm-to-cool RGB curve mapped to photographic daylight temperatures
  let r = 1;
  let g = 0.96;
  let b = 0.92;
  if (kelvin <= 2800) {
    r = 1.0;
    g = 0.63;
    b = 0.34;
  } else if (kelvin <= 4000) {
    const t = (kelvin - 2800) / 1200;
    r = 1.0;
    g = 0.63 + t * 0.23;
    b = 0.34 + t * 0.38;
  } else if (kelvin <= 5800) {
    const t = (kelvin - 4000) / 1800;
    r = 1.0;
    g = 0.86 + t * 0.11;
    b = 0.72 + t * 0.24;
  } else {
    r = 0.82;
    g = 0.89;
    b = 1.0;
  }

  let intensity: number;
  if (altitudeDeg <= -2) {
    intensity = 0;
  } else if (altitudeDeg < 4) {
    const t = (altitudeDeg + 2) / 6;
    intensity = 0.15 + t * 1.95;
  } else if (altitudeDeg < 25) {
    const t = (altitudeDeg - 4) / 21;
    intensity = 2.1 + t * 1.3;
  } else {
    intensity = 3.4;
  }

  const atmoMult =
    atmosphere === 'clear'
      ? 1.0
      : atmosphere === 'hazy'
        ? 0.82
        : atmosphere === 'cloudy'
          ? 0.56
          : 0.28;
  intensity *= atmoMult;

  const ambientBase =
    altitudeDeg < -6
      ? 0.32
      : altitudeDeg < 0
        ? 0.32 + ((altitudeDeg + 6) / 6) * 0.42
        : 0.74 + Math.min(1, altitudeDeg / 25) * 0.45;

  const toHex = (c: number) =>
    Math.round(Math.max(0, Math.min(1, c)) * 255)
      .toString(16)
      .padStart(2, '0');
  const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`;

  let fogColor = '#a9bfd4';
  let skyTint = '#2b4770';
  if (altitudeDeg < -6) {
    fogColor = '#0c1220';
    skyTint = '#080d18';
  } else if (altitudeDeg < -0.5) {
    const t = (altitudeDeg + 6) / 5.5;
    fogColor = t < 0.5 ? '#152238' : '#253959';
    skyTint = '#172947';
  } else if (altitudeDeg <= 7) {
    fogColor = atmosphere === 'overcast' ? '#7b848e' : '#c99b7c';
    skyTint = '#617a9e';
  } else {
    fogColor = atmosphere === 'overcast' ? '#8c949c' : atmosphere === 'hazy' ? '#c8c3b8' : '#9eb8cf';
    skyTint = '#5280b3';
  }

  return {
    hex,
    intensity,
    ambientIntensity: ambientBase,
    fogColor,
    skyTint,
  };
}
