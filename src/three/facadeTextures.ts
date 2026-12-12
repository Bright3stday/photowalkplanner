import * as THREE from 'three';

export interface ArchitecturalTextures {
  wallMap: THREE.CanvasTexture;
  wallRoughnessMap: THREE.CanvasTexture;
  wallEmissiveMap: THREE.CanvasTexture;
}

let cachedTextures: ArchitecturalTextures | null = null;
let cachedShophouseTextures: ArchitecturalTextures | null = null;

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Generates seamless 512x512 architectural facade albedo, roughness, and night-window emissive maps.
 * One tile repeats every 16m horizontally x 16m vertically (~4.5 architectural floors).
 */
export function getArchitecturalTextures(): ArchitecturalTextures {
  if (cachedTextures) return cachedTextures;

  const size = 512;
  const cols = 8;
  const rows = 5;
  const cellW = size / cols;
  const cellH = size / rows;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d')!;

  // Base masonry/concrete mullions (bright neutral so vertexColors tint cleanly)
  aCtx.fillStyle = '#dad8d3';
  aCtx.fillRect(0, 0, size, size);

  // Roughness: stone/concrete = high roughness (~0.88 -> #e0e0e0)
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  // Emissive: black base
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  for (let row = 0; row < rows; row++) {
    const y0 = row * cellH;
    // Subtle spandrel floor slab shadow line
    aCtx.fillStyle = '#b9b6af';
    aCtx.fillRect(0, y0, size, 5);

    for (let col = 0; col < cols; col++) {
      const x0 = col * cellW;
      const padX = 7;
      const padTop = 14;
      const padBottom = 14;
      const wx = x0 + padX;
      const wy = y0 + padTop;
      const ww = cellW - padX * 2;
      const wh = cellH - padTop - padBottom;

      const rVal = seededRand(row * 31 + col * 17 + 5);

      // Subtle window pane glass gradient
      const grad = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
      const toneShift = Math.round((rVal - 0.5) * 14);
      grad.addColorStop(0, `rgb(${78 + toneShift}, ${92 + toneShift}, ${106 + toneShift})`);
      grad.addColorStop(1, `rgb(${54 + toneShift}, ${64 + toneShift}, ${76 + toneShift})`);
      aCtx.fillStyle = grad;
      aCtx.fillRect(wx, wy, ww, wh);

      // Thin dark mullion frame
      aCtx.strokeStyle = 'rgba(42, 46, 52, 0.5)';
      aCtx.lineWidth = 1.5;
      aCtx.strokeRect(wx, wy, ww, wh);

      // Glass panes are glossy (low roughness ~0.18 -> #2e2e2e) so golden sun glints off facades
      rCtx.fillStyle = '#2d2d2d';
      rCtx.fillRect(wx, wy, ww, wh);

      // Scattered warm interior lights for blue-hour / dusk city glow
      if (rVal > 0.48) {
        const warmth = rVal > 0.8 ? '#ffe2a6' : rVal > 0.65 ? '#f5be6b' : '#b88b4d';
        eCtx.fillStyle = warmth;
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }
    }
  }

  const wallMap = new THREE.CanvasTexture(albedoCanvas);
  wallMap.wrapS = THREE.RepeatWrapping;
  wallMap.wrapT = THREE.RepeatWrapping;
  wallMap.colorSpace = THREE.SRGBColorSpace;
  wallMap.anisotropy = 4;

  const wallRoughnessMap = new THREE.CanvasTexture(roughCanvas);
  wallRoughnessMap.wrapS = THREE.RepeatWrapping;
  wallRoughnessMap.wrapT = THREE.RepeatWrapping;
  wallRoughnessMap.colorSpace = THREE.NoColorSpace;
  wallRoughnessMap.anisotropy = 4;

  const wallEmissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  wallEmissiveMap.wrapS = THREE.RepeatWrapping;
  wallEmissiveMap.wrapT = THREE.RepeatWrapping;
  wallEmissiveMap.colorSpace = THREE.SRGBColorSpace;
  wallEmissiveMap.anisotropy = 4;

  cachedTextures = { wallMap, wallRoughnessMap, wallEmissiveMap };
  return cachedTextures;
}

/**
 * Generates procedural 512x512 Singapore Peranakan Shophouse facade textures:
 * - Ground floor (v=0..0.44): recessed five-foot-way colonnade arches + timber folding doors + amber lanterns
 * - Mid cornice & frieze molding (v=0.44..0.52)
 * - Upper storey (v=0.52..1.0): 3 bays of louvered French shutters with fanlight transoms & pilasters
 */
export function getShophouseTextures(): ArchitecturalTextures {
  if (cachedShophouseTextures) return cachedShophouseTextures;

  const size = 512;
  const bays = 3;
  const bayW = size / bays;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d')!;

  // High-value neutral limewash base so Peranakan pastel vertexColors remain luminous
  aCtx.fillStyle = '#f2efe8';
  aCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // Decorative top eaves cornice & mid-floor spandrel molding
  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(0, 0, size, 16);
  aCtx.fillStyle = '#d4cfc5';
  aCtx.fillRect(0, 16, size, 6);

  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(0, 268, size, 14);
  aCtx.fillStyle = '#cfc9be';
  aCtx.fillRect(0, 282, size, 6);

  // Ground-floor dark granite plinth
  aCtx.fillStyle = '#75716b';
  aCtx.fillRect(0, 488, size, 24);

  for (let b = 0; b < bays; b++) {
    const x0 = b * bayW;
    const cx = x0 + bayW * 0.5;

    // Vertical decorative pilasters between bays
    aCtx.fillStyle = '#faf8f3';
    aCtx.fillRect(x0, 22, 12, 466);
    aCtx.fillStyle = 'rgba(90, 82, 72, 0.16)';
    aCtx.fillRect(x0 + 12, 22, 3, 466);

    // Upper-storey French louvered shutters + arched fanlight transom (y=56..238)
    const winW = 76;
    const winH = 146;
    const wx = cx - winW * 0.5;
    const wy = 84;

    // White plaster window surround
    aCtx.fillStyle = '#ffffff';
    aCtx.fillRect(wx - 8, wy - 36, winW + 16, winH + 46);

    // Semicircular fanlight transom
    aCtx.fillStyle = '#3c4c57';
    aCtx.beginPath();
    aCtx.arc(cx, wy, winW * 0.48, Math.PI, 0);
    aCtx.closePath();
    aCtx.fill();

    rCtx.fillStyle = '#404040';
    rCtx.beginPath();
    rCtx.arc(cx, wy, winW * 0.48, Math.PI, 0);
    rCtx.closePath();
    rCtx.fill();

    // Louvered dark timber shutters
    aCtx.fillStyle = '#2f4e45';
    aCtx.fillRect(wx, wy + 2, winW, winH);
    aCtx.fillStyle = '#1f362f';
    for (let ly = wy + 8; ly < wy + winH - 4; ly += 8) {
      aCtx.fillRect(wx + 5, ly, winW * 0.5 - 8, 3);
      aCtx.fillRect(cx + 3, ly, winW * 0.5 - 8, 3);
    }
    aCtx.strokeStyle = '#d8d4ca';
    aCtx.lineWidth = 2;
    aCtx.strokeRect(wx, wy + 2, winW, winH);

    // Subtle warm upper window interior glow on 2 of 3 bays
    if (b !== 1) {
      eCtx.fillStyle = b === 0 ? '#ffc978' : '#e0a458';
      eCtx.beginPath();
      eCtx.arc(cx, wy, winW * 0.42, Math.PI, 0);
      eCtx.fill();
      eCtx.fillRect(wx + 8, wy + 10, winW - 16, winH - 18);
    }

    // Ground-floor five-foot-way arched colonnade recess (y=302..488)
    const archW = 114;
    const archX = cx - archW * 0.5;
    const archTop = 344;
    const archBot = 488;

    // Deep five-foot-way shadow recess + timber shophouse pintu pagar doors
    aCtx.fillStyle = '#403b36';
    aCtx.beginPath();
    aCtx.arc(cx, archTop, archW * 0.5, Math.PI, 0);
    aCtx.lineTo(archX + archW, archBot);
    aCtx.lineTo(archX, archBot);
    aCtx.closePath();
    aCtx.fill();

    // Recessed warm timber doors inside colonnade
    aCtx.fillStyle = '#5e4332';
    aCtx.fillRect(cx - 26, 368, 52, 120);
    aCtx.fillStyle = '#2d4b42';
    aCtx.fillRect(cx - 21, 376, 18, 102);
    aCtx.fillRect(cx + 3, 376, 18, 102);

    // Five-foot-way glass/door gloss
    rCtx.fillStyle = '#555555';
    rCtx.fillRect(cx - 26, 368, 52, 120);

    // Warm five-foot-way hanging lantern glow at dusk/blue hour
    const grad = eCtx.createRadialGradient(cx, 344, 3, cx, 355, 48);
    grad.addColorStop(0, '#ffe3a3');
    grad.addColorStop(0.4, 'rgba(242, 169, 59, 0.55)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    eCtx.fillStyle = grad;
    eCtx.fillRect(archX, 296, archW, 130);
  }

  const wallMap = new THREE.CanvasTexture(albedoCanvas);
  wallMap.wrapS = THREE.RepeatWrapping;
  wallMap.wrapT = THREE.ClampToEdgeWrapping;
  wallMap.colorSpace = THREE.SRGBColorSpace;
  wallMap.anisotropy = 4;

  const wallRoughnessMap = new THREE.CanvasTexture(roughCanvas);
  wallRoughnessMap.wrapS = THREE.RepeatWrapping;
  wallRoughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  wallRoughnessMap.colorSpace = THREE.NoColorSpace;
  wallRoughnessMap.anisotropy = 4;

  const wallEmissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  wallEmissiveMap.wrapS = THREE.RepeatWrapping;
  wallEmissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  wallEmissiveMap.colorSpace = THREE.SRGBColorSpace;
  wallEmissiveMap.anisotropy = 4;

  cachedShophouseTextures = { wallMap, wallRoughnessMap, wallEmissiveMap };
  return cachedShophouseTextures;
}
