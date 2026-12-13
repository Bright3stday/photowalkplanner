import earcut from 'earcut';
import * as THREE from 'three';
import { getArchitecturalTextures, getShophouseTextures } from '../three/facadeTextures.ts';
import type { RoadPolyline } from '../utils/facadeLight.ts';
import { latLngToEnu } from '../utils/geo.ts';

export type BundledDistrictId = 'joo-chiat' | 'chinatown';

export interface GeoBbox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export const JOO_CHIAT_BBOX: GeoBbox = {
  minLat: 1.3035,
  maxLat: 1.3155,
  minLng: 103.898,
  maxLng: 103.9078,
};

export const CHINATOWN_BBOX: GeoBbox = {
  minLat: 1.2765,
  maxLat: 1.2875,
  minLng: 103.839,
  maxLng: 103.8505,
};

function isInsideBbox(lat: number, lng: number, bbox: GeoBbox): boolean {
  return lat >= bbox.minLat && lat <= bbox.maxLat && lng >= bbox.minLng && lng <= bbox.maxLng;
}

export function isInsideJooChiatBbox(lat: number, lng: number): boolean {
  return isInsideBbox(lat, lng, JOO_CHIAT_BBOX);
}

export function isInsideChinatownBbox(lat: number, lng: number): boolean {
  return isInsideBbox(lat, lng, CHINATOWN_BBOX);
}

export function getBundledDistrictAt(lat: number, lng: number): BundledDistrictId | null {
  if (isInsideJooChiatBbox(lat, lng)) return 'joo-chiat';
  if (isInsideChinatownBbox(lat, lng)) return 'chinatown';
  return null;
}

interface RawBuilding {
  c: [number, number][];
  h: number;
  k: 'shophouse' | 'modern' | 'temple';
  col: string;
  roof: string;
}

interface RawRoad {
  c: [number, number][];
  w: number;
  cls: 'major' | 'street' | 'foot';
  n?: string;
}

interface RawPark {
  c: [number, number][];
}

interface JooChiatDataset {
  bbox: GeoBbox;
  buildings: RawBuilding[];
  roads: RawRoad[];
  parks: RawPark[];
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
  geom.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3));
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

function pushUpwardTri(
  acc: MeshAccumulator,
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  color: THREE.Color,
) {
  const ab = new THREE.Vector3().subVectors(b, a);
  const ac = new THREE.Vector3().subVectors(c, a);
  const n = new THREE.Vector3().crossVectors(ab, ac);

  let p1 = b;
  let p2 = c;
  if (n.y < 0) {
    p1 = c;
    p2 = b;
    n.negate();
  }
  if (n.lengthSq() < 1e-8) return;
  n.normalize();

  const base = acc.positions.length / 3;
  acc.positions.push(a.x, a.y, a.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
  for (let k = 0; k < 3; k++) {
    acc.normals.push(n.x, n.y, n.z);
    acc.colors.push(color.r, color.g, color.b);
  }
  acc.uvs.push(a.x / 10, a.z / 10, p1.x / 10, p1.z / 10, p2.x / 10, p2.z / 10);
  acc.indices.push(base, base + 1, base + 2);
}

function appendFlatCap(
  acc: MeshAccumulator,
  pts: Array<{ x: number; z: number }>,
  y: number,
  color: THREE.Color,
  uvScale = 1 / 16,
) {
  if (pts.length < 3) return;
  const flat: number[] = [];
  for (const p of pts) flat.push(p.x, p.z);
  const tris = earcut(flat, undefined, 2);
  if (tris.length === 0) return;

  const base = acc.positions.length / 3;
  for (const p of pts) {
    acc.positions.push(p.x, y, p.z);
    acc.normals.push(0, 1, 0);
    acc.uvs.push(p.x * uvScale, p.z * uvScale);
    acc.colors.push(color.r, color.g, color.b);
  }
  for (let i = 0; i < tris.length; i += 3) {
    const i0 = tris[i];
    const i1 = tris[i + 1];
    const i2 = tris[i + 2];
    const crossY =
      (pts[i1].z - pts[i0].z) * (pts[i2].x - pts[i0].x) -
      (pts[i1].x - pts[i0].x) * (pts[i2].z - pts[i0].z);
    if (crossY >= 0) {
      acc.indices.push(base + i0, base + i1, base + i2);
    } else {
      acc.indices.push(base + i0, base + i2, base + i1);
    }
  }
}

function appendShophouseBuilding(
  wallAcc: MeshAccumulator,
  roofAcc: MeshAccumulator,
  rawRing: Array<{ x: number; z: number }>,
  height: number,
  wallColor: THREE.Color,
  roofColor: THREE.Color,
) {
  const ring = signedAreaXZ(rawRing) >= 0 ? rawRing : [...rawRing].reverse();

  // Walls: UV u = meters / 8, v = 0 (ground) .. 1 (eaves) so colonnade & shutters align
  let uCursor = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.15) continue;

    const nx = dz / segLen;
    const nz = -dx / segLen;
    const u0 = uCursor / 8;
    uCursor += segLen;
    const u1 = uCursor / 8;

    const base = wallAcc.positions.length / 3;
    wallAcc.positions.push(a.x, 0, a.z, a.x, height, a.z, b.x, height, b.z, b.x, 0, b.z);
    for (let k = 0; k < 4; k++) {
      wallAcc.normals.push(nx, 0, nz);
      wallAcc.colors.push(wallColor.r, wallColor.g, wallColor.b);
    }
    wallAcc.uvs.push(u0, 0, u0, 1, u1, 1, u1, 0);
    wallAcc.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // Pitched terracotta hipped roof for 4-corner shophouse footprints; earcut cap otherwise
  if (ring.length === 4) {
    const p0 = new THREE.Vector3(ring[0].x, height, ring[0].z);
    const p1 = new THREE.Vector3(ring[1].x, height, ring[1].z);
    const p2 = new THREE.Vector3(ring[2].x, height, ring[2].z);
    const p3 = new THREE.Vector3(ring[3].x, height, ring[3].z);

    const d01 = p0.distanceTo(p1);
    const d12 = p1.distanceTo(p2);
    const ridgeH = 1.65;

    if (d01 >= d12) {
      const mA = new THREE.Vector3().addVectors(p3, p0).multiplyScalar(0.5);
      const mB = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      const rA = mA.clone().lerp(mB, 0.16);
      const rB = mB.clone().lerp(mA, 0.16);
      rA.y = height + ridgeH;
      rB.y = height + ridgeH;

      pushUpwardTri(roofAcc, p0, p1, rB, roofColor);
      pushUpwardTri(roofAcc, p0, rB, rA, roofColor);
      pushUpwardTri(roofAcc, p1, p2, rB, roofColor);
      pushUpwardTri(roofAcc, p2, p3, rA, roofColor);
      pushUpwardTri(roofAcc, p2, rA, rB, roofColor);
      pushUpwardTri(roofAcc, p3, p0, rA, roofColor);
    } else {
      const mA = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
      const mB = new THREE.Vector3().addVectors(p2, p3).multiplyScalar(0.5);
      const rA = mA.clone().lerp(mB, 0.16);
      const rB = mB.clone().lerp(mA, 0.16);
      rA.y = height + ridgeH;
      rB.y = height + ridgeH;

      pushUpwardTri(roofAcc, p0, p1, rA, roofColor);
      pushUpwardTri(roofAcc, p1, p2, rB, roofColor);
      pushUpwardTri(roofAcc, p1, rB, rA, roofColor);
      pushUpwardTri(roofAcc, p2, p3, rB, roofColor);
      pushUpwardTri(roofAcc, p3, p0, rA, roofColor);
      pushUpwardTri(roofAcc, p3, rA, rB, roofColor);
    }
  } else {
    appendFlatCap(roofAcc, ring, height, roofColor);
  }
}

function appendModernBuilding(
  wallAcc: MeshAccumulator,
  roofAcc: MeshAccumulator,
  rawRing: Array<{ x: number; z: number }>,
  height: number,
  wallColor: THREE.Color,
  roofColor: THREE.Color,
) {
  const ring = signedAreaXZ(rawRing) >= 0 ? rawRing : [...rawRing].reverse();
  appendFlatCap(roofAcc, ring, height, roofColor);

  const vTop = height / 16;
  let uCursor = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.15) continue;

    const nx = dz / segLen;
    const nz = -dx / segLen;
    const u0 = uCursor / 16;
    uCursor += segLen;
    const u1 = uCursor / 16;

    const base = wallAcc.positions.length / 3;
    wallAcc.positions.push(a.x, 0, a.z, a.x, height, a.z, b.x, height, b.z, b.x, 0, b.z);
    for (let k = 0; k < 4; k++) {
      wallAcc.normals.push(nx, 0, nz);
      wallAcc.colors.push(wallColor.r, wallColor.g, wallColor.b);
    }
    wallAcc.uvs.push(u0, 0, u0, vTop, u1, vTop, u1, 0);
    wallAcc.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

function appendRoadRibbon(
  acc: MeshAccumulator,
  pts: Array<{ x: number; z: number }>,
  halfWidth: number,
  y: number,
  color: THREE.Color,
) {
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

const cachedDatasetPromises = new Map<BundledDistrictId, Promise<JooChiatDataset>>();

async function fetchDistrictDataset(districtId: BundledDistrictId): Promise<JooChiatDataset> {
  let promise = cachedDatasetPromises.get(districtId);
  if (!promise) {
    const filename =
      districtId === 'chinatown' ? 'chinatown-district.json' : 'joo-chiat-district.json';
    promise = fetch(`${import.meta.env.BASE_URL}data/${filename}`)
      .then((res) => {
        if (!res.ok) throw new Error(`${districtId} dataset HTTP ${res.status}`);
        return res.json() as Promise<JooChiatDataset>;
      })
      .catch((err) => {
        cachedDatasetPromises.delete(districtId);
        throw err;
      });
    cachedDatasetPromises.set(districtId, promise);
  }
  return promise;
}

export async function getBundledNamedRoadsAt(
  lat: number,
  lng: number,
): Promise<RoadPolyline[]> {
  const district = getBundledDistrictAt(lat, lng);
  if (!district) return [];
  const dataset = await fetchDistrictDataset(district);
  const named: RoadPolyline[] = [];
  for (const r of dataset.roads) {
    if (r.n && r.c.length >= 2) {
      named.push({ name: r.n, coordinates: r.c });
    }
  }
  return named;
}

export class JooChiatDistrictManager {
  readonly root: THREE.Group;
  private builtKey = '';
  private loadedDistrictId: BundledDistrictId | null = null;
  private shophouseMat: THREE.MeshStandardMaterial | null = null;
  private modernMat: THREE.MeshStandardMaterial | null = null;
  private nightGlow = 0;
  private activeLoadToken = 0;

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'heritage-district-bundle';
  }

  setNightGlow(factor01: number) {
    this.nightGlow = Math.max(0, Math.min(1, factor01));
    if (this.shophouseMat) {
      this.shophouseMat.emissiveIntensity = this.nightGlow * 1.15;
    }
    if (this.modernMat) {
      this.modernMat.emissiveIntensity = this.nightGlow * 0.85;
    }
  }

  clear() {
    this.builtKey = '';
    this.loadedDistrictId = null;
    this.shophouseMat = null;
    this.modernMat = null;
    while (this.root.children.length > 0) {
      const ch = this.root.children[0];
      this.root.remove(ch);
      if (ch instanceof THREE.Mesh || ch instanceof THREE.InstancedMesh) {
        ch.geometry.dispose();
        if (Array.isArray(ch.material)) ch.material.forEach((m) => m.dispose());
        else ch.material.dispose();
      }
    }
  }

  async ensureLoaded(
    originLat: number,
    originLng: number,
    districtId?: BundledDistrictId,
  ): Promise<void> {
    const targetDistrict = districtId ?? getBundledDistrictAt(originLat, originLng) ?? 'joo-chiat';
    const key = `${targetDistrict}:${originLat.toFixed(5)}:${originLng.toFixed(5)}`;
    if (this.builtKey === key) return;
    const token = ++this.activeLoadToken;

    if (this.loadedDistrictId !== null && this.loadedDistrictId !== targetDistrict) {
      this.clear();
    }

    const dataset = await fetchDistrictDataset(targetDistrict);
    if (token !== this.activeLoadToken) return;

    this.clear();
    this.builtKey = key;
    this.loadedDistrictId = targetDistrict;

      const shopWallAcc = createAccumulator();
      const shopRoofAcc = createAccumulator();
      const modWallAcc = createAccumulator();
      const modRoofAcc = createAccumulator();

      const wallC = new THREE.Color();
      const roofC = new THREE.Color();

      for (const b of dataset.buildings) {
        const ringXZ = b.c.map(([lng, lat]) => latLngToEnu(lat, lng, originLat, originLng));
        if (ringXZ.length < 3) continue;
        wallC.set(b.col);
        roofC.set(b.roof);

        if (b.k === 'shophouse') {
          appendShophouseBuilding(shopWallAcc, shopRoofAcc, ringXZ, b.h, wallC, roofC);
        } else {
          appendModernBuilding(modWallAcc, modRoofAcc, ringXZ, b.h, wallC, roofC);
        }
      }

      // Roads & Five-foot-way pavements
      const roadAcc = createAccumulator();
      const majorCol = new THREE.Color('#3c4149');
      const streetCol = new THREE.Color('#4f545c');
      const footCol = new THREE.Color('#837f72');

      const treePts: Array<{ x: number; z: number; scale: number }> = [];

      for (let i = 0; i < dataset.roads.length; i++) {
        const r = dataset.roads[i];
        const ptsXZ = r.c.map(([lng, lat]) => latLngToEnu(lat, lng, originLat, originLng));
        const col = r.cls === 'major' ? majorCol : r.cls === 'foot' ? footCol : streetCol;
        const y = r.cls === 'major' ? 0.16 : r.cls === 'foot' ? 0.18 : 0.15;
        appendRoadRibbon(roadAcc, ptsXZ, r.w, y, col);

        // Sparse boulevard trees flanking major roads
        if (r.cls === 'major' && i % 4 === 0 && ptsXZ.length >= 2 && treePts.length < 180) {
          const a = ptsXZ[0];
          const b = ptsXZ[ptsXZ.length - 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len > 22) {
            const nx = (-dz / len) * (r.w + 2.4);
            const nz = (dx / len) * (r.w + 2.4);
            const side = i % 8 === 0 ? 1 : -1;
            treePts.push({
              x: (a.x + b.x) * 0.5 + nx * side,
              z: (a.z + b.z) * 0.5 + nz * side,
              scale: 0.72 + ((i * 17) % 5) * 0.08,
            });
          }
        }
      }

      // Parks + park trees
      const parkAcc = createAccumulator();
      const parkCol = new THREE.Color('#445e45');
      for (let i = 0; i < dataset.parks.length; i++) {
        const p = dataset.parks[i];
        const ringXZ = p.c.map(([lng, lat]) => latLngToEnu(lat, lng, originLat, originLng));
        appendFlatCap(parkAcc, ringXZ, 0.09, parkCol, 1 / 25);

        if (treePts.length < 260 && ringXZ.length >= 3) {
          let minX = Infinity,
            maxX = -Infinity,
            minZ = Infinity,
            maxZ = -Infinity;
          for (const pt of ringXZ) {
            if (pt.x < minX) minX = pt.x;
            if (pt.x > maxX) maxX = pt.x;
            if (pt.z < minZ) minZ = pt.z;
            if (pt.z > maxZ) maxZ = pt.z;
          }
          const spanX = maxX - minX;
          const spanZ = maxZ - minZ;
          const tries = Math.min(12, Math.floor((spanX * spanZ) / 350));
          for (let a = 0; a < tries && treePts.length < 260; a++) {
            const s1 = Math.abs(Math.sin((i + 1) * 19.3 + a * 11.7));
            const s2 = Math.abs(Math.cos((i + 1) * 29.1 + a * 17.9));
            const px = minX + s1 * spanX;
            const pz = minZ + s2 * spanZ;
            if (pointInRingXZ(px, pz, ringXZ)) {
              treePts.push({ x: px, z: pz, scale: 0.75 + s1 * 0.5 });
            }
          }
        }
      }

      const roadGeom = buildBufferGeometry(roadAcc);
      if (roadGeom) {
        const mesh = new THREE.Mesh(
          roadGeom,
          new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.03 }),
        );
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }

      const parkGeom = buildBufferGeometry(parkAcc);
      if (parkGeom) {
        const mesh = new THREE.Mesh(
          parkGeom,
          new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }),
        );
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }

      if (treePts.length > 0) {
        const canopyInst = new THREE.InstancedMesh(
          new THREE.IcosahedronGeometry(2.6, 1),
          new THREE.MeshStandardMaterial({ color: '#3b613f', roughness: 0.9 }),
          treePts.length,
        );
        canopyInst.castShadow = true;
        canopyInst.receiveShadow = true;

        const trunkInst = new THREE.InstancedMesh(
          new THREE.CylinderGeometry(0.24, 0.34, 3.4, 5),
          new THREE.MeshStandardMaterial({ color: '#4d4137', roughness: 0.95 }),
          treePts.length,
        );
        trunkInst.castShadow = true;

        const dummy = new THREE.Object3D();
        treePts.forEach((tp, idx) => {
          dummy.position.set(tp.x, 4.4 * tp.scale, tp.z);
          dummy.scale.set(tp.scale, tp.scale * 1.1, tp.scale);
          dummy.updateMatrix();
          canopyInst.setMatrixAt(idx, dummy.matrix);

          dummy.position.set(tp.x, 1.7 * tp.scale, tp.z);
          dummy.scale.set(tp.scale, tp.scale, tp.scale);
          dummy.updateMatrix();
          trunkInst.setMatrixAt(idx, dummy.matrix);
        });
        canopyInst.instanceMatrix.needsUpdate = true;
        trunkInst.instanceMatrix.needsUpdate = true;
        this.root.add(canopyInst, trunkInst);
      }

      const shopWallGeom = buildBufferGeometry(shopWallAcc);
      if (shopWallGeom) {
        const tex = getShophouseTextures();
        this.shophouseMat = new THREE.MeshStandardMaterial({
          map: tex.wallMap,
          roughnessMap: tex.wallRoughnessMap,
          emissive: new THREE.Color('#ffd080'),
          emissiveMap: tex.wallEmissiveMap,
          emissiveIntensity: this.nightGlow * 1.15,
          vertexColors: true,
          roughness: 0.92,
          metalness: 0.04,
          shadowSide: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(shopWallGeom, this.shophouseMat);
        mesh.userData.isFacadeWall = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }

      const shopRoofGeom = buildBufferGeometry(shopRoofAcc);
      if (shopRoofGeom) {
        const mesh = new THREE.Mesh(
          shopRoofGeom,
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.88,
            metalness: 0.04,
            shadowSide: THREE.DoubleSide,
          }),
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }

      const modWallGeom = buildBufferGeometry(modWallAcc);
      if (modWallGeom) {
        const tex = getArchitecturalTextures();
        this.modernMat = new THREE.MeshStandardMaterial({
          map: tex.wallMap,
          roughnessMap: tex.wallRoughnessMap,
          emissive: new THREE.Color('#ffcf87'),
          emissiveMap: tex.wallEmissiveMap,
          emissiveIntensity: this.nightGlow * 0.85,
          vertexColors: true,
          roughness: 0.88,
          metalness: 0.14,
          shadowSide: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(modWallGeom, this.modernMat);
        mesh.userData.isFacadeWall = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }

      const modRoofGeom = buildBufferGeometry(modRoofAcc);
      if (modRoofGeom) {
        const mesh = new THREE.Mesh(
          modRoofGeom,
          new THREE.MeshStandardMaterial({
            vertexColors: true,
            roughness: 0.92,
            metalness: 0.05,
            shadowSide: THREE.DoubleSide,
          }),
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.root.add(mesh);
      }
  }
}
