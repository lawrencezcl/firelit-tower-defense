import * as THREE from 'three';
import { SoundEngine } from '../audio/SoundEngine';
import { TOWER_DEFS } from '../core/constants';
import { clamp, damp, dist2D } from '../core/math';
import type { HudSnapshot, TowerType } from '../core/types';
import { LightingPool, type BrazierLightSource } from '../render/LightingPool';
import { ParticleSystem } from '../render/ParticleSystem';
import { PostProcessPipeline } from '../render/PostProcess';
import { createGlowSpriteTexture } from '../render/textures';
import { DioramaBuilder } from '../world/DioramaBuilder';
import { TowerVisual } from '../world/TowerMesh';
import { EnemyVisual, FootmanVisual } from '../world/UnitMesh';
import { BattleSim } from './BattleSim';

interface ProjectileVisual {
  group: THREE.Group;
  prevPos: THREE.Vector3;
}

export class GameApp {
  readonly sim = new BattleSim();
  readonly sound = new SoundEngine();

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly post: PostProcessPipeline;
  private readonly lighting: LightingPool;
  private readonly particles = new ParticleSystem();
  private readonly diorama = new DioramaBuilder();

  private readonly towersGroup = new THREE.Group();
  private readonly unitsGroup = new THREE.Group();
  private readonly projectilesGroup = new THREE.Group();

  private readonly towerVisuals = new Map<string, TowerVisual>();
  private readonly footmanVisuals = new Map<string, FootmanVisual>();
  private readonly enemyVisuals = new Map<string, EnemyVisual>();
  private readonly projVisuals = new Map<string, ProjectileVisual>();

  private readonly rangeRing: THREE.Mesh;
  private readonly rallyPreviewRing: THREE.Mesh;
  private readonly glowTex = createGlowSpriteTexture();

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2(99, 99);

  // Camera & Focus tracking
  private readonly focusPos = new THREE.Vector3(0, 0.4, 0);
  private camZoom = 1.0;
  private shakeAmp = 0;

  // Selection & UI states
  hoveredPadId: string | null = null;
  selectedPadId: string | null = null;
  quickPlaceType: TowerType | null = null;
  rallyModeTowerId: string | null = null;
  speedMultiplier: 1 | 2 = 1;

  private elapsed = 0;
  private coldFade = 0;
  private mistTimer = 0;
  private emberTimer = 0;
  private lastLevelLoaded = -1;
  private rafId = 0;
  private lastFrameMs = 0;
  private onHudUpdate: (snap: HudSnapshot) => void;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.canvas = canvas;
    this.onHudUpdate = onHudUpdate;

    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(1); // PostProcess manages full DPR render targets cleanly
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.autoClear = true;

    this.camera = new THREE.PerspectiveCamera(24, w / Math.max(1, h), 16, 140);
    this.updateCameraTransform(0.016);

    this.scene.background = new THREE.Color(0x090e1a);
    this.scene.fog = new THREE.FogExp2(0x090e1a, 0.011);

    this.post = new PostProcessPipeline(this.renderer, w, h, dpr);
    this.lighting = new LightingPool(this.scene);

    this.scene.add(this.diorama.root);
    this.scene.add(this.towersGroup);
    this.scene.add(this.unitsGroup);
    this.scene.add(this.projectilesGroup);
    this.scene.add(this.particles.group);

    // Ground range indicator ring
    this.rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0xffc663,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeRing.rotation.x = -Math.PI / 2;
    this.rangeRing.visible = false;
    this.scene.add(this.rangeRing);

    this.rallyPreviewRing = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0x7ae2ff,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rallyPreviewRing.rotation.x = -Math.PI / 2;
    this.rallyPreviewRing.visible = false;
    this.scene.add(this.rallyPreviewRing);

    this.rebuildDioramaForCurrentLevel();
  }

  start(): void {
    this.lastFrameMs = performance.now();
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
      this.lastFrameMs = now;
      this.frame(rawDt);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.post.dispose();
    this.renderer.dispose();
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.post.resize(w, h, dpr);
  }

  private rebuildDioramaForCurrentLevel(): void {
    this.lastLevelLoaded = this.sim.levelNumber;
    this.clearDynamicVisuals();
    this.diorama.build(this.sim.currentLevel);
    const pal = this.sim.currentLevel.palette;
    this.scene.background = new THREE.Color(pal.fogColor);
    (this.scene.fog as THREE.FogExp2).color.setHex(pal.fogColor);
    this.lighting.applyPalette(pal);
    const bPos = this.diorama.getBeaconLightPosition();
    this.lighting.setBeaconPosition(bPos.x, bPos.y, bPos.z);
    this.selectedPadId = null;
    this.hoveredPadId = null;
    this.rallyModeTowerId = null;
  }

  private clearDynamicVisuals(): void {
    for (const tv of this.towerVisuals.values()) tv.dispose(this.towersGroup);
    this.towerVisuals.clear();
    for (const fv of this.footmanVisuals.values()) this.unitsGroup.remove(fv.root);
    this.footmanVisuals.clear();
    for (const ev of this.enemyVisuals.values()) this.unitsGroup.remove(ev.root);
    this.enemyVisuals.clear();
    for (const pv of this.projVisuals.values()) this.projectilesGroup.remove(pv.group);
    this.projVisuals.clear();
    this.particles.clearTransient();
  }

  private frame(rawDt: number): void {
    const simDt = this.sim.phase === 'playing' ? rawDt * this.speedMultiplier : rawDt;
    this.elapsed += rawDt;

    // Step simulation (sub-step cleanly at 2x speed)
    const steps = this.speedMultiplier === 2 && this.sim.phase === 'playing' ? 2 : 1;
    for (let s = 0; s < steps; s++) {
      this.sim.step(simDt / steps);
      this.processSimEvents();
    }

    if (this.lastLevelLoaded !== this.sim.levelNumber) {
      this.rebuildDioramaForCurrentLevel();
    }

    // Handle crumble / rebuild animation
    if (this.sim.phase === 'transition_crumble') {
      const p = clamp(this.sim.transitionTimer / this.sim.transitionDuration, 0, 1);
      this.diorama.updateTransition('crumble', p);
    } else if (this.sim.phase === 'transition_build') {
      const p = clamp(this.sim.transitionTimer / this.sim.transitionDuration, 0, 1);
      this.diorama.updateTransition('build', p);
    } else {
      this.diorama.updateTransition('none', 0);
    }

    // Dramatic cold moonlight fade if beacon extinguished
    const targetCold = this.sim.phase === 'gameover' ? 1.0 : 0.0;
    this.coldFade = damp(this.coldFade, targetCold, 2.2, rawDt);

    // Sync 3D visuals with simulation
    this.syncTowers();
    this.syncFootmen();
    this.syncEnemies();
    this.syncProjectiles();

    // Embers, low hollow mist, and atmospheric audio
    this.emitAtmosphere(rawDt);
    this.particles.update(rawDt);

    // Update smooth isometric camera & multi-tier lighting pool
    this.updateCameraTransform(rawDt);
    this.updateLighting(rawDt);
    this.updateRangeIndicators();

    const beaconRatio = this.sim.lives / this.sim.maxLives;
    this.diorama.update(this.elapsed, beaconRatio, this.coldFade, this.hoveredPadId, this.selectedPadId);

    this.sound.updateAmbient(rawDt, 1 + this.sim.towers.length);

    // Render 90s hand-drawn cel + depth-aware tilt-shift frame
    this.post.render(this.scene, this.camera, this.focusPos, this.elapsed, this.coldFade);

    // Push HUD snapshot
    this.onHudUpdate(this.buildHudSnapshot());
  }

  private processSimEvents(): void {
    const events = this.sim.drainEvents();
    for (const ev of events) {
      switch (ev.type) {
        case 'arrow_fire':
          this.sound.playBowFire(ev.x);
          break;
        case 'arrow_hit':
          this.sound.playArrowHit(ev.x);
          break;
        case 'cannon_fire':
          this.sound.playCannonFire(ev.x);
          this.lighting.triggerFlash(ev.x, ev.y, ev.z, 0xffaa44, 34.0, 10.0, 0.14);
          this.particles.spawnMuzzleSmoke(ev.x, ev.y, ev.z, ev.tx ?? 0, ev.tz ?? 1);
          this.shakeAmp = Math.max(this.shakeAmp, 0.09);
          break;
        case 'cannon_boom':
          this.sound.playExplosion(ev.x);
          this.lighting.triggerFlash(ev.x, ev.y + 0.7, ev.z, 0xff8c2b, 68.0, 16.0, 0.34);
          this.particles.spawnExplosion(ev.x, ev.y, ev.z, ev.amount ?? 2.2);
          this.shakeAmp = Math.max(this.shakeAmp, 0.24);
          break;
        case 'lightning_bolt':
          this.sound.playLightning(ev.x);
          this.lighting.triggerFlash(ev.x, ev.y + 0.8, ev.z, 0x7ce6ff, 52.0, 14.0, 0.24);
          if (ev.chainPoints) {
            this.particles.spawnChainLightning(ev.chainPoints);
          }
          break;
        case 'sword_clash':
          this.sound.playSwordClash(ev.x);
          this.particles.spawnSwordClash(ev.x, ev.y, ev.z, ev.amount ?? 0);
          break;
        case 'tower_build_start':
        case 'tower_upgrade':
          this.sound.playBuildHammer(ev.x);
          this.particles.spawnDustPuff(ev.x, ev.y, ev.z, 9);
          break;
        case 'tower_build_done':
          this.particles.spawnDustPuff(ev.x, ev.y, ev.z, 6);
          break;
        case 'tower_sell':
          this.sound.playCoin(ev.x);
          this.particles.spawnDustPuff(ev.x, ev.y, ev.z, 7);
          break;
        case 'enemy_die':
          this.sound.playMonsterDeath(ev.x, ev.enemyType === 'rat' || ev.enemyType === 'bat');
          this.sound.playCoin(ev.x);
          this.particles.spawnDeathBurst(
            ev.x,
            ev.y,
            ev.z,
            ev.enemyType === 'slime' || ev.enemyType === 'small_slime' ? 'goo' : 'bone'
          );
          this.particles.spawnFlyingCoins(ev.x, ev.y, ev.z, ev.amount ?? 12, this.camera);
          break;
        case 'slime_split':
          this.particles.spawnDeathBurst(ev.x, ev.y, ev.z, 'goo');
          break;
        case 'wave_start':
          this.sound.playWarHorn();
          break;
        case 'boss_enter':
          this.sound.playWarHorn();
          this.shakeAmp = Math.max(this.shakeAmp, 0.28);
          break;
        case 'boss_step':
          this.sound.playBossStep(ev.x);
          this.shakeAmp = Math.max(this.shakeAmp, 0.14);
          break;
        case 'level_crumble':
          this.particles.spawnDustPuff(0, 0.2, 0, 16);
          this.shakeAmp = Math.max(this.shakeAmp, 0.3);
          break;
        case 'level_rebuild':
          this.particles.spawnDustPuff(0, 0.2, 0, 16);
          break;
        case 'enemy_leak':
          this.shakeAmp = Math.max(this.shakeAmp, 0.2);
          break;
      }
    }
  }

  private syncTowers(): void {
    const activeIds = new Set(this.sim.towers.map((t) => t.id));
    for (const [id, vis] of this.towerVisuals) {
      if (!activeIds.has(id)) {
        vis.dispose(this.towersGroup);
        this.towerVisuals.delete(id);
      }
    }
    for (const t of this.sim.towers) {
      let vis = this.towerVisuals.get(t.id);
      if (!vis) {
        vis = new TowerVisual(t);
        this.towersGroup.add(vis.root);
        this.towerVisuals.set(t.id, vis);
      }
      const showFlag =
        t.type === 'guard' &&
        (this.selectedPadId === t.padId || this.hoveredPadId === t.padId || this.rallyModeTowerId === t.id);
      vis.update(t, this.elapsed, showFlag);
    }
  }

  private syncFootmen(): void {
    const activeIds = new Set(this.sim.footmen.map((f) => f.id));
    for (const [id, vis] of this.footmanVisuals) {
      if (!activeIds.has(id)) {
        this.unitsGroup.remove(vis.root);
        this.footmanVisuals.delete(id);
      }
    }
    for (const f of this.sim.footmen) {
      let vis = this.footmanVisuals.get(f.id);
      if (!vis) {
        const owner = this.sim.getTowerById(f.towerId);
        vis = new FootmanVisual(owner?.tier ?? 1);
        this.unitsGroup.add(vis.root);
        this.footmanVisuals.set(f.id, vis);
      }
      vis.update(f, this.camera.quaternion);
    }
  }

  private syncEnemies(): void {
    const activeIds = new Set(this.sim.enemies.map((e) => e.id));
    for (const [id, vis] of this.enemyVisuals) {
      if (!activeIds.has(id)) {
        this.unitsGroup.remove(vis.root);
        this.enemyVisuals.delete(id);
      }
    }
    for (const e of this.sim.enemies) {
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        vis = new EnemyVisual(e);
        this.unitsGroup.add(vis.root);
        this.enemyVisuals.set(e.id, vis);
      }
      vis.update(e, this.elapsed, this.camera.quaternion);
    }
  }

  private syncProjectiles(): void {
    const activeIds = new Set(this.sim.projectiles.map((p) => p.id));
    for (const [id, pv] of this.projVisuals) {
      if (!activeIds.has(id)) {
        this.projectilesGroup.remove(pv.group);
        this.projVisuals.delete(id);
      }
    }
    for (const p of this.sim.projectiles) {
      let pv = this.projVisuals.get(p.id);
      if (!pv) {
        const g = new THREE.Group();
        if (p.kind === 'arrow') {
          const shaft = new THREE.Mesh(
            new THREE.CylinderGeometry(0.02, 0.02, 0.56, 4),
            new THREE.MeshBasicMaterial({ color: 0x8b6742 })
          );
          shaft.rotation.x = Math.PI / 2;
          const tip = new THREE.Mesh(
            new THREE.ConeGeometry(0.055, 0.14, 5),
            new THREE.MeshBasicMaterial({ color: 0xffb338 })
          );
          tip.rotation.x = Math.PI / 2;
          tip.position.z = 0.28;
          const glow = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: this.glowTex,
              color: 0xff9b36,
              transparent: true,
              opacity: 0.9,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          );
          glow.position.z = 0.28;
          glow.scale.set(0.55, 0.55, 1);
          g.add(shaft, tip, glow);
        } else {
          const shell = new THREE.Mesh(
            new THREE.SphereGeometry(0.22, 8, 7),
            new THREE.MeshBasicMaterial({ color: 0x202530 })
          );
          const fuse = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: this.glowTex,
              color: 0xff9436,
              transparent: true,
              opacity: 0.85,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          );
          fuse.position.y = 0.18;
          fuse.scale.set(0.6, 0.6, 1);
          g.add(shell, fuse);
        }
        g.position.set(p.x, p.y, p.z);
        this.projectilesGroup.add(g);
        pv = { group: g, prevPos: new THREE.Vector3(p.x, p.y, p.z) };
        this.projVisuals.set(p.id, pv);
      }

      const nextPos = new THREE.Vector3(p.x, p.y, p.z);
      if (p.kind === 'arrow' && nextPos.distanceToSquared(pv.prevPos) > 0.0001) {
        pv.group.position.copy(nextPos);
        const dir = nextPos.clone().sub(pv.prevPos).normalize();
        pv.group.lookAt(nextPos.clone().add(dir));
        if (Math.random() < 0.45) {
          this.particles.spawnEmber(p.x, p.y, p.z, 0.42);
        }
      } else {
        pv.group.position.copy(nextPos);
      }
      pv.prevPos.copy(nextPos);
    }
  }

  private emitAtmosphere(dt: number): void {
    if (this.coldFade > 0.75) return;

    this.emberTimer -= dt;
    if (this.emberTimer <= 0) {
      this.emberTimer = 0.11;
      const b = this.diorama.getBeaconLightPosition();
      this.particles.spawnEmber(b.x, b.y + 0.3, b.z, 1.35);

      for (const t of this.sim.towers) {
        if (t.buildProgress < 1 || t.type === 'storm') continue;
        if (Math.random() < 0.5) {
          const tv = this.towerVisuals.get(t.id);
          const info = tv?.getBrazierWorldOffset(t.tier);
          this.particles.spawnEmber(t.x, t.y + (info?.y ?? 1.8), t.z, 0.65);
        }
      }
    }

    this.mistTimer -= dt;
    if (this.mistTimer <= 0) {
      this.mistTimer = 0.65;
      const pts = this.diorama.hollowMistPoints;
      if (pts.length > 0) {
        const pt = pts[Math.floor(Math.random() * pts.length)];
        this.particles.spawnHollowMist(pt.x, pt.y, pt.z, this.sim.currentLevel.palette.hemiSky);
      }
    }
  }

  private updateCameraTransform(dt: number): void {
    // Compute gentle battle centroid without jumping or hunting
    let targetX = 0;
    let targetZ = 0;
    let totalW = 0;
    let bossPresent = false;
    for (const e of this.sim.enemies) {
      if (e.dying) continue;
      if (e.isBoss) bossPresent = true;
      const w = e.isBoss ? 4.0 : 1.0;
      targetX += e.x * w;
      targetZ += e.z * w;
      totalW += w;
    }
    if (totalW > 0) {
      targetX = clamp((targetX / totalW) * 0.38, -3.6, 3.6);
      targetZ = clamp((targetZ / totalW) * 0.38, -2.5, 2.5);
    }

    this.focusPos.x = damp(this.focusPos.x, targetX, 1.4, dt);
    this.focusPos.z = damp(this.focusPos.z, targetZ, 1.4, dt);
    this.focusPos.y = 0.45;

    const aspect = this.camera.aspect || 1.6;
    // Automatically pull back smoothly on narrow portrait mobile screens so entire pass fits!
    const portraitScale = aspect < 1 ? clamp(1.36 / Math.max(0.55, aspect), 1.35, 1.92) : clamp(1.25 / aspect, 1.0, 1.25);

    const isTransition = this.sim.phase === 'transition_crumble' || this.sim.phase === 'transition_build';
    const targetZoom = isTransition ? 1.18 : bossPresent ? 0.89 : 1.0;
    this.camZoom = damp(this.camZoom, targetZoom, 2.2, dt);

    this.shakeAmp = Math.max(0, this.shakeAmp - dt * 0.9);
    const sx = (Math.random() - 0.5) * this.shakeAmp;
    const sy = (Math.random() - 0.5) * this.shakeAmp;

    const distScale = portraitScale * this.camZoom;
    this.camera.position.set(
      this.focusPos.x + 21.5 * distScale + sx,
      25.0 * distScale + sy,
      this.focusPos.z + 23.0 * distScale
    );
    this.camera.lookAt(this.focusPos.x + sx * 0.3, this.focusPos.y, this.focusPos.z + sy * 0.3);
  }

  private updateLighting(dt: number): void {
    const braziers: BrazierLightSource[] = [];
    for (const t of this.sim.towers) {
      if (t.buildProgress < 0.4) continue;
      const tv = this.towerVisuals.get(t.id);
      const off = tv?.getBrazierWorldOffset(t.tier) ?? {
        y: 1.9,
        color: 0xff993d,
        intensity: 4.5,
        distance: 10,
      };
      braziers.push({
        id: t.id,
        x: t.x,
        y: t.y + off.y,
        z: t.z,
        color: off.color,
        baseIntensity: off.intensity * t.buildProgress,
        distance: off.distance,
      });
    }

    const torchMonsters = this.sim.enemies
      .filter((e) => !e.dying && e.hasTorch)
      .sort((a, b) => b.pathDist - a.pathDist)
      .slice(0, 2)
      .map((e) => ({ x: e.x, y: e.y + 0.85, z: e.z }));

    this.lighting.update(
      dt,
      this.sim.lives / this.sim.maxLives,
      this.coldFade,
      this.focusPos,
      braziers,
      torchMonsters
    );
  }

  private updateRangeIndicators(): void {
    const activePadId = this.selectedPadId ?? this.hoveredPadId;
    if (!activePadId) {
      this.rangeRing.visible = false;
      this.rallyPreviewRing.visible = false;
      return;
    }

    const pad = this.sim.getPadById(activePadId);
    const tower = this.sim.getTowerOnPad(activePadId);
    if (!pad) {
      this.rangeRing.visible = false;
      this.rallyPreviewRing.visible = false;
      return;
    }

    let range = 0;
    let color = 0xffc663;
    if (tower) {
      range = TOWER_DEFS[tower.type].tiers[tower.tier - 1].range;
      color = tower.type === 'storm' ? 0x7be4ff : 0xffc663;
    } else if (this.quickPlaceType) {
      range = TOWER_DEFS[this.quickPlaceType].tiers[0].range;
      color = this.quickPlaceType === 'storm' ? 0x7be4ff : 0xffc663;
    } else {
      range = TOWER_DEFS.archer.tiers[0].range;
    }

    this.rangeRing.visible = true;
    this.rangeRing.position.set(pad.x, 0.08, pad.z);
    this.rangeRing.scale.setScalar(range);
    (this.rangeRing.material as THREE.MeshBasicMaterial).color.setHex(color);

    if (tower && tower.type === 'guard' && this.rallyModeTowerId === tower.id) {
      this.rallyPreviewRing.visible = true;
      this.rallyPreviewRing.position.set(tower.x, 0.09, tower.z);
      this.rallyPreviewRing.scale.setScalar(range);
    } else {
      this.rallyPreviewRing.visible = false;
    }
  }

  // ---- Picking & Player Actions ----

  private setRayFromClient(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
  }

  handleHover(clientX: number, clientY: number): void {
    this.setRayFromClient(clientX, clientY);
    const pickTargets: THREE.Object3D[] = [...this.diorama.padPickMeshes];
    for (const tv of this.towerVisuals.values()) {
      pickTargets.push(...tv.pickMeshes);
    }
    const hits = this.raycaster.intersectObjects(pickTargets, false);
    if (hits.length > 0 && hits[0].object.userData?.padId) {
      this.hoveredPadId = hits[0].object.userData.padId as string;
      this.canvas.style.cursor = 'pointer';
    } else {
      this.hoveredPadId = null;
      this.canvas.style.cursor = this.rallyModeTowerId ? 'crosshair' : 'default';
    }
  }

  handleTapOrClick(clientX: number, clientY: number): void {
    this.sound.unlock();
    if (this.sim.phase !== 'playing') return;

    this.setRayFromClient(clientX, clientY);

    // If moving rally flag for a Guard Post, intersect terrain/road!
    if (this.rallyModeTowerId) {
      const roadHits = this.raycaster.intersectObjects(this.diorama.terrainPickMeshes, false);
      if (roadHits.length > 0) {
        const pt = roadHits[0].point;
        this.sim.setGuardRally(this.rallyModeTowerId, pt.x, pt.z);
        this.rallyModeTowerId = null;
        return;
      }
    }

    const pickTargets: THREE.Object3D[] = [...this.diorama.padPickMeshes];
    for (const tv of this.towerVisuals.values()) {
      pickTargets.push(...tv.pickMeshes);
    }
    const hits = this.raycaster.intersectObjects(pickTargets, false);
    if (hits.length > 0 && hits[0].object.userData?.padId) {
      const padId = hits[0].object.userData.padId as string;
      const existing = this.sim.getTowerOnPad(padId);
      if (!existing && this.quickPlaceType) {
        if (this.sim.buildTower(padId, this.quickPlaceType)) {
          this.selectedPadId = padId;
          this.quickPlaceType = null;
          return;
        }
      }
      this.selectedPadId = padId;
      return;
    }

    // Clicked open terrain -> deselect menus
    this.selectedPadId = null;
    this.rallyModeTowerId = null;
  }

  selectPadOrCycle(delta: number): void {
    const pads = this.sim.pads;
    if (pads.length === 0) return;
    if (!this.selectedPadId) {
      this.selectedPadId = pads[0].id;
      return;
    }
    const idx = pads.findIndex((p) => p.id === this.selectedPadId);
    const next = (idx + delta + pads.length) % pads.length;
    this.selectedPadId = pads[next].id;
  }

  selectPadDirectionally(dx: number, dz: number): void {
    const pads = this.sim.pads;
    if (pads.length === 0) return;
    if (!this.selectedPadId) {
      this.selectedPadId = pads[0].id;
      return;
    }
    const cur = this.sim.getPadById(this.selectedPadId);
    if (!cur) return;
    let bestId = cur.id;
    let bestScore = Infinity;
    for (const p of pads) {
      if (p.id === cur.id) continue;
      const vx = p.x - cur.x;
      const vz = p.z - cur.z;
      const dot = vx * dx + vz * dz;
      if (dot <= 0.4) continue;
      const d = dist2D(cur.x, cur.z, p.x, p.z);
      if (d < bestScore) {
        bestScore = d;
        bestId = p.id;
      }
    }
    this.selectedPadId = bestId;
  }

  triggerHotkeyBuild(type: TowerType): void {
    this.sound.unlock();
    if (this.sim.phase !== 'playing') return;
    if (this.selectedPadId) {
      const existing = this.sim.getTowerOnPad(this.selectedPadId);
      if (!existing) {
        if (this.sim.buildTower(this.selectedPadId, type)) {
          this.quickPlaceType = null;
        }
        return;
      }
    }
    this.quickPlaceType = this.quickPlaceType === type ? null : type;
  }

  worldToScreen(wx: number, wy: number, wz: number): { x: number; y: number } {
    const v = new THREE.Vector3(wx, wy, wz).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (v.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-v.y * 0.5 + 0.5) * rect.height,
    };
  }

  private buildHudSnapshot(): HudSnapshot {
    const banner = this.sim.getBanner();
    const boss = this.sim.enemies.find((e) => !e.dying && e.isBoss);
    let selected: HudSnapshot['selected'] = null;
    if (this.selectedPadId && this.sim.phase === 'playing') {
      const pad = this.sim.getPadById(this.selectedPadId);
      if (pad) {
        const tower = this.sim.getTowerOnPad(pad.id);
        const scr = this.worldToScreen(pad.x, tower ? 1.6 : 0.4, pad.z);
        selected = {
          kind: tower ? 'tower' : 'pad',
          padId: pad.id,
          tower,
          screenX: scr.x,
          screenY: scr.y,
          worldX: pad.x,
          worldZ: pad.z,
        };
      }
    }

    return {
      phase: this.sim.phase,
      lives: this.sim.lives,
      maxLives: this.sim.maxLives,
      gold: this.sim.gold,
      wave: this.sim.wave,
      levelNumber: this.sim.levelNumber,
      levelName: this.sim.currentLevel.palette.name,
      levelSubtitle: this.sim.currentLevel.palette.subtitle,
      kills: this.sim.kills,
      score: this.sim.score,
      waveActive: this.sim.waveActive,
      nextWaveCountdown: this.sim.nextWaveCountdown,
      earlyBonusPreview: this.sim.getEarlyBonusPreview(),
      bossActive: Boolean(boss),
      bossHpRatio: boss ? boss.hp / boss.maxHp : 0,
      bossName: 'Dread Bone Giant',
      speedMultiplier: this.speedMultiplier,
      muted: this.sound.isMuted(),
      quickPlaceType: this.quickPlaceType,
      rallyModeTowerId: this.rallyModeTowerId,
      selected,
      hoveredPadId: this.hoveredPadId,
      bannerText: banner.text,
      bannerSubtext: banner.subtext,
    };
  }
}
