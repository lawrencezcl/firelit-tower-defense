import { RoadSpline } from '../core/math';
import type { BuildPadSpec, EnemyType, LevelSpec, WaveSpawnEntry } from '../core/types';

export const LEVELS: LevelSpec[] = [
  // LEVEL 1: Moonlit Mountain Pass (Deep slate blue-grey crags vs warm amber beacon)
  {
    index: 0,
    id: 'moonlit_pass',
    palette: {
      name: 'Moonlit Mountain Pass',
      subtitle: 'Chapter I • The Ruined Highroad',
      rockDark: 0x263348,
      rockMid: 0x3b4d69,
      earthTop: 0x33445c,
      roadStone: 0x5c6d82,
      roadMud: 0x293342,
      streamColor: 0x345e80,
      foliageDead: 0x383440,
      ruinStone: 0x56657c,
      bannerColor: 0x7c342b,
      moonColor: 0x8bb0de,
      hemiSky: 0x52749e,
      hemiGround: 0x141b26,
      fogColor: 0x0a0f1c,
      beaconTint: 0xff9436,
      accentCrystal: 0x78dcff,
    },
    slabHalfW: 13.5,
    slabHalfD: 10.5,
    roadWidth: 2.15,
    roadWaypoints: [
      { x: -11.4, z: -5.8 },
      { x: -6.8, z: -5.4 },
      { x: -5.2, z: -1.4 },
      { x: -7.5, z: 3.4 },
      { x: -2.4, z: 6.2 },
      { x: 2.2, z: 3.4 },
      { x: 1.5, z: -2.2 },
      { x: 6.4, z: -3.2 },
      { x: 10.2, z: 1.8 },
    ],
    streamWaypoints: [
      { x: -0.6, z: -10.3 },
      { x: -0.9, z: -4.2 },
      { x: -0.2, z: 0.2 },
      { x: -0.5, z: 5.5 },
      { x: 0.4, z: 10.3 },
    ],
    bridgeRoadT: 0.52,
    pads: [
      { id: 'p1_1', x: -8.8, y: 0.24, z: -2.0 },
      { id: 'p1_2', x: -3.0, y: 0.24, z: -4.2 },
      { id: 'p1_3', x: -4.2, y: 0.24, z: 2.2 },
      { id: 'p1_4', x: -5.2, y: 0.24, z: 8.2 },
      { id: 'p1_5', x: 1.5, y: 0.24, z: 7.4 },
      { id: 'p1_6', x: 4.3, y: 0.24, z: 0.2 },
      { id: 'p1_7', x: 4.5, y: 0.24, z: -6.2 },
      { id: 'p1_8', x: 7.2, y: 0.24, z: 4.8 },
      { id: 'p1_9', x: 9.8, y: 0.24, z: -3.4 },
    ],
    props: [
      { kind: 'watchtower', x: 10.5, y: 0, z: -6.2, rotY: -0.5, scale: 1.05 },
      { kind: 'ruined_wall', x: 6.8, y: 0, z: -7.8, rotY: 0.2, scale: 1.0 },
      { kind: 'ruined_wall', x: -10.5, y: 0, z: 5.8, rotY: 0.7, scale: 1.0 },
      { kind: 'palisade', x: -9.8, y: 0, z: -8.4, rotY: 0.15, scale: 1.0 },
      { kind: 'palisade', x: 4.0, y: 0, z: 7.6, rotY: -0.35, scale: 0.95 },
      { kind: 'dead_tree', x: -11.0, y: 0, z: 1.2, rotY: 0.4, scale: 1.15 },
      { kind: 'dead_tree', x: -2.2, y: 0, z: -8.2, rotY: 1.7, scale: 1.05 },
      { kind: 'dead_tree', x: 6.6, y: 0, z: 7.9, rotY: 2.3, scale: 1.1 },
      { kind: 'gravestone', x: -8.8, y: 0, z: 7.4, rotY: 0.3, scale: 1.0 },
      { kind: 'gravestone', x: -7.9, y: 0, z: 8.1, rotY: -0.2, scale: 0.85 },
      { kind: 'cart', x: -4.0, y: 0, z: -8.2, rotY: 0.65, scale: 1.0 },
      { kind: 'barrel', x: 6.4, y: 0, z: -5.2, rotY: 0.2, scale: 1.0 },
      { kind: 'crate', x: 7.1, y: 0, z: -5.4, rotY: 0.45, scale: 1.0 },
      { kind: 'bones', x: -6.2, y: 0, z: -7.9, rotY: 1.1, scale: 1.0 },
      { kind: 'cobweb', x: 9.8, y: 0, z: -5.4, rotY: 0.4, scale: 1.0 },
      { kind: 'banner', x: 7.4, y: 0, z: 2.8, rotY: -0.7, scale: 1.0 },
      { kind: 'fence', x: 2.6, y: 0, z: 6.8, rotY: 0.2, scale: 1.0 },
      { kind: 'well', x: 3.1, y: 0, z: -8.0, rotY: 0.3, scale: 1.0 },
    ],
  },

  // LEVEL 2: Sunken Abbey Bog (Verdigris-indigo marsh, twin-bend causeway over murky stream)
  {
    index: 1,
    id: 'sunken_bog',
    palette: {
      name: 'Sunken Abbey Bog',
      subtitle: 'Chapter II • Causeway of Whispering Mist',
      rockDark: 0x223639,
      rockMid: 0x334d52,
      earthTop: 0x2b4246,
      roadStone: 0x58696b,
      roadMud: 0x253230,
      streamColor: 0x336569,
      foliageDead: 0x363b37,
      ruinStone: 0x546667,
      bannerColor: 0x5c3c68,
      moonColor: 0x89bfb8,
      hemiSky: 0x4c7775,
      hemiGround: 0x131d1f,
      fogColor: 0x081113,
      beaconTint: 0xffa042,
      accentCrystal: 0x79f2e4,
    },
    slabHalfW: 13.5,
    slabHalfD: 10.5,
    roadWidth: 2.15,
    roadWaypoints: [
      { x: -11.4, z: 5.4 },
      { x: -6.6, z: 5.4 },
      { x: -6.2, z: -0.6 },
      { x: -8.4, z: -5.6 },
      { x: -2.2, z: -6.2 },
      { x: 1.4, z: -1.8 },
      { x: 0.6, z: 4.5 },
      { x: 5.8, z: 5.6 },
      { x: 10.1, z: -1.4 },
    ],
    streamWaypoints: [
      { x: -1.2, z: -10.3 },
      { x: -0.6, z: -4.8 },
      { x: 1.2, z: 0.2 },
      { x: -0.2, z: 4.8 },
      { x: 0.8, z: 10.3 },
    ],
    bridgeRoadT: 0.635,
    pads: [
      { id: 'p2_1', x: -9.4, y: 0.24, z: 1.2 },
      { id: 'p2_2', x: -3.2, y: 0.24, z: 3.4 },
      { id: 'p2_3', x: -4.4, y: 0.24, z: -3.0 },
      { id: 'p2_4', x: -3.2, y: 0.24, z: -8.8 },
      { id: 'p2_5', x: 3.5, y: 0.24, z: -4.8 },
      { id: 'p2_6', x: 3.8, y: 0.24, z: 1.8 },
      { id: 'p2_7', x: 3.2, y: 0.24, z: 8.2 },
      { id: 'p2_8', x: 6.2, y: 0.24, z: 1.0 },
      { id: 'p2_9', x: 8.2, y: 0.24, z: -5.2 },
    ],
    props: [
      { kind: 'watchtower', x: 10.6, y: 0, z: 4.6, rotY: 0.45, scale: 1.05 },
      { kind: 'ruined_wall', x: -10.2, y: 0, z: -8.2, rotY: 0.3, scale: 1.0 },
      { kind: 'ruined_wall', x: 6.2, y: 0, z: -7.8, rotY: -0.4, scale: 1.0 },
      { kind: 'gravestone', x: -4.6, y: 0, z: 8.0, rotY: 0.15, scale: 1.05 },
      { kind: 'gravestone', x: -3.5, y: 0, z: 8.4, rotY: -0.3, scale: 0.9 },
      { kind: 'gravestone', x: -5.6, y: 0, z: 8.5, rotY: 0.4, scale: 0.85 },
      { kind: 'dead_tree', x: -10.8, y: 0, z: -2.4, rotY: 1.2, scale: 1.2 },
      { kind: 'dead_tree', x: 5.8, y: 0, z: -1.8, rotY: 2.1, scale: 1.05 },
      { kind: 'dead_tree', x: 8.6, y: 0, z: 7.8, rotY: 0.4, scale: 1.15 },
      { kind: 'well', x: -1.6, y: 0, z: 7.8, rotY: 0.2, scale: 1.0 },
      { kind: 'cart', x: -7.8, y: 0, z: 8.2, rotY: -0.4, scale: 1.0 },
      { kind: 'barrel', x: 7.4, y: 0, z: -3.4, rotY: 0.1, scale: 1.0 },
      { kind: 'crate', x: 8.0, y: 0, z: -2.7, rotY: 0.5, scale: 1.0 },
      { kind: 'bones', x: -6.0, y: 0, z: -8.6, rotY: 0.8, scale: 1.0 },
      { kind: 'cobweb', x: 9.8, y: 0, z: 3.8, rotY: -0.3, scale: 1.0 },
      { kind: 'banner', x: 7.6, y: 0, z: -0.5, rotY: 0.5, scale: 1.0 },
      { kind: 'palisade', x: 1.5, y: 0, z: -7.8, rotY: 0.2, scale: 0.95 },
      { kind: 'fence', x: -3.2, y: 0, z: 0.4, rotY: 1.4, scale: 0.9 },
    ],
  },

  // LEVEL 3: Ashen Caldera Ridge (Charcoal basalt crags, ember-lit rift stream, switchback pass)
  {
    index: 2,
    id: 'ashen_caldera',
    palette: {
      name: 'Ashen Caldera Ridge',
      subtitle: 'Chapter III • The Obsidian Switchback',
      rockDark: 0x2d2631,
      rockMid: 0x443948,
      earthTop: 0x392f3d,
      roadStone: 0x675c69,
      roadMud: 0x2c242b,
      streamColor: 0x4d5b75,
      foliageDead: 0x342c31,
      ruinStone: 0x5d5364,
      bannerColor: 0x872f29,
      moonColor: 0x99a5cc,
      hemiSky: 0x626b8c,
      hemiGround: 0x1a141c,
      fogColor: 0x100c13,
      beaconTint: 0xff7f2a,
      accentCrystal: 0x76d6ff,
    },
    slabHalfW: 13.5,
    slabHalfD: 10.5,
    roadWidth: 2.15,
    roadWaypoints: [
      { x: -11.4, z: -0.8 },
      { x: -7.4, z: -1.4 },
      { x: -5.4, z: -6.4 },
      { x: 0.6, z: -6.6 },
      { x: 3.4, z: -1.6 },
      { x: -3.2, z: 1.6 },
      { x: -3.4, z: 6.4 },
      { x: 3.8, z: 6.2 },
      { x: 9.8, z: 0.6 },
    ],
    streamWaypoints: [
      { x: 0.8, z: -10.3 },
      { x: 1.2, z: -4.5 },
      { x: 0.4, z: 0.0 },
      { x: 1.1, z: 4.5 },
      { x: 0.6, z: 10.3 },
    ],
    bridgeRoadT: 0.505,
    pads: [
      { id: 'p3_1', x: -8.6, y: 0.24, z: -5.2 },
      { id: 'p3_2', x: -8.2, y: 0.24, z: 3.2 },
      { id: 'p3_3', x: -2.4, y: 0.24, z: -3.4 },
      { id: 'p3_4', x: -1.4, y: 0.24, z: 3.9 },
      { id: 'p3_5', x: 4.5, y: 0.24, z: -5.8 },
      { id: 'p3_6', x: 5.2, y: 0.24, z: 1.8 },
      { id: 'p3_7', x: 6.5, y: 0.24, z: -2.4 },
      { id: 'p3_8', x: 6.8, y: 0.24, z: 7.8 },
      { id: 'p3_9', x: 10.2, y: 0.24, z: -4.2 },
    ],
    props: [
      { kind: 'watchtower', x: 10.4, y: 0, z: 5.4, rotY: 0.4, scale: 1.05 },
      { kind: 'ruined_wall', x: -10.4, y: 0, z: 6.8, rotY: 0.5, scale: 1.0 },
      { kind: 'ruined_wall', x: -1.2, y: 0, z: -9.0, rotY: 0.1, scale: 0.95 },
      { kind: 'palisade', x: -10.4, y: 0, z: -7.8, rotY: 0.2, scale: 1.0 },
      { kind: 'dead_tree', x: -6.4, y: 0, z: 7.8, rotY: 0.9, scale: 1.1 },
      { kind: 'dead_tree', x: 3.4, y: 0, z: -8.6, rotY: 2.0, scale: 1.05 },
      { kind: 'gravestone', x: -10.8, y: 0, z: 3.8, rotY: 0.25, scale: 1.0 },
      { kind: 'cart', x: -6.8, y: 0, z: 5.8, rotY: 1.1, scale: 0.95 },
      { kind: 'barrel', x: 8.6, y: 0, z: 6.2, rotY: 0.4, scale: 1.0 },
      { kind: 'crate', x: 9.2, y: 0, z: 6.6, rotY: 0.15, scale: 1.0 },
      { kind: 'bones', x: -3.2, y: 0, z: -8.8, rotY: 0.5, scale: 1.0 },
      { kind: 'bones', x: 2.2, y: 0, z: 8.6, rotY: 1.4, scale: 1.0 },
      { kind: 'cobweb', x: 9.7, y: 0, z: 4.7, rotY: 0.2, scale: 1.0 },
      { kind: 'banner', x: 8.0, y: 0, z: -1.4, rotY: -0.4, scale: 1.0 },
      { kind: 'well', x: 2.8, y: 0, z: 8.6, rotY: 0.6, scale: 0.95 },
      { kind: 'fence', x: -2.0, y: 0, z: -3.8, rotY: 0.3, scale: 0.95 },
    ],
  },

  // LEVEL 4: Frostbite Citadel Approach (Cold glacial blue battlements & frozen brook)
  {
    index: 3,
    id: 'frostbite_citadel',
    palette: {
      name: 'Frostbite Citadel',
      subtitle: 'Chapter IV • The Moonlit Ramparts',
      rockDark: 0x25354d,
      rockMid: 0x3a5275,
      earthTop: 0x334966,
      roadStone: 0x677c99,
      roadMud: 0x2a394f,
      streamColor: 0x4379a6,
      foliageDead: 0x364154,
      ruinStone: 0x607491,
      bannerColor: 0x2f5380,
      moonColor: 0x9bc4f2,
      hemiSky: 0x5c84b8,
      hemiGround: 0x152030,
      fogColor: 0x091120,
      beaconTint: 0xff9d42,
      accentCrystal: 0x8be9ff,
    },
    slabHalfW: 13.5,
    slabHalfD: 10.5,
    roadWidth: 2.15,
    roadWaypoints: [
      { x: -11.4, z: -6.4 },
      { x: -4.2, z: -6.2 },
      { x: -2.0, z: -1.4 },
      { x: -8.6, z: 1.8 },
      { x: -8.2, z: 6.6 },
      { x: -0.8, z: 6.6 },
      { x: 2.8, z: 1.8 },
      { x: 4.6, z: -4.4 },
      { x: 10.2, z: -0.6 },
    ],
    streamWaypoints: [
      { x: 0.4, z: -10.3 },
      { x: -0.3, z: -4.2 },
      { x: 0.8, z: 0.4 },
      { x: 0.5, z: 5.5 },
      { x: 1.2, z: 10.3 },
    ],
    bridgeRoadT: 0.66,
    pads: [
      { id: 'p4_1', x: -7.8, y: 0.24, z: -2.4 },
      { id: 'p4_2', x: -4.8, y: 0.24, z: -2.0 },
      { id: 'p4_3', x: -4.8, y: 0.24, z: 3.8 },
      { id: 'p4_4', x: -11.4, y: 0.24, z: 4.4 },
      { id: 'p4_5', x: 1.9, y: 0.24, z: -4.6 },
      { id: 'p4_6', x: 3.0, y: 0.24, z: 6.2 },
      { id: 'p4_7', x: 5.6, y: 0.24, z: 0.4 },
      { id: 'p4_8', x: 7.4, y: 0.24, z: -6.4 },
      { id: 'p4_9', x: 8.6, y: 0.24, z: 4.0 },
    ],
    props: [
      { kind: 'watchtower', x: 10.4, y: 0, z: -5.8, rotY: -0.45, scale: 1.08 },
      { kind: 'ruined_wall', x: -8.4, y: 0, z: -8.6, rotY: 0.12, scale: 1.0 },
      { kind: 'ruined_wall', x: 5.4, y: 0, z: 7.8, rotY: -0.35, scale: 1.0 },
      { kind: 'palisade', x: 2.0, y: 0, z: -8.2, rotY: 0.2, scale: 1.0 },
      { kind: 'dead_tree', x: -11.2, y: 0, z: -1.4, rotY: 0.6, scale: 1.15 },
      { kind: 'dead_tree', x: -4.2, y: 0, z: 9.2, rotY: 1.9, scale: 1.05 },
      { kind: 'dead_tree', x: 9.8, y: 0, z: 7.4, rotY: 2.4, scale: 1.1 },
      { kind: 'gravestone', x: -10.6, y: 0, z: 8.2, rotY: 0.2, scale: 1.0 },
      { kind: 'gravestone', x: -9.5, y: 0, z: 8.6, rotY: -0.15, scale: 0.9 },
      { kind: 'cart', x: 0.6, y: 0, z: -8.4, rotY: 0.9, scale: 1.0 },
      { kind: 'barrel', x: 8.2, y: 0, z: 1.6, rotY: 0.1, scale: 1.0 },
      { kind: 'crate', x: 8.8, y: 0, z: 2.2, rotY: 0.4, scale: 1.0 },
      { kind: 'bones', x: -5.8, y: 0, z: -8.8, rotY: 1.2, scale: 1.0 },
      { kind: 'cobweb', x: 9.8, y: 0, z: -5.0, rotY: 0.3, scale: 1.0 },
      { kind: 'banner', x: 8.4, y: 0, z: -5.0, rotY: -0.5, scale: 1.0 },
      { kind: 'well', x: 2.2, y: 0, z: 8.8, rotY: 0.4, scale: 1.0 },
      { kind: 'fence', x: -2.2, y: 0, z: -8.6, rotY: 0.2, scale: 1.0 },
    ],
  },
];

/**
 * Computes each build pad's nearest road point so Guard Post footmen immediately deploy onto the road.
 */
export function resolvePadsWithDefaultRally(level: LevelSpec): BuildPadSpec[] {
  const spline = new RoadSpline(level.roadWaypoints);
  return level.pads.map((pad) => {
    const nearest = spline.nearestPoint(pad.x, pad.z);
    return {
      ...pad,
      defaultRally: pad.defaultRally ?? { x: nearest.x, z: nearest.z },
    };
  });
}

/**
 * Builds rich, non-stop mixed enemy waves that keep the road filled with pressure and variety.
 * Every 5th wave sends a Boss (Dread Bone Giant) flanked by escort squads!
 */
export function buildWaveQueue(waveNumber: number): WaveSpawnEntry[] {
  const queue: WaveSpawnEntry[] = [];
  const pushGroup = (type: EnemyType, count: number, gap: number, initialDelay = 0.3) => {
    for (let i = 0; i < count; i++) {
      queue.push({
        type,
        delayAfterPrev: i === 0 ? initialDelay : gap,
        laneBias: ((i % 3) - 1) * 0.34,
      });
    }
  };

  const cycleWave = ((waveNumber - 1) % 5) + 1;
  const loopScale = Math.floor((waveNumber - 1) / 5);

  if (cycleWave === 1) {
    // Immediate pressure: torch skeletons + fast rat pack + late skeleton vanguard
    pushGroup('skeleton', 5 + loopScale * 2, 0.95, 0.15);
    pushGroup('rat', 5 + loopScale * 2, 0.48, 1.35);
    pushGroup('skeleton', 4 + loopScale * 2, 0.85, 1.1);
  } else if (cycleWave === 2) {
    // Slimes enter (splitting!) with skeleton & rat flankers
    pushGroup('skeleton', 5 + loopScale * 2, 0.82, 0.15);
    pushGroup('slime', 2 + loopScale, 1.6, 1.1);
    pushGroup('rat', 6 + loopScale * 3, 0.42, 1.2);
    pushGroup('skeleton', 4 + loopScale * 2, 0.78, 0.95);
  } else if (cycleWave === 3) {
    // Shield Knights (armoured vs arrows) + Dusk Bats flying straight over the pass!
    pushGroup('skeleton', 5 + loopScale * 2, 0.75, 0.15);
    pushGroup('knight', 2 + loopScale, 1.55, 1.15);
    pushGroup('bat', 4 + loopScale * 2, 0.68, 1.0);
    pushGroup('slime', 2 + loopScale, 1.45, 1.0);
    pushGroup('rat', 6 + loopScale * 2, 0.4, 0.9);
  } else if (cycleWave === 4) {
    // Intense multi-threat column before boss
    pushGroup('knight', 3 + loopScale, 1.35, 0.15);
    pushGroup('bat', 5 + loopScale * 2, 0.58, 0.9);
    pushGroup('slime', 3 + loopScale, 1.35, 1.0);
    pushGroup('skeleton', 7 + loopScale * 2, 0.66, 0.85);
    pushGroup('rat', 8 + loopScale * 3, 0.36, 0.85);
  } else {
    // BOSS WAVE (Wave 5, 10, 15, ...): Vanguard + Dread Bone Giant + Reinforcements
    pushGroup('skeleton', 5 + loopScale * 2, 0.72, 0.15);
    pushGroup('knight', 2 + loopScale, 1.3, 0.9);
    pushGroup('boss', 1, 1.0, 1.4);
    pushGroup('bat', 5 + loopScale * 2, 0.6, 1.2);
    pushGroup('rat', 7 + loopScale * 2, 0.38, 1.2);
    pushGroup('slime', 2 + loopScale, 1.4, 1.0);
  }

  return queue;
}
