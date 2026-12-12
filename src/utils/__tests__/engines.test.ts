import { describe, expect, it } from 'vitest';
import jooChiatData from '../../../public/data/joo-chiat-district.json';
import { JOO_CHIAT_LANDMARKS, PHOTOWALK_PRESETS } from '../../data/presets.ts';
import { isInsideJooChiatBbox } from '../../services/jooChiatLoader.ts';
import {
  bearingDeg,
  classifyPolygonRings,
  destinationLatLng,
  enuToLatLng,
  haversineMeters,
  latLngToEnu,
} from '../geo.ts';
import { computeOpticalFov } from '../optics.ts';
import {
  buildWalkTimeline,
  exportWalkToGpx,
  exportWalkToJson,
  parseWalkFromJson,
  sampleRouteAtProgress,
} from '../routeTimeline.ts';
import {
  getDailyLightGradientCss,
  getSubjectLightingRelation,
  getSunTelemetry,
  getSunVectorEnu,
} from '../solar.ts';

describe('geo projection and MVT rings', () => {
  it('round-trips lat/lng to ENU meters within 5 cm across Joo Chiat and test cities', () => {
    const origins = [
      { lat: 1.3082, lng: 103.9032 },
      { lat: 35.6625, lng: 139.7038 },
      { lat: 51.5082, lng: -0.1045 },
    ];
    for (const o of origins) {
      const target = { lat: o.lat + 0.0085, lng: o.lng - 0.0112 };
      const enu = latLngToEnu(target.lat, target.lng, o.lat, o.lng);
      const back = enuToLatLng(enu.x, enu.z, o.lat, o.lng);
      const err = haversineMeters(target.lat, target.lng, back.lat, back.lng);
      expect(err).toBeLessThan(0.05);
    }
  });

  it('computes cardinal bearings accurately', () => {
    expect(bearingDeg(1.0, 100.0, 2.0, 100.0)).toBeCloseTo(0, 1);
    expect(bearingDeg(0.0, 100.0, 0.0, 101.0)).toBeCloseTo(90, 1);
    expect(bearingDeg(2.0, 100.0, 1.0, 100.0)).toBeCloseTo(180, 1);
    expect(bearingDeg(0.0, 101.0, 0.0, 100.0)).toBeCloseTo(270, 1);
  });

  it('projects destination coordinates along bearing and distance', () => {
    const dest = destinationLatLng(1.3082, 103.9032, 90, 500);
    const d = haversineMeters(1.3082, 103.9032, dest.lat, dest.lng);
    expect(d).toBeCloseTo(500, 0);
    expect(dest.lng).toBeGreaterThan(103.9032);
  });

  it('classifies MVT outer clockwise rings and CCW holes', () => {
    const outer = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const hole = [
      { x: 25, y: 25 },
      { x: 25, y: 75 },
      { x: 75, y: 75 },
      { x: 75, y: 25 },
    ];
    const polys = classifyPolygonRings([outer, hole]);
    expect(polys).toHaveLength(1);
    expect(polys[0].outer).toHaveLength(4);
    expect(polys[0].holes).toHaveLength(1);
  });
});

describe('solar ephemeris and lighting telemetry', () => {
  it('maps solar azimuth/altitude to ENU Three.js vectors', () => {
    const east = getSunVectorEnu(90, 15);
    expect(east.x).toBeGreaterThan(0.9);
    expect(east.y).toBeGreaterThan(0.2);
    expect(Math.abs(east.z)).toBeLessThan(1e-6);

    const west = getSunVectorEnu(270, 15);
    expect(west.x).toBeLessThan(-0.9);

    const south = getSunVectorEnu(180, 45);
    expect(south.z).toBeGreaterThan(0.7);
  });

  it('computes accurate local sun times in Joo Chiat, Singapore (UTC+8)', () => {
    const tel = getSunTelemetry('2026-12-12', 18 * 60 + 30, 1.3082, 103.9032, 480, 'clear', 235);
    expect(tel.sunTimes.sunrise).not.toBeNull();
    expect(tel.sunTimes.solarNoon).not.toBeNull();
    expect(tel.sunTimes.sunset).not.toBeNull();

    expect(tel.sunTimes.sunrise!).toBeGreaterThan(6 * 60 + 30);
    expect(tel.sunTimes.sunrise!).toBeLessThan(7 * 60 + 30);

    expect(tel.sunTimes.solarNoon!).toBeGreaterThan(12 * 60 + 30);
    expect(tel.sunTimes.solarNoon!).toBeLessThan(13 * 60 + 30);

    expect(tel.sunTimes.sunset!).toBeGreaterThan(18 * 60 + 40);
    expect(tel.sunTimes.sunset!).toBeLessThan(19 * 60 + 30);

    expect(tel.azimuthDeg).toBeGreaterThan(200);
    expect(tel.azimuthDeg).toBeLessThan(280);
    expect(tel.altitudeDeg).toBeGreaterThan(0);
    expect(tel.altitudeDeg).toBeLessThan(15);

    const grad = getDailyLightGradientCss(tel.sunTimes);
    expect(grad).toContain('linear-gradient(90deg,');
  });

  it('classifies subject lighting relations relative to camera heading', () => {
    expect(getSubjectLightingRelation(250, 10, 255).shortLabel).toBe('BACKLIT');
    expect(getSubjectLightingRelation(250, 10, 160).shortLabel).toBe('SIDELIT');
    expect(getSubjectLightingRelation(250, 10, 70).shortLabel).toBe('FRONTLIT');
    expect(getSubjectLightingRelation(250, -3, 70).shortLabel).toBe('TWILIGHT');
  });
});

describe('optical camera viewfinder math', () => {
  it('computes 35mm Full Frame 50mm FOV accurately', () => {
    const fov50 = computeOpticalFov('full-frame', 50, '3:2');
    expect(fov50.hFovDeg).toBeCloseTo(39.6, 1);
    expect(fov50.vFovDeg).toBeCloseTo(27.0, 1);

    const fov24 = computeOpticalFov('full-frame', 24, '3:2');
    const fov85 = computeOpticalFov('full-frame', 85, '3:2');
    expect(fov24.hFovDeg).toBeGreaterThan(fov50.hFovDeg);
    expect(fov85.hFovDeg).toBeLessThan(fov50.hFovDeg);

    const apsc50 = computeOpticalFov('aps-c', 50, '3:2');
    expect(apsc50.hFovDeg).toBeLessThan(fov50.hFovDeg);
    expect(apsc50.equiv35mm).toBeGreaterThan(70);
  });
});

describe('Joo Chiat focused presets, bundled OSM dataset, and route timeline', () => {
  it('loads bundled Joo Chiat OSM dataset with >1,500 valid buildings', () => {
    expect(jooChiatData.buildings.length).toBeGreaterThan(1500);
    expect(jooChiatData.roads.length).toBeGreaterThan(200);
    for (const b of jooChiatData.buildings.slice(0, 50)) {
      expect(b.c.length).toBeGreaterThanOrEqual(3);
      expect(b.h).toBeGreaterThan(2);
      expect(b.col).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
    for (const lm of JOO_CHIAT_LANDMARKS) {
      expect(isInsideJooChiatBbox(lm.lat, lm.lng)).toBe(true);
    }
  });

  it('advances arrival times monotonically on Joo Chiat Golden Hour preset and exports GPX/JSON', () => {
    const preset = PHOTOWALK_PRESETS[0];
    expect(preset.id).toBe('joo-chiat-golden');
    expect(isInsideJooChiatBbox(preset.center.lat, preset.center.lng)).toBe(true);

    const timeline = buildWalkTimeline(
      preset.stops,
      [],
      preset.defaultStartMinutes,
      preset.walkingSpeedKmh,
      '2026-12-12',
      preset.utcOffsetMinutes,
    );

    expect(timeline.stops).toHaveLength(preset.stops.length);
    for (let i = 1; i < timeline.stops.length; i++) {
      expect(timeline.stops[i].arriveMinutes).toBeGreaterThan(
        timeline.stops[i - 1].departMinutes,
      );
      expect(timeline.stops[i].cumulativeDistanceM).toBeGreaterThan(
        timeline.stops[i - 1].cumulativeDistanceM,
      );
    }

    const mid = sampleRouteAtProgress(preset.stops, [], timeline, 0.5);
    expect(mid).not.toBeNull();
    expect(mid!.syncedMinutes).toBeGreaterThan(timeline.stops[0].arriveMinutes);
    expect(mid!.syncedMinutes).toBeLessThan(timeline.stops[timeline.stops.length - 1].arriveMinutes);

    const gpx = exportWalkToGpx(
      preset.name,
      preset.stops,
      [],
      timeline,
      '2026-12-12',
      preset.utcOffsetMinutes,
    );
    expect(gpx).toContain('<gpx version="1.1"');
    expect(gpx).toContain('<wpt lat=');
    expect(gpx).toContain('<trkpt lat=');

    const json = exportWalkToJson({
      version: 1,
      name: preset.name,
      city: preset.city,
      center: preset.center,
      dateStr: '2026-12-12',
      startMinutes: preset.defaultStartMinutes,
      utcOffsetMinutes: preset.utcOffsetMinutes,
      walkingSpeedKmh: preset.walkingSpeedKmh,
      stops: preset.stops,
    });
    const parsed = parseWalkFromJson(json);
    expect(parsed).not.toBeNull();
    expect(parsed!.stops).toHaveLength(preset.stops.length);
  });
});
