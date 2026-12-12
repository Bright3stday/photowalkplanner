import * as THREE from 'three';
import type { SunPathSample, SunTelemetry } from '../types/photowalk.ts';
import { DEG2RAD } from '../utils/geo.ts';
import { getSunVectorEnu } from '../utils/solar.ts';

const DOME_RADIUS = 220;
const COMPASS_RADIUS = 38;

function makeCardinalSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(13, 15, 18, 0.78)';
  ctx.beginPath();
  ctx.arc(48, 48, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '700 34px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 48, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(9, 9, 1);
  return sprite;
}

export class SunDomeController {
  readonly root: THREE.Group;
  private skyArcGroup: THREE.Group;
  private groundCompassGroup: THREE.Group;
  private fovGroup: THREE.Group;

  private sunPathLine: THREE.Line | null = null;
  private sunOrb: THREE.Mesh;
  private sunHalo: THREE.Mesh;
  private incidentRay: THREE.Line;
  private currentAzRay: THREE.Line;
  private sunriseAzRay: THREE.Line;
  private sunsetAzRay: THREE.Line;
  private shadowAzRay: THREE.Line;
  private fovLines: THREE.LineSegments;
  private fovFillMesh: THREE.Mesh;

  private lastDateKey = '';

  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'photopills-sun-dome';

    this.skyArcGroup = new THREE.Group();
    this.groundCompassGroup = new THREE.Group();
    this.fovGroup = new THREE.Group();
    this.root.add(this.skyArcGroup, this.groundCompassGroup, this.fovGroup);

    // Glowing Sun Orb
    this.sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(5.5, 20, 20),
      new THREE.MeshBasicMaterial({ color: '#ffcf6e' }),
    );
    this.sunHalo = new THREE.Mesh(
      new THREE.RingGeometry(7.2, 11.5, 32),
      new THREE.MeshBasicMaterial({
        color: '#f2a93b',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    this.skyArcGroup.add(this.sunOrb, this.sunHalo);

    // Incident sun ray from sun orb to center ground
    const rayGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 50, 0),
    ]);
    this.incidentRay = new THREE.Line(
      rayGeom,
      new THREE.LineDashedMaterial({
        color: '#f2a93b',
        dashSize: 6,
        gapSize: 4,
        transparent: true,
        opacity: 0.65,
      }),
    );
    this.skyArcGroup.add(this.incidentRay);

    // Ground Compass Ring
    const ringPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.sin(a) * COMPASS_RADIUS, 0.3, -Math.cos(a) * COMPASS_RADIUS));
    }
    const ringLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(ringPts),
      new THREE.LineBasicMaterial({
        color: '#9ca0a8',
        transparent: true,
        opacity: 0.42,
      }),
    );
    this.groundCompassGroup.add(ringLine);

    // Cardinal Markers
    const dirs: Array<{ label: string; az: number; color: string }> = [
      { label: 'N', az: 0, color: '#e86f4a' },
      { label: 'E', az: 90, color: '#f2f0eb' },
      { label: 'S', az: 180, color: '#f2f0eb' },
      { label: 'W', az: 270, color: '#f2f0eb' },
    ];
    for (const d of dirs) {
      const rad = d.az * DEG2RAD;
      const sp = makeCardinalSprite(d.label, d.color);
      sp.position.set(Math.sin(rad) * (COMPASS_RADIUS + 5.5), 1.8, -Math.cos(rad) * (COMPASS_RADIUS + 5.5));
      this.groundCompassGroup.add(sp);
    }

    const makeRayLine = (color: string, opacity: number) =>
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
      );

    this.currentAzRay = makeRayLine('#ffd166', 0.95);
    this.sunriseAzRay = makeRayLine('#f2a93b', 0.65);
    this.sunsetAzRay = makeRayLine('#e86f4a', 0.65);
    this.shadowAzRay = makeRayLine('#5b9bd5', 0.85);
    this.groundCompassGroup.add(
      this.currentAzRay,
      this.sunriseAzRay,
      this.sunsetAzRay,
      this.shadowAzRay,
    );

    // Camera 3D FOV frustum wireframe + translucent slice
    this.fovLines = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: '#3eb489', transparent: true, opacity: 0.85 }),
    );
    this.fovFillMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({
        color: '#3eb489',
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.fovGroup.add(this.fovLines, this.fovFillMesh);
  }

  private setRay(line: THREE.Line, azimuthDeg: number | null, length: number, y = 0.35) {
    if (azimuthDeg === null) {
      line.visible = false;
      return;
    }
    line.visible = true;
    const rad = azimuthDeg * DEG2RAD;
    const pos = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    pos.setXYZ(0, 0, y, 0);
    pos.setXYZ(1, Math.sin(rad) * length, y, -Math.cos(rad) * length);
    pos.needsUpdate = true;
  }

  update(params: {
    focusX: number;
    focusZ: number;
    dateKey: string;
    dayPath: SunPathSample[];
    telemetry: SunTelemetry;
    cameraHeadingDeg: number;
    cameraPitchDeg: number;
    hFovDeg: number;
    vFovDeg: number;
    showSkyArc: boolean;
    showGroundCompass: boolean;
    showFovCone: boolean;
    cameraPos: THREE.Vector3;
  }) {
    this.root.position.set(params.focusX, 0, params.focusZ);
    this.skyArcGroup.visible = params.showSkyArc;
    this.groundCompassGroup.visible = params.showGroundCompass;
    this.fovGroup.visible = params.showFovCone;

    // Rebuild daily arc geometry when date or city changes
    if (this.lastDateKey !== params.dateKey && params.dayPath.length > 1) {
      this.lastDateKey = params.dateKey;
      if (this.sunPathLine) {
        this.sunPathLine.geometry.dispose();
        (this.sunPathLine.material as THREE.Material).dispose();
        this.skyArcGroup.remove(this.sunPathLine);
      }
      const pts: number[] = [];
      const cols: number[] = [];
      const c = new THREE.Color();
      for (const s of params.dayPath) {
        pts.push(s.x * DOME_RADIUS, s.y * DOME_RADIUS, s.z * DOME_RADIUS);
        if (s.altitudeDeg < -0.5) {
          c.set('#334766');
        } else if (s.altitudeDeg <= 6) {
          c.set('#f2a93b');
        } else {
          c.set('#ffe4ad');
        }
        cols.push(c.r, c.g, c.b);
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geom.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.75,
      });
      this.sunPathLine = new THREE.Line(geom, mat);
      this.skyArcGroup.add(this.sunPathLine);
    }

    // Current Sun Orb & Incident Ray
    const sunVec = getSunVectorEnu(params.telemetry.azimuthDeg, params.telemetry.altitudeDeg);
    const sx = sunVec.x * DOME_RADIUS;
    const sy = sunVec.y * DOME_RADIUS;
    const sz = sunVec.z * DOME_RADIUS;
    this.sunOrb.position.set(sx, sy, sz);
    this.sunHalo.position.set(sx, sy, sz);
    this.sunHalo.lookAt(params.cameraPos);

    const orbColor = params.telemetry.altitudeDeg < -0.5 ? '#5b9bd5' : '#ffd166';
    (this.sunOrb.material as THREE.MeshBasicMaterial).color.set(orbColor);
    this.incidentRay.visible = params.telemetry.altitudeDeg > -2;
    if (this.incidentRay.visible) {
      const pos = this.incidentRay.geometry.getAttribute('position') as THREE.BufferAttribute;
      pos.setXYZ(0, 0, 0.5, 0);
      pos.setXYZ(1, sx, sy, sz);
      pos.needsUpdate = true;
      this.incidentRay.computeLineDistances();
    }

    // Ground Azimuth Rays
    this.setRay(this.currentAzRay, params.telemetry.azimuthDeg, COMPASS_RADIUS + 26, 0.4);
    this.setRay(this.sunriseAzRay, params.telemetry.sunTimes.sunriseAzimuthDeg, COMPASS_RADIUS + 18, 0.3);
    this.setRay(this.sunsetAzRay, params.telemetry.sunTimes.sunsetAzimuthDeg, COMPASS_RADIUS + 18, 0.3);
    this.setRay(
      this.shadowAzRay,
      params.telemetry.altitudeDeg > 0 ? params.telemetry.shadowAzimuthDeg : null,
      COMPASS_RADIUS + 14,
      0.32,
    );

    // Camera FOV Cone in Aerial mode
    if (params.showFovCone) {
      const range = 62;
      const hHalf = (params.hFovDeg * 0.5) * DEG2RAD;
      const vHalf = (params.vFovDeg * 0.5) * DEG2RAD;
      const yaw = -params.cameraHeadingDeg * DEG2RAD;
      const pitch = params.cameraPitchDeg * DEG2RAD;
      const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');

      const tanH = Math.tan(hHalf) * range;
      const tanV = Math.tan(vHalf) * range;
      const origin = new THREE.Vector3(0, 2.2, 0);
      const corners = [
        new THREE.Vector3(-tanH, tanV, -range),
        new THREE.Vector3(tanH, tanV, -range),
        new THREE.Vector3(tanH, -tanV, -range),
        new THREE.Vector3(-tanH, -tanV, -range),
      ].map((v) => v.applyEuler(euler).add(origin));

      const linePositions = new Float32Array([
        origin.x, origin.y, origin.z, corners[0].x, corners[0].y, corners[0].z,
        origin.x, origin.y, origin.z, corners[1].x, corners[1].y, corners[1].z,
        origin.x, origin.y, origin.z, corners[2].x, corners[2].y, corners[2].z,
        origin.x, origin.y, origin.z, corners[3].x, corners[3].y, corners[3].z,
        corners[0].x, corners[0].y, corners[0].z, corners[1].x, corners[1].y, corners[1].z,
        corners[1].x, corners[1].y, corners[1].z, corners[2].x, corners[2].y, corners[2].z,
        corners[2].x, corners[2].y, corners[2].z, corners[3].x, corners[3].y, corners[3].z,
        corners[3].x, corners[3].y, corners[3].z, corners[0].x, corners[0].y, corners[0].z,
      ]);
      this.fovLines.geometry.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));

      // Horizontal footprint wedge on ground for ultra-clear FOV reading
      const leftFlat = new THREE.Vector3(-Math.sin(hHalf) * range, 0, -Math.cos(hHalf) * range)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const rightFlat = new THREE.Vector3(Math.sin(hHalf) * range, 0, -Math.cos(hHalf) * range)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const fillPositions = new Float32Array([
        0, 0.25, 0,
        leftFlat.x, 0.25, leftFlat.z,
        rightFlat.x, 0.25, rightFlat.z,
      ]);
      this.fovFillMesh.geometry.setAttribute('position', new THREE.BufferAttribute(fillPositions, 3));
    }
  }

  dispose() {
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments || obj instanceof THREE.Sprite) {
        obj.geometry?.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material?.dispose();
        }
      }
    });
  }
}
