import type { RoutedLeg, RouteStop } from '../types/photowalk.ts';
import { haversineMeters } from '../utils/geo.ts';

const legCache = new Map<string, [number, number][]>();

function makeLegKey(a: RouteStop, b: RouteStop): string {
  return `${a.lat.toFixed(5)},${a.lng.toFixed(5)}->${b.lat.toFixed(5)},${b.lng.toFixed(5)}`;
}

function polylineDistanceMeters(coords: [number, number][]): number {
  let dist = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    dist += haversineMeters(coords[i][1], coords[i][0], coords[i + 1][1], coords[i + 1][0]);
  }
  return dist;
}

/**
 * Fetches real pedestrian footpath routes using FOSSGIS OSRM foot profile.
 * Caches individual stop-to-stop leg geometries and falls back gracefully if offline.
 */
export async function fetchPedestrianRouteLegs(
  stops: RouteStop[],
  walkingSpeedKmh: number,
  signal?: AbortSignal,
): Promise<RoutedLeg[]> {
  if (stops.length < 2) return [];

  const speedMetersPerMin = Math.max(10, (walkingSpeedKmh * 1000) / 60);

  const legPromises = stops.slice(0, -1).map(async (from, idx): Promise<RoutedLeg> => {
    const to = stops[idx + 1];
    const cacheKey = makeLegKey(from, to);

    const cached = legCache.get(cacheKey);
    if (cached) {
      const dist = polylineDistanceMeters(cached);
      return {
        fromStopId: from.id,
        toStopId: to.id,
        coordinates: cached,
        distanceMeters: dist,
        durationMinutes: dist / speedMetersPerMin,
        isFallback: false,
      };
    }

    const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${from.lng.toFixed(6)},${from.lat.toFixed(6)};${to.lng.toFixed(6)},${to.lat.toFixed(6)}?overview=full&geometries=geojson`;
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        code?: string;
        routes?: Array<{ geometry?: { coordinates?: [number, number][] }; distance?: number }>;
      };
      const coords = data.routes?.[0]?.geometry?.coordinates;
      if (data.code === 'Ok' && Array.isArray(coords) && coords.length >= 2) {
        legCache.set(cacheKey, coords);
        const dist = data.routes?.[0]?.distance ?? polylineDistanceMeters(coords);
        return {
          fromStopId: from.id,
          toStopId: to.id,
          coordinates: coords,
          distanceMeters: dist,
          durationMinutes: dist / speedMetersPerMin,
          isFallback: false,
        };
      }
      throw new Error('No route geometry');
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err;
      const straight: [number, number][] = [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ];
      const dist = haversineMeters(from.lat, from.lng, to.lat, to.lng);
      return {
        fromStopId: from.id,
        toStopId: to.id,
        coordinates: straight,
        distanceMeters: dist,
        durationMinutes: dist / speedMetersPerMin,
        isFallback: true,
      };
    }
  });

  return Promise.all(legPromises);
}
