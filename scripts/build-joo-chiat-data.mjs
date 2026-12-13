import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, '../public/data/joo-chiat-district.json');

const BBOX = {
  minLat: 1.3035,
  maxLat: 1.3155,
  minLng: 103.898,
  maxLng: 103.9078,
};

const QUADRANTS = [
  '103.8980,1.3035,103.9029,1.3095',
  '103.9029,1.3035,103.9078,1.3095',
  '103.8980,1.3095,103.9029,1.3155',
  '103.9029,1.3095,103.9078,1.3155',
];

const PERANAKAN_PASTELS = [
  '#a8d5c2', // Celadon mint
  '#e8b8be', // Peranakan rose pink
  '#f0d797', // Buttercream yellow
  '#9ec5df', // Sky porcelain blue
  '#e2ac75', // Warm ochre
  '#d98f76', // Terracotta coral
  '#e6dfd1', // Limewash cream
  '#b6d1b0', // Sage jade
  '#e3c4a8', // Peach sandstone
];

const TERRACOTTA_ROOFS = ['#9e503c', '#8f4735', '#a85b44'];

const HERITAGE_STREET_REGEX =
  /Koon Seng|Joo Chiat|East Coast|Tembeling|Everitt|Ceylon|Crane|Duku|Pennefather|Fowlie|Dunman|Haig|Stangee|Pulasan|Rambai|Teng Tong|Chiku|Nangka|Manggis|Langsat|Onan/i;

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

async function main() {
  const nodes = new Map();
  const ways = new Map();

  for (let i = 0; i < QUADRANTS.length; i++) {
    const bbox = QUADRANTS[i];
    const url = `https://api.openstreetmap.org/api/0.6/map.json?bbox=${bbox}`;
    console.log(`Fetching quadrant ${i + 1}/${QUADRANTS.length}: ${bbox}`);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'PhotoWalkPlanner/1.0' },
    });
    if (!res.ok) {
      throw new Error(`OSM API quadrant ${i + 1} failed: HTTP ${res.status}`);
    }
    const data = await res.json();
    for (const el of data.elements || []) {
      if (el.type === 'node') {
        nodes.set(el.id, [round5(el.lon), round5(el.lat)]);
      } else if (el.type === 'way' && !ways.has(el.id)) {
        ways.set(el.id, el);
      }
    }
    if (i < QUADRANTS.length - 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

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

      // Parse height or levels
      let h = 0;
      if (tags.height) {
        const parsed = parseFloat(String(tags.height).replace(/[^\d.]/g, ''));
        if (Number.isFinite(parsed) && parsed > 2) h = parsed;
      }
      if (!h && tags['building:levels']) {
        const lv = parseFloat(String(tags['building:levels']));
        if (Number.isFinite(lv) && lv > 0) h = lv * 3.4;
      }

      const isTemple =
        tags.amenity === 'place_of_worship' || /temple|church|mosque/i.test(name);
      const isHeritageStreet = HERITAGE_STREET_REGEX.test(addrStreet);
      const seed = seededIndex(way.id, Math.round(coords[0][0] * 10000));

      if (!h) {
        if (isTemple) {
          h = 15.5;
        } else if (bType === 'commercial' || bType === 'retail') {
          h = 10.2 + (seed % 4) * 0.8;
        } else if (bType === 'apartments' || bType === 'condominium' || bType === 'school') {
          h = 16.5 + (seed % 5) * 2.2;
        } else if (isHeritageStreet || areaSqM < 750) {
          h = 8.8 + (seed % 4) * 0.7;
        } else {
          h = 11.5;
        }
      }
      h = Math.round(Math.max(3.5, Math.min(85, h)) * 10) / 10;

      let k = 'modern';
      if (isTemple) {
        k = 'temple';
      } else if (
        h <= 14.5 &&
        (isHeritageStreet ||
          (['terrace', 'house', 'commercial', 'retail', 'semidetached_house', 'yes'].includes(
            bType,
          ) &&
            areaSqM < 900))
      ) {
        k = 'shophouse';
      }

      let col = '#c2c6cc';
      let roof = '#8b9098';
      const rawColour = String(tags['building:colour'] || '').trim();
      const hasHexColour = /^#[0-9a-fA-F]{6}$/.test(rawColour);

      if (k === 'temple') {
        col = hasHexColour ? rawColour : '#e2c07a';
        roof = '#c98842';
      } else if (k === 'shophouse') {
        col = hasHexColour ? rawColour : PERANAKAN_PASTELS[seed % PERANAKAN_PASTELS.length];
        roof = TERRACOTTA_ROOFS[seed % TERRACOTTA_ROOFS.length];
      } else {
        col = hasHexColour ? rawColour : '#c2c6cc';
        roof = '#7a808a';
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
        w = hw === 'secondary' || hw === 'primary' ? 4.8 : 4.2;
      } else if (['footway', 'pedestrian', 'path', 'steps', 'cycleway', 'corridor'].includes(hw)) {
        cls = 'foot';
        w = 1.7;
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

  const counts = buildings.reduce(
    (acc, b) => {
      acc[b.k] = (acc[b.k] || 0) + 1;
      return acc;
    },
    {},
  );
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
