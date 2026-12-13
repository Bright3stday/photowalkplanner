import { normalizeHeadingDeg } from './geo.ts';

export interface StreetViewPoint {
  lat: number;
  lng: number;
  headingDeg: number;
  pitchDeg: number;
  fovDeg: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Builds a zero-API-key Google Maps Street View URL positioned at the given coordinates,
 * compass heading, pitch, and horizontal field of view. Opens directly in web or native Maps app.
 */
export function buildGoogleMapsPanoUrl(pt: StreetViewPoint): string {
  const heading = Math.round(normalizeHeadingDeg(pt.headingDeg));
  const pitch = Math.round(clamp(pt.pitchDeg, -85, 85));
  const fov = Math.round(clamp(pt.fovDeg, 10, 120));
  return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${pt.lat.toFixed(6)},${pt.lng.toFixed(6)}&heading=${heading}&pitch=${pitch}&fov=${fov}`;
}

/**
 * Builds a Google Street View Static API snapshot image URL matching the virtual camera framing.
 */
export function buildStreetViewStaticUrl(
  opts: StreetViewPoint & { apiKey: string; width?: number; height?: number },
): string {
  const w = Math.round(clamp(opts.width ?? 640, 160, 640));
  const h = Math.round(clamp(opts.height ?? 420, 120, 640));
  const heading = Math.round(normalizeHeadingDeg(opts.headingDeg));
  const pitch = Math.round(clamp(opts.pitchDeg, -85, 85));
  const fov = Math.round(clamp(opts.fovDeg, 10, 120));
  const params = new URLSearchParams({
    size: `${w}x${h}`,
    location: `${opts.lat.toFixed(6)},${opts.lng.toFixed(6)}`,
    heading: String(heading),
    pitch: String(pitch),
    fov: String(fov),
    source: 'outdoor',
    return_error_code: 'true',
    key: opts.apiKey.trim(),
  });
  return `https://maps.googleapis.com/maps/api/streetview?${params.toString()}`;
}

/**
 * Converts a horizontal FOV (degrees) to Google Street View JS API zoom level.
 */
export function fovDegToStreetViewZoom(hFovDeg: number): number {
  const clamped = clamp(hFovDeg, 12, 120);
  return Math.max(0, Math.min(3.5, Math.log2(180 / clamped)));
}
