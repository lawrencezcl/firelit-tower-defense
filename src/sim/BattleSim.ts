import {
  BUILD_DURATION,
  ENEMY_ARCHETYPES,
  FOOTMAN_RESPAWN_TIME,
  INITIAL_GOLD,
  INITIAL_LIVES,
  SELL_REFUND_RATE,
  TOWER_DEFS,
  WAVE_COUNTDOWN_SECONDS,
} from '../core/constants';
import { clamp, computeLeadPoint, dampAngle, dist2D, RoadSpline } from '../core/math';
import type {
  BuildPadSpec,
  EnemyState,
  EnemyType,
  FootmanState,
  GamePhase,
  LevelSpec,
  ProjectileState,
  SimEvent,
  TowerState,
  TowerType,
  WaveSpawnEntry,
} from '../core/types';
import { buildWaveQueue, LEVELS, resolvePadsWithDefaultRally } from '../world/levels';

export class BattleSim {
  phase: GamePhase = 'title';
  levelIndex = 0;
  levelNumber = 1;
  currentLevel: LevelSpec = LEVELS[0];
  roadSpline: RoadSpline;
  pads: BuildPadSpec[] = [];

  lives = INITIAL_LIVES;
  maxLives = INITIAL_LIVES;
  gold = INITIAL_GOLD;
  wave = 0;
  kills = 0;
  score = 0;

  waveQueue: WaveSpawnEntry[] = [];
  spawnTimer = 0;
  nextWaveCountdown = 1.6;
  waveActive = false;

  transitionTimer = 0;
  transitionDuration = 1.4;
  gameOverBeatTimer = 0;
  private lastTransitionedBossWave = 0;

  towers: TowerState[] = [];
  footmen: FootmanState[] = [];
  enemies: EnemyState[] = [];
  projectiles: ProjectileState[] = [];

  private nextId = 1;
  private bannerText: string | null = null;
  private bannerSubtext: string | null = null;
  private bannerTimer = 0;
  private pendingEvents: SimEvent[] = [];

  constructor() {
    this.roadSpline = new RoadSpline(this.currentLevel.roadWaypoints);
    this.loadLevel(0);
  }

  private uid(prefix: string): string {
    return `${prefix}_${this.nextId++}`;
  }

  drainEvents(): SimEvent[] {
    if (this.pendingEvents.length === 0) return [];
    const copy = this.pendingEvents;
    this.pendingEvents = [];
    return copy;
  }

  getBanner(): { text: string | null; subtext: string | null } {
    return this.bannerTimer > 0
      ? { text: this.bannerText, subtext: this.bannerSubtext }
      : { text: null, subtext: null };
  }

  showBanner(text: string, subtext: string, duration = 3.2): void {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerTimer = duration;
  }

  loadLevel(levelIdx: number): void {
    this.levelIndex = ((levelIdx % LEVELS.length) + LEVELS.length) % LEVELS.length;
    this.currentLevel = LEVELS[this.levelIndex];
    this.roadSpline = new RoadSpline(this.currentLevel.roadWaypoints);
    this.pads = resolvePadsWithDefaultRally(this.currentLevel);
    this.towers = [];
    this.footmen = [];
    this.enemies = [];
    this.projectiles = [];
    this.waveQueue = [];
    this.waveActive = false;
  }

  startNewGame(startLevelIdx = 0): void {
    const idx = Math.max(0, Math.min(3, Math.floor(Number.isFinite(startLevelIdx) ? startLevelIdx : 0)));
    this.lives = INITIAL_LIVES;
    this.maxLives = INITIAL_LIVES;
    this.gold = INITIAL_GOLD + idx * 170;
    this.wave = idx * 5;
    this.kills = 0;
    this.score = 0;
    this.levelNumber = idx + 1;
    this.gameOverBeatTimer = 0;
    this.lastTransitionedBossWave = this.wave;
    this.loadLevel(idx);
    this.phase = 'playing';
    this.nextWaveCountdown = 2.0;
    this.showBanner(this.currentLevel.palette.name, this.currentLevel.palette.subtitle, 3.6);
  }

  getPadById(padId: string): BuildPadSpec | undefined {
    return this.pads.find((p) => p.id === padId);
  }

  getTowerOnPad(padId: string): TowerState | undefined {
    return this.towers.find((t) => t.padId === padId);
  }

  getTowerById(towerId: string): TowerState | undefined {
    return this.towers.find((t) => t.id === towerId);
  }

  canBuild(padId: string, type: TowerType): boolean {
    if (this.phase !== 'playing') return false;
    const pad = this.getPadById(padId);
    if (!pad || this.getTowerOnPad(padId)) return false;
    const cost = TOWER_DEFS[type].tiers[0].cost;
    return this.gold >= cost;
  }

  buildTower(padId: string, type: TowerType): TowerState | null {
    if (!this.canBuild(padId, type)) return null;
    const pad = this.getPadById(padId)!;
    const stats = TOWER_DEFS[type].tiers[0];
    this.gold -= stats.cost;

    const rally = pad.defaultRally ?? { x: pad.x, z: pad.z };
    const tower: TowerState = {
      id: this.uid('twr'),
      padId: pad.id,
      type,
      tier: 1,
      x: pad.x,
      y: pad.y,
      z: pad.z,
      buildProgress: 0,
      cooldownTimer: 0.2,
      aimYaw: Math.atan2(rally.x - pad.x, rally.z - pad.z),
      chargeProgress: 0,
      recoil: 0,
      attackAnim: 0,
      rallyX: rally.x,
      rallyZ: rally.z,
      totalInvested: stats.cost,
      kills: 0,
    };
    this.towers.push(tower);

    if (type === 'guard') {
      this.syncGuardFootmen(tower, true);
    }

    this.pendingEvents.push({
      type: 'tower_build_start',
      x: tower.x,
      y: tower.y,
      z: tower.z,
      towerType: type,
    });
    return tower;
  }

  canUpgrade(towerId: string): boolean {
    if (this.phase !== 'playing') return false;
    const t = this.getTowerById(towerId);
    if (!t || t.tier >= 3) return false;
    const nextStats = TOWER_DEFS[t.type].tiers[t.tier as 1 | 2];
    return this.gold >= nextStats.cost;
  }

  upgradeTower(towerId: string): boolean {
    if (!this.canUpgrade(towerId)) return false;
    const t = this.getTowerById(towerId)!;
    const nextStats = TOWER_DEFS[t.type].tiers[t.tier as 1 | 2];
    this.gold -= nextStats.cost;
    t.tier = (t.tier + 1) as 2 | 3;
    t.totalInvested += nextStats.cost;
    t.buildProgress = 0.25; // short scaffold hammer upgrade animation!

    if (t.type === 'guard') {
      this.syncGuardFootmen(t, true);
    }

    this.pendingEvents.push({
      type: 'tower_upgrade',
      x: t.x,
      y: t.y,
      z: t.z,
      towerType: t.type,
    });
    return true;
  }

  sellTower(towerId: string): number {
    if (this.phase !== 'playing') return 0;
    const idx = this.towers.findIndex((t) => t.id === towerId);
    if (idx === -1) return 0;
    const t = this.towers[idx];
    const refund = Math.round(t.totalInvested * SELL_REFUND_RATE);
    this.gold += refund;
    this.towers.splice(idx, 1);

    // Disengage & remove belonging footmen
    for (let i = this.footmen.length - 1; i >= 0; i--) {
      const f = this.footmen[i];
      if (f.towerId === towerId) {
        this.disengageFootman(f);
        this.footmen.splice(i, 1);
      }
    }

    this.pendingEvents.push({
      type: 'tower_sell',
      x: t.x,
      y: t.y,
      z: t.z,
      amount: refund,
    });
    return refund;
  }

  setGuardRally(towerId: string, worldX: number, worldZ: number): boolean {
    const t = this.getTowerById(towerId);
    if (!t || t.type !== 'guard') return false;
    const maxR = TOWER_DEFS.guard.tiers[t.tier - 1].range;
    const dx = worldX - t.x;
    const dz = worldZ - t.z;
    const d = Math.hypot(dx, dz);
    let rx = worldX;
    let rz = worldZ;
    if (d > maxR) {
      rx = t.x + (dx / d) * maxR;
      rz = t.z + (dz / d) * maxR;
    }
    // Snap cleanly onto road surface if near road, else clamp toward road corridor
    const nearest = this.roadSpline.nearestPoint(rx, rz);
    if (nearest.absDist > 1.2) {
      rx = nearest.x;
      rz = nearest.z;
    }
    t.rallyX = rx;
    t.rallyZ = rz;
    const myFootmen = this.footmen.filter((f) => f.towerId === t.id);
    for (const f of myFootmen) {
      this.disengageFootman(f);
      const offset = this.computeFootmanSlot(t, f.slotIndex, myFootmen.length);
      f.homeX = offset.x;
      f.homeZ = offset.z;
    }
    return true;
  }

  private computeFootmanSlot(tower: TowerState, index: number, count: number): { x: number; z: number } {
    const near = this.roadSpline.nearestPoint(tower.rallyX, tower.rallyZ);
    const nx = -near.tz;
    const nz = near.tx;
    const spread = count === 2 ? (index === 0 ? -0.42 : 0.42) : (index - 1) * 0.46;
    return {
      x: tower.rallyX + nx * spread,
      z: tower.rallyZ + nz * spread,
    };
  }

  private syncGuardFootmen(tower: TowerState, healAndRefresh: boolean): void {
    const stats = TOWER_DEFS.guard.tiers[tower.tier - 1];
    const desired = stats.soldierCount ?? 2;
    const existing = this.footmen.filter((f) => f.towerId === tower.id);

    for (let i = 0; i < desired; i++) {
      const slotPos = this.computeFootmanSlot(tower, i, desired);
      if (i < existing.length) {
        const f = existing[i];
        f.maxHp = stats.soldierHp ?? 120;
        f.damage = stats.soldierDamage ?? 12;
        f.homeX = slotPos.x;
        f.homeZ = slotPos.z;
        if (healAndRefresh) {
          f.hp = f.maxHp;
          f.alive = true;
          f.respawnTimer = 0;
        }
      } else {
        this.footmen.push({
          id: this.uid('ftm'),
          towerId: tower.id,
          slotIndex: i,
          x: tower.x,
          y: 0.04,
          z: tower.z,
          vx: 0,
          vz: 0,
          yaw: 0,
          homeX: slotPos.x,
          homeZ: slotPos.z,
          hp: stats.soldierHp ?? 120,
          maxHp: stats.soldierHp ?? 120,
          damage: stats.soldierDamage ?? 12,
          alive: true,
          respawnTimer: 0,
          engagedEnemyId: null,
          attackCooldown: 0.2,
          swingAnim: 0,
          hitFlash: 0,
          walkPhase: i * 1.4,
        });
      }
    }
  }

  private disengageFootman(f: FootmanState): void {
    if (f.engagedEnemyId) {
      const e = this.enemies.find((en) => en.id === f.engagedEnemyId);
      if (e && e.engagedFootmanId === f.id) {
        e.engagedFootmanId = null;
      }
      f.engagedEnemyId = null;
    }
  }

  getEarlyBonusPreview(): number {
    if (this.phase !== 'playing') return 0;
    if (!this.waveActive && this.nextWaveCountdown > 0.1) {
      return Math.max(8, Math.round(this.nextWaveCountdown * 4) + 8);
    }
    if (this.waveActive && this.waveQueue.length <= 4 && this.wave >= 1) {
      return 12;
    }
    return 0;
  }

  callNextWaveEarly(): number {
    if (this.phase !== 'playing') return 0;
    // Allow calling early during countdown OR near end of active wave!
    if (this.waveActive && this.waveQueue.length > 4) return 0;

    const bonus = this.getEarlyBonusPreview();
    if (bonus > 0) {
      this.gold += bonus;
    }
    this.startNextWave();
    return bonus;
  }

  private startNextWave(): void {
    this.wave += 1;
    this.waveActive = true;
    this.nextWaveCountdown = WAVE_COUNTDOWN_SECONDS;
    const entries = buildWaveQueue(this.wave);
    this.waveQueue.push(...entries);
    this.spawnTimer = 0.05;

    const isBossWave = this.wave % 5 === 0;
    const spawnPt = this.roadSpline.sampleAtDist(0);
    this.pendingEvents.push({
      type: 'wave_start',
      x: spawnPt.x,
      y: 0.5,
      z: spawnPt.z,
      amount: this.wave,
    });
    if (isBossWave) {
      this.showBanner(`Wave ${this.wave} — Dread Boss`, 'The Bone Giant marches from the dark!', 3.8);
    } else {
      this.showBanner(`Wave ${this.wave}`, this.currentLevel.palette.name, 2.2);
    }
  }

  private spawnEnemy(type: EnemyType, laneBias: number, pathDist = 0): EnemyState {
    const arch = ENEMY_ARCHETYPES[type];
    // Smooth scaling across waves so defense stays tense and fun
    const scale = 1 + Math.max(0, this.wave - 1) * 0.14;
    const hp = Math.round(arch.maxHp * scale);
    const pt = this.roadSpline.sampleAtDist(pathDist, laneBias);
    const y = arch.isFlyer ? 2.05 : 0.04;
    const hasTorch = type === 'skeleton' && (this.nextId % 5 === 0 || this.nextId % 5 === 2);

    const enemy: EnemyState = {
      id: this.uid('enm'),
      type,
      x: pt.x,
      y,
      z: pt.z,
      vx: pt.tx * arch.speed,
      vz: pt.tz * arch.speed,
      yaw: pt.yaw,
      pathDist,
      laneOffset: laneBias,
      hp,
      maxHp: hp,
      speed: arch.speed,
      radius: arch.radius,
      isFlyer: arch.isFlyer,
      isBoss: Boolean(arch.isBoss),
      hasTorch,
      engagedFootmanId: null,
      attackCooldown: 0.3,
      attackAnim: 0,
      hitFlash: 0,
      slowTimer: 0,
      slowFactor: 1,
      knockbackTimer: 0,
      walkPhase: (this.nextId * 0.8) % (Math.PI * 2),
      stepAccumulator: 0,
      dying: false,
      deathTimer: 0,
      reward: arch.reward,
      lifeCost: arch.lifeCost,
      arrowArmor: arch.arrowArmor,
      magicArmor: arch.magicArmor,
      damageToFootman: Math.round(arch.damageToFootman * (1 + Math.max(0, this.wave - 1) * 0.08)),
    };
    this.enemies.push(enemy);
    if (enemy.isBoss) {
      this.pendingEvents.push({
        type: 'boss_enter',
        x: enemy.x,
        y: enemy.y,
        z: enemy.z,
        enemyType: 'boss',
      });
    }
    return enemy;
  }

  step(dt: number): void {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - clampedDt);
    }

    if (this.phase === 'title' || this.phase === 'paused') {
      return;
    }

    if (this.phase === 'gameover') {
      this.gameOverBeatTimer += clampedDt;
      return;
    }

    if (this.phase === 'transition_crumble') {
      this.transitionTimer += clampedDt;
      if (this.transitionTimer >= this.transitionDuration) {
        // Advance to next level!
        this.levelNumber += 1;
        const refundedWarChest = this.towers.reduce((sum, t) => sum + Math.round(t.totalInvested * 0.65), 0);
        this.gold += 170 + refundedWarChest;
        this.lives = Math.min(this.maxLives, this.lives + 2);
        this.loadLevel(this.levelIndex + 1);
        this.phase = 'transition_build';
        this.transitionTimer = 0;
        this.transitionDuration = 1.35;
        this.pendingEvents.push({
          type: 'level_rebuild',
          x: 0,
          y: 0,
          z: 0,
        });
      }
      return;
    }

    if (this.phase === 'transition_build') {
      this.transitionTimer += clampedDt;
      if (this.transitionTimer >= this.transitionDuration) {
        this.phase = 'playing';
        this.nextWaveCountdown = 2.6;
        this.showBanner(this.currentLevel.palette.name, this.currentLevel.palette.subtitle, 3.6);
      }
      return;
    }

    // 1. Wave Spawner & Constant Battle Pacing
    this.updateWaves(clampedDt);

    // 2. Towers (build animations, targeting, predictive leading, firing)
    this.updateTowers(clampedDt);

    // 3. Projectiles (arrows & arcing bombard shells)
    this.updateProjectiles(clampedDt);

    // 4. Footmen (walk to rally, block & duel monsters, respawn)
    this.updateFootmen(clampedDt);

    // 5. Enemies (march along winding road, separation steering, melee attacks, death & splits)
    this.updateEnemies(clampedDt);

    // 6. Check Boss Wave victory transition -> Crumble & Rebuild!
    if (
      this.phase === 'playing' &&
      this.wave > 0 &&
      this.wave % 5 === 0 &&
      this.wave !== this.lastTransitionedBossWave &&
      this.waveQueue.length === 0 &&
      this.enemies.length === 0 &&
      this.lives > 0
    ) {
      this.lastTransitionedBossWave = this.wave;
      this.phase = 'transition_crumble';
      this.transitionTimer = 0;
      this.transitionDuration = 1.45;
      this.showBanner('Stronghold Preserved!', 'Onward to the next mountain pass...', 2.8);
      this.pendingEvents.push({ type: 'level_crumble', x: 0, y: 0, z: 0 });
    }
  }

  private updateWaves(dt: number): void {
    if (this.waveQueue.length > 0) {
      this.spawnTimer -= dt;
      while (this.waveQueue.length > 0 && this.spawnTimer <= 0) {
        const next = this.waveQueue.shift()!;
        this.spawnEnemy(next.type, next.laneBias, 0.15);
        this.spawnTimer += this.waveQueue.length > 0 ? this.waveQueue[0].delayAfterPrev : 0;
      }
      return;
    }

    const livingEnemies = this.enemies.some((e) => !e.dying);
    const isBossWave = this.wave > 0 && this.wave % 5 === 0;
    if (isBossWave) {
      // Wait for boss wave to finish cleanly before crumbling to the next level
      return;
    }

    if (!livingEnemies) {
      this.waveActive = false;
      this.nextWaveCountdown -= dt;
      if (this.nextWaveCountdown <= 0) {
        this.startNextWave();
      }
    } else if (this.wave > 0) {
      // Constant pressure: even while stragglers are finishing, next wave ticks gently down if wave took long
      this.nextWaveCountdown -= dt * 0.28;
      if (this.nextWaveCountdown <= 0) {
        this.startNextWave();
      }
    }
  }

  private updateTowers(dt: number): void {
    for (const t of this.towers) {
      if (t.buildProgress < 1) {
        const wasDone = t.buildProgress >= 1;
        t.buildProgress = Math.min(1, t.buildProgress + dt / BUILD_DURATION);
        if (!wasDone && t.buildProgress >= 1) {
          this.pendingEvents.push({
            type: 'tower_build_done',
            x: t.x,
            y: t.y,
            z: t.z,
            towerType: t.type,
          });
        }
        continue;
      }

      t.recoil = Math.max(0, t.recoil - dt * 4.5);
      t.attackAnim = Math.max(0, t.attackAnim - dt * 3.8);

      if (t.type === 'guard') continue;

      const stats = TOWER_DEFS[t.type].tiers[t.tier - 1];
      t.cooldownTimer = Math.max(0, t.cooldownTimer - dt);
      t.chargeProgress = 1 - clamp(t.cooldownTimer / stats.cooldown, 0, 1);

      const target = this.pickTarget(t, stats.range, TOWER_DEFS[t.type].canHitFlyers);
      if (target) {
        const lead = computeLeadPoint(
          t.x,
          t.y + 1.8,
          t.z,
          target.x,
          target.y + 0.4,
          target.z,
          target.engagedFootmanId ? 0 : target.vx,
          target.engagedFootmanId ? 0 : target.vz,
          stats.projectileSpeed ?? 22
        );
        const targetYaw = Math.atan2(lead.x - t.x, lead.z - t.z);
        t.aimYaw = dampAngle(t.aimYaw, targetYaw, 13, dt);

        if (t.cooldownTimer <= 0) {
          t.cooldownTimer = stats.cooldown;
          t.attackAnim = 1;
          if (t.type === 'archer') {
            this.fireArcherArrow(t, target, lead, stats.damage, stats.projectileSpeed ?? 22);
          } else if (t.type === 'bombard') {
            t.recoil = 1;
            this.fireBombardShell(t, lead, stats.damage, stats.splashRadius ?? 2.2, stats.projectileSpeed ?? 12);
          } else if (t.type === 'storm') {
            this.fireStormLightning(
              t,
              target,
              stats.damage,
              stats.chainCount ?? 2,
              stats.slowFactor ?? 0.6,
              stats.slowDuration ?? 2.0
            );
          }
        }
      }
    }
  }

  private pickTarget(tower: TowerState, range: number, canHitFlyers: boolean): EnemyState | null {
    let best: EnemyState | null = null;
    let bestProgress = -1;
    for (const e of this.enemies) {
      if (e.dying) continue;
      if (e.isFlyer && !canHitFlyers) continue;
      if (dist2D(tower.x, tower.z, e.x, e.z) <= range) {
        if (e.pathDist > bestProgress) {
          bestProgress = e.pathDist;
          best = e;
        }
      }
    }
    return best;
  }

  private fireArcherArrow(
    t: TowerState,
    target: EnemyState,
    lead: { x: number; y: number; z: number },
    damage: number,
    speed: number
  ): void {
    const startY = t.y + 1.85 + t.tier * 0.25;
    const dist = Math.hypot(lead.x - t.x, lead.z - t.z);
    const dur = clamp(dist / speed, 0.1, 0.72);
    this.projectiles.push({
      id: this.uid('prj'),
      kind: 'arrow',
      towerId: t.id,
      x: t.x,
      y: startY,
      z: t.z,
      startX: t.x,
      startY,
      startZ: t.z,
      targetX: lead.x,
      targetY: target.isFlyer ? 2.05 : 0.48,
      targetZ: lead.z,
      targetEnemyId: target.id,
      progress: 0,
      duration: dur,
      arcHeight: 0.45 + dist * 0.08,
      damage,
      splashRadius: 0,
      canHitFlyers: true,
    });
    this.pendingEvents.push({
      type: 'arrow_fire',
      x: t.x,
      y: startY,
      z: t.z,
    });
  }

  private fireBombardShell(
    t: TowerState,
    lead: { x: number; y: number; z: number },
    damage: number,
    splashRadius: number,
    speed: number
  ): void {
    const startY = t.y + 1.35 + t.tier * 0.2;
    const dirX = Math.sin(t.aimYaw);
    const dirZ = Math.cos(t.aimYaw);
    const muzzleX = t.x + dirX * 0.85;
    const muzzleZ = t.z + dirZ * 0.85;
    const dist = Math.hypot(lead.x - muzzleX, lead.z - muzzleZ);
    const dur = clamp(dist / speed, 0.28, 0.95);
    this.projectiles.push({
      id: this.uid('prj'),
      kind: 'shell',
      towerId: t.id,
      x: muzzleX,
      y: startY,
      z: muzzleZ,
      startX: muzzleX,
      startY,
      startZ: muzzleZ,
      targetX: lead.x,
      targetY: 0.14,
      targetZ: lead.z,
      targetEnemyId: null,
      progress: 0,
      duration: dur,
      arcHeight: 1.55 + dist * 0.22,
      damage,
      splashRadius,
      canHitFlyers: false,
    });
    this.pendingEvents.push({
      type: 'cannon_fire',
      x: muzzleX,
      y: startY,
      z: muzzleZ,
      tx: dirX,
      tz: dirZ,
    });
  }

  private fireStormLightning(
    t: TowerState,
    primary: EnemyState,
    damage: number,
    chainCount: number,
    slowFactor: number,
    slowDuration: number
  ): void {
    const startY = t.y + 2.45 + t.tier * 0.36;
    const hitList: EnemyState[] = [primary];
    const points = [
      { x: t.x, y: startY, z: t.z },
      { x: primary.x, y: primary.y + 0.45, z: primary.z },
    ];

    let current = primary;
    for (let c = 1; c < chainCount; c++) {
      let nextBest: EnemyState | null = null;
      let bestD = 3.8;
      for (const candidate of this.enemies) {
        if (candidate.dying || hitList.includes(candidate)) continue;
        const d = dist2D(current.x, current.z, candidate.x, candidate.z);
        if (d < bestD) {
          bestD = d;
          nextBest = candidate;
        }
      }
      if (!nextBest) break;
      hitList.push(nextBest);
      points.push({ x: nextBest.x, y: nextBest.y + 0.45, z: nextBest.z });
      current = nextBest;
    }

    hitList.forEach((enemy, idx) => {
      const falloff = Math.pow(0.8, idx);
      const dmg = damage * falloff * enemy.magicArmor;
      enemy.slowTimer = Math.max(enemy.slowTimer, slowDuration);
      enemy.slowFactor = Math.min(enemy.slowFactor, slowFactor);
      this.applyDamage(enemy, dmg, t.id, false);
    });

    this.pendingEvents.push({
      type: 'lightning_bolt',
      x: primary.x,
      y: primary.y + 0.5,
      z: primary.z,
      chainPoints: points,
    });
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;

      // Track live enemy slightly for arrows so fast enemies don't dodge unfairly
      if (p.kind === 'arrow' && p.targetEnemyId) {
        const target = this.enemies.find((e) => e.id === p.targetEnemyId && !e.dying);
        if (target) {
          p.targetX = target.x;
          p.targetZ = target.z;
          p.targetY = target.isFlyer ? 2.05 : 0.48;
        }
      }

      const u = clamp(p.progress, 0, 1);
      p.x = p.startX + (p.targetX - p.startX) * u;
      p.z = p.startZ + (p.targetZ - p.startZ) * u;
      p.y = p.startY + (p.targetY - p.startY) * u + Math.sin(u * Math.PI) * p.arcHeight;

      if (p.progress >= 1) {
        if (p.kind === 'arrow') {
          let victim = p.targetEnemyId
            ? this.enemies.find((e) => e.id === p.targetEnemyId && !e.dying)
            : undefined;
          if (!victim) {
            victim = this.enemies.find(
              (e) => !e.dying && dist2D(p.targetX, p.targetZ, e.x, e.z) <= 0.85
            );
          }
          if (victim) {
            const dmg = p.damage * victim.arrowArmor;
            this.applyDamage(victim, dmg, p.towerId, true);
            this.pendingEvents.push({
              type: 'arrow_hit',
              x: victim.x,
              y: victim.y + 0.45,
              z: victim.z,
            });
          }
        } else {
          // Bombard shell explosion!
          this.pendingEvents.push({
            type: 'cannon_boom',
            x: p.targetX,
            y: 0.18,
            z: p.targetZ,
            amount: p.splashRadius,
          });
          for (const e of this.enemies) {
            if (e.dying || e.isFlyer) continue;
            const d = dist2D(p.targetX, p.targetZ, e.x, e.z);
            if (d <= p.splashRadius) {
              const falloff = 1 - (d / p.splashRadius) * 0.45;
              this.applyDamage(e, p.damage * falloff, p.towerId, true);
            }
          }
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  private applyDamage(enemy: EnemyState, dmg: number, sourceTowerId: string | null, knockback: boolean): void {
    if (enemy.dying) return;
    enemy.hp -= dmg;
    enemy.hitFlash = 1.0;
    if (knockback && !enemy.isBoss && !enemy.engagedFootmanId) {
      enemy.knockbackTimer = 0.08;
    }

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.dying = true;
      enemy.deathTimer = 0;
      this.gold += enemy.reward;
      this.kills += 1;
      this.score += enemy.reward * 10;

      if (sourceTowerId) {
        const tw = this.getTowerById(sourceTowerId);
        if (tw) tw.kills += 1;
      }

      if (enemy.engagedFootmanId) {
        const f = this.footmen.find((ft) => ft.id === enemy.engagedFootmanId);
        if (f) f.engagedEnemyId = null;
        enemy.engagedFootmanId = null;
      }

      // Slime splits into two smaller slimes!
      if (enemy.type === 'slime') {
        this.spawnEnemy('small_slime', clamp(enemy.laneOffset - 0.36, -0.7, 0.7), Math.max(0.1, enemy.pathDist - 0.15));
        this.spawnEnemy('small_slime', clamp(enemy.laneOffset + 0.36, -0.7, 0.7), Math.min(this.roadSpline.totalLength - 0.4, enemy.pathDist + 0.15));
        this.pendingEvents.push({
          type: 'slime_split',
          x: enemy.x,
          y: enemy.y + 0.3,
          z: enemy.z,
        });
      }

      this.pendingEvents.push({
        type: 'enemy_die',
        x: enemy.x,
        y: enemy.y,
        z: enemy.z,
        enemyType: enemy.type,
        amount: enemy.reward,
      });
    }
  }

  private updateFootmen(dt: number): void {
    for (const f of this.footmen) {
      f.hitFlash = Math.max(0, f.hitFlash - dt * 5.0);
      f.swingAnim = Math.max(0, f.swingAnim - dt * 4.5);

      if (!f.alive) {
        f.respawnTimer -= dt;
        if (f.respawnTimer <= 0) {
          const t = this.getTowerById(f.towerId);
          if (t) {
            f.alive = true;
            f.hp = f.maxHp;
            f.x = t.x;
            f.z = t.z;
            f.engagedEnemyId = null;
          }
        }
        continue;
      }

      // Validate existing melee target
      let target = f.engagedEnemyId
        ? this.enemies.find((e) => e.id === f.engagedEnemyId && !e.dying && !e.isFlyer)
        : undefined;
      if (!target) {
        f.engagedEnemyId = null;
        // Look for an unengaged enemy near home rally first, or join duel against blocked enemy
        let bestScore = Infinity;
        for (const e of this.enemies) {
          if (e.dying || e.isFlyer) continue;
          const dHome = dist2D(f.homeX, f.homeZ, e.x, e.z);
          if (dHome > 2.55) continue;
          const score = dHome + (e.engagedFootmanId ? 2.2 : 0);
          if (score < bestScore) {
            bestScore = score;
            target = e;
          }
        }
        if (target) {
          f.engagedEnemyId = target.id;
          if (!target.engagedFootmanId) {
            target.engagedFootmanId = f.id;
          }
        }
      }

      if (target) {
        // Move to duel contact distance (never clipping inside enemy!)
        const desiredDist = target.radius + 0.36;
        const dx = target.x - f.x;
        const dz = target.z - f.z;
        const d = Math.hypot(dx, dz) || 0.001;
        f.yaw = dampAngle(f.yaw, Math.atan2(dx, dz), 16, dt);

        if (d > desiredDist + 0.08) {
          const spd = 3.1;
          f.vx = (dx / d) * spd;
          f.vz = (dz / d) * spd;
          f.x += f.vx * dt;
          f.z += f.vz * dt;
          f.walkPhase += dt * 11;
        } else {
          f.vx = 0;
          f.vz = 0;
          f.attackCooldown -= dt;
          if (f.attackCooldown <= 0) {
            f.attackCooldown = 0.92;
            f.swingAnim = 1;
            this.applyDamage(target, f.damage, f.towerId, false);
            this.pendingEvents.push({
              type: 'sword_clash',
              x: (f.x + target.x) * 0.5,
              y: 0.45,
              z: (f.z + target.z) * 0.5,
              amount: f.yaw,
            });
          }
        }
      } else {
        // March back to formation rally spot on road
        const dx = f.homeX - f.x;
        const dz = f.homeZ - f.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.08) {
          const spd = 2.85;
          f.vx = (dx / d) * spd;
          f.vz = (dz / d) * spd;
          f.x += f.vx * dt;
          f.z += f.vz * dt;
          f.yaw = dampAngle(f.yaw, Math.atan2(dx, dz), 12, dt);
          f.walkPhase += dt * 10;
        } else {
          f.vx = 0;
          f.vz = 0;
          const near = this.roadSpline.nearestPoint(f.x, f.z);
          f.yaw = dampAngle(f.yaw, Math.atan2(-near.tx, -near.tz), 8, dt);
        }
      }
    }
  }

  private updateEnemies(dt: number): void {
    const roadHalf = this.currentLevel.roadWidth * 0.36;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.hitFlash = Math.max(0, e.hitFlash - dt * 5.5);
      e.attackAnim = Math.max(0, e.attackAnim - dt * 4.0);

      if (e.dying) {
        e.deathTimer += dt;
        if (e.deathTimer >= 0.42) {
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.slowTimer === 0) e.slowFactor = 1;
      }

      // Check footman melee block
      let blocker = e.engagedFootmanId
        ? this.footmen.find((f) => f.id === e.engagedFootmanId && f.alive)
        : undefined;
      if (!blocker) {
        e.engagedFootmanId = null;
      }

      if (blocker && !e.isFlyer) {
        // Duel blocked footman!
        const dx = blocker.x - e.x;
        const dz = blocker.z - e.z;
        const d = Math.hypot(dx, dz);
        e.vx = 0;
        e.vz = 0;
        e.yaw = dampAngle(e.yaw, Math.atan2(dx, dz), 14, dt);

        if (d <= e.radius + 0.55) {
          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0) {
            e.attackCooldown = ENEMY_ARCHETYPES[e.type].attackCooldown;
            e.attackAnim = 1;
            blocker.hp -= e.damageToFootman;
            blocker.hitFlash = 1;
            if (blocker.hp <= 0) {
              blocker.hp = 0;
              blocker.alive = false;
              blocker.respawnTimer = FOOTMAN_RESPAWN_TIME;
              blocker.engagedEnemyId = null;
              e.engagedFootmanId = null;
            }
          }
        }
      } else {
        // March along winding road spline
        const slowMult = e.slowTimer > 0 ? e.slowFactor : 1;
        const effSpeed = e.knockbackTimer > 0 ? -1.4 : e.speed * slowMult;
        if (e.knockbackTimer > 0) e.knockbackTimer = Math.max(0, e.knockbackTimer - dt);

        const prevDist = e.pathDist;
        e.pathDist = Math.max(0, e.pathDist + effSpeed * dt);

        if (e.pathDist >= this.roadSpline.totalLength) {
          // Reached Keep Gate & Beacon!
          this.lives = Math.max(0, this.lives - e.lifeCost);
          this.pendingEvents.push({
            type: 'enemy_leak',
            x: e.x,
            y: e.y,
            z: e.z,
            enemyType: e.type,
            amount: e.lifeCost,
          });
          this.enemies.splice(i, 1);

          if (this.lives <= 0) {
            this.phase = 'gameover';
            this.gameOverBeatTimer = 0;
            this.showBanner('The Beacon Has Fallen', 'Cold moonlight reclaims the pass...', 4.0);
            this.pendingEvents.push({ type: 'beacon_extinguished', x: e.x, y: 2, z: e.z });
          }
          continue;
        }

        const sample = this.roadSpline.sampleAtDist(e.pathDist, e.laneOffset);
        e.x = sample.x;
        e.z = sample.z;
        e.vx = sample.tx * effSpeed;
        e.vz = sample.tz * effSpeed;
        e.yaw = dampAngle(e.yaw, sample.yaw, 12, dt);
        e.walkPhase += Math.abs(e.pathDist - prevDist) * (e.type === 'rat' ? 6.5 : 4.2);

        if (e.isBoss) {
          e.stepAccumulator += Math.abs(e.pathDist - prevDist);
          if (e.stepAccumulator >= 0.88) {
            e.stepAccumulator = 0;
            this.pendingEvents.push({ type: 'boss_step', x: e.x, y: 0, z: e.z });
          }
        }
      }
    }

    // Pairwise lateral separation so ground monsters never walk through one another or leave the road!
    const ground = this.enemies.filter((en) => !en.dying && !en.isFlyer);
    for (let i = 0; i < ground.length; i++) {
      for (let j = i + 1; j < ground.length; j++) {
        const a = ground[i];
        const b = ground[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = a.radius + b.radius + 0.08;
        if (dist > 0.0001 && dist < minDist) {
          const push = (minDist - dist) * 0.45;
          const nx = dx / dist;
          const nz = dz / dist;
          if (!a.engagedFootmanId) {
            a.laneOffset = clamp(a.laneOffset - (nx * push * 0.5), -roadHalf, roadHalf);
            const sa = this.roadSpline.sampleAtDist(a.pathDist, a.laneOffset);
            a.x = sa.x;
            a.z = sa.z;
          }
          if (!b.engagedFootmanId) {
            b.laneOffset = clamp(b.laneOffset + (nx * push * 0.5), -roadHalf, roadHalf);
            const sb = this.roadSpline.sampleAtDist(b.pathDist, b.laneOffset);
            b.x = sb.x;
            b.z = sb.z;
          }
          // Subtle longitudinal separation if right on top of each other
          if (Math.abs(a.pathDist - b.pathDist) < minDist * 0.5 && !b.engagedFootmanId && Math.abs(nz) >= 0) {
            a.pathDist = Math.max(0, a.pathDist - push * 0.25);
          }
        }
      }
    }
  }
}
