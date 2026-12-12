# PhotoWalk Planner — Joo Chiat, Singapore MVP

A 3D/VR/AR photowalk scouting, natural-light simulation, and virtual camera framing web app focused on the **Joo Chiat & Katong heritage district in Singapore**.

## Joo Chiat MVP Highlights

- **High-Detail Bundled Joo Chiat 3D District (`2,965` OSM Buildings)**: Combines a bundled real OpenStreetMap building/road/park dataset ([joo-chiat-district.json](public/data/joo-chiat-district.json)) with procedural Peranakan shophouse facades (five-foot-way arched colonnades, louvered French shutters, terracotta hipped roofs, and dusk five-foot-way lantern glow) plus outer Singapore OpenFreeMap horizon context.
- **3 Curated Joo Chiat / Katong PhotoWalks + 8 Heritage Hotspots**:
  1. *Koon Seng & Joo Chiat Golden Hour* (`17:55`) — Koon Seng Rd Peranakan Row → Koon Seng × Tembeling → Joo Chiat Rd Murals → The Red House → Sri Senpaga Vinayagar Temple
  2. *Joo Chiat Morning Light & Alleyways* (`07:25`) — crisp `113° ESE` morning sidelight across Koon Seng, Tembeling, Everitt Rd Art Deco Corner, and Joo Chiat kopitiam arcades
  3. *Katong Dusk & Blue Hour Glow* (`18:25`) — Sri Senpaga Temple → 328 Katong & Red House → Katong Square → Joo Chiat South shophouses
- **PhotoPills Solar & Natural Light Simulator**: Powered by `suncalc` v2 for exact Singapore (`UTC+8`) azimuth, elevation, Kelvin color temperature, EV estimate, shophouse shadow cast ratios (`±125m` calibrated street shadow frustum), clickable solar window jumps, and a 24-hour light-band scrubber.
- **Time-Synced Pedestrian Routing & Virtual Camera EVF**: Routes footpaths via FOSSGIS OSRM (`routed-foot`), auto-advances simulated light along the walk, simulates `14–200mm` optical framing across Full Frame, APS-C, Micro 4/3, and Smartphone formats, overlays a live 2D MapLibre PhotoPills compass, and supports AR Sun Finder, stereoscopic VR 360° / WebXR, GPX/JSON export, and optional Google Maps 3D Tiles / Street View HUD.

## Keyboard Shortcuts

- `1`–`5`: Switch view modes (`3D Street`, `3D Aerial`, `Split Map`, `AR Sun`, `VR 360°`)
- `Space`: Play / pause 24-hour solar timelapse
- `V`: Toggle Virtual Camera EVF overlay
- `[` / `]`: Jump to previous / next photowalk stop
- `W` / `A` / `S` / `D` or Arrow keys: Walk in `3D Street` / `VR 360°` mode (double-click ground to step)

## Development & Data Refresh

```bash
npm install
npm run dev      # Start Vite development server
npm test         # Run Vitest unit tests (including Joo Chiat dataset checks)
npm run lint     # Run oxlint
npm run build    # TypeScript check + production bundle

# Optional: refresh public/data/joo-chiat-district.json directly from OpenStreetMap API v0.6
node scripts/build-joo-chiat-data.mjs
```
