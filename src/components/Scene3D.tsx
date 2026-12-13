import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import type { LandmarkPhotoSpot } from '../data/landmarkPhotos.ts';
import {
  CHINATOWN_BBOX,
  getBundledDistrictAt,
  JOO_CHIAT_BBOX,
  JooChiatDistrictManager,
} from '../services/jooChiatLoader.ts';
import { OsmCityTileManager } from '../services/osmTiles.ts';
import { Google3DTilesController } from '../three/google3dTiles.ts';
import { SunDomeController } from '../three/sunDome.ts';
import type {
  AtmospherePreset,
  CameraSettings,
  DataSourceMode,
  RoutedLeg,
  RouteStop,
  SunPathSample,
  SunTelemetry,
  TileLoadStatus,
  ViewMode,
} from '../types/photowalk.ts';
import { DEG2RAD, enuToLatLng, latLngToEnu, normalizeHeadingDeg } from '../utils/geo.ts';
import { computeOpticalFov } from '../utils/optics.ts';
import { getSunVectorEnu, getThreeSunAppearance } from '../utils/solar.ts';

interface Scene3DProps {
  viewMode: ViewMode;
  dataSource: DataSourceMode;
  googleApiKey: string;
  originLat: number;
  originLng: number;
  walkerLat: number;
  walkerLng: number;
  cameraHeadingDeg: number;
  cameraPitchDeg: number;
  cameraSettings: CameraSettings;
  atmosphere: AtmospherePreset;
  dateStr: string;
  telemetry: SunTelemetry;
  dayPath: SunPathSample[];
  stops: RouteStop[];
  legs: RoutedLeg[];
  activeStopIndex: number;
  photoSpots: LandmarkPhotoSpot[];
  activePhotoSpotId: string | null;
  walkInputRef?: MutableRefObject<{ forward: number; right: number }>;
  onLookChange: (headingDeg: number, pitchDeg: number) => void;
  onMoveWalker: (lat: number, lng: number) => void;
  onFocalLengthChange: (focalMm: number) => void;
  onSelectStop: (index: number) => void;
  onSelectPhotoSpot: (spot: LandmarkPhotoSpot) => void;
  onClickFacade: (hit: { lat: number; lng: number; facingDeg: number; distanceM: number }) => void;
  onTileStatus: (status: TileLoadStatus) => void;
  onGoogle3dError: (message: string) => void;
}

function makeStopSprite(num: number, isActive: boolean): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(48, 48, 36, 0, Math.PI * 2);
  ctx.fillStyle = isActive ? '#3eb489' : '#171b21';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = isActive ? '#ffffff' : '#3eb489';
  ctx.stroke();

  ctx.fillStyle = isActive ? '#0d0f12' : '#f2f0eb';
  ctx.font = '700 40px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num), 48, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(5.6, 5.6, 1);
  return sprite;
}

function buildFlatRouteGeometry(
  polylines: Array<Array<{ x: number; z: number }>>,
  halfWidth: number,
  y: number,
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (const pts of polylines) {
    if (pts.length < 2) continue;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;

      const px = (-dz / len) * halfWidth;
      const pz = (dx / len) * halfWidth;
      const base = positions.length / 3;
      positions.push(
        a.x - px, y, a.z - pz,
        a.x + px, y, a.z + pz,
        b.x + px, y, b.z + pz,
        b.x - px, y, b.z - pz,
      );
      for (let k = 0; k < 4; k++) normals.push(0, 1, 0);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }

    // Smooth 8-sided disc joints at every polyline vertex so street corners meet cleanly
    const discSegs = 8;
    for (const pt of pts) {
      const centerIdx = positions.length / 3;
      positions.push(pt.x, y, pt.z);
      normals.push(0, 1, 0);
      for (let k = 0; k < discSegs; k++) {
        const theta = -(k / discSegs) * Math.PI * 2;
        positions.push(
          pt.x + Math.cos(theta) * halfWidth,
          y,
          pt.z + Math.sin(theta) * halfWidth,
        );
        normals.push(0, 1, 0);
      }
      for (let k = 0; k < discSegs; k++) {
        const next = (k + 1) % discSegs;
        indices.push(centerIdx, centerIdx + 1 + k, centerIdx + 1 + next);
      }
    }
  }

  if (indices.length === 0) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geom.setIndex(indices);
  geom.computeBoundingSphere();
  return geom;
}

export function Scene3D(props: Scene3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const photoPingElsRef = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [xrSupported, setXrSupported] = useState(false);
  const [xrActive, setXrActive] = useState(false);

  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });

  const engineRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    osmTiles: OsmCityTileManager;
    jooChiatMgr: JooChiatDistrictManager;
    googleTiles: Google3DTilesController;
    sunDome: SunDomeController;
    routeGroup: THREE.Group;
    photoPinsGroup: THREE.Group;
    groundMesh: THREE.Mesh;
    stopHitTargets: THREE.Object3D[];
    aerialRouteMesh: THREE.Mesh | null;
    streetRouteMesh: THREE.Mesh | null;
    stopBeacons: Array<{ group: THREE.Group; x: number; z: number }>;
    lastAerialTargetKey: string;
    requestRender: (bumpGeometry?: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const navXr = (navigator as unknown as { xr?: { isSessionSupported?: (m: string) => Promise<boolean> } }).xr;
    if (navXr?.isSessionSupported) {
      navXr
        .isSessionSupported('immersive-vr')
        .then((ok) => setXrSupported(Boolean(ok)))
        .catch(() => setXrSupported(false));
    }
  }, []);

  // Initialize Three.js WebGL stage once
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const isMobileGpu = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 920;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isMobileGpu,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileGpu ? 1.25 : 1.5));
    renderer.setSize(host.clientWidth || 800, host.clientHeight || 600);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = isMobileGpu ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.xr.enabled = true;
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#131c2b');
    const fog = new THREE.FogExp2('#9eb8cf', 0.00028);
    scene.fog = fog;

    // Lightweight equirectangular sky environment so water & glass reflect sky instead of black
    const envCanvas = document.createElement('canvas');
    envCanvas.width = 64;
    envCanvas.height = 32;
    const envCtx = envCanvas.getContext('2d')!;
    const envGrad = envCtx.createLinearGradient(0, 0, 0, 32);
    envGrad.addColorStop(0, '#6c92bd');
    envGrad.addColorStop(0.48, '#e3be96');
    envGrad.addColorStop(0.54, '#6b6762');
    envGrad.addColorStop(1, '#2c3038');
    envCtx.fillStyle = envGrad;
    envCtx.fillRect(0, 0, 64, 32);
    const envTex = new THREE.CanvasTexture(envCanvas);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.colorSpace = THREE.SRGBColorSpace;
    scene.environment = envTex;
    scene.environmentIntensity = 0.72;

    const camera = new THREE.PerspectiveCamera(
      45,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.6,
      12000,
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.488;
    controls.minDistance = 24;
    controls.maxDistance = 1800;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    // Physical Sky + Night Starfield
    const sky = new Sky();
    sky.scale.setScalar(14000);
    scene.add(sky);

    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.08 + Math.random() * 0.92);
      const r = 6500;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#dce8ff',
      size: 16,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeom, starMat);
    scene.add(stars);

    // Base Ground Plane (well below water y=0 to prevent far-distance z-fighting)
    const groundGeom = new THREE.CircleGeometry(6000, 64);
    groundGeom.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: '#5c6169',
      roughness: 0.94,
      metalness: 0.02,
    });
    const groundMesh = new THREE.Mesh(groundGeom, groundMat);
    groundMesh.position.y = -0.45;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    // Lighting Rig
    const hemiLight = new THREE.HemisphereLight('#90b4dc', '#4b4844', 0.85);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#ffe2b0', 2.4);
    sunLight.castShadow = true;
    const shadowSize = isMobileGpu ? 1024 : 2048;
    sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    sunLight.shadow.bias = -0.00025;
    sunLight.shadow.normalBias = 0.04;
    sunLight.shadow.radius = 1.5;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const moonLight = new THREE.DirectionalLight('#7ea2d6', 0.0);
    scene.add(moonLight);

    const osmTiles = new OsmCityTileManager();
    scene.add(osmTiles.root);

    const jooChiatMgr = new JooChiatDistrictManager();
    scene.add(jooChiatMgr.root);

    const googleTiles = new Google3DTilesController((msg) => {
      propsRef.current.onGoogle3dError(msg);
    });
    scene.add(googleTiles.root);

    const sunDome = new SunDomeController();
    scene.add(sunDome.root);

    const routeGroup = new THREE.Group();
    routeGroup.name = 'photowalk-3d-route';
    scene.add(routeGroup);

    const photoPinsGroup = new THREE.Group();
    photoPinsGroup.name = 'photowalk-3d-photo-pins';
    scene.add(photoPinsGroup);

    let viewW = Math.max(1, host.clientWidth || 800);
    let viewH = Math.max(1, host.clientHeight || 600);
    let needsRender = true;
    let geometryVersion = 1;
    let lastShadowKey = '';
    const requestRender = (bumpGeometry = false) => {
      if (bumpGeometry) geometryVersion++;
      needsRender = true;
    };
    controls.addEventListener('change', () => {
      needsRender = true;
    });

    engineRef.current = {
      renderer,
      scene,
      camera,
      controls,
      osmTiles,
      jooChiatMgr,
      googleTiles,
      sunDome,
      routeGroup,
      photoPinsGroup,
      groundMesh,
      stopHitTargets: [],
      aerialRouteMesh: null,
      streetRouteMesh: null,
      stopBeacons: [],
      lastAerialTargetKey: '',
      requestRender,
    };

    // Place initial aerial camera nicely
    camera.position.set(160, 175, 210);
    controls.target.set(0, 14, 0);
    controls.update();

    // Multi-Touch & Mouse Interaction (1-finger look, 2-finger pinch focal zoom, beacon tap, double-tap ground step)
    const activePointers = new Map<number, { x: number; y: number }>();
    let singlePointerId: number | null = null;
    let singleDragMoved = 0;
    let lookHeading = 0;
    let lookPitch = 0;
    let pinchStartDist = 0;
    let pinchStartFocal = 35;
    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const stepWalkerAtClient = (clientX: number, clientY: number) => {
      const p = propsRef.current;
      if (p.viewMode !== 'street' && p.viewMode !== 'split') return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObject(groundMesh, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const dist = Math.hypot(pt.x - camera.position.x, pt.z - camera.position.z);
        if (dist < 450) {
          const ll = enuToLatLng(pt.x, pt.z, p.originLat, p.originLng);
          p.onMoveWalker(ll.lat, ll.lng);
        }
      }
    };

    const getTwoPointerDistance = () => {
      const pts = [...activePointers.values()];
      if (pts.length < 2) return 0;
      return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    };

    const onPointerDown = (e: PointerEvent) => {
      const p = propsRef.current;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        singlePointerId = e.pointerId;
        singleDragMoved = 0;
        lookHeading = p.cameraHeadingDeg;
        lookPitch = p.cameraPitchDeg;
        pinchStartDist = 0;
      } else if (activePointers.size === 2 && p.viewMode !== 'aerial') {
        pinchStartDist = getTwoPointerDistance();
        pinchStartFocal = p.cameraSettings.focalLengthMm;
        singleDragMoved = 24;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const prevPt = activePointers.get(e.pointerId);
      if (!prevPt) return;

      const dx = e.clientX - prevPt.x;
      const dy = e.clientY - prevPt.y;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const p = propsRef.current;
      if (p.viewMode === 'aerial') {
        if (e.pointerId === singlePointerId) {
          singleDragMoved += Math.hypot(dx, dy);
        }
        return;
      }

      if (activePointers.size === 2 && pinchStartDist > 12) {
        const currDist = getTwoPointerDistance();
        if (currDist > 12) {
          const nextFocal = Math.round(
            Math.max(14, Math.min(200, pinchStartFocal * (currDist / pinchStartDist))),
          );
          if (nextFocal !== p.cameraSettings.focalLengthMm) {
            p.onFocalLengthChange(nextFocal);
          }
        }
        return;
      }

      if (activePointers.size === 1 && e.pointerId === singlePointerId) {
        singleDragMoved += Math.hypot(dx, dy);
        const fov = computeOpticalFov(
          p.cameraSettings.sensor,
          p.cameraSettings.focalLengthMm,
          p.cameraSettings.aspectRatio,
        );
        const isTouch = e.pointerType === 'touch';
        const sens = Math.max(isTouch ? 0.11 : 0.06, fov.vFovDeg / (isTouch ? 240 : 380));
        lookHeading = normalizeHeadingDeg(lookHeading - dx * sens);
        lookPitch = Math.max(-55, Math.min(75, lookPitch + dy * sens));
        p.onLookChange(lookHeading, lookPitch);
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.delete(e.pointerId);

      if (activePointers.size < 2) {
        pinchStartDist = 0;
      }
      if (activePointers.size === 1) {
        const [remainingId] = activePointers.keys();
        singlePointerId = remainingId;
        lookHeading = propsRef.current.cameraHeadingDeg;
        lookPitch = propsRef.current.cameraPitchDeg;
        singleDragMoved = 24;
        return;
      }

      if (
        e.type === 'pointerup' &&
        activePointers.size === 0 &&
        singleDragMoved < 10 &&
        engineRef.current
      ) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const visibleTargets = engineRef.current.stopHitTargets.filter(
          (t) => t.parent?.visible !== false,
        );
        const hits = raycaster.intersectObjects(visibleTargets, false);
        if (hits.length > 0) {
          const idx = hits[0].object.userData?.stopIndex;
          if (typeof idx === 'number') {
            propsRef.current.onSelectStop(idx);
            return;
          }
        }

        const pNow = propsRef.current;
        if (pNow.dataSource === 'osm3d') {
          const facadeMeshes: THREE.Object3D[] = [];
          if (engineRef.current.jooChiatMgr.root.visible) {
            engineRef.current.jooChiatMgr.root.traverse((o) => {
              if ((o as THREE.Mesh).isMesh && o.userData?.isFacadeWall) {
                facadeMeshes.push(o);
              }
            });
          }
          if (engineRef.current.osmTiles.root.visible) {
            engineRef.current.osmTiles.root.traverse((o) => {
              if ((o as THREE.Mesh).isMesh && o.userData?.isFacadeWall) {
                facadeMeshes.push(o);
              }
            });
          }
          const wallHits = raycaster.intersectObjects(facadeMeshes, false);
          const wallHit = wallHits.find((h) => {
            if (h.distance > 150 || h.point.y < 0.8 || !h.face) return false;
            const worldNorm = h.face.normal.clone().transformDirection(h.object.matrixWorld);
            return Math.abs(worldNorm.y) < 0.55;
          });
          if (wallHit && wallHit.face) {
            const worldNorm = wallHit.face.normal.clone().transformDirection(wallHit.object.matrixWorld);
            const ll = enuToLatLng(wallHit.point.x, wallHit.point.z, pNow.originLat, pNow.originLng);
            const facingDeg = normalizeHeadingDeg(
              Math.atan2(worldNorm.x, -worldNorm.z) * (180 / Math.PI),
            );
            pNow.onClickFacade({
              lat: ll.lat,
              lng: ll.lng,
              facingDeg,
              distanceM: wallHit.distance,
            });
            singlePointerId = null;
            return;
          }
        }

        if (e.pointerType === 'touch') {
          const nowMs = performance.now();
          if (
            nowMs - lastTapTime < 340 &&
            Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 40
          ) {
            lastTapTime = 0;
            stepWalkerAtClient(e.clientX, e.clientY);
          } else {
            lastTapTime = nowMs;
            lastTapX = e.clientX;
            lastTapY = e.clientY;
          }
        }
      }
      if (activePointers.size === 0) {
        singlePointerId = null;
      }
    };

    const onDoubleClick = (e: MouseEvent) => {
      stepWalkerAtClient(e.clientX, e.clientY);
    };

    const onWheel = (e: WheelEvent) => {
      const p = propsRef.current;
      if (p.viewMode === 'street' || p.viewMode === 'vr') {
        e.preventDefault();
        const delta = e.deltaY > 0 ? -3 : 3;
        const nextF = Math.max(14, Math.min(200, p.cameraSettings.focalLengthMm + delta));
        p.onFocalLengthChange(nextF);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    renderer.domElement.addEventListener('dblclick', onDoubleClick);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    // Keyboard WASD / Arrow movement in Street & VR modes
    const pressedKeys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      pressedKeys.add(e.key.toLowerCase());
    };
    const onKeyUp = (e: KeyboardEvent) => {
      pressedKeys.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Resize handling
    const handleResize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      viewW = w;
      viewH = h;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needsRender = true;
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(host);

    // Animation loop (render-on-demand for instant responsiveness & crisp WebGL capture)
    let prevTime = performance.now();
    const rightVec = new THREE.Vector3();
    const lookEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    const projVec = new THREE.Vector3();
    const camFwd = new THREE.Vector3();
    const relVec = new THREE.Vector3();

    renderer.setAnimationLoop((now) => {
      const dt = Math.min(0.1, (now - prevTime) / 1000);
      prevTime = now;

      const p = propsRef.current;
      const walkerEnu = latLngToEnu(p.walkerLat, p.walkerLng, p.originLat, p.originLng);
      const isAerial = p.viewMode === 'aerial';
      const isVr = p.viewMode === 'vr';

      // Keyboard WASD + Virtual Thumbpad street walking
      if (!isAerial) {
        const pad = p.walkInputRef?.current;
        let forward = pad ? pad.forward : 0;
        let strafe = pad ? pad.right : 0;
        if (pressedKeys.has('w') || pressedKeys.has('arrowup')) forward += 1;
        if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) forward -= 1;
        if (pressedKeys.has('d') || pressedKeys.has('arrowright')) strafe += 1;
        if (pressedKeys.has('a') || pressedKeys.has('arrowleft')) strafe -= 1;

        const mag = Math.hypot(forward, strafe);
        if (mag > 0.04) {
          if (mag > 1) {
            forward /= mag;
            strafe /= mag;
          }
          const speedM = (isMobileGpu ? 18 : 26) * dt;
          const yaw = p.cameraHeadingDeg * DEG2RAD;
          const fx = Math.sin(yaw);
          const fz = -Math.cos(yaw);
          const rx = Math.cos(yaw);
          const rz = Math.sin(yaw);
          const nx = walkerEnu.x + (fx * forward + rx * strafe) * speedM;
          const nz = walkerEnu.z + (fz * forward + rz * strafe) * speedM;
          const nextLl = enuToLatLng(nx, nz, p.originLat, p.originLng);
          p.onMoveWalker(nextLl.lat, nextLl.lng);
          needsRender = true;
        }
      }

      if (isAerial) {
        controls.enabled = true;
        if (controls.update()) {
          needsRender = true;
        }
      } else {
        controls.enabled = false;
      }

      if (p.dataSource === 'google3d' || renderer.xr.isPresenting) {
        needsRender = true;
      }

      if (!needsRender) {
        return;
      }
      needsRender = false;

      // Solar Lighting & Atmosphere
      const alt = p.telemetry.altitudeDeg;
      const az = p.telemetry.azimuthDeg;
      const sunDir = getSunVectorEnu(az, alt);
      const appear = getThreeSunAppearance(alt, p.atmosphere);

      // Physical Sky + Dusk/Night Smooth Crossfade
      const skyUniforms = sky.material.uniforms;
      skyUniforms['turbidity'].value =
        p.atmosphere === 'clear'
          ? 2.2
          : p.atmosphere === 'hazy'
            ? 8.0
            : p.atmosphere === 'cloudy'
              ? 11.5
              : 16.0;
      skyUniforms['rayleigh'].value =
        p.atmosphere === 'clear'
          ? 1.9
          : p.atmosphere === 'hazy'
            ? 2.6
            : p.atmosphere === 'cloudy'
              ? 1.1
              : 0.55;
      skyUniforms['mieCoefficient'].value = p.atmosphere === 'hazy' ? 0.014 : 0.005;
      skyUniforms['mieDirectionalG'].value = 0.82;

      if (alt >= -2.0) {
        sky.visible = true;
        const clampedSun = getSunVectorEnu(az, Math.max(0.15, alt));
        skyUniforms['sunPosition'].value.set(clampedSun.x, clampedSun.y, clampedSun.z);
        starMat.opacity = 0;
      } else {
        sky.visible = false;
        const starFactor = Math.max(0, Math.min(0.85, (-alt - 3) / 9));
        starMat.opacity = starFactor;
      }

      scene.background = new THREE.Color(appear.skyTint);
      fog.color.set(appear.fogColor);
      fog.density =
        p.atmosphere === 'hazy'
          ? 0.00055
          : p.atmosphere === 'overcast'
            ? 0.00062
            : alt < -1
              ? 0.00042
              : 0.00024;

      // Building window & lantern emissive glow during blue hour / night
      const nightGlow = alt < 2 ? Math.max(0, Math.min(1, (2 - alt) / 8)) : 0;
      osmTiles.setNightGlow(nightGlow);
      jooChiatMgr.setNightGlow(nightGlow);

      // Calibrated Shadow Frustum around active focus point
      const focusX = isAerial ? controls.target.x : walkerEnu.x;
      const focusZ = isAerial ? controls.target.z : walkerEnu.z;
      const frustumHalf = isAerial ? 420 : 105;
      const sCam = sunLight.shadow.camera;
      const targetNear = isAerial ? 20 : 120;
      const targetFar = isAerial ? 1400 : 920;
      if (sCam.right !== frustumHalf || sCam.near !== targetNear || sCam.far !== targetFar) {
        sCam.left = -frustumHalf;
        sCam.right = frustumHalf;
        sCam.top = frustumHalf;
        sCam.bottom = -frustumHalf;
        sCam.near = targetNear;
        sCam.far = targetFar;
        sCam.updateProjectionMatrix();
      }

      const snapStep = isAerial ? 16 : 4;
      const shadowFocusX = Math.round(focusX / snapStep) * snapStep;
      const shadowFocusZ = Math.round(focusZ / snapStep) * snapStep;

      sunLight.color.set(appear.hex);
      sunLight.intensity = appear.intensity;
      sunLight.castShadow = appear.intensity > 0.05;
      sunLight.position.set(
        shadowFocusX + sunDir.x * 520,
        Math.max(4, sunDir.y * 520),
        shadowFocusZ + sunDir.z * 520,
      );
      sunLight.target.position.set(shadowFocusX, 0, shadowFocusZ);
      sunLight.target.updateMatrixWorld();

      const shadowKey = `${shadowFocusX}:${shadowFocusZ}:${isAerial}:${Math.round(az * 5)}:${Math.round(alt * 5)}:${p.atmosphere}:${geometryVersion}`;
      if (shadowKey !== lastShadowKey) {
        lastShadowKey = shadowKey;
        renderer.shadowMap.needsUpdate = true;
      }

      scene.environmentIntensity =
        alt < -0.5
          ? 0.14
          : p.atmosphere === 'overcast'
            ? 0.42
            : p.atmosphere === 'cloudy'
              ? 0.34
              : alt <= 12
                ? 0.16
                : 0.26;

      hemiLight.intensity = appear.ambientIntensity;
      hemiLight.color.set(alt < 0 ? '#2b4368' : alt < 10 ? '#6e8bb5' : '#8db4de');
      hemiLight.groundColor.set(alt < 0 ? '#141923' : alt < 10 ? '#1e222a' : '#3a3b3e');

      // Moonlight fill when sun is down & moon is up
      const moonDir = getSunVectorEnu(p.telemetry.moon.azimuthDeg, p.telemetry.moon.altitudeDeg);
      if (alt < -2 && p.telemetry.moon.altitudeDeg > 2) {
        moonLight.intensity = 0.15 + p.telemetry.moon.fraction * 0.35;
        moonLight.position.set(
          focusX + moonDir.x * 300,
          moonDir.y * 300,
          focusZ + moonDir.z * 300,
        );
      } else {
        moonLight.intensity = 0;
      }

      // Camera Pose
      const fov = computeOpticalFov(
        p.cameraSettings.sensor,
        p.cameraSettings.focalLengthMm,
        p.cameraSettings.aspectRatio,
      );

      if (isAerial) {
        controls.enabled = true;
        if (Math.abs(camera.fov - 46) > 0.2) {
          camera.fov = 46;
          camera.updateProjectionMatrix();
        }
        controls.update();
      } else {
        controls.enabled = false;
        const targetFov = isVr ? 72 : fov.vFovDeg;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov = targetFov;
          camera.updateProjectionMatrix();
        }
        if (!renderer.xr.isPresenting) {
          camera.position.set(walkerEnu.x, p.cameraSettings.eyeHeightM, walkerEnu.z);
          lookEuler.set(
            p.cameraPitchDeg * DEG2RAD,
            -p.cameraHeadingDeg * DEG2RAD,
            0,
            'YXZ',
          );
          camera.quaternion.setFromEuler(lookEuler);
        }
      }

      // Update Sun Dome & FOV Cone
      sunDome.update({
        focusX: walkerEnu.x,
        focusZ: walkerEnu.z,
        dateKey: `${p.dateStr}:${p.originLat.toFixed(3)}:${p.originLng.toFixed(3)}`,
        dayPath: p.dayPath,
        telemetry: p.telemetry,
        cameraHeadingDeg: p.cameraHeadingDeg,
        cameraPitchDeg: p.cameraPitchDeg,
        hFovDeg: fov.hFovDeg,
        vFovDeg: fov.vFovDeg,
        showSkyArc: p.cameraSettings.showSunArc,
        showGroundCompass: isAerial,
        showFovCone: isAerial,
        cameraPos: camera.position,
      });

      if (engineRef.current) {
        if (engineRef.current.aerialRouteMesh) {
          engineRef.current.aerialRouteMesh.visible = isAerial;
        }
        if (engineRef.current.streetRouteMesh) {
          engineRef.current.streetRouteMesh.visible = !isAerial;
        }
        for (const beacon of engineRef.current.stopBeacons) {
          beacon.group.visible =
            isAerial || Math.hypot(beacon.x - walkerEnu.x, beacon.z - walkerEnu.z) >= 4.0;
        }

        const showPins = p.cameraSettings.showPhotoPins && !isVr;
        engineRef.current.photoPinsGroup.visible = showPins;

        if (photoPingElsRef.current.size > 0) {
          if (!showPins) {
            for (const el of photoPingElsRef.current.values()) {
              el.style.opacity = '0';
              el.style.pointerEvents = 'none';
            }
          } else {
            camera.updateMatrixWorld();
            camFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
            const isNarrow = viewW <= 920;
            const minX = 28;
            const maxX = Math.max(40, viewW - 28);
            const minY = isNarrow ? 94 : 74;
            const maxY = Math.max(minY + 40, viewH - (isNarrow ? 168 : 122));

            const candidates: Array<{
              el: HTMLButtonElement;
              sx: number;
              sy: number;
              distM: number;
              isSelected: boolean;
            }> = [];

            for (const spot of p.photoSpots) {
              const el = photoPingElsRef.current.get(spot.landmarkId);
              if (!el) continue;
              const enu = latLngToEnu(spot.pinLat, spot.pinLng, p.originLat, p.originLng);
              const distM = Math.hypot(enu.x - camera.position.x, enu.z - camera.position.z);
              const maxDist = isAerial ? 1200 : 340;
              const minDist = isAerial ? 0 : 2.5;
              if (distM < minDist || distM > maxDist) {
                el.style.opacity = '0';
                el.style.pointerEvents = 'none';
                continue;
              }
              const worldY = isAerial ? spot.pinHeightM + 8 : spot.pinHeightM;
              relVec.set(enu.x - camera.position.x, worldY - camera.position.y, enu.z - camera.position.z);
              if (relVec.dot(camFwd) <= 1.5) {
                el.style.opacity = '0';
                el.style.pointerEvents = 'none';
                continue;
              }
              projVec.set(enu.x, worldY, enu.z).project(camera);
              if (projVec.z < -1 || projVec.z > 1) {
                el.style.opacity = '0';
                el.style.pointerEvents = 'none';
                continue;
              }
              const sx = (projVec.x * 0.5 + 0.5) * viewW;
              const sy = (-projVec.y * 0.5 + 0.5) * viewH;
              if (sx < minX || sx > maxX || sy < minY || sy > maxY) {
                el.style.opacity = '0';
                el.style.pointerEvents = 'none';
                continue;
              }
              candidates.push({
                el,
                sx,
                sy,
                distM,
                isSelected: p.activePhotoSpotId === spot.landmarkId,
              });
            }

            candidates.sort((a, b) => {
              if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
              return a.distM - b.distM;
            });

            const holoHalfW = isNarrow ? 73 : 87;
            const holoH = isNarrow ? 132 : 154;
            const pillHalfW = isNarrow ? 64 : 74;
            const pillH = 34;
            const holoDistLimit = isAerial ? 380 : 145;
            const farThreshold = isAerial ? 520 : 185;
            const maxHolo = isNarrow ? 1 : 2;
            const holoMinAnchorY = isNarrow ? 218 : 228;

            const acceptedRects: Array<{ l: number; r: number; t: number; b: number }> = [];
            const overlapsAny = (l: number, r: number, t: number, b: number) =>
              acceptedRects.some(
                (o) => !(r + 8 < o.l || l - 8 > o.r || b + 6 < o.t || t - 6 > o.b),
              );

            let holoCount = 0;
            for (const cand of candidates) {
              const wantsHolo =
                (cand.isSelected || (holoCount < maxHolo && cand.distM <= holoDistLimit)) &&
                cand.sy >= holoMinAnchorY;

              let useHolo = wantsHolo;
              let drawSx = useHolo
                ? Math.max(holoHalfW + 10, Math.min(viewW - holoHalfW - 10, cand.sx))
                : Math.max(54, Math.min(viewW - 54, cand.sx));

              if (useHolo) {
                const hRect = {
                  l: drawSx - holoHalfW,
                  r: drawSx + holoHalfW,
                  t: cand.sy - holoH,
                  b: cand.sy,
                };
                if (!cand.isSelected && overlapsAny(hRect.l, hRect.r, hRect.t, hRect.b)) {
                  useHolo = false;
                  drawSx = Math.max(54, Math.min(viewW - 54, cand.sx));
                } else {
                  acceptedRects.push(hRect);
                  holoCount += 1;
                }
              }

              if (!useHolo) {
                const isFar = cand.distM > farThreshold && !cand.isSelected;
                const hw = isFar ? 14 : pillHalfW;
                const hh = isFar ? 26 : pillH;
                const pRect = { l: drawSx - hw, r: drawSx + hw, t: cand.sy - hh, b: cand.sy };
                if (!cand.isSelected && overlapsAny(pRect.l, pRect.r, pRect.t, pRect.b)) {
                  cand.el.style.opacity = '0';
                  cand.el.style.pointerEvents = 'none';
                  continue;
                }
                acceptedRects.push(pRect);
              }

              if (useHolo) {
                cand.el.classList.add('is-holo');
                cand.el.classList.remove('is-far');
                cand.el.style.setProperty(
                  '--beam-offset',
                  `${Math.max(-44, Math.min(44, cand.sx - drawSx)).toFixed(1)}px`,
                );
              } else {
                cand.el.classList.remove('is-holo');
                cand.el.classList.toggle('is-far', cand.distM > farThreshold && !cand.isSelected);
                cand.el.style.removeProperty('--beam-offset');
              }

              cand.el.style.transform = `translate3d(${drawSx.toFixed(1)}px, ${cand.sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
              cand.el.style.opacity = '1';
              cand.el.style.pointerEvents = 'auto';
              cand.el.style.zIndex = String(
                cand.isSelected ? 225 : useHolo ? 210 - holoCount : 195 - Math.min(180, Math.round(cand.distM / 3)),
              );
            }
          }
        }
      }

      // Update Google 3D Tiles if active
      if (p.dataSource === 'google3d' && p.googleApiKey.trim()) {
        googleTiles.update(camera, renderer);
      }

      // Render standard OR VR Stereoscopic Side-by-Side
      if (isVr && !renderer.xr.isPresenting) {
        const size = renderer.getSize(new THREE.Vector2());
        const halfW = Math.floor(size.x / 2);
        const h = size.y;
        const ipdHalf = 0.032;

        camera.aspect = Math.max(0.5, halfW / Math.max(1, h));
        camera.updateProjectionMatrix();

        const basePos = camera.position.clone();
        rightVec.set(1, 0, 0).applyQuaternion(camera.quaternion);

        renderer.setScissorTest(true);

        // Left Eye
        camera.position.copy(basePos).addScaledVector(rightVec, -ipdHalf);
        renderer.setViewport(0, 0, halfW, h);
        renderer.setScissor(0, 0, halfW, h);
        renderer.render(scene, camera);

        // Right Eye
        camera.position.copy(basePos).addScaledVector(rightVec, ipdHalf);
        renderer.setViewport(halfW, 0, size.x - halfW, h);
        renderer.setScissor(halfW, 0, size.x - halfW, h);
        renderer.render(scene, camera);

        renderer.setScissorTest(false);
        camera.position.copy(basePos);
        camera.aspect = size.x / Math.max(1, h);
        camera.updateProjectionMatrix();
      } else {
        const size = renderer.getSize(new THREE.Vector2());
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, size.x, size.y);
        renderer.render(scene, camera);
      }
    });

    return () => {
      renderer.setAnimationLoop(null);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      renderer.domElement.removeEventListener('dblclick', onDoubleClick);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      controls.dispose();
      osmTiles.clearAll();
      jooChiatMgr.clear();
      googleTiles.dispose();
      sunDome.dispose();
      groundGeom.dispose();
      groundMat.dispose();
      starGeom.dispose();
      starMat.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      engineRef.current = null;
    };
  }, []);

  // Stream Bundled Heritage District (Joo Chiat / Chinatown) + Outer OSM Horizon or Google 3D Tiles
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const useGoogle3d = props.dataSource === 'google3d' && Boolean(props.googleApiKey.trim());
    const bundledDistrict = getBundledDistrictAt(props.originLat, props.originLng);
    const inBundledDistrict = bundledDistrict !== null;
    const bundledBbox =
      bundledDistrict === 'chinatown'
        ? CHINATOWN_BBOX
        : bundledDistrict === 'joo-chiat'
          ? JOO_CHIAT_BBOX
          : undefined;
    const compactHorizon =
      (window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 920) &&
      inBundledDistrict;

    engine.osmTiles.root.visible = !useGoogle3d;
    engine.jooChiatMgr.root.visible = !useGoogle3d && inBundledDistrict;
    engine.googleTiles.root.visible = useGoogle3d;

    if (useGoogle3d) {
      engine.googleTiles.enable(
        props.googleApiKey,
        props.originLat,
        props.originLng,
        engine.camera,
        engine.renderer,
      );
    } else {
      if (bundledDistrict) {
        engine.jooChiatMgr
          .ensureLoaded(props.originLat, props.originLng, bundledDistrict)
          .then(() => engine.requestRender(true))
          .catch(() => undefined);
      } else {
        engine.jooChiatMgr.clear();
      }
      engine.osmTiles.updateCenter(
        props.walkerLat,
        props.walkerLng,
        props.originLat,
        props.originLng,
        (status) => {
          propsRef.current.onTileStatus(status);
          engine.requestRender(true);
        },
        bundledBbox,
        compactHorizon,
      );
    }
    engine.requestRender(true);
  }, [
    props.dataSource,
    props.googleApiKey,
    props.originLat,
    props.originLng,
    props.walkerLat,
    props.walkerLng,
    props.onTileStatus,
  ]);

  // Trigger render whenever camera, solar state, atmosphere, or view mode changes
  useEffect(() => {
    engineRef.current?.requestRender(false);
  }, [
    props.viewMode,
    props.walkerLat,
    props.walkerLng,
    props.cameraHeadingDeg,
    props.cameraPitchDeg,
    props.cameraSettings,
    props.atmosphere,
    props.dateStr,
    props.telemetry,
    props.stops,
    props.legs,
    props.activeStopIndex,
    props.photoSpots,
    props.activePhotoSpotId,
  ]);

  // Smoothly center Aerial Orbit target on active stop/origin when entering Aerial mode or changing city
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const key = `${props.originLat.toFixed(4)}:${props.originLng.toFixed(4)}:${props.viewMode}`;
    if (props.viewMode === 'aerial' && engine.lastAerialTargetKey !== key) {
      engine.lastAerialTargetKey = key;
      const enu = latLngToEnu(props.walkerLat, props.walkerLng, props.originLat, props.originLng);
      const inBundled = getBundledDistrictAt(props.originLat, props.originLng) !== null;
      engine.controls.target.set(enu.x, inBundled ? 8 : 12, enu.z);
      if (inBundled) {
        engine.camera.position.set(enu.x + 105, 105, enu.z + 135);
      } else {
        engine.camera.position.set(enu.x + 175, 195, enu.z + 220);
      }
      engine.controls.update();
      engine.requestRender(false);
    }
  }, [props.viewMode, props.originLat, props.originLng, props.walkerLat, props.walkerLng]);

  // Rebuild 3D Photo Ping Anchor Stems & Ground Rings
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    while (engine.photoPinsGroup.children.length > 0) {
      const ch = engine.photoPinsGroup.children[0];
      engine.photoPinsGroup.remove(ch);
      ch.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material?.dispose();
        }
      });
    }

    for (const spot of props.photoSpots) {
      const enu = latLngToEnu(spot.pinLat, spot.pinLng, props.originLat, props.originLng);
      const isSelected = props.activePhotoSpotId === spot.landmarkId;
      const accentColor = isSelected ? '#ffd166' : '#5ce1e6';

      const stemH = Math.max(1.8, spot.pinHeightM - 0.5);
      const stemGeom = new THREE.CylinderGeometry(0.06, 0.12, stemH, 8);
      const stemMat = new THREE.MeshBasicMaterial({
        color: accentColor,
        transparent: true,
        opacity: isSelected ? 0.9 : 0.48,
      });
      const stem = new THREE.Mesh(stemGeom, stemMat);
      stem.position.set(enu.x, stemH * 0.5, enu.z);

      const coneH = Math.min(4.2, stemH * 0.65);
      const coneGeom = new THREE.ConeGeometry(1.4, coneH, 16, 1, true);
      coneGeom.rotateX(Math.PI);
      const coneMat = new THREE.MeshBasicMaterial({
        color: accentColor,
        transparent: true,
        opacity: isSelected ? 0.24 : 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const cone = new THREE.Mesh(coneGeom, coneMat);
      cone.position.set(enu.x, Math.max(1.2, stemH - coneH * 0.5), enu.z);

      const innerRingGeom = new THREE.RingGeometry(0.55, 0.85, 18);
      innerRingGeom.rotateX(-Math.PI / 2);
      const innerRingMat = new THREE.MeshBasicMaterial({
        color: '#f2a93b',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isSelected ? 0.95 : 0.65,
      });
      const innerRing = new THREE.Mesh(innerRingGeom, innerRingMat);
      innerRing.position.set(enu.x, 0.31, enu.z);

      const outerRingGeom = new THREE.RingGeometry(1.15, 1.38, 24);
      outerRingGeom.rotateX(-Math.PI / 2);
      const outerRingMat = new THREE.MeshBasicMaterial({
        color: '#5ce1e6',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isSelected ? 0.65 : 0.42,
      });
      const outerRing = new THREE.Mesh(outerRingGeom, outerRingMat);
      outerRing.position.set(enu.x, 0.3, enu.z);

      engine.photoPinsGroup.add(stem, cone, innerRing, outerRing);
    }
    engine.requestRender(false);
  }, [props.photoSpots, props.originLat, props.originLng, props.activePhotoSpotId]);

  // Rebuild 3D Route Ribbon & Numbered Stop Beacons
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    while (engine.routeGroup.children.length > 0) {
      const ch = engine.routeGroup.children[0];
      engine.routeGroup.remove(ch);
      ch.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) {
          o.geometry?.dispose();
          if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
          else o.material?.dispose();
        }
      });
    }
    engine.stopHitTargets = [];
    engine.aerialRouteMesh = null;
    engine.streetRouteMesh = null;
    engine.stopBeacons = [];

    // Keep each leg separate so out-and-back segments never spline-loop across buildings
    const polylines: Array<Array<{ x: number; z: number }>> = [];
    if (props.legs.length > 0) {
      for (const leg of props.legs) {
        const pts: Array<{ x: number; z: number }> = [];
        for (const [lng, lat] of leg.coordinates) {
          pts.push(latLngToEnu(lat, lng, props.originLat, props.originLng));
        }
        if (pts.length >= 2) polylines.push(pts);
      }
    } else if (props.stops.length >= 2) {
      polylines.push(
        props.stops.map((s) => latLngToEnu(s.lat, s.lng, props.originLat, props.originLng)),
      );
    }

    const isAerialNow = propsRef.current.viewMode === 'aerial';

    const aerialGeom = buildFlatRouteGeometry(polylines, 0.9, 0.26);
    if (aerialGeom) {
      const aerialMat = new THREE.MeshBasicMaterial({
        color: '#3eb489',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const aerialMesh = new THREE.Mesh(aerialGeom, aerialMat);
      aerialMesh.visible = isAerialNow;
      engine.aerialRouteMesh = aerialMesh;
      engine.routeGroup.add(aerialMesh);
    }

    const streetGeom = buildFlatRouteGeometry(polylines, 0.28, 0.23);
    if (streetGeom) {
      const streetMat = new THREE.MeshBasicMaterial({
        color: '#3eb489',
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const streetMesh = new THREE.Mesh(streetGeom, streetMat);
      streetMesh.visible = !isAerialNow;
      engine.streetRouteMesh = streetMesh;
      engine.routeGroup.add(streetMesh);
    }

    const walkerNowEnu = latLngToEnu(
      propsRef.current.walkerLat,
      propsRef.current.walkerLng,
      props.originLat,
      props.originLng,
    );

    // Stop Beacons
    props.stops.forEach((stop, idx) => {
      const enu = latLngToEnu(stop.lat, stop.lng, props.originLat, props.originLng);
      const isActive = idx === props.activeStopIndex;

      const poleGeom = new THREE.CylinderGeometry(0.18, 0.18, 12, 8);
      const poleMat = new THREE.MeshBasicMaterial({
        color: isActive ? '#f2a93b' : '#3eb489',
        transparent: true,
        opacity: 0.85,
      });
      const pole = new THREE.Mesh(poleGeom, poleMat);
      pole.position.set(enu.x, 6, enu.z);
      pole.userData = { stopIndex: idx };

      const ringGeom = new THREE.RingGeometry(1.4, 2.2, 24);
      ringGeom.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: isActive ? '#f2a93b' : '#3eb489',
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.position.set(enu.x, 0.28, enu.z);

      const badge = makeStopSprite(idx + 1, isActive);
      badge.position.set(enu.x, 14.5, enu.z);
      badge.userData = { stopIndex: idx };

      const beaconGroup = new THREE.Group();
      beaconGroup.add(pole, ring, badge);
      beaconGroup.visible =
        isAerialNow || Math.hypot(enu.x - walkerNowEnu.x, enu.z - walkerNowEnu.z) >= 4.0;

      engine.stopBeacons.push({ group: beaconGroup, x: enu.x, z: enu.z });
      engine.routeGroup.add(beaconGroup);
      engine.stopHitTargets.push(pole, badge);
    });
    engine.requestRender(false);
  }, [props.stops, props.legs, props.activeStopIndex, props.originLat, props.originLng]);

  const handleToggleWebXr = async () => {
    const engine = engineRef.current;
    if (!engine) return;
    const navXr = (navigator as unknown as { xr?: { requestSession: (m: string, o?: object) => Promise<any> } }).xr;
    if (!navXr) return;
    try {
      if (xrActive) {
        const sess = engine.renderer.xr.getSession();
        await sess?.end();
        setXrActive(false);
      } else {
        const session = await navXr.requestSession('immersive-vr', {
          optionalFeatures: ['local-floor', 'bounded-floor'],
        });
        await engine.renderer.xr.setSession(session);
        setXrActive(true);
        session.addEventListener('end', () => setXrActive(false));
      }
    } catch {
      setXrActive(false);
    }
  };

  return (
    <div ref={hostRef} className="scene-canvas-host" data-testid="scene-3d-host">
      <div className="scene-photo-pings-layer" aria-label="3D Facade Photo Waypoints">
        {props.photoSpots.map((spot) => {
          const isSelected = props.activePhotoSpotId === spot.landmarkId;
          const leadPhoto = spot.photos[0];
          return (
            <button
              key={spot.landmarkId}
              ref={(node) => {
                if (node) photoPingElsRef.current.set(spot.landmarkId, node);
                else photoPingElsRef.current.delete(spot.landmarkId);
              }}
              type="button"
              className={`scene-photo-ping ${isSelected ? 'is-selected' : ''}`}
              data-landmark-id={spot.landmarkId}
              aria-label={`View real photos of ${spot.name}`}
              title={`Tap to view real photos of ${spot.name} (${spot.photos.length})`}
              style={{ opacity: 0, pointerEvents: 'none' }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                propsRef.current.onSelectPhotoSpot(spot);
              }}
            >
              <span className="photo-holo-card">
                <span className="photo-holo-screen">
                  {leadPhoto && (
                    <img
                      src={leadPhoto.thumbUrl}
                      alt=""
                      className="photo-holo-img"
                      loading="eager"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <span className="photo-holo-scanlines" aria-hidden="true" />
                  <span className="photo-holo-corners" aria-hidden="true" />
                  <span className="photo-holo-badge">
                    <span className="photo-holo-live-dot" />
                    <span>REAL VIEW</span>
                  </span>
                  {spot.photos.length > 1 && (
                    <span className="photo-holo-dots" aria-hidden="true">
                      {spot.photos.slice(0, 4).map((p, dotIdx) => (
                        <span
                          key={p.id}
                          className={`photo-holo-dot ${dotIdx === 0 ? 'is-active' : ''}`}
                        />
                      ))}
                    </span>
                  )}
                  <span className="photo-holo-cta">Tap to open ↗</span>
                </span>
                <span className="photo-holo-caption">
                  <span className="photo-holo-name">{spot.shortLabel}</span>
                  <span className="photo-holo-count">{spot.photos.length} photos ▸</span>
                </span>
                <span className="photo-holo-beam" aria-hidden="true" />
              </span>

              <span className="photo-ping-compact">
                <span className="photo-ping-pulse" aria-hidden="true" />
                {leadPhoto && (
                  <img
                    src={leadPhoto.thumbUrl}
                    alt=""
                    className="photo-ping-thumb"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                )}
                <span className="photo-ping-label">
                  <span>{spot.shortLabel}</span>
                  <span className="photo-ping-count">{spot.photos.length} ▸</span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {props.viewMode === 'vr' && (
        <>
          <div className="vr-split-divider" aria-hidden="true" />
          <div className="vr-action-bar">
            <span className="mono" style={{ color: '#f2f0eb' }}>
              VR 360° Stereoscopic
            </span>
            <span style={{ color: '#9ca0a8' }}>Drag to look · WASD to walk</span>
            {xrSupported && (
              <button
                type="button"
                className="pill-btn is-active"
                onClick={handleToggleWebXr}
              >
                {xrActive ? 'Exit VR Headset' : 'Enter WebXR Headset'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
