import { PanelLeftOpen, PanelRightOpen } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArSunView } from './components/ArSunView.tsx';
import { FacadePhotoModal, type FacadePhotoContext } from './components/FacadePhotoModal.tsx';
import { GoogleApiModal } from './components/GoogleApiModal.tsx';
import { GoogleStreetViewHud } from './components/GoogleStreetViewHud.tsx';
import { Map2DPanel } from './components/Map2DPanel.tsx';
import { MobileWalkControls } from './components/MobileWalkControls.tsx';
import { RouteSidebar } from './components/RouteSidebar.tsx';
import { Scene3D } from './components/Scene3D.tsx';
import { TelemetryPanel } from './components/TelemetryPanel.tsx';
import { TimeWalkDock } from './components/TimeWalkDock.tsx';
import { TopBar } from './components/TopBar.tsx';
import { ViewfinderOverlay } from './components/ViewfinderOverlay.tsx';
import {
  findNearestLandmarkPhotoSpot,
  LANDMARK_PHOTO_SPOTS,
  type LandmarkPhotoSpot,
} from './data/landmarkPhotos.ts';
import {
  CHINATOWN_LANDMARKS,
  JOO_CHIAT_LANDMARKS,
  PHOTOWALK_PRESETS,
  SINGAPORE_LANDMARKS,
} from './data/presets.ts';
import { getStoredGoogleApiKey, saveGoogleApiKey } from './services/googleMaps.ts';
import {
  getBundledDistrictAt,
  isInsideChinatownBbox,
  isInsideJooChiatBbox,
} from './services/jooChiatLoader.ts';
import { fetchPedestrianRouteLegs } from './services/routing.ts';
import { resolveStopStreet } from './services/streetLookup.ts';
import type {
  AtmospherePreset,
  CameraSettings,
  CanyonSettings,
  DataSourceMode,
  GeocodingResult,
  JooChiatLandmark,
  PhotowalkDistrictId,
  PhotowalkPreset,
  RoutedLeg,
  RouteStop,
  TileLoadStatus,
  ViewMode,
} from './types/photowalk.ts';
import {
  bearingDeg,
  DEG2RAD,
  enuToLatLng,
  haversineMeters,
  latLngToEnu,
} from './utils/geo.ts';
import { computeOpticalFov } from './utils/optics.ts';
import {
  buildWalkTimeline,
  exportWalkToGpx,
  exportWalkToJson,
  getStopProgress01,
  parseWalkFromJson,
  presetToDefaultDate,
  sampleRouteAtProgress,
} from './utils/routeTimeline.ts';
import { azimuthToCardinal, getDaySunPath, getSunTelemetry } from './utils/solar.ts';

const DEFAULT_CAMERA: CameraSettings = {
  sensor: 'full-frame',
  focalLengthMm: 35,
  aspectRatio: '3:2',
  compositionGuide: 'thirds',
  eyeHeightM: 1.65,
  viewfinderVisible: true,
  showSunArc: true,
  showPhotoPins: true,
};

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function App() {
  const initialPreset = PHOTOWALK_PRESETS[0];

  const [activePresetId, setActivePresetId] = useState(initialPreset.id);
  const [walkName, setWalkName] = useState(initialPreset.name);
  const [cityName, setCityName] = useState(initialPreset.city);
  const [origin, setOrigin] = useState(initialPreset.center);

  const [dateStr, setDateStr] = useState(() => presetToDefaultDate());
  const [startMinutes, setStartMinutes] = useState(initialPreset.defaultStartMinutes);
  const [minutesOfDay, setMinutesOfDay] = useState(initialPreset.defaultStartMinutes);
  const [utcOffsetMinutes, setUtcOffsetMinutes] = useState(initialPreset.utcOffsetMinutes);
  const [walkingSpeedKmh, setWalkingSpeedKmh] = useState(initialPreset.walkingSpeedKmh);
  const [syncSunToRoute, setSyncSunToRoute] = useState(true);
  const [atmosphere, setAtmosphere] = useState<AtmospherePreset>('clear');
  const [canyonSettings, setCanyonSettings] = useState<CanyonSettings>({
    canyonWidthM: 12,
    oppositeHeightM: 9,
  });

  const [stops, setStops] = useState<RouteStop[]>(initialPreset.stops);
  const [legs, setLegs] = useState<RoutedLeg[]>([]);
  const [isRouting, setIsRouting] = useState(false);
  const [activeStopIndex, setActiveStopIndex] = useState(0);
  const [routeProgress, setRouteProgress] = useState(0);

  const [walkerLat, setWalkerLat] = useState(initialPreset.stops[0].lat);
  const [walkerLng, setWalkerLng] = useState(initialPreset.stops[0].lng);
  const [cameraHeadingDeg, setCameraHeadingDeg] = useState(initialPreset.stops[0].headingDeg);
  const [cameraPitchDeg, setCameraPitchDeg] = useState(initialPreset.stops[0].pitchDeg);
  const [cameraSettings, setCameraSettings] = useState<CameraSettings>(DEFAULT_CAMERA);

  const [viewMode, setViewMode] = useState<ViewMode>('street');
  const [dataSource, setDataSource] = useState<DataSourceMode>('osm3d');
  const [googleApiKey, setGoogleApiKey] = useState(() => getStoredGoogleApiKey());
  const [layerModalOpen, setLayerModalOpen] = useState(false);
  const [activePhotoContext, setActivePhotoContext] = useState<FacadePhotoContext | null>(null);

  const [viewport, setViewport] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  const isMobile = viewport.width <= 920;
  const isShortMobile = isMobile && viewport.height <= 520;

  const [leftOpen, setLeftOpen] = useState(() => window.innerWidth > 920);
  const [rightOpen, setRightOpen] = useState(() => window.innerWidth > 920);
  const [dropMode, setDropMode] = useState(false);
  const [mobileHintVisible, setMobileHintVisible] = useState(() => window.innerWidth <= 920);
  const walkInputRef = useRef<{ forward: number; right: number }>({ forward: 0, right: 0 });

  const [isPlayingWalk, setIsPlayingWalk] = useState(false);
  const [isPlayingSolar, setIsPlayingSolar] = useState(false);

  const [tileStatus, setTileStatus] = useState<TileLoadStatus>({
    state: 'loading',
    loadedCount: 0,
    totalCount: 9,
    message: 'Loading 3D city…',
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isMobile || !mobileHintVisible) return;
    const t = window.setTimeout(() => setMobileHintVisible(false), 4500);
    return () => window.clearTimeout(t);
  }, [isMobile, mobileHintVisible]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // Pedestrian Routing for active stops
  useEffect(() => {
    if (stops.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsRouting(true);
      fetchPedestrianRouteLegs(stops, walkingSpeedKmh, controller.signal)
        .then((res) => {
          setLegs(res);
          setIsRouting(false);
        })
        .catch((err) => {
          if ((err as Error).name !== 'AbortError') {
            setIsRouting(false);
          }
        });
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [stops, walkingSpeedKmh]);

  const effectiveLegs = useMemo(() => (stops.length < 2 ? [] : legs), [stops.length, legs]);
  const effectiveIsRouting = stops.length >= 2 && isRouting;

  const timeline = useMemo(
    () =>
      buildWalkTimeline(
        stops,
        effectiveLegs,
        startMinutes,
        walkingSpeedKmh,
        dateStr,
        utcOffsetMinutes,
      ),
    [stops, effectiveLegs, startMinutes, walkingSpeedKmh, dateStr, utcOffsetMinutes],
  );

  const telemetry = useMemo(
    () =>
      getSunTelemetry(
        dateStr,
        minutesOfDay,
        walkerLat,
        walkerLng,
        utcOffsetMinutes,
        atmosphere,
        cameraHeadingDeg,
      ),
    [dateStr, minutesOfDay, walkerLat, walkerLng, utcOffsetMinutes, atmosphere, cameraHeadingDeg],
  );

  const dayPath = useMemo(
    () => getDaySunPath(dateStr, walkerLat, walkerLng, utcOffsetMinutes, 96),
    [dateStr, walkerLat, walkerLng, utcOffsetMinutes],
  );

  // Jump camera to a specific stop index
  const handleSelectStop = useCallback(
    (idx: number) => {
      const stop = stops[idx];
      if (!stop) return;
      setIsPlayingWalk(false);
      setActiveStopIndex(idx);
      setWalkerLat(stop.lat);
      setWalkerLng(stop.lng);
      setCameraHeadingDeg(stop.headingDeg);
      setCameraPitchDeg(stop.pitchDeg);
      if (stop.focalLengthMm) {
        setCameraSettings((c) => ({ ...c, focalLengthMm: stop.focalLengthMm! }));
      }
      setRouteProgress(getStopProgress01(timeline, idx));
      if (syncSunToRoute && timeline.stops[idx]) {
        setMinutesOfDay(timeline.stops[idx].arriveMinutes);
      }
      if (isMobile) {
        setLeftOpen(false);
      }
    },
    [stops, timeline, syncSunToRoute, isMobile],
  );

  const handleStepMove = useCallback(
    (forwardM: number, rightM: number) => {
      const cur = latLngToEnu(walkerLat, walkerLng, origin.lat, origin.lng);
      const yaw = cameraHeadingDeg * DEG2RAD;
      const fx = Math.sin(yaw);
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw);
      const rz = Math.sin(yaw);
      const nx = cur.x + fx * forwardM + rx * rightM;
      const nz = cur.z + fz * forwardM + rz * rightM;
      const next = enuToLatLng(nx, nz, origin.lat, origin.lng);
      setWalkerLat(next.lat);
      setWalkerLng(next.lng);
    },
    [walkerLat, walkerLng, origin.lat, origin.lng, cameraHeadingDeg],
  );

  const handleWalkVectorChange = useCallback((forward: number, right: number) => {
    walkInputRef.current = { forward, right };
  }, []);

  useEffect(() => {
    if (!isMobile || (viewMode !== 'street' && viewMode !== 'vr')) {
      walkInputRef.current = { forward: 0, right: 0 };
    }
  }, [isMobile, viewMode]);

  // Scrub along walking route
  const handleScrubRoute = useCallback(
    (progress01: number) => {
      const p = Math.max(0, Math.min(1, progress01));
      setRouteProgress(p);
      const sample = sampleRouteAtProgress(stops, effectiveLegs, timeline, p);
      if (!sample) return;
      setWalkerLat(sample.lat);
      setWalkerLng(sample.lng);
      setActiveStopIndex(sample.activeStopIndex);
      setCameraHeadingDeg(sample.bearingDeg);
      if (syncSunToRoute) {
        setMinutesOfDay(sample.syncedMinutes);
      }
    },
    [stops, effectiveLegs, timeline, syncSunToRoute],
  );

  // Walk playback RAF loop
  const walkRef = useRef({ routeProgress });
  useEffect(() => {
    walkRef.current = { routeProgress };
  }, [routeProgress]);

  useEffect(() => {
    if (!isPlayingWalk) return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const st = walkRef.current;
      const nextP = st.routeProgress + dt * 0.055; // ~18s full route walkthrough
      if (nextP >= 1) {
        handleScrubRoute(1);
        setIsPlayingWalk(false);
        return;
      }
      handleScrubRoute(nextP);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlayingWalk, handleScrubRoute]);

  // Solar timelapse RAF loop
  const solarMinsRef = useRef(minutesOfDay);
  useEffect(() => {
    solarMinsRef.current = minutesOfDay;
  }, [minutesOfDay]);

  useEffect(() => {
    if (!isPlayingSolar) return;
    let raf = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - prev) / 1000);
      prev = now;
      const next = (solarMinsRef.current + dt * 78) % 1440;
      setMinutesOfDay(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isPlayingSolar]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlayingSolar((v) => !v);
      } else if (e.key === '1') setViewMode('street');
      else if (e.key === '2') setViewMode('aerial');
      else if (e.key === '3') setViewMode('split');
      else if (e.key === '4') setViewMode('ar');
      else if (e.key === '5') setViewMode('vr');
      else if (e.key.toLowerCase() === 'v') {
        setCameraSettings((c) => ({ ...c, viewfinderVisible: !c.viewfinderVisible }));
      } else if (e.key === '[') {
        handleSelectStop(Math.max(0, activeStopIndex - 1));
      } else if (e.key === ']') {
        handleSelectStop(Math.min(stops.length - 1, activeStopIndex + 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeStopIndex, stops.length, handleSelectStop]);

  const refreshStopStreet = useCallback(
    (stopId: string, lat: number, lng: number, fallbackHeadingDeg: number) => {
      void resolveStopStreet(lat, lng, fallbackHeadingDeg).then((res) => {
        setStops((old) =>
          old.map((s) =>
            s.id === stopId && Math.abs(s.lat - lat) < 1e-6 && Math.abs(s.lng - lng) < 1e-6
              ? {
                  ...s,
                  streetName: res.streetName,
                  streetBearingDeg: res.streetBearingDeg,
                }
              : s,
          ),
        );
      });
    },
    [],
  );

  const activeDistrict: PhotowalkDistrictId | 'custom' = useMemo(() => {
    const geoDistrict = getBundledDistrictAt(origin.lat, origin.lng);
    if (geoDistrict) return geoDistrict;
    const matched = PHOTOWALK_PRESETS.find((p) => p.id === activePresetId);
    return matched?.district ?? 'custom';
  }, [origin.lat, origin.lng, activePresetId]);

  const activeDistrictLandmarks = useMemo(() => {
    if (activeDistrict === 'chinatown') return CHINATOWN_LANDMARKS;
    if (activeDistrict === 'joo-chiat') return JOO_CHIAT_LANDMARKS;
    return SINGAPORE_LANDMARKS;
  }, [activeDistrict]);

  useEffect(() => {
    document.title = `PhotoWalk Planner · ${cityName} — 3D Light & Route Scout`;
  }, [cityName]);

  const handleSelectPreset = useCallback(
    (preset: PhotowalkPreset, keepDrawersOpen = false) => {
      setIsPlayingWalk(false);
      setIsPlayingSolar(false);
      setActivePhotoContext(null);
      setActivePresetId(preset.id);
      setWalkName(preset.name);
      setCityName(preset.city);
      setOrigin(preset.center);
      setUtcOffsetMinutes(preset.utcOffsetMinutes);
      setStartMinutes(preset.defaultStartMinutes);
      setMinutesOfDay(preset.defaultStartMinutes);
      setWalkingSpeedKmh(preset.walkingSpeedKmh);
      setStops(preset.stops);
      setActiveStopIndex(0);
      setRouteProgress(0);
      setWalkerLat(preset.stops[0].lat);
      setWalkerLng(preset.stops[0].lng);
      setCameraHeadingDeg(preset.stops[0].headingDeg);
      setCameraPitchDeg(preset.stops[0].pitchDeg);
      if (preset.stops[0].focalLengthMm) {
        setCameraSettings((c) => ({ ...c, focalLengthMm: preset.stops[0].focalLengthMm! }));
      }
      if (isMobile && !keepDrawersOpen) {
        setLeftOpen(false);
        setRightOpen(false);
      }
      showToast(`Loaded ${preset.city} — ${preset.name}`);
    },
    [isMobile, showToast],
  );

  const visiblePhotoSpots = useMemo(
    () =>
      LANDMARK_PHOTO_SPOTS.filter(
        (s) => haversineMeters(origin.lat, origin.lng, s.pinLat, s.pinLng) <= 1200,
      ),
    [origin.lat, origin.lng],
  );

  const openSpotPhotos = useCallback(
    (spot: LandmarkPhotoSpot, facadeFacingDeg?: number) => {
      const fov = computeOpticalFov(
        cameraSettings.sensor,
        spot.focalLengthMm,
        cameraSettings.aspectRatio,
      );
      setActivePhotoContext({
        id: `spot:${spot.landmarkId}`,
        title: spot.name,
        subtitle: spot.street,
        lat: spot.viewLat,
        lng: spot.viewLng,
        headingDeg: spot.headingDeg,
        pitchDeg: spot.pitchDeg,
        fovDeg: fov.hFovDeg,
        facadeFacingDeg,
        curatedSpot: spot,
        initialPhotos: spot.photos,
      });
      if (isMobile) {
        setLeftOpen(false);
        setRightOpen(false);
      }
    },
    [cameraSettings.sensor, cameraSettings.aspectRatio, isMobile],
  );

  const handleClickFacade = useCallback(
    (hit: { lat: number; lng: number; facingDeg: number; distanceM: number }) => {
      const nearest = findNearestLandmarkPhotoSpot(hit.lat, hit.lng, 52);
      if (nearest) {
        openSpotPhotos(nearest.spot, hit.facingDeg);
        return;
      }
      const cardinal = azimuthToCardinal(hit.facingDeg);
      const fov = computeOpticalFov(
        cameraSettings.sensor,
        cameraSettings.focalLengthMm,
        cameraSettings.aspectRatio,
      );
      setActivePhotoContext({
        id: `facade:${hit.lat.toFixed(5)}:${hit.lng.toFixed(5)}`,
        title: `${cardinal}-Facing Building Facade`,
        subtitle: `${cityName} · ${Math.round(hit.distanceM)} m from camera`,
        lat: hit.lat,
        lng: hit.lng,
        headingDeg: cameraHeadingDeg,
        pitchDeg: cameraPitchDeg,
        fovDeg: fov.hFovDeg,
        facadeFacingDeg: hit.facingDeg,
        initialPhotos: [],
      });
      if (isMobile) {
        setLeftOpen(false);
        setRightOpen(false);
      }
    },
    [
      openSpotPhotos,
      cameraSettings.sensor,
      cameraSettings.focalLengthMm,
      cameraSettings.aspectRatio,
      cityName,
      cameraHeadingDeg,
      cameraPitchDeg,
      isMobile,
    ],
  );

  const handlePreviewStopPhotos = useCallback(
    (idx: number) => {
      const targetStop = stops[idx];
      if (!targetStop) return;
      const nearest = findNearestLandmarkPhotoSpot(targetStop.lat, targetStop.lng, 65);
      const fov = computeOpticalFov(
        cameraSettings.sensor,
        targetStop.focalLengthMm ?? cameraSettings.focalLengthMm,
        cameraSettings.aspectRatio,
      );
      if (nearest) {
        setActivePhotoContext({
          id: `stop:${targetStop.id}:${nearest.spot.landmarkId}`,
          title: `Stop ${idx + 1} · ${targetStop.name}`,
          subtitle: targetStop.streetName ?? nearest.spot.street,
          lat: targetStop.lat,
          lng: targetStop.lng,
          headingDeg: targetStop.headingDeg,
          pitchDeg: targetStop.pitchDeg,
          fovDeg: fov.hFovDeg,
          curatedSpot: nearest.spot,
          initialPhotos: nearest.spot.photos,
        });
      } else {
        setActivePhotoContext({
          id: `stop:${targetStop.id}`,
          title: `Stop ${idx + 1} · ${targetStop.name}`,
          subtitle: targetStop.streetName ?? cityName,
          lat: targetStop.lat,
          lng: targetStop.lng,
          headingDeg: targetStop.headingDeg,
          pitchDeg: targetStop.pitchDeg,
          fovDeg: fov.hFovDeg,
          initialPhotos: [],
        });
      }
      if (isMobile) setLeftOpen(false);
    },
    [
      stops,
      cameraSettings.sensor,
      cameraSettings.focalLengthMm,
      cameraSettings.aspectRatio,
      cityName,
      isMobile,
    ],
  );

  const handleJumpToPhotoSpot = useCallback(
    (spot: LandmarkPhotoSpot) => {
      setIsPlayingWalk(false);
      setWalkerLat(spot.viewLat);
      setWalkerLng(spot.viewLng);
      setCameraHeadingDeg(spot.headingDeg);
      setCameraPitchDeg(spot.pitchDeg);
      setCameraSettings((c) => ({ ...c, focalLengthMm: spot.focalLengthMm }));
      showToast(`Moved 3D camera to ${spot.name}`);
    },
    [showToast],
  );

  const handleSelectDistrict = useCallback(
    (district: PhotowalkDistrictId, keepDrawersOpen = false) => {
      const targetPreset =
        PHOTOWALK_PRESETS.find((p) => p.district === district) ?? PHOTOWALK_PRESETS[0];
      handleSelectPreset(targetPreset, keepDrawersOpen);
    },
    [handleSelectPreset],
  );

  const handleSelectLandmark = useCallback(
    (lm: JooChiatLandmark) => {
      setIsPlayingWalk(false);
      const isChinatown = lm.district === 'chinatown' || isInsideChinatownBbox(lm.lat, lm.lng);
      if (isChinatown) {
        if (!isInsideChinatownBbox(origin.lat, origin.lng)) {
          setOrigin({ lat: 1.2818, lng: 103.8442 });
          setCityName('Chinatown, SG');
          setUtcOffsetMinutes(480);
        }
      } else if (!isInsideJooChiatBbox(origin.lat, origin.lng)) {
        setOrigin({ lat: 1.3082, lng: 103.9032 });
        setCityName('Joo Chiat, SG');
        setUtcOffsetMinutes(480);
      }
      setWalkerLat(lm.lat);
      setWalkerLng(lm.lng);
      setCameraHeadingDeg(lm.headingDeg);
      setCameraPitchDeg(lm.pitchDeg);
      setCameraSettings((c) => ({ ...c, focalLengthMm: lm.focalLengthMm }));
      if (isMobile) {
        setLeftOpen(false);
        setRightOpen(false);
      }
      showToast(`${lm.name} — Best light: ${lm.bestWindow}`);
    },
    [origin.lat, origin.lng, isMobile, showToast],
  );

  const handleSelectLocation = (res: GeocodingResult) => {
    setIsPlayingWalk(false);
    setIsPlayingSolar(false);
    setActivePhotoContext(null);
    setActivePresetId('custom');
    setWalkName(`${res.shortName} Scout Walk`);
    setCityName(res.shortName);
    setOrigin({ lat: res.lat, lng: res.lng });
    setUtcOffsetMinutes(res.utcOffsetMinutes);

    // Jump simulated clock to local golden hour (~17:30) for immediate visual magic
    const tel = getSunTelemetry(
      dateStr,
      17 * 60 + 30,
      res.lat,
      res.lng,
      res.utcOffsetMinutes,
      atmosphere,
      250,
    );
    const goldMin = tel.sunTimes.goldenHour ?? 17 * 60 + 15;
    setStartMinutes(goldMin);
    setMinutesOfDay(goldMin);

    const firstStop: RouteStop = {
      id: `stop-${Date.now()}`,
      name: res.shortName,
      lat: res.lat,
      lng: res.lng,
      dwellMinutes: 10,
      headingDeg: Math.round(tel.azimuthDeg),
      pitchDeg: 4,
      focalLengthMm: cameraSettings.focalLengthMm,
      notes: 'Starting vantage point. Double-click streets or drop stops on map to build your route.',
    };
    setStops([firstStop]);
    setActiveStopIndex(0);
    setRouteProgress(0);
    setWalkerLat(res.lat);
    setWalkerLng(res.lng);
    setCameraHeadingDeg(firstStop.headingDeg);
    setCameraPitchDeg(firstStop.pitchDeg);
    void refreshStopStreet(firstStop.id, firstStop.lat, firstStop.lng, firstStop.headingDeg);
    if (isMobile) {
      setLeftOpen(false);
      setRightOpen(false);
    }
    showToast(`Moved to ${res.shortName} (${res.lat.toFixed(3)}, ${res.lng.toFixed(3)})`);
  };

  const handleAddStopAt = useCallback(
    (lat: number, lng: number, useCurrentFraming = false) => {
      const prev = stops[stops.length - 1];
      const heading = useCurrentFraming
        ? cameraHeadingDeg
        : prev
          ? bearingDeg(prev.lat, prev.lng, lat, lng)
          : cameraHeadingDeg;
      const newStop: RouteStop = {
        id: `stop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `Vantage ${stops.length + 1}`,
        lat,
        lng,
        dwellMinutes: 10,
        headingDeg: Math.round(heading),
        pitchDeg: useCurrentFraming ? Math.round(cameraPitchDeg) : 3,
        focalLengthMm: cameraSettings.focalLengthMm,
        notes: '',
      };
      setStops((old) => [...old, newStop]);
      setActiveStopIndex(stops.length);
      setDropMode(false);
      void refreshStopStreet(newStop.id, newStop.lat, newStop.lng, newStop.headingDeg);
      showToast(`Added Stop ${stops.length + 1}`);
    },
    [stops, cameraHeadingDeg, cameraPitchDeg, cameraSettings.focalLengthMm, showToast, refreshStopStreet],
  );

  const handleExportGpx = () => {
    const gpx = exportWalkToGpx(
      walkName,
      stops,
      effectiveLegs,
      timeline,
      dateStr,
      utcOffsetMinutes,
    );
    const slug = walkName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`${slug || 'photowalk'}.gpx`, gpx, 'application/gpx+xml');
    showToast('Exported GPX route with waypoint light times');
  };

  const handleExportJson = () => {
    const json = exportWalkToJson({
      version: 1,
      name: walkName,
      city: cityName,
      center: origin,
      dateStr,
      startMinutes,
      utcOffsetMinutes,
      walkingSpeedKmh,
      stops,
    });
    const slug = walkName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`${slug || 'photowalk'}.json`, json, 'application/json');
    showToast('Saved PhotoWalk JSON plan');
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseWalkFromJson(text);
      if (!parsed) {
        showToast('Invalid PhotoWalk JSON file');
        return;
      }
      setActivePresetId('imported');
      setWalkName(parsed.name);
      setCityName(parsed.city);
      setOrigin(parsed.center);
      setDateStr(parsed.dateStr);
      setStartMinutes(parsed.startMinutes);
      setMinutesOfDay(parsed.startMinutes);
      setUtcOffsetMinutes(parsed.utcOffsetMinutes);
      setWalkingSpeedKmh(parsed.walkingSpeedKmh);
      setStops(parsed.stops);
      setActiveStopIndex(0);
      setRouteProgress(0);
      setWalkerLat(parsed.stops[0].lat);
      setWalkerLng(parsed.stops[0].lng);
      setCameraHeadingDeg(parsed.stops[0].headingDeg);
      setCameraPitchDeg(parsed.stops[0].pitchDeg);
      for (const s of parsed.stops) {
        if (typeof s.streetBearingDeg !== 'number') {
          void refreshStopStreet(s.id, s.lat, s.lng, s.headingDeg);
        }
      }
      showToast(`Imported ${parsed.name}`);
    } catch {
      showToast('Failed to read JSON file');
    }
  };

  const handleTileStatus = useCallback((st: TileLoadStatus) => {
    setTileStatus(st);
  }, []);

  const handleGoogle3dError = useCallback(
    (msg: string) => {
      showToast(`Google 3D Tiles: ${msg}. Switched to OSM 3D.`);
      setDataSource('osm3d');
    },
    [showToast],
  );

  const isSplit = viewMode === 'split';
  const isAr = viewMode === 'ar';
  const showStreetView =
    dataSource === 'streetview' &&
    Boolean(googleApiKey.trim()) &&
    (viewMode === 'street' || viewMode === 'split');

  const showViewfinder =
    cameraSettings.viewfinderVisible && (viewMode === 'street' || viewMode === 'split');

  const shellClasses = [
    'app-shell',
    isSplit ? 'is-split' : '',
    isAr ? 'is-ar' : '',
    !leftOpen ? 'left-collapsed' : '',
    !rightOpen ? 'right-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleToggleLeft = () => {
    setLeftOpen((prev) => {
      const next = !prev;
      if (isMobile && next) setRightOpen(false);
      return next;
    });
  };

  const handleToggleRight = () => {
    setRightOpen((prev) => {
      const next = !prev;
      if (isMobile && next) setLeftOpen(false);
      return next;
    });
  };

  return (
    <div className={shellClasses}>
      <TopBar
        walkName={walkName}
        cityName={cityName}
        activeDistrict={activeDistrict}
        viewMode={viewMode}
        dataSource={dataSource}
        hasGoogleKey={Boolean(googleApiKey.trim())}
        presets={PHOTOWALK_PRESETS}
        landmarks={SINGAPORE_LANDMARKS}
        districtLandmarks={activeDistrictLandmarks}
        activePresetId={activePresetId}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onToggleLeft={handleToggleLeft}
        onToggleRight={handleToggleRight}
        onSelectDistrict={handleSelectDistrict}
        onSelectViewMode={(mode) => {
          setViewMode(mode);
          if (isMobile) {
            setLeftOpen(false);
            setRightOpen(false);
          }
        }}
        onSelectPreset={handleSelectPreset}
        onSelectLandmark={handleSelectLandmark}
        onSelectLocation={handleSelectLocation}
        onOpenLayerModal={() => setLayerModalOpen(true)}
      />

      <main
        className="stage-viewport"
        onPointerDown={() => {
          if (mobileHintVisible) setMobileHintVisible(false);
        }}
      >
        {isAr ? (
          <ArSunView
            walkerLat={walkerLat}
            walkerLng={walkerLng}
            cameraHeadingDeg={cameraHeadingDeg}
            cameraPitchDeg={cameraPitchDeg}
            cameraSettings={cameraSettings}
            telemetry={telemetry}
            dayPath={dayPath}
            stops={stops}
            timeline={timeline}
            onLookChange={(h, p) => {
              setCameraHeadingDeg(h);
              setCameraPitchDeg(p);
            }}
            onMoveWalker={(lat, lng) => {
              setWalkerLat(lat);
              setWalkerLng(lng);
            }}
          />
        ) : (
          <div className="scene-pane">
            {showStreetView ? (
              <GoogleStreetViewHud
                apiKey={googleApiKey}
                walkerLat={walkerLat}
                walkerLng={walkerLng}
                cameraHeadingDeg={cameraHeadingDeg}
                cameraPitchDeg={cameraPitchDeg}
                cameraSettings={cameraSettings}
                telemetry={telemetry}
                dayPath={dayPath}
                stops={stops}
                timeline={timeline}
                onLookChange={(h, p) => {
                  setCameraHeadingDeg(h);
                  setCameraPitchDeg(p);
                }}
                onMoveWalker={(lat, lng) => {
                  setWalkerLat(lat);
                  setWalkerLng(lng);
                }}
                onFallbackToOsm={() => setDataSource('osm3d')}
              />
            ) : (
              <Scene3D
                viewMode={viewMode}
                dataSource={dataSource}
                googleApiKey={googleApiKey}
                originLat={origin.lat}
                originLng={origin.lng}
                walkerLat={walkerLat}
                walkerLng={walkerLng}
                cameraHeadingDeg={cameraHeadingDeg}
                cameraPitchDeg={cameraPitchDeg}
                cameraSettings={cameraSettings}
                atmosphere={atmosphere}
                dateStr={dateStr}
                telemetry={telemetry}
                dayPath={dayPath}
                stops={stops}
                legs={effectiveLegs}
                activeStopIndex={activeStopIndex}
                photoSpots={visiblePhotoSpots}
                activePhotoSpotId={activePhotoContext?.curatedSpot?.landmarkId ?? null}
                walkInputRef={walkInputRef}
                onLookChange={(h, p) => {
                  setCameraHeadingDeg(h);
                  setCameraPitchDeg(p);
                }}
                onMoveWalker={(lat, lng) => {
                  setWalkerLat(lat);
                  setWalkerLng(lng);
                }}
                onFocalLengthChange={(f) =>
                  setCameraSettings((c) => ({ ...c, focalLengthMm: f }))
                }
                onSelectStop={handleSelectStop}
                onSelectPhotoSpot={(spot) => openSpotPhotos(spot)}
                onClickFacade={handleClickFacade}
                onTileStatus={handleTileStatus}
                onGoogle3dError={handleGoogle3dError}
              />
            )}

            {showViewfinder && (
              <ViewfinderOverlay
                cameraSettings={cameraSettings}
                cameraHeadingDeg={cameraHeadingDeg}
                cameraPitchDeg={cameraPitchDeg}
                telemetry={telemetry}
                safeInsets={
                  isMobile
                    ? {
                        top: isShortMobile ? 70 : isSplit ? 102 : 108,
                        bottom: isSplit ? 10 : isShortMobile ? 102 : 204,
                        left: 10,
                        right: 10,
                      }
                    : {
                        top: 72,
                        bottom: 136,
                        left: leftOpen ? 314 : 18,
                        right: isSplit ? 16 : rightOpen ? 300 : 18,
                      }
                }
              />
            )}
          </div>
        )}

        {/* Tile Loading / Street Controls Status Chips */}
        {!isAr && !showStreetView && tileStatus.state === 'loading' && (
          <div className="scene-status-chip mono">
            <span className="badge-dot" style={{ background: '#f2a93b' }} />
            <span>
              Loading 3D city ({tileStatus.loadedCount}/{tileStatus.totalCount} tiles)…
            </span>
          </div>
        )}
        {!isAr && !showStreetView && tileStatus.state === 'fallback' && (
          <div className="scene-status-chip">
            <span className="badge-dot" style={{ background: '#5b9bd5' }} />
            <span>{tileStatus.message ?? 'Procedural skyline'}</span>
          </div>
        )}

        {viewMode === 'street' && (
          <div className="scene-hint-chip">
            Drag to look · Scroll focal · WASD walk · Tap photo pings or buildings
          </div>
        )}

        {isMobile && mobileHintVisible && (viewMode === 'street' || viewMode === 'vr') && (
          <div className="mobile-gesture-hint" role="status">
            Tap photo pings or facades · Drag look · Left pad walk
          </div>
        )}

        <MobileWalkControls
          visible={isMobile && (viewMode === 'street' || viewMode === 'vr')}
          focalLengthMm={cameraSettings.focalLengthMm}
          isSplit={isSplit}
          onWalkVectorChange={handleWalkVectorChange}
          onStep={handleStepMove}
          onChangeFocal={(f) => setCameraSettings((c) => ({ ...c, focalLengthMm: f }))}
          onToggleSplit={() => setViewMode(isSplit ? 'street' : 'split')}
        />

        {/* Persistent 2D MapLibre Panel (unmounted when hidden on mobile to save GPU/worker memory) */}
        {(!isMobile || isSplit) && !isAr && (
          <Map2DPanel
            isSplit={isSplit}
            isHidden={isAr}
            rightOpen={rightOpen}
            center={origin}
            walkerLat={walkerLat}
            walkerLng={walkerLng}
            cameraHeadingDeg={cameraHeadingDeg}
            cameraSettings={cameraSettings}
            telemetry={telemetry}
            stops={stops}
            legs={effectiveLegs}
            landmarks={activeDistrictLandmarks}
            activeStopIndex={activeStopIndex}
            dropMode={dropMode}
            onToggleDropMode={() => setDropMode((v) => !v)}
            onToggleSplit={() => setViewMode(isSplit ? 'street' : 'split')}
            onSelectStop={handleSelectStop}
            onSelectLandmark={handleSelectLandmark}
            onMoveStop={(idx, lat, lng) => {
              const target = stops[idx];
              setStops((old) => old.map((s, i) => (i === idx ? { ...s, lat, lng } : s)));
              if (target) {
                refreshStopStreet(target.id, lat, lng, target.headingDeg);
              }
              if (idx === activeStopIndex) {
                setWalkerLat(lat);
                setWalkerLng(lng);
              }
            }}
            onAddStopAt={(lat, lng) => handleAddStopAt(lat, lng, false)}
            onMoveWalker={(lat, lng) => {
              setWalkerLat(lat);
              setWalkerLng(lng);
            }}
          />
        )}
      </main>

      {isMobile && (leftOpen || rightOpen) && (
        <div
          className="mobile-sheet-backdrop"
          onClick={() => {
            setLeftOpen(false);
            setRightOpen(false);
          }}
          aria-hidden="true"
        />
      )}

      {/* Edge Toggle Buttons When Drawers Are Collapsed */}
      {!leftOpen && (
        <button
          type="button"
          className="sidebar-edge-toggle left"
          onClick={() => setLeftOpen(true)}
        >
          <PanelLeftOpen size={14} />
          <span>Route</span>
        </button>
      )}
      {!rightOpen && (
        <button
          type="button"
          className="sidebar-edge-toggle right"
          onClick={() => setRightOpen(true)}
        >
          <PanelRightOpen size={14} />
          <span>Light</span>
        </button>
      )}

      <RouteSidebar
        open={leftOpen}
        walkName={walkName}
        presets={PHOTOWALK_PRESETS}
        activePresetId={activePresetId}
        activeDistrict={activeDistrict}
        dateStr={dateStr}
        startMinutes={startMinutes}
        utcOffsetMinutes={utcOffsetMinutes}
        walkingSpeedKmh={walkingSpeedKmh}
        syncSunToRoute={syncSunToRoute}
        stops={stops}
        timeline={timeline}
        activeStopIndex={activeStopIndex}
        isRouting={effectiveIsRouting}
        canyonSettings={canyonSettings}
        solarNoonMinutes={telemetry.sunTimes.solarNoon}
        onClose={() => setLeftOpen(false)}
        onSelectDistrict={handleSelectDistrict}
        onSelectPreset={handleSelectPreset}
        onChangeDate={setDateStr}
        onChangeStartMinutes={(m) => {
          setStartMinutes(m);
          if (syncSunToRoute) setMinutesOfDay(m);
        }}
        onChangeUtcOffset={setUtcOffsetMinutes}
        onChangeSpeed={setWalkingSpeedKmh}
        onToggleSyncSun={() => setSyncSunToRoute((v) => !v)}
        onSelectStop={handleSelectStop}
        onUpdateStop={(idx, patch) =>
          setStops((old) => old.map((s, i) => (i === idx ? { ...s, ...patch } : s)))
        }
        onSaveFramingToStop={(idx) => {
          const target = stops[idx];
          const nextHeading = Math.round(cameraHeadingDeg);
          setStops((old) =>
            old.map((s, i) =>
              i === idx
                ? {
                    ...s,
                    lat: walkerLat,
                    lng: walkerLng,
                    headingDeg: nextHeading,
                    pitchDeg: Math.round(cameraPitchDeg),
                    focalLengthMm: cameraSettings.focalLengthMm,
                  }
                : s,
            ),
          );
          if (target) {
            refreshStopStreet(target.id, walkerLat, walkerLng, nextHeading);
          }
          showToast(`Saved camera framing to Stop ${idx + 1}`);
        }}
        onPreviewStopPhotos={handlePreviewStopPhotos}
        onMoveStopOrder={(idx, dir) => {
          const target = idx + dir;
          if (target < 0 || target >= stops.length) return;
          setStops((old) => {
            const next = [...old];
            const [item] = next.splice(idx, 1);
            next.splice(target, 0, item);
            return next;
          });
          setActiveStopIndex(target);
        }}
        onDeleteStop={(idx) => {
          if (stops.length <= 1) return;
          setStops((old) => old.filter((_, i) => i !== idx));
          setActiveStopIndex((curr) => Math.max(0, curr >= idx ? curr - 1 : curr));
        }}
        onAddStopHere={() => handleAddStopAt(walkerLat, walkerLng, true)}
        onExportGpx={handleExportGpx}
        onExportJson={handleExportJson}
        onImportJsonFile={handleImportJsonFile}
      />

      <TelemetryPanel
        open={rightOpen}
        telemetry={telemetry}
        atmosphere={atmosphere}
        cameraHeadingDeg={cameraHeadingDeg}
        cameraSettings={cameraSettings}
        canyonSettings={canyonSettings}
        onClose={() => setRightOpen(false)}
        onChangeAtmosphere={setAtmosphere}
        onJumpToMinutes={(m) => {
          setIsPlayingSolar(false);
          setMinutesOfDay(m);
        }}
        onUpdateCamera={(patch) =>
          setCameraSettings((old) => ({ ...old, ...patch }))
        }
        onChangeCanyon={setCanyonSettings}
      />

      <TimeWalkDock
        dateStr={dateStr}
        minutesOfDay={minutesOfDay}
        utcOffsetMinutes={utcOffsetMinutes}
        telemetry={telemetry}
        stops={stops}
        timeline={timeline}
        activeStopIndex={activeStopIndex}
        routeProgress={routeProgress}
        isPlayingWalk={isPlayingWalk}
        isPlayingSolar={isPlayingSolar}
        onChangeMinutes={(m) => {
          setIsPlayingSolar(false);
          setMinutesOfDay(m);
        }}
        onChangeDate={setDateStr}
        onScrubRoute={(p) => {
          setIsPlayingWalk(false);
          handleScrubRoute(p);
        }}
        onToggleWalkPlay={() => {
          setIsPlayingSolar(false);
          if (!isPlayingWalk && routeProgress >= 0.99) {
            handleScrubRoute(0);
          }
          setIsPlayingWalk((v) => !v);
        }}
        onToggleSolarPlay={() => {
          setIsPlayingWalk(false);
          setIsPlayingSolar((v) => !v);
        }}
        onSelectStop={handleSelectStop}
      />

      <FacadePhotoModal
        context={activePhotoContext}
        isMobile={isMobile}
        rightOpen={rightOpen}
        onClose={() => setActivePhotoContext(null)}
        onJumpToSpot={handleJumpToPhotoSpot}
      />

      <GoogleApiModal
        open={layerModalOpen}
        dataSource={dataSource}
        apiKey={googleApiKey}
        onClose={() => setLayerModalOpen(false)}
        onSaveKey={(k) => {
          saveGoogleApiKey(k);
          setGoogleApiKey(k.trim());
          showToast(k.trim() ? 'Google Maps API key saved locally' : 'Cleared Google Maps API key');
        }}
        onSelectDataSource={setDataSource}
      />

      {toastMsg && (
        <div className="toast-banner" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default App;
