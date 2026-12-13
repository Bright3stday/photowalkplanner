import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/chinatown-district.json');

const BBOX = {
  minLat: 1.2765,
  maxLat: 1.2875,
  minLng: 103.839,
  maxLng: 103.8505,
};

const CHINATOWN_WALLS = [
  '#d98b6c', // Straits terracotta coral
  '#ebe1ce', // Limewash cream
  '#94c4b2', // Celadon jade
  '#e6be78', // Warm ochre gold
  '#7ba7bf', // Indigo Straits blue
  '#c94c3d', // Cinnabar heritage red
  '#d8b8a8', // Antique rose stucco
  '#b4c7a4', // Sage plaster
  '#e3cfa6', // Sandstone buff
];

const CHINATOWN_ROOFS = ['#9e4636', '#7d382b', '#b5563d'];

const HERITAGE_STREET_REGEX =
  /Pagoda|Temple Street|Sago|Smith|Trengganu|Mosque|South Bridge|New Bridge|Keong Saik|Club Street|Ann Siang|Erskine|Neil Road|Craig Road|Duxton|Teck Lim|Jiak Chuan|Bukit Pasoh|Kreta Ayer|Banda|Telok Ayer|Amoy|Boon Tat|Cross Street|Pekin|China Street|Nankin|Pickering|Circular|North Canal|Eu Tong Sen/i;

function round5(n) {
  return Math.round(n * 100000) / 100000;
}

function estimatePolygonAreaSqM(coords) {
  if (coords.length < 3) return 0;
  const lat0 = coords[0][1];
  const mPerLon = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const mPerLat = 110540;
  let sum = 0;
  for (let i = 0; i < coords.length; i++) {
    const a = coords[i];
    const b = coords[(i + 1) % coords.length];
    const ax = (a[0] - coords[0][0]) * mPerLon;
    const ay = (a[1] - coords[0][1]) * mPerLat;
    const bx = (b[0] - coords[0][0]) * mPerLon;
    const by = (b[1] - coords[0][1]) * mPerLat;
    sum += ax * by - bx * ay;
  }
  return Math.abs(sum) * 0.5;
}

function cleanClosedCoords(rawCoords) {
  if (rawCoords.length < 3) return [];
  const first = rawCoords[0];
  const last = rawCoords[rawCoords.length - 1];
  const trimmed =
    rawCoords.length > 3 &&
    Math.abs(first[0] - last[0]) < 1e-6 &&
    Math.abs(first[1] - last[1]) < 1e-6
      ? rawCoords.slice(0, -1)
      : rawCoords;
  return trimmed.length >= 3 ? trimmed : [];
}

function seededIndex(id, salt) {
  return Math.abs((id * 2654435761 + salt * 40503) % 9973);
}

async function fetchBboxRecursive(minLng, minLat, maxLng, maxLat, depth, nodes, ways) {
  const bboxStr = `${round5(minLng)},${round5(minLat)},${round5(maxLng)},${round5(maxLat)}`;
  const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${bboxStr}`;
  console.log(`Fetching tile (depth ${depth}): ${bboxStr}`);
  const res = await fetch(url, {
    headers: { 'User-Agent': 'PhotoWalkPlanner/1.0' },
  });

  if ((res.status === 400 || res.status === 429 || res.status >= 500) && depth < 3) {
    console.warn(`Tile ${bboxStr} returned HTTP ${res.status}; subdividing...`);
    await new Promise((r) => setTimeout(r, 350));
    const midLng = (minLng + maxLng) / 2;
    const midLat = (minLat + maxLat) / 2;
    await fetchBboxRecursive(minLng, minLat, midLng, midLat, depth + 1, nodes, ways);
    await fetchBboxRecursive(midLng, minLat, maxLng, midLat, depth + 1, nodes, ways);
    await fetchBboxRecursive(minLng, midLat, midLng, maxLat, depth + 1, nodes, ways);
    await fetchBboxRecursive(midLng, midLat, maxLng, maxLat, depth + 1, nodes, ways);
    return;
  }

  if (!res.ok) {
    throw new Error(`OSM API tile ${bboxStr} failed: HTTP ${res.status}`);
  }

  const data = await res.json();
  for (const el of data.elements || []) {
    if (el.type === 'node') {
      nodes.set(el.id, [round5(el.lon), round5(el.lat)]);
    } else if (el.type === 'way' && !ways.has(el.id)) {
      ways.set(el.id, el);
    }
  }
  await new Promise((r) => setTimeout(r, 250));
}

async function main() {
  const nodes = new Map();
  const ways = new Map();

  const midLng = (BBOX.minLng + BBOX.maxLng) / 2;
  const midLat = (BBOX.minLat + BBOX.maxLat) / 2;
  await fetchBboxRecursive(BBOX.minLng, BBOX.minLat, midLng, midLat, 0, nodes, ways);
  await fetchBboxRecursive(midLng, BBOX.minLat, BBOX.maxLng, midLat, 0, nodes, ways);
  await fetchBboxRecursive(BBOX.minLng, midLat, midLng, BBOX.maxLat, 0, nodes, ways);
  await fetchBboxRecursive(midLng, midLat, BBOX.maxLng, BBOX.maxLat, 0, nodes, ways);

  const buildings = [];
  const roads = [];
  const parks = [];

  for (const way of ways.values()) {
    const tags = way.tags || {};
    const rawCoords = (way.nodes || []).map((id) => nodes.get(id)).filter(Boolean);
    if (rawCoords.length < 2) continue;

    if (tags.building && tags.building !== 'no') {
      const coords = cleanClosedCoords(rawCoords);
      if (coords.length < 3) continue;

      const areaSqM = estimatePolygonAreaSqM(coords);
      if (areaSqM < 8) continue;

      const name = String(tags.name || '');
      const addrStreet = String(tags['addr:street'] || '');
      const bType = String(tags.building);

      let h = 0;
      if (tags.height) {
        const parsed = parseFloat(String(tags.height).replace(/[^\d.]/g, ''));
        if (Number.isFinite(parsed) && parsed > 2) h = parsed;
      }
      if (!h && tags['building:levels']) {
        const lv = parseFloat(String(tags['building:levels']));
        if (Number.isFinite(lv) && lv > 0) h = lv * 3.6;
      }

      const isTemple =
        tags.amenity === 'place_of_worship' || /temple|church|mosque|shrine/i.test(name);
      const isHeritageStreet = HERITAGE_STREET_REGEX.test(addrStreet);
      const seed = seededIndex(way.id, Math.round(coords[0][0] * 10000));

      if (!h) {
        if (isTemple) {
          h = 18.0;
        } else if (isHeritageStreet || (bType === 'shophouse' || areaSqM < 650)) {
          h = 9.5 + (seed % 4) * 0.9;
        } else if (bType === 'commercial' || bType === 'retail' || bType === 'office') {
          h = 14.0 + (seed % 5) * 2.5;
        } else {
          h = 12.0;
        }
      }
      h = Math.round(Math.max(4.0, Math.min(110, h)) * 10) / 10;

      let k = 'modern';
      if (isTemple) {
        k = 'temple';
      } else if (
        h <= 16.0 &&
        (isHeritageStreet ||
          (['terrace', 'shophouse', 'house', 'commercial', 'retail', 'yes'].includes(bType) &&
            areaSqM < 850))
      ) {
        k = 'shophouse';
      }

      let col = '#b8bec6';
      let roof = '#767d87';
      const rawColour = String(tags['building:colour'] || '').trim();
      const hasHexColour = /^#[0-9a-fA-F]{6}$/.test(rawColour);

      if (k === 'temple') {
        col = hasHexColour ? rawColour : '#c94c3d';
        roof = '#d49a3a';
      } else if (k === 'shophouse') {
        col = hasHexColour ? rawColour : CHINATOWN_WALLS[seed % CHINATOWN_WALLS.length];
        roof = CHINATOWN_ROOFS[seed % CHINATOWN_ROOFS.length];
      } else {
        col = hasHexColour ? rawColour : '#b8bec6';
        roof = '#737a84';
      }

      buildings.push({ c: coords, h, k, col, roof });
      continue;
    }

    if (tags.highway) {
      const hw = String(tags.highway);
      if (['proposed', 'construction', 'bus_stop', 'platform'].includes(hw)) continue;
      if (tags.tunnel === 'yes' || Number(tags.layer) < 0) continue;

      let cls = 'street';
      let w = 3.1;
      if (['primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link'].includes(hw)) {
        cls = 'major';
        w = hw === 'secondary' || hw === 'primary' ? 5.0 : 4.2;
      } else if (['footway', 'pedestrian', 'path', 'steps', 'cycleway', 'corridor'].includes(hw)) {
        cls = 'foot';
        w = hw === 'pedestrian' ? 3.2 : 1.7;
      } else if (hw === 'service') {
        cls = 'foot';
        w = 2.0;
      }
      const roadName =
        typeof tags.name === 'string' && tags.name.trim()
          ? tags.name.trim()
          : typeof tags['name:en'] === 'string' && tags['name:en'].trim()
            ? tags['name:en'].trim()
            : undefined;
      roads.push(roadName ? { c: rawCoords, w, cls, n: roadName } : { c: rawCoords, w, cls });
      continue;
    }

    if (
      tags.leisure === 'park' ||
      tags.leisure === 'garden' ||
      tags.leisure === 'playground' ||
      tags.landuse === 'grass' ||
      tags.landuse === 'recreation_ground'
    ) {
      const coords = cleanClosedCoords(rawCoords);
      if (coords.length >= 3) {
        parks.push({ c: coords });
      }
    }
  }

  const payload = {
    bbox: BBOX,
    generatedAt: new Date().toISOString(),
    buildings,
    roads,
    parks,
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  const jsonText = JSON.stringify(payload);
  writeFileSync(OUT_PATH, jsonText, 'utf8');

  const counts = buildings.reduce((acc, b) => {
    acc[b.k] = (acc[b.k] || 0) + 1;
    return acc;
  }, {});
  console.log(
    `Wrote ${OUT_PATH} (${(Buffer.byteLength(jsonText) / 1024).toFixed(1)} KB): ` +
      `${buildings.length} buildings (${JSON.stringify(counts)}), ` +
      `${roads.length} roads, ${parks.length} parks.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
