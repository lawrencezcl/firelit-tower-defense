export type TowerType = 'archer' | 'bombard' | 'storm' | 'guard';

export type EnemyType =
  | 'skeleton'
  | 'rat'
  | 'slime'
  | 'small_slime'
  | 'knight'
  | 'bat'
  | 'boss';

export type GamePhase =
  | 'title'
  | 'playing'
  | 'paused'
  | 'transition_crumble'
  | 'transition_build'
  | 'gameover';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TowerTierStats {
  cost: number;
  range: number;
  damage: number;
  cooldown: number;
  splashRadius?: number;
  chainCount?: number;
  slowFactor?: number;
  slowDuration?: number;
  soldierCount?: number;
  soldierHp?: number;
  soldierDamage?: number;
  projectileSpeed?: number;
  label: string;
}

export interface TowerDefinition {
  type: TowerType;
  name: string;
  hotkey: string;
  role: string;
  canHitFlyers: boolean;
  tiers: [TowerTierStats, TowerTierStats, TowerTierStats];
}

export interface EnemyArchetype {
  type: EnemyType;
  name: string;
  maxHp: number;
  speed: number;
  reward: number;
  damageToFootman: number;
  attackCooldown: number;
  lifeCost: number;
  arrowArmor: number; // multiplier applied to arrow damage (e.g. 0.45 = 55% armor)
  magicArmor: number; // multiplier applied to storm/magic damage
  radius: number;
  isFlyer: boolean;
  isBoss?: boolean;
  splitsInto?: number;
}

export interface BuildPadSpec {
  id: string;
  x: number;
  y: number;
  z: number;
  defaultRally?: Vec2;
}

export interface PropSpec {
  kind:
    | 'ruined_wall'
    | 'watchtower'
    | 'palisade'
    | 'dead_tree'
    | 'gravestone'
    | 'cart'
    | 'barrel'
    | 'crate'
    | 'bones'
    | 'cobweb'
    | 'banner'
    | 'fence'
    | 'well'
    | 'rock';
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
}

export interface LevelPalette {
  name: string;
  subtitle: string;
  rockDark: number;
  rockMid: number;
  earthTop: number;
  roadStone: number;
  roadMud: number;
  streamColor: number;
  foliageDead: number;
  ruinStone: number;
  bannerColor: number;
  moonColor: number;
  hemiSky: number;
  hemiGround: number;
  fogColor: number;
  beaconTint: number;
  accentCrystal: number;
}

export interface LevelSpec {
  index: number;
  id: string;
  palette: LevelPalette;
  slabHalfW: number;
  slabHalfD: number;
  roadWidth: number;
  roadWaypoints: Vec2[];
  streamWaypoints: Vec2[];
  bridgeRoadT: number;
  pads: BuildPadSpec[];
  props: PropSpec[];
}

export interface TowerState {
  id: string;
  padId: string;
  type: TowerType;
  tier: 1 | 2 | 3;
  x: number;
  y: number;
  z: number;
  buildProgress: number; // 0 -> 1 over ~0.48s
  cooldownTimer: number;
  aimYaw: number;
  chargeProgress: number;
  recoil: number;
  attackAnim: number;
  rallyX: number;
  rallyZ: number;
  totalInvested: number;
  kills: number;
}

export interface FootmanState {
  id: string;
  towerId: string;
  slotIndex: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  homeX: number;
  homeZ: number;
  hp: number;
  maxHp: number;
  damage: number;
  alive: boolean;
  respawnTimer: number;
  engagedEnemyId: string | null;
  attackCooldown: number;
  swingAnim: number;
  hitFlash: number;
  walkPhase: number;
}

export interface EnemyState {
  id: string;
  type: EnemyType;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pathDist: number;
  laneOffset: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  isFlyer: boolean;
  isBoss: boolean;
  hasTorch: boolean;
  engagedFootmanId: string | null;
  attackCooldown: number;
  attackAnim: number;
  hitFlash: number;
  slowTimer: number;
  slowFactor: number;
  knockbackTimer: number;
  walkPhase: number;
  stepAccumulator: number;
  dying: boolean;
  deathTimer: number;
  reward: number;
  lifeCost: number;
  arrowArmor: number;
  magicArmor: number;
  damageToFootman: number;
}

export interface ProjectileState {
  id: string;
  kind: 'arrow' | 'shell';
  towerId: string;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetEnemyId: string | null;
  progress: number;
  duration: number;
  arcHeight: number;
  damage: number;
  splashRadius: number;
  canHitFlyers: boolean;
}

export interface WaveSpawnEntry {
  type: EnemyType;
  delayAfterPrev: number;
  laneBias: number;
}

export interface SimEvent {
  type:
    | 'arrow_fire'
    | 'arrow_hit'
    | 'cannon_fire'
    | 'cannon_boom'
    | 'lightning_bolt'
    | 'sword_clash'
    | 'tower_build_start'
    | 'tower_build_done'
    | 'tower_upgrade'
    | 'tower_sell'
    | 'enemy_die'
    | 'enemy_leak'
    | 'wave_start'
    | 'boss_enter'
    | 'boss_step'
    | 'slime_split'
    | 'level_crumble'
    | 'level_rebuild'
    | 'beacon_extinguished';
  x: number;
  y: number;
  z: number;
  tx?: number;
  ty?: number;
  tz?: number;
  chainPoints?: Vec3[];
  enemyType?: EnemyType;
  towerType?: TowerType;
  amount?: number;
  isCrit?: boolean;
}

export interface SelectedEntityInfo {
  kind: 'pad' | 'tower';
  padId: string;
  tower?: TowerState;
  screenX: number;
  screenY: number;
  worldX: number;
  worldZ: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  lives: number;
  maxLives: number;
  gold: number;
  wave: number;
  levelNumber: number;
  levelName: string;
  levelSubtitle: string;
  kills: number;
  score: number;
  waveActive: boolean;
  nextWaveCountdown: number;
  earlyBonusPreview: number;
  bossActive: boolean;
  bossHpRatio: number;
  bossName: string;
  speedMultiplier: 1 | 2;
  muted: boolean;
  quickPlaceType: TowerType | null;
  rallyModeTowerId: string | null;
  selected: SelectedEntityInfo | null;
  hoveredPadId: string | null;
  bannerText: string | null;
  bannerSubtext: string | null;
}
