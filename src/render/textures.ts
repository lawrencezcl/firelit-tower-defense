import * as THREE from 'three';
import { createRng } from '../core/math';
import type { LevelPalette } from '../core/types';

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  return [canvas, ctx];
}

function hexCss(hex: number, alpha = 1): string {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

function mixHex(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

/**
 * 4-band hand-inked animation cel ramp (nearest filtered).
 */
export function createToonGradientMap(): THREE.DataTexture {
  const stops = [38, 92, 165, 244];
  const data = new Uint8Array(stops.length * 4);
  for (let i = 0; i < stops.length; i++) {
    const v = stops[i];
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, stops.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Hand-painted gouache ground texture with painterly brush strokes, stone grit & moss streaks.
 */
export function createPaintedTerrainTexture(palette: LevelPalette): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = makeCanvas(size, size);
  const rng = createRng(104729 + palette.earthTop);

  ctx.fillStyle = hexCss(palette.earthTop);
  ctx.fillRect(0, 0, size, size);

  // Broad watercolor / gouache underpainting washes
  for (let i = 0; i < 220; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 18 + rng() * 56;
    const ry = 10 + rng() * 32;
    const rot = rng() * Math.PI;
    const shade = rng() > 0.5 ? mixHex(palette.earthTop, palette.rockDark, 0.35) : mixHex(palette.earthTop, palette.rockMid, 0.28);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = hexCss(shade, 0.18 + rng() * 0.16);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Dry-brush moss/scree dabs & fine ink stippling
  for (let i = 0; i < 950; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 2 + rng() * 11;
    const h = 1.5 + rng() * 5;
    const col =
      rng() > 0.65
        ? mixHex(palette.rockMid, 0x94a3b8, 0.12)
        : mixHex(palette.rockDark, 0x0b1019, 0.45);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rng() - 0.5) * 0.8);
    ctx.fillStyle = hexCss(col, 0.24);
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }

  // Subtle hand-inked pebble linework
  ctx.strokeStyle = 'rgba(11, 14, 22, 0.28)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 160; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 2 + rng() * 4.5;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.2, r * 0.75, rng() * Math.PI, 0, Math.PI * 1.65);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Hand-painted cobbled road texture with irregular stones, wheel ruts, mud edges, cracks & reflective puddle masks.
 * U = across road width [0..1], V = along road length (repeats).
 */
export function createCobbledRoadTextures(palette: LevelPalette): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const [canvas, ctx] = makeCanvas(w, h);
  const [rCanvas, rCtx] = makeCanvas(w, h);
  const rng = createRng(88211 + palette.roadStone);

  // Base mud & mortar bed
  ctx.fillStyle = hexCss(palette.roadMud);
  ctx.fillRect(0, 0, w, h);

  // Roughness base = very matte (235 = ~0.92 roughness)
  rCtx.fillStyle = 'rgb(236, 236, 236)';
  rCtx.fillRect(0, 0, w, h);

  // Soft mud shoulder gradients along edges U=0 and U=1
  const edgeLeft = ctx.createLinearGradient(0, 0, 95, 0);
  edgeLeft.addColorStop(0, hexCss(palette.earthTop, 0.92));
  edgeLeft.addColorStop(0.55, hexCss(palette.roadMud, 0.65));
  edgeLeft.addColorStop(1, hexCss(palette.roadMud, 0));
  ctx.fillStyle = edgeLeft;
  ctx.fillRect(0, 0, 95, h);

  const edgeRight = ctx.createLinearGradient(w, 0, w - 95, 0);
  edgeRight.addColorStop(0, hexCss(palette.earthTop, 0.92));
  edgeRight.addColorStop(0.55, hexCss(palette.roadMud, 0.65));
  edgeRight.addColorStop(1, hexCss(palette.roadMud, 0));
  ctx.fillStyle = edgeRight;
  ctx.fillRect(w - 95, 0, 95, h);

  // Hand-inked rounded cobblestones (seamlessly tiled in V)
  const rows = 14;
  const cols = 10;
  const cellH = h / rows;
  const cellW = (w - 96) / cols;

  for (let row = -1; row <= rows; row++) {
    const stagger = (row & 1) * cellW * 0.45;
    for (let col = 0; col < cols; col++) {
      const cx = 48 + col * cellW + stagger + (rng() - 0.5) * 6;
      const cy = row * cellH + cellH * 0.5 + (rng() - 0.5) * 4;
      if (cx < 32 || cx > w - 32) continue;

      const stoneW = cellW * (0.72 + rng() * 0.16);
      const stoneH = cellH * (0.68 + rng() * 0.16);
      const tint = mixHex(palette.roadStone, palette.rockMid, rng() * 0.48);

      const drawStone = (dy: number) => {
        ctx.save();
        ctx.translate(cx, cy + dy);
        ctx.rotate((rng() - 0.5) * 0.16);
        ctx.fillStyle = hexCss(tint, 0.92);
        ctx.beginPath();
        ctx.roundRect(-stoneW * 0.5, -stoneH * 0.5, stoneW, stoneH, 6);
        ctx.fill();

        // Top painterly highlight edge
        ctx.strokeStyle = hexCss(mixHex(tint, 0xcbd5e1, 0.25), 0.35);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-stoneW * 0.35, -stoneH * 0.32);
        ctx.lineTo(stoneW * 0.25, -stoneH * 0.34);
        ctx.stroke();

        // Charcoal ink outline around stone
        ctx.strokeStyle = 'rgba(10, 12, 18, 0.62)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(-stoneW * 0.5, -stoneH * 0.5, stoneW, stoneH, 6);
        ctx.stroke();

        // Occasional crack inside cobblestone
        if (rng() > 0.72) {
          ctx.strokeStyle = 'rgba(12, 15, 22, 0.52)';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(-stoneW * 0.2, -stoneH * 0.25);
          ctx.lineTo(0, 0);
          ctx.lineTo(stoneW * 0.24, stoneH * 0.18);
          ctx.stroke();
        }
        ctx.restore();
      };

      drawStone(0);
      if (cy < cellH) drawStone(h);
      if (cy > h - cellH) drawStone(-h);
    }
  }

  // Deep wagon wheel ruts running along V
  for (const rutX of [w * 0.33, w * 0.67]) {
    const grad = ctx.createLinearGradient(rutX - 24, 0, rutX + 24, 0);
    grad.addColorStop(0, 'rgba(14, 16, 22, 0)');
    grad.addColorStop(0.5, 'rgba(12, 14, 20, 0.52)');
    grad.addColorStop(1, 'rgba(14, 16, 22, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(rutX - 24, 0, 48, h);
  }

  // Reflective mud puddles in wheel ruts & hollows
  const puddles = [
    { x: w * 0.34, y: h * 0.26, rx: 30, ry: 52 },
    { x: w * 0.65, y: h * 0.68, rx: 28, ry: 48 },
    { x: w * 0.48, y: h * 0.88, rx: 34, ry: 30 },
  ];
  for (const p of puddles) {
    ctx.save();
    ctx.fillStyle = 'rgba(16, 24, 38, 0.74)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.rx, p.ry, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 145, 175, 0.26)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    // Wet glossy puddle mask (dark in roughness map = low roughness!)
    rCtx.save();
    rCtx.fillStyle = 'rgb(28, 28, 28)';
    rCtx.beginPath();
    rCtx.ellipse(p.x, p.y, p.rx * 0.9, p.ry * 0.9, 0.15, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 6.5);
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, 6.5);

  return { map, roughnessMap };
}

/**
 * Stratified cut-earth and rock cliff texture for the floating miniature diorama slab edges.
 */
export function createCliffLayerTexture(palette: LevelPalette): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  const rng = createRng(4419 + palette.rockDark);

  ctx.fillStyle = hexCss(palette.rockDark);
  ctx.fillRect(0, 0, 512, 256);

  // Horizontal earth & rock strata bands
  const bands = [
    { y: 0, h: 42, col: mixHex(palette.earthTop, palette.rockDark, 0.45) },
    { y: 42, h: 66, col: palette.rockMid },
    { y: 108, h: 74, col: palette.rockDark },
    { y: 182, h: 74, col: mixHex(palette.rockDark, 0x090c14, 0.55) },
  ];

  for (const b of bands) {
    ctx.fillStyle = hexCss(b.col);
    ctx.fillRect(0, b.y, 512, b.h);
    // Hand-painted uneven edge seam
    ctx.strokeStyle = 'rgba(10, 12, 18, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, b.y);
    for (let x = 0; x <= 512; x += 16) {
      ctx.lineTo(x, b.y + Math.sin(x * 0.05 + b.y) * 4 + (rng() - 0.5) * 4);
    }
    ctx.stroke();
  }

  // Vertical cliff fissures & Disney-style ink hatching
  ctx.strokeStyle = 'rgba(8, 10, 16, 0.55)';
  for (let i = 0; i < 64; i++) {
    const x = rng() * 512;
    const y0 = rng() * 190;
    const len = 25 + rng() * 65;
    ctx.lineWidth = 1.2 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x + (rng() - 0.5) * 14, y0 + len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Painted medieval stone masonry texture for keep, watchtower, walls, bridge, bombard.
 */
export function createStoneBlockTexture(baseColor = 0x455264): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rng = createRng(9931 + baseColor);

  ctx.fillStyle = hexCss(mixHex(baseColor, 0x0b0e14, 0.45));
  ctx.fillRect(0, 0, 256, 256);

  const rows = 6;
  const cols = 4;
  const bh = 256 / rows;
  const bw = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + off + 2;
      const y = r * bh + 2;
      const col = mixHex(baseColor, 0x64748b, (rng() - 0.35) * 0.25);
      ctx.fillStyle = hexCss(col);
      ctx.fillRect(x, y, bw - 4, bh - 4);

      ctx.strokeStyle = 'rgba(10, 13, 20, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(x, y, bw - 4, bh - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Hand-inked timber plank texture for Archer Tower, carts, palisades, barrels, crates.
 */
export function createWoodGrainTexture(baseColor = 0x5c4230): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const rng = createRng(3319 + baseColor);

  ctx.fillStyle = hexCss(baseColor);
  ctx.fillRect(0, 0, 256, 256);

  const planks = 6;
  const pw = 256 / planks;
  for (let i = 0; i < planks; i++) {
    const x = i * pw;
    const col = mixHex(baseColor, 0x291c14, rng() * 0.35);
    ctx.fillStyle = hexCss(col);
    ctx.fillRect(x + 1, 0, pw - 2, 256);

    ctx.strokeStyle = 'rgba(12, 9, 8, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();

    // Hand-inked wood grain lines
    ctx.strokeStyle = 'rgba(18, 12, 9, 0.32)';
    ctx.lineWidth = 1;
    for (let g = 0; g < 6; g++) {
      const gx = x + 5 + rng() * (pw - 10);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + 3, 85, gx - 3, 170, gx, 256);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Radial soft glow texture for fire halos, ground pools, and ember particles.
 */
export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 250, 225, 1)');
  grad.addColorStop(0.24, 'rgba(255, 190, 95, 0.78)');
  grad.addColorStop(0.55, 'rgba(255, 118, 36, 0.30)');
  grad.addColorStop(1, 'rgba(255, 90, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSmokeTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const rng = createRng(7712);
  ctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 14; i++) {
    const cx = 64 + (rng() - 0.5) * 28;
    const cy = 64 + (rng() - 0.5) * 28;
    const r = 22 + rng() * 22;
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
    grad.addColorStop(0, 'rgba(205, 214, 228, 0.34)');
    grad.addColorStop(0.65, 'rgba(130, 145, 168, 0.16)');
    grad.addColorStop(1, 'rgba(90, 105, 125, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createScorchTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const rng = createRng(5523);
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 58);
  grad.addColorStop(0, 'rgba(10, 9, 12, 0.88)');
  grad.addColorStop(0.45, 'rgba(26, 20, 18, 0.56)');
  grad.addColorStop(1, 'rgba(15, 14, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Radial char streaks
  ctx.strokeStyle = 'rgba(12, 10, 12, 0.48)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng() * 0.25;
    const r0 = 10 + rng() * 8;
    const r1 = 36 + rng() * 20;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
    ctx.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
