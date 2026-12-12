import type { AspectRatioKey, SensorFormat } from '../types/photowalk.ts';
import { RAD2DEG } from './geo.ts';

export interface SensorSpec {
  id: SensorFormat;
  label: string;
  shortLabel: string;
  widthMm: number;
  heightMm: number;
  cropFactor: number;
  isEquivalentMode?: boolean;
}

export const SENSOR_SPECS: Record<SensorFormat, SensorSpec> = {
  'full-frame': {
    id: 'full-frame',
    label: 'Full Frame (35mm)',
    shortLabel: 'FF 35mm',
    widthMm: 36,
    heightMm: 24,
    cropFactor: 1.0,
  },
  'aps-c': {
    id: 'aps-c',
    label: 'APS-C (1.5×)',
    shortLabel: 'APS-C',
    widthMm: 23.5,
    heightMm: 15.6,
    cropFactor: 1.53,
  },
  m43: {
    id: 'm43',
    label: 'Micro 4/3 (2.0×)',
    shortLabel: 'M4/3',
    widthMm: 17.3,
    heightMm: 13.0,
    cropFactor: 2.0,
  },
  smartphone: {
    id: 'smartphone',
    label: 'Smartphone (35mm eq)',
    shortLabel: 'Phone',
    widthMm: 36,
    heightMm: 27,
    cropFactor: 1.0,
    isEquivalentMode: true,
  },
};

export const ASPECT_RATIO_VALUES: Record<AspectRatioKey, number> = {
  '3:2': 3 / 2,
  '4:3': 4 / 3,
  '16:9': 16 / 9,
  '4:5': 4 / 5,
  '1:1': 1,
};

export const FOCAL_PRESETS_MM = [14, 24, 28, 35, 50, 85, 135, 200] as const;

export interface OpticalFov {
  hFovDeg: number;
  vFovDeg: number;
  diagFovDeg: number;
  equiv35mm: number;
  aspectNumeric: number;
  activeSensorWidthMm: number;
  activeSensorHeightMm: number;
}

export function computeOpticalFov(
  sensor: SensorFormat,
  focalLengthMm: number,
  aspectRatio: AspectRatioKey,
): OpticalFov {
  const spec = SENSOR_SPECS[sensor];
  const targetAspect = ASPECT_RATIO_VALUES[aspectRatio];
  const sensorAspect = spec.widthMm / spec.heightMm;

  let activeW: number;
  let activeH: number;
  if (targetAspect >= sensorAspect) {
    // Wider than native sensor: limited by width
    activeW = spec.widthMm;
    activeH = spec.widthMm / targetAspect;
  } else {
    // Taller than native sensor (e.g. 4:5 or 1:1): limited by height
    activeH = spec.heightMm;
    activeW = spec.heightMm * targetAspect;
  }

  const safeFocal = Math.max(8, Math.min(400, focalLengthMm));
  const rawHFov = 2 * Math.atan(activeW / (2 * safeFocal)) * RAD2DEG;
  const rawVFov = 2 * Math.atan(activeH / (2 * safeFocal)) * RAD2DEG;
  const diag = Math.hypot(activeW, activeH);
  const rawDiagFov = 2 * Math.atan(diag / (2 * safeFocal)) * RAD2DEG;

  const vFovDeg = Math.max(6, Math.min(115, rawVFov));
  const hFovDeg = Math.max(6, Math.min(140, rawHFov));

  return {
    hFovDeg,
    vFovDeg,
    diagFovDeg: rawDiagFov,
    equiv35mm: Math.round(safeFocal * spec.cropFactor),
    aspectNumeric: targetAspect,
    activeSensorWidthMm: activeW,
    activeSensorHeightMm: activeH,
  };
}

/**
 * Computes inscribed viewfinder rectangle dimensions inside a container viewport
 * for a requested photographic aspect ratio.
 */
export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function computeViewfinderBox(
  containerWidth: number,
  containerHeight: number,
  aspectRatio: AspectRatioKey,
  insets: SafeInsets = { top: 18, right: 18, bottom: 18, left: 18 },
): { width: number; height: number; left: number; top: number } {
  const ratio = ASPECT_RATIO_VALUES[aspectRatio];
  const availW = Math.max(120, containerWidth - insets.left - insets.right);
  const availH = Math.max(120, containerHeight - insets.top - insets.bottom);

  let width = availW;
  let height = width / ratio;
  if (height > availH) {
    height = availH;
    width = height * ratio;
  }

  return {
    width,
    height,
    left: insets.left + (availW - width) * 0.5,
    top: insets.top + (availH - height) * 0.5,
  };
}
