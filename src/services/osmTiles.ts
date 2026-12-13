import { VectorTile } from '@mapbox/vector-tile';
import earcut from 'earcut';
import { PbfReader } from 'pbf';
import * as THREE from 'three';
import type { TileLoadStatus } from '../types/photowalk.ts';
import { getArchitecturalTextures } from '../three/facadeTextures.ts';
import {
  classifyPolygonRings,
  latLngToEnu,
  latLngToTile,
  tilePixelToLatLng,
  type Point2D,
} from '../utils/geo.ts';

const TILE_ZOOM = 14;
const MAX_CACHED_TILES = 20;
const UV_SCALE_METERS = 16;

let cachedTileTemplatePromise: Promise<string> | null = null;

export async function getOpenFreeMapTileTemplate(): Promise<string> {
  if (!cachedTileTemplatePromise) {
    cachedTileTemplatePromise = fetch('https://tiles.openfreemap.org/planet')
      .then((res) => {
        if (!res.ok) throw new Error(`TileJSON HTTP ${res.status}`);
        return res.json() as Promise<{ tiles?: string[] }>;
      })
      .then((json) => {
        const tmpl = json.tiles?.[0];
        if (!tmpl) throw new Error('OpenFreeMap TileJSON missing tiles[0]');
        return tmpl;
      });
  }
  return cachedTileTemplatePromise;
}

interface MeshAccumulator {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

function createAccumulator(): MeshAccumulator {
  return { positions: [], normals: [], uvs: [], colors: [], indices: [] };
}

function buildBufferGeometry(acc: MeshAccumulator): THREE.BufferGeometry | null {
  if (acc.indices.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(acc.normals, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uvs, 2));
  if (acc.colors.length === acc.positions.length) {
    geom.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3));
  }
  geom.setIndex(acc.indices);
  geom.computeBoundingSphere();
  return geom;
}

function signedAreaXZ(pts: Array<{ x: number; z: number }>): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    a += p1.x * p2.z - p2.x * p1.z;
  }
  return a * 0.5;
}

function pointInRingXZ(x: number, z: number, ring: Array<{ x: number; z: number }>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function parseBuildingColor(raw: unknown, height: number, seed: number): THREE.Color {
  if (typeof raw === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.trim())) {
    const c = new THREE.Color(raw.trim());
    // Desaturate slightly so real directional sunlight and sky color lead
    c.lerp(new THREE.Color('#c8c4bc'), 0.35);
    return c;
  }
  const t = (Math.sin(seed * 19.13) + 1) * 0.5;
  if (height > 85) {
    // Tall glass/steel towers: cool architectural silver-slate
    return new THREE.Color().setHSL(0.58 + t * 0.04, 0.12, 0.72 + t * 0.1);
  }
  if (height > 32) {
    // Mid-rise: warm limestone & concrete
    return new THREE.Color().setHSL(0.1 + t * 0.03, 0.14, 0.74 + t * 0.1);
  }
  // Low-rise shophouses / civic buildings: warm sandstone / pale terracotta
  return new THREE.Color().setHSL(0.08 + t * 0.04, 0.18, 0.72 + t * 0.12);
}

function appendFlatPolygon(
  acc: MeshAccumulator,
  ringsXZ: Array<Array<{ x: number; z: number }>>,
  y: number,
  color: THREE.Color,
  uvScale = 1 / 20,
) {
  if (ringsXZ.length === 0 || ringsXZ[0].length < 3) return;
  const flatCoords: number[] = [];
  const holeIndices: number[] = [];
  let vertexCount = 0;

  for (let r = 0; r < ringsXZ.length; r++) {
    const ring = ringsXZ[r];
    if (ring.length < 3) continue;
    if (r > 0) holeIndices.push(vertexCount);
    for (const pt of ring) {
      flatCoords.push(pt.x, pt.z);
      vertexCount++;
    }
  }

  const tris = earcut(flatCoords, holeIndices.length > 0 ? holeIndices : undefined, 2);
  if (tris.length === 0) return;

  const baseIdx = acc.positions.length / 3;
  for (let i = 0; i < flatCoords.length; i += 2) {
    const x = flatCoords[i];
    const z = flatCoords[i + 1];
    acc.positions.push(x, y, z);
    acc.normals.push(0, 1, 0);
    acc.uvs.push(x * uvScale, z * uvScale);
    acc.colors.push(color.r, color.g, color.b);
  }

  for (let i = 0; i < tris.length; i += 3) {
    const i0 = tris[i];
    const i1 = tris[i + 1];
    const i2 = tris[i + 2];
    const x0 = flatCoords[i0 * 2];
    const z0 = flatCoords[i0 * 2 + 1];
    const x1 = flatCoords[i1 * 2];
    const z1 = flatCoords[i1 * 2 + 1];
    const x2 = flatCoords[i2 * 2];
    const z2 = flatCoords[i2 * 2 + 1];
    // Ensure Three.js upward +Y normal: (p1 - p0) x (p2 - p0) has y = (z1-z0)*(x2-x0) - (x1-x0)*(z2-z0)
    const crossY = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0);
    if (crossY >= 0) {
      acc.indices.push(baseIdx + i0, baseIdx + i1, baseIdx + i2);
    } else {
      acc.indices.push(baseIdx + i0, baseIdx + i2, baseIdx + i1);
    }
  }
}

function appendBuilding(
  wallAcc: MeshAccumulator,
  roofAcc: MeshAccumulator,
  outerXZ: Array<{ x: number; z: number }>,
  holesXZ: Array<Array<{ x: number; z: number }>>,
  minY: number,
  maxY: number,
  wallColor: THREE.Color,
  roofColor: THREE.Color,
) {
  // Normalize winding in ENU (x, z): outer > 0, holes < 0
  const normOuter = signedAreaXZ(outerXZ) >= 0 ? outerXZ : [...outerXZ].reverse();
  const normHoles = holesXZ.map((h) => (signedAreaXZ(h) <= 0 ? h : [...h].reverse()));

  // Roof cap
  appendFlatPolygon(roofAcc, [normOuter, ...normHoles], maxY, roofColor, 1 / UV_SCALE_METERS);

  // Walls for outer ring + courtyard holes
  const rings = [normOuter, ...normHoles];
  const vTop = maxY / UV_SCALE_METERS;
  const vBot = minY / UV_SCALE_METERS;

  for (const ring of rings) {
    let uCursor = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 0.1) continue;

      const nx = dz / segLen;
      const nz = -dx / segLen;
      const u0 = uCursor / UV_SCALE_METERS;
      uCursor += segLen;
      const u1 = uCursor / UV_SCALE_METERS;

      const base = wallAcc.positions.length / 3;
      wallAcc.positions.push(
        a.x, minY, a.z,
        a.x, maxY, a.z,
        b.x, maxY, b.z,
        b.x, minY, b.z,
      );
      for (let k = 0; k < 4; k++) {
        wallAcc.normals.push(nx, 0, nz);
        wallAcc.colors.push(wallColor.r, wallColor.g, wallColor.b);
      }
      wallAcc.uvs.push(u0, vBot, u0, vTop, u1, vTop, u1, vBot);
      wallAcc.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
}

function appendRoadRibbon(
  acc: MeshAccumulator,
  pts: Array<{ x: number; z: number }>,
  halfWidth: number,
  y: number,
  color: THREE.Color,
) {
  if (pts.length < 2) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.25) continue;
    const px = (-dz / len) * halfWidth;
    const pz = (dx / len) * halfWidth;

    const base = acc.positions.length / 3;
    acc.positions.push(
      a.x - px, y, a.z - pz,
      a.x + px, y, a.z + pz,
      b.x + px, y, b.z + pz,
      b.x - px, y, b.z - pz,
    );
    for (let k = 0; k < 4; k++) {
      acc.normals.push(0, 1, 0);
      acc.uvs.push(0, 0);
      acc.colors.push(color.r, color.g, color.b);
    }
    acc.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

interface LoadedTileEntry {
  key: string;
  group: THREE.Group;
  wallMat?: THREE.MeshStandardMaterial;
  lastUsed: number;
}

export class OsmCityTileManager {
  readonly root: THREE.Group;
  private tiles = new Map<string, LoadedTileEntry>();
  private inFlight = new Set<string>();
  private abortController: AbortController | null = null;
  private originLat = 0;
  private originLng = 0;
  private useCounter = 0;
  private nightGlow = 0;
  private fallbackGroup: THREE.Group | null = null;
  private activeCenterKey = '';

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'osm-city-tiles';
  }

  setNightGlow(factor01: number) {
    this.nightGlow = Math.max(0, Math.min(1, factor01));
    const intensity = this.nightGlow * 0.9;
    for (const entry of this.tiles.values()) {
      if (entry.wallMat) {
        entry.wallMat.emissiveIntensity = intensity;
      }
    }
  }

  resetOrigin(originLat: number, originLng: number) {
    if (
      Math.abs(this.originLat - originLat) < 1e-6 &&
      Math.abs(this.originLng - originLng) < 1e-6
    ) {
      return;
    }
    this.originLat = originLat;
    this.originLng = originLng;
    this.clearAll();
  }

  clearAll() {
    this.abortController?.abort();
    this.abortController = null;
    this.inFlight.clear();
    this.activeCenterKey = '';
    for (const entry of this.tiles.values()) {
      this.disposeGroup(entry.group);
      this.root.remove(entry.group);
    }
    this.tiles.clear();
    if (this.fallbackGroup) {
      this.disposeGroup(this.fallbackGroup);
      this.root.remove(this.fallbackGroup);
      this.fallbackGroup = null;
    }
  }

  private disposeGroup(group: THREE.Group) {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  }

  private evictIfNeeded(protectedKeys: Set<string>) {
    if (this.tiles.size <= MAX_CACHED_TILES) return;
    const sorted = [...this.tiles.values()]
      .filter((t) => !protectedKeys.has(t.key))
      .sort((a, b) => a.lastUsed - b.lastUsed);
    while (this.tiles.size > MAX_CACHED_TILES && sorted.length > 0) {
      const victim = sorted.shift()!;
      this.disposeGroup(victim.group);
      this.root.remove(victim.group);
      this.tiles.delete(victim.key);
    }
  }

  async updateCenter(
    lat: number,
    lng: number,
    originLat: number,
    originLng: number,
    onStatus?: (status: TileLoadStatus) => void,
    excludeBbox?: { minLat: number; maxLat: number; minLng: number; maxLng: number },
    compactMode = false,
  ) {
    this.resetOrigin(originLat, originLng);

    const center = latLngToTile(lat, lng, TILE_ZOOM);
    const baseKey = `${center.z}/${center.x}/${center.y}`;
    const centerKey = `${baseKey}${excludeBbox ? ':ex' : ''}${compactMode ? ':c' : ''}`;
    if (centerKey === this.activeCenterKey && this.tiles.has(baseKey)) {
      return;
    }
    this.activeCenterKey = centerKey;

    const offsets = compactMode
      ? [[0, 0]]
      : [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [-1, -1],
          [1, -1],
          [-1, 1],
        ];
    const n = Math.pow(2, TILE_ZOOM);
    const targets = offsets
      .map(([dx, dy]) => ({
        x: ((center.x + dx) % n + n) % n,
        y: Math.max(0, Math.min(n - 1, center.y + dy)),
        z: TILE_ZOOM,
      }))
      .map((t) => ({ ...t, key: `${t.z}/${t.x}/${t.y}` }));

    const protectedKeys = new Set(targets.map((t) => t.key));
    const missing = targets.filter((t) => !this.tiles.has(t.key) && !this.inFlight.has(t.key));

    for (const t of targets) {
      const existing = this.tiles.get(t.key);
      if (existing) existing.lastUsed = ++this.useCounter;
    }

    if (missing.length === 0) {
      onStatus?.({
        state: this.fallbackGroup ? 'fallback' : 'ready',
        loadedCount: targets.length,
        totalCount: targets.length,
      });
      return;
    }

    this.abortController?.abort();
    const controller = new AbortController();
    this.abortController = controller;

    onStatus?.({
      state: 'loading',
      loadedCount: targets.length - missing.length,
      totalCount: targets.length,
      message: 'Streaming 3D city geometry…',
    });

    let template: string;
    try {
      template = await getOpenFreeMapTileTemplate();
    } catch {
      this.ensureProceduralFallback();
      onStatus?.({
        state: 'fallback',
        loadedCount: 0,
        totalCount: targets.length,
        message: 'Offline procedural skyline active',
      });
      return;
    }

    let loaded = targets.length - missing.length;
    let failedCount = 0;

    await Promise.all(
      missing.map(async (target) => {
        if (controller.signal.aborted) return;
        this.inFlight.add(target.key);
        try {
          const url = template
            .replace('{z}', String(target.z))
            .replace('{x}', String(target.x))
            .replace('{y}', String(target.y));
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const buf = await res.arrayBuffer();
          if (controller.signal.aborted) return;
          await new Promise((r) => setTimeout(r, 8));
          if (controller.signal.aborted) return;

          const built = this.buildTileMeshGroup(
            buf,
            target.x,
            target.y,
            target.z,
            originLat,
            originLng,
            excludeBbox,
          );
          if (this.fallbackGroup) {
            this.disposeGroup(this.fallbackGroup);
            this.root.remove(this.fallbackGroup);
            this.fallbackGroup = null;
          }
          this.root.add(built.group);
          this.tiles.set(target.key, {
            key: target.key,
            group: built.group,
            wallMat: built.wallMat,
            lastUsed: ++this.useCounter,
          });
          loaded++;
          onStatus?.({
            state: loaded >= targets.length ? 'ready' : 'loading',
            loadedCount: loaded,
            totalCount: targets.length,
          });
        } catch (err) {
          if ((err as Error).name !== 'AbortError') {
            failedCount++;
          }
        } finally {
          this.inFlight.delete(target.key);
        }
      }),
    );

    if (!controller.signal.aborted) {
      this.evictIfNeeded(protectedKeys);
      if (this.tiles.size === 0 && failedCount > 0) {
        this.ensureProceduralFallback();
        onStatus?.({
          state: 'fallback',
          loadedCount: 0,
          totalCount: targets.length,
          message: 'Offline procedural skyline active',
        });
      } else {
        onStatus?.({
          state: 'ready',
          loadedCount: Math.min(targets.length, loaded),
          totalCount: targets.length,
        });
      }
    }
  }

  private buildTileMeshGroup(
    buffer: ArrayBuffer,
    tx: number,
    ty: number,
    tz: number,
    originLat: number,
    originLng: number,
    excludeBbox?: { minLat: number; maxLat: number; minLng: number; maxLng: number },
  ): { group: THREE.Group; wallMat?: THREE.MeshStandardMaterial } {
    const group = new THREE.Group();
    group.name = `tile-${tz}-${tx}-${ty}`;
    const vt = new VectorTile(new PbfReader(new Uint8Array(buffer)));

    const toEnuRing = (pts: Point2D[], extent: number): Array<{ x: number; z: number }> =>
      pts.map((p) => {
        const ll = tilePixelToLatLng(p.x, p.y, extent, tx, ty, tz);
        return latLngToEnu(ll.lat, ll.lng, originLat, originLng);
      });

    // 1. Water
    const waterAcc = createAccumulator();
    const waterColor = new THREE.Color('#2b5875');
    const waterLayer = vt.layers.water;
    if (waterLayer) {
      for (let i = 0; i < waterLayer.length; i++) {
        const f = waterLayer.feature(i);
        if (f.type !== 3) continue;
        const polys = classifyPolygonRings(f.loadGeometry());
        for (const poly of polys) {
          const ringsXZ = [
            toEnuRing(poly.outer, f.extent),
            ...poly.holes.map((h) => toEnuRing(h, f.extent)),
          ];
          appendFlatPolygon(waterAcc, ringsXZ, 0.0, waterColor, 1 / 40);
        }
      }
    }
    const waterGeom = buildBufferGeometry(waterAcc);
    if (waterGeom) {
      const waterMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.22,
        metalness: 0.1,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const waterMesh = new THREE.Mesh(waterGeom, waterMat);
      waterMesh.receiveShadow = true;
      group.add(waterMesh);
    }

    // 2. Parks & Green Spaces + Instanced Trees
    const parkAcc = createAccumulator();
    const parkColor = new THREE.Color('#445e45');
    const treePositions: Array<{ x: number; z: number; scale: number }> = [];
    const parkLayer = vt.layers.park;
    if (parkLayer) {
      for (let i = 0; i < parkLayer.length; i++) {
        const f = parkLayer.feature(i);
        if (f.type !== 3) continue;
        const polys = classifyPolygonRings(f.loadGeometry());
        for (const poly of polys) {
          const outerXZ = toEnuRing(poly.outer, f.extent);
          const holesXZ = poly.holes.map((h) => toEnuRing(h, f.extent));
          appendFlatPolygon(parkAcc, [outerXZ, ...holesXZ], 0.08, parkColor, 1 / 30);

          if (treePositions.length < 150 && outerXZ.length >= 3) {
            let minX = Infinity,
              maxX = -Infinity,
              minZ = Infinity,
              maxZ = -Infinity;
            for (const p of outerXZ) {
              if (p.x < minX) minX = p.x;
              if (p.x > maxX) maxX = p.x;
              if (p.z < minZ) minZ = p.z;
              if (p.z > maxZ) maxZ = p.z;
            }
            const spanX = maxX - minX;
            const spanZ = maxZ - minZ;
            if (spanX > 18 && spanZ > 18) {
              const attempts = Math.min(18, Math.floor((spanX * spanZ) / 900));
              for (let a = 0; a < attempts && treePositions.length < 150; a++) {
                const s1 = Math.abs(Math.sin((i + 1) * 31.7 + a * 13.1));
                const s2 = Math.abs(Math.cos((i + 1) * 17.3 + a * 29.9));
                const px = minX + s1 * spanX;
                const pz = minZ + s2 * spanZ;
                if (pointInRingXZ(px, pz, outerXZ)) {
                  treePositions.push({
                    x: px,
                    z: pz,
                    scale: 0.75 + (s1 * 0.65),
                  });
                }
              }
            }
          }
        }
      }
    }
    const parkGeom = buildBufferGeometry(parkAcc);
    if (parkGeom) {
      const parkMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.0,
      });
      const parkMesh = new THREE.Mesh(parkGeom, parkMat);
      parkMesh.receiveShadow = true;
      group.add(parkMesh);
    }

    if (treePositions.length > 0) {
      const canopyGeom = new THREE.IcosahedronGeometry(3.4, 1);
      const canopyMat = new THREE.MeshStandardMaterial({
        color: '#3f5f40',
        roughness: 0.9,
        metalness: 0,
      });
      const canopyInst = new THREE.InstancedMesh(canopyGeom, canopyMat, treePositions.length);
      canopyInst.castShadow = true;
      canopyInst.receiveShadow = true;

      const trunkGeom = new THREE.CylinderGeometry(0.35, 0.5, 4.2, 5);
      const trunkMat = new THREE.MeshStandardMaterial({
        color: '#4e4238',
        roughness: 0.95,
      });
      const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, treePositions.length);
      trunkInst.castShadow = true;

      const dummy = new THREE.Object3D();
      treePositions.forEach((tp, idx) => {
        dummy.position.set(tp.x, 5.4 * tp.scale, tp.z);
        dummy.scale.set(tp.scale, tp.scale * 1.15, tp.scale);
        dummy.updateMatrix();
        canopyInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tp.x, 2.1 * tp.scale, tp.z);
        dummy.scale.set(tp.scale, tp.scale, tp.scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, dummy.matrix);
      });
      canopyInst.instanceMatrix.needsUpdate = true;
      trunkInst.instanceMatrix.needsUpdate = true;
      group.add(canopyInst, trunkInst);
    }

    // 3. Roads & Footways
    const roadAcc = createAccumulator();
    const roadLayer = vt.layers.transportation;
    if (roadLayer) {
      const majorCol = new THREE.Color('#3d4148');
      const streetCol = new THREE.Color('#4c5057');
      const footCol = new THREE.Color('#77766f');

      for (let i = 0; i < roadLayer.length; i++) {
        const f = roadLayer.feature(i);
        if (f.type !== 2) continue;
        const cls = String(f.properties.class ?? '');
        let halfW = 2.6;
        let col = streetCol;
        let y = 0.14;

        if (cls === 'motorway' || cls === 'trunk' || cls === 'primary') {
          halfW = 5.4;
          col = majorCol;
          y = 0.15;
        } else if (cls === 'secondary' || cls === 'tertiary') {
          halfW = 3.8;
          col = majorCol;
          y = 0.145;
        } else if (
          cls === 'path' ||
          cls === 'footway' ||
          cls === 'pedestrian' ||
          cls === 'steps' ||
          cls === 'cycleway'
        ) {
          halfW = 1.6;
          col = footCol;
          y = 0.17;
        }

        const lines = f.loadGeometry();
        for (const line of lines) {
          const pts = toEnuRing(line, f.extent);
          appendRoadRibbon(roadAcc, pts, halfW, y, col);
        }
      }
    }
    const roadGeom = buildBufferGeometry(roadAcc);
    if (roadGeom) {
      const roadMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.04,
      });
      const roadMesh = new THREE.Mesh(roadGeom, roadMat);
      roadMesh.receiveShadow = true;
      group.add(roadMesh);
    }

    // 4. 3D Buildings (merged walls + roofs)
    const wallAcc = createAccumulator();
    const roofAcc = createAccumulator();
    const buildingLayer = vt.layers.building;
    let wallMat: THREE.MeshStandardMaterial | undefined;

    if (buildingLayer) {
      for (let i = 0; i < buildingLayer.length; i++) {
        const f = buildingLayer.feature(i);
        if (f.type !== 3) continue;
        if (f.properties.hide_3d === true || f.properties.hide_3d === 'true') continue;

        const rawH = Number(f.properties.render_height ?? 14);
        const rawMin = Number(f.properties.render_min_height ?? 0);
        const height = Math.max(3.5, Math.min(650, Number.isFinite(rawH) ? rawH : 14));
        const minHeight = Math.max(
          0,
          Math.min(height - 1.5, Number.isFinite(rawMin) ? rawMin : 0),
        );

        const wallColor = parseBuildingColor(f.properties.colour, height, i + tx * 7 + ty * 13);
        const roofColor = wallColor.clone().multiplyScalar(0.88);

        const polys = classifyPolygonRings(f.loadGeometry());
        for (const poly of polys) {
          if (excludeBbox && poly.outer.length > 0) {
            const ll0 = tilePixelToLatLng(poly.outer[0].x, poly.outer[0].y, f.extent, tx, ty, tz);
            if (
              ll0.lat >= excludeBbox.minLat &&
              ll0.lat <= excludeBbox.maxLat &&
              ll0.lng >= excludeBbox.minLng &&
              ll0.lng <= excludeBbox.maxLng
            ) {
              continue;
            }
          }
          const outerXZ = toEnuRing(poly.outer, f.extent);
          if (outerXZ.length < 3) continue;
          const holesXZ = poly.holes.map((h) => toEnuRing(h, f.extent));
          appendBuilding(wallAcc, roofAcc, outerXZ, holesXZ, minHeight, height, wallColor, roofColor);
        }
      }
    }

    const wallGeom = buildBufferGeometry(wallAcc);
    if (wallGeom) {
      const tex = getArchitecturalTextures();
      wallMat = new THREE.MeshStandardMaterial({
        map: tex.wallMap,
        roughnessMap: tex.wallRoughnessMap,
        emissive: new THREE.Color('#ffcf87'),
        emissiveMap: tex.wallEmissiveMap,
        emissiveIntensity: this.nightGlow * 0.9,
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.14,
      });
      const wallMesh = new THREE.Mesh(wallGeom, wallMat);
      wallMesh.userData.isFacadeWall = true;
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      group.add(wallMesh);
    }

    const roofGeom = buildBufferGeometry(roofAcc);
    if (roofGeom) {
      const roofMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.05,
      });
      const roofMesh = new THREE.Mesh(roofGeom, roofMat);
      roofMesh.castShadow = true;
      roofMesh.receiveShadow = true;
      group.add(roofMesh);
    }

    return { group, wallMat };
  }

  private ensureProceduralFallback() {
    if (this.fallbackGroup) return;
    const group = new THREE.Group();
    group.name = 'procedural-fallback-city';
    const tex = getArchitecturalTextures();
    const mat = new THREE.MeshStandardMaterial({
      color: '#c9c3b8',
      map: tex.wallMap,
      roughnessMap: tex.wallRoughnessMap,
      emissive: new THREE.Color('#ffcf87'),
      emissiveMap: tex.wallEmissiveMap,
      emissiveIntensity: 0.2,
      roughness: 0.85,
      metalness: 0.1,
    });

    for (let gx = -5; gx <= 5; gx++) {
      for (let gz = -5; gz <= 5; gz++) {
        if (Math.abs(gx) <= 1 && Math.abs(gz) <= 1) continue; // Keep plaza open around origin
        const seed = Math.abs(gx * 37 + gz * 91);
        const w = 22 + (seed % 18);
        const d = 22 + ((seed * 3) % 18);
        const h = 16 + ((seed * 17) % 110);
        const geom = new THREE.BoxGeometry(w, h, d);
        const mesh = new THREE.Mesh(geom, mat);
        mesh.position.set(gx * 52, h * 0.5, gz * 52);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
    this.fallbackGroup = group;
    this.root.add(group);
  }
}
