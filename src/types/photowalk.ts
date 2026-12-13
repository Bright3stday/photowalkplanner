export type ViewMode = 'street' | 'aerial' | 'split' | 'ar' | 'vr';

export type DataSourceMode = 'osm3d' | 'google3d' | 'streetview';

export type AtmospherePreset = 'clear' | 'hazy' | 'cloudy' | 'overcast';

export type SensorFormat = 'full-frame' | 'aps-c' | 'm43' | 'smartphone';

export type AspectRatioKey = '3:2' | '4:3' | '16:9' | '4:5' | '1:1';

export type CompositionGuide = 'none' | 'thirds' | 'golden' | 'crosshair';

export type SolarPhaseId =
  | 'night'
  | 'twilight'
  | 'blue-hour'
  | 'golden-hour'
  | 'soft-light'
  | 'daylight'
  | 'harsh-midday';

export interface SolarPhase {
  id: SolarPhaseId;
  label: string;
  shortLabel: string;
  color: string;
}

export interface CameraSettings {
  sensor: SensorFormat;
  focalLengthMm: number;
  aspectRatio: AspectRatioKey;
  compositionGuide: CompositionGuide;
  eyeHeightM: number;
  viewfinderVisible: boolean;
  showSunArc: boolean;
  showPhotoPins: boolean;
}

export interface CanyonSettings {
  canyonWidthM: number;
  oppositeHeightM: number;
}

export interface RouteStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  dwellMinutes: number;
  headingDeg: number;
  pitchDeg: number;
  focalLengthMm?: number;
  streetName?: string;
  streetBearingDeg?: number;
  notes: string;
}

export interface RoutedLeg {
  fromStopId: string;
  toStopId: string;
  /** Ordered [lng, lat] pairs matching GeoJSON convention */
  coordinates: [number, number][];
  distanceMeters: number;
  durationMinutes: number;
  isFallback?: boolean;
}

export interface StopSchedule {
  stopId: string;
  arriveMinutes: number;
  departMinutes: number;
  cumulativeDistanceM: number;
  arrivalPhase: SolarPhase;
  arrivalSunAzimuthDeg: number;
  arrivalSunAltitudeDeg: number;
}

export interface WalkTimeline {
  stops: StopSchedule[];
  totalDistanceM: number;
  totalWalkMinutes: number;
  totalDwellMinutes: number;
  totalMinutes: number;
  endMinutes: number;
}

export type PhotowalkDistrictId = 'joo-chiat' | 'chinatown';

export interface PhotowalkPreset {
  id: string;
  name: string;
  district: PhotowalkDistrictId;
  city: string;
  country: string;
  description: string;
  center: { lat: number; lng: number };
  utcOffsetMinutes: number;
  defaultDate?: string;
  defaultStartMinutes: number;
  walkingSpeedKmh: number;
  stops: RouteStop[];
}

export interface SunWindowMark {
  id: 'dawn' | 'sunrise' | 'goldenHourEnd' | 'solarNoon' | 'goldenHour' | 'sunset' | 'dusk';
  label: string;
  shortLabel: string;
  minutes: number | null;
  azimuthDeg: number | null;
  color: string;
}

export interface SubjectLightingRelation {
  label: string;
  shortLabel: string;
  relativeAngleDeg: number;
  description: string;
}

export interface SunTelemetry {
  azimuthDeg: number;
  altitudeDeg: number;
  cardinal: string;
  shadowAzimuthDeg: number;
  shadowRatio: number | null;
  phase: SolarPhase;
  kelvin: number;
  evEstimate: number;
  sunTimes: {
    dawn: number | null;
    sunrise: number | null;
    goldenHourEnd: number | null;
    solarNoon: number | null;
    goldenHour: number | null;
    sunset: number | null;
    dusk: number | null;
    sunriseAzimuthDeg: number | null;
    sunsetAzimuthDeg: number | null;
  };
  windows: SunWindowMark[];
  moon: {
    azimuthDeg: number;
    altitudeDeg: number;
    fraction: number;
    phase: number;
    waxing: boolean;
  };
  subjectLighting: SubjectLightingRelation;
}

export interface SunPathSample {
  minutes: number;
  azimuthDeg: number;
  altitudeDeg: number;
  x: number;
  y: number;
  z: number;
  phase: SolarPhase;
}

export interface GeocodingResult {
  id: string;
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
  utcOffsetMinutes: number;
}

export interface TileLoadStatus {
  state: 'idle' | 'loading' | 'ready' | 'fallback';
  loadedCount: number;
  totalCount: number;
  message?: string;
}

export interface JooChiatLandmark {
  id: string;
  name: string;
  street: string;
  district?: 'joo-chiat' | 'chinatown';
  lat: number;
  lng: number;
  headingDeg: number;
  pitchDeg: number;
  focalLengthMm: number;
  bestWindow: string;
  note: string;
}
