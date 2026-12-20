import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  BarrageVisual,
  CastleVisual,
  FactoryVisual,
  InfantrySquadVisual,
  OutpostVisual,
  TankVisual,
  createBarrageModel,
  createCastleModel,
  createFactoryModel,
  createInfantrySquadModel,
  createOutpostModel,
  createTankModel,
} from './models';
import { buildTerrainEnvironment } from './terrain';
import { MaterialLibrary, createMaterialLibrary } from './textures';
import {
  AllyTankStance,
  BattlePhase,
  EnemyTankKind,
  EventBanner,
  GameMode,
  HudSnapshot,
  InfantryGroup,
  InfantrySkill,
  PlayerMode,
  SquadOrder,
  StructureId,
  TankRole,
  Team,
  WORLD_CONFIG,
  loadBestScore,
  saveBestScore,
} from './types';

interface StructureState {
  id: StructureId;
  team: Team;
  label: string;
  x: number;
  z: number;
  radius: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  fireCooldown: number;
}

interface AlliedTank {
  id: string;
  role: TankRole;
  name: string;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hullAngle: number;
  turretAngle: number;
  radius: number;
  speed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  range: number;
  damage: number;
  reloadTime: number;
  fireTimer: number;
  healTimer: number;
  slotIndex: number;
  customTarget: { x: number; z: number } | null;
  travelRemaining: number;
  isRetreating: boolean;
  stance: AllyTankStance;
  hasStanceOverride: boolean;
  lastDeathPos: { x: number; z: number } | null;
  respawnTimer: number;
  markerMesh?: THREE.Mesh;
  visual: TankVisual;
}

interface EnemyTank {
  id: number;
  team: 'enemy';
  isDefender: boolean;
  defenderRole?: TankRole;
  kind: EnemyTankKind;
  lane: 'west' | 'east';
  x: number;
  z: number;
  vx: number;
  vz: number;
  hullAngle: number;
  turretAngle: number;
  radius: number;
  speed: number;
  hp: number;
  maxHp: number;
  range: number;
  damage: number;
  structureDamage: number;
  reloadTime: number;
  fireTimer: number;
  healTimer: number;
  goldValue: number;
  scoreValue: number;
  respawnTimer: number;
  lastDeathPos: { x: number; z: number } | null;
  alive: boolean;
  visual: TankVisual;
}

interface InfantrySquad {
  id: number;
  team: Team;
  group: InfantryGroup;
  name: string;
  skill: InfantrySkill;
  lane: 'west' | 'center' | 'east';
  x: number;
  z: number;
  vx: number;
  vz: number;
  facingAngle: number;
  radius: number;
  speed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  range: number;
  damage: number;
  structureDamage: number;
  reloadTime: number;
  fireTimer: number;
  healTimer: number;
  customTarget: { x: number; z: number } | null;
  travelRemaining: number;
  isRetreating: boolean;
  respawnTimer: number;
  lastDeathPos: { x: number; z: number } | null;
  returningToDeath: boolean;
  markerMesh?: THREE.Mesh;
  visual: InfantrySquadVisual;
}

interface ShellProjectile {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fromAlly: boolean;
  damage: number;
  structureDamage: number;
  splashRadius: number;
  life: number;
  isArtillery?: boolean;
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  grow: number;
}

interface ShockRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface BarrageState {
  id: string;
  x: number;
  z: number;
  angle: number;
  width: number;
  depth: number;
  hp: number;
  maxHp: number;
  riseProgress: number;
  visual: BarrageVisual;
}

// Module-level preallocated math helpers
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.6);

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class BastionEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private sound = new SoundEngine();

  private isSoftwareGl = false;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private camera2!: THREE.PerspectiveCamera;
  private fog!: THREE.FogExp2;
  private sunLight!: THREE.DirectionalLight;
  private mats!: MaterialLibrary;
  private terrainCleanup!: () => void;

  // Mirrored Castles, 8 Outposts (4 per camp) & 4 Tank Factories (2 per camp)
  private allyCastleVis!: CastleVisual;
  private allyWestVis!: OutpostVisual;
  private allyEastVis!: OutpostVisual;
  private allyWestRearVis!: OutpostVisual;
  private allyEastRearVis!: OutpostVisual;
  private allyFactoryWestVis!: FactoryVisual;
  private allyFactoryEastVis!: FactoryVisual;
  private enemyCastleVis!: CastleVisual;
  private enemyWestVis!: OutpostVisual;
  private enemyEastVis!: OutpostVisual;
  private enemyWestRearVis!: OutpostVisual;
  private enemyEastRearVis!: OutpostVisual;
  private enemyFactoryWestVis!: FactoryVisual;
  private enemyFactoryEastVis!: FactoryVisual;
  private aimReticle!: THREE.Mesh;

  // Shared VFX geometries/materials
  private shellAllyGeo!: THREE.SphereGeometry;
  private shellEnemyGeo!: THREE.SphereGeometry;
  private shellAllyMat!: THREE.MeshBasicMaterial;
  private shellEnemyMat!: THREE.MeshBasicMaterial;
  private shellArtMat!: THREE.MeshBasicMaterial;
  private particleGeo!: THREE.BoxGeometry;
  private ringGeo!: THREE.RingGeometry;
  private markerGeo!: THREE.RingGeometry;

  // Game state
  private mode: GameMode = 'menu';
  private playerMode: PlayerMode = 'solo';
  private phase: BattlePhase = 'outposts'; // Allied defense phase
  private enemyPhase: BattlePhase = 'outposts'; // Enemy defense phase
  private order: SquadOrder = 'west';
  private mapOpen = false;
  private wave = 1;
  private waveCountdown = 0;
  private waveSpawnTimer = 1.5;
  private waveSpawnedCount = 0;
  private waveTargetCount = 6;
  private enemiesKilled = 0;
  private gold = 100;
  private score = 0;
  private bestScore = loadBestScore();
  private barrageCooldown = 0;
  private p2BarrageCooldown = 0;
  private barrageSeq = 1;
  private barrages: BarrageState[] = [];
  private respawnTimer = 0;
  private respawnTimer2 = 0;
  private nextEnemyId = 1;
  private bannerId = 1;
  private banner: EventBanner | null = null;
  private bannerTimer = 0;
  private contextLost = false;
  private webglUnavailable = false;

  // Structures
  private allyCastle!: StructureState;
  private allyWest!: StructureState;
  private allyEast!: StructureState;
  private allyWestRear!: StructureState;
  private allyEastRear!: StructureState;
  private allyFactoryWest!: StructureState;
  private allyFactoryEast!: StructureState;
  private enemyCastle!: StructureState;
  private enemyWest!: StructureState;
  private enemyEast!: StructureState;
  private enemyWestRear!: StructureState;
  private enemyEastRear!: StructureState;
  private enemyFactoryWest!: StructureState;
  private enemyFactoryEast!: StructureState;

  // Tanks, infantry squads & pools
  private playerTank!: AlliedTank;
  private player2Tank: AlliedTank | null = null;
  private allies: AlliedTank[] = [];
  private enemies: EnemyTank[] = [];
  private enemyDefenders: EnemyTank[] = [];
  private infantrySquads: InfantrySquad[] = [];
  private nextInfantryId = 1;
  private shells: ShellProjectile[] = [];
  private particles: Particle[] = [];
  private shockRings: ShockRing[] = [];

  // Input state
  private keys: Record<string, boolean> = {};
  private pointerDown = false;
  private pointerOnGround = new THREE.Vector3(0, 0.6, 0);
  private pointerMoved = false;
  private cameraYaw = 0;
  private cameraDistance = 30;
  private cameraPitchHeight = 22;
  private orbiting = false;
  private orbitLastX = 0;
  private shakeIntensity = 0;
  private elapsed = 0;
  private smokeTimer = 0;
  private hudEmitTimer = 0;

  // Frame loop
  private frameId = 0;
  private disposed = false;
  private lastFrameTime = 0;

  private onResizeBound = () => this.handleResize();
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onWheelBound = (e: WheelEvent) => this.handleWheel(e);
  private onContextMenuBound = (e: MouseEvent) => e.preventDefault();
  private onContextLostBound = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.emitHud();
  };
  private onContextRestoredBound = () => {
    this.contextLost = false;
    this.emitHud();
  };

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    if (!this.initThree()) {
      this.webglUnavailable = true;
      this.emitHud();
      return;
    }

    this.initWorld();
    this.resetSimulationState('menu');
    this.bindEvents();

    this.lastFrameTime = performance.now();
    this.emitHud();
    this.scheduleNextFrame();
  }

  private initThree(): boolean {
    try {
      this.isSoftwareGl = detectSoftwareGl();
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      return false;
    }

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcde0ef);
    this.fog = new THREE.FogExp2(0xd6e3ee, 0.0046);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.5, 440);
    this.camera.position.set(0, 56, 310);
    this.camera.lookAt(0, 2, 180);

    this.camera2 = new THREE.PerspectiveCamera(48, Math.max(1, w / 2) / h, 0.5, 440);
    this.camera2.position.set(10, 22, 270);
    this.camera2.lookAt(10, 1, 237);

    const hemi = new THREE.HemisphereLight(0x9ac7ef, 0x6b6046, 0.88);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.05);
    this.sunLight.position.set(55, 86, 288);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 280;
    this.sunLight.shadow.camera.left = -96;
    this.sunLight.shadow.camera.right = 96;
    this.sunLight.shadow.camera.top = 96;
    this.sunLight.shadow.camera.bottom = -96;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    this.sunLight.target.position.set(0, 0, 240);
    this.scene.add(this.sunLight.target);
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x8ec5ff, 0.65);
    rimLight.position.set(-40, 28, -55);
    this.scene.add(rimLight);

    this.mats = createMaterialLibrary(this.renderer);

    this.shellAllyGeo = new THREE.SphereGeometry(0.3, 7, 7);
    this.shellEnemyGeo = new THREE.SphereGeometry(0.32, 7, 7);
    this.shellAllyMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    this.shellEnemyMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    this.shellArtMat = new THREE.MeshBasicMaterial({ color: 0xffb703 });
    this.particleGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    this.ringGeo = new THREE.RingGeometry(0.84, 1.0, 32);
    this.ringGeo.rotateX(-Math.PI / 2);
    this.markerGeo = new THREE.RingGeometry(1.15, 1.48, 24);
    this.markerGeo.rotateX(-Math.PI / 2);

    return true;
  }

  private initWorld(): void {
    const terrain = buildTerrainEnvironment(this.scene, this.mats);
    this.terrainCleanup = terrain.dispose;

    // Allied Base (South, +Z, facing North -Z)
    this.allyCastleVis = createCastleModel(this.mats, 'ally');
    this.allyCastleVis.root.position.set(WORLD_CONFIG.allyCastlePos.x, 0, WORLD_CONFIG.allyCastlePos.z);
    this.scene.add(this.allyCastleVis.root);

    this.allyWestVis = createOutpostModel(this.mats, 'ally');
    this.allyWestVis.root.position.set(WORLD_CONFIG.allyWestOutpostPos.x, 0, WORLD_CONFIG.allyWestOutpostPos.z);
    this.scene.add(this.allyWestVis.root);

    this.allyEastVis = createOutpostModel(this.mats, 'ally');
    this.allyEastVis.root.position.set(WORLD_CONFIG.allyEastOutpostPos.x, 0, WORLD_CONFIG.allyEastOutpostPos.z);
    this.scene.add(this.allyEastVis.root);

    this.allyWestRearVis = createOutpostModel(this.mats, 'ally');
    this.allyWestRearVis.root.position.set(WORLD_CONFIG.allyWestRearOutpostPos.x, 0, WORLD_CONFIG.allyWestRearOutpostPos.z);
    this.scene.add(this.allyWestRearVis.root);

    this.allyEastRearVis = createOutpostModel(this.mats, 'ally');
    this.allyEastRearVis.root.position.set(WORLD_CONFIG.allyEastRearOutpostPos.x, 0, WORLD_CONFIG.allyEastRearOutpostPos.z);
    this.scene.add(this.allyEastRearVis.root);

    this.allyFactoryWestVis = createFactoryModel(this.mats, 'ally');
    this.allyFactoryWestVis.root.position.set(WORLD_CONFIG.allyFactoryWestPos.x, 0, WORLD_CONFIG.allyFactoryWestPos.z);
    this.scene.add(this.allyFactoryWestVis.root);

    this.allyFactoryEastVis = createFactoryModel(this.mats, 'ally');
    this.allyFactoryEastVis.root.position.set(WORLD_CONFIG.allyFactoryEastPos.x, 0, WORLD_CONFIG.allyFactoryEastPos.z);
    this.scene.add(this.allyFactoryEastVis.root);

    // Enemy Base (North, -Z, rotated 180° to face South +Z!)
    this.enemyCastleVis = createCastleModel(this.mats, 'enemy');
    this.enemyCastleVis.root.position.set(WORLD_CONFIG.enemyCastlePos.x, 0, WORLD_CONFIG.enemyCastlePos.z);
    this.enemyCastleVis.root.rotation.y = Math.PI;
    this.scene.add(this.enemyCastleVis.root);

    this.enemyWestVis = createOutpostModel(this.mats, 'enemy');
    this.enemyWestVis.root.position.set(WORLD_CONFIG.enemyWestOutpostPos.x, 0, WORLD_CONFIG.enemyWestOutpostPos.z);
    this.enemyWestVis.root.rotation.y = Math.PI;
    this.scene.add(this.enemyWestVis.root);

    this.enemyEastVis = createOutpostModel(this.mats, 'enemy');
    this.enemyEastVis.root.position.set(WORLD_CONFIG.enemyEastOutpostPos.x, 0, WORLD_CONFIG.enemyEastOutpostPos.z);
    this.enemyEastVis.root.rotation.y = Math.PI;
    this.scene.add(this.enemyEastVis.root);

    this.enemyWestRearVis = createOutpostModel(this.mats, 'enemy');
    this.enemyWestRearVis.root.position.set(WORLD_CONFIG.enemyWestRearOutpostPos.x, 0, WORLD_CONFIG.enemyWestRearOutpostPos.z);
    this.enemyWestRearVis.root.rotation.y = Math.PI;
    this.scene.add(this.enemyWestRearVis.root);

    this.enemyEastRearVis = createOutpostModel(this.mats, 'enemy');
    this.enemyEastRearVis.root.position.set(WORLD_CONFIG.enemyEastRearOutpostPos.x, 0, WORLD_CONFIG.enemyEastRearOutpostPos.z);
    this.enemyEastRearVis.root.rotation.y = Math.PI;
    this.scene.add(this.enemyEastRearVis.root);

    this.enemyFactoryWestVis = createFactoryModel(this.mats, 'enemy');
    this.enemyFactoryWestVis.root.position.set(WORLD_CONFIG.enemyFactoryWestPos.x, 0, WORLD_CONFIG.enemyFactoryWestPos.z);
    this.enemyFactoryWestVis.root.rotation.y = Math.PI;
    this.scene.add(this.enemyFactoryWestVis.root);

    this.enemyFactoryEastVis = createFactoryModel(this.mats, 'enemy');
    this.enemyFactoryEastVis.root.position.set(WORLD_CONFIG.enemyFactoryEastPos.x, 0, WORLD_CONFIG.enemyFactoryEastPos.z);
    this.enemyFactoryEastVis.root.rotation.y = Math.PI;
    this.scene.add(this.enemyFactoryEastVis.root);

    // Aim reticle
    const retGeo = new THREE.RingGeometry(1.05, 1.32, 24);
    retGeo.rotateX(-Math.PI / 2);
    this.aimReticle = new THREE.Mesh(
      retGeo,
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.82, depthWrite: false })
    );
    this.aimReticle.position.set(0, 0.16, 0);
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private clearDynamicEntities(): void {
    if (this.playerTank) this.scene.remove(this.playerTank.visual.root);
    if (this.player2Tank) {
      this.scene.remove(this.player2Tank.visual.root);
      this.player2Tank = null;
    }
    this.allies.forEach((a) => {
      this.scene.remove(a.visual.root);
      if (a.markerMesh) this.scene.remove(a.markerMesh);
    });
    this.allies = [];
    this.enemies.forEach((e) => this.scene.remove(e.visual.root));
    this.enemies = [];
    this.enemyDefenders.forEach((d) => this.scene.remove(d.visual.root));
    this.enemyDefenders = [];
    this.infantrySquads.forEach((sq) => {
      this.scene.remove(sq.visual.root);
      if (sq.markerMesh) this.scene.remove(sq.markerMesh);
    });
    this.infantrySquads = [];
    this.shells.forEach((s) => this.scene.remove(s.mesh));
    this.shells = [];
    this.particles.forEach((p) => {
      this.scene.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    });
    this.particles = [];
    this.shockRings.forEach((r) => {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    });
    this.shockRings = [];
    this.barrages.forEach((b) => this.scene.remove(b.visual.root));
    this.barrages = [];
  }

  private resetSimulationState(targetMode: GameMode): void {
    this.clearDynamicEntities();

    this.mode = targetMode;
    this.phase = 'outposts';
    this.enemyPhase = 'outposts';
    this.order = 'west';
    this.mapOpen = false;
    this.wave = 1;
    this.waveCountdown = 0;
    this.waveSpawnTimer = 1.6;
    this.waveSpawnedCount = 0;
    this.waveTargetCount = 6;
    this.enemiesKilled = 0;
    this.gold = 100;
    this.score = 0;
    this.barrageCooldown = 0;
    this.p2BarrageCooldown = 0;
    this.respawnTimer = 0;
    this.respawnTimer2 = 0;
    this.banner = null;
    this.bannerTimer = 0;
    this.shakeIntensity = 0;
    this.cameraYaw = 0;

    (this.scene.background as THREE.Color).setHex(0xcde0ef);
    this.fog.color.setHex(0xd6e3ee);
    this.fog.density = 0.0046;
    this.sunLight.color.setHex(0xfff1d6);
    this.sunLight.intensity = 2.05;

    // Initialize symmetrical structures
    this.allyCastle = {
      id: 'ally_castle',
      team: 'ally',
      label: 'Château Allié',
      x: WORLD_CONFIG.allyCastlePos.x,
      z: WORLD_CONFIG.allyCastleGateZ,
      radius: WORLD_CONFIG.castleRadius,
      hp: WORLD_CONFIG.castleMaxHp,
      maxHp: WORLD_CONFIG.castleMaxHp,
      destroyed: false,
      fireCooldown: 0.7,
    };
    this.allyWest = {
      id: 'ally_west',
      team: 'ally',
      label: 'Avant-Poste Ouest Av.',
      x: WORLD_CONFIG.allyWestOutpostPos.x,
      z: WORLD_CONFIG.allyWestOutpostPos.z,
      radius: WORLD_CONFIG.outpostRadius,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
      fireCooldown: 0.9,
    };
    this.allyEast = {
      id: 'ally_east',
      team: 'ally',
      label: 'Avant-Poste Est Av.',
      x: WORLD_CONFIG.allyEastOutpostPos.x,
      z: WORLD_CONFIG.allyEastOutpostPos.z,
      radius: WORLD_CONFIG.outpostRadius,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
      fireCooldown: 0.9,
    };
    this.allyWestRear = {
      id: 'ally_west_rear',
      team: 'ally',
      label: 'Avant-Poste Diag. O.',
      x: WORLD_CONFIG.allyWestRearOutpostPos.x,
      z: WORLD_CONFIG.allyWestRearOutpostPos.z,
      radius: WORLD_CONFIG.outpostRadius,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
      fireCooldown: 0.9,
    };
    this.allyEastRear = {
      id: 'ally_east_rear',
      team: 'ally',
      label: 'Avant-Poste Diag. E.',
      x: WORLD_CONFIG.allyEastRearOutpostPos.x,
      z: WORLD_CONFIG.allyEastRearOutpostPos.z,
      radius: WORLD_CONFIG.outpostRadius,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
      fireCooldown: 0.9,
    };

    this.enemyCastle = {
      id: 'enemy_castle',
      team: 'enemy',
      label: 'Château Ennemi',
      x: WORLD_CONFIG.enemyCastlePos.x,
      z: WORLD_CONFIG.enemyCastleGateZ,
      radius: WORLD_CONFIG.castleRadius,
      hp: WORLD_CONFIG.castleMaxHp,
      maxHp: WORLD_CONFIG.castleMaxHp,
      destroyed: false,
      fireCooldown: 0.7,
    };
    this.enemyWest = {
      id: 'enemy_west',
      team: 'enemy',
      label: 'AP Ennemi Ouest Av.',
      x: WORLD_CONFIG.enemyWestOutpostPos.x,
      z: WORLD_CONFIG.enemyWestOutpostPos.z,
      radius: WORLD_CONFIG.outpostRadius,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
      fireCooldown: 0.9,
    };
    this.enemyEast = {
      id: 'enemy_east',
      team: 'enemy',
      label: 'AP Ennemi Est Av.',
      x: WORLD_CONFIG.enemyEastOutpostPos.x,
      z: WORLD_CONFIG.enemyEastOutpostPos.z,
      radius: WORLD_CONFIG.outpostRadius,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
      fireCooldown: 0.9,
    };
    this.enemyWestRear = {
      id: 'enemy_west_rear',
      team: 'enemy',
      label: 'AP Ennemi Diag. O.',
      x: WORLD_CONFIG.enemyWestRearOutpostPos.x,
      z: WORLD_CONFIG.enemyWestRearOutpostPos.z,
      radius: WORLD_CONFIG.outpostRadius,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
      fireCooldown: 0.9,
    };
    this.enemyEastRear = {
      id: 'enemy_east_rear',
      team: 'enemy',
      label: 'AP Ennemi Diag. E.',
      x: WORLD_CONFIG.enemyEastRearOutpostPos.x,
      z: WORLD_CONFIG.enemyEastRearOutpostPos.z,
      radius: WORLD_CONFIG.outpostRadius,
      hp: WORLD_CONFIG.outpostMaxHp,
      maxHp: WORLD_CONFIG.outpostMaxHp,
      destroyed: false,
      fireCooldown: 0.9,
    };

    // 2 Allied Tank Factories & 2 Mirrored Enemy Tank Factories
    this.allyFactoryWest = {
      id: 'ally_factory_west',
      team: 'ally',
      label: 'Usine Ouest',
      x: WORLD_CONFIG.allyFactoryWestPos.x,
      z: WORLD_CONFIG.allyFactoryWestPos.z,
      radius: WORLD_CONFIG.factoryRadius,
      hp: WORLD_CONFIG.factoryMaxHp,
      maxHp: WORLD_CONFIG.factoryMaxHp,
      destroyed: false,
      fireCooldown: 0,
    };
    this.allyFactoryEast = {
      id: 'ally_factory_east',
      team: 'ally',
      label: 'Usine Est',
      x: WORLD_CONFIG.allyFactoryEastPos.x,
      z: WORLD_CONFIG.allyFactoryEastPos.z,
      radius: WORLD_CONFIG.factoryRadius,
      hp: WORLD_CONFIG.factoryMaxHp,
      maxHp: WORLD_CONFIG.factoryMaxHp,
      destroyed: false,
      fireCooldown: 0,
    };
    this.enemyFactoryWest = {
      id: 'enemy_factory_west',
      team: 'enemy',
      label: 'Usine Enn. O.',
      x: WORLD_CONFIG.enemyFactoryWestPos.x,
      z: WORLD_CONFIG.enemyFactoryWestPos.z,
      radius: WORLD_CONFIG.factoryRadius,
      hp: WORLD_CONFIG.factoryMaxHp,
      maxHp: WORLD_CONFIG.factoryMaxHp,
      destroyed: false,
      fireCooldown: 0,
    };
    this.enemyFactoryEast = {
      id: 'enemy_factory_east',
      team: 'enemy',
      label: 'Usine Enn. E.',
      x: WORLD_CONFIG.enemyFactoryEastPos.x,
      z: WORLD_CONFIG.enemyFactoryEastPos.z,
      radius: WORLD_CONFIG.factoryRadius,
      hp: WORLD_CONFIG.factoryMaxHp,
      maxHp: WORLD_CONFIG.factoryMaxHp,
      destroyed: false,
      fireCooldown: 0,
    };

    // Reset all visuals
    const resetOutpostVis = (vis: OutpostVisual) => {
      vis.aliveGroup.visible = true;
      vis.rubbleGroup.visible = false;
      vis.hpBar.group.visible = true;
      vis.hpBar.setRatio(1);
    };
    const resetFactoryVis = (vis: FactoryVisual) => {
      vis.aliveGroup.visible = true;
      vis.rubbleGroup.visible = false;
      vis.hpBar.group.visible = true;
      vis.hpBar.setRatio(1);
      vis.beaconMat.emissiveIntensity = 1.6;
    };
    resetOutpostVis(this.allyWestVis);
    resetOutpostVis(this.allyEastVis);
    resetOutpostVis(this.allyWestRearVis);
    resetOutpostVis(this.allyEastRearVis);
    resetOutpostVis(this.enemyWestVis);
    resetOutpostVis(this.enemyEastVis);
    resetOutpostVis(this.enemyWestRearVis);
    resetOutpostVis(this.enemyEastRearVis);
    resetFactoryVis(this.allyFactoryWestVis);
    resetFactoryVis(this.allyFactoryEastVis);
    resetFactoryVis(this.enemyFactoryWestVis);
    resetFactoryVis(this.enemyFactoryEastVis);

    this.allyCastleVis.hpBar.setRatio(1);
    if (this.allyCastleVis.shieldDome) this.allyCastleVis.shieldDome.visible = true;
    this.enemyCastleVis.hpBar.setRatio(1);
    if (this.enemyCastleVis.shieldDome) this.enemyCastleVis.shieldDome.visible = true;

    // 3 Groups of 15 Allied & 3 Mirrored Groups of 15 Enemy Skilled Soldiers (45 vs 45 = 90 total)
    const groupTemplate: Array<{ skill: InfantrySkill; col: number; row: number; code: string }> = [
      // Row 0 (Front line: 3 Assault + 2 Antitank flanks)
      { skill: 'antitank', col: -2, row: 0, code: 'AT-1' },
      { skill: 'assault', col: -1, row: 0, code: 'AS-1' },
      { skill: 'assault', col: 0, row: 0, code: 'AS-2' },
      { skill: 'assault', col: 1, row: 0, code: 'AS-3' },
      { skill: 'antitank', col: 2, row: 0, code: 'AT-2' },
      // Row 1 (Mid line: 2 Antitank + 3 Medics)
      { skill: 'antitank', col: -2, row: 1, code: 'AT-3' },
      { skill: 'medic', col: -1, row: 1, code: 'MD-1' },
      { skill: 'medic', col: 0, row: 1, code: 'MD-2' },
      { skill: 'medic', col: 1, row: 1, code: 'MD-3' },
      { skill: 'antitank', col: 2, row: 1, code: 'AT-4' },
      // Row 2 (Support line: 4 Snipers + 1 Medic)
      { skill: 'sniper', col: -2, row: 2, code: 'SN-1' },
      { skill: 'sniper', col: -1, row: 2, code: 'SN-2' },
      { skill: 'medic', col: 0, row: 2, code: 'MD-4' },
      { skill: 'sniper', col: 1, row: 2, code: 'SN-3' },
      { skill: 'sniper', col: 2, row: 2, code: 'SN-4' },
    ];
    const groups: Array<{
      id: InfantryGroup;
      label: string;
      enemyLabel: string;
      lane: 'west' | 'center' | 'east';
      cx: number;
      cz: number;
    }> = [
      { id: 'alpha', label: 'Alpha', enemyLabel: 'Oméga-A', lane: 'west', cx: -115, cz: 245 },
      { id: 'bravo', label: 'Bravo', enemyLabel: 'Oméga-B', lane: 'center', cx: 0, cz: 215 },
      { id: 'charlie', label: 'Charlie', enemyLabel: 'Oméga-C', lane: 'east', cx: 115, cz: 245 },
    ];
    const spacingX = 6.2;
    const spacingZ = 6.0;
    groups.forEach((grp) => {
      groupTemplate.forEach((slot) => {
        const sx = grp.cx + slot.col * spacingX;
        const sz = grp.cz + slot.row * spacingZ;
        this.infantrySquads.push(
          this.spawnInfantrySquad('ally', grp.id, `${grp.label} ${slot.code}`, grp.lane, sx, sz, slot.skill),
          this.spawnInfantrySquad('enemy', grp.id, `${grp.enemyLabel} ${slot.code}`, grp.lane, sx, -sz, slot.skill)
        );
      });
    });

    // Allied Commander (+ Player 2 Commander in 2P Split-Screen) + 9 Allied Squad Tanks
    const isCoop = targetMode !== 'menu' && this.playerMode === 'coop2p';
    this.playerTank = this.spawnAlliedTank('player', 'commander', isCoop ? 'Commandant J1' : 'Commandant', isCoop ? -10 : 0, 240, 0);
    if (isCoop) {
      const p2 = this.spawnAlliedTank('player2', 'commander', 'Commandant J2', 10, 240, 1);
      if (p2.visual.groundRing) {
        (p2.visual.groundRing.material as THREE.MeshBasicMaterial).color.setHex(0x10b981);
      }
      p2.visual.hpBar.fillMat.color.setHex(0x10b981);
      this.player2Tank = p2;
    } else {
      this.player2Tank = null;
    }
    this.allies.push(
      this.spawnAlliedTank('heavy', 'heavy', 'Char Lourd', -36, 175, 0),
      this.spawnAlliedTank('sniper', 'sniper', 'Char Sniper', 36, 175, 1),
      this.spawnAlliedTank('repair', 'repair', 'Char Réparateur', -16, 232, 2),
      this.spawnAlliedTank('scout', 'scout', 'Char Rapide', 16, 232, 3),
      this.spawnAlliedTank('heavy2', 'heavy', 'Char Lourd II', -152, 245, 4),
      this.spawnAlliedTank('sniper2', 'sniper', 'Char Sniper II', 152, 245, 5),
      this.spawnAlliedTank('scout2', 'scout', 'Char Rapide II', -78, 198, 6),
      this.spawnAlliedTank('scout3', 'scout', 'Char Rapide III', 78, 198, 7),
      this.spawnAlliedTank('repair2', 'repair', 'Char Réparateur II', 0, 258, 8)
    );

    // 9 Mirror Enemy Defender Tanks guarding Enemy Outposts!
    this.enemyDefenders.push(
      this.createEnemyDefender('heavy', 'west', -36, -175),
      this.createEnemyDefender('sniper', 'east', 36, -175),
      this.createEnemyDefender('repair', 'west', -16, -232),
      this.createEnemyDefender('scout', 'east', 16, -232),
      this.createEnemyDefender('heavy', 'west', -152, -245),
      this.createEnemyDefender('sniper', 'east', 152, -245),
      this.createEnemyDefender('scout', 'west', -78, -198),
      this.createEnemyDefender('scout', 'east', 78, -198),
      this.createEnemyDefender('repair', 'west', 0, -258)
    );

    if (targetMode === 'playing') {
      this.sound.playWaveHorn();
      if (this.playerMode === 'coop2p') {
        this.showBanner(
          'Mode 2 joueurs engagé !',
          'J1 : ZQSD + Espace + E  ·  J2 : Flèches + Entrée + L',
          'success',
          4.8
        );
      } else {
        this.showBanner(
          'Bataille engagée !',
          'Appuyez sur [F] pour déployer vos chars sur la carte',
          'info',
          4.2
        );
      }
    }

    this.emitHud();
  }

  private spawnAlliedTank(
    id: string,
    role: TankRole,
    name: string,
    x: number,
    z: number,
    slotIndex: number
  ): AlliedTank {
    const visual = createTankModel(this.mats, { team: 'ally', role });
    visual.root.position.set(x, 0, z);
    this.scene.add(visual.root);

    let maxHp = 300;
    let speed = 17.5;
    let range = 25;
    let damage = 44;
    let reloadTime = 0.68;

    if (role === 'commander') {
      maxHp = 440;
      speed = 24.0;
      range = 34;
      damage = 58;
      reloadTime = 0.56;
    } else if (role === 'heavy') {
      maxHp = 600;
      speed = 16.0;
      range = 25;
      damage = 54;
      reloadTime = 1.05;
    } else if (role === 'sniper') {
      maxHp = 260;
      speed = 17.5;
      range = 40;
      damage = 92;
      reloadTime = 1.65;
    } else if (role === 'repair') {
      maxHp = 320;
      speed = 18.5;
      range = 22;
      damage = 30;
      reloadTime = 1.25;
    } else if (role === 'scout') {
      maxHp = 290;
      speed = 23.0;
      range = 25;
      damage = 28;
      reloadTime = 0.36;
    }

    let markerMesh: THREE.Mesh | undefined;
    if (role !== 'commander') {
      markerMesh = new THREE.Mesh(
        this.markerGeo,
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      markerMesh.position.set(x, 0.14, z);
      markerMesh.visible = false;
      this.scene.add(markerMesh);
    }

    return {
      id,
      role,
      name,
      x,
      z,
      vx: 0,
      vz: 0,
      hullAngle: 0,
      turretAngle: 0,
      radius: role === 'heavy' ? 2.1 : 1.7,
      speed,
      hp: maxHp,
      maxHp,
      alive: true,
      range,
      damage,
      reloadTime,
      fireTimer: Math.random() * 0.4,
      healTimer: 1.5,
      slotIndex,
      customTarget: null,
      travelRemaining: 0,
      isRetreating: false,
      stance: 'defense',
      hasStanceOverride: false,
      lastDeathPos: null,
      respawnTimer: 0,
      markerMesh,
      visual,
    };
  }

  private spawnInfantrySquad(
    team: Team,
    group: InfantryGroup,
    name: string,
    lane: 'west' | 'center' | 'east',
    x: number,
    z: number,
    skill: InfantrySkill = 'assault'
  ): InfantrySquad {
    const visual = createInfantrySquadModel(this.mats, team, skill);
    visual.root.position.set(x, 0, z);
    if (team === 'enemy') visual.bodyGroup.rotation.y = Math.PI;
    this.scene.add(visual.root);

    let maxHp = 130;
    let speed = 14.0;
    let range = 22;
    let damage = 14;
    let structureDamage = 12;
    let reloadTime = 0.34;
    let markerColor = 0x0ea5e9;

    if (skill === 'antitank') {
      maxHp = 135;
      speed = 12.2;
      range = 26;
      damage = 32;
      structureDamage = 42;
      reloadTime = 1.55;
      markerColor = 0xf97316;
    } else if (skill === 'sniper') {
      maxHp = 105;
      speed = 12.8;
      range = 34;
      damage = 26;
      structureDamage = 18;
      reloadTime = 1.45;
      markerColor = 0xa855f7;
    } else if (skill === 'medic') {
      maxHp = 140;
      speed = 13.0;
      range = 22;
      damage = 11;
      structureDamage = 9;
      reloadTime = 0.65;
      markerColor = 0x10b981;
    }

    let markerMesh: THREE.Mesh | undefined;
    if (team === 'ally') {
      markerMesh = new THREE.Mesh(
        this.markerGeo,
        new THREE.MeshBasicMaterial({
          color: markerColor,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      markerMesh.scale.setScalar(0.68);
      markerMesh.position.set(x, 0.14, z);
      markerMesh.visible = false;
      this.scene.add(markerMesh);
    }

    return {
      id: this.nextInfantryId++,
      team,
      group,
      name,
      skill,
      lane,
      x,
      z,
      vx: 0,
      vz: 0,
      facingAngle: team === 'enemy' ? Math.PI : 0,
      radius: 1.05,
      speed,
      hp: maxHp,
      maxHp,
      alive: true,
      range,
      damage,
      structureDamage,
      reloadTime,
      fireTimer: Math.random() * reloadTime,
      healTimer: 1.5 + Math.random() * 2.5,
      customTarget: null,
      travelRemaining: 0,
      isRetreating: false,
      respawnTimer: 0,
      lastDeathPos: null,
      returningToDeath: false,
      markerMesh,
      visual,
    };
  }

  private createEnemyDefender(role: TankRole, lane: 'west' | 'east', x: number, z: number): EnemyTank {
    const visual = createTankModel(this.mats, { team: 'enemy', role });
    visual.root.position.set(x, 0, z);
    visual.bodyGroup.rotation.y = Math.PI;
    this.scene.add(visual.root);

    let maxHp = 280;
    let speed = 13.0;
    let range = 23;
    let damage = 22;
    let structureDamage = 34;
    let reloadTime = 1.65;
    let radius = 1.75;

    if (role === 'heavy') {
      maxHp = 480;
      speed = 11.0;
      range = 21;
      damage = 30;
      structureDamage = 55;
      reloadTime = 1.75;
      radius = 2.1;
    } else if (role === 'sniper') {
      maxHp = 210;
      speed = 12.5;
      range = 34;
      damage = 44;
      structureDamage = 40;
      reloadTime = 2.1;
    } else if (role === 'repair') {
      maxHp = 260;
      speed = 13.0;
      range = 20;
      damage = 16;
      structureDamage = 24;
      reloadTime = 1.75;
    } else {
      maxHp = 220;
      speed = 15.5;
      range = 22;
      damage = 16;
      structureDamage = 28;
      reloadTime = 1.05;
    }

    return {
      id: this.nextEnemyId++,
      team: 'enemy',
      isDefender: true,
      defenderRole: role,
      kind: role === 'heavy' ? 'siege' : role === 'scout' ? 'light' : 'medium',
      lane,
      x,
      z,
      vx: 0,
      vz: 0,
      hullAngle: Math.PI,
      turretAngle: Math.PI,
      radius,
      speed,
      hp: maxHp,
      maxHp,
      range,
      damage,
      structureDamage,
      reloadTime,
      fireTimer: 0.6 + Math.random() * 0.5,
      healTimer: 2.0,
      goldValue: 35,
      scoreValue: 300,
      respawnTimer: 0,
      lastDeathPos: null,
      alive: true,
      visual,
    };
  }

  private spawnEnemyWaveTank(kind: EnemyTankKind, lane: 'west' | 'east'): void {
    const sp = lane === 'west' ? WORLD_CONFIG.spawnWestPos : WORLD_CONFIG.spawnEastPos;
    const x = sp.x + (Math.random() - 0.5) * 9;
    const z = sp.z + (Math.random() - 0.5) * 5;

    const visual = createTankModel(this.mats, { team: 'enemy', enemyKind: kind });
    visual.root.position.set(x, 0, z);
    visual.bodyGroup.rotation.y = Math.PI;
    this.scene.add(visual.root);

    let maxHp = 155;
    let speed = 14.5;
    let range = 18.5;
    let damage = 14;
    let structureDamage = 26;
    let reloadTime = 1.7;
    let goldValue = 16;
    let scoreValue = 120;
    let radius = 1.55;

    if (kind === 'medium') {
      maxHp = 330;
      speed = 11.8;
      range = 21.5;
      damage = 24;
      structureDamage = 48;
      reloadTime = 1.95;
      goldValue = 28;
      scoreValue = 240;
      radius = 1.85;
    } else if (kind === 'siege') {
      maxHp = 780;
      speed = 9.2;
      range = 24.0;
      damage = 38;
      structureDamage = 92;
      reloadTime = 2.35;
      goldValue = 55;
      scoreValue = 550;
      radius = 2.55;
    }

    const mult = 1 + Math.max(0, this.wave - 1) * 0.08;
    maxHp = Math.round(maxHp * mult);

    this.enemies.push({
      id: this.nextEnemyId++,
      team: 'enemy',
      isDefender: false,
      kind,
      lane,
      x,
      z,
      vx: 0,
      vz: 0,
      hullAngle: Math.PI,
      turretAngle: Math.PI,
      radius,
      speed,
      hp: maxHp,
      maxHp,
      range,
      damage,
      structureDamage,
      reloadTime,
      fireTimer: 0.7 + Math.random() * 0.6,
      healTimer: 0,
      goldValue,
      scoreValue,
      respawnTimer: 0,
      lastDeathPos: null,
      alive: true,
      visual,
    });
  }

  private showBanner(title: string, subtitle: string | undefined, tone: EventBanner['tone'], duration = 3.6): void {
    this.banner = { id: this.bannerId++, title, subtitle, tone };
    this.bannerTimer = duration;
    this.emitHud();
  }

  // --- PUBLIC API ---
  public startGame(playerMode?: PlayerMode): void {
    this.sound.unlock();
    if (playerMode) this.playerMode = playerMode;
    this.resetSimulationState('playing');
    this.handleResize();
  }

  public returnToMenu(): void {
    this.sound.unlock();
    this.playerMode = 'solo';
    this.resetSimulationState('menu');
    this.handleResize();
  }

  public toggleMap(): void {
    if (this.mode !== 'playing' && this.mode !== 'paused') return;
    this.sound.unlock();
    this.mapOpen = !this.mapOpen;
    this.pointerDown = false;
    this.emitHud();
  }

  public closeMap(): void {
    if (!this.mapOpen) return;
    this.mapOpen = false;
    this.lastFrameTime = performance.now();
    this.emitHud();
  }

  public placeAllyTank(allyId: string, worldX: number, worldZ: number): void {
    const cx = THREE.MathUtils.clamp(worldX, -WORLD_CONFIG.playableHalfX + 4, WORLD_CONFIG.playableHalfX - 4);
    const cz = THREE.MathUtils.clamp(worldZ, WORLD_CONFIG.playableMinZ + 12, WORLD_CONFIG.allyCastleGateZ - 3.5);

    if (allyId === 'player') {
      // Do not teleport the player commander; place a visual rally ring only.
      this.spawnShockRing(cx, cz, 4.2, 0xfbbf24, 0.55);
      this.emitHud();
      return;
    }

    const ally = this.allies.find((a) => a.id === allyId);
    if (!ally || !ally.alive) return;

    // Push destination away from living structures without moving the tank yet
    const dest = { x: cx, z: cz, radius: ally.radius };
    this.constrainToStructures(dest);

    const dist = Math.hypot(dest.x - ally.x, dest.z - ally.z);
    const retreatSpeed = ally.speed * 1.45;
    ally.customTarget = { x: dest.x, z: dest.z };
    if (dist > 3.2) {
      ally.isRetreating = true;
      ally.travelRemaining = Math.max(0.5, dist / retreatSpeed);
    } else {
      ally.isRetreating = false;
      ally.travelRemaining = 0;
    }

    if (ally.markerMesh) {
      ally.markerMesh.position.set(dest.x, 0.14, dest.z);
      ally.markerMesh.visible = true;
    }
    this.spawnShockRing(dest.x, dest.z, 3.6, 0x38bdf8, 0.48);
    this.order = 'custom';
    this.emitHud();
  }

  public placeInfantryUnit(unitId: number, worldX: number, worldZ: number): void {
    const sq = this.infantrySquads.find((u) => u.id === unitId && u.team === 'ally');
    if (!sq || !sq.alive) return;

    const cx = THREE.MathUtils.clamp(worldX, -WORLD_CONFIG.playableHalfX + 4, WORLD_CONFIG.playableHalfX - 4);
    const cz = THREE.MathUtils.clamp(worldZ, WORLD_CONFIG.playableMinZ + 12, WORLD_CONFIG.allyCastleGateZ - 3.5);
    const dest = { x: cx, z: cz, radius: sq.radius };
    this.constrainToStructures(dest);

    const dist = Math.hypot(dest.x - sq.x, dest.z - sq.z);
    const sprintSpeed = sq.speed * 1.5;
    sq.customTarget = { x: dest.x, z: dest.z };
    sq.returningToDeath = false;
    if (dist > 2.8) {
      sq.isRetreating = true;
      sq.travelRemaining = Math.max(0.4, dist / sprintSpeed);
    } else {
      sq.isRetreating = false;
      sq.travelRemaining = 0;
    }

    if (sq.markerMesh) {
      sq.markerMesh.position.set(dest.x, 0.14, dest.z);
      sq.markerMesh.visible = true;
    }
    const ringColor =
      sq.skill === 'antitank'
        ? 0xf97316
        : sq.skill === 'sniper'
        ? 0xa855f7
        : sq.skill === 'medic'
        ? 0x10b981
        : 0x0ea5e9;
    this.spawnShockRing(dest.x, dest.z, 2.4, ringColor, 0.42);
    this.emitHud();
  }

  public placeInfantryGroup(
    group: InfantryGroup,
    worldX: number,
    worldZ: number,
    count?: number
  ): void {
    const aliveMembers = this.infantrySquads.filter(
      (u) => u.team === 'ally' && u.group === group && u.alive
    );
    if (aliveMembers.length === 0) return;

    let members = aliveMembers;
    if (count !== undefined && count > 0 && count < aliveMembers.length) {
      const pool = [...aliveMembers];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      members = pool.slice(0, Math.floor(count));
    }

    const cols = Math.min(5, members.length);
    const rows = Math.ceil(members.length / cols);
    const spacingX = 6.2;
    const spacingZ = 6.0;
    members.forEach((sq, idx) => {
      const col = (idx % cols) - (cols - 1) * 0.5;
      const row = Math.floor(idx / cols) - (rows - 1) * 0.5;
      const tx = THREE.MathUtils.clamp(
        worldX + col * spacingX,
        -WORLD_CONFIG.playableHalfX + 4,
        WORLD_CONFIG.playableHalfX - 4
      );
      const tz = THREE.MathUtils.clamp(
        worldZ + row * spacingZ,
        WORLD_CONFIG.playableMinZ + 12,
        WORLD_CONFIG.allyCastleGateZ - 3.5
      );
      const dest = { x: tx, z: tz, radius: sq.radius };
      this.constrainToStructures(dest);

      const dist = Math.hypot(dest.x - sq.x, dest.z - sq.z);
      const sprintSpeed = sq.speed * 1.5;
      sq.customTarget = { x: dest.x, z: dest.z };
      sq.returningToDeath = false;
      if (dist > 2.8) {
        sq.isRetreating = true;
        sq.travelRemaining = Math.max(0.4, dist / sprintSpeed);
      } else {
        sq.isRetreating = false;
        sq.travelRemaining = 0;
      }
      if (sq.markerMesh) {
        sq.markerMesh.position.set(dest.x, 0.14, dest.z);
        sq.markerMesh.visible = true;
      }
    });

    const ringColor = group === 'alpha' ? 0xf59e0b : group === 'bravo' ? 0x38bdf8 : 0x10b981;
    this.spawnShockRing(worldX, worldZ, 8.5, ringColor, 0.55);
    this.emitHud();
  }

  public placeZoneUnits(
    tankIds: string[],
    soldierIds: number[],
    worldX: number,
    worldZ: number
  ): void {
    const selectedTanks = this.allies.filter((a) => a.alive && tankIds.includes(a.id));
    const selectedSoldiers = this.infantrySquads.filter(
      (u) => u.team === 'ally' && u.alive && soldierIds.includes(u.id)
    );
    if (selectedTanks.length === 0 && selectedSoldiers.length === 0) return;

    // Place tanks neatly along the front arc
    const tCols = Math.min(5, Math.max(1, selectedTanks.length));
    const tRows = Math.ceil(selectedTanks.length / tCols);
    selectedTanks.forEach((ally, idx) => {
      const col = (idx % tCols) - (tCols - 1) * 0.5;
      const row = Math.floor(idx / tCols);
      const tx = THREE.MathUtils.clamp(
        worldX + col * 9.5,
        -WORLD_CONFIG.playableHalfX + 4,
        WORLD_CONFIG.playableHalfX - 4
      );
      const tz = THREE.MathUtils.clamp(
        worldZ + row * 9.0,
        WORLD_CONFIG.playableMinZ + 12,
        WORLD_CONFIG.allyCastleGateZ - 3.5
      );
      const dest = { x: tx, z: tz, radius: ally.radius };
      this.constrainToStructures(dest);

      const dist = Math.hypot(dest.x - ally.x, dest.z - ally.z);
      const retreatSpeed = ally.speed * 1.45;
      ally.customTarget = { x: dest.x, z: dest.z };
      if (dist > 3.2) {
        ally.isRetreating = true;
        ally.travelRemaining = Math.max(0.5, dist / retreatSpeed);
      } else {
        ally.isRetreating = false;
        ally.travelRemaining = 0;
      }
      if (ally.markerMesh) {
        ally.markerMesh.position.set(dest.x, 0.14, dest.z);
        ally.markerMesh.visible = true;
      }
    });

    // Place soldiers right behind the tank line in a compact grid
    const sCols = Math.min(6, Math.max(1, selectedSoldiers.length));
    const sBaseZ = selectedTanks.length > 0 ? worldZ + tRows * 9.0 + 3.5 : worldZ;
    selectedSoldiers.forEach((sq, idx) => {
      const col = (idx % sCols) - (sCols - 1) * 0.5;
      const row = Math.floor(idx / sCols);
      const sx = THREE.MathUtils.clamp(
        worldX + col * 5.8,
        -WORLD_CONFIG.playableHalfX + 4,
        WORLD_CONFIG.playableHalfX - 4
      );
      const sz = THREE.MathUtils.clamp(
        sBaseZ + row * 5.6,
        WORLD_CONFIG.playableMinZ + 12,
        WORLD_CONFIG.allyCastleGateZ - 3.5
      );
      const dest = { x: sx, z: sz, radius: sq.radius };
      this.constrainToStructures(dest);

      const dist = Math.hypot(dest.x - sq.x, dest.z - sq.z);
      const sprintSpeed = sq.speed * 1.5;
      sq.customTarget = { x: dest.x, z: dest.z };
      sq.returningToDeath = false;
      if (dist > 2.8) {
        sq.isRetreating = true;
        sq.travelRemaining = Math.max(0.4, dist / sprintSpeed);
      } else {
        sq.isRetreating = false;
        sq.travelRemaining = 0;
      }
      if (sq.markerMesh) {
        sq.markerMesh.position.set(dest.x, 0.14, dest.z);
        sq.markerMesh.visible = true;
      }
    });

    if (selectedTanks.length > 0) this.order = 'custom';
    this.spawnShockRing(worldX, worldZ, 9.5, 0xfbbf24, 0.58);
    this.emitHud();
  }

  public setAllyStance(allyId: string, stance: AllyTankStance): void {
    this.sound.unlock();
    const ally = this.allies.find((a) => a.id === allyId);
    if (!ally) return;
    ally.stance = stance;
    ally.hasStanceOverride = true;
    ally.customTarget = null;
    ally.isRetreating = false;
    ally.travelRemaining = 0;
    if (ally.markerMesh) ally.markerMesh.visible = false;
    this.emitHud();
  }

  public setOrder(order: SquadOrder): void {
    this.sound.unlock();
    this.order = order;
    // Clear custom hold pins & individual stance overrides when issuing a global squad order
    if (order !== 'custom') {
      const globalStance: AllyTankStance =
        order === 'attack_west' || order === 'attack_east' || order === 'attack_castle'
          ? 'attack'
          : 'defense';
      this.allies.forEach((a) => {
        a.stance = globalStance;
        a.hasStanceOverride = false;
        a.customTarget = null;
        a.isRetreating = false;
        a.travelRemaining = 0;
        if (a.markerMesh) a.markerMesh.visible = false;
      });
    }
    this.emitHud();
  }

  public togglePause(): void {
    if (this.mapOpen) {
      this.mapOpen = false;
      this.emitHud();
      return;
    }
    if (this.mode === 'playing') {
      this.mode = 'paused';
      this.emitHud();
    } else if (this.mode === 'paused') {
      this.mode = 'playing';
      this.lastFrameTime = performance.now();
      this.emitHud();
    }
  }

  public toggleMute(): boolean {
    const muted = this.sound.toggleMute();
    this.emitHud();
    return muted;
  }

  private resolveBarrageCollision(u: { x: number; z: number; radius: number }): BarrageState | null {
    let blocked: BarrageState | null = null;
    for (let i = 0; i < this.barrages.length; i++) {
      const b = this.barrages[i];
      if (b.hp <= 0) continue;
      const cos = Math.cos(b.angle);
      const sin = Math.sin(b.angle);
      const dx = u.x - b.x;
      const dz = u.z - b.z;
      let lx = dx * cos - dz * sin;
      let lz = dx * sin + dz * cos;
      const halfW = b.width * 0.5 + u.radius;
      const halfD = b.depth * 0.5 + u.radius;
      if (Math.abs(lx) < halfW && Math.abs(lz) < halfD) {
        const penX = halfW - Math.abs(lx);
        const penZ = halfD - Math.abs(lz);
        if (penZ <= penX) {
          lz = lz >= 0 ? halfD : -halfD;
        } else {
          lx = lx >= 0 ? halfW : -halfW;
        }
        u.x = b.x + lx * cos + lz * sin;
        u.z = b.z - lx * sin + lz * cos;
        blocked = b;
      }
    }
    return blocked;
  }

  private isPointInsideBarrage(x: number, z: number, pad: number): BarrageState | null {
    for (let i = 0; i < this.barrages.length; i++) {
      const b = this.barrages[i];
      if (b.hp <= 0) continue;
      const cos = Math.cos(b.angle);
      const sin = Math.sin(b.angle);
      const dx = x - b.x;
      const dz = z - b.z;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= b.width * 0.5 + pad && Math.abs(lz) <= b.depth * 0.5 + pad) {
        return b;
      }
    }
    return null;
  }

  private damageBarrage(b: BarrageState, dmg: number): void {
    if (b.hp <= 0) return;
    b.hp = Math.max(0, b.hp - dmg);
    b.visual.hpBar.setRatio(b.hp / b.maxHp);
    if (b.hp <= 0) {
      this.spawnBurst(b.x, 1.4, b.z, 0xfbbf24, 18, 9);
      this.spawnShockRing(b.x, b.z, 8.5, 0xf97316, 0.55);
      this.sound.playExplosion(false);
      this.scene.remove(b.visual.root);
      const idx = this.barrages.indexOf(b);
      if (idx !== -1) this.barrages.splice(idx, 1);
      this.showBanner('Barrage détruit', 'Le passage est de nouveau ouvert !', 'warning', 2.8);
      this.emitHud();
    }
  }

  private deployBarrageFromTank(tank: AlliedTank, label: string): void {
    this.sound.unlock();
    this.sound.playBarrage();
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);

    // 1. Build a REAL, visible, destructible anti-tank barrage wall right in front of the tank!
    const angle = tank.turretAngle;
    const fx = -Math.sin(angle);
    const fz = -Math.cos(angle);
    const bx = THREE.MathUtils.clamp(
      tank.x + fx * 10.5,
      -WORLD_CONFIG.playableHalfX + 11,
      WORLD_CONFIG.playableHalfX - 11
    );
    const bz = THREE.MathUtils.clamp(
      tank.z + fz * 10.5,
      WORLD_CONFIG.enemyCastleGateZ + 12,
      WORLD_CONFIG.allyCastleGateZ - 12
    );

    while (this.barrages.length >= WORLD_CONFIG.barrageMaxActive) {
      const oldest = this.barrages.shift();
      if (oldest) {
        this.spawnBurst(oldest.x, 1.2, oldest.z, 0x94a3b8, 10, 6);
        this.scene.remove(oldest.visual.root);
      }
    }

    const vis = createBarrageModel(
      this.mats,
      WORLD_CONFIG.barrageWidth,
      WORLD_CONFIG.barrageDepth
    );
    vis.root.position.set(bx, 0, bz);
    vis.root.rotation.y = angle;
    vis.bodyGroup.position.y = -2.8;
    vis.hpBar.setRatio(1);
    this.scene.add(vis.root);

    const barrage: BarrageState = {
      id: `barrage-${this.barrageSeq++}`,
      x: bx,
      z: bz,
      angle,
      width: WORLD_CONFIG.barrageWidth,
      depth: WORLD_CONFIG.barrageDepth,
      hp: WORLD_CONFIG.barrageMaxHp,
      maxHp: WORLD_CONFIG.barrageMaxHp,
      riseProgress: 0,
      visual: vis,
    };
    this.barrages.push(barrage);

    // Push any enemies already overlapping the wall cleanly outside it immediately
    [...this.enemies, ...this.enemyDefenders].forEach((e) => {
      if (e.alive) this.resolveBarrageCollision(e);
    });
    this.infantrySquads.forEach((sq) => {
      if (sq.alive && sq.team === 'enemy') this.resolveBarrageCollision(sq);
    });

    this.spawnShockRing(bx, bz, 12.5, 0xfbbf24, 0.65);
    this.spawnBurst(bx, 0.9, bz, 0xfbbf24, 16, 8);
    this.showBanner(`Barrage ${label} déployé`, 'Mur défensif actif — les ennemis sont bloqués', 'success', 2.8);

    // 2. Also fire supporting artillery shells onto up to 3 nearest enemies
    const allHostiles = [...this.enemies, ...this.enemyDefenders].filter((e) => e.alive);
    const sorted = allHostiles.sort(
      (a, b) =>
        Math.hypot(a.x - tank.x, a.z - tank.z) -
        Math.hypot(b.x - tank.x, b.z - tank.z)
    );
    for (let i = 0; i < 3; i++) {
      const tx = sorted[i] ? sorted[i].x : bx + (i - 1) * 5;
      const tz = sorted[i] ? sorted[i].z : bz - 8;
      const sx = WORLD_CONFIG.allyCastlePos.x + (i - 1) * 6;
      const sz = WORLD_CONFIG.allyCastlePos.z - 5;
      const sy = 15;
      const flight = 0.65 + i * 0.14;
      const grav = 42;
      const vx = (tx - sx) / flight;
      const vz = (tz - sz) / flight;
      const vy = (0.5 - sy + 0.5 * grav * flight * flight) / flight;

      const mesh = new THREE.Mesh(this.shellEnemyGeo, this.shellArtMat);
      mesh.scale.setScalar(1.65);
      mesh.position.set(sx, sy, sz);
      this.scene.add(mesh);
      this.shells.push({
        mesh,
        x: sx,
        y: sy,
        z: sz,
        vx,
        vy,
        vz,
        fromAlly: true,
        damage: 145,
        structureDamage: 95,
        splashRadius: 6.2,
        life: flight + 0.2,
        isArtillery: true,
      });
    }

    this.emitHud();
  }

  public triggerBarrage(): void {
    if (this.mode !== 'playing' || !this.playerTank.alive || this.barrageCooldown > 0) return;
    this.barrageCooldown = WORLD_CONFIG.barrageCooldown;
    this.deployBarrageFromTank(this.playerTank, this.playerMode === 'coop2p' ? 'J1' : '');
  }

  public triggerBarrageP2(): void {
    if (
      this.mode !== 'playing' ||
      this.playerMode !== 'coop2p' ||
      !this.player2Tank ||
      !this.player2Tank.alive ||
      this.p2BarrageCooldown > 0
    ) {
      return;
    }
    this.p2BarrageCooldown = WORLD_CONFIG.barrageCooldown;
    this.deployBarrageFromTank(this.player2Tank, 'J2');
  }

  private getAllyOutposts(): StructureState[] {
    return [this.allyWest, this.allyEast, this.allyWestRear, this.allyEastRear];
  }

  private getEnemyOutposts(): StructureState[] {
    return [this.enemyWest, this.enemyEast, this.enemyWestRear, this.enemyEastRear];
  }

  private getAllyFactories(): StructureState[] {
    return [this.allyFactoryWest, this.allyFactoryEast];
  }

  private getEnemyFactories(): StructureState[] {
    return [this.enemyFactoryWest, this.enemyFactoryEast];
  }

  private getLivingAllyFactory(): StructureState | null {
    const alive = this.getAllyFactories().filter((f) => !f.destroyed);
    if (alive.length === 0) return null;
    return alive[Math.floor(Math.random() * alive.length)];
  }

  private getLivingEnemyFactory(): StructureState | null {
    const alive = this.getEnemyFactories().filter((f) => !f.destroyed);
    if (alive.length === 0) return null;
    return alive[Math.floor(Math.random() * alive.length)];
  }

  private getNearestDamagedAllyStructure(): StructureState | null {
    const candidates = [
      ...this.getAllyOutposts(),
      ...this.getAllyFactories(),
      this.allyCastle,
    ].filter((s) => !s.destroyed && s.hp < s.maxHp);
    if (candidates.length === 0) return null;
    candidates.sort(
      (a, b) =>
        Math.hypot(a.x - this.playerTank.x, a.z - this.playerTank.z) -
        Math.hypot(b.x - this.playerTank.x, b.z - this.playerTank.z)
    );
    return candidates[0];
  }

  public triggerRepair(): void {
    if (this.mode !== 'playing' || this.gold < WORLD_CONFIG.repairCost) return;
    const target = this.getNearestDamagedAllyStructure();
    if (!target) return;
    this.sound.unlock();
    this.gold -= WORLD_CONFIG.repairCost;
    target.hp = Math.min(target.maxHp, target.hp + WORLD_CONFIG.repairAmount);
    this.sound.playRepair();
    this.spawnBurst(target.x, 3.2, target.z, 0x4ade80, 14, 7.5);
    this.spawnShockRing(target.x, target.z, target.radius + 2.5, 0x4ade80, 0.55);
    this.updateStructureHealthVisual(target);
    this.emitHud();
  }

  private restoreTankVisualVisible(
    t: { x: number; z: number; vx: number; vz: number; hullAngle: number; turretAngle: number; visual: TankVisual }
  ): void {
    const v = t.visual;
    t.vx = 0;
    t.vz = 0;
    v.recoil = 0;
    v.flashTimer = 0;
    v.hitFlashTimer = 0;
    v.muzzleFlash.visible = false;
    v.baseMats.forEach((bm) => bm.mat.emissive.copy(bm.emissive));
    if (!v.root.parent) this.scene.add(v.root);
    v.root.scale.setScalar(1);
    v.root.position.set(t.x, 0, t.z);
    v.root.visible = true;
    v.bodyGroup.visible = true;
    v.bodyGroup.rotation.y = t.hullAngle;
    v.turretPivot.rotation.y = normalizeAngle(t.turretAngle - t.hullAngle);
    v.hpBar.group.visible = true;
    v.hpBar.setRatio(1);
    if (v.groundRing) v.groundRing.visible = true;
    v.root.updateMatrixWorld(true);
  }

  private reviveAllyFromFactory(ally: AlliedTank): boolean {
    const factory = this.getLivingAllyFactory();
    if (!factory) {
      ally.respawnTimer = 0;
      return false;
    }

    ally.alive = true;
    ally.hp = ally.maxHp;
    ally.respawnTimer = 0;
    ally.hullAngle = 0;
    ally.turretAngle = 0;
    ally.x = factory.x + (Math.random() - 0.5) * 4;
    ally.z = factory.z - 19.0;
    this.constrainToStructures(ally);
    this.restoreTankVisualVisible(ally);

    if (ally.lastDeathPos) {
      const dest = { x: ally.lastDeathPos.x, z: ally.lastDeathPos.z, radius: ally.radius };
      this.constrainToStructures(dest);
      const dist = Math.hypot(dest.x - ally.x, dest.z - ally.z);
      ally.customTarget = { x: dest.x, z: dest.z };
      ally.isRetreating = dist > 3.2;
      ally.travelRemaining = dist > 3.2 ? Math.max(0.5, dist / (ally.speed * 1.45)) : 0;
      if (ally.markerMesh) {
        ally.markerMesh.position.set(dest.x, 0.14, dest.z);
        ally.markerMesh.visible = true;
      }
      this.spawnShockRing(dest.x, dest.z, 3.8, 0x38bdf8, 0.55);
    } else {
      ally.customTarget = null;
      ally.isRetreating = false;
      ally.travelRemaining = 0;
      if (ally.markerMesh) ally.markerMesh.visible = false;
    }

    this.sound.playRepair();
    this.spawnBurst(ally.x, 1.8, ally.z, 0x38bdf8, 16, 8);
    this.showBanner(
      `${ally.name} sorti de l'${factory.label}`,
      ally.lastDeathPos ? 'En route vers sa dernière position' : undefined,
      'success',
      2.6
    );
    return true;
  }

  public triggerRecruit(): void {
    if (this.mode !== 'playing' || this.gold < WORLD_CONFIG.recruitCost) return;
    this.sound.unlock();
    const dead = this.allies.find((a) => !a.alive);
    if (!dead) return;
    if (!this.getLivingAllyFactory()) {
      this.showBanner(
        'Usines détruites !',
        'Impossible de recréer un char sans usine alliée debout.',
        'danger',
        3.2
      );
      this.emitHud();
      return;
    }
    this.gold -= WORLD_CONFIG.recruitCost;
    this.reviveAllyFromFactory(dead);
    this.emitHud();
  }

  private getOutpostVis(id: StructureId): OutpostVisual | null {
    if (id === 'ally_west') return this.allyWestVis;
    if (id === 'ally_east') return this.allyEastVis;
    if (id === 'ally_west_rear') return this.allyWestRearVis;
    if (id === 'ally_east_rear') return this.allyEastRearVis;
    if (id === 'enemy_west') return this.enemyWestVis;
    if (id === 'enemy_east') return this.enemyEastVis;
    if (id === 'enemy_west_rear') return this.enemyWestRearVis;
    if (id === 'enemy_east_rear') return this.enemyEastRearVis;
    return null;
  }

  private getFactoryVis(id: StructureId): FactoryVisual | null {
    if (id === 'ally_factory_west') return this.allyFactoryWestVis;
    if (id === 'ally_factory_east') return this.allyFactoryEastVis;
    if (id === 'enemy_factory_west') return this.enemyFactoryWestVis;
    if (id === 'enemy_factory_east') return this.enemyFactoryEastVis;
    return null;
  }

  private updateStructureHealthVisual(s: StructureState): void {
    const ratio = s.maxHp > 0 ? s.hp / s.maxHp : 0;
    const oVis = this.getOutpostVis(s.id);
    if (oVis) {
      oVis.hpBar.setRatio(ratio);
      return;
    }
    const fVis = this.getFactoryVis(s.id);
    if (fVis) {
      fVis.hpBar.setRatio(ratio);
      return;
    }
    if (s.id === 'ally_castle') this.allyCastleVis.hpBar.setRatio(ratio);
    else if (s.id === 'enemy_castle') this.enemyCastleVis.hpBar.setRatio(ratio);
  }

  // --- EVENTS ---
  private bindEvents(): void {
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointermove', this.onPointerMoveBound);
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenuBound);
    canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const isSplit = this.playerMode === 'coop2p' && this.mode !== 'menu';
    if (isSplit) {
      const halfW = Math.max(1, Math.floor(w / 2));
      this.camera.aspect = halfW / h;
      this.camera2.aspect = Math.max(1, w - halfW) / h;
      this.camera2.updateProjectionMatrix();
    } else {
      this.camera.aspect = w / h;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'End'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys[e.code] = true;

    if (this.mode === 'playing' || this.mode === 'paused') {
      if (e.code === 'KeyF') {
        this.toggleMap();
        return;
      }
      if (e.code === 'Escape' && this.mapOpen) {
        this.closeMap();
        return;
      }
      if (e.code === 'KeyP' || e.code === 'Escape') {
        this.togglePause();
        return;
      }
    }

    if (this.mode === 'playing' && !this.mapOpen) {
      if (e.code === 'Digit1') this.setOrder('west');
      else if (e.code === 'Digit2') this.setOrder('east');
      else if (e.code === 'Digit3') this.setOrder('attack_west');
      else if (e.code === 'Digit4') this.setOrder('attack_east');
      else if (e.code === 'Digit5') this.setOrder('castle');
      else if (e.code === 'Digit6') this.setOrder('follow');
      else if (e.code === 'KeyE') this.triggerBarrage();
      else if (e.code === 'KeyR') this.triggerRepair();
      else if (e.code === 'KeyC') this.triggerRecruit();
      else if (e.code === 'KeyL' || e.code === 'ControlRight' || e.code === 'Numpad1') this.triggerBarrageP2();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys[e.code] = false;
  }

  private updatePointerGround(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const isSplit = this.playerMode === 'coop2p' && this.mode !== 'menu';
    const viewW = isSplit ? rect.width * 0.5 : rect.width;
    const localX = Math.max(0, Math.min(viewW, clientX - rect.left));
    _pointerNdc.x = (localX / viewW) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, this.camera);
    _raycaster.ray.intersectPlane(_groundPlane, this.pointerOnGround);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.mapOpen) return;
    this.pointerMoved = true;
    if (this.orbiting) {
      const dx = e.clientX - this.orbitLastX;
      this.orbitLastX = e.clientX;
      this.cameraYaw = THREE.MathUtils.clamp(this.cameraYaw - dx * 0.006, -1.2, 1.2);
    }
    if (this.mode === 'playing') {
      this.updatePointerGround(e.clientX, e.clientY);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.mapOpen) return;
    this.sound.unlock();
    if (e.button === 2 || e.button === 1) {
      this.orbiting = true;
      this.orbitLastX = e.clientX;
      return;
    }
    if (e.button === 0 && this.mode === 'playing') {
      this.pointerDown = true;
      this.pointerMoved = true;
      this.updatePointerGround(e.clientX, e.clientY);
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button === 2 || e.button === 1) this.orbiting = false;
    if (e.button === 0) this.pointerDown = false;
  }

  private handleWheel(e: WheelEvent): void {
    if (this.mapOpen) return;
    e.preventDefault();
    this.cameraDistance = THREE.MathUtils.clamp(this.cameraDistance + e.deltaY * 0.025, 19, 58);
    this.cameraPitchHeight = this.cameraDistance * 0.72;
  }

  // --- COMBAT & VFX ---
  private fireTankShell(
    x: number,
    y: number,
    z: number,
    dirAngle: number,
    speed: number,
    fromAlly: boolean,
    damage: number,
    structureDamage: number,
    splashRadius: number,
    visual?: TankVisual
  ): void {
    const dx = -Math.sin(dirAngle);
    const dz = -Math.cos(dirAngle);
    let sx = x + dx * 2.7;
    let sy = y;
    let sz = z + dz * 2.7;

    if (visual) {
      visual.muzzlePoint.getWorldPosition(_v1);
      sx = _v1.x;
      sy = Math.max(0.95, _v1.y);
      sz = _v1.z;
      visual.recoil = 0.62;
      visual.flashTimer = 0.09;
      visual.muzzleFlash.visible = true;
    }

    const mesh = new THREE.Mesh(
      fromAlly ? this.shellAllyGeo : this.shellEnemyGeo,
      fromAlly ? this.shellAllyMat : this.shellEnemyMat
    );
    mesh.position.set(sx, sy, sz);
    this.scene.add(mesh);

    this.shells.push({
      mesh,
      x: sx,
      y: sy,
      z: sz,
      vx: dx * speed,
      vy: 0.35,
      vz: dz * speed,
      fromAlly,
      damage,
      structureDamage,
      splashRadius,
      life: 1.75,
    });
    this.spawnBurst(sx, sy, sz, 0xffe49c, 3, 4.8);
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count: number, speed: number): void {
    const maxP = this.isSoftwareGl ? 65 : 165;
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= maxP) break;
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.scale.setScalar(0.45 + Math.random() * 0.85);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const s = (0.35 + Math.random() * 0.65) * speed;
      this.particles.push({
        mesh,
        vx: Math.cos(a) * s,
        vy: 1.9 + Math.random() * speed * 0.72,
        vz: Math.sin(a) * s,
        life: 0.35 + Math.random() * 0.45,
        maxLife: 0.8,
        gravity: 16,
        grow: 0.25,
      });
    }
  }

  private spawnSmoke(x: number, y: number, z: number): void {
    const maxP = this.isSoftwareGl ? 65 : 165;
    if (this.particles.length >= maxP) return;
    const mat = new THREE.MeshBasicMaterial({ color: 0x2b2928, transparent: true, opacity: 0.72 });
    const mesh = new THREE.Mesh(this.particleGeo, mat);
    mesh.scale.setScalar(1.25 + Math.random() * 0.9);
    mesh.position.set(x + (Math.random() - 0.5) * 1.6, y, z + (Math.random() - 0.5) * 1.6);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 1.4,
      vy: 3.8 + Math.random() * 2.1,
      vz: (Math.random() - 0.5) * 1.4,
      life: 1.2 + Math.random() * 0.5,
      maxLife: 1.7,
      gravity: -0.5,
      grow: 1.35,
    });
  }

  private spawnShockRing(x: number, z: number, maxScale: number, colorHex: number, duration: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(x, 0.24, z);
    mesh.scale.setScalar(0.5);
    this.scene.add(mesh);
    this.shockRings.push({ mesh, mat, life: duration, maxLife: duration, maxScale });
  }

  private damageHostileTank(e: EnemyTank, dmg: number): void {
    if (!e.alive) return;
    e.hp -= dmg;
    e.visual.hitFlashTimer = 0.1;
    e.visual.hpBar.setRatio(Math.max(0, e.hp / e.maxHp));
    if (e.hp <= 0) {
      e.alive = false;
      this.sound.playExplosion(e.kind === 'siege');
      this.spawnBurst(e.x, 1.5, e.z, 0xff7b29, e.kind === 'siege' ? 24 : 13, 10);
      this.spawnShockRing(e.x, e.z, e.kind === 'siege' ? 5.6 : 3.5, 0xf97316, 0.44);
      if (e.kind === 'siege') this.shakeIntensity = Math.max(this.shakeIntensity, 0.42);
      e.visual.root.visible = false;
      if (e.isDefender) {
        e.lastDeathPos = { x: e.x, z: e.z };
        e.respawnTimer = 14.0;
      } else {
        this.scene.remove(e.visual.root);
      }
      this.enemiesKilled++;
      this.gold += e.goldValue;
      this.score += e.scoreValue;
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        saveBestScore(this.bestScore);
      }
    }
  }

  private damageStructure(s: StructureState, rawDmg: number): void {
    if (s.destroyed || this.mode !== 'playing') return;

    // While any of the 4 outposts of a castle's team is alive, castle shield reduces damage by 80%!
    let dmg = rawDmg;
    const allyAnyUp = this.getAllyOutposts().some((o) => !o.destroyed);
    const enemyAnyUp = this.getEnemyOutposts().some((o) => !o.destroyed);
    if (s.id === 'ally_castle' && allyAnyUp) {
      dmg *= 0.2;
    } else if (s.id === 'enemy_castle' && enemyAnyUp) {
      dmg *= 0.2;
    }

    s.hp = Math.max(0, s.hp - dmg);
    this.updateStructureHealthVisual(s);
    this.spawnBurst(s.x, 3.0, s.z, s.team === 'enemy' ? 0xfbbf24 : 0xff7b29, 5, 6);

    if (s.hp <= 0) {
      s.destroyed = true;
      this.handleStructureDestroyed(s);
    }
  }

  private handleStructureDestroyed(s: StructureState): void {
    this.spawnBurst(s.x, 3.5, s.z, 0xff6b21, 30, 14);
    this.spawnShockRing(s.x, s.z, 11.5, s.team === 'enemy' ? 0x38bdf8 : 0xef4444, 0.78);

    const oVis = this.getOutpostVis(s.id);
    if (oVis && s.team === 'ally') {
      oVis.aliveGroup.visible = false;
      oVis.rubbleGroup.visible = true;
      oVis.hpBar.group.visible = false;
      const aliveCount = this.getAllyOutposts().filter((o) => !o.destroyed).length;
      const allDead = aliveCount === 0;
      this.sound.playOutpostFall(allDead);
      this.shakeIntensity = Math.max(this.shakeIntensity, allDead ? 0.95 : 0.65);

      if (allDead) {
        this.phase = 'castle_siege';
        if (this.allyCastleVis.shieldDome) this.allyCastleVis.shieldDome.visible = false;
        this.showBanner(
          'VOS 4 AVANT-POSTES SONT DÉTRUITS !',
          'Bouclier tombé : les ennemis attaquent votre château !',
          'danger',
          6.0
        );
      } else {
        this.showBanner(
          `${s.label} détruit !`,
          `${aliveCount}/4 avant-postes alliés encore debout`,
          'warning',
          4.5
        );
      }
    } else if (oVis && s.team === 'enemy') {
      oVis.aliveGroup.visible = false;
      oVis.rubbleGroup.visible = true;
      oVis.hpBar.group.visible = false;
      this.gold += 55;
      this.score += 500;
      const aliveCount = this.getEnemyOutposts().filter((o) => !o.destroyed).length;
      const allDead = aliveCount === 0;
      this.sound.playOutpostFall(allDead);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.7);

      if (allDead) {
        this.enemyPhase = 'castle_siege';
        if (this.enemyCastleVis.shieldDome) this.enemyCastleVis.shieldDome.visible = false;
        this.showBanner(
          'AVANT-POSTES ENNEMIS DÉTRUITS !',
          'Bouclier ennemi désactivé : attaquez le Château Ennemi !',
          'success',
          5.8
        );
      } else {
        this.showBanner(
          `${s.label} détruit ! (+55 or)`,
          `${aliveCount}/4 avant-postes ennemis restants`,
          'success',
          4.5
        );
      }
      this.emitHud();
      return;
    }

    const fVis = this.getFactoryVis(s.id);
    if (fVis) {
      fVis.aliveGroup.visible = false;
      fVis.rubbleGroup.visible = true;
      fVis.hpBar.group.visible = false;
      fVis.beaconMat.emissiveIntensity = 0;
      const teamFactories = s.team === 'ally' ? this.getAllyFactories() : this.getEnemyFactories();
      const aliveCount = teamFactories.filter((f) => !f.destroyed).length;
      this.sound.playOutpostFall(aliveCount === 0);
      this.shakeIntensity = Math.max(this.shakeIntensity, aliveCount === 0 ? 0.9 : 0.65);

      if (s.team === 'ally') {
        if (aliveCount === 0) {
          this.respawnTimer = 0;
          this.allies.forEach((a) => {
            if (!a.alive) a.respawnTimer = 0;
          });
          this.showBanner(
            'VOS 2 USINES SONT DÉTRUITES !',
            'Réapparition des chars alliés définitivement bloquée !',
            'danger',
            6.5
          );
        } else {
          this.showBanner(
            `${s.label} détruite !`,
            `Il reste ${aliveCount}/2 usine alliée pour recréer vos chars`,
            'warning',
            4.8
          );
        }
      } else {
        this.gold += 80;
        this.score += 650;
        if (aliveCount === 0) {
          this.enemyDefenders.forEach((d) => {
            if (!d.alive) d.respawnTimer = 0;
          });
          this.showBanner(
            'USINES ENNEMIES DÉTRUITES ! (+80 or)',
            'Les défenseurs ennemis ne peuvent plus réapparaître !',
            'success',
            5.8
          );
        } else {
          this.showBanner(
            `${s.label} détruite ! (+80 or)`,
            `Plus que ${aliveCount}/2 usine ennemie debout`,
            'success',
            4.6
          );
        }
      }
      this.emitHud();
      return;
    }

    if (s.id === 'ally_castle') {
      this.sound.playOutpostFall(true);
      this.sound.playDefeat();
      this.shakeIntensity = 1.0;
      this.mode = 'defeat';
      saveBestScore(this.score);
    } else if (s.id === 'enemy_castle') {
      this.sound.playVictory();
      this.shakeIntensity = 1.0;
      this.score += 1500 + Math.round(this.allyCastle.hp * 0.5);
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
        saveBestScore(this.bestScore);
      }
      this.mode = 'victory';
    }
    this.emitHud();
  }

  private damageAlly(ally: AlliedTank, dmg: number): void {
    if (!ally.alive || this.mode !== 'playing') return;
    ally.hp = Math.max(0, ally.hp - dmg);
    ally.visual.hitFlashTimer = 0.1;
    ally.visual.hpBar.setRatio(ally.hp / ally.maxHp);
    if (ally.hp <= 0) {
      ally.alive = false;
      ally.lastDeathPos = { x: ally.x, z: ally.z };
      ally.visual.root.visible = false;
      if (ally.markerMesh) ally.markerMesh.visible = false;
      this.sound.playExplosion(false);
      this.spawnBurst(ally.x, 1.5, ally.z, 0xf97316, 16, 9);
      const hasFactory = Boolean(this.getLivingAllyFactory());
      if (ally === this.player2Tank) {
        if (hasFactory) {
          this.respawnTimer2 = 5.5;
          this.showBanner('Char Commandant J2 détruit', 'Redéploiement depuis une usine dans 5 s', 'warning', 3.4);
        } else {
          this.respawnTimer2 = 0;
          this.showBanner(
            'Char Commandant J2 détruit',
            'Usines détruites — réapparition impossible !',
            'danger',
            5.0
          );
        }
      } else if (ally.role === 'commander') {
        if (hasFactory) {
          this.respawnTimer = 5.5;
          this.showBanner('Char Commandant détruit', 'Redéploiement depuis une usine dans 5 s', 'warning', 3.4);
        } else {
          this.respawnTimer = 0;
          this.showBanner(
            'Char Commandant détruit',
            'Usines détruites — réapparition impossible !',
            'danger',
            5.0
          );
        }
      } else {
        if (hasFactory) {
          ally.respawnTimer = 11.0;
          this.showBanner(
            `${ally.name} détruit`,
            'Sortie d’usine dans 11 s ([C] immédiat)',
            'warning',
            3.5
          );
        } else {
          ally.respawnTimer = 0;
          this.showBanner(
            `${ally.name} détruit définitivement`,
            'Usines détruites — réapparition impossible !',
            'danger',
            4.2
          );
        }
      }
      this.emitHud();
    }
  }

  // --- SIMULATION UPDATES ---
  private updatePlayer(dt: number): void {
    const p = this.playerTank;
    if (!p.alive) {
      this.aimReticle.visible = false;
      const factory = this.getLivingAllyFactory();
      if (!factory) {
        this.respawnTimer = 0;
        return;
      }
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        p.alive = true;
        p.hp = p.maxHp;
        p.hullAngle = 0;
        p.turretAngle = 0;
        p.x = factory.x;
        p.z = factory.z - 19.0;
        this.constrainToStructures(p);
        this.restoreTankVisualVisible(p);

        // Snap camera right onto the respawned Commander so it is ALWAYS centered and immediately visible!
        const fx = p.x;
        const fz = p.z;
        this.camera.position.set(
          fx + Math.sin(this.cameraYaw) * this.cameraDistance,
          this.cameraPitchHeight,
          fz + Math.cos(this.cameraYaw) * this.cameraDistance
        );
        this.camera.lookAt(fx, 1.0, fz - 2.5);
        this.sunLight.target.position.set(fx, 0, fz);
        this.sunLight.position.set(fx + 55, 86, fz + 48);
        this.sunLight.target.updateMatrixWorld();

        this.sound.playRepair();
        this.spawnBurst(p.x, 2.2, p.z, 0xfbbf24, 22, 9);
        this.spawnShockRing(p.x, p.z, 7.5, 0xfbbf24, 0.72);
        this.spawnShockRing(p.x, p.z, 4.2, 0x38bdf8, 0.5);
        this.showBanner('Char Commandant redéployé', `Sorti de l'${factory.label}`, 'success', 2.8);
        this.emitHud();
      }
      return;
    }

    let inX = 0;
    let inZ = 0;
    const allowArrows = this.playerMode !== 'coop2p';
    if (this.keys['KeyW'] || this.keys['KeyZ'] || (allowArrows && this.keys['ArrowUp'])) inZ -= 1;
    if (this.keys['KeyS'] || (allowArrows && this.keys['ArrowDown'])) inZ += 1;
    if (this.keys['KeyA'] || this.keys['KeyQ'] || (allowArrows && this.keys['ArrowLeft'])) inX -= 1;
    if (this.keys['KeyD'] || (allowArrows && this.keys['ArrowRight'])) inX += 1;

    const len = Math.hypot(inX, inZ);
    if (len > 0) {
      inX /= len;
      inZ /= len;
      const cos = Math.cos(this.cameraYaw);
      const sin = Math.sin(this.cameraYaw);
      const mx = inX * cos + inZ * sin;
      const mz = -inX * sin + inZ * cos;
      p.vx = THREE.MathUtils.damp(p.vx, mx * p.speed, 10, dt);
      p.vz = THREE.MathUtils.damp(p.vz, mz * p.speed, 10, dt);
      p.hullAngle = dampAngle(p.hullAngle, Math.atan2(-mx, -mz), 8.5, dt);
    } else {
      p.vx = THREE.MathUtils.damp(p.vx, 0, 9, dt);
      p.vz = THREE.MathUtils.damp(p.vz, 0, 9, dt);
    }

    p.x += p.vx * dt;
    p.z += p.vz * dt;
    this.constrainToStructures(p);

    this.aimReticle.visible = !this.mapOpen;
    let aimX = this.pointerOnGround.x;
    let aimZ = this.pointerOnGround.z;
    if (!this.pointerMoved) {
      const target = this.findNearestHostile(p.x, p.z, p.range + 10);
      if (target) {
        aimX = target.x;
        aimZ = target.z;
      }
    }
    this.aimReticle.position.set(aimX, 0.16, aimZ);
    p.turretAngle = dampAngle(p.turretAngle, Math.atan2(-(aimX - p.x), -(aimZ - p.z)), 14, dt);

    p.fireTimer = Math.max(0, p.fireTimer - dt);
    if ((this.pointerDown || this.keys['Space']) && p.fireTimer <= 0) {
      let shootA = p.turretAngle;
      if (this.keys['Space'] && !this.pointerDown) {
        const nearest = this.findNearestHostile(p.x, p.z, p.range + 12);
        if (nearest) {
          shootA = Math.atan2(-(nearest.x - p.x), -(nearest.z - p.z));
          p.turretAngle = shootA;
        }
      }
      this.fireTankShell(p.x, 1.4, p.z, shootA, 48, true, p.damage, p.damage * 1.15, 2.4, p.visual);
      this.sound.playCannonFire(false, true);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.13);
      p.fireTimer = p.reloadTime;
    }

    this.updateTankVisual(p, dt);
  }

  private updatePlayer2(dt: number): void {
    const p2 = this.player2Tank;
    if (!p2 || this.playerMode !== 'coop2p') return;

    if (!p2.alive) {
      const factory = this.getLivingAllyFactory();
      if (!factory) {
        this.respawnTimer2 = 0;
        return;
      }
      this.respawnTimer2 -= dt;
      if (this.respawnTimer2 <= 0) {
        p2.alive = true;
        p2.hp = p2.maxHp;
        p2.hullAngle = 0;
        p2.turretAngle = 0;
        p2.x = factory.x + 4;
        p2.z = factory.z - 19.0;
        this.constrainToStructures(p2);
        this.restoreTankVisualVisible(p2);
        p2.visual.hpBar.fillMat.color.setHex(0x10b981);

        this.camera2.position.set(p2.x, this.cameraPitchHeight, p2.z + this.cameraDistance);
        this.camera2.lookAt(p2.x, 1.0, p2.z - 2.5);

        this.sound.playRepair();
        this.spawnBurst(p2.x, 2.2, p2.z, 0x10b981, 22, 9);
        this.spawnShockRing(p2.x, p2.z, 7.5, 0x10b981, 0.72);
        this.showBanner('Char Commandant J2 redéployé', `Sorti de l'${factory.label}`, 'success', 2.8);
        this.emitHud();
      }
      return;
    }

    let inX = 0;
    let inZ = 0;
    if (this.keys['ArrowUp']) inZ -= 1;
    if (this.keys['ArrowDown']) inZ += 1;
    if (this.keys['ArrowLeft']) inX -= 1;
    if (this.keys['ArrowRight']) inX += 1;

    const len = Math.hypot(inX, inZ);
    if (len > 0) {
      inX /= len;
      inZ /= len;
      p2.vx = THREE.MathUtils.damp(p2.vx, inX * p2.speed, 10, dt);
      p2.vz = THREE.MathUtils.damp(p2.vz, inZ * p2.speed, 10, dt);
      p2.hullAngle = dampAngle(p2.hullAngle, Math.atan2(-inX, -inZ), 8.5, dt);
    } else {
      p2.vx = THREE.MathUtils.damp(p2.vx, 0, 9, dt);
      p2.vz = THREE.MathUtils.damp(p2.vz, 0, 9, dt);
    }

    p2.x += p2.vx * dt;
    p2.z += p2.vz * dt;
    this.constrainToStructures(p2);

    // Smart auto-aim turret for keyboard-only Player 2: hostile tank -> enemy soldier -> enemy structure -> hull heading
    const nearHostile = this.findNearestHostile(p2.x, p2.z, p2.range + 12);
    const nearEnemySoldier = this.findNearestInfantry(
      p2.x,
      p2.z,
      'enemy',
      nearHostile ? Math.hypot(nearHostile.x - p2.x, nearHostile.z - p2.z) : p2.range + 10
    );
    const nearStruct = !nearHostile && !nearEnemySoldier ? this.findNearestLivingEnemyStructure(p2.x, p2.z, p2.range + 14) : null;
    const autoTarget = nearEnemySoldier ?? nearHostile ?? nearStruct;

    if (autoTarget) {
      const aimA = Math.atan2(-(autoTarget.x - p2.x), -(autoTarget.z - p2.z));
      p2.turretAngle = dampAngle(p2.turretAngle, aimA, 14, dt);
    } else {
      p2.turretAngle = dampAngle(p2.turretAngle, p2.hullAngle, 7, dt);
    }

    p2.fireTimer = Math.max(0, p2.fireTimer - dt);
    const p2Fire = Boolean(this.keys['Enter'] || this.keys['End'] || this.keys['Numpad0']);
    if (p2Fire && p2.fireTimer <= 0) {
      let shootA = p2.turretAngle;
      if (autoTarget) {
        shootA = Math.atan2(-(autoTarget.x - p2.x), -(autoTarget.z - p2.z));
        p2.turretAngle = shootA;
      }
      this.fireTankShell(p2.x, 1.4, p2.z, shootA, 48, true, p2.damage, p2.damage * 1.15, 2.4, p2.visual);
      this.sound.playCannonFire(false, true);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.13);
      p2.fireTimer = p2.reloadTime;
    }

    this.updateTankVisual(p2, dt);
  }

  private getFriendlyTanks(): AlliedTank[] {
    return this.player2Tank ? [...this.allies, this.playerTank, this.player2Tank] : [...this.allies, this.playerTank];
  }

  private pickLivingEnemyDefense(slotIndex: number): StructureState {
    const order =
      slotIndex % 2 === 0
        ? [this.enemyWest, this.enemyEast, this.enemyWestRear, this.enemyEastRear]
        : [this.enemyEast, this.enemyWest, this.enemyEastRear, this.enemyWestRear];
    return order.find((s) => !s.destroyed) ?? this.enemyCastle;
  }

  private pickLivingAllyDefense(slotIndex: number, preferSide?: 'west' | 'east'): StructureState {
    const side = preferSide ?? (slotIndex % 2 === 0 ? 'west' : 'east');
    const order =
      side === 'west'
        ? [this.allyWest, this.allyWestRear, this.allyEast, this.allyEastRear]
        : [this.allyEast, this.allyEastRear, this.allyWest, this.allyWestRear];
    return order.find((s) => !s.destroyed) ?? this.allyCastle;
  }

  private getAllyAnchor(a: AlliedTank): { x: number; z: number } {
    if (a.customTarget) {
      return a.customTarget;
    }
    const slotAngles = [-0.7, 0.7, -2.0, 2.0];
    const ang = slotAngles[a.slotIndex % slotAngles.length];
    const rad = 7.0;

    if (a.hasStanceOverride) {
      if (a.stance === 'attack') {
        const target = this.pickLivingEnemyDefense(a.slotIndex);
        if (target.id === 'enemy_castle') {
          return { x: this.enemyCastle.x + (a.slotIndex - 1.5) * 6.0, z: this.enemyCastle.z + 13 };
        }
        return { x: target.x + Math.sin(ang) * 9, z: target.z + 11 + Math.cos(ang) * 5 };
      }

      const nearestThreat = this.findNearestHostile(0, WORLD_CONFIG.allyWestOutpostPos.z - 80, 420);
      const base = this.pickLivingAllyDefense(
        a.slotIndex,
        nearestThreat ? (nearestThreat.x <= 0 ? 'west' : 'east') : undefined
      );
      if (base.id === 'ally_castle') {
        return { x: (a.slotIndex - 1.5) * 6.0, z: WORLD_CONFIG.allyCastleGateZ - 10 };
      }
      return { x: base.x + Math.sin(ang) * rad, z: base.z - 4.0 + Math.cos(ang) * rad * 0.65 };
    }

    if (this.order === 'west') {
      const base = this.pickLivingAllyDefense(a.slotIndex, 'west');
      return { x: base.x + Math.sin(ang) * rad, z: base.z - 4.0 + Math.cos(ang) * rad * 0.65 };
    }
    if (this.order === 'east') {
      const base = this.pickLivingAllyDefense(a.slotIndex, 'east');
      return { x: base.x + Math.sin(ang) * rad, z: base.z - 4.0 + Math.cos(ang) * rad * 0.65 };
    }
    if (this.order === 'castle') {
      return { x: (a.slotIndex - 1.5) * 6.0, z: WORLD_CONFIG.allyCastleGateZ - 10 };
    }
    if (this.order === 'attack_west') {
      const target =
        [this.enemyWest, this.enemyWestRear, this.enemyEast, this.enemyEastRear].find((s) => !s.destroyed) ??
        this.enemyCastle;
      return { x: target.x + Math.sin(ang) * 9, z: target.z + 10 + Math.cos(ang) * 5 };
    }
    if (this.order === 'attack_east') {
      const target =
        [this.enemyEast, this.enemyEastRear, this.enemyWest, this.enemyWestRear].find((s) => !s.destroyed) ??
        this.enemyCastle;
      return { x: target.x + Math.sin(ang) * 9, z: target.z + 10 + Math.cos(ang) * 5 };
    }
    if (this.order === 'attack_castle') {
      const target = this.pickLivingEnemyDefense(a.slotIndex);
      return { x: target.x + (a.slotIndex - 1.5) * 5.5, z: target.z + 12 };
    }
    // follow commander
    return {
      x: this.playerTank.x + Math.cos(ang) * 6.5,
      z: this.playerTank.z + Math.sin(ang) * 5.0 + 3.0,
    };
  }

  private updateAllies(dt: number): void {
    this.allies.forEach((a) => {
      if (!a.alive) {
        if (a.respawnTimer > 0 && this.getLivingAllyFactory()) {
          a.respawnTimer -= dt;
          if (a.respawnTimer <= 0) {
            this.reviveAllyFromFactory(a);
          }
        }
        return;
      }

      // Support repair tank pulse
      if (a.role === 'repair') {
        a.healTimer -= dt;
        if (a.healTimer <= 0) {
          let healed = false;
          this.getFriendlyTanks().forEach((f) => {
            if (f.alive && f.hp < f.maxHp && Math.hypot(f.x - a.x, f.z - a.z) < 15) {
              f.hp = Math.min(f.maxHp, f.hp + 32);
              f.visual.hpBar.setRatio(f.hp / f.maxHp);
              healed = true;
            }
          });
          [...this.getAllyOutposts(), ...this.getAllyFactories(), this.allyCastle].forEach((s) => {
            if (!s.destroyed && s.hp < s.maxHp && Math.hypot(s.x - a.x, s.z - a.z) < 18) {
              s.hp = Math.min(s.maxHp, s.hp + 32);
              this.updateStructureHealthVisual(s);
              healed = true;
            }
          });
          this.barrages.forEach((b) => {
            if (b.hp > 0 && b.hp < b.maxHp && Math.hypot(b.x - a.x, b.z - a.z) < 18) {
              b.hp = Math.min(b.maxHp, b.hp + 36);
              b.visual.hpBar.setRatio(b.hp / b.maxHp);
              healed = true;
            }
          });
          if (healed) this.spawnShockRing(a.x, a.z, 11.5, 0x4ade80, 0.65);
          a.healTimer = 3.1;
        }
      }

      const anchor = this.getAllyAnchor(a);
      const nearEnemy = this.findNearestHostile(a.x, a.z, a.range);
      const nearEnemySoldier = this.findNearestInfantry(a.x, a.z, 'enemy', a.range);
      const nearEnemyStruct = this.findNearestLivingEnemyStructure(a.x, a.z, a.range + 5);

      const gx = anchor.x - a.x;
      const gz = anchor.z - a.z;
      const gDist = Math.hypot(gx, gz);
      let vx = 0;
      let vz = 0;
      if (a.isRetreating && a.customTarget) {
        const retreatSpeed = a.speed * 1.45;
        if (gDist <= 3.2) {
          a.isRetreating = false;
          a.travelRemaining = 0;
        } else {
          vx = (gx / gDist) * retreatSpeed;
          vz = (gz / gDist) * retreatSpeed;
          a.travelRemaining = Math.max(0, gDist / retreatSpeed);
        }
      } else if (gDist > 2.2) {
        vx = (gx / gDist) * a.speed;
        vz = (gz / gDist) * a.speed;
        a.travelRemaining = 0;
      } else {
        a.travelRemaining = 0;
      }

      // Separation from friendly tanks (lighter while executing a retreat order)
      const sepStrength = a.isRetreating ? 1.8 : 4.5;
      this.getFriendlyTanks().forEach((o) => {
        if (o === a || !o.alive) return;
        const dx = a.x - o.x;
        const dz = a.z - o.z;
        const d = Math.hypot(dx, dz);
        const minD = a.radius + o.radius + 1.5;
        if (d > 0.01 && d < minD) {
          vx += (dx / d) * (minD - d) * sepStrength;
          vz += (dz / d) * (minD - d) * sepStrength;
        }
      });

      a.vx = THREE.MathUtils.damp(a.vx, vx, a.isRetreating ? 9 : 7, dt);
      a.vz = THREE.MathUtils.damp(a.vz, vz, a.isRetreating ? 9 : 7, dt);
      a.x += a.vx * dt;
      a.z += a.vz * dt;
      this.constrainToStructures(a);

      if (Math.hypot(a.vx, a.vz) > 0.7) {
        a.hullAngle = dampAngle(a.hullAngle, Math.atan2(-a.vx, -a.vz), 6.5, dt);
      }

      a.fireTimer = Math.max(0, a.fireTimer - dt);
      // Pick closest mobile hostile (tank OR soldier)
      let nearMobileHostile: { x: number; z: number } | null = null;
      let nearMobileDist = Infinity;
      if (nearEnemy) {
        nearMobileHostile = nearEnemy;
        nearMobileDist = Math.hypot(nearEnemy.x - a.x, nearEnemy.z - a.z);
      }
      if (nearEnemySoldier) {
        const sd = Math.hypot(nearEnemySoldier.x - a.x, nearEnemySoldier.z - a.z);
        if (sd < nearMobileDist) {
          nearMobileHostile = nearEnemySoldier;
          nearMobileDist = sd;
        }
      }

      // Reciprocal rule: ALWAYS attack opposing tanks & soldiers in range BEFORE attacking towers/structures!
      let chosenTarget: { x: number; z: number } | null = null;
      let isTargetingStruct = false;
      if (nearMobileHostile) {
        chosenTarget = nearMobileHostile;
        isTargetingStruct = false;
      } else if (nearEnemyStruct) {
        chosenTarget = nearEnemyStruct;
        isTargetingStruct = true;
      }

      if (chosenTarget) {
        const aimA = Math.atan2(-(chosenTarget.x - a.x), -(chosenTarget.z - a.z));
        a.turretAngle = dampAngle(a.turretAngle, aimA, 9, dt);
        const d = Math.hypot(chosenTarget.x - a.x, chosenTarget.z - a.z);
        const reqRange = isTargetingStruct ? a.range + (nearEnemyStruct?.radius ?? 0) : a.range;
        if (d <= reqRange && a.fireTimer <= 0) {
          const shellSpd = a.role === 'sniper' ? 58 : a.role === 'scout' ? 40 : 38;
          this.fireTankShell(
            a.x,
            1.35,
            a.z,
            a.turretAngle,
            shellSpd,
            true,
            a.damage,
            a.damage * 1.1,
            a.role === 'heavy' ? 2.8 : 1.3,
            a.visual
          );
          if (a.role === 'scout') this.sound.playAutocannon();
          else this.sound.playCannonFire(a.role === 'heavy', false);
          a.fireTimer = a.reloadTime;
        }
      } else {
        a.turretAngle = dampAngle(a.turretAngle, a.hullAngle, 4, dt);
      }

      this.updateTankVisual(a, dt);
    });
  }

  private chooseEnemyAttackTarget(e: EnemyTank): StructureState {
    // Symmetric rule: forward outposts -> diagonal outposts -> 2 Tank Factories -> Allied Castle!
    const order =
      e.lane === 'west'
        ? [this.allyWest, this.allyWestRear, this.allyFactoryWest, this.allyEast, this.allyEastRear, this.allyFactoryEast]
        : [this.allyEast, this.allyEastRear, this.allyFactoryEast, this.allyWest, this.allyWestRear, this.allyFactoryWest];
    return order.find((s) => !s.destroyed) ?? this.allyCastle;
  }

  private updateEnemyList(list: EnemyTank[], dt: number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (!e.alive) {
        if (e.isDefender) {
          const factory = this.getLivingEnemyFactory();
          if (factory && e.respawnTimer > 0) {
            e.respawnTimer -= dt;
            if (e.respawnTimer <= 0) {
              e.alive = true;
              e.hp = e.maxHp;
              e.hullAngle = Math.PI;
              e.turretAngle = Math.PI;
              e.x = factory.x + (Math.random() - 0.5) * 4;
              e.z = factory.z + 12.2;
              this.constrainToStructures(e);
              this.restoreTankVisualVisible(e);
            }
          }
        } else {
          list.splice(i, 1);
        }
        continue;
      }

      // Enemy repair defender pulses healing to enemy outposts, factories & defenders
      if (e.isDefender && e.defenderRole === 'repair') {
        e.healTimer -= dt;
        if (e.healTimer <= 0) {
          [...this.getEnemyOutposts(), ...this.getEnemyFactories(), this.enemyCastle].forEach((s) => {
            if (!s.destroyed && s.hp < s.maxHp && Math.hypot(s.x - e.x, s.z - e.z) < 18) {
              s.hp = Math.min(s.maxHp, s.hp + 26);
              this.updateStructureHealthVisual(s);
            }
          });
          this.enemyDefenders.forEach((d) => {
            if (d.alive && d.hp < d.maxHp && Math.hypot(d.x - e.x, d.z - e.z) < 15) {
              d.hp = Math.min(d.maxHp, d.hp + 26);
              d.visual.hpBar.setRatio(d.hp / d.maxHp);
            }
          });
          e.healTimer = 3.6;
        }
      }

      let goalX = 0;
      let goalZ = 0;
      let targetStruct: StructureState | null = null;

      if (e.isDefender && e.lastDeathPos) {
        // Respawned enemy defender drives back to the position where it died
        goalX = e.lastDeathPos.x;
        goalZ = e.lastDeathPos.z;
        if (Math.hypot(goalX - e.x, goalZ - e.z) <= 3.5) {
          e.lastDeathPos = null;
        }
      } else if (e.isDefender) {
        const order =
          e.lane === 'west'
            ? [this.enemyWest, this.enemyWestRear, this.enemyEast, this.enemyEastRear]
            : [this.enemyEast, this.enemyEastRear, this.enemyWest, this.enemyWestRear];
        const guard = order.find((s) => !s.destroyed) ?? this.enemyCastle;
        goalX = guard.x + (e.defenderRole === 'heavy' ? 0 : e.lane === 'west' ? 7 : -7);
        goalZ = guard.z + 9.5;
      } else {
        targetStruct = this.chooseEnemyAttackTarget(e);
        goalX = targetStruct.x;
        goalZ = targetStruct.z;
      }

      const sdx = goalX - e.x;
      const sdz = goalZ - e.z;
      const sDist = Math.hypot(sdx, sdz);
      const stopDist = targetStruct ? targetStruct.radius + e.radius + 5.5 : 3.2;

      let vx = 0;
      let vz = 0;
      if (sDist > stopDist) {
        vx = (sdx / sDist) * e.speed;
        vz = (sdz / sDist) * e.speed;
      }

      const everyone = [...this.enemies, ...this.enemyDefenders];
      everyone.forEach((o) => {
        if (o === e || !o.alive) return;
        const dx = e.x - o.x;
        const dz = e.z - o.z;
        const d = Math.hypot(dx, dz);
        const minD = e.radius + o.radius + 1.1;
        if (d > 0.01 && d < minD) {
          vx += (dx / d) * (minD - d) * 3.8;
          vz += (dz / d) * (minD - d) * 3.8;
        }
      });

      e.vx = THREE.MathUtils.damp(e.vx, vx, 5.5, dt);
      e.vz = THREE.MathUtils.damp(e.vz, vz, 5.5, dt);
      e.x += e.vx * dt;
      e.z += e.vz * dt;
      this.constrainToStructures(e);
      const blockingBarrage = this.resolveBarrageCollision(e);
      if (blockingBarrage) {
        e.vx = 0;
        e.vz = 0;
      }

      if (Math.hypot(e.vx, e.vz) > 0.6) {
        e.hullAngle = dampAngle(e.hullAngle, Math.atan2(-e.vx, -e.vz), 5.5, dt);
      }

      // Reciprocal rule: ALWAYS target opposing allied tanks & soldiers in range BEFORE attacking towers/structures (including siege tanks)!
      let targetMobile: { x: number; z: number } | null = null;
      const friendlies = this.getFriendlyTanks().filter((f) => f.alive);
      let bestD = e.range + 1.5;
      friendlies.forEach((f) => {
        const d = Math.hypot(f.x - e.x, f.z - e.z);
        if (d <= bestD) {
          bestD = d;
          targetMobile = f;
        }
      });
      const nearAllySoldier = this.findNearestInfantry(e.x, e.z, 'ally', bestD);
      if (nearAllySoldier) {
        targetMobile = nearAllySoldier;
      }

      e.fireTimer = Math.max(0, e.fireTimer - dt);
      const aimObj = targetMobile ?? blockingBarrage ?? targetStruct;
      if (aimObj) {
        const aimA = Math.atan2(-(aimObj.x - e.x), -(aimObj.z - e.z));
        e.turretAngle = dampAngle(e.turretAngle, aimA, 6.5, dt);
        const d = Math.hypot(aimObj.x - e.x, aimObj.z - e.z);
        const maxR =
          targetStruct && aimObj === targetStruct
            ? e.range + targetStruct.radius + 1.5
            : blockingBarrage && aimObj === blockingBarrage
            ? e.range + blockingBarrage.width * 0.5 + 1.5
            : e.range + 1.5;
        if (d <= maxR && e.fireTimer <= 0) {
          this.fireTankShell(
            e.x,
            1.4,
            e.z,
            e.turretAngle,
            e.kind === 'siege' ? 28 : 31,
            false,
            e.damage,
            e.structureDamage,
            2.1,
            e.visual
          );
          this.sound.playCannonFire(e.kind === 'siege', false);
          e.fireTimer = e.reloadTime;
        }
      }

      this.updateTankVisual(e, dt);
    }
  }

  private updateTurretGroup(dt: number): void {
    const outposts: Array<{ s: StructureState; v: OutpostVisual; isAlly: boolean }> = [
      { s: this.allyWest, v: this.allyWestVis, isAlly: true },
      { s: this.allyEast, v: this.allyEastVis, isAlly: true },
      { s: this.allyWestRear, v: this.allyWestRearVis, isAlly: true },
      { s: this.allyEastRear, v: this.allyEastRearVis, isAlly: true },
      { s: this.enemyWest, v: this.enemyWestVis, isAlly: false },
      { s: this.enemyEast, v: this.enemyEastVis, isAlly: false },
      { s: this.enemyWestRear, v: this.enemyWestRearVis, isAlly: false },
      { s: this.enemyEastRear, v: this.enemyEastRearVis, isAlly: false },
    ];

    outposts.forEach(({ s, v, isAlly }) => {
      v.recoil = THREE.MathUtils.damp(v.recoil, 0, 12, dt);
      v.barrelPivot.position.z = -1.75 + v.recoil;
      if (v.flashTimer > 0) {
        v.flashTimer -= dt;
        if (v.flashTimer <= 0) v.muzzleFlash.visible = false;
      }
      if (s.destroyed) return;
      s.fireCooldown = Math.max(0, s.fireCooldown - dt);
      const tankTarget = isAlly
        ? this.findNearestHostile(s.x, s.z, 31)
        : this.findNearestFriendly(s.x, s.z, 29);
      const target =
        tankTarget ??
        this.findNearestInfantry(s.x, s.z, isAlly ? 'enemy' : 'ally', isAlly ? 31 : 29);
      if (target) {
        const worldAim = Math.atan2(-(target.x - s.x), -(target.z - s.z));
        // Enemy outpost root is rotated PI, so subtract PI for local turret angle
        const localAim = isAlly ? worldAim : normalizeAngle(worldAim - Math.PI);
        v.turretPivot.rotation.y = dampAngle(v.turretPivot.rotation.y, localAim, 7, dt);
        if (s.fireCooldown <= 0) {
          v.muzzlePoint.getWorldPosition(_v1);
          this.fireTankShell(_v1.x, _v1.y, _v1.z, worldAim, 42, isAlly, isAlly ? 38 : 20, 22, 1.8);
          v.recoil = 0.48;
          v.flashTimer = 0.08;
          v.muzzleFlash.visible = true;
          this.sound.playCannonFire(false, false);
          s.fireCooldown = isAlly ? 1.2 : 1.55;
        }
      }
    });

    // Twin castle bastion cannons (both Allied and Enemy!)
    const updateCastleGuns = (s: StructureState, vis: CastleVisual, isAlly: boolean) => {
      s.fireCooldown = Math.max(0, s.fireCooldown - dt);
      const range = (isAlly ? this.phase : this.enemyPhase) === 'castle_siege' ? 44 : 34;
      const t = isAlly
        ? this.findNearestHostile(s.x, s.z, range)
        : this.findNearestFriendly(s.x, s.z, range);
      if (t) {
        const worldAim = Math.atan2(-(t.x - s.x), -(t.z - s.z));
        const localAim = isAlly ? worldAim : normalizeAngle(worldAim - Math.PI);
        vis.turretLeft.rotation.y = dampAngle(vis.turretLeft.rotation.y, localAim, 6, dt);
        vis.turretRight.rotation.y = dampAngle(vis.turretRight.rotation.y, localAim, 6, dt);
        if (s.fireCooldown <= 0) {
          const sx = Math.random() > 0.5 ? -7.4 : 7.4;
          const sz = isAlly ? WORLD_CONFIG.allyCastlePos.z - 2.5 : WORLD_CONFIG.enemyCastlePos.z + 2.5;
          this.fireTankShell(sx, 7.8, sz, worldAim, 46, isAlly, isAlly ? 58 : 28, 32, 2.6);
          this.sound.playCannonFire(true, false);
          s.fireCooldown = (isAlly ? this.phase : this.enemyPhase) === 'castle_siege' ? 0.95 : 1.7;
        }
      }
    };
    updateCastleGuns(this.allyCastle, this.allyCastleVis, true);
    updateCastleGuns(this.enemyCastle, this.enemyCastleVis, false);
  }

  private updateShells(dt: number): void {
    const grav = 42;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      if (s.isArtillery) s.vy -= grav * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.mesh.position.set(s.x, s.y, s.z);

      let exploded = s.life <= 0 || s.y <= 0.35;
      if (!exploded) {
        if (s.fromAlly && !s.isArtillery) {
          const hostiles = [...this.enemies, ...this.enemyDefenders];
          for (const e of hostiles) {
            if (e.alive && Math.hypot(e.x - s.x, e.z - s.z) < e.radius + 0.6) {
              exploded = true;
              break;
            }
          }
          if (!exploded) {
            for (const sq of this.infantrySquads) {
              if (sq.alive && sq.team === 'enemy' && Math.hypot(sq.x - s.x, sq.z - s.z) < sq.radius + 0.6) {
                exploded = true;
                break;
              }
            }
          }
          if (!exploded) {
            for (const st of [...this.getEnemyOutposts(), ...this.getEnemyFactories(), this.enemyCastle]) {
              if (!st.destroyed && Math.hypot(st.x - s.x, st.z - s.z) < st.radius + 0.6) {
                exploded = true;
                this.damageStructure(st, s.structureDamage);
                break;
              }
            }
          }
        } else if (!s.fromAlly) {
          const hitBarrage = this.isPointInsideBarrage(s.x, s.z, 0.45);
          if (hitBarrage) {
            exploded = true;
            this.damageBarrage(hitBarrage, s.structureDamage);
            this.sound.playArmorRicochet();
          }
          if (!exploded) {
            for (const st of [...this.getAllyOutposts(), ...this.getAllyFactories(), this.allyCastle]) {
              if (!st.destroyed && Math.hypot(st.x - s.x, st.z - s.z) < st.radius + 0.5) {
                exploded = true;
                this.damageStructure(st, s.structureDamage);
                break;
              }
            }
          }
          if (!exploded) {
            for (const sq of this.infantrySquads) {
              if (sq.alive && sq.team === 'ally' && Math.hypot(sq.x - s.x, sq.z - s.z) < sq.radius + 0.5) {
                exploded = true;
                this.damageInfantrySquad(sq, s.damage);
                break;
              }
            }
          }
          if (!exploded) {
            for (const f of this.getFriendlyTanks()) {
              if (f.alive && Math.hypot(f.x - s.x, f.z - s.z) < f.radius + 0.5) {
                exploded = true;
                this.damageAlly(f, s.damage);
                this.sound.playArmorRicochet();
                break;
              }
            }
          }
        }
      }

      if (exploded) {
        if (s.isArtillery) {
          this.sound.playExplosion(true);
          this.spawnBurst(s.x, 1.0, s.z, 0xff9f1c, 18, 12);
          this.spawnShockRing(s.x, s.z, s.splashRadius, 0xfbbf24, 0.48);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.35);
          [...this.getEnemyOutposts(), ...this.getEnemyFactories(), this.enemyCastle].forEach((st) => {
            if (!st.destroyed && Math.hypot(st.x - s.x, st.z - s.z) <= s.splashRadius + st.radius) {
              this.damageStructure(st, s.structureDamage);
            }
          });
        } else {
          this.spawnBurst(s.x, Math.max(0.6, s.y), s.z, 0xfbbf24, 5, 6);
        }

        if (s.fromAlly) {
          [...this.enemies, ...this.enemyDefenders].forEach((e) => {
            if (e.alive && Math.hypot(e.x - s.x, e.z - s.z) <= s.splashRadius + e.radius) {
              this.damageHostileTank(e, s.damage);
            }
          });
          this.infantrySquads.forEach((sq) => {
            if (sq.alive && sq.team === 'enemy' && Math.hypot(sq.x - s.x, sq.z - s.z) <= s.splashRadius + sq.radius) {
              this.damageInfantrySquad(sq, s.damage);
            }
          });
        }

        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
      }
    }
  }

  private damageInfantrySquad(sq: InfantrySquad, dmg: number): void {
    if (!sq.alive) return;
    sq.hp = Math.max(0, sq.hp - dmg);
    sq.visual.hpBar.setRatio(sq.hp / sq.maxHp);
    if (sq.hp <= 0) {
      sq.alive = false;
      sq.lastDeathPos = { x: sq.x, z: sq.z };
      sq.respawnTimer = 14.0;
      sq.isRetreating = false;
      sq.travelRemaining = 0;
      sq.visual.root.visible = false;
      if (sq.markerMesh) sq.markerMesh.visible = false;
      this.spawnBurst(sq.x, 1.0, sq.z, sq.team === 'enemy' ? 0xf97316 : 0x38bdf8, 10, 7);
      if (sq.team === 'enemy') {
        this.enemiesKilled++;
        this.gold += 14;
        this.score += 110;
      }
    }
  }

  private updateInfantrySquads(dt: number): void {
    this.infantrySquads.forEach((sq) => {
      if (!sq.alive) {
        sq.respawnTimer -= dt;
        if (sq.respawnTimer <= 0) {
          sq.alive = true;
          sq.hp = sq.maxHp;
          sq.x = sq.lane === 'west' ? -16 : sq.lane === 'east' ? 16 : 0;
          sq.z = sq.team === 'ally' ? WORLD_CONFIG.allyCastleGateZ - 7 : WORLD_CONFIG.enemyCastleGateZ + 7;
          if (sq.lastDeathPos) {
            sq.customTarget = { x: sq.lastDeathPos.x, z: sq.lastDeathPos.z };
            sq.returningToDeath = true;
            sq.isRetreating = true;
            const d = Math.hypot(sq.lastDeathPos.x - sq.x, sq.lastDeathPos.z - sq.z);
            sq.travelRemaining = Math.max(0.5, d / (sq.speed * 1.5));
            if (sq.markerMesh) {
              sq.markerMesh.position.set(sq.lastDeathPos.x, 0.14, sq.lastDeathPos.z);
              sq.markerMesh.visible = true;
            }
          } else {
            sq.customTarget = null;
            sq.returningToDeath = false;
            sq.isRetreating = false;
            sq.travelRemaining = 0;
          }
          sq.visual.root.position.set(sq.x, 0, sq.z);
          sq.visual.root.visible = true;
          sq.visual.hpBar.setRatio(1);
        }
        return;
      }

      // Flash timer cleanup
      if (sq.visual.flashTimer > 0) {
        sq.visual.flashTimer -= dt;
        if (sq.visual.flashTimer <= 0) {
          sq.visual.soldiers.forEach((sol) => (sol.muzzleFlash.visible = false));
        }
      }

      // Medic field-heal aura: restores HP to nearby allied soldiers & outposts (only repair tanks heal tanks)
      if (sq.skill === 'medic') {
        sq.healTimer -= dt;
        if (sq.healTimer <= 0) {
          sq.healTimer = 3.2;
          let healedAny = false;
          this.infantrySquads.forEach((other) => {
            if (
              other.alive &&
              other.team === sq.team &&
              other.hp < other.maxHp &&
              Math.hypot(other.x - sq.x, other.z - sq.z) <= 13
            ) {
              other.hp = Math.min(other.maxHp, other.hp + 20);
              other.visual.hpBar.setRatio(other.hp / other.maxHp);
              healedAny = true;
            }
          });
          if (sq.team === 'ally') {
            [...this.getAllyOutposts(), ...this.getAllyFactories()].forEach((st) => {
              if (!st.destroyed && st.hp < st.maxHp && Math.hypot(st.x - sq.x, st.z - sq.z) <= 16) {
                st.hp = Math.min(st.maxHp, st.hp + 24);
                this.updateStructureHealthVisual(st);
                healedAny = true;
              }
            });
          } else {
            [...this.getEnemyOutposts(), ...this.getEnemyFactories()].forEach((st) => {
              if (!st.destroyed && st.hp < st.maxHp && Math.hypot(st.x - sq.x, st.z - sq.z) <= 16) {
                st.hp = Math.min(st.maxHp, st.hp + 24);
                this.updateStructureHealthVisual(st);
                healedAny = true;
              }
            });
          }
          if (healedAny) {
            this.spawnShockRing(sq.x, sq.z, 6.2, sq.team === 'ally' ? 0x10b981 : 0xf43f5e, 0.45);
          }
        }
      }

      // Determine movement goal: custom placement waypoint / return to death spot / advance on opposing lane
      let goalX = 0;
      let goalZ = 0;
      let targetStruct: StructureState | null = null;
      const hasCustom = Boolean(sq.customTarget);
      if (sq.customTarget) {
        goalX = sq.customTarget.x;
        goalZ = sq.customTarget.z;
      } else if (sq.team === 'ally') {
        const list =
          sq.lane === 'west'
            ? [this.enemyWest, this.enemyWestRear, this.enemyFactoryWest, this.enemyEast, this.enemyEastRear, this.enemyFactoryEast]
            : sq.lane === 'east'
            ? [this.enemyEast, this.enemyEastRear, this.enemyFactoryEast, this.enemyWest, this.enemyWestRear, this.enemyFactoryWest]
            : [this.enemyWest, this.enemyEast, this.enemyWestRear, this.enemyEastRear, this.enemyFactoryWest, this.enemyFactoryEast];
        targetStruct = list.find((s) => !s.destroyed) ?? this.enemyCastle;
        goalX = targetStruct.x + (sq.lane === 'west' ? -5 : sq.lane === 'east' ? 5 : 0);
        goalZ = targetStruct.z + 12;
      } else {
        const list =
          sq.lane === 'west'
            ? [this.allyWest, this.allyWestRear, this.allyFactoryWest, this.allyEast, this.allyEastRear, this.allyFactoryEast]
            : sq.lane === 'east'
            ? [this.allyEast, this.allyEastRear, this.allyFactoryEast, this.allyWest, this.allyWestRear, this.allyFactoryWest]
            : [this.allyWest, this.allyEast, this.allyWestRear, this.allyEastRear, this.allyFactoryWest, this.allyFactoryEast];
        targetStruct = list.find((s) => !s.destroyed) ?? this.allyCastle;
        goalX = targetStruct.x + (sq.lane === 'west' ? -5 : sq.lane === 'east' ? 5 : 0);
        goalZ = targetStruct.z - 12;
      }

      // Always pick nearby opposing structure if holding a custom position
      if (!targetStruct) {
        targetStruct =
          sq.team === 'ally'
            ? this.findNearestLivingEnemyStructure(sq.x, sq.z, sq.range + 10)
            : [...this.getAllyOutposts(), ...this.getAllyFactories(), this.allyCastle].find(
                (s) => !s.destroyed && Math.hypot(s.x - sq.x, s.z - sq.z) <= sq.range + s.radius
              ) ?? null;
      }

      // Look for combat targets — antitank & sniper prioritize tanks!
      let combatTarget: { x: number; z: number } | null = null;
      let combatDist = sq.range;
      const preferTanks = sq.skill === 'antitank' || sq.skill === 'sniper';

      if (sq.team === 'ally') {
        const hTank = this.findNearestHostile(sq.x, sq.z, sq.range);
        if (hTank) {
          combatTarget = hTank;
          combatDist = Math.hypot(hTank.x - sq.x, hTank.z - sq.z);
        }
        if (!combatTarget || !preferTanks) {
          this.infantrySquads.forEach((other) => {
            if (other.alive && other.team === 'enemy') {
              const d = Math.hypot(other.x - sq.x, other.z - sq.z);
              if (d < combatDist) {
                combatDist = d;
                combatTarget = other;
              }
            }
          });
        }
      } else {
        const fTank = this.findNearestFriendly(sq.x, sq.z, sq.range);
        if (fTank) {
          combatTarget = fTank;
          combatDist = Math.hypot(fTank.x - sq.x, fTank.z - sq.z);
        }
        if (!combatTarget || !preferTanks) {
          this.infantrySquads.forEach((other) => {
            if (other.alive && other.team === 'ally') {
              const d = Math.hypot(other.x - sq.x, other.z - sq.z);
              if (d < combatDist) {
                combatDist = d;
                combatTarget = other;
              }
            }
          });
        }
      }
      if (!combatTarget && targetStruct && !targetStruct.destroyed) {
        const dStruct = Math.hypot(targetStruct.x - sq.x, targetStruct.z - sq.z);
        if (dStruct <= sq.range + targetStruct.radius) {
          combatTarget = targetStruct;
        }
      }

      const gx = goalX - sq.x;
      const gz = goalZ - sq.z;
      const gDist = Math.hypot(gx, gz);
      const sprintSpeed = sq.speed * 1.5;

      if (sq.isRetreating && sq.customTarget) {
        if (gDist <= 2.8) {
          sq.isRetreating = false;
          sq.travelRemaining = 0;
          if (sq.returningToDeath) {
            sq.returningToDeath = false;
            sq.customTarget = null;
            if (sq.markerMesh) sq.markerMesh.visible = false;
          }
        } else {
          sq.travelRemaining = Math.max(0.1, gDist / sprintSpeed);
        }
      }

      const shouldAdvance =
        sq.isRetreating ||
        (gDist > 3.0 && !(combatTarget && !sq.isRetreating && !hasCustom));
      const moveSpeed = sq.isRetreating ? sprintSpeed : sq.speed;
      const vx = shouldAdvance && gDist > 0.2 ? (gx / gDist) * moveSpeed : 0;
      const vz = shouldAdvance && gDist > 0.2 ? (gz / gDist) * moveSpeed : 0;
      sq.vx = THREE.MathUtils.damp(sq.vx, vx, 8, dt);
      sq.vz = THREE.MathUtils.damp(sq.vz, vz, 8, dt);
      sq.x += sq.vx * dt;
      sq.z += sq.vz * dt;
      this.constrainToStructures(sq);
      if (sq.team === 'enemy') {
        const blockingBarrage = this.resolveBarrageCollision(sq);
        if (blockingBarrage) {
          sq.vx = 0;
          sq.vz = 0;
          if (!combatTarget) combatTarget = blockingBarrage;
        }
      }

      const moveSpd = Math.hypot(sq.vx, sq.vz);
      if (combatTarget) {
        sq.facingAngle = dampAngle(
          sq.facingAngle,
          Math.atan2(-(combatTarget.x - sq.x), -(combatTarget.z - sq.z)),
          10,
          dt
        );
      } else if (moveSpd > 0.6) {
        sq.facingAngle = dampAngle(sq.facingAngle, Math.atan2(-sq.vx, -sq.vz), 8, dt);
      }

      // Fire skill weapon (rocket, sniper round, burst rifle)
      sq.fireTimer = Math.max(0, sq.fireTimer - dt);
      if (combatTarget && sq.fireTimer <= 0) {
        const projSpeed = sq.skill === 'sniper' ? 76 : sq.skill === 'antitank' ? 38 : 48;
        const splash = sq.skill === 'antitank' ? 2.4 : 0.9;
        this.fireTankShell(
          sq.x,
          1.15,
          sq.z,
          sq.facingAngle,
          projSpeed,
          sq.team === 'ally',
          sq.damage,
          sq.structureDamage,
          splash
        );
        sq.visual.flashTimer = 0.08;
        sq.visual.soldiers.forEach((sol) => (sol.muzzleFlash.visible = true));
        sq.fireTimer = sq.reloadTime;
      }

      // Animate walking bob
      sq.visual.root.position.set(sq.x, 0, sq.z);
      sq.visual.bodyGroup.rotation.y = sq.facingAngle;
      sq.visual.hpBar.group.quaternion.copy(this.camera.quaternion);
      if (moveSpd > 0.5) {
        sq.visual.walkPhase += dt * moveSpd * 1.1;
        sq.visual.soldiers.forEach((sol) => {
          sol.group.position.y = Math.abs(Math.sin(sq.visual.walkPhase + sol.phaseOffset)) * 0.16;
        });
      } else {
        sq.visual.soldiers.forEach((sol) => {
          sol.group.position.y = THREE.MathUtils.damp(sol.group.position.y, 0, 10, dt);
        });
      }
    });
  }

  private updateParticlesAndRings(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.15, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.multiplyScalar(1 + p.grow * dt);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life / p.maxLife);
    }

    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const r = this.shockRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        r.mat.dispose();
        this.shockRings.splice(i, 1);
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      r.mesh.scale.setScalar(0.5 + t * r.maxScale);
      r.mat.opacity = Math.max(0, (1 - t) * 0.85);
    }

    this.smokeTimer += dt;
    if (this.smokeTimer > 0.25) {
      this.smokeTimer = 0;
      [...this.getAllyOutposts(), ...this.getEnemyOutposts()].forEach((s) => {
        if (s.destroyed) this.spawnSmoke(s.x, 1.5, s.z);
      });
      [...this.getAllyFactories(), ...this.getEnemyFactories()].forEach((f) => {
        if (f.destroyed) {
          this.spawnSmoke(f.x, 1.8, f.z);
        } else {
          const stackZ = f.team === 'ally' ? f.z + 4.9 : f.z - 4.9;
          this.spawnSmoke(f.x + (Math.random() > 0.5 ? -5.2 : 5.2), 12.2, stackZ);
        }
      });
    }
  }

  private updateTankVisual(
    t: { x: number; z: number; vx: number; vz: number; hullAngle: number; turretAngle: number; visual: TankVisual },
    dt: number
  ): void {
    const v = t.visual;
    v.root.position.set(t.x, 0, t.z);
    v.bodyGroup.rotation.y = t.hullAngle;
    v.turretPivot.rotation.y = normalizeAngle(t.turretAngle - t.hullAngle);

    const spd = Math.hypot(t.vx, t.vz);
    v.trackBobPhase += dt * (4 + spd * 1.4);
    v.bodyGroup.position.y = Math.sin(v.trackBobPhase) * Math.min(0.06, spd * 0.008);

    // Rotate road wheels & drive sprockets proportional to movement!
    const wheelDelta = spd * dt * 2.2;
    for (let i = 0; i < v.wheels.length; i++) {
      v.wheels[i].rotation.x -= wheelDelta;
    }

    if (v.antenna) v.antenna.rotation.x = Math.min(0.35, spd * 0.03);
    v.recoil = THREE.MathUtils.damp(v.recoil, 0, 12, dt);
    v.barrelPivot.position.z = v.barrelRestZ + v.recoil;

    if (v.flashTimer > 0) {
      v.flashTimer -= dt;
      if (v.flashTimer <= 0) v.muzzleFlash.visible = false;
    }

    if (v.hitFlashTimer > 0) {
      v.hitFlashTimer -= dt;
      v.baseMats.forEach((bm) => bm.mat.emissive.setHex(0xffffff));
    } else {
      v.baseMats.forEach((bm) => bm.mat.emissive.copy(bm.emissive));
    }

    v.hpBar.group.quaternion.copy(this.camera.quaternion);
  }

  private constrainToStructures(t: { x: number; z: number; radius: number }): void {
    t.x = THREE.MathUtils.clamp(t.x, -WORLD_CONFIG.playableHalfX + 3, WORLD_CONFIG.playableHalfX - 3);
    t.z = THREE.MathUtils.clamp(t.z, WORLD_CONFIG.enemyCastleGateZ + 3, WORLD_CONFIG.allyCastleGateZ - 3);

    [
      ...this.getAllyOutposts(),
      ...this.getEnemyOutposts(),
      ...this.getAllyFactories(),
      ...this.getEnemyFactories(),
    ].forEach((s) => {
      if (s.destroyed) return;
      const dx = t.x - s.x;
      const dz = t.z - s.z;
      const d = Math.hypot(dx, dz);
      const minD = s.radius + t.radius + 0.8;
      if (d > 0.01 && d < minD) {
        t.x = s.x + (dx / d) * minD;
        t.z = s.z + (dz / d) * minD;
      }
    });
  }

  private findNearestHostile(x: number, z: number, maxDist: number): EnemyTank | null {
    let best: EnemyTank | null = null;
    let bestD = maxDist;
    const list = [...this.enemies, ...this.enemyDefenders];
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e.alive) continue;
      const d = Math.hypot(e.x - x, e.z - z);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  private findNearestLivingEnemyStructure(x: number, z: number, maxDist: number): StructureState | null {
    let best: StructureState | null = null;
    let bestD = maxDist;
    [...this.getEnemyOutposts(), ...this.getEnemyFactories(), this.enemyCastle].forEach((s) => {
      if (s.destroyed) return;
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    });
    return best;
  }

  private findNearestFriendly(x: number, z: number, maxDist: number): AlliedTank | null {
    let best: AlliedTank | null = null;
    let bestD = maxDist;
    const list = this.getFriendlyTanks();
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (!f.alive) continue;
      const d = Math.hypot(f.x - x, f.z - z);
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
    return best;
  }

  private findNearestInfantry(
    x: number,
    z: number,
    team: Team,
    maxDist: number
  ): InfantrySquad | null {
    let best: InfantrySquad | null = null;
    let bestD = maxDist;
    for (let i = 0; i < this.infantrySquads.length; i++) {
      const sq = this.infantrySquads[i];
      if (!sq.alive || sq.team !== team) continue;
      const d = Math.hypot(sq.x - x, sq.z - z);
      if (d < bestD) {
        bestD = d;
        best = sq;
      }
    }
    return best;
  }

  private animateAmbientProps(dt: number): void {
    this.elapsed += dt;
    const waveFlag = (mesh: THREE.Mesh, seed: number) => {
      mesh.rotation.y = Math.sin(this.elapsed * 2.8 + seed) * 0.22;
    };
    this.allyCastleVis.banners.forEach((b, i) => waveFlag(b, i * 1.3));
    this.enemyCastleVis.banners.forEach((b, i) => waveFlag(b, i * 1.3 + 2));
    waveFlag(this.allyWestVis.banner, 3.1);
    waveFlag(this.allyEastVis.banner, 4.2);
    waveFlag(this.allyWestRearVis.banner, 2.4);
    waveFlag(this.allyEastRearVis.banner, 3.8);
    waveFlag(this.enemyWestVis.banner, 5.1);
    waveFlag(this.enemyEastVis.banner, 6.2);
    waveFlag(this.enemyWestRearVis.banner, 4.7);
    waveFlag(this.enemyEastRearVis.banner, 5.9);

    // Animate living factory gantry cranes & rotating radar dishes
    [
      { s: this.allyFactoryWest, v: this.allyFactoryWestVis, phase: 0 },
      { s: this.allyFactoryEast, v: this.allyFactoryEastVis, phase: 2.1 },
      { s: this.enemyFactoryWest, v: this.enemyFactoryWestVis, phase: 1.0 },
      { s: this.enemyFactoryEast, v: this.enemyFactoryEastVis, phase: 3.1 },
    ].forEach(({ s, v, phase }) => {
      if (s.destroyed) return;
      v.craneBridge.position.z = -7.2 + Math.sin(this.elapsed * 0.9 + phase) * 2.1;
      v.radarPivot.rotation.y += dt * 1.45;
    });

    // Billboard structure HP bars
    [
      this.allyCastleVis.hpBar,
      this.allyWestVis.hpBar,
      this.allyEastVis.hpBar,
      this.allyWestRearVis.hpBar,
      this.allyEastRearVis.hpBar,
      this.allyFactoryWestVis.hpBar,
      this.allyFactoryEastVis.hpBar,
      this.enemyCastleVis.hpBar,
      this.enemyWestVis.hpBar,
      this.enemyEastVis.hpBar,
      this.enemyWestRearVis.hpBar,
      this.enemyEastRearVis.hpBar,
      this.enemyFactoryWestVis.hpBar,
      this.enemyFactoryEastVis.hpBar,
    ].forEach((b) => b.group.quaternion.copy(this.camera.quaternion));
    this.infantrySquads.forEach((sq) => sq.visual.hpBar.group.quaternion.copy(this.camera.quaternion));
    this.barrages.forEach((b) => {
      if (b.riseProgress < 1) {
        b.riseProgress = Math.min(1, b.riseProgress + dt * 3.6);
        const eased = 1 - Math.pow(1 - b.riseProgress, 3);
        b.visual.bodyGroup.position.y = -2.8 * (1 - eased);
      }
      b.visual.beaconMat.emissiveIntensity = 1.2 + Math.abs(Math.sin(this.elapsed * 5.2)) * 1.4;
      b.visual.hpBar.group.quaternion.copy(this.camera.quaternion);
    });

    if (this.playerTank.visual.groundRing) {
      this.playerTank.visual.groundRing.scale.setScalar(1 + Math.sin(this.elapsed * 3.5) * 0.05);
    }
    if (this.player2Tank?.visual.groundRing) {
      this.player2Tank.visual.groundRing.scale.setScalar(1 + Math.sin(this.elapsed * 3.5 + 1.5) * 0.05);
    }
  }

  private updateCamera(dt: number): void {
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 8, dt);
    const sx = (Math.random() - 0.5) * this.shakeIntensity;
    const sy = (Math.random() - 0.5) * this.shakeIntensity;

    if (this.mode === 'menu') {
      const a = Math.sin(this.elapsed * 0.16) * 0.42;
      _v1.set(Math.sin(a) * 90, 52, 415 - Math.cos(a) * 20);
      _v2.set(0, 2, 190);
      this.camera.position.lerp(_v1, 1 - Math.exp(-3 * dt));
      this.camera.lookAt(_v2);
      this.sunLight.target.position.set(0, 0, 260);
      this.sunLight.position.set(55, 86, 308);
      this.sunLight.target.updateMatrixWorld();
      return;
    }

    const livingFactory = !this.playerTank.alive
      ? this.getAllyFactories().find((f) => !f.destroyed) || null
      : null;
    const fx = this.playerTank.alive
      ? this.playerTank.x
      : this.playerTank.lastDeathPos?.x ?? livingFactory?.x ?? 0;
    const fz = this.playerTank.alive
      ? this.playerTank.z
      : this.playerTank.lastDeathPos?.z ?? (livingFactory ? livingFactory.z - 19.0 : 240);

    const tx = fx + Math.sin(this.cameraYaw) * this.cameraDistance + sx;
    const ty = this.cameraPitchHeight + sy;
    const tz = fz + Math.cos(this.cameraYaw) * this.cameraDistance;

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, tx, 5.5, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, ty, 5.5, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, tz, 5.5, dt);
    _v2.set(fx, 1.0, fz - 2.5);
    this.camera.lookAt(_v2);

    this.sunLight.target.position.set(fx, 0, fz);
    this.sunLight.position.set(fx + 55, 86, fz + 48);
    this.sunLight.target.updateMatrixWorld();

    if (this.player2Tank && this.playerMode === 'coop2p') {
      const f2 = !this.player2Tank.alive
        ? this.getAllyFactories().find((f) => !f.destroyed) || null
        : null;
      const fx2 = this.player2Tank.alive
        ? this.player2Tank.x
        : this.player2Tank.lastDeathPos?.x ?? f2?.x ?? 10;
      const fz2 = this.player2Tank.alive
        ? this.player2Tank.z
        : this.player2Tank.lastDeathPos?.z ?? (f2 ? f2.z - 19.0 : 240);
      const tx2 = fx2 + sx;
      const ty2 = this.cameraPitchHeight + sy;
      const tz2 = fz2 + this.cameraDistance;
      this.camera2.position.x = THREE.MathUtils.damp(this.camera2.position.x, tx2, 5.5, dt);
      this.camera2.position.y = THREE.MathUtils.damp(this.camera2.position.y, ty2, 5.5, dt);
      this.camera2.position.z = THREE.MathUtils.damp(this.camera2.position.z, tz2, 5.5, dt);
      _v2.set(fx2, 1.0, fz2 - 2.5);
      this.camera2.lookAt(_v2);
    }
  }

  private stepSimulation(dt: number): void {
    this.animateAmbientProps(dt);

    if (this.mode === 'menu') {
      this.updateTankVisual(this.playerTank, dt);
      this.allies.forEach((a) => this.updateTankVisual(a, dt));
      this.enemyDefenders.forEach((d) => this.updateTankVisual(d, dt));
      this.updateCamera(dt);
      return;
    }

    // Freeze combat while paused or while deploying tanks on the Tactical Map [F]
    if (this.mode !== 'playing' || this.mapOpen) {
      this.updateTankVisual(this.playerTank, dt);
      if (this.player2Tank) this.updateTankVisual(this.player2Tank, dt);
      this.allies.forEach((a) => this.updateTankVisual(a, dt));
      this.updateCamera(dt);
      return;
    }

    this.barrageCooldown = Math.max(0, this.barrageCooldown - dt);
    this.p2BarrageCooldown = Math.max(0, this.p2BarrageCooldown - dt);
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.banner = null;
        this.emitHud();
      }
    }

    // Continuous escalating wave spawns from Enemy Base until enemy castle is destroyed
    if (!this.enemyCastle.destroyed) {
      if (this.waveCountdown > 0) {
        this.waveCountdown -= dt;
        if (this.waveCountdown <= 0) {
          this.wave++;
          this.waveSpawnedCount = 0;
          this.waveTargetCount = 6 + this.wave * 2;
          this.waveSpawnTimer = 1.2;
          this.sound.playWaveHorn();
          this.showBanner(`Vague ennemie ${this.wave}`, 'Renforts blindés en approche du nord', 'warning', 3.4);
        }
      } else if (this.waveSpawnedCount < this.waveTargetCount) {
        this.waveSpawnTimer -= dt;
        if (this.waveSpawnTimer <= 0) {
          const lane: 'west' | 'east' = this.waveSpawnedCount % 2 === 0 ? 'west' : 'east';
          let kind: EnemyTankKind = 'light';
          if (this.wave >= 2 && this.waveSpawnedCount % 3 === 1) kind = 'medium';
          if (this.wave >= 3 && this.waveSpawnedCount % 5 === 4) kind = 'siege';
          this.spawnEnemyWaveTank(kind, lane);
          this.waveSpawnedCount++;
          this.waveSpawnTimer = Math.max(2.2, 4.4 - this.wave * 0.25);
        }
      } else if (this.enemies.length === 0) {
        this.waveCountdown = 6.5;
        this.gold += 45;
      }
    }

    this.updatePlayer(dt);
    this.updatePlayer2(dt);
    this.updateAllies(dt);
    this.updateEnemyList(this.enemies, dt);
    this.updateEnemyList(this.enemyDefenders, dt);
    this.updateInfantrySquads(dt);
    this.updateTurretGroup(dt);
    this.updateShells(dt);
    this.updateParticlesAndRings(dt);
    this.updateCamera(dt);

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.1) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }
  }

  private emitHud(): void {
    const repairTarget = this.getNearestDamagedAllyStructure();
    const reloadRatio = this.playerTank
      ? Math.max(0, Math.min(1, 1 - this.playerTank.fireTimer / this.playerTank.reloadTime))
      : 1;

    const mapStruct = (s: StructureState, shielded = false) => ({
      id: s.id,
      team: s.team,
      label: s.label,
      x: s.x,
      z: s.z,
      hp: Math.round(s.hp),
      maxHp: s.maxHp,
      destroyed: s.destroyed,
      shielded,
    });

    const allyShield = this.getAllyOutposts().some((o) => !o.destroyed);
    const enemyShield = this.getEnemyOutposts().some((o) => !o.destroyed);

    const enemyUnits = [
      ...this.enemies.filter((e) => e.alive).map((e) => ({ id: e.id, x: e.x, z: e.z, kind: e.kind })),
      ...this.enemyDefenders
        .filter((d) => d.alive)
        .map((d) => ({ id: d.id, x: d.x, z: d.z, kind: 'defender' as const })),
    ];

    this.onHudUpdate({
      mode: this.mode,
      playerMode: this.playerMode,
      phase: this.phase,
      enemyPhase: this.enemyPhase,
      order: this.order,
      mapOpen: this.mapOpen,
      wave: this.wave,
      maxWaves: WORLD_CONFIG.maxWaves,
      waveCountdown: Math.max(0, this.waveCountdown),
      enemiesRemaining: enemyUnits.length,
      enemiesKilled: this.enemiesKilled,
      gold: this.gold,
      score: this.score,
      bestScore: this.bestScore,
      playerX: this.playerTank?.x ?? 0,
      playerZ: this.playerTank?.z ?? 240,
      playerHp: Math.round(this.playerTank?.hp ?? 0),
      playerMaxHp: Math.round(this.playerTank?.maxHp ?? 380),
      playerAlive: this.playerTank?.alive ?? false,
      respawnTimer: Math.max(0, this.respawnTimer),
      player2X: this.player2Tank?.x ?? 10,
      player2Z: this.player2Tank?.z ?? 240,
      player2Hp: Math.round(this.player2Tank?.hp ?? 0),
      player2MaxHp: Math.round(this.player2Tank?.maxHp ?? 440),
      player2Alive: this.player2Tank?.alive ?? false,
      p2RespawnTimer: Math.max(0, this.respawnTimer2),
      p2BarrageCooldown: this.p2BarrageCooldown,
      reloadRatio,
      barrageCooldown: this.barrageCooldown,
      barrageMaxCooldown: WORLD_CONFIG.barrageCooldown,
      repairCost: WORLD_CONFIG.repairCost,
      recruitCost: WORLD_CONFIG.recruitCost,
      canRepair: Boolean(repairTarget && this.gold >= WORLD_CONFIG.repairCost),
      repairTargetLabel: repairTarget ? repairTarget.label : null,
      hasDeadAlly: this.allies.some((a) => !a.alive),
      allyFactoryAliveCount: this.getAllyFactories().filter((f) => !f.destroyed).length,
      enemyFactoryAliveCount: this.getEnemyFactories().filter((f) => !f.destroyed).length,
      allyOutposts: {
        west: mapStruct(this.allyWest),
        east: mapStruct(this.allyEast),
        westRear: mapStruct(this.allyWestRear),
        eastRear: mapStruct(this.allyEastRear),
      },
      allyFactories: {
        west: mapStruct(this.allyFactoryWest),
        east: mapStruct(this.allyFactoryEast),
      },
      allyCastle: mapStruct(this.allyCastle, allyShield),
      enemyOutposts: {
        west: mapStruct(this.enemyWest),
        east: mapStruct(this.enemyEast),
        westRear: mapStruct(this.enemyWestRear),
        eastRear: mapStruct(this.enemyEastRear),
      },
      enemyFactories: {
        west: mapStruct(this.enemyFactoryWest),
        east: mapStruct(this.enemyFactoryEast),
      },
      enemyCastle: mapStruct(this.enemyCastle, enemyShield),
      allies: this.allies.map((a) => ({
        id: a.id,
        role: a.role,
        name: a.name,
        x: a.x,
        z: a.z,
        targetX: a.customTarget?.x ?? null,
        targetZ: a.customTarget?.z ?? null,
        travelRemaining: Number(a.travelRemaining.toFixed(1)),
        isRetreating: a.isRetreating,
        stance: a.stance,
        respawnTimer: Math.max(0, Number(a.respawnTimer.toFixed(1))),
        hp: Math.round(a.hp),
        maxHp: a.maxHp,
        alive: a.alive,
      })),
      infantryUnits: this.infantrySquads.map((sq) => ({
        id: sq.id,
        team: sq.team,
        group: sq.group,
        name: sq.name,
        skill: sq.skill,
        x: sq.x,
        z: sq.z,
        targetX: sq.customTarget?.x ?? null,
        targetZ: sq.customTarget?.z ?? null,
        travelRemaining: Number(sq.travelRemaining.toFixed(1)),
        isRetreating: sq.isRetreating,
        respawnTimer: Math.max(0, Number(sq.respawnTimer.toFixed(1))),
        alive: sq.alive,
        hp: Math.round(sq.hp),
        maxHp: sq.maxHp,
      })),
      enemyUnits,
      barrages: this.barrages.map((b) => ({
        id: b.id,
        x: b.x,
        z: b.z,
        angle: b.angle,
        width: b.width,
        hp: Math.round(b.hp),
        maxHp: b.maxHp,
      })),
      banner: this.banner,
      muted: this.sound.isMuted(),
      contextLost: this.contextLost,
      webglUnavailable: this.webglUnavailable,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) this.afterDraw(() => this.tick());
    else this.frameId = requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (!this.contextLost) {
      this.stepSimulation(dt);
      const isSplit = this.playerMode === 'coop2p' && this.mode !== 'menu';
      if (isSplit) {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        const halfW = Math.max(1, Math.floor(w / 2));
        this.renderer.setScissorTest(true);

        this.renderer.setViewport(0, 0, halfW, h);
        this.renderer.setScissor(0, 0, halfW, h);
        this.camera.aspect = halfW / h;
        this.camera.updateProjectionMatrix();
        this.renderer.render(this.scene, this.camera);

        this.renderer.setViewport(halfW, 0, w - halfW, h);
        this.renderer.setScissor(halfW, 0, w - halfW, h);
        this.camera2.aspect = Math.max(1, w - halfW) / h;
        this.camera2.updateProjectionMatrix();
        this.renderer.render(this.scene, this.camera2);

        this.renderer.setScissorTest(false);
      } else {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, w, h);
        this.renderer.render(this.scene, this.camera);
      }
    }

    this.scheduleNextFrame();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    if (this.renderer) {
      const c = this.renderer.domElement;
      c.removeEventListener('pointermove', this.onPointerMoveBound);
      c.removeEventListener('pointerdown', this.onPointerDownBound);
      c.removeEventListener('wheel', this.onWheelBound);
      c.removeEventListener('contextmenu', this.onContextMenuBound);
      c.removeEventListener('webglcontextlost', this.onContextLostBound);
      c.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
      this.clearDynamicEntities();
      this.terrainCleanup?.();
      this.mats?.dispose();
      this.shellAllyGeo?.dispose();
      this.shellEnemyGeo?.dispose();
      this.shellAllyMat?.dispose();
      this.shellEnemyMat?.dispose();
      this.shellArtMat?.dispose();
      this.particleGeo?.dispose();
      this.ringGeo?.dispose();
      this.markerGeo?.dispose();
      this.renderer.dispose();
      if (c.parentElement === this.container) this.container.removeChild(c);
    }
  }
}
