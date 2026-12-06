import type { Vec2, Vec3 } from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

export function dampAngle(a: number, b: number, lambda: number, dt: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * (1 - Math.exp(-lambda * dt));
}

export function dist2D(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  return Math.hypot(dx, dz);
}

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SplineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  dist: number;
}

/**
 * Uniform arc-length parameterized Catmull-Rom 2D road spline for smooth monster marching,
 * bridge spanning, and exact distance-to-road collision queries.
 */
export class RoadSpline {
  readonly samples: SplineSample[] = [];
  readonly totalLength: number;

  constructor(waypoints: Vec2[], subdivisions = 260) {
    const pts = waypoints;
    if (pts.length < 2) {
      throw new Error('RoadSpline requires at least 2 waypoints');
    }
    const raw: Vec2[] = [];
    const segCount = pts.length - 1;
    for (let i = 0; i <= subdivisions; i++) {
      const u = (i / subdivisions) * segCount;
      const seg = Math.min(segCount - 1, Math.floor(u));
      const t = u - seg;
      const p0 = pts[Math.max(0, seg - 1)];
      const p1 = pts[seg];
      const p2 = pts[Math.min(pts.length - 1, seg + 1)];
      const p3 = pts[Math.min(pts.length - 1, seg + 2)];
      raw.push({
        x: catmull(p0.x, p1.x, p2.x, p3.x, t),
        z: catmull(p0.z, p1.z, p2.z, p3.z, t),
      });
    }

    const cumDist: number[] = [0];
    for (let i = 1; i < raw.length; i++) {
      cumDist.push(cumDist[i - 1] + dist2D(raw[i - 1].x, raw[i - 1].z, raw[i].x, raw[i].z));
    }
    this.totalLength = cumDist[cumDist.length - 1];

    const uniformCount = 220;
    let rawIdx = 0;
    for (let i = 0; i <= uniformCount; i++) {
      const targetDist = (i / uniformCount) * this.totalLength;
      while (rawIdx < cumDist.length - 2 && cumDist[rawIdx + 1] < targetDist) {
        rawIdx++;
      }
      const d0 = cumDist[rawIdx];
      const d1 = cumDist[rawIdx + 1];
      const f = d1 > d0 ? (targetDist - d0) / (d1 - d0) : 0;
      const x = lerp(raw[rawIdx].x, raw[rawIdx + 1].x, f);
      const z = lerp(raw[rawIdx].z, raw[rawIdx + 1].z, f);
      this.samples.push({ x, z, tx: 1, tz: 0, nx: 0, nz: 1, dist: targetDist });
    }

    for (let i = 0; i < this.samples.length; i++) {
      const prev = this.samples[Math.max(0, i - 1)];
      const next = this.samples[Math.min(this.samples.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      const tx = dx / len;
      const tz = dz / len;
      this.samples[i].tx = tx;
      this.samples[i].tz = tz;
      this.samples[i].nx = -tz;
      this.samples[i].nz = tx;
    }
  }

  sampleAtDist(dist: number, lateralOffset = 0): {
    x: number;
    z: number;
    tx: number;
    tz: number;
    nx: number;
    nz: number;
    yaw: number;
  } {
    const d = clamp(dist, 0, this.totalLength);
    const ratio = (d / this.totalLength) * (this.samples.length - 1);
    const i0 = Math.floor(ratio);
    const i1 = Math.min(this.samples.length - 1, i0 + 1);
    const f = ratio - i0;
    const a = this.samples[i0];
    const b = this.samples[i1];
    const tx = lerp(a.tx, b.tx, f);
    const tz = lerp(a.tz, b.tz, f);
    const len = Math.hypot(tx, tz) || 1;
    const ntx = tx / len;
    const ntz = tz / len;
    const nnx = -ntz;
    const nnz = ntx;
    const cx = lerp(a.x, b.x, f) + nnx * lateralOffset;
    const cz = lerp(a.z, b.z, f) + nnz * lateralOffset;
    return {
      x: cx,
      z: cz,
      tx: ntx,
      tz: ntz,
      nx: nnx,
      nz: nnz,
      yaw: Math.atan2(ntx, ntz),
    };
  }

  sampleAtT(t: number, lateralOffset = 0) {
    return this.sampleAtDist(clamp(t, 0, 1) * this.totalLength, lateralOffset);
  }

  nearestPoint(px: number, pz: number): {
    distOnRoad: number;
    lateral: number;
    absDist: number;
    x: number;
    z: number;
    tx: number;
    tz: number;
  } {
    let bestIdx = 0;
    let bestSq = Infinity;
    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i];
      const dx = px - s.x;
      const dz = pz - s.z;
      const sq = dx * dx + dz * dz;
      if (sq < bestSq) {
        bestSq = sq;
        bestIdx = i;
      }
    }
    const s = this.samples[bestIdx];
    const dx = px - s.x;
    const dz = pz - s.z;
    const lateral = dx * s.nx + dz * s.nz;
    return {
      distOnRoad: s.dist,
      lateral,
      absDist: Math.sqrt(bestSq),
      x: s.x,
      z: s.z,
      tx: s.tx,
      tz: s.tz,
    };
  }
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Solves predictive lead target position for moving enemies so arrows & shells actually intercept!
 */
export function computeLeadPoint(
  shooterX: number,
  shooterY: number,
  shooterZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  targetVx: number,
  targetVz: number,
  projectileSpeed: number,
  maxLeadTime = 1.15
): Vec3 {
  const dx = targetX - shooterX;
  const dy = targetY - shooterY;
  const dz = targetZ - shooterZ;
  const dist = Math.hypot(dx, dy, dz);
  let t = clamp(dist / Math.max(1, projectileSpeed), 0.04, maxLeadTime);
  for (let iter = 0; iter < 2; iter++) {
    const px = targetX + targetVx * t;
    const pz = targetZ + targetVz * t;
    const d2 = Math.hypot(px - shooterX, dy, pz - shooterZ);
    t = clamp(d2 / Math.max(1, projectileSpeed), 0.04, maxLeadTime);
  }
  return {
    x: targetX + targetVx * t,
    y: targetY,
    z: targetZ + targetVz * t,
  };
}
