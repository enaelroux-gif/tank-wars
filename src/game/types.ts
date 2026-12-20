export type GameMode = 'menu' | 'playing' | 'paused' | 'victory' | 'defeat';
export type PlayerMode = 'solo' | 'coop2p';

export type Team = 'ally' | 'enemy';

export type BattlePhase = 'outposts' | 'castle_siege';

export type SquadOrder =
  | 'west'
  | 'east'
  | 'castle'
  | 'attack_west'
  | 'attack_east'
  | 'attack_castle'
  | 'follow'
  | 'custom';

export type AllyTankStance = 'defense' | 'attack';

export type TankRole = 'commander' | 'heavy' | 'sniper' | 'repair' | 'scout';

export type EnemyTankKind = 'light' | 'medium' | 'siege';

export type StructureId =
  | 'ally_west'
  | 'ally_east'
  | 'ally_west_rear'
  | 'ally_east_rear'
  | 'ally_factory_west'
  | 'ally_factory_east'
  | 'ally_castle'
  | 'enemy_west'
  | 'enemy_east'
  | 'enemy_west_rear'
  | 'enemy_east_rear'
  | 'enemy_factory_west'
  | 'enemy_factory_east'
  | 'enemy_castle';

export interface StructureSnapshot {
  id: StructureId;
  team: Team;
  label: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  shielded?: boolean;
}

export interface TankAllySnapshot {
  id: string;
  role: TankRole;
  name: string;
  x: number;
  z: number;
  targetX: number | null;
  targetZ: number | null;
  travelRemaining: number; // seconds until arrival at placed waypoint
  isRetreating: boolean;
  stance: AllyTankStance;
  respawnTimer: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export type InfantrySkill = 'antitank' | 'sniper' | 'medic' | 'assault';
export type InfantryGroup = 'alpha' | 'bravo' | 'charlie';

export interface InfantryMapSnapshot {
  id: number;
  team: Team;
  group: InfantryGroup;
  name: string;
  skill: InfantrySkill;
  x: number;
  z: number;
  targetX: number | null;
  targetZ: number | null;
  travelRemaining: number;
  isRetreating: boolean;
  respawnTimer: number;
  alive: boolean;
  hp: number;
  maxHp: number;
}

export interface EnemyUnitMapSnapshot {
  id: number;
  x: number;
  z: number;
  kind: EnemyTankKind | 'defender';
}

export interface EventBanner {
  id: number;
  title: string;
  subtitle?: string;
  tone: 'info' | 'warning' | 'danger' | 'success';
}

export interface BarrageSnapshot {
  id: string;
  x: number;
  z: number;
  angle: number;
  width: number;
  hp: number;
  maxHp: number;
}

export interface HudSnapshot {
  mode: GameMode;
  playerMode: PlayerMode;
  phase: BattlePhase;
  enemyPhase: BattlePhase;
  order: SquadOrder;
  mapOpen: boolean;
  wave: number;
  maxWaves: number;
  waveCountdown: number;
  enemiesRemaining: number;
  enemiesKilled: number;
  gold: number;
  score: number;
  bestScore: number;
  playerX: number;
  playerZ: number;
  playerHp: number;
  playerMaxHp: number;
  playerAlive: boolean;
  respawnTimer: number;
  player2X: number;
  player2Z: number;
  player2Hp: number;
  player2MaxHp: number;
  player2Alive: boolean;
  p2RespawnTimer: number;
  p2BarrageCooldown: number;
  reloadRatio: number; // 1 = ready, 0 = just fired
  barrageCooldown: number;
  barrageMaxCooldown: number;
  repairCost: number;
  recruitCost: number;
  canRepair: boolean;
  repairTargetLabel: string | null;
  hasDeadAlly: boolean;
  allyFactoryAliveCount: number;
  enemyFactoryAliveCount: number;
  allyOutposts: {
    west: StructureSnapshot;
    east: StructureSnapshot;
    westRear: StructureSnapshot;
    eastRear: StructureSnapshot;
  };
  allyFactories: {
    west: StructureSnapshot;
    east: StructureSnapshot;
  };
  allyCastle: StructureSnapshot;
  enemyOutposts: {
    west: StructureSnapshot;
    east: StructureSnapshot;
    westRear: StructureSnapshot;
    eastRear: StructureSnapshot;
  };
  enemyFactories: {
    west: StructureSnapshot;
    east: StructureSnapshot;
  };
  enemyCastle: StructureSnapshot;
  allies: TankAllySnapshot[];
  infantryUnits: InfantryMapSnapshot[];
  enemyUnits: EnemyUnitMapSnapshot[];
  barrages: BarrageSnapshot[];
  banner: EventBanner | null;
  muted: boolean;
  contextLost: boolean;
  webglUnavailable: boolean;
}

export const WORLD_CONFIG = {
  // Grand alpine valley (~420 m wide x 1,032 m long!) — true 45° diagonal outpost arc at R = 260 m
  playableHalfX: 210,
  playableMinZ: -516,
  playableMaxZ: 516,

  // Allied Base (Far South, +Z) — Castle at (0, 460) + 4 Outposts all at radius ~260 m + 2 Tank Factories
  allyCastlePos: { x: 0, z: 460 },
  allyCastleGateZ: 449,
  allyFactoryWestPos: { x: -58, z: 392 },
  allyFactoryEastPos: { x: 58, z: 392 },
  allyWestOutpostPos: { x: -42, z: 203 },
  allyEastOutpostPos: { x: 42, z: 203 },
  allyWestRearOutpostPos: { x: -184, z: 276 },
  allyEastRearOutpostPos: { x: 184, z: 276 },

  // Enemy Base (Far North, -Z) — Symmetric Castle at (0, -460) + 4 Outposts + 2 Tank Factories
  enemyCastlePos: { x: 0, z: -460 },
  enemyCastleGateZ: -449,
  enemyFactoryWestPos: { x: -58, z: -392 },
  enemyFactoryEastPos: { x: 58, z: -392 },
  enemyWestOutpostPos: { x: -42, z: -203 },
  enemyEastOutpostPos: { x: 42, z: -203 },
  enemyWestRearOutpostPos: { x: -184, z: -276 },
  enemyEastRearOutpostPos: { x: 184, z: -276 },

  castleRadius: 9.8,
  castleMaxHp: 4500,
  outpostRadius: 5.0,
  outpostMaxHp: 2200,
  factoryRadius: 7.4,
  factoryMaxHp: 1900,

  spawnWestPos: { x: -42, z: -360 },
  spawnEastPos: { x: 42, z: -360 },

  repairCost: 40,
  repairAmount: 520,
  recruitCost: 60,
  barrageCooldown: 8.0,
  barrageMaxHp: 900,
  barrageWidth: 18,
  barrageDepth: 2.8,
  barrageMaxActive: 3,
  maxWaves: 10,
} as const;

export const BEST_SCORE_STORAGE_KEY = 'bastion_deux_tours_tanks_v2_best';

export function loadBestScore(): number {
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_STORAGE_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score: number): void {
  try {
    const current = loadBestScore();
    if (score > current) {
      window.localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(Math.floor(score)));
    }
  } catch {
    // Ignore storage unavailability
  }
}
