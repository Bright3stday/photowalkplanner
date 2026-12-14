# PhotoWalk Planner

A 3D/VR/AR photowalk scouting, street-canyon natural-light simulation, holographic facade photo previewing, and virtual camera framing web application built with React 19, TypeScript, Three.js, MapLibre GL, and `suncalc` v2.

**Live App:** https://bright3stday.github.io/photowalkplanner/

---

## Key Features

- **Bundled Singapore Heritage 3D Districts + Global OSM 3D:**
  - **Joo Chiat & Katong** ([`public/data/joo-chiat-district.json`](public/data/joo-chiat-district.json)): `2,965` OSM buildings (`2,715` shophouses, `240` modern, `10` temples), `1,264` roads (`668` named), and `25` parks rendered with procedural Peranakan five-foot-way arches, louvered French shutters, terracotta hipped roofs, and dusk lantern glow.
  - **Chinatown** ([`public/data/chinatown-district.json`](public/data/chinatown-district.json)): `1,900` OSM buildings (`1,624` shophouses, `266` modern, `10` temples), `1,715` roads (`790` named), and `32` parks covering People's Park Complex, Pagoda St, Temple & Smith St, Sri Mariamman Temple, Masjid Jamae, Club St, Ann Siang Hill, Buddha Tooth Relic Temple, and Thian Hock Keng.
  - **Global Horizon & Layer Switching:** Streams OpenFreeMap `z14` vector tiles for outer skyline context and any location searched worldwide, with optional Google Photorealistic 3D Tiles and Google Street View + Sun Path HUD.
- **5 Curated Singapore PhotoWalks & 18 Landmarks:**
  - *Joo Chiat & Katong (3 walks, 8 landmarks):* **Koon Seng & Joo Chiat Golden Hour** (`17:55`, 5 stops), **Joo Chiat Morning Light & Alleyways** (`07:25`, 4 stops), and **Katong Dusk & Blue Hour Glow** (`18:25`, 4 stops).
  - *Chinatown (2 walks, 10 landmarks):* **Chinatown Heritage & Key Spots** (`17:55`, 6 stops) and **Chinatown Dawn Markets & Telok Ayer** (`07:25`, 5 stops).
- **Street-Canyon Facade Light Engine:** Framework-free solar canyon model computing `whole facade lit`, `upper floors lit`, or `in shade` windows across both sides of a street, auto-resolving street axis bearings (`<= 35 m`) via `nearestStreet()`, altitude-aware light descriptions, live standing-position summaries, and stop-note mismatch warnings.
- **Floating 3D Holographic Photo Waypoints & Facade Photo Viewer:** `18` curated photo spots (`44` curated Wikimedia Commons photos) anchored directly onto landmark facades as floating `.is-holo` hologram screens with progressive LOD and overlap culling, click-on-building raycast inspection, live Wikimedia Commons nearby geosearch (`160 m`), and zero-API-key Google Maps Street View links.
- **PhotoPills Solar & Natural Light Simulator:** Exact `suncalc` v2 azimuth/elevation, 24-hour gradient light-band scrubber, shadow ratios, Kelvin color temperature, EV estimates, sky atmosphere presets (`Clear`, `Hazy`, `Cloudy`, `Overcast`), and calibrated directional street shadows (`±105 m` street / `±420 m` aerial frustum).
- **Time-Synced Routing, Virtual Camera EVF, 2D Map, AR Sun & VR 360°:** FOSSGIS OSRM pedestrian routing, `14–200mm` optical framing across Full Frame / APS-C / M4/3 / Smartphone formats, persistent 2D MapLibre PhotoPills compass, live camera/compass AR Sun Finder, stereoscopic VR 360° + WebXR headset mode, mobile virtual walk thumbpad, and GPX/JSON import/export.

---

## Architecture & Data Flow

```mermaid
flowchart TD
  Main["Entrypoint (src/main.tsx + src/styles/)"] --> App["Orchestrator (src/App.tsx)"]
  App --> Types["Domain Types (src/types/photowalk.ts)"]
  App --> Data["Presets & Photo Catalogs (src/data/)"]
  Data --> GeoData["Bundled OSM JSON (public/data/)"]

  App --> Utils["Core Engines (src/utils/)"]
  Utils --> Solar["solar.ts + facadeLight.ts"]
  Utils --> GeoOptics["geo.ts + optics.ts + routeTimeline.ts"]
  Utils --> ArSvUtil["arProjection.ts + googleStreetView.ts"]

  App --> Services["Data & API Services (src/services/)"]
  Services --> StreetSvc["jooChiatLoader.ts + osmTiles.ts + streetLookup.ts"]
  Services --> ExtSvc["routing.ts + geocoding.ts + wikimediaPhotos.ts + googleMaps.ts"]

  App --> UI["UI & Viewport Components (src/components/)"]
  UI --> HUD["TopBar + RouteSidebar + TelemetryPanel + TimeWalkDock"]
  UI --> Scene["Scene3D + ViewfinderOverlay + MobileWalkControls"]
  Scene --> ThreeHelpers["Three.js Subsystems (src/three/)"]
  UI --> AltViews["Map2DPanel + ArSunView + GoogleStreetViewHud"]
  UI --> Modals["FacadePhotoModal + GoogleApiModal"]
```

---

## Module-by-Module Guide & Function Reference

### 1. Entrypoint, Orchestration & Types

| Module | How It Works | Key Exports |
|---|---|---|
| [`src/main.tsx`](src/main.tsx) | Imports `maplibre-gl` CSS and all six layered stylesheets in cascade order (`tokens` → `base` → `layout` → `controls` → `viewfinder` → `modals`), then mounts `<App />` in React `StrictMode`. | React DOM entrypoint |
| [`src/App.tsx`](src/App.tsx) | Central state coordinator holding active district/preset, walk schedule (`dateStr`, `startMinutes`, `minutesOfDay`, `utcOffsetMinutes`, `walkingSpeedKmh`, `canyonSettings`), stops, debounced FOSSGIS OSRM legs, `requestAnimationFrame` loops for route walkthrough playback (`~18 s`) and 24-hour solar timelapse (`78 min/s`), keyboard shortcuts, responsive mobile (`<= 920px`) drawer state, street resolution (`refreshStopStreet`), facade/stop photo handlers (`openSpotPhotos`, `handleClickFacade`, `handlePreviewStopPhotos`, `handleJumpToPhotoSpot`), and GPX/JSON I/O. | `App` (default + named) |
| [`src/types/photowalk.ts`](src/types/photowalk.ts) | Defines shared union types and interfaces connecting components, services, and calculation engines. | `ViewMode`, `DataSourceMode`, `AtmospherePreset`, `SensorFormat`, `AspectRatioKey`, `CompositionGuide`, `SolarPhase`, `CameraSettings`, `CanyonSettings`, `RouteStop`, `RoutedLeg`, `StopSchedule`, `WalkTimeline`, `PhotowalkDistrictId`, `PhotowalkPreset`, `SunWindowMark`, `SubjectLightingRelation`, `SunTelemetry`, `SunPathSample`, `GeocodingResult`, `TileLoadStatus`, `JooChiatLandmark` |

---

### 2. Core Calculation Engines (`src/utils/`)

#### [`src/utils/solar.ts`](src/utils/solar.ts)
Wraps `suncalc` v2 (whose angles are already in degrees with azimuth clockwise from North) into local-timezone solar/lunar ephemeris calculations, photometric estimates, and Three.js directional lighting parameters.

- **Sun Adapter & Date/Time Conversions:** `appSunFn` (`SunFn` adapter normalizing `suncalc` v2 azimuth), `localToUtcDate`, `localMidnightToUtcDate`, `utcDateToLocalMinutes`, `parseDateParts`, `shiftDateStr`, `formatMinutesHHMM`, `parseHHMMToMinutes`.
- **Vector & Photographic Telemetry:**
  - `getSunVectorEnu(azimuthDeg, altitudeDeg)` — converts azimuth/altitude to Three.js ENU unit vector (`+X=East, +Y=Up, -Z=North`).
  - `azimuthToCardinal(deg)` — 16-point compass label (`N`, `NNE`, `NE`, …).
  - `getSolarPhase(altitudeDeg)` — maps altitude into 7 phases (`night`, `twilight`, `blue-hour`, `golden-hour`, `soft-light`, `daylight`, `harsh-midday`).
  - `computeColorTemperatureK(altitudeDeg, atmosphere)` & `computeEvEstimate(altitudeDeg, atmosphere)` — compute Kelvin color temperature (`2100K–9800K`) and scene EV.
  - `computeShadowRatio(altitudeDeg)` — returns `1 / tan(altitude)` shadow multiplier (capped at `40`, or `null` near/below horizon).
  - `getSubjectLightingRelation(sunAzimuthDeg, sunAltitudeDeg, cameraHeadingDeg)` — delegates to `describeLight()` from `facadeLight.ts`.
  - `getSunTelemetry(...)` — aggregates sun/moon angles, sunrise/sunset/solar noon/golden/blue-hour window marks, Kelvin, EV, shadow ratio, and lighting description.
  - `getDaySunPath(...)`, `getDailyLightGradientCss(sunTimes)` — samples a 24-hour sun arc and renders the scrubber's CSS linear gradient.
  - `getThreeSunAppearance(altitudeDeg, atmosphere)` — outputs directional sun hex color, light intensity, ambient fill, fog color, and sky tint.

#### [`src/utils/facadeLight.ts`](src/utils/facadeLight.ts)
Framework-free, zero-dependency street-canyon solar engine (documented with reference adapters for both `suncalc` v1 radians-from-South and `suncalc` v2 degrees-from-North). Given an undirected street axis bearing (`[0, 180)°`), it evaluates both opposing building sides (`normalA = axis + 90°`, `normalB = axis + 270°`): for a canyon of width `canyonWidthM` and opposite row height `oppositeHeightM`, direct sunlight reaches distance `litDropM = (canyonWidthM / cosInc) * tan(altitude)` below the opposite parapet, yielding `'full'` (`shadowHeightM <= 0`), `'upper'` (partial shadow on lower floors), or `'shade'`.

- `facadeLight(date, lat, lng, streetBearingDeg, sunFn, opts?)` — evaluates instantaneous state, incidence angle, shadow height, lit fraction, and primary `litFacade` for both sides.
- `facadeWindows(localMidnightUtc, lat, lng, streetBearingDeg, sunFn, opts?)` — scans 24 hours in `stepMinutes` increments (default `5 min`) to produce contiguous `wholeFacade` and `upperFloors` `TimeWindow` ranges and formatted summaries (`"SE-facing (NW side): whole facade 09:45–15:15 · upper floors only 07:20–09:45"`).
- `nearestStreet(lat, lng, roads, maxDistanceM = 35)` — finds the closest named road segment in local meters and computes its normalized street bearing (`[0, 180)°`).
- `describeLight(sunAzimuthDeg, sunAltitudeDeg, cameraHeadingDeg)` — generates altitude-aware front/side/3/4/rim/backlit photography descriptions (e.g., never mentions `"long shadows"` at steep midday solar altitudes).
- `generateStopLightSummary(facade, shadowRatio)` — produces the read-only per-stop summary showing lit facade state, shadow ratio, and which street side to stand on to keep the sun behind the camera.
- `checkNoteLightMismatch(note, sunAltitudeDeg, arriveMinutes, solarNoonMinutes)` — flags free-text stop notes containing `"setting sun"`, `"sunrise"`, `"golden"`, or `"warm"` when arrival time contradicts the light window.
- Helpers: `normalizeDeg360`, `normalizeStreetBearing`, `cardinal8`, `formatTimeHHMM`, `facadeStateLabel`.

#### [`src/utils/geo.ts`](src/utils/geo.ts)
Geodesy, Three.js local flat-earth ENU transforms (`+X=East, +Y=Up, -Z=North`), slippy-tile math, and Mapbox Vector Tile polygon topology utilities.

- `latLngToEnu` / `enuToLatLng` — tangent-plane projection between WGS84 and ENU meters (round-trips within 5 cm over city scales).
- `haversineMeters`, `bearingDeg`, `destinationLatLng` — spherical distance, initial compass bearing, and forward destination solver.
- `latLngToTile`, `tilePixelToLatLng` — Web Mercator XYZ tile coordinate lookup and MVT extent decoding.
- `ringSignedArea`, `classifyPolygonRings` — MVT winding-order classifier grouping clockwise outer rings with counter-clockwise courtyard hole rings.
- `normalizeHeadingDeg`, `normalizeSigned180`, `estimateUtcOffsetMinutes`, `formatUtcOffset`.

#### [`src/utils/optics.ts`](src/utils/optics.ts)
Optical sensor/lens math driving both Three.js vertical FOV (`camera.fov`) and the EVF overlay.

- Constants: `SENSOR_SPECS` (`full-frame` `36×24mm`, `aps-c` `23.5×15.6mm` `1.53×`, `m43` `17.3×13.0mm` `2.0×`, `smartphone` equivalent), `ASPECT_RATIO_VALUES` (`3:2`, `4:3`, `16:9`, `4:5`, `1:1`), `FOCAL_PRESETS_MM` (`14, 24, 28, 35, 50, 85, 135, 200`).
- `computeOpticalFov(sensor, focalLengthMm, aspectRatio)` — crops active sensor dimensions to target aspect ratio and returns horizontal/vertical/diagonal FOV plus 35mm-equivalent focal length.
- `computeViewfinderBox(containerWidth, containerHeight, aspectRatio, insets?)` — inscribes the frosted matte EVF frame inside viewport safe insets.

#### [`src/utils/routeTimeline.ts`](src/utils/routeTimeline.ts)
Computes monotonic stop arrival/departure schedules and serializes walks for field GPS and browser re-import.

- `buildWalkTimeline(...)` — accumulates stop-to-stop distances (OSRM leg distance or Haversine fallback), walk durations at `walkingSpeedKmh`, dwell times, and arrival solar phase/angles.
- `sampleRouteAtProgress(...)` & `getStopProgress01(timeline, stopIndex)` — maps scrubber progress `[0, 1]` along leg polylines to interpolated `(lat, lng)`, walking heading, active stop index, and synchronized solar time.
- `exportWalkToGpx`, `exportWalkToJson`, `parseWalkFromJson`, `presetToDefaultDate` — GPX 1.1 exporter (`<wpt>` + `<trkseg>`), JSON plan round-trip serializer, and local `YYYY-MM-DD` helper.

#### [`src/utils/arProjection.ts`](src/utils/arProjection.ts) & [`src/utils/googleStreetView.ts`](src/utils/googleStreetView.ts)
- [`src/utils/arProjection.ts`](src/utils/arProjection.ts): `projectAzAltToScreen` rotates ENU sky vectors into camera yaw/pitch NDC space; `drawArSolarOverlay` renders the optional simulated sky horizon, `+15°`–`+60°` elevation grid, cardinal markers, daily sun path curve, hourly markers, sunrise/sunset pins, route stop tags, and live sun orb onto a 2D `<canvas>` for both `ArSunView` and `GoogleStreetViewHud`.
- [`src/utils/googleStreetView.ts`](src/utils/googleStreetView.ts): `buildGoogleMapsPanoUrl` (zero-API-key Google Maps Street View link with heading/pitch/FOV), `buildStreetViewStaticUrl` (Street View Static API URL builder), and `fovDegToStreetViewZoom`.

---

### 3. Data Catalogs (`src/data/`)

| Module | How It Works | Key Exports |
|---|---|---|
| [`src/data/presets.ts`](src/data/presets.ts) | Defines curated heritage landmarks and ready-to-scout photowalk routes for Singapore's Joo Chiat & Chinatown districts with default start times, street names, `streetBearingDeg`, camera poses, focal lengths, and shot notes. | `JOO_CHIAT_LANDMARKS` (`8`), `CHINATOWN_LANDMARKS` (`10`), `SINGAPORE_LANDMARKS` (`18`), `PHOTOWALK_PRESETS` (`5` walks) |
| [`src/data/landmarkPhotos.ts`](src/data/landmarkPhotos.ts) | Maps each of the `18` curated landmarks (`LANDMARK_PHOTO_SPOTS`, `44` curated photos total) to 3D facade pin coordinates (`pinLat`, `pinLng`, `pinHeightM`), recommended standing camera poses (`viewLat`, `viewLng`, `headingDeg`, `pitchDeg`, `focalLengthMm`), and attributed Wikimedia Commons imagery. Includes `findNearestLandmarkPhotoSpot(lat, lng, maxDistanceM = 55)` for click-on-building and stop photo matching. | `LANDMARK_PHOTO_SPOTS`, `findNearestLandmarkPhotoSpot`, `FacadePhotoItem`, `LandmarkPhotoSpot` |

---

### 4. Services & External Data Streamers (`src/services/`)

| Module | How It Works | Key Exports |
|---|---|---|
| [`src/services/jooChiatLoader.ts`](src/services/jooChiatLoader.ts) | Fetches and caches [`public/data/joo-chiat-district.json`](public/data/joo-chiat-district.json) and [`public/data/chinatown-district.json`](public/data/chinatown-district.json) under `BASE_URL/data/`, merging footprints into batched Three.js `BufferGeometry` meshes: pitched hipped terracotta roofs for 4-corner shophouses, earcut roof caps, road/five-foot-way ribbons, parks, and instanced boulevard/park trees. Tags wall meshes with `userData.isFacadeWall = true` for click raycasting and adjusts night window/lantern emissive intensity. | `JooChiatDistrictManager` (`ensureLoaded`, `setNightGlow`, `clear`), `JOO_CHIAT_BBOX`, `CHINATOWN_BBOX`, `isInsideJooChiatBbox`, `isInsideChinatownBbox`, `getBundledDistrictAt`, `getBundledNamedRoadsAt` |
| [`src/services/osmTiles.ts`](src/services/osmTiles.ts) | Queries OpenFreeMap TileJSON (`tiles.openfreemap.org/planet`) and streams `z14` MVT protobuf tiles (`@mapbox/vector-tile` + `pbf`) across a `3×3` desktop grid (or single compact tile inside mobile bundled districts) with LRU eviction (`MAX_CACHED_TILES = 20`). Skips footprints inside bundled district bboxes so heritage geometry never doubles, extrudes courtyards via `classifyPolygonRings` + `earcut`, and builds an offline procedural skyline fallback if network fetches fail. | `OsmCityTileManager` (`updateCenter`, `setNightGlow`, `resetOrigin`, `clearAll`), `getOpenFreeMapTileTemplate` |
| [`src/services/streetLookup.ts`](src/services/streetLookup.ts) | Resolves a route stop's nearest street name and `[0, 180)°` street axis bearing (`<= 35 m`) in three fallback tiers: (1) bundled heritage district road geometries, (2) cached OpenFreeMap `z14` `transportation_name`/`transportation` vector tiles, and (3) normalized camera heading fallback. | `resolveStopStreet`, `ResolvedStopStreet` |
| [`src/services/routing.ts`](src/services/routing.ts) | Fetches real pedestrian footpath legs per stop pair from FOSSGIS OSRM (`routing.openstreetmap.de/routed-foot`), caches GeoJSON geometries in memory by rounded stop coordinates, and falls back smoothly to straight-line Haversine segments when offline or rate-limited. | `fetchPedestrianRouteLegs` |
| [`src/services/geocoding.ts`](src/services/geocoding.ts) | Queries OpenStreetMap Nominatim (`format=jsonv2`, limit `6`) for arbitrary global places and estimates local UTC timezone offset from longitude. | `searchLocations` |
| [`src/services/wikimediaPhotos.ts`](src/services/wikimediaPhotos.ts) | Queries Wikimedia Commons CORS API (`action=query&generator=geosearch`, clamped `40–500 m`, default `160 m`) for nearby geotagged photography, strips HTML metadata tags, filters to raster formats (`.jpg`, `.jpeg`, `.png`, `.webp`), deduplicates against curated URLs, sorts by distance, and caches up to 8 photos per grid cell. | `fetchNearbyCommonsPhotos`, `parseCommonsGeosearchResponse` |
| [`src/services/googleMaps.ts`](src/services/googleMaps.ts) | Stores optional user-supplied Google Maps Platform API keys exclusively in `localStorage` and lazily injects the Maps JS SDK script when Street View HUD is active. | `getStoredGoogleApiKey`, `saveGoogleApiKey`, `loadGoogleMapsScript` |

---

### 5. Three.js Subsystems (`src/three/`)

| Module | How It Works | Key Exports |
|---|---|---|
| [`src/three/facadeTextures.ts`](src/three/facadeTextures.ts) | Procedurally paints and caches reusable 512×512 HTML5 Canvas textures (albedo, roughness, night emissive): a modern 8×5 glass-mullion grid (repeating every 16 m with glossy glass roughness) and a 3-bay Peranakan/Chinatown shophouse texture (upper louvered shutters + fanlight transoms, mid spandrel frieze, recessed five-foot-way arches, timber doors, and warm dusk hanging lantern glow). | `getArchitecturalTextures`, `getShophouseTextures`, `ArchitecturalTextures` |
| [`src/three/sunDome.ts`](src/three/sunDome.ts) | Renders the Three.js PhotoPills 3D Sun Dome centered on the camera focus: a `220 m` sky sun-path arc colored by phase, sun orb + billboard halo + dashed incident ray, a `38 m` aerial ground compass with cardinal sprites and live azimuth/sunrise/sunset/shadow rays, plus a `62 m` horizontal/volumetric camera FOV cone in Aerial view. | `SunDomeController` (`update`, `dispose`) |
| [`src/three/google3dTiles.ts`](src/three/google3dTiles.ts) | Lazily imports `3d-tiles-renderer`, `GoogleCloudAuthPlugin`, `GLTFExtensionsPlugin` (with Draco decoder), and `ReorientationPlugin` to align Google Photorealistic 3D Tiles into the ENU coordinate system and enable shadow casting/receiving on streamed meshes. | `Google3DTilesController` (`enable`, `update`, `dispose`) |

---

### 6. UI & Viewport Components (`src/components/`)

- [`src/components/Scene3D.tsx`](src/components/Scene3D.tsx): Primary WebGL viewport powered by Three.js render-on-demand loop:
  - Atmospheric physical `Sky` + starfield, hemisphere fill, moonlight fill, and snapped directional sun shadow rig (`±105 m` street / `±420 m` aerial frustum, `1024px` mobile / `2048px` desktop PCF shadow maps).
  - First-person look, two-finger pinch focal zoom, scroll-wheel focal zoom, WASD/arrow & virtual-thumbpad movement, and double-click/double-tap ground stepping (`Street` / `VR`), plus damped `OrbitControls` (`Aerial`).
  - Raycasted click picking on route stop beacons and building facades (`userData.isFacadeWall`), dual-width route ribbons, and side-by-side stereoscopic `VR 360°` / WebXR `immersive-vr` presentation.
  - **3D Holographic Photo Waypoints:** Combines 3D cyan/gold emitter cones (`THREE.ConeGeometry`) and double ground rings (`photoPinsGroup`) with screen-projected DOM buttons (`.scene-photo-ping`) using progressive LOD — promoting selected or nearby spots (up to `1` on mobile / `2` on desktop within `145 m` street or `380 m` aerial and `sy >= 218/228`) to full `.is-holo` preview screens (`"REAL VIEW"`, `"Tap to open ↗"`, angle dots, tapered projection beam with clamped `--beam-offset`), downgrading farther markers to compact pills or dots, and culling overlapping rectangles.
- [`src/components/FacadePhotoModal.tsx`](src/components/FacadePhotoModal.tsx): Floating opaque (`#0e1117`) gallery card (draggable & expandable on desktop; bottom sheet on mobile) combining curated landmark photos and live Wikimedia Commons nearby results with thumbnail carousel, attribution, *"Go to Vantage"* camera jump, and *"Street View"* link.
- [`src/components/RouteSidebar.tsx`](src/components/RouteSidebar.tsx): Left itinerary drawer with neighborhood switcher, route selector, schedule inputs (date, start time, timezone, walking speed, sun sync), interactive stop cards (street name & axis bearing, daily `facadeWindows` + arrival `facadeLight` highlight, `generateStopLightSummary`, `checkNoteLightMismatch` warnings, dwell stepper, photo preview, save-framing, reorder/delete), and GPX/JSON import/export.
- [`src/components/TelemetryPanel.tsx`](src/components/TelemetryPanel.tsx): Right *Light & Optics* drawer displaying solar azimuth/altitude/Kelvin/EV, 10 m building shadow cast multiplier, Sun-vs-Camera compass with `describeLight()`, sky atmosphere chips, clickable solar window jumps, *Street Canyon* sliders (`8–20 m` width, `6–20 m` opposite height, live `H/W`), and *Virtual Camera* controls (EVF/sun-arc/photo-pin switches, sensor format, `14–200mm` focal length, aspect ratio, composition guide, eye height).
- [`src/components/TimeWalkDock.tsx`](src/components/TimeWalkDock.tsx): Bottom simulation dock combining route progress playback/scrubber (with stop markers) and the 24-hour gradient light-band scrubber (with sunrise, solar noon, and sunset ticks), solar timelapse toggle, date stepper, and solstice/equinox quick buttons.
- [`src/components/TopBar.tsx`](src/components/TopBar.tsx): Header bar housing drawer toggles, Joo Chiat / Chinatown selector, landmark + Nominatim global search, 5-mode view switcher (`3D Street`, `3D Aerial`, `Split Map`, `AR Sun`, `VR 360°`), *Walks* & *Quick-Jump Hotspots* popover, and layer source trigger.
- [`src/components/Map2DPanel.tsx`](src/components/Map2DPanel.tsx): Persistent MapLibre GL 2D panel (PiP corner or Split Map; unmounted when hidden on mobile) over OpenFreeMap dark vector tiles rendering the walking route, PhotoPills sun/sunrise/sunset/shadow rays, live camera FOV wedge, clickable district landmarks, draggable numbered stop markers, and *Drop Stop* click placement.
- [`src/components/ViewfinderOverlay.tsx`](src/components/ViewfinderOverlay.tsx): Inscribed aspect-ratio EVF overlay with corner brackets, Rule of Thirds / Golden / Level guides, center horizon pitch indicator, scrolling top compass tape + sun diamond, and optical readout strip.
- [`src/components/ArSunView.tsx`](src/components/ArSunView.tsx): Live rear `getUserMedia` camera or simulated sky AR stage with `deviceorientationabsolute` / iOS `webkitCompassHeading` compass lock, GPS positioning, drag aiming, and `drawArSolarOverlay`.
- [`src/components/MobileWalkControls.tsx`](src/components/MobileWalkControls.tsx): Touch-only (`<= 920px`) left virtual thumbpad (continuous walk vector or quick flick to step `6 m`) and right action rail (`±10mm` focal zoom, `24/35/50/85mm` cycle, Split Map toggle).
- [`src/components/GoogleApiModal.tsx`](src/components/GoogleApiModal.tsx): Layer selector modal for switching between default `OSM 3D`, `Google Photorealistic 3D Tiles`, and `Google Street View + Sun Path HUD`, backed by an optional key saved in `localStorage`.
- [`src/components/GoogleStreetViewHud.tsx`](src/components/GoogleStreetViewHud.tsx): Synced 360° `StreetViewPanorama` overlaid with the transparent `drawArSolarOverlay` canvas and toggleable golden/blue-hour color grading.

---

### 7. Stylesheets, Data Scripts, Tests & Build Config

| File | Purpose |
|---|---|
| [`src/styles/tokens.css`](src/styles/tokens.css) | CSS custom properties for dark optical palette, semantic colors (`--accent-gold`, `--accent-teal`, `--accent-blue`, `--accent-coral`), glass surfaces, font stacks, and corner radii. |
| [`src/styles/base.css`](src/styles/base.css) | Global box-sizing, full-bleed `#root` viewport, scrollbar styling (`.hud-scroll`), and `.hud-panel` surface chrome. |
| [`src/styles/layout.css`](src/styles/layout.css) | `.app-shell` grid/panel layout, TopBar placement, floating collapsible sidebars, bottom TimeWalkDock, Split Map transitions, and `@media (max-width: 920px)` mobile drawer sheets & short-landscape adjustments. |
| [`src/styles/controls.css`](src/styles/controls.css) | UI controls, stop & facade cards, `@keyframes holoSweep`, `.scene-photo-ping` holographic screens & compact pills, opaque `#facade-photo-card` overrides, and mobile walk thumbpad / rail styles. |
| [`src/styles/viewfinder.css`](src/styles/viewfinder.css) | Optical EVF letterboxing matte (`.evf-matte`), framing box corners, compass tape, and bottom optical telemetry strip. |
| [`src/styles/modals.css`](src/styles/modals.css) | Dropdown menus, presets popover, AR Sun controls, Street View HUD banner, Google API modal, and toast notification banner. |
| [`scripts/build-joo-chiat-data.mjs`](scripts/build-joo-chiat-data.mjs) | Fetches OpenStreetMap API v0.6 across 4 Joo Chiat quadrants, parses building heights/levels, assigns Peranakan pastel palettes & terracotta roofs to heritage street shophouses, extracts named roads/footways/parks, and writes [`public/data/joo-chiat-district.json`](public/data/joo-chiat-district.json). |
| [`scripts/build-chinatown-data.mjs`](scripts/build-chinatown-data.mjs) | Fetches Chinatown OSM data with recursive tile subdivision on `400`/`429`/`5xx` API responses, applies heritage shophouse & temple classification rules, extracts named roads/parks, and writes [`public/data/chinatown-district.json`](public/data/chinatown-district.json). |
| [`src/utils/__tests__/engines.test.ts`](src/utils/__tests__/engines.test.ts) | 20 Vitest unit tests covering ENU projection round-trip accuracy, MVT ring classification, Joo Chiat solar ephemeris, 35mm optical FOV, bundled district dataset counts, Koon Seng Rd (`54°`, `23 Jan 2027` UTC+8) facade windows & `18:49` shade check, `nearestStreet()` (`<= 35 m`), altitude-aware `describeLight()`, `checkNoteLightMismatch()`, Street View URL helpers, curated photo spot integrity, and Wikimedia geosearch parsing. |
| [`vite.config.ts`](vite.config.ts) | Sets `base: '/photowalkplanner/'` on `build`, `'/'` on `dev`, and binds dev/preview servers to port `5188` (`host: true`, `allowedHosts: true`). |
| [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) | Runs `npm ci`, `npm test && npm run build`, uploads `./dist`, and deploys to GitHub Pages on pushes to `main`. |

---

## Controls & Keyboard Shortcuts

### Desktop
- `1`–`5`: Switch view modes (`3D Street`, `3D Aerial`, `Split Map`, `AR Sun`, `VR 360°`)
- `Space`: Play / pause 24-hour solar timelapse
- `V`: Toggle Virtual Camera EVF overlay
- `[` / `]`: Jump to previous / next photowalk stop
- `W` / `A` / `S` / `D` or Arrow keys: Walk in `3D Street` / `VR 360°` mode
- **Mouse drag / scroll / double-click:** Drag to look (or orbit in `3D Aerial`), scroll wheel to adjust focal length (`14–200mm`), double-click ground to step toward a spot, click holographic waypoint screens or building facades to open real reference photos.

### Mobile & Android Touch
- **Left Walk Thumbpad:** Drag continuously to walk along street level, or flick quickly to step `6 m`.
- **Viewport Gestures:** 1-finger drag to look around, 2-finger pinch to zoom focal length, double-tap ground to step forward, tap holographic photo previews or buildings to open `#facade-photo-card`.
- **Right Quick Rail:** Step focal length (`±10mm`), cycle `24 / 35 / 50 / 85mm`, or toggle Split Map.

---

## Development, Data Refresh & Deployment

```bash
npm install
npm run dev      # Start Vite development server (port 5188)
npm test         # Run Vitest unit tests (20 tests)
npm run lint     # Run oxlint across src/
npm run build    # TypeScript check (tsc -b) + production bundle -> dist/
npm run preview  # Preview production build locally on port 5188

# Optional: refresh bundled OpenStreetMap district JSON datasets
node scripts/build-joo-chiat-data.mjs
node scripts/build-chinatown-data.mjs
```

Pushes to `main` automatically run `npm test && npm run build` and publish `./dist` to GitHub Pages via [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).
