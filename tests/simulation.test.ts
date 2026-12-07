import { describe, expect, it } from 'vitest';
import { ENEMY_ARCHETYPES, INITIAL_GOLD, INITIAL_LIVES, TOWER_DEFS } from '../src/core/constants';
import { computeLeadPoint, RoadSpline } from '../src/core/math';
import type { EnemyType, SimEvent } from '../src/core/types';
import { BattleSim } from '../src/sim/BattleSim';
import { LEVELS } from '../src/world/levels';

describe('Firelit Tower Defense — Levels & Spatial Integrity', () => {
  it('ensures every build pad across all 4 levels clears the road and stays on the diorama slab', () => {
    for (const level of LEVELS) {
      const spline = new RoadSpline(level.roadWaypoints);
      const minClearance = level.roadWidth * 0.5 + 0.55;
      for (const pad of level.pads) {
        const near = spline.nearestPoint(pad.x, pad.z);
        expect(near.absDist).toBeGreaterThanOrEqual(minClearance);
        expect(Math.abs(pad.x)).toBeLessThan(level.slabHalfW - 0.8);
        expect(Math.abs(pad.z)).toBeLessThan(level.slabHalfD - 0.8);
      }
    }
  });
});

describe('Firelit Tower Defense — Towers, Economy & Combat', () => {
  it('supports building, upgrading through Tier 3, and selling with 72% refund', () => {
    const sim = new BattleSim();
    sim.startNewGame();
    sim.gold = 1000;
    const padId = sim.pads[0].id;

    const tower = sim.buildTower(padId, 'archer');
    expect(tower).not.toBeNull();
    expect(tower!.tier).toBe(1);
    expect(sim.gold).toBe(1000 - TOWER_DEFS.archer.tiers[0].cost);

    expect(sim.upgradeTower(tower!.id)).toBe(true);
    expect(tower!.tier).toBe(2);
    expect(sim.upgradeTower(tower!.id)).toBe(true);
    expect(tower!.tier).toBe(3);
    expect(sim.upgradeTower(tower!.id)).toBe(false);

    const expectedInvested =
      TOWER_DEFS.archer.tiers[0].cost +
      TOWER_DEFS.archer.tiers[1].cost +
      TOWER_DEFS.archer.tiers[2].cost;
    const beforeSell = sim.gold;
    const refund = sim.sellTower(tower!.id);
    expect(refund).toBe(Math.round(expectedInvested * 0.72));
    expect(sim.gold).toBe(beforeSell + refund);
    expect(sim.getTowerOnPad(padId)).toBeUndefined();
  });

  it('deploys Guard Post footmen onto the road, blocks monsters, and respawns fallen footmen', () => {
    const sim = new BattleSim();
    sim.startNewGame();
    sim.gold = 600;

    const pad = sim.pads[0];
    const guard = sim.buildTower(pad.id, 'guard')!;
    expect(sim.footmen.length).toBe(2);

    // Upgrade to tier 2 -> 3 footmen
    sim.upgradeTower(guard.id);
    expect(sim.footmen.length).toBe(3);

    // Finish build animation (0.6s) while wave 1 countdown is still open, then call early!
    for (let i = 0; i < 12; i++) sim.step(0.05);
    const bonus = sim.callNextWaveEarly();
    expect(bonus).toBeGreaterThan(0);

    let engagedSeen = false;
    for (let i = 0; i < 240; i++) {
      sim.step(0.05);
      if (sim.enemies.some((e) => e.engagedFootmanId !== null)) {
        engagedSeen = true;
        break;
      }
    }
    expect(engagedSeen).toBe(true);

    // Verify footman respawn after death
    const f0 = sim.footmen[0];
    f0.alive = false;
    f0.hp = 0;
    f0.respawnTimer = 0.2;
    for (let i = 0; i < 10; i++) sim.step(0.05);
    expect(f0.alive).toBe(true);
  });

  it('splits Slimes into 2 small slimes, shields Knights vs arrows, and lets Storm Spire hit & slow Bats', () => {
    const sim = new BattleSim();
    sim.startNewGame();
    sim.gold = 2500;

    // Build & upgrade Storm Spires and Archer along the opening curve
    const storm1 = sim.buildTower(sim.pads[0].id, 'storm')!;
    const storm2 = sim.buildTower(sim.pads[1].id, 'storm')!;
    const archer = sim.buildTower(sim.pads[2].id, 'archer')!;
    sim.upgradeTower(storm1.id);
    sim.upgradeTower(storm1.id);
    sim.upgradeTower(storm2.id);
    sim.upgradeTower(archer.id);
    for (let i = 0; i < 15; i++) sim.step(0.05);
    expect(storm1.buildProgress).toBe(1);
    expect(archer.buildProgress).toBe(1);

    expect(ENEMY_ARCHETYPES.knight.arrowArmor).toBeLessThan(0.5);
    expect(ENEMY_ARCHETYPES.knight.magicArmor).toBeGreaterThan(1.0);

    // Trigger Wave 2 (which spawns Slimes!) cleanly
    sim.wave = 1;
    sim.waveActive = false;
    sim.nextWaveCountdown = 2.0;
    sim.callNextWaveEarly();

    let sawSmallSlime = false;
    let sawSlowedEnemy = false;
    for (let i = 0; i < 800; i++) {
      sim.step(0.05);
      if (sim.enemies.some((e) => e.type === 'small_slime')) sawSmallSlime = true;
      if (sim.enemies.some((e) => e.slowTimer > 0)) sawSlowedEnemy = true;
    }
    expect(sawSmallSlime).toBe(true);
    expect(sawSlowedEnemy).toBe(true);
  });

  it('triggers boss wave crumble -> rebuild transition to Level 2 and beacon extinction gameover', () => {
    const sim = new BattleSim();
    sim.startNewGame();
    expect(sim.lives).toBe(INITIAL_LIVES);
    expect(sim.gold).toBe(INITIAL_GOLD);

    // Simulate clearing wave 5 (Boss wave)
    sim.wave = 5;
    sim.waveActive = true;
    sim.waveQueue = [];
    sim.enemies = [];
    sim.step(0.05);
    expect(sim.phase).toBe('transition_crumble');

    for (let i = 0; i < 40; i++) sim.step(0.05);
    expect(sim.phase).toBe('transition_build');
    expect(sim.levelNumber).toBe(2);
    expect(sim.currentLevel.id).toBe('sunken_bog');

    for (let i = 0; i < 35; i++) sim.step(0.05);
    expect(sim.phase).toBe('playing');

    // Simulate enemy reaching beacon with 1 life left -> gameover
    sim.lives = 1;
    sim.wave = 6;
    sim.waveQueue = [{ type: 'skeleton', delayAfterPrev: 0, laneBias: 0 }];
    sim.spawnTimer = 0;
    sim.step(0.02);
    const skel = sim.enemies[0];
    skel.pathDist = sim.roadSpline.totalLength - 0.01;
    sim.step(0.05);
    expect(sim.lives).toBe(0);
    expect(sim.phase).toBe('gameover');
    const evs = sim.drainEvents();
    expect(evs.some((e) => e.type === 'beacon_extinguished')).toBe(true);
  });
});

describe('Firelit Tower Defense — Chapter Selection', () => {
  it('starts on any chapter with a war chest and does not re-trigger crumble before the boss wave is cleared', () => {
    for (const idx of [1, 2, 3]) {
      const sim = new BattleSim();
      sim.startNewGame(idx);
      expect(sim.levelNumber).toBe(idx + 1);
      expect(sim.levelIndex).toBe(idx);
      expect(sim.wave).toBe(idx * 5);
      expect(sim.gold).toBe(INITIAL_GOLD + idx * 170);
      expect(sim.lives).toBe(INITIAL_LIVES);
      expect(sim.phase).toBe('playing');
      expect(sim.currentLevel.id).toBe(LEVELS[idx].id);
      // Wave counter sits on the previous boss wave: must not crumble prematurely
      for (let i = 0; i < 10; i++) sim.step(0.05);
      expect(sim.phase).toBe('playing');
      expect(sim.levelNumber).toBe(idx + 1);

      // Clearing this chapter's boss wave still triggers the crumble
      sim.wave = (idx + 1) * 5;
      sim.waveActive = true;
      sim.waveQueue = [];
      sim.enemies = [];
      sim.step(0.05);
      expect(sim.phase).toBe('transition_crumble');
    }

    // Default start remains Chapter I
    const first = new BattleSim();
    first.startNewGame();
    expect(first.levelNumber).toBe(1);
    expect(first.wave).toBe(0);
    expect(first.gold).toBe(INITIAL_GOLD);
  });
});

type SpawnableSim = {
  spawnEnemy(type: EnemyType, laneBias: number, pathDist?: number): BattleSim['enemies'][number];
};

function spawnAt(sim: BattleSim, type: EnemyType, laneBias: number, pathDist: number) {
  return (sim as unknown as SpawnableSim).spawnEnemy(type, laneBias, pathDist);
}

describe('Firelit Tower Defense — Predictive Lead Aiming', () => {
  it('returns the target position unchanged when the target is stationary', () => {
    const lead = computeLeadPoint(0, 1.8, 0, 8, 0.4, 3, 0, 0, 20);
    expect(lead.x).toBeCloseTo(8, 6);
    expect(lead.y).toBeCloseTo(0.4, 6);
    expect(lead.z).toBeCloseTo(3, 6);
  });

  it('leads a moving target so a projectile and the target arrive at the same point at the same time', () => {
    const shooter = { x: 0, y: 1.8, z: 0 };
    const target = { x: 9, y: 0.4, z: -2 };
    const vel = { x: 0, z: 2.4 };
    const speed = 22;

    const lead = computeLeadPoint(shooter.x, shooter.y, shooter.z, target.x, target.y, target.z, vel.x, vel.z, speed);

    // Lead point sits ahead of the target along its velocity
    expect(lead.z).toBeGreaterThan(target.z);
    expect(lead.x).toBeCloseTo(target.x, 6);

    // Projectile flight time to the lead point must match the target's travel time to it
    const flightTime = Math.hypot(lead.x - shooter.x, lead.y - shooter.y, lead.z - shooter.z) / speed;
    const targetTravelTime = (lead.z - target.z) / vel.z;
    expect(Math.abs(flightTime - targetTravelTime)).toBeLessThan(0.012);

    // And the target really is at the lead point after that flight time
    const interceptZ = target.z + vel.z * flightTime;
    expect(Math.abs(interceptZ - lead.z)).toBeLessThan(0.05);
  });

  it('leads further for faster targets and slower projectiles, and is capped by maxLeadTime', () => {
    const slowTarget = computeLeadPoint(0, 1.8, 0, 8, 0.4, 0, 0, 1.0, 22);
    const fastTarget = computeLeadPoint(0, 1.8, 0, 8, 0.4, 0, 0, 3.0, 22);
    expect(fastTarget.z).toBeGreaterThan(slowTarget.z);

    const slowShell = computeLeadPoint(0, 1.8, 0, 8, 0.4, 0, 0, 2.0, 11);
    const fastArrow = computeLeadPoint(0, 1.8, 0, 8, 0.4, 0, 0, 2.0, 27);
    expect(slowShell.z).toBeGreaterThan(fastArrow.z);

    const capped = computeLeadPoint(0, 1.8, 0, 200, 0.4, 0, 0, 5.0, 2, 1.15);
    expect(capped.z).toBeLessThanOrEqual(5.0 * 1.15 + 1e-9);
  });

  it('makes a real Archer Watch aim ahead of a marching enemy', () => {
    const sim = new BattleSim();
    sim.startNewGame();
    sim.gold = 1000;
    sim.nextWaveCountdown = 9999;
    const tower = sim.buildTower(sim.pads[0].id, 'archer')!;
    for (let i = 0; i < 15; i++) sim.step(0.05);

    const dist = sim.roadSpline.nearestPoint(tower.x, tower.z).distOnRoad;
    const enemy = spawnAt(sim, 'skeleton', 0, Math.max(0.2, dist - 2.5));
    sim.step(0.05);
    expect(enemy.vx !== 0 || enemy.vz !== 0).toBe(true);

    const stats = TOWER_DEFS.archer.tiers[0];
    const lead = computeLeadPoint(
      tower.x,
      tower.y + 1.8,
      tower.z,
      enemy.x,
      enemy.y + 0.4,
      enemy.z,
      enemy.vx,
      enemy.vz,
      stats.projectileSpeed ?? 22
    );
    const dir = Math.hypot(enemy.vx, enemy.vz);
    const ahead = ((lead.x - enemy.x) * enemy.vx + (lead.z - enemy.z) * enemy.vz) / dir;
    expect(ahead).toBeGreaterThan(0.2);
  });
});

describe('Firelit Tower Defense — Bombard Splash', () => {
  it('splashes multiple ground enemies queued behind a Guard Post block while ignoring flying Bats', () => {
    const sim = new BattleSim();
    sim.startNewGame();
    sim.gold = 5000;
    sim.nextWaveCountdown = 9999;

    // Find a guard pad whose road rally point sits comfortably inside a neighbouring bombard pad's range
    let guardPadId = '';
    let bombardPadId = '';
    for (const gp of sim.pads) {
      for (const bp of sim.pads) {
        if (gp.id === bp.id) continue;
        const rally = gp.defaultRally!;
        if (Math.hypot(bp.x - rally.x, bp.z - rally.z) <= 4.0) {
          guardPadId = gp.id;
          bombardPadId = bp.id;
          break;
        }
      }
      if (guardPadId) break;
    }
    expect(guardPadId).not.toBe('');

    const guard = sim.buildTower(guardPadId, 'guard')!;
    sim.upgradeTower(guard.id); // tier 2 -> 3 footmen, one per queued enemy
    const bombard = sim.buildTower(bombardPadId, 'bombard')!;
    for (let i = 0; i < 70; i++) sim.step(0.05);
    expect(guard.buildProgress).toBe(1);
    expect(bombard.buildProgress).toBe(1);
    expect(sim.footmen.length).toBe(3);

    // Footmen hold the line but deal no damage, so only the shell can hurt the queue
    sim.footmen.forEach((f) => {
      f.damage = 0;
    });

    const rallyDist = sim.roadSpline.nearestPoint(guard.rallyX, guard.rallyZ).distOnRoad;
    const ground = [
      spawnAt(sim, 'skeleton', 0, rallyDist - 0.25),
      spawnAt(sim, 'skeleton', 0, rallyDist - 0.7),
      spawnAt(sim, 'skeleton', 0, rallyDist - 1.15),
    ];
    const bat = spawnAt(sim, 'bat', 0, rallyDist - 0.6);
    bat.speed = 0; // hover inside the blast zone
    sim.drainEvents();

    // Let the footmen lock onto the arriving enemies (block formed)
    let blockFormed = false;
    for (let i = 0; i < 4 && !blockFormed; i++) {
      sim.step(0.05);
      blockFormed = ground.every((e) => e.engagedFootmanId !== null);
    }
    expect(blockFormed).toBe(true);
    // The shell may already be in flight, but it must not have detonated before the block formed
    expect(sim.drainEvents().some((e) => e.type === 'cannon_boom')).toBe(false);

    // Run until the first shell detonates; snapshot positions/HP right before the detonating step
    let boom: SimEvent | undefined;
    let preHp = new Map<string, number>();
    let prePos = new Map<string, { x: number; z: number }>();
    for (let i = 0; i < 80 && !boom; i++) {
      preHp = new Map(sim.enemies.map((e) => [e.id, e.hp]));
      prePos = new Map(sim.enemies.map((e) => [e.id, { x: e.x, z: e.z }]));
      sim.step(0.05);
      boom = sim.drainEvents().find((e) => e.type === 'cannon_boom');
    }
    expect(boom).toBeDefined();
    const radius = boom!.amount!;
    expect(radius).toBe(TOWER_DEFS.bombard.tiers[0].splashRadius);

    // Every ground enemy inside the blast radius took damage; at least two were hit
    let damagedGround = 0;
    for (const e of ground) {
      const pos = prePos.get(e.id)!;
      const d = Math.hypot(pos.x - boom!.x, pos.z - boom!.z);
      if (d <= radius) {
        expect(e.hp).toBeLessThan(preHp.get(e.id)!);
        damagedGround++;
      }
    }
    expect(damagedGround).toBeGreaterThanOrEqual(2);

    // The blast is centred on the guarded front of the queue, and the Bat hovering inside it is untouched
    const batPos = prePos.get(bat.id)!;
    expect(Math.hypot(batPos.x - boom!.x, batPos.z - boom!.z)).toBeLessThanOrEqual(radius);
    expect(bat.hp).toBe(preHp.get(bat.id));
    expect(bat.hp).toBe(bat.maxHp);
  });
});

describe('Firelit Tower Defense — Boss Waves Across Levels', () => {
  it('emits boss_enter and boss_step for the wave-5 boss and cycles Level 1 -> 2 -> 3 -> 4', () => {
    const sim = new BattleSim();
    sim.startNewGame();
    sim.lives = 500;
    sim.maxLives = 500;

    const levelIds = LEVELS.map((l) => l.id);
    expect(levelIds.length).toBe(4);

    for (let levelNo = 1; levelNo <= 4; levelNo++) {
      expect(sim.phase).toBe('playing');
      expect(sim.levelNumber).toBe(levelNo);
      expect(sim.currentLevel.id).toBe(levelIds[levelNo - 1]);

      // Launch this level's boss wave (5, 10, 15, 20)
      const bossWave = levelNo * 5;
      sim.wave = bossWave - 1;
      sim.waveActive = false;
      sim.waveQueue = [];
      sim.enemies = [];
      sim.nextWaveCountdown = 2;
      sim.callNextWaveEarly();
      expect(sim.wave).toBe(bossWave);
      sim.drainEvents();

      let sawEnter = false;
      let sawStep = false;
      for (let i = 0; i < 1500 && !(sawEnter && sawStep); i++) {
        sim.step(0.05);
        for (const ev of sim.drainEvents()) {
          if (ev.type === 'boss_enter') sawEnter = true;
          if (ev.type === 'boss_step') sawStep = true;
        }
      }
      expect(sawEnter).toBe(true);
      expect(sawStep).toBe(true);
      expect(sim.enemies.some((e) => e.isBoss)).toBe(true);

      if (levelNo === 4) break;

      // Boss defeated -> crumble & rebuild into the next level
      sim.waveQueue = [];
      sim.enemies = [];
      sim.step(0.05);
      expect(sim.phase).toBe('transition_crumble');
      for (let i = 0; i < 200 && sim.phase !== 'playing'; i++) sim.step(0.05);
      expect(sim.phase).toBe('playing');
    }

    expect(sim.levelNumber).toBe(4);
    expect(sim.currentLevel.id).toBe('frostbite_citadel');
  });
});

describe('Firelit Tower Defense — Road Corridor Integrity', () => {
  it('never lets ground enemies leave the road corridor on any level', () => {
    for (let levelIdx = 0; levelIdx < LEVELS.length; levelIdx++) {
      const sim = new BattleSim();
      sim.startNewGame();
      sim.loadLevel(levelIdx);
      sim.phase = 'playing';
      sim.levelNumber = levelIdx + 1;
      sim.lives = 9999;
      sim.maxLives = 9999;
      sim.gold = 5000;
      sim.nextWaveCountdown = 1;

      sim.buildTower(sim.pads[0].id, 'guard');
      sim.buildTower(sim.pads[2].id, 'bombard');
      sim.buildTower(sim.pads[4].id, 'storm');

      let checked = 0;
      for (let i = 0; i < 1800; i++) {
        sim.step(0.05);
        sim.drainEvents();
        const level = sim.currentLevel;
        for (const e of sim.enemies) {
          if (e.isFlyer || e.dying) continue;
          const nearest = sim.roadSpline.nearestPoint(e.x, e.z);
          expect(nearest.absDist).toBeLessThanOrEqual(level.roadWidth * 0.5);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(500);
    }
  });
});
