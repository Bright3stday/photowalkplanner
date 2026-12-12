import type { RouteStop, SunPathSample, SunTelemetry, WalkTimeline } from '../types/photowalk.ts';
import { bearingDeg, DEG2RAD, haversineMeters } from './geo.ts';
import { formatMinutesHHMM, getSunVectorEnu } from './solar.ts';

export interface ScreenProjection {
  x: number;
  y: number;
  visible: boolean;
}

export function projectAzAltToScreen(
  targetAzDeg: number,
  targetAltDeg: number,
  cameraHeadingDeg: number,
  cameraPitchDeg: number,
  hFovDeg: number,
  vFovDeg: number,
  width: number,
  height: number,
): ScreenProjection {
  const vec = getSunVectorEnu(targetAzDeg, targetAltDeg);
  const hRad = cameraHeadingDeg * DEG2RAD;
  const pRad = cameraPitchDeg * DEG2RAD;

  const cosH = Math.cos(hRad);
  const sinH = Math.sin(hRad);
  const x1 = vec.x * cosH + vec.z * sinH;
  const z1 = -vec.x * sinH + vec.z * cosH;

  const cosP = Math.cos(pRad);
  const sinP = Math.sin(pRad);
  const y2 = vec.y * cosP + z1 * sinP;
  const z2 = -vec.y * sinP + z1 * cosP;

  if (z2 >= -0.05) {
    return { x: -9999, y: -9999, visible: false };
  }

  const tanHalfH = Math.tan(Math.max(5, hFovDeg) * 0.5 * DEG2RAD);
  const tanHalfV = Math.tan(Math.max(5, vFovDeg) * 0.5 * DEG2RAD);
  const ndcX = x1 / -z2 / tanHalfH;
  const ndcY = y2 / -z2 / tanHalfV;

  return {
    x: (0.5 + 0.5 * ndcX) * width,
    y: (0.5 - 0.5 * ndcY) * height,
    visible: true,
  };
}

export function drawArSolarOverlay(
  ctx: CanvasRenderingContext2D,
  params: {
    width: number;
    height: number;
    headingDeg: number;
    pitchDeg: number;
    hFovDeg: number;
    vFovDeg: number;
    telemetry: SunTelemetry;
    dayPath: SunPathSample[];
    walkerLat: number;
    walkerLng: number;
    stops: RouteStop[];
    timeline: WalkTimeline;
    drawSimulatedBackdrop: boolean;
  },
) {
  const { width, height, headingDeg, pitchDeg, hFovDeg, vFovDeg, telemetry, dayPath } = params;
  ctx.clearRect(0, 0, width, height);

  // Optional simulated atmospheric horizon backdrop when live camera isn't active
  if (params.drawSimulatedBackdrop) {
    const alt = telemetry.altitudeDeg;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    if (alt < -4) {
      skyGrad.addColorStop(0, '#090e1a');
      skyGrad.addColorStop(0.55, '#132138');
      skyGrad.addColorStop(1, '#12151a');
    } else if (alt < 1) {
      skyGrad.addColorStop(0, '#182b49');
      skyGrad.addColorStop(0.52, '#734b46');
      skyGrad.addColorStop(1, '#181a1f');
    } else if (alt < 12) {
      skyGrad.addColorStop(0, '#27466b');
      skyGrad.addColorStop(0.54, '#a67b5b');
      skyGrad.addColorStop(1, '#1a1d22');
    } else {
      skyGrad.addColorStop(0, '#2a5382');
      skyGrad.addColorStop(0.54, '#6d94b8');
      skyGrad.addColorStop(1, '#1b1f25');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle ground plane below 0° horizon
    const horizonSamples: Array<{ x: number; y: number }> = [];
    for (let a = 0; a <= 360; a += 10) {
      const p = projectAzAltToScreen(a, 0, headingDeg, pitchDeg, hFovDeg, vFovDeg, width, height);
      if (p.visible) horizonSamples.push({ x: p.x, y: p.y });
    }
    if (horizonSamples.length >= 2) {
      horizonSamples.sort((a, b) => a.x - b.x);
      ctx.beginPath();
      ctx.moveTo(0, height);
      ctx.lineTo(0, horizonSamples[0].y);
      for (const hp of horizonSamples) ctx.lineTo(hp.x, hp.y);
      ctx.lineTo(width, horizonSamples[horizonSamples.length - 1].y);
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle = 'rgba(16, 19, 24, 0.78)';
      ctx.fill();
    }
  }

  // Elevation gridlines (+15°, +30°, +45°, +60°) & Horizon (0°)
  const elevations = [0, 15, 30, 45, 60];
  for (const elv of elevations) {
    ctx.beginPath();
    let started = false;
    for (let step = -75; step <= 75; step += 3) {
      const az = (headingDeg + step + 360) % 360;
      const p = projectAzAltToScreen(az, elv, headingDeg, pitchDeg, hFovDeg, vFovDeg, width, height);
      if (!p.visible) {
        started = false;
        continue;
      }
      if (!started) {
        ctx.moveTo(p.x, p.y);
        started = true;
      } else {
        ctx.lineTo(p.x, p.y);
      }
    }
    ctx.strokeStyle = elv === 0 ? 'rgba(242, 240, 235, 0.42)' : 'rgba(255, 255, 255, 0.13)';
    ctx.lineWidth = elv === 0 ? 1.5 : 1;
    ctx.setLineDash(elv === 0 ? [] : [4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    const labelP = projectAzAltToScreen(
      (headingDeg + 18) % 360,
      elv,
      headingDeg,
      pitchDeg,
      hFovDeg,
      vFovDeg,
      width,
      height,
    );
    if (labelP.visible && elv > 0) {
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(242, 240, 235, 0.55)';
      ctx.fillText(`+${elv}°`, labelP.x, labelP.y - 4);
    }
  }

  // Cardinal Azimuth Markers along Horizon
  const cardinals = [
    { az: 0, label: 'N', color: '#e86f4a' },
    { az: 45, label: 'NE', color: '#c4c7ce' },
    { az: 90, label: 'E', color: '#f2f0eb' },
    { az: 135, label: 'SE', color: '#c4c7ce' },
    { az: 180, label: 'S', color: '#f2f0eb' },
    { az: 225, label: 'SW', color: '#c4c7ce' },
    { az: 270, label: 'W', color: '#f2f0eb' },
    { az: 315, label: 'NW', color: '#c4c7ce' },
  ];
  for (const c of cardinals) {
    const p = projectAzAltToScreen(c.az, 0, headingDeg, pitchDeg, hFovDeg, vFovDeg, width, height);
    if (!p.visible || p.x < -30 || p.x > width + 30) continue;
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(c.label, p.x, p.y + 15);
  }

  // Daily Sun Path Curve
  for (let i = 0; i < dayPath.length - 1; i++) {
    const a = dayPath[i];
    const b = dayPath[i + 1];
    const pa = projectAzAltToScreen(
      a.azimuthDeg,
      a.altitudeDeg,
      headingDeg,
      pitchDeg,
      hFovDeg,
      vFovDeg,
      width,
      height,
    );
    const pb = projectAzAltToScreen(
      b.azimuthDeg,
      b.altitudeDeg,
      headingDeg,
      pitchDeg,
      hFovDeg,
      vFovDeg,
      width,
      height,
    );
    if (!pa.visible || !pb.visible) continue;
    if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > width * 0.65) continue;

    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    const above = a.altitudeDeg >= -0.5;
    ctx.strokeStyle = above ? a.phase.color : 'rgba(91, 155, 213, 0.35)';
    ctx.lineWidth = above ? 3 : 1.5;
    ctx.setLineDash(above ? [] : [4, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Hourly Sun Markers along Path
  for (const s of dayPath) {
    if (s.altitudeDeg < -2) continue;
    const minMod = Math.round(s.minutes) % 60;
    if (minMod > 10 && minMod < 50) continue;
    // Pick points closest to integer hours (sample count 96 -> every 15m -> every 4th sample is 1h)
    if (Math.round(s.minutes / 15) % 4 !== 0) continue;
    const p = projectAzAltToScreen(
      s.azimuthDeg,
      s.altitudeDeg,
      headingDeg,
      pitchDeg,
      hFovDeg,
      vFovDeg,
      width,
      height,
    );
    if (!p.visible || p.x < 10 || p.x > width - 10) continue;
    ctx.fillStyle = 'rgba(13, 15, 18, 0.78)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = s.phase.color;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#f2f0eb';
    ctx.textAlign = 'center';
    ctx.fillText(formatMinutesHHMM(s.minutes), p.x, p.y - 8);
  }

  // Sunrise & Sunset Horizon Pins
  const sunPins: Array<{ az: number | null; label: string; time: number | null; color: string }> = [
    {
      az: telemetry.sunTimes.sunriseAzimuthDeg,
      label: 'SUNRISE',
      time: telemetry.sunTimes.sunrise,
      color: '#f2a93b',
    },
    {
      az: telemetry.sunTimes.sunsetAzimuthDeg,
      label: 'SUNSET',
      time: telemetry.sunTimes.sunset,
      color: '#e86f4a',
    },
  ];
  for (const pin of sunPins) {
    if (pin.az === null) continue;
    const p = projectAzAltToScreen(pin.az, 0, headingDeg, pitchDeg, hFovDeg, vFovDeg, width, height);
    if (!p.visible || p.x < -40 || p.x > width + 40) continue;
    ctx.fillStyle = pin.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const text = `${pin.label} ${pin.time !== null ? formatMinutesHHMM(pin.time) : ''}`;
    ctx.fillText(text, p.x, p.y - 12);
  }

  // Planned Route Stop Pins in AR
  params.stops.forEach((stop, idx) => {
    const dist = haversineMeters(params.walkerLat, params.walkerLng, stop.lat, stop.lng);
    if (dist < 4) return;
    const brg = bearingDeg(params.walkerLat, params.walkerLng, stop.lat, stop.lng);
    const p = projectAzAltToScreen(brg, 1.5, headingDeg, pitchDeg, hFovDeg, vFovDeg, width, height);
    if (!p.visible || p.x < -30 || p.x > width + 30) return;

    const sched = params.timeline.stops[idx];
    const distLabel = dist >= 1000 ? `${(dist / 1000).toFixed(2)}km` : `${Math.round(dist)}m`;
    const tag = `#${idx + 1} ${stop.name.slice(0, 16)} · ${distLabel}${sched ? ` · ${formatMinutesHHMM(sched.arriveMinutes)}` : ''}`;

    ctx.fillStyle = 'rgba(13, 15, 18, 0.85)';
    ctx.strokeStyle = '#3eb489';
    ctx.lineWidth = 1.4;
    ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
    const textW = ctx.measureText(tag).width + 14;
    const rx = p.x - textW * 0.5;
    const ry = p.y - 34;
    ctx.beginPath();
    ctx.roundRect(rx, ry, textW, 20, 5);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#f2f0eb';
    ctx.textAlign = 'center';
    ctx.fillText(tag, p.x, ry + 13.5);

    ctx.beginPath();
    ctx.moveTo(p.x, ry + 20);
    ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = '#3eb489';
    ctx.stroke();
  });

  // Active Sun Orb
  const sunP = projectAzAltToScreen(
    telemetry.azimuthDeg,
    telemetry.altitudeDeg,
    headingDeg,
    pitchDeg,
    hFovDeg,
    vFovDeg,
    width,
    height,
  );
  if (sunP.visible) {
    const glow = ctx.createRadialGradient(sunP.x, sunP.y, 4, sunP.x, sunP.y, 34);
    const sunColor = telemetry.altitudeDeg >= -0.5 ? '#ffd166' : '#5b9bd5';
    glow.addColorStop(0, sunColor);
    glow.addColorStop(0.35, telemetry.altitudeDeg >= -0.5 ? 'rgba(242,169,59,0.5)' : 'rgba(91,155,213,0.4)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunP.x, sunP.y, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = sunColor;
    ctx.beginPath();
    ctx.arc(sunP.x, sunP.y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(
      `SUN ${Math.round(telemetry.azimuthDeg)}° / ${telemetry.altitudeDeg >= 0 ? '+' : ''}${telemetry.altitudeDeg.toFixed(1)}°`,
      sunP.x,
      sunP.y + 24,
    );
  }
}
