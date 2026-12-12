export const EARTH_RADIUS_M = 6378137;
export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export interface EnuPoint {
  x: number;
  z: number;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface TileCoord {
  x: number;
  y: number;
  z: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ClassifiedPolygon {
  outer: Point2D[];
  holes: Point2D[][];
}

export function normalizeHeadingDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function normalizeSigned180(deg: number): number {
  let d = normalizeHeadingDeg(deg);
  if (d > 180) d -= 360;
  return d;
}

/**
 * Projects WGS84 (lat, lng) to right-handed Three.js local ENU meters:
 * +X = East, +Y = Up, -Z = North, +Z = South
 */
export function latLngToEnu(
  lat: number,
  lng: number,
  originLat: number,
  originLng: number,
): EnuPoint {
  const cosLat = Math.cos(originLat * DEG2RAD);
  const x = (lng - originLng) * DEG2RAD * EARTH_RADIUS_M * cosLat;
  const z = -(lat - originLat) * DEG2RAD * EARTH_RADIUS_M;
  return { x, z };
}

export function enuToLatLng(
  x: number,
  z: number,
  originLat: number,
  originLng: number,
): LatLng {
  const cosLat = Math.max(0.01, Math.cos(originLat * DEG2RAD));
  const lat = originLat - (z / EARTH_RADIUS_M) * RAD2DEG;
  const lng = originLng + (x / (EARTH_RADIUS_M * cosLat)) * RAD2DEG;
  return { lat, lng };
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dPhi = (lat2 - lat1) * DEG2RAD;
  const dLambda = (lng2 - lng1) * DEG2RAD;
  const a =
    Math.sin(dPhi * 0.5) * Math.sin(dPhi * 0.5) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda * 0.5) * Math.sin(dLambda * 0.5);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function bearingDeg(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const phi1 = lat1 * DEG2RAD;
  const phi2 = lat2 * DEG2RAD;
  const dLambda = (lng2 - lng1) * DEG2RAD;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return normalizeHeadingDeg(Math.atan2(y, x) * RAD2DEG);
}

export function destinationLatLng(
  lat: number,
  lng: number,
  bearingDegrees: number,
  distanceM: number,
): LatLng {
  const delta = distanceM / EARTH_RADIUS_M;
  const theta = bearingDegrees * DEG2RAD;
  const phi1 = lat * DEG2RAD;
  const lambda1 = lng * DEG2RAD;

  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) +
    Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(Math.max(-1, Math.min(1, sinPhi2)));
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * Math.sin(phi2),
    );

  return {
    lat: phi2 * RAD2DEG,
    lng: ((lambda2 * RAD2DEG + 540) % 360) - 180,
  };
}

export function latLngToTile(lat: number, lng: number, z: number): TileCoord {
  const n = Math.pow(2, z);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const latRad = clampedLat * DEG2RAD;
  const x = Math.floor(((lng + 180) / 360) * n);
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return {
    x: ((x % n) + n) % n,
    y: Math.max(0, Math.min(n - 1, y)),
    z,
  };
}

export function tilePixelToLatLng(
  px: number,
  py: number,
  extent: number,
  tx: number,
  ty: number,
  z: number,
): LatLng {
  const n = Math.pow(2, z);
  const u = (tx + px / extent) / n;
  const v = (ty + py / extent) / n;
  const lng = u * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - 2 * v)));
  return {
    lat: latRad * RAD2DEG,
    lng,
  };
}

/**
 * Signed shoelace area in 2D screen coordinates (x right, y down).
 * In Mapbox Vector Tile spec, outer rings are clockwise -> positive area.
 */
export function ringSignedArea(ring: Point2D[]): number {
  let area = 0;
  const len = ring.length;
  for (let i = 0; i < len; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % len];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

/**
 * Strips duplicate closing point if present and enforces minimum 3 distinct vertices.
 */
function cleanRing(raw: Point2D[]): Point2D[] {
  if (raw.length < 3) return [];
  const first = raw[0];
  const last = raw[raw.length - 1];
  const end =
    raw.length > 3 && Math.abs(first.x - last.x) < 1e-6 && Math.abs(first.y - last.y) < 1e-6
      ? raw.length - 1
      : raw.length;
  const out = raw.slice(0, end);
  return out.length >= 3 ? out : [];
}

/**
 * Classifies MVT rings into outer polygons + holes according to MVT winding order.
 */
export function classifyPolygonRings(rings: Point2D[][]): ClassifiedPolygon[] {
  const result: ClassifiedPolygon[] = [];
  let current: ClassifiedPolygon | null = null;

  for (const raw of rings) {
    const ring = cleanRing(raw);
    if (ring.length < 3) continue;
    const area = ringSignedArea(ring);
    if (Math.abs(area) < 1e-4) continue;

    if (area > 0) {
      current = { outer: ring, holes: [] };
      result.push(current);
    } else if (current) {
      current.holes.push(ring);
    } else {
      // Malformed ring that starts counter-clockwise without a preceding outer ring:
      // treat as an outer ring after reversing it so it remains valid.
      current = { outer: [...ring].reverse(), holes: [] };
      result.push(current);
    }
  }

  return result;
}

export function estimateUtcOffsetMinutes(lng: number): number {
  return Math.round(lng / 15) * 60;
}

export function formatUtcOffset(utcOffsetMinutes: number): string {
  const sign = utcOffsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(utcOffsetMinutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, '0')}`;
}
