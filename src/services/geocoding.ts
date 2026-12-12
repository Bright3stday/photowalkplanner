import type { GeocodingResult } from '../types/photowalk.ts';
import { estimateUtcOffsetMinutes } from '../utils/geo.ts';

interface NominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  name?: string;
}

export async function searchLocations(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodingResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Search HTTP ${res.status}`);
  }
  const items = (await res.json()) as NominatimItem[];
  return items.map((item) => {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    const parts = item.display_name.split(',').map((s) => s.trim());
    const shortName = item.name || parts.slice(0, 2).join(', ') || item.display_name;
    return {
      id: String(item.place_id),
      displayName: item.display_name,
      shortName,
      lat,
      lng,
      utcOffsetMinutes: estimateUtcOffsetMinutes(lng),
    };
  });
}
