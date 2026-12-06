import * as THREE from 'three';
import {
  createGlowSpriteTexture,
  createScorchTexture,
  createSmokeTexture,
} from './textures';
import type { Vec3 } from '../core/types';

interface Particle {
  active: boolean;
  kind: 'ember' | 'smoke' | 'mist' | 'dust' | 'bone' | 'goo' | 'spark';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size0: number;
  size1: number;
  color: THREE.Color;
  gravity: number;
  sprite: THREE.Sprite;
}

interface ScorchDecal {
  mesh: THREE.Mesh;
  age: number;
  life: number;
}

interface LightningBolt {
  line: THREE.Line;
  coreLine: THREE.Line;
  age: number;
  life: number;
}

interface SlashArc {
  mesh: THREE.Mesh;
  age: number;
  life: number;
}

interface FlyingCoin {
  mesh: THREE.Mesh;
  startPos: THREE.Vector3;
  midPos: THREE.Vector3;
  endPos: THREE.Vector3;
  age: number;
  duration: number;
}

/**
 * Handles all atmospheric fire embers, lingering explosion smoke, low hollow ground mist,
 * build dust puffs, bombard scorch decals, jagged chain-lightning bolts, sword slash arcs,
 * bone/goo death bursts, and 3D coins flying toward the gold HUD counter.
 */
export class ParticleSystem {
  readonly group = new THREE.Group();
  private readonly glowTex: THREE.CanvasTexture;
  private readonly smokeTex: THREE.CanvasTexture;
  private readonly scorchTex: THREE.CanvasTexture;

  private readonly particles: Particle[] = [];
  private readonly scorches: ScorchDecal[] = [];
  private readonly bolts: LightningBolt[] = [];
  private readonly slashes: SlashArc[] = [];
  private readonly coins: FlyingCoin[] = [];

  private readonly coinGeom = new THREE.CylinderGeometry(0.16, 0.16, 0.05, 10);
  private readonly coinMat = new THREE.MeshBasicMaterial({ color: 0xffd15c });

  constructor() {
    this.glowTex = createGlowSpriteTexture();
    this.smokeTex = createSmokeTexture();
    this.scorchTex = createScorchTexture();

    // Pre-allocate 190 sprites for zero GC churn
    for (let i = 0; i < 190; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: 0xffaa44,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.particles.push({
        active: false,
        kind: 'ember',
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        size0: 0.2,
        size1: 0.05,
        color: new THREE.Color(0xffaa44),
        gravity: 0,
        sprite,
      });
    }
  }

  clearTransient(): void {
    for (const p of this.particles) {
      p.active = false;
      p.sprite.visible = false;
    }
    for (const s of this.scorches) {
      this.group.remove(s.mesh);
      (s.mesh.material as THREE.Material).dispose();
    }
    this.scorches.length = 0;
    for (const b of this.bolts) {
      this.group.remove(b.line);
      this.group.remove(b.coreLine);
      b.line.geometry.dispose();
      b.coreLine.geometry.dispose();
      (b.line.material as THREE.Material).dispose();
      (b.coreLine.material as THREE.Material).dispose();
    }
    this.bolts.length = 0;
    for (const sl of this.slashes) {
      this.group.remove(sl.mesh);
      sl.mesh.geometry.dispose();
      (sl.mesh.material as THREE.Material).dispose();
    }
    this.slashes.length = 0;
  }

  private spawnParticle(
    kind: Particle['kind'],
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size0: number,
    size1: number,
    colorHex: number,
    gravity = 0
  ): void {
    let slot: Particle | null = null;
    for (const p of this.particles) {
      if (!p.active) {
        slot = p;
        break;
      }
    }
    if (!slot) {
      // Recycle oldest
      let oldest = this.particles[0];
      for (const p of this.particles) {
        if (p.age / p.life > oldest.age / oldest.life) oldest = p;
      }
      slot = oldest;
    }

    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.life = life;
    slot.size0 = size0;
    slot.size1 = size1;
    slot.color.setHex(colorHex);
    slot.gravity = gravity;

    const mat = slot.sprite.material as THREE.SpriteMaterial;
    const isAlphaSmoke = kind === 'smoke' || kind === 'mist' || kind === 'dust' || kind === 'bone';
    mat.map = isAlphaSmoke ? this.smokeTex : this.glowTex;
    mat.blending = isAlphaSmoke ? THREE.NormalBlending : THREE.AdditiveBlending;
    mat.color.copy(slot.color);
    mat.opacity = 0.85;
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.set(size0, size0, 1);
    slot.sprite.visible = true;
  }

  spawnEmber(x: number, y: number, z: number, scale = 1): void {
    this.spawnParticle(
      'ember',
      x + (Math.random() - 0.5) * 0.35 * scale,
      y,
      z + (Math.random() - 0.5) * 0.35 * scale,
      (Math.random() - 0.5) * 0.45,
      (1.1 + Math.random() * 1.4) * scale,
      (Math.random() - 0.5) * 0.45,
      0.85 + Math.random() * 0.85,
      (0.16 + Math.random() * 0.14) * scale,
      0.03,
      Math.random() > 0.35 ? 0xffaa3b : 0xffe08a,
      -0.35
    );
  }

  spawnHollowMist(x: number, y: number, z: number, tint = 0x526a8a): void {
    this.spawnParticle(
      'mist',
      x + (Math.random() - 0.5) * 2.2,
      y + 0.15,
      z + (Math.random() - 0.5) * 2.2,
      0.18 + Math.random() * 0.25,
      0.04,
      (Math.random() - 0.5) * 0.14,
      3.8 + Math.random() * 2.2,
      1.8 + Math.random() * 1.1,
      2.6 + Math.random() * 1.2,
      tint,
      0
    );
  }

  spawnDustPuff(x: number, y: number, z: number, count = 8): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 0.9 + Math.random() * 1.2;
      this.spawnParticle(
        'dust',
        x + Math.cos(a) * 0.35,
        y + 0.15,
        z + Math.sin(a) * 0.35,
        Math.cos(a) * spd,
        0.4 + Math.random() * 0.5,
        Math.sin(a) * spd,
        0.55 + Math.random() * 0.3,
        0.45,
        1.05,
        0x8a95a5,
        -0.5
      );
    }
  }

  spawnExplosion(x: number, y: number, z: number, radius = 2.2): void {
    // Fire sparks
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 3.8;
      this.spawnParticle(
        'spark',
        x,
        y + 0.2,
        z,
        Math.cos(a) * spd,
        2.2 + Math.random() * 3.4,
        Math.sin(a) * spd,
        0.42 + Math.random() * 0.35,
        0.34,
        0.04,
        Math.random() > 0.4 ? 0xff9f38 : 0xffdf7c,
        7.8
      );
    }
    // Lingering cannon smoke puffs
    for (let i = 0; i < 7; i++) {
      this.spawnParticle(
        'smoke',
        x + (Math.random() - 0.5) * radius * 0.55,
        y + 0.28 + Math.random() * 0.3,
        z + (Math.random() - 0.5) * radius * 0.55,
        (Math.random() - 0.5) * 0.65,
        0.55 + Math.random() * 0.7,
        (Math.random() - 0.5) * 0.65,
        1.5 + Math.random() * 1.0,
        0.65,
        1.75,
        0x4c5563,
        -0.12
      );
    }
    // Scorch decal on road
    const decMat = new THREE.MeshBasicMaterial({
      map: this.scorchTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const dec = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 1.25, radius * 1.25),
      decMat
    );
    dec.rotation.x = -Math.PI / 2;
    dec.rotation.z = Math.random() * Math.PI * 2;
    dec.position.set(x, 0.045, z);
    this.group.add(dec);
    this.scorches.push({ mesh: dec, age: 0, life: 16.0 });
    if (this.scorches.length > 26) {
      const oldest = this.scorches.shift();
      if (oldest) {
        this.group.remove(oldest.mesh);
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }
  }

  spawnMuzzleSmoke(x: number, y: number, z: number, dirX: number, dirZ: number): void {
    for (let i = 0; i < 4; i++) {
      this.spawnParticle(
        'smoke',
        x,
        y,
        z,
        dirX * (1.2 + Math.random()) + (Math.random() - 0.5) * 0.5,
        0.5 + Math.random() * 0.6,
        dirZ * (1.2 + Math.random()) + (Math.random() - 0.5) * 0.5,
        0.9 + Math.random() * 0.5,
        0.35,
        1.05,
        0x727d8e,
        -0.15
      );
    }
  }

  spawnSwordClash(x: number, y: number, z: number, yaw: number): void {
    // Sparks
    for (let i = 0; i < 5; i++) {
      this.spawnParticle(
        'spark',
        x,
        y + 0.55,
        z,
        (Math.random() - 0.5) * 2.5,
        1.4 + Math.random() * 1.8,
        (Math.random() - 0.5) * 2.5,
        0.24 + Math.random() * 0.14,
        0.2,
        0.03,
        0xffe49e,
        6.5
      );
    }
    // Hand-drawn crescent sword slash arc
    const geo = new THREE.RingGeometry(0.28, 0.56, 12, 1, -0.9, 1.8);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffdf99,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const arc = new THREE.Mesh(geo, mat);
    arc.position.set(x, y + 0.52, z);
    arc.rotation.order = 'YXZ';
    arc.rotation.y = yaw;
    arc.rotation.x = Math.PI * 0.42;
    this.group.add(arc);
    this.slashes.push({ mesh: arc, age: 0, life: 0.2 });
  }

  spawnChainLightning(points: Vec3[]): void {
    if (points.length < 2) return;
    const jagged: THREE.Vector3[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const segs = 6;
      for (let s = 0; s < segs; s++) {
        const t = s / segs;
        const jAmp = s === 0 ? 0 : 0.34;
        jagged.push(
          new THREE.Vector3(
            THREE.MathUtils.lerp(a.x, b.x, t) + (Math.random() - 0.5) * jAmp,
            THREE.MathUtils.lerp(a.y, b.y, t) + (Math.random() - 0.5) * jAmp * 0.8 + (s > 0 ? 0.14 : 0),
            THREE.MathUtils.lerp(a.z, b.z, t) + (Math.random() - 0.5) * jAmp
          )
        );
      }
      // Impact cold electric sparks
      this.spawnParticle('spark', b.x, b.y, b.z, (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2, 0.28, 0.36, 0.04, 0x99ebff, 2);
    }
    const last = points[points.length - 1];
    jagged.push(new THREE.Vector3(last.x, last.y, last.z));

    const outerGeo = new THREE.BufferGeometry().setFromPoints(jagged);
    const outerMat = new THREE.LineBasicMaterial({
      color: 0x7ddcff,
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.Line(outerGeo, outerMat);

    const corePts = jagged.map((p) => p.clone().add(new THREE.Vector3(0, 0.02, 0)));
    const coreGeo = new THREE.BufferGeometry().setFromPoints(corePts);
    const coreMat = new THREE.LineBasicMaterial({
      color: 0xf0fbff,
      transparent: true,
      opacity: 1.0,
    });
    const coreLine = new THREE.Line(coreGeo, coreMat);

    this.group.add(line);
    this.group.add(coreLine);
    this.bolts.push({ line, coreLine, age: 0, life: 0.24 });
  }

  spawnDeathBurst(x: number, y: number, z: number, kind: 'bone' | 'goo'): void {
    const col = kind === 'goo' ? 0x62b56e : 0xcbd5e1;
    const count = kind === 'goo' ? 12 : 9;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.0 + Math.random() * 2.2;
      this.spawnParticle(
        kind,
        x,
        y + 0.35,
        z,
        Math.cos(a) * spd,
        1.8 + Math.random() * 2.3,
        Math.sin(a) * spd,
        0.5 + Math.random() * 0.3,
        0.26,
        0.07,
        col,
        7.5
      );
    }
  }

  spawnFlyingCoins(
    x: number,
    y: number,
    z: number,
    reward: number,
    camera: THREE.Camera
  ): void {
    const count = Math.min(4, Math.max(1, Math.round(reward / 10)));
    // Project top-left HUD gold counter NDC (-0.72, +0.84) back into world space near camera
    const targetWorld = new THREE.Vector3(-0.72, 0.84, 0.25).unproject(camera);

    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.coinGeom, this.coinMat);
      const start = new THREE.Vector3(
        x + (Math.random() - 0.5) * 0.45,
        y + 0.55,
        z + (Math.random() - 0.5) * 0.45
      );
      const mid = start
        .clone()
        .lerp(targetWorld, 0.38)
        .add(new THREE.Vector3((Math.random() - 0.5) * 1.4, 2.2 + i * 0.35, (Math.random() - 0.5) * 1.4));
      mesh.position.copy(start);
      this.group.add(mesh);
      this.coins.push({
        mesh,
        startPos: start,
        midPos: mid,
        endPos: targetWorld.clone(),
        age: -i * 0.06,
        duration: 0.72,
      });
    }
  }

  update(dt: number): void {
    // Particles
    for (const p of this.particles) {
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const t = p.age / p.life;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if ((p.kind === 'bone' || p.kind === 'goo') && p.y < 0.08) {
        p.y = 0.08;
        p.vy *= -0.3;
        p.vx *= 0.65;
        p.vz *= 0.65;
      }
      p.sprite.position.set(p.x, p.y, p.z);
      const sz = THREE.MathUtils.lerp(p.size0, p.size1, t);
      p.sprite.scale.set(sz, sz, 1);

      const mat = p.sprite.material as THREE.SpriteMaterial;
      if (p.kind === 'mist') {
        mat.opacity = Math.sin(t * Math.PI) * 0.24;
      } else if (p.kind === 'smoke' || p.kind === 'dust') {
        mat.opacity = (1 - t) * 0.42;
      } else {
        mat.opacity = 1 - t * t;
      }
    }

    // Scorch decals
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const s = this.scorches[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.group.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.scorches.splice(i, 1);
      } else if (s.age > s.life * 0.55) {
        const fade = 1 - (s.age - s.life * 0.55) / (s.life * 0.45);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.78 * fade;
      }
    }

    // Lightning bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      if (b.age >= b.life) {
        this.group.remove(b.line);
        this.group.remove(b.coreLine);
        b.line.geometry.dispose();
        b.coreLine.geometry.dispose();
        (b.line.material as THREE.Material).dispose();
        (b.coreLine.material as THREE.Material).dispose();
        this.bolts.splice(i, 1);
      } else {
        const a = 1 - b.age / b.life;
        (b.line.material as THREE.LineBasicMaterial).opacity = a;
        (b.coreLine.material as THREE.LineBasicMaterial).opacity = a;
      }
    }

    // Slash arcs
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const sl = this.slashes[i];
      sl.age += dt;
      if (sl.age >= sl.life) {
        this.group.remove(sl.mesh);
        sl.mesh.geometry.dispose();
        (sl.mesh.material as THREE.Material).dispose();
        this.slashes.splice(i, 1);
      } else {
        const t = sl.age / sl.life;
        sl.mesh.scale.setScalar(1 + t * 0.55);
        (sl.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      }
    }

    // Flying gold coins
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.age += dt;
      if (c.age < 0) continue;
      const t = c.age / c.duration;
      if (t >= 1) {
        this.group.remove(c.mesh);
        this.coins.splice(i, 1);
        continue;
      }
      // Quadratic Bezier toward HUD gold corner
      const u = 1 - t;
      c.mesh.position.set(
        u * u * c.startPos.x + 2 * u * t * c.midPos.x + t * t * c.endPos.x,
        u * u * c.startPos.y + 2 * u * t * c.midPos.y + t * t * c.endPos.y,
        u * u * c.startPos.z + 2 * u * t * c.midPos.z + t * t * c.endPos.z
      );
      c.mesh.rotation.y += dt * 16;
      c.mesh.rotation.x = Math.sin(t * Math.PI * 2) * 0.8;
      c.mesh.scale.setScalar(Math.max(0.2, 1 - t * 0.55));
    }
  }
}
