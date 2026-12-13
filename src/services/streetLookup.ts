import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { getBundledNamedRoadsAt } from './jooChiatLoader.ts';
import { getOpenFreeMapTileTemplate } from './osmTiles.ts';
import {
  nearestStreet,
  normalizeStreetBearing,
  type RoadPolyline,
} from '../utils/facadeLight.ts';
import { latLngToTile, tilePixelToLatLng } from '../utils/geo.ts';

const LOOKUP_ZOOM = 14;
const tileRoadCache = new Map<string, Promise<RoadPolyline[]>>();

export interface ResolvedStopStreet {
  streetName?: string;
  streetBearingDeg: number;
  source: 'bundled' | 'openfreemap' | 'heading';
  distanceM: number | null;
}

async function fetchOpenFreeMapNamedRoads(lat: number, lng: number): Promise<RoadPolyline[]> {
  const { x, y } = latLngToTile(lat, lng, LOOKUP_ZOOM);
  const key = `${LOOKUP_ZOOM}/${x}/${y}`;
  let pending = tileRoadCache.get(key);

  if (!pending) {
    pending = (async () => {
      try {
        const template = await getOpenFreeMapTileTemplate();
        const url = template
          .replace('{z}', String(LOOKUP_ZOOM))
          .replace('{x}', String(x))
          .replace('{y}', String(y));
        const res = await fetch(url);
        if (!res.ok) return [];
        const buf = await res.arrayBuffer();
        const vt = new VectorTile(new PbfReader(new Uint8Array(buf)));

        const roads: RoadPolyline[] = [];
        for (const layerName of ['transportation_name', 'transportation'] as const) {
          const layer = vt.layers[layerName];
          if (!layer) continue;

          for (let i = 0; i < layer.length; i++) {
            const f = layer.feature(i);
            if (f.type !== 2) continue;
            const rawName = f.properties.name ?? f.properties['name:en'] ?? f.properties.name_en;
            const cleanName = typeof rawName === 'string' ? rawName.trim() : '';
            if (!cleanName) continue;

            const lines = f.loadGeometry();
            for (const line of lines) {
              if (line.length < 2) continue;
              const coordinates: [number, number][] = line.map((p) => {
                const ll = tilePixelToLatLng(p.x, p.y, f.extent, x, y, LOOKUP_ZOOM);
                return [ll.lng, ll.lat];
              });
              roads.push({ name: cleanName, coordinates });
            }
          }
        }
        return roads;
      } catch {
        return [];
      }
    })();
    tileRoadCache.set(key, pending);
  }

  return pending;
}

/**
 * Resolves a stop's street axis bearing and road name using nearestStreet() (<= 35 m):
 * 1. Bundled OSM district dataset (Joo Chiat / Chinatown) if inside bbox
 * 2. OpenFreeMap vector tiles (z14 transportation_name / transportation)
 * 3. Falls back to the stop's saved camera heading when no named road is within 35 m.
 */
export async function resolveStopStreet(
  lat: number,
  lng: number,
  fallbackHeadingDeg: number,
): Promise<ResolvedStopStreet> {
  try {
    const bundledRoads = await getBundledNamedRoadsAt(lat, lng);
    if (bundledRoads.length > 0) {
      const hit = nearestStreet(lat, lng, bundledRoads, 35);
      if (hit) {
        return {
          streetName: hit.name,
          streetBearingDeg: hit.bearingDeg,
          source: 'bundled',
          distanceM: hit.distanceM,
        };
      }
    }
  } catch {
    // Fall through to vector tile / heading fallback
  }

  const tileRoads = await fetchOpenFreeMapNamedRoads(lat, lng);
  if (tileRoads.length > 0) {
    const hit = nearestStreet(lat, lng, tileRoads, 35);
    if (hit) {
      return {
        streetName: hit.name,
        streetBearingDeg: hit.bearingDeg,
        source: 'openfreemap',
        distanceM: hit.distanceM,
      };
    }
  }

  return {
    streetName: undefined,
    streetBearingDeg: Math.round(normalizeStreetBearing(fallbackHeadingDeg) * 10) / 10,
    source: 'heading',
    distanceM: null,
  };
}
