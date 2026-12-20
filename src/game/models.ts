import * as THREE from 'three';
import { MaterialLibrary } from './textures';
import { EnemyTankKind, TankRole, Team } from './types';

export interface HealthBar3D {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  setRatio: (ratio: number) => void;
}

export interface TankVisual {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  turretPivot: THREE.Group;
  barrelPivot: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  hpBar: HealthBar3D;
  baseMats: Array<{ mat: THREE.MeshStandardMaterial; color: THREE.Color; emissive: THREE.Color }>;
  wheels: THREE.Object3D[];
  antenna?: THREE.Mesh;
  barrelRestZ: number;
  recoil: number;
  flashTimer: number;
  hitFlashTimer: number;
  trackBobPhase: number;
  groundRing?: THREE.Mesh;
}

export interface OutpostVisual {
  root: THREE.Group;
  aliveGroup: THREE.Group;
  rubbleGroup: THREE.Group;
  turretPivot: THREE.Group;
  barrelPivot: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  banner: THREE.Mesh;
  beaconMat: THREE.MeshStandardMaterial;
  hpBar: HealthBar3D;
  flashTimer: number;
  recoil: number;
}

export interface CastleVisual {
  root: THREE.Group;
  turretLeft: THREE.Group;
  turretRight: THREE.Group;
  banners: THREE.Mesh[];
  fireLights: THREE.PointLight[];
  hpBar: HealthBar3D;
  gateMesh: THREE.Mesh;
  shieldDome?: THREE.Mesh;
}

export interface FactoryVisual {
  root: THREE.Group;
  aliveGroup: THREE.Group;
  rubbleGroup: THREE.Group;
  craneBridge: THREE.Group;
  radarPivot: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  hpBar: HealthBar3D;
}

export interface BarrageVisual {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  hpBar: HealthBar3D;
}

export function createHealthBar3D(width: number, height: number, yOffset: number, fillColor: number): HealthBar3D {
  const group = new THREE.Group();
  group.position.set(0, yOffset, 0);

  const bgGeo = new THREE.PlaneGeometry(width + 0.16, height + 0.16);
  const bgMat = new THREE.MeshBasicMaterial({
    color: 0x090e16,
    transparent: true,
    opacity: 0.86,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  group.add(bgMesh);

  const fillGeo = new THREE.PlaneGeometry(width, height);
  fillGeo.translate(width / 2, 0, 0);
  const fillMat = new THREE.MeshBasicMaterial({
    color: fillColor,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  const fillMesh = new THREE.Mesh(fillGeo, fillMat);
  fillMesh.position.set(-width / 2, 0, 0.02);
  group.add(fillMesh);

  return {
    group,
    fillMesh,
    fillMat,
    setRatio: (ratio: number) => {
      const clamped = Math.max(0.001, Math.min(1, ratio));
      fillMesh.scale.x = clamped;
      fillMesh.visible = ratio > 0;
    },
  };
}

function addContactShadow(parent: THREE.Group, mats: MaterialLibrary, rx: number, rz: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(rx * 2, rz * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    map: mats.contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.68,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.05;
  parent.add(mesh);
  return mesh;
}

function createFlagMesh(mat: THREE.Material, width: number, height: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(width, height, 6, 2);
  geo.translate(width / 2, 0, 0);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/**
 * Shared extruded sloped MBT hull silhouette (facing -Z in local space).
 */
function createSlopedHullGeometry(width: number, height: number, length: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hl = length * 0.5;
  // Side profile in X-Y (we'll rotate so X maps to Z)
  shape.moveTo(-hl * 0.88, 0); // front lower glacis bottom
  shape.lineTo(hl * 0.9, 0); // rear lower edge
  shape.lineTo(hl * 0.98, height * 0.68); // rear slope
  shape.lineTo(hl * 0.72, height); // rear deck corner
  shape.lineTo(-hl * 0.42, height); // front roof corner
  shape.lineTo(-hl * 1.04, height * 0.42); // sharp sloped front glacis
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  // Center along extrusion Z then rotate so profile X (front = -hl) faces -Z!
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shared extruded angular composite turret silhouette (facing -Z).
 */
function createAngularTurretGeometry(width: number, height: number, length: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  const hl = length * 0.5;
  // Top-down composite wedge turret silhouette
  shape.moveTo(-hw * 0.52, -hl * 1.05); // front left cheek
  shape.lineTo(hw * 0.52, -hl * 1.05); // front right cheek
  shape.lineTo(hw, -hl * 0.25); // widest left-right cheek angle
  shape.lineTo(hw * 0.92, hl * 0.58); // mid flank
  shape.lineTo(hw * 0.66, hl * 1.05); // rear bustle right
  shape.lineTo(-hw * 0.66, hl * 1.05); // rear bustle left
  shape.lineTo(-hw * 0.92, hl * 0.58);
  shape.lineTo(-hw, -hl * 0.25);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  // Extrude is along +Z -> rotateX(-90°) so extrusion becomes +Y and profile Y maps to -Z (wait: check front!)
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height, 0);
  geo.computeVertexNormals();
  return geo;
}

export function createCastleModel(mats: MaterialLibrary, team: Team): CastleVisual {
  const root = new THREE.Group();
  const isEnemy = team === 'enemy';
  addContactShadow(root, mats, 16.5, 11.5);

  const stoneMat = isEnemy ? mats.rubbleMat : mats.castleStoneMat;
  const trimMat = isEnemy ? mats.ironMat : mats.darkStoneMat;
  const roofMat = isEnemy
    ? new THREE.MeshStandardMaterial({ color: 0x451a1d, roughness: 0.52, metalness: 0.35 })
    : mats.slateRoofMat;
  const teamPlateMat = isEnemy
    ? new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.48, metalness: 0.42 })
    : mats.royalBlueMat;
  const accentMat = isEnemy ? mats.ironMat : mats.goldMat;
  const bannerMat = isEnemy ? mats.enemyBannerMat : mats.royalBannerMat;
  const fireHex = isEnemy ? 0xff451a : 0xffa63d;

  const banners: THREE.Mesh[] = [];
  const fireLights: THREE.PointLight[] = [];

  // Stepped monumental foundation
  const base = new THREE.Mesh(new THREE.BoxGeometry(27, 1.8, 16.5), trimMat);
  base.position.set(0, 0.9, 0);
  base.receiveShadow = true;
  base.castShadow = true;
  root.add(base);

  // Flanking curtain walls
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(8.8, 6.2, 10.6), stoneMat);
  leftWall.position.set(-8.6, 4.4, 0.4);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  root.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(8.8, 6.2, 10.6), stoneMat);
  rightWall.position.set(8.6, 4.4, 0.4);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  root.add(rightWall);

  // Gatehouse upper bridge
  const gateTop = new THREE.Mesh(new THREE.BoxGeometry(9.2, 3.4, 9.8), stoneMat);
  gateTop.position.set(0, 6.1, 0.2);
  gateTop.castShadow = true;
  gateTop.receiveShadow = true;
  root.add(gateTop);

  // Reinforced armored portcullis blast gate
  const gateMesh = new THREE.Mesh(new THREE.BoxGeometry(6.8, 4.7, 0.65), mats.ironMat);
  gateMesh.position.set(0, 3.1, -4.6);
  gateMesh.castShadow = true;
  gateMesh.receiveShadow = true;
  root.add(gateMesh);

  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.5, 0.9), accentMat);
    rib.position.set(i * 1.32, 3.1, -4.65);
    root.add(rib);
  }

  // Towering central Keep
  const keep = new THREE.Mesh(new THREE.BoxGeometry(12.8, 11.4, 8.6), stoneMat);
  keep.position.set(0, 7.2, 3.9);
  keep.castShadow = true;
  keep.receiveShadow = true;
  root.add(keep);

  const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(9.9, 6.2, 4), roofMat);
  keepRoof.position.set(0, 15.8, 3.9);
  keepRoof.rotation.y = Math.PI / 4;
  keepRoof.scale.set(1.06, 1, 0.76);
  keepRoof.castShadow = true;
  root.add(keepRoof);

  // Keep finial + banner
  const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 3.6, 8), accentMat);
  finial.position.set(0, 19.6, 3.9);
  root.add(finial);
  const keepFlag = createFlagMesh(bannerMat, 4.2, 1.9);
  keepFlag.position.set(0.12, 20.1, 3.9);
  root.add(keepFlag);
  banners.push(keepFlag);

  // 4 Cylindrical corner fortress towers
  const towerPositions: Array<[number, number, number]> = [
    [-12.8, -4.2, 8.8],
    [12.8, -4.2, 8.8],
    [-12.8, 5.4, 11.0],
    [12.8, 5.4, 11.0],
  ];
  towerPositions.forEach(([tx, tz, th], idx) => {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.25, th, 12), stoneMat);
    cyl.position.set(tx, th / 2 + 0.7, tz);
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    root.add(cyl);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.0, 1.0, 12), teamPlateMat);
    collar.position.set(tx, th + 0.75, tz);
    collar.castShadow = true;
    root.add(collar);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.65, 4.4, 12), roofMat);
    roof.position.set(tx, th + 3.4, tz);
    roof.castShadow = true;
    root.add(roof);

    if (idx < 2) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 6), accentMat);
      pole.position.set(tx, th + 6.0, tz);
      root.add(pole);
      const flag = createFlagMesh(bannerMat, 2.6, 1.25);
      flag.position.set(tx + 0.1, th + 6.7, tz);
      root.add(flag);
      banners.push(flag);
    }
  });

  // Crenellations
  for (let x = -9.6; x <= 9.6; x += 2.6) {
    if (Math.abs(x) < 1.3) continue;
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.15, 1.1), trimMat);
    merlon.position.set(x, 8.05, -4.4);
    merlon.castShadow = true;
    root.add(merlon);
  }

  // Twin Armored Castle Bastion Cannons
  const turretGeo = createAngularTurretGeometry(3.2, 1.5, 3.4);
  const makeBastionTurret = (x: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 7.6, -2.1);
    const housing = new THREE.Mesh(turretGeo, teamPlateMat);
    housing.castShadow = true;
    pivot.add(housing);
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.72, 0.38, 10), mats.ironMat);
    hatch.position.set(0, 1.68, 0.25);
    pivot.add(hatch);
    [-0.55, 0.55].forEach((bx) => {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 4.8, 10), mats.ironMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(bx, 0.75, -2.7);
      barrel.castShadow = true;
      pivot.add(barrel);
      const brake = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.48, 0.55), accentMat);
      brake.position.set(bx, 0.75, -5.05);
      pivot.add(brake);
    });
    root.add(pivot);
    return pivot;
  };
  const turretLeft = makeBastionTurret(-7.4);
  const turretRight = makeBastionTurret(7.4);

  // Braziers
  const fireMat = new THREE.MeshBasicMaterial({ color: fireHex });
  [-5.2, 5.2].forEach((bx) => {
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.45, 1.7, 8), mats.ironMat);
    bowl.position.set(bx, 2.1, -5.8);
    bowl.castShadow = true;
    root.add(bowl);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.45, 7), fireMat);
    flame.position.set(bx, 3.5, -5.8);
    root.add(flame);

    const pt = new THREE.PointLight(fireHex, 2.4, 20);
    pt.position.set(bx, 3.9, -6.1);
    root.add(pt);
    fireLights.push(pt);
  });

  // Sloped monumental stone buttresses flanking curtain walls
  [-11.8, -5.8, 5.8, 11.8].forEach((bx) => {
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.5, 5.2, 1.8), trimMat);
    buttress.position.set(bx, 2.7, -5.1);
    buttress.rotation.x = 0.14;
    buttress.castShadow = true;
    buttress.receiveShadow = true;
    root.add(buttress);
  });

  // Flanking machicolation corbel ledges on curtain walls
  [-8.6, 8.6].forEach((cx) => {
    const corbel = new THREE.Mesh(new THREE.BoxGeometry(9.3, 0.72, 11.2), trimMat);
    corbel.position.set(cx, 7.25, 0.4);
    corbel.castShadow = true;
    root.add(corbel);
  });

  // Grand stone gatehouse arch & glowing entry lanterns
  [-3.85, 3.85].forEach((gx) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.35, 6.2, 1.65), trimMat);
    pillar.position.set(gx, 3.2, -5.0);
    pillar.castShadow = true;
    root.add(pillar);
  });
  const archLintel = new THREE.Mesh(new THREE.BoxGeometry(9.4, 1.15, 1.9), accentMat);
  archLintel.position.set(0, 5.95, -5.0);
  archLintel.castShadow = true;
  root.add(archLintel);

  // Side armored turret bastion rings + corner pennant finials
  const cornerFinialPositions: Array<[number, number, number]> = [
    [-12.8, 5.4, 11.0],
    [12.8, 5.4, 11.0],
  ];
  cornerFinialPositions.forEach(([tx, tz, th]) => {
    const rearPole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.2, 6), accentMat);
    rearPole.position.set(tx, th + 6.3, tz);
    root.add(rearPole);
    const rFlag = createFlagMesh(bannerMat, 2.8, 1.3);
    rFlag.position.set(tx + 0.1, th + 7.1, tz);
    root.add(rFlag);
    banners.push(rFlag);
  });

  // Keep ridge watch-beacon lantern
  const lanternFrame = new THREE.Mesh(new THREE.BoxGeometry(1.35, 1.35, 1.35), mats.ironMat);
  lanternFrame.position.set(0, 18.6, 3.9);
  root.add(lanternFrame);
  const lanternCore = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 10, 10),
    new THREE.MeshBasicMaterial({ color: isEnemy ? 0xff5a36 : 0xffe082 })
  );
  lanternCore.position.set(0, 18.6, 3.9);
  root.add(lanternCore);

  // Sloped stone courtyard apron extending in front of gate
  const apron = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.28, 5.2), trimMat);
  apron.position.set(0, 0.14, -7.8);
  apron.receiveShadow = true;
  root.add(apron);

  // Hanging vertical war banners down the keep facade
  [-4.4, 4.4].forEach((bx) => {
    const drape = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 5.0), bannerMat);
    drape.position.set(bx, 9.8, -0.58);
    root.add(drape);
    const rod = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.18, 0.18), accentMat);
    rod.position.set(bx, 12.35, -0.58);
    root.add(rod);
  });

  // Glowing keep windows
  const winMat = new THREE.MeshBasicMaterial({ color: isEnemy ? 0xff7043 : 0xffd184 });
  [-3.2, 0, 3.2].forEach((wx) => {
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.9, 0.25), winMat);
    win.position.set(wx, 10.3, -0.45);
    root.add(win);
  });

  // Translucent armored shield dome visible while either outpost of this team is still alive
  const shieldMat = new THREE.MeshBasicMaterial({
    color: isEnemy ? 0xef4444 : 0x38bdf8,
    transparent: true,
    opacity: 0.14,
    wireframe: false,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const shieldDome = new THREE.Mesh(new THREE.SphereGeometry(16.8, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), shieldMat);
  shieldDome.position.set(0, 0, 0.5);
  shieldDome.renderOrder = 3;
  root.add(shieldDome);

  const hpBar = createHealthBar3D(12.5, 0.9, 22.8, isEnemy ? 0xef4444 : 0x3b82f6);
  root.add(hpBar.group);

  return { root, turretLeft, turretRight, banners, fireLights, hpBar, gateMesh, shieldDome };
}

export function createOutpostModel(mats: MaterialLibrary, team: Team): OutpostVisual {
  const root = new THREE.Group();
  const isEnemy = team === 'enemy';
  const aliveGroup = new THREE.Group();
  const rubbleGroup = new THREE.Group();
  rubbleGroup.visible = false;
  root.add(aliveGroup);
  root.add(rubbleGroup);

  addContactShadow(root, mats, 5.9, 5.9);

  const wallMat = isEnemy ? mats.rubbleMat : mats.castleStoneMat;
  const teamMat = isEnemy
    ? new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.44, metalness: 0.42 })
    : mats.royalBlueMat;
  const accentMat = isEnemy ? mats.ironMat : mats.goldMat;
  const bannerMat = isEnemy ? mats.enemyBannerMat : mats.royalBannerMat;
  const beaconColor = isEnemy ? 0xef4444 : 0x38bdf8;

  // Armored octagonal concrete bastion
  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.7, 1.3, 8), mats.darkStoneMat);
  plinth.position.y = 0.65;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  aliveGroup.add(plinth);

  const bunker = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.35, 2.7, 8), wallMat);
  bunker.position.y = 2.5;
  bunker.receiveShadow = true;
  bunker.castShadow = true;
  aliveGroup.add(bunker);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.8, 0.65, 8), teamMat);
  collar.position.y = 3.9;
  collar.castShadow = true;
  aliveGroup.add(collar);

  // Corner sloped buttresses
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 1.5), mats.darkStoneMat);
    buttress.position.set(Math.cos(angle) * 3.95, 1.4, Math.sin(angle) * 3.95);
    buttress.rotation.y = -angle;
    buttress.castShadow = true;
    buttress.receiveShadow = true;
    aliveGroup.add(buttress);
  }

  // Protective sandbag ring around the bunker base
  const sandbagMat = new THREE.MeshStandardMaterial({ color: 0x9b8c6b, roughness: 0.94, metalness: 0.02 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bag = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.72, 0.85), sandbagMat);
    bag.position.set(Math.cos(a) * 5.45, 0.36, Math.sin(a) * 5.45);
    bag.rotation.y = -a + Math.PI / 2;
    bag.castShadow = true;
    bag.receiveShadow = true;
    aliveGroup.add(bag);
  }

  // Radar/rangefinder antenna mast & dish + supply ammo crate cluster
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.2, 6), mats.ironMat);
  mast.position.set(2.55, 5.4, -2.1);
  aliveGroup.add(mast);
  const dish = new THREE.Mesh(
    new THREE.ConeGeometry(0.95, 0.45, 10, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.35, metalness: 0.65, side: THREE.DoubleSide })
  );
  dish.position.set(2.55, 7.0, -2.25);
  dish.rotation.x = Math.PI * 0.62;
  aliveGroup.add(dish);

  const crateMat = new THREE.MeshStandardMaterial({ color: isEnemy ? 0x5f3834 : 0x4b5b3c, roughness: 0.84, metalness: 0.08 });
  [
    [-3.1, -3.5],
    [-2.2, -3.9],
    [3.4, 3.0],
  ].forEach(([cx, cz], idx) => {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.75), crateMat);
    crate.position.set(cx, 0.36, cz);
    crate.rotation.y = idx * 0.45;
    crate.castShadow = true;
    aliveGroup.add(crate);
  });

  // Beacon light
  const beaconMat = new THREE.MeshStandardMaterial({
    color: beaconColor,
    emissive: beaconColor,
    emissiveIntensity: 1.5,
    roughness: 0.25,
    metalness: 0.2,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.55, 10), beaconMat);
  beacon.position.set(2.55, 4.45, 2.55);
  aliveGroup.add(beacon);

  // Pennant flagpole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 5.8, 6), mats.ironMat);
  pole.position.set(-2.6, 6.2, 2.2);
  pole.castShadow = true;
  aliveGroup.add(pole);
  const banner = createFlagMesh(bannerMat, 2.9, 1.45);
  banner.position.set(-2.55, 8.2, 2.2);
  aliveGroup.add(banner);

  // Sculpted angular rotating Twin-Cannon Turret
  const turretPivot = new THREE.Group();
  turretPivot.position.set(0, 4.2, 0);
  aliveGroup.add(turretPivot);

  const tGeo = createAngularTurretGeometry(3.6, 1.48, 3.9);
  const tHull = new THREE.Mesh(tGeo, teamMat);
  tHull.castShadow = true;
  tHull.receiveShadow = true;
  turretPivot.add(tHull);

  const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.12, 0.48, 10), mats.ironMat);
  tTop.position.set(0, 1.65, 0.3);
  tTop.castShadow = true;
  turretPivot.add(tTop);

  const barrelPivot = new THREE.Group();
  barrelPivot.position.set(0, 0.78, -1.75);
  turretPivot.add(barrelPivot);

  const barrelGeo = new THREE.CylinderGeometry(0.2, 0.27, 4.5, 10);
  barrelGeo.rotateX(Math.PI / 2);
  [-0.62, 0.62].forEach((ox) => {
    const b = new THREE.Mesh(barrelGeo, mats.ironMat);
    b.position.set(ox, 0, -1.85);
    b.castShadow = true;
    barrelPivot.add(b);
    const evac = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.85, 10), mats.ironMat);
    evac.rotation.x = Math.PI / 2;
    evac.position.set(ox, 0, -1.65);
    barrelPivot.add(evac);
    const mb = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.5, 0.54), accentMat);
    mb.position.set(ox, 0, -4.05);
    barrelPivot.add(mb);
  });

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, -4.4);
  barrelPivot.add(muzzlePoint);

  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.95, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.9 })
  );
  muzzleFlash.position.set(0, 0, -4.4);
  muzzleFlash.visible = false;
  barrelPivot.add(muzzleFlash);

  // --- RUBBLE: Destroyed charred bunker wreckage ---
  const crBase = new THREE.Mesh(new THREE.CylinderGeometry(5.1, 5.8, 0.85, 8), mats.rubbleMat);
  crBase.position.y = 0.42;
  crBase.receiveShadow = true;
  rubbleGroup.add(crBase);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rad = 1.4 + (i % 3) * 1.2;
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(1.25 + (i % 2) * 0.9, 0.8 + (i % 3) * 0.5, 1.15 + ((i + 1) % 2) * 0.8),
      i % 3 === 0 ? mats.ironMat : mats.rubbleMat
    );
    block.position.set(Math.cos(a) * rad, 0.78 + (i % 3) * 0.2, Math.sin(a) * rad);
    block.rotation.set((i % 3) * 0.28, a, ((i + 1) % 3) * 0.22);
    block.castShadow = true;
    block.receiveShadow = true;
    rubbleGroup.add(block);
  }
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff6b21 });
  for (let i = 0; i < 5; i++) {
    const ember = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.28, 0.85), emberMat);
    ember.position.set((i - 2) * 0.85, 0.92, (i % 2 === 0 ? -1 : 1) * 0.8);
    rubbleGroup.add(ember);
  }

  // Bent destroyed cannon barrel sticking out of rubble
  const deadBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 4.2, 8), mats.ironMat);
  deadBarrel.position.set(0.6, 1.35, -1.1);
  deadBarrel.rotation.set(0.95, 0.4, 0.3);
  deadBarrel.castShadow = true;
  rubbleGroup.add(deadBarrel);

  const hpBar = createHealthBar3D(7.2, 0.68, 9.8, beaconColor);
  root.add(hpBar.group);

  return {
    root,
    aliveGroup,
    rubbleGroup,
    turretPivot,
    barrelPivot,
    muzzlePoint,
    muzzleFlash,
    banner,
    beaconMat,
    hpBar,
    flashTimer: 0,
    recoil: 0,
  };
}

/**
 * Industrial Armored Tank Assembly Factory (destructible spawn hub!).
 * Features concrete staging apron, hazard exit bay pad, open hangar bay showing a tank
 * hull under assembly, animated overhead gantry crane, twin smokestacks, coolant silos,
 * rotating radar beacon, and collapsed steel rubble wreckage state.
 */
export function createFactoryModel(mats: MaterialLibrary, team: Team): FactoryVisual {
  const root = new THREE.Group();
  const isEnemy = team === 'enemy';
  const aliveGroup = new THREE.Group();
  const rubbleGroup = new THREE.Group();
  rubbleGroup.visible = false;
  root.add(aliveGroup);
  root.add(rubbleGroup);

  addContactShadow(root, mats, 9.6, 8.6);

  const wallMat = new THREE.MeshStandardMaterial({
    color: isEnemy ? 0x4b2a2a : 0x3b4958,
    roughness: 0.68,
    metalness: 0.38,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: isEnemy ? 0x2c1a1b : 0x223041,
    roughness: 0.54,
    metalness: 0.52,
  });
  const teamTrimMat = new THREE.MeshStandardMaterial({
    color: isEnemy ? 0xb91c1c : 0x0284c7,
    roughness: 0.42,
    metalness: 0.45,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    color: isEnemy ? 0xf97316 : 0xfbbf24,
    roughness: 0.45,
    metalness: 0.3,
  });
  const concreteMat = mats.darkStoneMat;
  const beaconColor = isEnemy ? 0xef4444 : 0x38bdf8;
  const glowColor = isEnemy ? 0xff7043 : 0x7dd3fc;

  // Concrete reinforced pad & forward exit rollout apron (facing -Z)
  const foundation = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.7, 13.8), concreteMat);
  foundation.position.set(0, 0.35, 0.4);
  foundation.receiveShadow = true;
  foundation.castShadow = true;
  aliveGroup.add(foundation);

  const exitPad = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.14, 5.4), mats.rubbleMat);
  exitPad.position.set(0, 0.08, -9.0);
  exitPad.receiveShadow = true;
  aliveGroup.add(exitPad);

  // Yellow/orange hazard chevrons lining the tank exit lane
  [-3.2, 3.2].forEach((hx) => {
    for (let i = 0; i < 3; i++) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 1.1), hazardMat);
      strip.position.set(hx, 0.09, -7.2 - i * 1.7);
      aliveGroup.add(strip);
    }
  });

  // Main assembly hall flanking walls & rear block (leaving wide open front bay at -Z!)
  const leftBayWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.2, 10.6), wallMat);
  leftBayWall.position.set(-5.2, 3.6, 0.6);
  leftBayWall.castShadow = true;
  leftBayWall.receiveShadow = true;
  aliveGroup.add(leftBayWall);

  const rightBayWall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 6.2, 10.6), wallMat);
  rightBayWall.position.set(5.2, 3.6, 0.6);
  rightBayWall.castShadow = true;
  rightBayWall.receiveShadow = true;
  aliveGroup.add(rightBayWall);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(13.6, 6.4, 2.2), wallMat);
  backWall.position.set(0, 3.7, 5.1);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  aliveGroup.add(backWall);

  // Interior lit bay ceiling + half-built tank hull on rail!
  const bayLightMat = new THREE.MeshBasicMaterial({ color: glowColor });
  const baySign = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.72, 0.3), bayLightMat);
  baySign.position.set(0, 6.1, -4.55);
  aliveGroup.add(baySign);

  const railL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.25, 11.4), mats.ironMat);
  railL.position.set(-1.35, 0.82, -0.5);
  const railR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.25, 11.4), mats.ironMat);
  railR.position.set(1.35, 0.82, -0.5);
  aliveGroup.add(railL, railR);

  // Half-assembled tank hull silhouette inside hangar
  const wipHull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.15, 4.2), teamTrimMat);
  wipHull.position.set(0, 1.45, 0.8);
  wipHull.castShadow = true;
  aliveGroup.add(wipHull);
  const wipTurret = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.85, 2.1), mats.ironMat);
  wipTurret.position.set(0, 2.4, 0.6);
  aliveGroup.add(wipTurret);

  // Industrial sawtooth roof over main hall
  for (let s = 0; s < 3; s++) {
    const rz = -2.8 + s * 3.5;
    const roofBay = new THREE.Mesh(new THREE.BoxGeometry(14.0, 0.8, 3.2), roofMat);
    roofBay.position.set(0, 7.0, rz);
    roofBay.rotation.x = 0.26;
    roofBay.castShadow = true;
    roofBay.receiveShadow = true;
    aliveGroup.add(roofBay);

    const skylight = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.45, 0.16), bayLightMat);
    skylight.position.set(0, 7.22, rz - 1.5);
    aliveGroup.add(skylight);
  }

  // Team accent cornice bands along both side walls
  [-6.85, 6.85].forEach((sx) => {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, 10.4), teamTrimMat);
    band.position.set(sx, 5.2, 0.6);
    aliveGroup.add(band);
  });

  // Animated overhead yellow gantry crane extending out over the exit pad!
  const craneRailL = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 6.2), hazardMat);
  craneRailL.position.set(-4.1, 6.0, -7.2);
  const craneRailR = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 6.2), hazardMat);
  craneRailR.position.set(4.1, 6.0, -7.2);
  aliveGroup.add(craneRailL, craneRailR);

  const craneBridge = new THREE.Group();
  craneBridge.position.set(0, 6.0, -7.2);
  const beam = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.5, 0.6), hazardMat);
  const hoist = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.0), mats.ironMat);
  hoist.position.set(0, -0.5, 0);
  craneBridge.add(beam, hoist);
  aliveGroup.add(craneBridge);

  // Twin tall industrial smokestacks with hazard warning collars
  [-5.2, 5.2].forEach((sx) => {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 8.6, 12), mats.ironMat);
    stack.position.set(sx, 7.9, 4.9);
    stack.castShadow = true;
    aliveGroup.add(stack);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.75, 12), hazardMat);
    ring.position.set(sx, 11.2, 4.9);
    aliveGroup.add(ring);
  });

  // Cylindrical fuel/coolant silos flanking the left wall
  [-8.0, -8.0].forEach((sx, idx) => {
    const sz = idx === 0 ? -1.2 : 2.6;
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 4.2, 12), teamTrimMat);
    silo.position.set(sx, 2.4, sz);
    silo.castShadow = true;
    aliveGroup.add(silo);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.25, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mats.ironMat);
    cap.position.set(sx, 4.5, sz);
    aliveGroup.add(cap);
  });

  // Rotating roof radar & status beacon
  const radarPivot = new THREE.Group();
  radarPivot.position.set(4.8, 7.55, -2.5);
  const rMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.8, 8), mats.ironMat);
  rMast.position.y = 0.9;
  const rDish = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.55, 0.26), teamTrimMat);
  rDish.position.y = 1.9;
  radarPivot.add(rMast, rDish);
  aliveGroup.add(radarPivot);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: beaconColor,
    emissive: beaconColor,
    emissiveIntensity: 1.6,
    roughness: 0.25,
    metalness: 0.2,
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 10), beaconMat);
  beacon.position.set(-4.8, 7.9, -2.5);
  aliveGroup.add(beacon);

  // --- RUBBLE: Destroyed collapsed industrial factory ---
  const crSlab = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.65, 13.8), mats.rubbleMat);
  crSlab.position.set(0, 0.32, 0.4);
  crSlab.receiveShadow = true;
  rubbleGroup.add(crSlab);

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rad = 2.0 + (i % 3) * 2.1;
    const girder = new THREE.Mesh(
      new THREE.BoxGeometry(i % 2 === 0 ? 4.4 : 1.9, 0.9 + (i % 3) * 0.45, 1.4),
      i % 3 === 0 ? mats.ironMat : mats.rubbleMat
    );
    girder.position.set(Math.cos(a) * rad, 0.9 + (i % 3) * 0.35, Math.sin(a) * rad);
    girder.rotation.set((i % 3) * 0.25, a * 0.7, ((i + 1) % 3) * 0.22);
    girder.castShadow = true;
    rubbleGroup.add(girder);
  }
  const deadStack = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 4.2, 10), mats.ironMat);
  deadStack.position.set(-4.5, 1.4, 3.8);
  deadStack.rotation.set(0.6, 0.2, 0.85);
  rubbleGroup.add(deadStack);

  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
  for (let i = 0; i < 7; i++) {
    const ember = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 1.1), emberMat);
    ember.position.set((i - 3) * 1.4, 0.75, (i % 2 === 0 ? -1 : 1) * 1.5);
    rubbleGroup.add(ember);
  }

  const hpBar = createHealthBar3D(9.2, 0.78, 12.6, beaconColor);
  root.add(hpBar.group);

  return {
    root,
    aliveGroup,
    rubbleGroup,
    craneBridge,
    radarPivot,
    beaconMat,
    hpBar,
  };
}

interface TankStyleOptions {
  team: Team;
  role?: TankRole;
  enemyKind?: EnemyTankKind;
}

/**
 * High-detail multi-part armored MBT builder (15+ sculpted sub-components):
 * Extruded sloped glacis hull, angular composite turret, ERA side armor skirts,
 * 5 road wheels + drive sprockets/idlers per track, rear exhaust mufflers,
 * fuel drums, bore evacuator, slotted muzzle brake, coaxial MG, and class kit!
 */
export function createTankModel(mats: MaterialLibrary, opts: TankStyleOptions): TankVisual {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isAlly = opts.team === 'ally';
  const role = opts.role;
  const enemyKind = opts.enemyKind;

  let scale = 1.05;
  let hullW = 2.05;
  let hullH = 0.82;
  let hullL = 3.35;
  let barrelLen = 2.95;
  let barrelRad = 0.145;
  let primaryHex = 0x1d4ed8;
  let secondaryHex = 0x334155;
  let accentHex = 0xeab308;
  let hpColor = 0x3b82f6;
  let twinBarrel = false;
  let hasDozer = false;

  if (isAlly) {
    if (role === 'commander') {
      scale = 1.15;
      hullW = 2.15;
      hullH = 0.86;
      hullL = 3.5;
      primaryHex = 0x1e40af; // Deep royal cobalt
      secondaryHex = 0x475569; // Brushed slate steel
      accentHex = 0xf5b942; // Commander gold trim
      barrelLen = 3.2;
      barrelRad = 0.155;
      hpColor = 0xfbbf24;
    } else if (role === 'heavy') {
      scale = 1.28;
      hullW = 2.48;
      hullH = 0.96;
      hullL = 3.7;
      primaryHex = 0x1d4ed8;
      secondaryHex = 0x334155;
      accentHex = 0xcbd5e1;
      barrelLen = 2.85;
      barrelRad = 0.18;
      twinBarrel = true;
      hasDozer = true;
      hpColor = 0x38bdf8;
    } else if (role === 'sniper') {
      scale = 1.06;
      hullW = 1.92;
      hullH = 0.68;
      hullL = 3.55;
      primaryHex = 0x0f766e; // Armored teal
      secondaryHex = 0x334155;
      accentHex = 0xe2e8f0;
      barrelLen = 4.6;
      barrelRad = 0.115;
      hpColor = 0x2dd4bf;
    } else if (role === 'repair') {
      scale = 1.08;
      hullW = 2.1;
      hullH = 0.85;
      hullL = 3.3;
      primaryHex = 0x15803d; // Support emerald
      secondaryHex = 0x3f4c45;
      accentHex = 0xfacc15;
      barrelLen = 2.1;
      barrelRad = 0.12;
      hpColor = 0x4ade80;
    } else if (role === 'scout') {
      scale = 0.98;
      hullW = 1.82;
      hullH = 0.66;
      hullL = 2.95;
      primaryHex = 0x0284c7;
      secondaryHex = 0x334155;
      accentHex = 0xe0f2fe;
      barrelLen = 2.4;
      barrelRad = 0.095;
      twinBarrel = true;
      hpColor = 0x60a5fa;
    }
  } else {
    hpColor = 0xef4444;
    if (role === 'heavy') {
      scale = 1.24;
      hullW = 2.42;
      hullH = 0.94;
      hullL = 3.6;
      primaryHex = 0x7f1d1d;
      secondaryHex = 0x27272a;
      accentHex = 0xd97706;
      barrelLen = 2.8;
      barrelRad = 0.175;
      twinBarrel = true;
      hasDozer = true;
    } else if (role === 'sniper') {
      scale = 1.04;
      hullW = 1.9;
      hullH = 0.68;
      hullL = 3.5;
      primaryHex = 0x881337;
      secondaryHex = 0x27272a;
      accentHex = 0xf97316;
      barrelLen = 4.4;
      barrelRad = 0.115;
    } else if (enemyKind === 'light' || role === 'scout') {
      scale = 0.96;
      hullW = 1.8;
      hullH = 0.66;
      hullL = 2.85;
      primaryHex = 0xb91c1c;
      secondaryHex = 0x27272a;
      accentHex = 0xf59e0b;
      barrelLen = 2.3;
      barrelRad = 0.11;
    } else if (enemyKind === 'medium' || role === 'repair') {
      scale = 1.12;
      hullW = 2.1;
      hullH = 0.84;
      hullL = 3.35;
      primaryHex = 0x991b1b;
      secondaryHex = 0x18181b;
      accentHex = 0xea580c;
      barrelLen = 3.0;
      barrelRad = 0.145;
    } else {
      // Dreadnought Siege Tank
      scale = 1.46;
      hullW = 2.6;
      hullH = 1.06;
      hullL = 3.95;
      primaryHex = 0x3f1215;
      secondaryHex = 0x18181b;
      accentHex = 0xdc2626;
      barrelLen = 3.65;
      barrelRad = 0.195;
      twinBarrel = true;
      hasDozer = true;
    }
  }

  root.scale.setScalar(scale);

  // Calibrated PBR material contrast (varied roughness & metalness)
  const armorMat = new THREE.MeshStandardMaterial({
    color: primaryHex,
    roughness: 0.44,
    metalness: 0.36,
  });
  const hullSteelMat = new THREE.MeshStandardMaterial({
    color: secondaryHex,
    roughness: 0.56,
    metalness: 0.62,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.28,
    metalness: 0.82,
  });
  const trackMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f24,
    roughness: 0.9,
    metalness: 0.22,
  });
  const gunMat = new THREE.MeshStandardMaterial({
    color: 0x2c333c,
    roughness: 0.3,
    metalness: 0.88,
  });

  const baseMats = [armorMat, accentMat].map((mat) => ({
    mat,
    color: mat.color.clone(),
    emissive: mat.emissive.clone(),
  }));

  addContactShadow(root, mats, hullW * 0.88, hullL * 0.72);

  // Commander golden ring on ground so player is unmistakably clear!
  let groundRing: THREE.Mesh | undefined;
  if (role === 'commander' && isAlly) {
    const ringGeo = new THREE.RingGeometry(hullW * 0.95, hullW * 1.15, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    groundRing = new THREE.Mesh(ringGeo, ringMat);
    groundRing.position.y = 0.08;
    root.add(groundRing);
  }

  // --- TRACK PODS, 5 ROAD WHEELS, SPROCKETS & ERA SKIRTS ---
  const wheels: THREE.Object3D[] = [];
  const treadW = 0.5;
  const treadH = 0.64;
  const treadL = hullL * 1.02;

  const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, treadW + 0.08, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.11, 0.11, treadW + 0.13, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const sprocketGeo = new THREE.CylinderGeometry(0.28, 0.28, treadW + 0.09, 8);
  sprocketGeo.rotateZ(Math.PI / 2);

  [-1, 1].forEach((side) => {
    const tx = side * (hullW * 0.5 + treadW * 0.24);

    // Armored track housing (upper belt run)
    const upperBelt = new THREE.Mesh(new THREE.BoxGeometry(treadW, 0.22, treadL * 0.92), trackMat);
    upperBelt.position.set(tx, treadH - 0.08, 0);
    upperBelt.castShadow = true;
    upperBelt.receiveShadow = true;
    bodyGroup.add(upperBelt);

    const lowerBelt = new THREE.Mesh(new THREE.BoxGeometry(treadW, 0.14, treadL * 0.8), trackMat);
    lowerBelt.position.set(tx, 0.09, 0);
    bodyGroup.add(lowerBelt);

    // Sloped fender mudguards over tracks
    const fender = new THREE.Mesh(new THREE.BoxGeometry(treadW + 0.18, 0.1, treadL * 1.03), hullSteelMat);
    fender.position.set(tx, treadH + 0.06, 0);
    fender.castShadow = true;
    bodyGroup.add(fender);

    // Segmented ERA reactive armor skirt blocks along side!
    const skirtCount = 5;
    const segLen = (treadL * 0.84) / skirtCount;
    for (let s = 0; s < skirtCount; s++) {
      const sz = -treadL * 0.36 + (s + 0.5) * segLen;
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(0.13, 0.36, segLen - 0.08),
        s === 0 ? accentMat : armorMat
      );
      block.position.set(tx + side * (treadW * 0.52), treadH * 0.72, sz);
      block.castShadow = true;
      bodyGroup.add(block);
    }

    // 5 Road wheels + hubcaps
    for (let w = 0; w < 5; w++) {
      const wz = -treadL * 0.32 + (w / 4) * treadL * 0.64;
      const wg = new THREE.Group();
      wg.position.set(tx, 0.24, wz);
      const wheel = new THREE.Mesh(wheelGeo, trackMat);
      const hub = new THREE.Mesh(hubGeo, gunMat);
      wg.add(wheel, hub);
      bodyGroup.add(wg);
      wheels.push(wg);
    }

    // Elevated front drive idler & rear drive sprocket
    [-1, 1].forEach((end) => {
      const sg = new THREE.Group();
      sg.position.set(tx, 0.42, end * treadL * 0.45);
      sg.add(new THREE.Mesh(sprocketGeo, gunMat));
      bodyGroup.add(sg);
      wheels.push(sg);
    });
  });

  // --- SCULPTED EXTRUDED SLOPED HULL ---
  const hullGeo = createSlopedHullGeometry(hullW - 0.06, hullH, hullL);
  const hull = new THREE.Mesh(hullGeo, armorMat);
  hull.position.set(0, treadH * 0.64, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // Armored front driver optic + headlights + tow hooks + glacis ERA bricks
  const lampMat = new THREE.MeshBasicMaterial({ color: isAlly ? 0xfff3c4 : 0xff5252 });
  [-hullW * 0.36, hullW * 0.36].forEach((lx) => {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.14), lampMat);
    lamp.position.set(lx, treadH * 0.88 + hullH * 0.2, -hullL * 0.48);
    bodyGroup.add(lamp);

    // Front steel tow hooks
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 0.28), gunMat);
    hook.position.set(lx * 0.78, treadH * 0.54, -hullL * 0.52);
    bodyGroup.add(hook);

    // Subtle red rear tail lights
    const tail = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.12, 0.1),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    tail.position.set(lx, treadH * 0.78 + hullH * 0.35, hullL * 0.49);
    bodyGroup.add(tail);
  });
  const driverVisor = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.14, 0.18),
    new THREE.MeshBasicMaterial({ color: isAlly ? 0x7dd3fc : 0xfb923c })
  );
  driverVisor.position.set(0, treadH * 0.66 + hullH * 0.9, -hullL * 0.27);
  bodyGroup.add(driverVisor);

  // Sloped ERA reactive armor blocks across the front glacis plate
  for (let i = -2; i <= 2; i++) {
    const tile = new THREE.Mesh(
      new THREE.BoxGeometry(hullW * 0.165, 0.11, 0.36),
      i === 0 && role === 'commander' ? accentMat : armorMat
    );
    tile.position.set(i * hullW * 0.185, treadH * 0.72 + hullH * 0.56, -hullL * 0.39);
    tile.rotation.x = 0.54;
    tile.castShadow = true;
    bodyGroup.add(tile);
  }

  // Heavy front dozer blade plow (Heavy & Siege classes)
  if (hasDozer) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(hullW + treadW * 1.4, 0.56, 0.32), hullSteelMat);
    blade.position.set(0, 0.36, -hullL * 0.58 - 0.16);
    blade.rotation.x = 0.28;
    blade.castShadow = true;
    bodyGroup.add(blade);
    const bladeEdge = new THREE.Mesh(new THREE.BoxGeometry(hullW + treadW * 1.44, 0.12, 0.16), accentMat);
    bladeEdge.position.set(0, 0.12, -hullL * 0.64 - 0.16);
    bodyGroup.add(bladeEdge);
  }

  // Rear engine deck louvers + twin exhaust shrouds + twin cylindrical fuel drums
  const deckY = treadH * 0.64 + hullH + 0.06;
  const grille = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.68, 0.12, 0.72), gunMat);
  grille.position.set(0, deckY, hullL * 0.26);
  bodyGroup.add(grille);

  [-0.58, 0.58].forEach((ex) => {
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.64, 10), hullSteelMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.set(ex, deckY + 0.04, hullL * 0.48);
    drum.castShadow = true;
    bodyGroup.add(drum);

    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.58, 8), gunMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ex * 1.25, deckY - 0.1, hullL * 0.46);
    bodyGroup.add(pipe);
  });

  // --- ANGULAR COMPOSITE TURRET ---
  const turretPivot = new THREE.Group();
  const turretY = treadH * 0.64 + hullH - 0.02;
  turretPivot.position.set(0, turretY, -0.05);
  bodyGroup.add(turretPivot);

  const tW = hullW * (enemyKind === 'siege' ? 0.88 : role === 'heavy' ? 0.84 : 0.76);
  const tH = hullH * 0.78;
  const tL = hullL * 0.56;

  const turretGeo = createAngularTurretGeometry(tW, tH, tL);
  const turretMesh = new THREE.Mesh(turretGeo, armorMat);
  turretMesh.castShadow = true;
  turretMesh.receiveShadow = true;
  turretPivot.add(turretMesh);

  // Turret cheek armor accents (gold for commander, amber for enemies)
  [-1, 1].forEach((side) => {
    const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.14, tH * 0.62, tL * 0.48), accentMat);
    cheek.position.set(side * (tW * 0.48), tH * 0.52, -tL * 0.18);
    cheek.rotation.y = side * 0.34;
    turretPivot.add(cheek);
  });

  // Rear bustle stowage rack cage
  const rack = new THREE.Mesh(new THREE.BoxGeometry(tW * 0.74, tH * 0.44, 0.5), hullSteelMat);
  rack.position.set(0, tH * 0.58, tL * 0.62);
  rack.castShadow = true;
  turretPivot.add(rack);

  // Smoke grenade dischargers flanking front cheeks
  [-1, 1].forEach((side) => {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.32, 6), gunMat);
    pod.position.set(side * (tW * 0.52), tH * 0.72, -tL * 0.34);
    pod.rotation.x = -0.5;
    pod.rotation.z = side * -0.4;
    turretPivot.add(pod);
  });

  // Commander cupola hatch & optic periscope
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.39, 0.28, 10), gunMat);
  cupola.position.set(tW * 0.18, tH + 0.14, 0.12);
  cupola.castShadow = true;
  turretPivot.add(cupola);

  const optic = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.22, 0.34),
    new THREE.MeshBasicMaterial({ color: isAlly ? 0x38bdf8 : 0xff5722 })
  );
  optic.position.set(-tW * 0.24, tH + 0.16, -tL * 0.24);
  turretPivot.add(optic);

  // Support Repair Tank crane + green weld beacon
  if (role === 'repair') {
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.26, 0.38, 10),
      new THREE.MeshBasicMaterial({ color: 0x4ade80 })
    );
    beacon.position.set(-tW * 0.28, tH + 0.24, 0.24);
    turretPivot.add(beacon);

    const craneArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, 1.5), accentMat);
    craneArm.position.set(0, tH + 0.45, 0.65);
    craneArm.rotation.x = 0.45;
    turretPivot.add(craneArm);
  }

  // Radio whip antenna(s)
  let antenna: THREE.Mesh | undefined;
  if (role === 'commander' || role === 'sniper' || role === 'scout' || enemyKind === 'siege') {
    antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.035, 1.85, 5), gunMat);
    antenna.position.set(-tW * 0.38, tH + 0.85, tL * 0.36);
    turretPivot.add(antenna);
    if (role === 'commander' && isAlly) {
      const miniFlag = createFlagMesh(mats.royalBannerMat, 0.72, 0.36);
      miniFlag.position.set(-tW * 0.38, tH + 1.55, tL * 0.36);
      turretPivot.add(miniFlag);
    }
  }

  // --- RECOILING GUN MANTLET, BORE EVACUATOR & MUZZLE BRAKE ---
  const barrelPivot = new THREE.Group();
  barrelPivot.position.set(0, tH * 0.56, -tL * 0.48);
  turretPivot.add(barrelPivot);

  const mantlet = new THREE.Mesh(new THREE.BoxGeometry(tW * 0.58, tH * 0.52, 0.52), hullSteelMat);
  mantlet.position.set(0, 0, -0.05);
  mantlet.castShadow = true;
  barrelPivot.add(mantlet);

  if (twinBarrel) {
    [-0.28, 0.28].forEach((ox) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(barrelRad * 0.86, barrelRad, barrelLen, 10), gunMat);
      b.rotation.x = Math.PI / 2;
      b.position.set(ox, 0, -barrelLen * 0.5);
      b.castShadow = true;
      barrelPivot.add(b);
      const evac = new THREE.Mesh(new THREE.CylinderGeometry(barrelRad * 1.48, barrelRad * 1.48, 0.62, 10), gunMat);
      evac.rotation.x = Math.PI / 2;
      evac.position.set(ox, 0, -barrelLen * 0.42);
      barrelPivot.add(evac);
      const mb = new THREE.Mesh(new THREE.BoxGeometry(barrelRad * 2.7, barrelRad * 2.2, 0.38), accentMat);
      mb.position.set(ox, 0, -barrelLen + 0.06);
      barrelPivot.add(mb);
    });
  } else {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(barrelRad * 0.88, barrelRad * 1.15, barrelLen, 10), gunMat);
    b.rotation.x = Math.PI / 2;
    b.position.set(0, 0, -barrelLen * 0.5);
    b.castShadow = true;
    barrelPivot.add(b);

    // Mid-barrel bore evacuator bulge
    const evac = new THREE.Mesh(new THREE.CylinderGeometry(barrelRad * 1.55, barrelRad * 1.55, 0.72, 10), hullSteelMat);
    evac.rotation.x = Math.PI / 2;
    evac.position.set(0, 0, -barrelLen * 0.42);
    barrelPivot.add(evac);

    // Heavy slotted muzzle brake
    const brake = new THREE.Mesh(new THREE.BoxGeometry(barrelRad * 2.9, barrelRad * 2.3, 0.44), accentMat);
    brake.position.set(0, 0, -barrelLen + 0.08);
    barrelPivot.add(brake);

    // Coaxial MG barrel
    const mg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.85, 6), gunMat);
    mg.rotation.x = Math.PI / 2;
    mg.position.set(0.32, 0.05, -0.45);
    barrelPivot.add(mg);
  }

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0, -barrelLen - 0.16);
  barrelPivot.add(muzzlePoint);

  const muzzleFlash = new THREE.Mesh(
    new THREE.SphereGeometry(0.52, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe484, transparent: true, opacity: 0.94 })
  );
  muzzleFlash.position.set(0, 0, -barrelLen - 0.24);
  muzzleFlash.visible = false;
  barrelPivot.add(muzzleFlash);

  const hpBarWidth = enemyKind === 'siege' ? 3.5 : role === 'commander' ? 3.0 : 2.35;
  const hpBar = createHealthBar3D(hpBarWidth, 0.3, turretY + tH + 1.15, hpColor);
  root.add(hpBar.group);

  return {
    root,
    bodyGroup,
    turretPivot,
    barrelPivot,
    muzzlePoint,
    muzzleFlash,
    hpBar,
    baseMats,
    wheels,
    antenna,
    barrelRestZ: barrelPivot.position.z,
    recoil: 0,
    flashTimer: 0,
    hitFlashTimer: 0,
    trackBobPhase: Math.random() * Math.PI * 2,
    groundRing,
  };
}

export interface InfantrySoldierPart {
  group: THREE.Group;
  muzzleFlash: THREE.Mesh;
  baseX: number;
  baseZ: number;
  phaseOffset: number;
}

export interface InfantrySquadVisual {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  soldiers: InfantrySoldierPart[];
  hpBar: HealthBar3D;
  flashTimer: number;
  walkPhase: number;
}

interface SoldierSharedAssets {
  legGeo: THREE.BoxGeometry;
  bootGeo: THREE.BoxGeometry;
  torsoGeo: THREE.BoxGeometry;
  beltGeo: THREE.BoxGeometry;
  vestGeo: THREE.BoxGeometry;
  pauldronGeo: THREE.BoxGeometry;
  armGeo: THREE.BoxGeometry;
  packGeo: THREE.BoxGeometry;
  crossHGeo: THREE.BoxGeometry;
  crossVGeo: THREE.BoxGeometry;
  headGeo: THREE.SphereGeometry;
  helmetGeo: THREE.SphereGeometry;
  visorGeo: THREE.BoxGeometry;
  stripeGeo: THREE.BoxGeometry;
  radioGeo: THREE.CylinderGeometry;
  tubeGeo: THREE.CylinderGeometry;
  tubeTipGeo: THREE.CylinderGeometry;
  sniperRifleGeo: THREE.BoxGeometry;
  scopeGeo: THREE.CylinderGeometry;
  carbineGeo: THREE.BoxGeometry;
  flashATGeo: THREE.SphereGeometry;
  flashStdGeo: THREE.SphereGeometry;
  skinMat: THREE.MeshStandardMaterial;
  gearDarkMat: THREE.MeshStandardMaterial;
  visorMat: THREE.MeshBasicMaterial;
  whitePackMat: THREE.MeshStandardMaterial;
  uniformByTeam: Record<Team, THREE.MeshStandardMaterial>;
  helmetByTeam: Record<Team, THREE.MeshStandardMaterial>;
  crossByTeam: Record<Team, THREE.MeshBasicMaterial>;
  flashByKey: Record<string, THREE.MeshBasicMaterial>;
  armorByKey: Record<string, THREE.MeshStandardMaterial>;
}

let cachedSoldierAssets: SoldierSharedAssets | null = null;

function getSoldierAssets(): SoldierSharedAssets {
  if (cachedSoldierAssets) return cachedSoldierAssets;
  cachedSoldierAssets = {
    legGeo: new THREE.BoxGeometry(0.19, 0.56, 0.21),
    bootGeo: new THREE.BoxGeometry(0.21, 0.16, 0.27),
    torsoGeo: new THREE.BoxGeometry(0.54, 0.64, 0.32),
    beltGeo: new THREE.BoxGeometry(0.56, 0.11, 0.35),
    vestGeo: new THREE.BoxGeometry(0.58, 0.44, 0.36),
    pauldronGeo: new THREE.BoxGeometry(0.2, 0.22, 0.28),
    armGeo: new THREE.BoxGeometry(0.16, 0.18, 0.46),
    packGeo: new THREE.BoxGeometry(0.4, 0.44, 0.22),
    crossHGeo: new THREE.BoxGeometry(0.24, 0.07, 0.04),
    crossVGeo: new THREE.BoxGeometry(0.07, 0.24, 0.04),
    headGeo: new THREE.SphereGeometry(0.2, 7, 7),
    helmetGeo: new THREE.SphereGeometry(0.24, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.64),
    visorGeo: new THREE.BoxGeometry(0.28, 0.08, 0.1),
    stripeGeo: new THREE.BoxGeometry(0.48, 0.06, 0.14),
    radioGeo: new THREE.CylinderGeometry(0.018, 0.024, 0.72, 5),
    tubeGeo: new THREE.CylinderGeometry(0.11, 0.11, 1.45, 7),
    tubeTipGeo: new THREE.CylinderGeometry(0.14, 0.14, 0.16, 7),
    sniperRifleGeo: new THREE.BoxGeometry(0.08, 0.11, 1.52),
    scopeGeo: new THREE.CylinderGeometry(0.055, 0.055, 0.38, 6),
    carbineGeo: new THREE.BoxGeometry(0.09, 0.11, 0.98),
    flashATGeo: new THREE.SphereGeometry(0.28, 5, 5),
    flashStdGeo: new THREE.SphereGeometry(0.18, 5, 5),
    skinMat: new THREE.MeshStandardMaterial({ color: 0xd6b192, roughness: 0.75, metalness: 0.05 }),
    gearDarkMat: new THREE.MeshStandardMaterial({ color: 0x1e2228, roughness: 0.78, metalness: 0.24 }),
    visorMat: new THREE.MeshBasicMaterial({ color: 0x7dd3fc }),
    whitePackMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 }),
    uniformByTeam: {
      ally: new THREE.MeshStandardMaterial({ color: 0x2c4237, roughness: 0.72, metalness: 0.12 }),
      enemy: new THREE.MeshStandardMaterial({ color: 0x3b2a2a, roughness: 0.72, metalness: 0.12 }),
    },
    helmetByTeam: {
      ally: new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.44, metalness: 0.35 }),
      enemy: new THREE.MeshStandardMaterial({ color: 0x451a1d, roughness: 0.44, metalness: 0.35 }),
    },
    crossByTeam: {
      ally: new THREE.MeshBasicMaterial({ color: 0x10b981 }),
      enemy: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    },
    flashByKey: {
      at: new THREE.MeshBasicMaterial({ color: 0xff7b29, transparent: true, opacity: 0.95 }),
      enemy: new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.95 }),
      ally: new THREE.MeshBasicMaterial({ color: 0xffe484, transparent: true, opacity: 0.95 }),
    },
    armorByKey: {},
  };
  return cachedSoldierAssets;
}

export function createInfantrySquadModel(
  mats: MaterialLibrary,
  team: Team,
  skill: 'antitank' | 'sniper' | 'medic' | 'assault' = 'assault'
): InfantrySquadVisual {
  const assets = getSoldierAssets();
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.setScalar(1.38);
  root.add(bodyGroup);
  addContactShadow(root, mats, 1.5, 1.5);

  const isEnemy = team === 'enemy';
  const skillTint = isEnemy
    ? 0xb91c1c
    : skill === 'antitank'
    ? 0xf97316
    : skill === 'sniper'
    ? 0xa855f7
    : skill === 'medic'
    ? 0x10b981
    : 0x0ea5e9;

  const armorKey = `${team}:${skill}`;
  if (!assets.armorByKey[armorKey]) {
    assets.armorByKey[armorKey] = new THREE.MeshStandardMaterial({
      color: skillTint,
      roughness: 0.42,
      metalness: 0.38,
    });
  }
  const uniformMat = assets.uniformByTeam[team];
  const armorMat = assets.armorByKey[armorKey];
  const helmetMat = assets.helmetByTeam[team];
  const gunMat = mats.ironMat;

  const g = new THREE.Group();

  // Legs + combat boots
  [-0.13, 0.13].forEach((lx) => {
    const leg = new THREE.Mesh(assets.legGeo, uniformMat);
    leg.position.set(lx, 0.3, 0);
    g.add(leg);
    const boot = new THREE.Mesh(assets.bootGeo, assets.gearDarkMat);
    boot.position.set(lx, 0.08, -0.03);
    g.add(boot);
  });

  // Torso + utility belt + skill-colored tactical armor vest + shoulder pauldrons
  const torso = new THREE.Mesh(assets.torsoGeo, uniformMat);
  torso.position.set(0, 0.88, 0);
  torso.castShadow = true;
  g.add(torso);

  const belt = new THREE.Mesh(assets.beltGeo, assets.gearDarkMat);
  belt.position.set(0, 0.62, 0);
  g.add(belt);

  const vest = new THREE.Mesh(assets.vestGeo, armorMat);
  vest.position.set(0, 0.92, 0);
  g.add(vest);

  [-0.35, 0.35].forEach((sx) => {
    const pauldron = new THREE.Mesh(assets.pauldronGeo, armorMat);
    pauldron.position.set(sx, 1.07, 0);
    g.add(pauldron);
    const arm = new THREE.Mesh(assets.armGeo, uniformMat);
    arm.position.set(sx * 0.85, 0.96, -0.2);
    g.add(arm);
  });

  // Backpack / medic pack + radio whip for sniper/medic
  const pack = new THREE.Mesh(assets.packGeo, skill === 'medic' ? assets.whitePackMat : uniformMat);
  pack.position.set(0, 0.93, 0.26);
  g.add(pack);
  if (skill === 'medic') {
    const crossMat = assets.crossByTeam[team];
    const cH = new THREE.Mesh(assets.crossHGeo, crossMat);
    cH.position.set(0, 0.93, 0.38);
    const cV = new THREE.Mesh(assets.crossVGeo, crossMat);
    cV.position.set(0, 0.93, 0.38);
    g.add(cH, cV);
  }
  if (skill === 'sniper' || skill === 'medic') {
    const ant = new THREE.Mesh(assets.radioGeo, gunMat);
    ant.position.set(-0.16, 1.48, 0.3);
    g.add(ant);
  }

  // Head + combat helmet + glowing NVG/visor strip + team stripe
  const head = new THREE.Mesh(assets.headGeo, assets.skinMat);
  head.position.set(0, 1.38, 0);
  g.add(head);

  const helmet = new THREE.Mesh(assets.helmetGeo, helmetMat);
  helmet.position.set(0, 1.42, 0);
  g.add(helmet);

  const visor = new THREE.Mesh(assets.visorGeo, assets.visorMat);
  visor.position.set(0, 1.41, -0.18);
  g.add(visor);

  const stripe = new THREE.Mesh(assets.stripeGeo, armorMat);
  stripe.position.set(0, 1.5, 0);
  g.add(stripe);

  // Skill-specific weapon silhouette pointing forward (-Z)
  let muzzleZ = -1.0;
  let muzzleY = 0.99;
  let muzzleX = 0.28;
  if (skill === 'antitank') {
    const tube = new THREE.Mesh(assets.tubeGeo, gunMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0.32, 1.32, -0.35);
    g.add(tube);
    const tip = new THREE.Mesh(assets.tubeTipGeo, armorMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(0.32, 1.32, -1.08);
    g.add(tip);
    muzzleX = 0.32;
    muzzleY = 1.32;
    muzzleZ = -1.2;
  } else if (skill === 'sniper') {
    const rifle = new THREE.Mesh(assets.sniperRifleGeo, gunMat);
    rifle.position.set(0.28, 0.98, -0.72);
    g.add(rifle);
    const scope = new THREE.Mesh(assets.scopeGeo, armorMat);
    scope.rotation.x = Math.PI / 2;
    scope.position.set(0.28, 1.1, -0.36);
    g.add(scope);
    muzzleZ = -1.52;
  } else {
    const rifle = new THREE.Mesh(assets.carbineGeo, gunMat);
    rifle.position.set(0.28, 0.99, -0.48);
    g.add(rifle);
    muzzleZ = -1.02;
  }

  const flashKey = skill === 'antitank' ? 'at' : isEnemy ? 'enemy' : 'ally';
  const muzzleFlash = new THREE.Mesh(
    skill === 'antitank' ? assets.flashATGeo : assets.flashStdGeo,
    assets.flashByKey[flashKey]
  );
  muzzleFlash.position.set(muzzleX, muzzleY, muzzleZ);
  muzzleFlash.visible = false;
  g.add(muzzleFlash);

  bodyGroup.add(g);

  const hpBar = createHealthBar3D(1.4, 0.17, 2.55, skillTint);
  root.add(hpBar.group);

  return {
    root,
    bodyGroup,
    soldiers: [{ group: g, muzzleFlash, baseX: 0, baseZ: 0, phaseOffset: Math.random() * 6.28 }],
    hpBar,
    flashTimer: 0,
    walkPhase: Math.random() * Math.PI * 2,
  };
}

export function createBarrageModel(
  mats: MaterialLibrary,
  width = 18,
  depth = 2.8
): BarrageVisual {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  addContactShadow(bodyGroup, mats, width * 0.56, depth * 1.15);

  const concreteMat = mats.darkStoneMat;
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x0284c7,
    roughness: 0.42,
    metalness: 0.48,
  });
  const hazardAmberMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.38,
    metalness: 0.25,
  });
  const hazardDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.4,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.9,
    roughness: 0.2,
    metalness: 0.15,
  });

  // Heavy jersey-barrier foundation slab
  const base = new THREE.Mesh(new THREE.BoxGeometry(width, 0.72, depth), concreteMat);
  base.position.y = 0.36;
  base.castShadow = true;
  base.receiveShadow = true;
  bodyGroup.add(base);

  // Main sloped concrete/steel core wall
  const core = new THREE.Mesh(new THREE.BoxGeometry(width - 0.6, 1.55, depth * 0.72), mats.castleStoneMat);
  core.position.y = 1.48;
  core.castShadow = true;
  core.receiveShadow = true;
  bodyGroup.add(core);

  // Reinforced armored top parapet cap
  const cap = new THREE.Mesh(new THREE.BoxGeometry(width - 0.2, 0.36, depth * 0.84), trimMat);
  cap.position.y = 2.38;
  cap.castShadow = true;
  cap.receiveShadow = true;
  bodyGroup.add(cap);

  // High-contrast amber/dark hazard chevron stripes on both front and back faces
  const stripeCount = Math.max(6, Math.floor((width - 1.2) / 1.4));
  const stripeSpan = (width - 1.6) / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const sx = -width * 0.5 + 0.8 + stripeSpan * (i + 0.5);
    const sMat = i % 2 === 0 ? hazardAmberMat : hazardDarkMat;
    [-1, 1].forEach((side) => {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(stripeSpan * 0.88, 0.62, 0.14),
        sMat
      );
      stripe.position.set(sx, 1.52, side * (depth * 0.36 + 0.06));
      bodyGroup.add(stripe);
    });
  }

  // Heavy vertical steel I-beam ribs & sandbag ridge
  const postCount = 5;
  for (let i = 0; i < postCount; i++) {
    const px = -width * 0.5 + 0.8 + ((width - 1.6) * i) / (postCount - 1);
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.7, depth * 0.92), mats.ironMat);
    rib.position.set(px, 1.35, 0);
    rib.castShadow = true;
    bodyGroup.add(rib);
  }

  // Flanking corner pylons with glowing amber/cyan strobe beacons so it pops from the camera
  [-width * 0.46, width * 0.46].forEach((px) => {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.95, 3.2, 1.25), hazardDarkMat);
    pylon.position.set(px, 1.6, 0);
    pylon.castShadow = true;
    bodyGroup.add(pylon);

    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), beaconMat);
    lamp.position.set(px, 3.45, 0);
    bodyGroup.add(lamp);
  });

  // Flanking Czech hedgehog anti-tank X-beams at both outer ends & front face
  const hedgePositions: Array<[number, number]> = [
    [-width * 0.33, -depth * 0.72],
    [0, -depth * 0.72],
    [width * 0.33, -depth * 0.72],
  ];
  hedgePositions.forEach(([hx, hz]) => {
    const hh = new THREE.Group();
    hh.position.set(hx, 0.78, hz);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.9, 0.2), mats.ironMat);
    b1.rotation.set(0.65, 0, 0.78);
    const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.9, 0.2), mats.ironMat);
    b2.rotation.set(-0.65, 0, -0.78);
    const b3 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.9, 0.2), mats.ironMat);
    b3.rotation.set(0.75, Math.PI * 0.5, 0.65);
    hh.add(b1, b2, b3);
    bodyGroup.add(hh);
  });

  const hpBar = createHealthBar3D(6.4, 0.34, 4.3, 0xfbbf24);
  root.add(hpBar.group);

  return {
    root,
    bodyGroup,
    beaconMat,
    hpBar,
  };
}



