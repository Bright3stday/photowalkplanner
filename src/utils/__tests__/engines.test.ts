import { describe, expect, it } from 'vitest';
import chinatownData from '../../../public/data/chinatown-district.json';
import jooChiatData from '../../../public/data/joo-chiat-district.json';
import {
  findNearestLandmarkPhotoSpot,
  LANDMARK_PHOTO_SPOTS,
} from '../../data/landmarkPhotos.ts';
import {
  CHINATOWN_LANDMARKS,
  JOO_CHIAT_LANDMARKS,
  PHOTOWALK_PRESETS,
  SINGAPORE_LANDMARKS,
} from '../../data/presets.ts';
import { isInsideChinatownBbox, isInsideJooChiatBbox } from '../../services/jooChiatLoader.ts';
import { parseCommonsGeosearchResponse } from '../../services/wikimediaPhotos.ts';
import {
  checkNoteLightMismatch,
  describeLight,
  facadeLight,
  facadeWindows,
  generateStopLightSummary,
  nearestStreet,
  type RoadPolyline,
} from '../facadeLight.ts';
import {
  bearingDeg,
  classifyPolygonRings,
  destinationLatLng,
  enuToLatLng,
  haversineMeters,
  latLngToEnu,
} from '../geo.ts';
import {
  buildGoogleMapsPanoUrl,
  buildStreetViewStaticUrl,
  fovDegToStreetViewZoom,
} from '../googleStreetView.ts';
import { computeOpticalFov } from '../optics.ts';
import {
  buildWalkTimeline,
  exportWalkToGpx,
  exportWalkToJson,
  parseWalkFromJson,
  sampleRouteAtProgress,
} from '../routeTimeline.ts';
import {
  appSunFn,
  computeShadowRatio,
  getDailyLightGradientCss,
  getSubjectLightingRelation,
  getSunTelemetry,
  getSunVectorEnu,
  localMidnightToUtcDate,
  localToUtcDate,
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

describe('Facade light engine & Singapore Chinatown photowalk', () => {
  it('computes exact Koon Seng Road (bearing 54°) facade windows on 23 Jan 2027 (UTC+8)', () => {
    const midnight = localMidnightToUtcDate('2027-01-23', 480);
    const res = facadeWindows(midnight, 1.31009, 103.90227, 54, appSunFn, {
      canyonWidthM: 12,
      oppositeHeightM: 9,
      stepMinutes: 5,
    });

    const se = res.facades.find((f) => f.facingCardinal === 'SE');
    const nw = res.facades.find((f) => f.facingCardinal === 'NW');
    expect(se).toBeDefined();
    expect(nw).toBeDefined();

    expect(se!.wholeFacade[0].label).toBe('09:45–15:15');
    expect(se!.upperFloors[0].label).toBe('07:20–09:45');
    expect(se!.summary).toBe(
      'SE-facing (NW side): whole facade 09:45–15:15 · upper floors only 07:20–09:45',
    );

    expect(nw!.wholeFacade[0].label).toBe('15:25–18:30');
    expect(nw!.upperFloors[0].label).toBe('18:30–19:15');
    expect(nw!.summary).toBe(
      'NW-facing (SE side): whole facade 15:25–18:30 · upper floors only 18:30–19:15',
    );
  });

  it('places street and ground floors in shade at 18:49 on 23 Jan 2027 along Koon Seng Rd (6° sun)', () => {
    const instant = localToUtcDate('2027-01-23', 18 * 60 + 49, 480);
    const light = facadeLight(instant, 1.31009, 103.90227, 54, appSunFn, {
      canyonWidthM: 12,
      oppositeHeightM: 9,
    });

    expect(light.sunAltitudeDeg).toBeCloseTo(6.1, 0);
    const se = light.facades.find((f) => f.facingCardinal === 'SE')!;
    const nw = light.facades.find((f) => f.facingCardinal === 'NW')!;

    expect(se.state).toBe('shade');
    expect(nw.state).toBe('upper');
    expect(nw.shadowHeightM).toBeGreaterThan(3.5);
    expect(light.litFacade?.facingCardinal).toBe('NW');

    const ratio = computeShadowRatio(light.sunAltitudeDeg);
    const summary = generateStopLightSummary(light, ratio);
    expect(summary).toContain('upper floors lit');
    expect(summary).toContain('Stand on NW side for sun behind you');
  });

  it('resolves named streets with nearestStreet() within 35 m and returns null beyond 35 m', () => {
    const jcNamedRoads: RoadPolyline[] = jooChiatData.roads
      .filter((r): r is typeof r & { n: string } => typeof r.n === 'string' && r.n.length > 0)
      .map((r) => ({ name: r.n, coordinates: r.c as [number, number][] }));
    const koonSeng = nearestStreet(1.31009, 103.90227, jcNamedRoads, 35);
    expect(koonSeng).not.toBeNull();
    expect(koonSeng!.name).toBe('Koon Seng Road');
    expect(koonSeng!.bearingDeg).toBeCloseTo(54.6, 0);

    const ctNamedRoads: RoadPolyline[] = chinatownData.roads
      .filter((r): r is typeof r & { n: string } => typeof r.n === 'string' && r.n.length > 0)
      .map((r) => ({ name: r.n, coordinates: r.c as [number, number][] }));
    const pagoda = nearestStreet(1.28352, 103.84415, ctNamedRoads, 35);
    expect(pagoda).not.toBeNull();
    expect(pagoda!.name).toBe('Pagoda Street');

    const farAway = nearestStreet(1.36, 103.99, jcNamedRoads, 35);
    expect(farAway).toBeNull();
  });

  it('adapts describeLight() wording to sun altitude and omits long shadows at 44°', () => {
    for (let hdg = 0; hdg < 360; hdg += 30) {
      const midSun = describeLight(210, 44, hdg);
      expect(midSun.description.toLowerCase()).not.toContain('long shadow');
      expect(midSun.label.toLowerCase()).not.toContain('golden');
    }

    const goldenCross = describeLight(250, 6, 340);
    expect(goldenCross.shortLabel).toBe('SIDELIT');
    expect(goldenCross.description.toLowerCase()).toContain('long shadows');
  });

  it('flags conflicting stop notes for setting sun, sunrise, golden, and warm', () => {
    const middayAlt = 55;
    const morningMins = 7 * 60 + 20;
    const noonMins = 12 * 60 + 50;

    expect(checkNoteLightMismatch('Shoot setting sun rim light', middayAlt, 12 * 60, noonMins)?.keyword).toBe(
      'setting sun',
    );
    expect(checkNoteLightMismatch('Catch sunrise glow', 8, 18 * 60 + 40, noonMins)?.keyword).toBe(
      'sunrise',
    );
    expect(checkNoteLightMismatch('Wait for golden hour facades', 38, 15 * 60, noonMins)?.keyword).toBe(
      'golden',
    );
    expect(checkNoteLightMismatch('Warm pastel light along shophouses', 42, 14 * 60, noonMins)?.keyword).toBe(
      'warm',
    );

    // Aligned arrival times should not trigger false warnings
    expect(checkNoteLightMismatch('Warm golden hour rim light', 6, 18 * 60 + 48, noonMins)).toBeNull();
    expect(checkNoteLightMismatch('Morning sunrise shadows', 4, morningMins, noonMins)).toBeNull();
  });

  it('bundles valid Singapore Chinatown OSM dataset, 10 key landmarks, and separate selectable presets without Keong Saik', () => {
    expect(chinatownData.buildings.length).toBeGreaterThan(1000);
    const namedCtRoads = (chinatownData.roads as Array<{ n?: string }>).filter((r) => Boolean(r.n));
    expect(namedCtRoads.length).toBeGreaterThan(200);

    expect(CHINATOWN_LANDMARKS.length).toBe(10);
    for (const lm of CHINATOWN_LANDMARKS) {
      expect(lm.district).toBe('chinatown');
      expect(lm.name).not.toContain('Keong Saik');
      expect(lm.street).not.toContain('Keong Saik');
      expect(isInsideChinatownBbox(lm.lat, lm.lng)).toBe(true);
    }

    for (const preset of PHOTOWALK_PRESETS) {
      expect(['joo-chiat', 'chinatown']).toContain(preset.district);
    }

    const ctPresets = PHOTOWALK_PRESETS.filter((p) => p.district === 'chinatown');
    const jcPresets = PHOTOWALK_PRESETS.filter((p) => p.district === 'joo-chiat');
    expect(ctPresets.length).toBeGreaterThanOrEqual(2);
    expect(jcPresets.length).toBeGreaterThanOrEqual(2);

    const ctGolden = PHOTOWALK_PRESETS.find((p) => p.id === 'chinatown-heritage-golden')!;
    const ctMorning = PHOTOWALK_PRESETS.find((p) => p.id === 'chinatown-morning-craft')!;
    expect(ctGolden.stops).toHaveLength(6);
    expect(ctMorning.stops).toHaveLength(5);

    const keyNames = ctGolden.stops.map((s) => s.name);
    expect(keyNames[0]).toContain("People's Park");
    expect(keyNames[1]).toContain('Pagoda Street');
    expect(keyNames[2]).toContain('Temple');
    expect(keyNames[3]).toContain('Sri Mariamman');
    expect(keyNames[4]).toContain('Club Street');
    expect(keyNames[5]).toContain('Buddha Tooth Relic');

    for (const stop of [...ctGolden.stops, ...ctMorning.stops]) {
      expect(stop.name).not.toContain('Keong Saik');
      expect(stop.streetName).not.toContain('Keong Saik');
      expect(isInsideChinatownBbox(stop.lat, stop.lng)).toBe(true);
      expect(typeof stop.streetBearingDeg).toBe('number');
      expect(stop.streetName).toBeTruthy();
    }

    const tl = buildWalkTimeline(
      ctGolden.stops,
      [],
      ctGolden.defaultStartMinutes,
      ctGolden.walkingSpeedKmh,
      '2027-01-23',
      ctGolden.utcOffsetMinutes,
    );
    expect(tl.stops).toHaveLength(6);
    for (let i = 1; i < tl.stops.length; i++) {
      expect(tl.stops[i].arriveMinutes).toBeGreaterThan(tl.stops[i - 1].departMinutes);
    }
  });
});

describe('Google Street View floating preview helpers', () => {
  it('builds valid zero-key Google Maps pano links and encoded Static API snapshot URLs', () => {
    const pt = {
      lat: 1.31009,
      lng: 103.90227,
      headingDeg: -306,
      pitchDeg: 4,
      fovDeg: 54.4,
    };

    const panoUrl = buildGoogleMapsPanoUrl(pt);
    expect(panoUrl).toBe(
      'https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=1.310090,103.902270&heading=54&pitch=4&fov=54',
    );

    const staticUrl = buildStreetViewStaticUrl({
      ...pt,
      apiKey: 'AIzaTestKey123',
      width: 640,
      height: 420,
    });
    const parsed = new URL(staticUrl);
    expect(parsed.origin + parsed.pathname).toBe('https://maps.googleapis.com/maps/api/streetview');
    expect(parsed.searchParams.get('size')).toBe('640x420');
    expect(parsed.searchParams.get('location')).toBe('1.310090,103.902270');
    expect(parsed.searchParams.get('heading')).toBe('54');
    expect(parsed.searchParams.get('pitch')).toBe('4');
    expect(parsed.searchParams.get('fov')).toBe('54');
    expect(parsed.searchParams.get('source')).toBe('outdoor');
    expect(parsed.searchParams.get('return_error_code')).toBe('true');
    expect(parsed.searchParams.get('key')).toBe('AIzaTestKey123');

    expect(fovDegToStreetViewZoom(90)).toBeCloseTo(1, 3);
    expect(fovDegToStreetViewZoom(45)).toBeCloseTo(2, 3);
  });
});

describe('Curated facade photo spots & Wikimedia Commons parser', () => {
  it('provides verified HTTPS Wikimedia photos for every Joo Chiat and Chinatown landmark without Keong Saik', () => {
    expect(LANDMARK_PHOTO_SPOTS.length).toBe(SINGAPORE_LANDMARKS.length);
    for (const lm of SINGAPORE_LANDMARKS) {
      const match = LANDMARK_PHOTO_SPOTS.find((s) => s.landmarkId === lm.id);
      expect(match).toBeDefined();
      expect(match!.district).toBe(lm.district);
      expect(match!.photos.length).toBeGreaterThanOrEqual(2);
      for (const p of match!.photos) {
        expect(p.thumbUrl).toMatch(/^https:\/\/(thumb|upload)\.wikimedia\.org\//);
        expect(p.pageUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
        expect(p.author.length).toBeGreaterThan(0);
        expect(p.license.length).toBeGreaterThan(0);
        expect(p.title.toLowerCase()).not.toContain('keong saik');
      }
    }
    expect(JSON.stringify(LANDMARK_PHOTO_SPOTS).toLowerCase()).not.toContain('keong saik');
  });

  it('matches nearest curated facade spot near Koon Seng Rd and returns null outside districts', () => {
    const koonSeng = findNearestLandmarkPhotoSpot(1.31009, 103.90227);
    expect(koonSeng?.spot.landmarkId).toBe('lm-koon-seng-row');

    const tokyo = findNearestLandmarkPhotoSpot(35.6762, 139.6503);
    expect(tokyo).toBeNull();
  });

  it('parses, sanitizes, sorts by distance, filters non-rasters, and deduplicates Wikimedia geosearch output', () => {
    const sampleResponse = {
      query: {
        pages: {
          '10': {
            pageid: 10,
            title: 'File:Vector_Map_Skip.svg',
            coordinates: [{ lat: 1.3101, lon: 103.9023 }],
            imageinfo: [{ thumburl: 'https://upload.wikimedia.org/skip.svg' }],
          },
          '20': {
            pageid: 20,
            title: 'File:Farther_Shophouse.jpg',
            coordinates: [{ lat: 1.311, lon: 103.903 }],
            imageinfo: [
              {
                thumburl: 'https://thumb.wikimedia.org/farther.jpg?utm_source=test',
                descriptionurl: 'https://commons.wikimedia.org/wiki/File:Farther_Shophouse.jpg',
                extmetadata: {
                  Artist: { value: '<a href="https://example.com">Alice Photographer</a>' },
                  LicenseShortName: { value: 'CC BY 4.0' },
                  ImageDescription: { value: '<span>Pastel <b>cornice</b> relief</span>' },
                  DateTimeOriginal: { value: '2024-05-01 10:00:00' },
                },
              },
            ],
          },
          '30': {
            pageid: 30,
            title: 'File:Closest_Shophouse.jpg',
            coordinates: [{ lat: 1.3101, lon: 103.9023 }],
            imageinfo: [
              {
                thumburl: 'https://thumb.wikimedia.org/closest.jpg',
                descriptionurl: 'https://commons.wikimedia.org/wiki/File:Closest_Shophouse.jpg',
                extmetadata: {
                  Artist: { value: 'Bob' },
                  LicenseShortName: { value: 'CC BY-SA 4.0' },
                },
              },
            ],
          },
          '40': {
            pageid: 40,
            title: 'File:Duplicate_Curated.jpg',
            coordinates: [{ lat: 1.31009, lon: 103.90227 }],
            imageinfo: [
              {
                thumburl: 'https://thumb.wikimedia.org/already-curated.jpg',
                descriptionurl: 'https://commons.wikimedia.org/wiki/File:Duplicate_Curated.jpg',
              },
            ],
          },
        },
      },
    };

    const parsed = parseCommonsGeosearchResponse(
      sampleResponse,
      1.31009,
      103.90227,
      new Set(['https://thumb.wikimedia.org/already-curated.jpg']),
    );
    expect(parsed).toHaveLength(2);
    expect(parsed[0].title).toBe('Closest Shophouse');
    expect(parsed[0].distanceM).toBeLessThan(parsed[1].distanceM!);
    expect(parsed[1].thumbUrl).toBe('https://thumb.wikimedia.org/farther.jpg');
    expect(parsed[1].author).toBe('Alice Photographer');
    expect(parsed[1].caption).toBe('Pastel cornice relief');
    expect(parsed[1].captureDate).toBe('2024');
  });
});




