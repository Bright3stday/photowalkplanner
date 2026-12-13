import type { FacadePhotoItem } from '../data/landmarkPhotos.ts';
import { haversineMeters } from '../utils/geo.ts';

const COMMONS_API_URL = 'https://commons.wikimedia.org/w/api.php';
const MAX_RESULTS = 8;

const nearbyPhotoCache = new Map<string, FacadePhotoItem[]>();

interface CommonsExtMetadataField {
  value?: string;
}

interface CommonsImageInfo {
  thumburl?: string;
  url?: string;
  descriptionurl?: string;
  extmetadata?: {
    Artist?: CommonsExtMetadataField;
    ImageDescription?: CommonsExtMetadataField;
    LicenseShortName?: CommonsExtMetadataField;
    DateTimeOriginal?: CommonsExtMetadataField;
  };
}

interface CommonsCoordinate {
  lat?: number;
  lon?: number;
}

interface CommonsPage {
  pageid?: number;
  title?: string;
  coordinates?: CommonsCoordinate[];
  imageinfo?: CommonsImageInfo[];
}

function stripHtmlTags(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeUrlKey(url: string): string {
  return url.split('?')[0].trim().toLowerCase();
}

function isSupportedRasterFile(title: string): boolean {
  const lower = title.toLowerCase();
  return (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp')
  );
}

function extractCaptureYear(raw?: string): string | undefined {
  const text = stripHtmlTags(raw);
  const match = text.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : undefined;
}

/**
 * Pure parser for Wikimedia Commons `action=query&generator=geosearch&prop=imageinfo|coordinates` JSON responses.
 */
export function parseCommonsGeosearchResponse(
  data: unknown,
  originLat: number,
  originLng: number,
  excludeUrls?: Set<string>,
): FacadePhotoItem[] {
  const root = data as { query?: { pages?: Record<string, CommonsPage> } } | null | undefined;
  const pagesObj = root?.query?.pages;
  if (!pagesObj || typeof pagesObj !== 'object') return [];

  const normalizedExcludes = new Set<string>();
  if (excludeUrls) {
    for (const u of excludeUrls) {
      normalizedExcludes.add(normalizeUrlKey(u));
    }
  }

  const seenUrls = new Set<string>();
  const results: FacadePhotoItem[] = [];

  for (const page of Object.values(pagesObj)) {
    const rawTitle = page.title ?? '';
    if (!rawTitle || !isSupportedRasterFile(rawTitle)) continue;

    const ii = page.imageinfo?.[0];
    if (!ii) continue;

    const rawThumb = (ii.thumburl || ii.url || '').split('?')[0].trim();
    if (!rawThumb.startsWith('https://')) continue;

    const urlKey = normalizeUrlKey(rawThumb);
    const pageUrl = (ii.descriptionurl || rawThumb).trim();
    const pageKey = normalizeUrlKey(pageUrl);
    if (
      normalizedExcludes.has(urlKey) ||
      normalizedExcludes.has(pageKey) ||
      seenUrls.has(urlKey)
    ) {
      continue;
    }
    seenUrls.add(urlKey);

    const cleanTitle = rawTitle.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ');
    const meta = ii.extmetadata ?? {};
    const artist = stripHtmlTags(meta.Artist?.value) || 'Wikimedia Commons Contributor';
    const license = stripHtmlTags(meta.LicenseShortName?.value) || 'CC';
    const rawDesc = stripHtmlTags(meta.ImageDescription?.value);
    const caption = rawDesc ? rawDesc.slice(0, 180) : cleanTitle;
    const captureDate = extractCaptureYear(meta.DateTimeOriginal?.value);

    const coord = page.coordinates?.[0];
    const distanceM =
      typeof coord?.lat === 'number' && typeof coord?.lon === 'number'
        ? Math.round(haversineMeters(originLat, originLng, coord.lat, coord.lon))
        : undefined;

    results.push({
      id: `commons-${page.pageid ?? results.length}-${urlKey.slice(-16)}`,
      title: cleanTitle,
      caption,
      thumbUrl: rawThumb,
      pageUrl,
      author: artist.slice(0, 80),
      license: license.slice(0, 40),
      captureDate,
      source: 'commons-nearby',
      distanceM,
    });
  }

  results.sort((a, b) => {
    const da = a.distanceM ?? Number.MAX_SAFE_INTEGER;
    const db = b.distanceM ?? Number.MAX_SAFE_INTEGER;
    return da - db;
  });

  return results.slice(0, MAX_RESULTS);
}

/**
 * Fetches geotagged public photographs near a clicked facade using Wikimedia Commons' CORS-enabled API.
 */
export async function fetchNearbyCommonsPhotos(
  lat: number,
  lng: number,
  radiusM = 160,
  excludeUrls?: Set<string>,
  signal?: AbortSignal,
): Promise<FacadePhotoItem[]> {
  const clampedRadius = Math.max(40, Math.min(500, Math.round(radiusM)));
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}:${clampedRadius}`;
  const cached = nearbyPhotoCache.get(cacheKey);
  if (cached) {
    if (!excludeUrls || excludeUrls.size === 0) return cached;
    const normalizedExcludes = new Set(Array.from(excludeUrls, (u) => normalizeUrlKey(u)));
    return cached.filter(
      (item) =>
        !normalizedExcludes.has(normalizeUrlKey(item.thumbUrl)) &&
        !normalizedExcludes.has(normalizeUrlKey(item.pageUrl)),
    );
  }

  const params = new URLSearchParams({
    action: 'query',
    generator: 'geosearch',
    ggscoord: `${lat.toFixed(6)}|${lng.toFixed(6)}`,
    ggsradius: String(clampedRadius),
    ggsnamespace: '6',
    ggslimit: '12',
    prop: 'imageinfo|coordinates',
    iiprop: 'url|size|extmetadata',
    iiurlwidth: '960',
    format: 'json',
    origin: '*',
  });

  try {
    const res = await fetch(`${COMMONS_API_URL}?${params.toString()}`, { signal });
    if (!res.ok) return [];
    const json: unknown = await res.json();
    const parsed = parseCommonsGeosearchResponse(json, lat, lng);
    nearbyPhotoCache.set(cacheKey, parsed);
    if (!excludeUrls || excludeUrls.size === 0) return parsed;
    const normalizedExcludes = new Set(Array.from(excludeUrls, (u) => normalizeUrlKey(u)));
    return parsed.filter(
      (item) =>
        !normalizedExcludes.has(normalizeUrlKey(item.thumbUrl)) &&
        !normalizedExcludes.has(normalizeUrlKey(item.pageUrl)),
    );
  } catch {
    return [];
  }
}
