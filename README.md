# PhotoWalk Planner

PhotoWalk Planner is a 3D, VR, and AR web application for photowalk scouts. The application simulates natural light in street canyons, shows hologram photo previews on facades, and models optical camera frames. It uses React 19, TypeScript, Three.js, MapLibre GL, and `suncalc` v2.

**Live App:** https://bright3stday.github.io/photowalkplanner/

---

## Documentation Standard and Technical Terms

This document follows the **ASD-STE100 Issue 9** framework for Simplified Technical English. Descriptive sections use simple present tense, active voice, and sentences with at most 25 words. Procedural sections use imperative commands and sentences with at most 20 words.

This project declares the technical nouns and technical verbs in the table below.

| Category | Approved Project Terms |
|---|---|
| Technical Nouns | `API`, `AR`, `azimuth`, `bearing`, `ENU`, `EV`, `EVF`, `FOV`, `GeoJSON`, `GPX`, `heading`, `JSON`, `MapLibre`, `MVT`, `OSM`, `OSRM`, `shophouse`, `VR`, `WebGL`, `WebXR` |
| Technical Verbs | `cache`, `click`, `drag`, `export`, `import`, `parse`, `pinch`, `render`, `tap`, `zoom` |

---

## Key Features

- **Bundled 3D Districts in Singapore:**
  - **Joo Chiat and Katong** ([`public/data/joo-chiat-district.json`](public/data/joo-chiat-district.json)): The dataset holds `2,965` OSM buildings, `1,264` roads (`668` named roads), and `25` parks. The buildings include `2,715` shophouses, `240` modern structures, and `10` temples. Procedural facades draw arches, shutters, terracotta roofs, and dusk lantern glow.
  - **Chinatown** ([`public/data/chinatown-district.json`](public/data/chinatown-district.json)): The dataset holds `1,900` OSM buildings, `1,715` roads (`790` named roads), and `32` parks. The buildings include `1,624` shophouses, `266` modern structures, and `10` temples.
  - **Global Horizon and 3D Layers:** The 3D engine requests `z14` tiles from OpenFreeMap for outer skylines and global cities. You can switch to Google Photorealistic 3D Tiles or Google Street View HUD with your own API key.
- **Curated Singapore Routes and Landmarks:**
  - **Joo Chiat and Katong:** This district gives 3 routes (`Koon Seng & Joo Chiat Golden Hour`, `Joo Chiat Morning Light & Alleyways`, and `Katong Dusk & Blue Hour Glow`). These routes start at `17:55` (`5` stops), `07:25` (`4` stops), and `18:25` (`4` stops). The district also defines `8` heritage landmarks.
  - **Chinatown:** This district gives 2 routes (`Chinatown Heritage & Key Spots` at `17:55` with `6` stops, and `Chinatown Dawn Markets & Telok Ayer` at `07:25` with `5` stops). It also defines `10` heritage landmarks.
- **Street-Canyon Facade Light Engine:**
  - This zero-dependency engine calculates `whole facade lit`, `upper floors lit`, and `in shade` windows for both street walls.
  - It finds the street axis bearing within `35 m` via `nearestStreet()`, and adapts light labels to solar altitude. It also writes position summaries and warns you if stop notes disagree with arrival light.
- **3D Hologram Waypoints and Facade Photo Viewer:**
  - The app anchors `18` curated photo spots (`44` Wikimedia Commons photos) onto landmark facades as `.is-holo` screens.
  - Detail rules show at most 1 hologram screen on mobile or 2 on desktop to prevent overlap.
  - Click any hologram screen or building facade to view curated images, nearby `160 m` Wikimedia photos, and Google Maps Street View links.
- **Solar and Natural Light Simulator:**
  - The solar module calculates `suncalc` v2 azimuth, elevation, color temperature in Kelvin, and EV exposure. It also computes shadow ratios for 4 atmosphere modes (`Clear`, `Hazy`, `Cloudy`, and `Overcast`).
  - A 24-hour gradient slider scrubs sunlight across the day. Directional shadows use a `±105 m` frustum on streets and a `±420 m` frustum in aerial view.
- **Foot Routes, Virtual Camera EVF, 2D Map, AR, and VR:**
  - FOSSGIS OSRM calculates pedestrian footpath routes and syncs solar time along the walk.
  - The virtual camera models `14–200mm` lenses for `full-frame`, `aps-c`, `m43`, and `smartphone` sensors. The app adds a MapLibre compass, AR Sun views, VR 360° or WebXR support, mobile walk controls, and GPX or JSON export.

---

## System Architecture

[`src/main.tsx`](src/main.tsx) starts React and passes state control to [`src/App.tsx`](src/App.tsx). [`src/App.tsx`](src/App.tsx) connects static catalogs, calculation engines, data services, Three.js modules, and interface panels.

```mermaid
flowchart TD
  Main["Entrypoint (src/main.tsx)"] --> App["Orchestrator (src/App.tsx)"]
  App --> Types["Domain Types (src/types/photowalk.ts)"]
  App --> Data["Presets and Photo Catalogs (src/data/)"]
  Data --> GeoData["Bundled OSM JSON (public/data/)"]

  App --> Utils["Core Engines (src/utils/)"]
  Utils --> Solar["solar.ts and facadeLight.ts"]
  Utils --> GeoOptics["geo.ts, optics.ts, and routeTimeline.ts"]
  Utils --> ArSvUtil["arProjection.ts and googleStreetView.ts"]

  App --> Services["Data Services (src/services/)"]
  Services --> StreetSvc["jooChiatLoader.ts, osmTiles.ts, and streetLookup.ts"]
  Services --> ExtSvc["routing.ts, geocoding.ts, wikimediaPhotos.ts, and googleMaps.ts"]

  App --> UI["UI and Viewport Components (src/components/)"]
  UI --> HUD["TopBar, RouteSidebar, TelemetryPanel, and TimeWalkDock"]
  UI --> Scene["Scene3D, ViewfinderOverlay, and MobileWalkControls"]
  Scene --> ThreeHelpers["Three.js Subsystems (src/three/)"]
  UI --> AltViews["Map2DPanel, ArSunView, and GoogleStreetViewHud"]
  UI --> Modals["FacadePhotoModal and GoogleApiModal"]
```

---

## Modules and Functions

### Entrypoint, State, and Types

| Module | How It Works | Key Exports |
|---|---|---|
| [`src/main.tsx`](src/main.tsx) | This file imports MapLibre CSS and six stylesheets in cascade order (`tokens`, `base`, `layout`, `controls`, `viewfinder`, `modals`). It mounts `<App />` in React `StrictMode`. | React DOM entrypoint |
| [`src/App.tsx`](src/App.tsx) | This component holds active district state, walk schedules, stops, canyon options, and debounced OSRM legs. It runs `requestAnimationFrame` loops for walk playback (`18 s`) and solar timelapse (`78 min/s`). It calls `refreshStopStreet` for bearings, builds photo contexts (`openSpotPhotos`, `handleClickFacade`, `handlePreviewStopPhotos`, `handleJumpToPhotoSpot`), and runs shortcuts and GPX or JSON actions. | `App` |
| [`src/types/photowalk.ts`](src/types/photowalk.ts) | This file defines the shared TypeScript types and interfaces for components, services, and engines. | `ViewMode`, `DataSourceMode`, `AtmospherePreset`, `SensorFormat`, `AspectRatioKey`, `CompositionGuide`, `SolarPhase`, `CameraSettings`, `CanyonSettings`, `RouteStop`, `RoutedLeg`, `StopSchedule`, `WalkTimeline`, `PhotowalkDistrictId`, `PhotowalkPreset`, `SunWindowMark`, `SubjectLightingRelation`, `SunTelemetry`, `SunPathSample`, `GeocodingResult`, `TileLoadStatus`, `JooChiatLandmark` |

---

### Core Calculation Engines

#### [`src/utils/solar.ts`](src/utils/solar.ts)
This module wraps `suncalc` v2 (degrees, with azimuth clockwise from North) into local solar telemetry, light estimates, and Three.js light colors.

- `appSunFn(date, lat, lng)`: This `SunFn` adapter normalizes `suncalc` v2 solar azimuth and altitude to degrees from North.
- `localToUtcDate()`, `localMidnightToUtcDate()`, `utcDateToLocalMinutes()`, `parseDateParts()`, `shiftDateStr()`, `formatMinutesHHMM()`, and `parseHHMMToMinutes()`: These functions convert between local minutes and UTC timestamps.
- `getSunVectorEnu(azimuthDeg, altitudeDeg)`: This function converts sky azimuth and altitude to a Three.js ENU unit vector (`+X=East, +Y=Up, -Z=North`).
- `azimuthToCardinal(deg)`: This helper maps azimuth degrees to a 16-point compass code.
- `getSolarPhase(altitudeDeg)`: This function classifies solar altitude into 7 phases (`night`, `twilight`, `blue-hour`, `golden-hour`, `soft-light`, `daylight`, and `harsh-midday`).
- `computeColorTemperatureK(altitudeDeg, atmosphere)` and `computeEvEstimate(altitudeDeg, atmosphere)`: These functions calculate scene Kelvin color temperature (`2100K–9800K`) and exposure value.
- `computeShadowRatio(altitudeDeg)`: This function calculates `1 / tan(altitude)` up to `40`, or returns `null` near the horizon.
- `getSubjectLightingRelation(sunAzimuthDeg, sunAltitudeDeg, cameraHeadingDeg)`: This function calls `describeLight()` from [`src/utils/facadeLight.ts`](src/utils/facadeLight.ts).
- `getSunTelemetry(...)`: This function combines sun and moon positions, solar windows, Kelvin temperature, EV estimate, shadow ratio, and camera light text.
- `getDaySunPath(...)` and `getDailyLightGradientCss(sunTimes)`: These functions sample a 24-hour solar arc and produce the CSS linear gradient for the time scrubber.
- `getThreeSunAppearance(altitudeDeg, atmosphere)`: This function returns directional light color, light intensity, ambient fill, fog color, and sky tint.

#### [`src/utils/facadeLight.ts`](src/utils/facadeLight.ts)
This zero-dependency module models direct sunlight and opposite-row shadows inside a street canyon. File header comments include adapters for `suncalc` v1 (radians from South) and `suncalc` v2 (degrees from North). For a street axis in `[0, 180)°`, the module evaluates both wall normals (`axis + 90°` and `axis + 270°`) with `litDropM = (canyonWidthM / cosInc) * tan(altitude)`.

- `facadeLight(...)`: This function computes instantaneous `full`, `upper`, or `shade` states for both street walls. It returns shadow height, lit fraction, and the primary `litFacade`.
- `facadeWindows(...)`: This function scans 24 hours in `stepMinutes` steps (`5 min` default). It returns daily `wholeFacade` windows, `upperFloors` windows, and formatted summaries.
- `nearestStreet(lat, lng, roads, maxDistanceM = 35)`: This function finds the nearest named road segment in local meters and calculates its axis bearing in `[0, 180)°`.
- `describeLight(sunAzimuthDeg, sunAltitudeDeg, cameraHeadingDeg)`: This function returns altitude-aware light labels so high midday sun never reports `"long shadows"`.
- `generateStopLightSummary(facade, shadowRatio)`: This function builds a line that shows facade light state, shadow ratio, and which side puts sun behind you.
- `checkNoteLightMismatch(note, sunAltitudeDeg, arriveMinutes, solarNoonMinutes)`: This function checks stop notes for `"setting sun"`, `"sunrise"`, `"golden"`, or `"warm"` and warns if arrival light disagrees.
- `normalizeDeg360()`, `normalizeStreetBearing()`, `cardinal8()`, `formatTimeHHMM()`, and `facadeStateLabel()`: These helpers normalize angles and format labels.

#### [`src/utils/geo.ts`](src/utils/geo.ts)
This module performs geographic coordinate projections, geodesic measurements, slippy-tile math, and MVT polygon ring classification.

- `latLngToEnu(lat, lng, originLat, originLng)` and `enuToLatLng(x, z, originLat, originLng)`: These functions convert between WGS84 coordinates and local ENU meters within 5 cm over city spans.
- `haversineMeters()`, `bearingDeg()`, and `destinationLatLng()`: These functions calculate spherical distance, initial compass bearing, and target coordinates from bearing and distance.
- `latLngToTile(lat, lng, z)` and `tilePixelToLatLng(...)`: These functions map coordinates to Web Mercator XYZ tiles and decode MVT pixel coordinates.
- `ringSignedArea(ring)` and `classifyPolygonRings(rings)`: These functions classify clockwise MVT outer rings and counter-clockwise interior courtyard holes.
- `normalizeHeadingDeg()`, `normalizeSigned180()`, `estimateUtcOffsetMinutes()`, and `formatUtcOffset()`: These helpers normalize headings and format UTC offsets.

#### [`src/utils/optics.ts`](src/utils/optics.ts)
This module calculates horizontal, vertical, and diagonal FOV values and viewfinder dimensions for virtual lenses.

- `SENSOR_SPECS`: This constant stores sensor dimensions for `full-frame`, `aps-c`, `m43`, and `smartphone`.
- `ASPECT_RATIO_VALUES`: This constant defines camera crop ratios (`3:2`, `4:3`, `16:9`, `4:5`, and `1:1`).
- `FOCAL_PRESETS_MM`: This constant defines quick focal lengths from `14 mm` to `200 mm`.
- `computeOpticalFov(sensor, focalLengthMm, aspectRatio)`: This function crops the sensor area to the selected aspect ratio and calculates lens FOV angles and 35mm equivalent focal length.
- `computeViewfinderBox(containerWidth, containerHeight, aspectRatio, insets?)`: This function fits the EVF rectangle inside viewport safe margins.

#### [`src/utils/routeTimeline.ts`](src/utils/routeTimeline.ts)
This module builds route arrival schedules, samples progress along footpaths, and serializes walks to GPX and JSON.

- `buildWalkTimeline(...)`: This function sums leg distances and dwell times to compute each stop arrival time, departure time, solar phase, and sun angles.
- `sampleRouteAtProgress(...)` and `getStopProgress01(timeline, stopIndex)`: These functions interpolate route progress (`0` to `1`) along OSRM legs. They return current coordinates, walk heading, stop index, and solar time.
- `exportWalkToGpx()`, `exportWalkToJson()`, `parseWalkFromJson()`, and `presetToDefaultDate()`: These functions write GPX 1.1 XML, export and parse JSON plans, and format today date strings.

#### [`src/utils/arProjection.ts`](src/utils/arProjection.ts) and [`src/utils/googleStreetView.ts`](src/utils/googleStreetView.ts)
- [`src/utils/arProjection.ts`](src/utils/arProjection.ts): `projectAzAltToScreen()` projects sky azimuth and altitude into pixel coordinates for the camera. `drawArSolarOverlay()` draws the sky, grid lines, sun path, pins, stop tags, and sun orb on a 2D `<canvas>`.
- [`src/utils/googleStreetView.ts`](src/utils/googleStreetView.ts): `buildGoogleMapsPanoUrl()` builds a zero-key Google Maps Street View link. `buildStreetViewStaticUrl()` builds a Street View Static API image URL, and `fovDegToStreetViewZoom()` converts horizontal FOV to panorama zoom.

---

### Data Catalogs

| Module | How It Works | Key Exports |
|---|---|---|
| [`src/data/presets.ts`](src/data/presets.ts) | This catalog defines `8` Joo Chiat landmarks, `10` Chinatown landmarks, and `5` Singapore routes. Each route includes start time, street bearings, headings, focal lengths, and shot notes. | `JOO_CHIAT_LANDMARKS`, `CHINATOWN_LANDMARKS`, `SINGAPORE_LANDMARKS`, `PHOTOWALK_PRESETS` |
| [`src/data/landmarkPhotos.ts`](src/data/landmarkPhotos.ts) | This file maps all `18` landmarks (`LANDMARK_PHOTO_SPOTS`) to `44` Wikimedia Commons photos, 3D pin coordinates, pin heights, and camera vantages. `findNearestLandmarkPhotoSpot()` matches clicks within `55 m` to the closest curated spot. | `LANDMARK_PHOTO_SPOTS`, `findNearestLandmarkPhotoSpot`, `FacadePhotoItem`, `LandmarkPhotoSpot` |

---

### Data and External Services

| Module | How It Works | Key Exports |
|---|---|---|
| [`src/services/jooChiatLoader.ts`](src/services/jooChiatLoader.ts) | This service gets [`public/data/joo-chiat-district.json`](public/data/joo-chiat-district.json) and [`public/data/chinatown-district.json`](public/data/chinatown-district.json) and builds batched Three.js meshes. It generates hipped shophouse roofs, flat caps, roads, parks, and trees, tags walls with `userData.isFacadeWall`, and sets dusk lantern glow. | `JooChiatDistrictManager` (`ensureLoaded`, `setNightGlow`, `clear`), `JOO_CHIAT_BBOX`, `CHINATOWN_BBOX`, `isInsideJooChiatBbox`, `isInsideChinatownBbox`, `getBundledDistrictAt`, `getBundledNamedRoadsAt` |
| [`src/services/osmTiles.ts`](src/services/osmTiles.ts) | This manager gets OpenFreeMap `z14` MVT tiles with LRU cache eviction (`20` tiles max). It loads a `3×3` grid on desktop or `1` tile on mobile inside bundled districts. The manager skips bundled district shapes, builds terrain and courtyard buildings, and draws a fallback skyline offline. | `OsmCityTileManager` (`updateCenter`, `setNightGlow`, `resetOrigin`, `clearAll`), `getOpenFreeMapTileTemplate` |
| [`src/services/streetLookup.ts`](src/services/streetLookup.ts) | This service finds the closest street name and `[0, 180)°` axis bearing within `35 m` via `nearestStreet()`. It checks bundled district roads first, OpenFreeMap `z14` tiles second, and camera heading third. | `resolveStopStreet`, `ResolvedStopStreet` |
| [`src/services/routing.ts`](src/services/routing.ts) | This service requests pedestrian paths per stop leg from FOSSGIS OSRM (`routing.openstreetmap.de/routed-foot`) and caches GeoJSON coordinates in memory. If OSRM fails or limits requests, it returns straight Haversine segments. | `fetchPedestrianRouteLegs` |
| [`src/services/geocoding.ts`](src/services/geocoding.ts) | This service requests up to 6 location matches from OpenStreetMap Nominatim (`format=jsonv2`) and estimates local UTC offset from longitude. | `searchLocations` |
| [`src/services/wikimediaPhotos.ts`](src/services/wikimediaPhotos.ts) | This service requests raster photos within `40–500 m` (`160 m` default) from the Wikimedia Commons API and caches `8` results per cell. `parseCommonsGeosearchResponse()` strips HTML metadata, removes curated duplicates, and sorts by distance. | `fetchNearbyCommonsPhotos`, `parseCommonsGeosearchResponse` |
| [`src/services/googleMaps.ts`](src/services/googleMaps.ts) | This module stores optional Google Maps Platform API keys in browser `localStorage` and injects the Maps JS SDK script when `GoogleStreetViewHud` opens. | `getStoredGoogleApiKey`, `saveGoogleApiKey`, `loadGoogleMapsScript` |

---

### Three.js Subsystems

| Module | How It Works | Key Exports |
|---|---|---|
| [`src/three/facadeTextures.ts`](src/three/facadeTextures.ts) | This module paints and caches 512×512 Canvas albedo, roughness, and dusk emissive textures. It builds an 8×5 glass-mullion grid for modern towers and a 3-bay facade with wood shutters, five-foot-way arches, and lantern glow for heritage shophouses. | `getArchitecturalTextures`, `getShophouseTextures`, `ArchitecturalTextures` |
| [`src/three/sunDome.ts`](src/three/sunDome.ts) | This controller builds a `220 m` 3D sky sun path, sun orb, halo, and incident ray centered on the camera target. In Aerial mode, it also shows a `38 m` ground compass and a `62 m` green camera FOV cone. | `SunDomeController` (`update`, `dispose`) |
| [`src/three/google3dTiles.ts`](src/three/google3dTiles.ts) | This controller loads `3d-tiles-renderer` plugins (`GoogleCloudAuthPlugin`, `GLTFExtensionsPlugin` with Draco, and `ReorientationPlugin`) on demand. It aligns Google Photorealistic 3D Tiles into ENU space and enables mesh shadows. | `Google3DTilesController` (`enable`, `update`, `dispose`) |

---

### User Interface and Viewport Components

- [`src/components/Scene3D.tsx`](src/components/Scene3D.tsx): This component runs a render-on-demand WebGL loop with `Sky`, stars, and snapped shadow frustums. Street frustums span `±105 m`, and aerial frustums span `±420 m` (`1024px` mobile, `2048px` desktop). Users can drag to look, zoom, walk via WASD, click buildings, or enter stereoscopic VR and WebXR mode. In `photoPinsGroup`, it draws 3D emitter cones and ground rings. It projects `.scene-photo-ping` buttons with overlap removal and at most `1` `.is-holo` card on mobile or `2` on desktop.
- [`src/components/FacadePhotoModal.tsx`](src/components/FacadePhotoModal.tsx): This component draws a solid `#0e1117` photo card (`#facade-photo-card`). Desktop users can drag or expand the card, and mobile users see a bottom sheet. It combines curated and nearby Wikimedia photos and shows photo credits. Users can move the 3D camera via **Go to Vantage** or open Google Maps Street View.
- [`src/components/RouteSidebar.tsx`](src/components/RouteSidebar.tsx): This left drawer selects districts, presets, date, start time, timezone, walk speed, and sun sync. Each stop card shows street name, street bearing, `facadeWindows`, `facadeLight` state, and `generateStopLightSummary`. Cards also show `checkNoteLightMismatch` alerts, dwell buttons, photo buttons, pose save, reorder actions, and GPX or JSON actions.
- [`src/components/TelemetryPanel.tsx`](src/components/TelemetryPanel.tsx): This right **Light & Optics** drawer shows azimuth, altitude, Kelvin, EV, and shadow ratios. It includes sky atmosphere choices, solar window jumps, and an SVG compass with `describeLight()`. It holds **Street Canyon** sliders (`8–20 m` width, `6–20 m` height, live `H/W`). The **Virtual Camera** section sets lens focal length (`14–200mm`), sensors, crops, guides, EVF, sun arc, photo pins, and eye height.
- [`src/components/TimeWalkDock.tsx`](src/components/TimeWalkDock.tsx): This bottom dock pairs the route progress slider and stop markers with a 24-hour gradient solar slider. It includes sunrise, noon, and sunset ticks, walk and solar play buttons, date controls, and solstice or equinox buttons.
- [`src/components/TopBar.tsx`](src/components/TopBar.tsx): This top header holds drawer buttons, district buttons (`Joo Chiat` and `Chinatown`), and unified search. It also holds 5 view tabs, a **Walks** menu, and the layer button.
- [`src/components/Map2DPanel.tsx`](src/components/Map2DPanel.tsx): This MapLibre GL 2D panel uses OpenFreeMap dark tiles to draw routes, PhotoPills rays, and FOV wedges. It also draws landmarks, draggable stop markers, and **Drop Stop** points. On mobile screens, the app unmounts this panel when hidden to save GPU memory.
- [`src/components/ViewfinderOverlay.tsx`](src/components/ViewfinderOverlay.tsx): This EVF overlay draws dark aspect bars, corner brackets, and Thirds, Golden, or Level guides. It also shows a center pitch gauge, a compass tape, and an optical strip.
- [`src/components/ArSunView.tsx`](src/components/ArSunView.tsx): This AR view combines a rear `getUserMedia` video feed (or simulated sky) with `drawArSolarOverlay`. It reads `deviceorientationabsolute` or `webkitCompassHeading` compass data, GPS coordinates, and touch drag input.
- [`src/components/MobileWalkControls.tsx`](src/components/MobileWalkControls.tsx): On touch screens (`<= 920px`), this component draws a left thumbpad for continuous movement or quick 6 m step flicks. It also draws a right rail for `±10mm` zoom, `24/35/50/85mm` focal steps, and Split Map selection.
- [`src/components/GoogleApiModal.tsx`](src/components/GoogleApiModal.tsx): This modal switches between default `OSM 3D`, `Google Photorealistic 3D Tiles`, and `Google Street View + Sun Path HUD`, and saves an optional API key in browser `localStorage`.
- [`src/components/GoogleStreetViewHud.tsx`](src/components/GoogleStreetViewHud.tsx): This component embeds a Google `StreetViewPanorama` synced to walker position and look angles. It places a transparent `drawArSolarOverlay` canvas above the panorama and switches golden or blue-hour tint filters on or off.

---

### Stylesheets, Scripts, Tests, and Build Configuration

| File | How It Works |
|---|---|
| [`src/styles/tokens.css`](src/styles/tokens.css) | This file defines CSS variables for dark optical surfaces, gold, teal, blue, and coral accents, fonts, and corner radii. |
| [`src/styles/base.css`](src/styles/base.css) | This file sets global `box-sizing`, full-viewport `#root` rules, `.hud-scroll` bars, and `.hud-panel` glass styles. |
| [`src/styles/layout.css`](src/styles/layout.css) | This file defines `.app-shell` grid geometry, collapsible sidebars, bottom dock rules, Split Map transitions, and `@media (max-width: 920px)` mobile sheets. |
| [`src/styles/controls.css`](src/styles/controls.css) | This file styles stop cards, facade windows, `@keyframes holoSweep`, `.scene-photo-ping` hologram cards, compact pills, opaque `#facade-photo-card` surfaces, and mobile walk thumbpads. |
| [`src/styles/viewfinder.css`](src/styles/viewfinder.css) | This file styles `.evf-matte` aspect bars, corner brackets, the compass tape, and the bottom optical readout bar. |
| [`src/styles/modals.css`](src/styles/modals.css) | This file styles search menus, the **Walks** popover, AR controls, Street View banners, the Google API modal, and toast messages. |
| [`scripts/build-joo-chiat-data.mjs`](scripts/build-joo-chiat-data.mjs) | This Node script gets 4 Joo Chiat quadrants from OpenStreetMap API v0.6 and classifies shophouses, temples, and modern buildings. It assigns pastel colors and road names, then writes [`public/data/joo-chiat-district.json`](public/data/joo-chiat-district.json). |
| [`scripts/build-chinatown-data.mjs`](scripts/build-chinatown-data.mjs) | This Node script gets Chinatown OSM data and splits boxes if rate limits occur. It classifies buildings, extracts named roads and parks, and writes [`public/data/chinatown-district.json`](public/data/chinatown-district.json). |
| [`src/utils/__tests__/engines.test.ts`](src/utils/__tests__/engines.test.ts) | This Vitest suite runs 20 unit tests across solar, geo, optics, timeline, district JSON, Koon Seng facade windows (`23 Jan 2027`), and `nearestStreet()`. It also tests `describeLight()`, `checkNoteLightMismatch()`, Street View links, curated photos, and the Wikimedia geosearch parser. |
| [`vite.config.ts`](vite.config.ts) | This config sets `base` to `'/photowalkplanner/'` on build and `'/'` on dev, and binds port `5188`. |
| [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) | This GitHub Actions file installs dependencies, runs `npm test && npm run build`, and deploys `./dist` to GitHub Pages on each push to `main`. |

---

## How to Operate PhotoWalk Planner

### Desktop Procedures

1. Open PhotoWalk Planner in a desktop browser.
2. Click `Joo Chiat` or `Chinatown` in the top bar to switch districts.
3. Click a walk stop card in the left drawer to move the camera to that vantage point.
4. Press `1` through `5` to select `3D Street`, `3D Aerial`, `Split Map`, `AR Sun`, or `VR 360°`.
5. Drag across the 3D scene to look around in `3D Street` mode, or to orbit in `3D Aerial` mode.
6. Scroll the mouse wheel to change lens focal length between `14 mm` and `200 mm`.
7. Press the arrow keys or WASD keys to walk in `3D Street` or `VR 360°` mode.
8. Double-click the ground in `3D Street` mode to step toward that point.
9. Click any hologram photo screen or building facade to open `#facade-photo-card` and see real photos.
10. Press `[` or `]` to jump to the previous or next walk stop.
11. Press `V` to turn the Virtual Camera EVF overlay on or off.
12. Press `Space` to start or pause the 24-hour solar timelapse.

### Mobile and Android Touch Procedures

1. Drag the left **WALK** thumbpad in any direction to walk at street level.
2. Flick the left **WALK** thumbpad quickly to step `6 m` in that direction.
3. Drag with 1 finger on the 3D scene to look around.
4. Pinch with 2 fingers on the 3D scene to zoom lens focal length.
5. Double-tap the ground to step forward in `3D Street` mode.
6. Tap any hologram preview card or building facade to open `#facade-photo-card`.
7. Tap `+` or `-` on the right action rail to change focal length.
8. Tap the center focal button on the right rail to cycle `24`, `35`, `50`, and `85 mm`.
9. Tap the map button on the right rail to open `Split Map`.

---

## How to Install, Test, and Refresh Data

1. Install project dependencies from the repository root:

```bash
npm install
```

2. If you want to start the local Vite server on port `5188`, run:

```bash
npm run dev
```

3. Run the 20 unit tests, `oxlint`, and production build checks:

```bash
npm test
npm run lint
npm run build
```

4. If you want to test the production bundle locally on port `5188`, run:

```bash
npm run preview
```

5. If you want to refresh the bundled OpenStreetMap district files from OpenStreetMap API v0.6, run:

```bash
node scripts/build-joo-chiat-data.mjs
node scripts/build-chinatown-data.mjs
```

> **NOTE:** Every push to the `main` branch triggers [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) and updates the live GitHub Pages site automatically.
