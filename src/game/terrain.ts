import * as THREE from 'three';
import { MaterialLibrary } from './textures';
import { WORLD_CONFIG } from './types';

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Epic 3x elongated alpine valley corridor (~1,032 meters long!):
 * - Playable flat basin X in [-210..210], Z in [-516..516]
 * - Steep alpine canyon walls along ±X and far ridges beyond ±504 Z
 */
export function groundHeightAt(x: number, z: number): number {
  const absX = Math.abs(x);
  const absZ = Math.abs(z);
  let h = 0;

  if (absX > 204) {
    const t = Math.min(1, (absX - 204) / 86);
    const smooth = t * t * (3 - 2 * t);
    const ridgeNoise =
      Math.sin(x * 0.04 + 1.2) * Math.cos(z * 0.022) * 8.5 +
      Math.sin(z * 0.055 - x * 0.02) * 4.0;
    h += smooth * (30 + Math.max(0, ridgeNoise));
  }

  if (absZ > 504) {
    const t = Math.min(1, (absZ - 504) / 76);
    const smooth = t * t * (3 - 2 * t);
    h += smooth * (28 + Math.cos(x * 0.05) * 5.0);
  }

  return h;
}

function createRoadRibbon(
  points: Array<[number, number]>,
  width: number,
  mats: MaterialLibrary,
  yOffset: number,
  segs = 88,
  colorHex = 0xdfd1b8,
  roughness = 0.86,
  useTexture = true
): THREE.Mesh {
  const curvePts = points.map(([x, z]) => new THREE.Vector3(x, 0, z));
  const curve = new THREE.CatmullRomCurve3(curvePts);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const p = curve.getPoint(u);
    curve.getTangent(u, tangent);
    side.crossVectors(tangent, up).normalize();

    const half = width * 0.5;
    const lx = p.x - side.x * half;
    const lz = p.z - side.z * half;
    const rx = p.x + side.x * half;
    const rz = p.z + side.z * half;

    positions.push(lx, groundHeightAt(lx, lz) + yOffset, lz);
    positions.push(rx, groundHeightAt(rx, rz) + yOffset, rz);
    uvs.push(0, u * 7);
    uvs.push(1, u * 7);

    if (i < segs) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    map: useTexture ? mats.roadTex : null,
    color: colorHex,
    roughness,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function createBorderedRoad(
  points: Array<[number, number]>,
  width: number,
  mats: MaterialLibrary,
  yOffset: number,
  segs = 88
): THREE.Mesh[] {
  const shoulder = createRoadRibbon(points, width + 1.8, mats, yOffset - 0.015, segs, 0x5c5142, 0.96, false);
  const surface = createRoadRibbon(points, width, mats, yOffset, segs, 0xe5d6bc, 0.84, true);
  return [shoulder, surface];
}

export function buildTerrainEnvironment(scene: THREE.Scene, mats: MaterialLibrary): {
  groundMesh: THREE.Mesh;
  dispose: () => void;
} {
  const disposables: Array<{ dispose: () => void }> = [];

  // Massive elongated & widened alpine valley (620 wide x 1,280 long)
  const terrainGeo = new THREE.PlaneGeometry(620, 1280, 96, 176);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const c = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const h = groundHeightAt(x, z);
    posAttr.setY(i, h);

    if (h < 1.5) {
      const n = hash2D(x * 0.14, z * 0.14) * 0.08;
      // Subtle north-south atmospheric mood gradient across the 1 km corridor
      const sideBias = z < -120 ? -0.05 : z > 120 ? 0.02 : 0;
      c.setRGB(0.84 + n + sideBias, 0.89 + n, 0.77 + n * 0.5);
    } else if (h < 14) {
      const t = (h - 1.5) / 12.5;
      c.setRGB(0.76 - t * 0.14, 0.82 - t * 0.22, 0.7 - t * 0.12);
    } else {
      const t = Math.min(1, (h - 14) / 18);
      c.setRGB(0.62 + t * 0.18, 0.6 + t * 0.18, 0.58 + t * 0.22);
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: mats.grassTex,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.01,
  });

  const groundMesh = new THREE.Mesh(terrainGeo, terrainMat);
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
  disposables.push(terrainGeo, terrainMat);

  // Full 3-lane highway running ~920 m between the two castles
  const roadMeshes: THREE.Mesh[] = [
    ...createBorderedRoad(
      [
        [0, WORLD_CONFIG.enemyCastleGateZ],
        [-28, -340],
        [WORLD_CONFIG.enemyWestOutpostPos.x, WORLD_CONFIG.enemyWestOutpostPos.z],
        [-48, -95],
        [-44, 0],
        [-48, 95],
        [WORLD_CONFIG.allyWestOutpostPos.x, WORLD_CONFIG.allyWestOutpostPos.z],
        [-28, 340],
        [0, WORLD_CONFIG.allyCastleGateZ],
      ],
      11.6,
      mats,
      0.065,
      96
    ),
    ...createBorderedRoad(
      [
        [0, WORLD_CONFIG.enemyCastleGateZ],
        [28, -340],
        [WORLD_CONFIG.enemyEastOutpostPos.x, WORLD_CONFIG.enemyEastOutpostPos.z],
        [48, -95],
        [44, 0],
        [48, 95],
        [WORLD_CONFIG.allyEastOutpostPos.x, WORLD_CONFIG.allyEastOutpostPos.z],
        [28, 340],
        [0, WORLD_CONFIG.allyCastleGateZ],
      ],
      11.6,
      mats,
      0.065,
      96
    ),
    ...createBorderedRoad(
      [
        [0, WORLD_CONFIG.enemyCastleGateZ],
        [0, -200],
        [0, 0],
        [0, 200],
        [0, WORLD_CONFIG.allyCastleGateZ],
      ],
      9.2,
      mats,
      0.06,
      80
    ),
    // 4 Diagonal flank roads linking each castle to its 45° diagonal outposts (R = 260 m)
    ...createBorderedRoad(
      [
        [0, WORLD_CONFIG.allyCastleGateZ],
        [-92, 362],
        [WORLD_CONFIG.allyWestRearOutpostPos.x, WORLD_CONFIG.allyWestRearOutpostPos.z],
        [-115, 232],
        [WORLD_CONFIG.allyWestOutpostPos.x, WORLD_CONFIG.allyWestOutpostPos.z],
      ],
      9.0,
      mats,
      0.056,
      56
    ),
    ...createBorderedRoad(
      [
        [0, WORLD_CONFIG.allyCastleGateZ],
        [92, 362],
        [WORLD_CONFIG.allyEastRearOutpostPos.x, WORLD_CONFIG.allyEastRearOutpostPos.z],
        [115, 232],
        [WORLD_CONFIG.allyEastOutpostPos.x, WORLD_CONFIG.allyEastOutpostPos.z],
      ],
      9.0,
      mats,
      0.056,
      56
    ),
    ...createBorderedRoad(
      [
        [0, WORLD_CONFIG.enemyCastleGateZ],
        [-92, -362],
        [WORLD_CONFIG.enemyWestRearOutpostPos.x, WORLD_CONFIG.enemyWestRearOutpostPos.z],
        [-115, -232],
        [WORLD_CONFIG.enemyWestOutpostPos.x, WORLD_CONFIG.enemyWestOutpostPos.z],
      ],
      9.0,
      mats,
      0.056,
      56
    ),
    ...createBorderedRoad(
      [
        [0, WORLD_CONFIG.enemyCastleGateZ],
        [92, -362],
        [WORLD_CONFIG.enemyEastRearOutpostPos.x, WORLD_CONFIG.enemyEastRearOutpostPos.z],
        [115, -232],
        [WORLD_CONFIG.enemyEastOutpostPos.x, WORLD_CONFIG.enemyEastOutpostPos.z],
      ],
      9.0,
      mats,
      0.056,
      56
    ),
    // Outer north-south flank approach connecting diagonal outposts directly
    ...createBorderedRoad(
      [
        [WORLD_CONFIG.enemyWestRearOutpostPos.x, WORLD_CONFIG.enemyWestRearOutpostPos.z],
        [-188, 0],
        [WORLD_CONFIG.allyWestRearOutpostPos.x, WORLD_CONFIG.allyWestRearOutpostPos.z],
      ],
      8.4,
      mats,
      0.054,
      56
    ),
    ...createBorderedRoad(
      [
        [WORLD_CONFIG.enemyEastRearOutpostPos.x, WORLD_CONFIG.enemyEastRearOutpostPos.z],
        [188, 0],
        [WORLD_CONFIG.allyEastRearOutpostPos.x, WORLD_CONFIG.allyEastRearOutpostPos.z],
      ],
      8.4,
      mats,
      0.054,
      56
    ),
  ];

  // 5 Tactical cross-roads along the massive 1 km corridor + 4 Factory spur roads
  [-320, -203, 0, 203, 320].forEach((cz) => {
    roadMeshes.push(
      ...createBorderedRoad(
        [
          [-58, cz],
          [0, cz],
          [58, cz],
        ],
        8.0,
        mats,
        0.052,
        24
      )
    );
  });

  // Spur roads linking all 4 armored tank factories directly to the main highways
  const factorySpurs: Array<[{ readonly x: number; readonly z: number }, [number, number], [number, number]]> = [
    [WORLD_CONFIG.allyFactoryWestPos, [-46, 360], [-42, 320]],
    [WORLD_CONFIG.allyFactoryEastPos, [46, 360], [42, 320]],
    [WORLD_CONFIG.enemyFactoryWestPos, [-46, -360], [-42, -320]],
    [WORLD_CONFIG.enemyFactoryEastPos, [46, -360], [42, -320]],
  ];
  factorySpurs.forEach(([f, mid, junc]) => {
    roadMeshes.push(
      ...createBorderedRoad(
        [
          [f.x, f.z],
          [mid[0], mid[1]],
          [junc[0], junc[1]],
        ],
        7.8,
        mats,
        0.056,
        20
      )
    );
  });

  roadMeshes.forEach((m) => {
    scene.add(m);
    disposables.push(m.geometry, m.material as THREE.Material);
  });

  // Stone courtyards & staging plazas spaced along the valley
  const addPlaza = (x: number, z: number, radius: number, colorHex: number) => {
    const geo = new THREE.CircleGeometry(radius, 32);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      map: mats.stoneTex,
      color: colorHex,
      roughness: 0.9,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, 0.06, z);
    m.receiveShadow = true;
    scene.add(m);
    disposables.push(geo, mat);
  };
  addPlaza(0, WORLD_CONFIG.allyCastleGateZ + 3, 20.0, 0xc2bcb0);
  addPlaza(0, WORLD_CONFIG.enemyCastleGateZ - 3, 20.0, 0x8f8582);
  addPlaza(WORLD_CONFIG.allyFactoryWestPos.x, WORLD_CONFIG.allyFactoryWestPos.z, 13.5, 0xa8a49c);
  addPlaza(WORLD_CONFIG.allyFactoryEastPos.x, WORLD_CONFIG.allyFactoryEastPos.z, 13.5, 0xa8a49c);
  addPlaza(WORLD_CONFIG.enemyFactoryWestPos.x, WORLD_CONFIG.enemyFactoryWestPos.z, 13.5, 0x8c807c);
  addPlaza(WORLD_CONFIG.enemyFactoryEastPos.x, WORLD_CONFIG.enemyFactoryEastPos.z, 13.5, 0x8c807c);
  addPlaza(0, 0, 17.5, 0xb2aca0);
  addPlaza(0, 320, 11.0, 0xbdb7aa);
  addPlaza(0, -320, 11.0, 0x9e9591);
  addPlaza(WORLD_CONFIG.allyWestOutpostPos.x, WORLD_CONFIG.allyWestOutpostPos.z, 9.2, 0xc0bab0);
  addPlaza(WORLD_CONFIG.allyEastOutpostPos.x, WORLD_CONFIG.allyEastOutpostPos.z, 9.2, 0xc0bab0);
  addPlaza(WORLD_CONFIG.allyWestRearOutpostPos.x, WORLD_CONFIG.allyWestRearOutpostPos.z, 9.6, 0xc0bab0);
  addPlaza(WORLD_CONFIG.allyEastRearOutpostPos.x, WORLD_CONFIG.allyEastRearOutpostPos.z, 9.6, 0xc0bab0);
  addPlaza(WORLD_CONFIG.enemyWestOutpostPos.x, WORLD_CONFIG.enemyWestOutpostPos.z, 9.2, 0x99908c);
  addPlaza(WORLD_CONFIG.enemyEastOutpostPos.x, WORLD_CONFIG.enemyEastOutpostPos.z, 9.2, 0x99908c);
  addPlaza(WORLD_CONFIG.enemyWestRearOutpostPos.x, WORLD_CONFIG.enemyWestRearOutpostPos.z, 9.6, 0x99908c);
  addPlaza(WORLD_CONFIG.enemyEastRearOutpostPos.x, WORLD_CONFIG.enemyEastRearOutpostPos.z, 9.6, 0x99908c);
  addPlaza(0, 100, 10.0, 0xb8b2a5);
  addPlaza(0, -100, 10.0, 0xa89f9b);

  // Upgraded fortified tactical cover barricades (stone body + beveled cap + side bollards)
  [-320, -200, -100, 0, 100, 200, 320].forEach((wz) => {
    [-18, 18].forEach((wx) => {
      const grp = new THREE.Group();
      grp.position.set(wx, 0, wz);
      grp.rotation.y = wx < 0 ? 0.22 : -0.22;

      const base = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.5, 2.0), mats.rubbleMat);
      base.position.y = 0.25;
      base.receiveShadow = true;
      grp.add(base);

      const wall = new THREE.Mesh(new THREE.BoxGeometry(9.0, 1.35, 1.45), mats.darkStoneMat);
      wall.position.y = 0.92;
      wall.castShadow = true;
      wall.receiveShadow = true;
      grp.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.22, 1.65), mats.castleStoneMat);
      cap.position.y = 1.65;
      cap.castShadow = true;
      grp.add(cap);

      [-4.2, 0, 4.2].forEach((px) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.9, 1.75), mats.darkStoneMat);
        post.position.set(px, 0.95, 0);
        post.castShadow = true;
        grp.add(post);
      });

      scene.add(grp);
      disposables.push(base.geometry, wall.geometry, cap.geometry);
    });
  });

  // Helper to keep trees away from all 8 outposts, 4 factories & castle gates
  const outpostCoords: Array<[number, number]> = [
    [WORLD_CONFIG.allyWestOutpostPos.x, WORLD_CONFIG.allyWestOutpostPos.z],
    [WORLD_CONFIG.allyEastOutpostPos.x, WORLD_CONFIG.allyEastOutpostPos.z],
    [WORLD_CONFIG.allyWestRearOutpostPos.x, WORLD_CONFIG.allyWestRearOutpostPos.z],
    [WORLD_CONFIG.allyEastRearOutpostPos.x, WORLD_CONFIG.allyEastRearOutpostPos.z],
    [WORLD_CONFIG.allyFactoryWestPos.x, WORLD_CONFIG.allyFactoryWestPos.z],
    [WORLD_CONFIG.allyFactoryEastPos.x, WORLD_CONFIG.allyFactoryEastPos.z],
    [WORLD_CONFIG.enemyWestOutpostPos.x, WORLD_CONFIG.enemyWestOutpostPos.z],
    [WORLD_CONFIG.enemyEastOutpostPos.x, WORLD_CONFIG.enemyEastOutpostPos.z],
    [WORLD_CONFIG.enemyWestRearOutpostPos.x, WORLD_CONFIG.enemyWestRearOutpostPos.z],
    [WORLD_CONFIG.enemyEastRearOutpostPos.x, WORLD_CONFIG.enemyEastRearOutpostPos.z],
    [WORLD_CONFIG.enemyFactoryWestPos.x, WORLD_CONFIG.enemyFactoryWestPos.z],
    [WORLD_CONFIG.enemyFactoryEastPos.x, WORLD_CONFIG.enemyFactoryEastPos.z],
  ];
  const isNearOutpost = (x: number, z: number, minD: number) =>
    outpostCoords.some(([ox, oz]) => Math.hypot(x - ox, z - oz) < minD);

  // Instanced Anti-Tank Concrete Dragon's Teeth lining defensive approaches
  const teethSpots: Array<{ x: number; z: number; rot: number }> = [];
  const addTeethArc = (cx: number, cz: number, dirZ: number) => {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      teethSpots.push({ x: cx + i * 2.5, z: cz + dirZ * (9.5 - Math.abs(i) * 0.6), rot: i * 0.1 });
    }
  };
  addTeethArc(WORLD_CONFIG.allyWestOutpostPos.x, WORLD_CONFIG.allyWestOutpostPos.z, -1);
  addTeethArc(WORLD_CONFIG.allyEastOutpostPos.x, WORLD_CONFIG.allyEastOutpostPos.z, -1);
  addTeethArc(WORLD_CONFIG.enemyWestOutpostPos.x, WORLD_CONFIG.enemyWestOutpostPos.z, 1);
  addTeethArc(WORLD_CONFIG.enemyEastOutpostPos.x, WORLD_CONFIG.enemyEastOutpostPos.z, 1);

  const toothGeo = new THREE.ConeGeometry(0.95, 1.55, 4);
  toothGeo.translate(0, 0.72, 0);
  const toothMat = new THREE.MeshStandardMaterial({ color: 0x9b958b, roughness: 0.9, metalness: 0.05 });
  const teethMesh = new THREE.InstancedMesh(toothGeo, toothMat, teethSpots.length);
  teethMesh.castShadow = true;
  teethMesh.receiveShadow = true;

  // Instanced Pine Forest Groves ringing the widened canyon walls
  const treeSpots: Array<{ x: number; z: number; scale: number; tint: number }> = [];
  for (let i = 0; i < 640; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (200 + hash2D(i * 1.7, 3.1) * 90);
    const z = -540 + hash2D(i * 2.3, 9.7) * 1080;
    const h = groundHeightAt(x, z);
    if (h > 26 || isNearOutpost(x, z, 20)) continue;
    treeSpots.push({
      x,
      z,
      scale: 0.95 + hash2D(i * 5.1, 1.3) * 0.75,
      tint: hash2D(i * 7.7, 4.9),
    });
  }
  // Scenic groves scattered across the wide flanking meadow plains
  for (let i = 0; i < 200; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (66 + hash2D(i * 3.1, 8.2) * 110);
    const z = -420 + hash2D(i * 4.4, 2.2) * 840;
    if (isNearOutpost(x, z, 26)) continue;
    treeSpots.push({
      x,
      z,
      scale: 0.85 + hash2D(i * 9.3, 6.1) * 0.5,
      tint: hash2D(i * 2.8, 5.5),
    });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.3, 0.45, 2.8, 7);
  trunkGeo.translate(0, 1.4, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3f28, roughness: 0.92, metalness: 0.02 });
  const cone1Geo = new THREE.ConeGeometry(2.35, 4.4, 7);
  cone1Geo.translate(0, 3.8, 0);
  const cone2Geo = new THREE.ConeGeometry(1.75, 3.8, 7);
  cone2Geo.translate(0, 5.9, 0);
  const cone3Geo = new THREE.ConeGeometry(1.12, 2.9, 7);
  cone3Geo.translate(0, 7.6, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02 });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeSpots.length);
  const crowns1 = new THREE.InstancedMesh(cone1Geo, foliageMat, treeSpots.length);
  const crowns2 = new THREE.InstancedMesh(cone2Geo, foliageMat, treeSpots.length);
  const crowns3 = new THREE.InstancedMesh(cone3Geo, foliageMat, treeSpots.length);
  trunks.castShadow = true;
  crowns1.castShadow = true;
  crowns2.castShadow = true;
  crowns3.castShadow = true;
  trunks.receiveShadow = true;
  crowns1.receiveShadow = true;

  const dummy = new THREE.Object3D();
  teethSpots.forEach((pt, idx) => {
    dummy.position.set(pt.x, groundHeightAt(pt.x, pt.z), pt.z);
    dummy.rotation.set(0, Math.PI / 4 + pt.rot, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    teethMesh.setMatrixAt(idx, dummy.matrix);
  });
  teethMesh.instanceMatrix.needsUpdate = true;
  teethMesh.computeBoundingSphere();
  scene.add(teethMesh);
  disposables.push(toothGeo, toothMat);

  const tintColor = new THREE.Color();
  treeSpots.forEach((spot, idx) => {
    const y = groundHeightAt(spot.x, spot.z) - 0.15;
    dummy.position.set(spot.x, y, spot.z);
    dummy.rotation.set(0, idx * 1.37, 0);
    dummy.scale.setScalar(spot.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(idx, dummy.matrix);
    crowns1.setMatrixAt(idx, dummy.matrix);
    crowns2.setMatrixAt(idx, dummy.matrix);
    crowns3.setMatrixAt(idx, dummy.matrix);

    const g = 0.27 + spot.tint * 0.16;
    tintColor.setRGB(0.14 + spot.tint * 0.08, g, 0.14 + spot.tint * 0.07);
    crowns1.setColorAt(idx, tintColor);
    tintColor.multiplyScalar(1.14);
    crowns2.setColorAt(idx, tintColor);
    tintColor.multiplyScalar(1.12);
    crowns3.setColorAt(idx, tintColor);
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns1.instanceMatrix.needsUpdate = true;
  crowns2.instanceMatrix.needsUpdate = true;
  crowns3.instanceMatrix.needsUpdate = true;
  if (crowns1.instanceColor) crowns1.instanceColor.needsUpdate = true;
  if (crowns2.instanceColor) crowns2.instanceColor.needsUpdate = true;
  if (crowns3.instanceColor) crowns3.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns1.computeBoundingSphere();
  crowns2.computeBoundingSphere();
  crowns3.computeBoundingSphere();
  scene.add(trunks, crowns1, crowns2, crowns3);
  disposables.push(trunkGeo, trunkMat, cone1Geo, cone2Geo, cone3Geo, foliageMat);

  // Instanced Limestone Boulders framing the canyon walls
  const rockCount = 170;
  const rockGeo = new THREE.DodecahedronGeometry(2.0, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.04 });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  for (let i = 0; i < rockCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (198 + hash2D(i * 6.3, 1.9) * 76);
    const z = -530 + hash2D(i * 8.1, 7.3) * 1060;
    if (isNearOutpost(x, z, 18)) continue;
    const y = groundHeightAt(x, z);
    const s = 0.9 + hash2D(i * 3.7, 5.1) * 2.1;
    dummy.position.set(x, y + s * 0.3, z);
    dummy.rotation.set(hash2D(i, 1) * 2, hash2D(i, 2) * 3, hash2D(i, 3));
    dummy.scale.set(s * 1.15, s * 0.78, s);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    const l = 0.48 + hash2D(i * 9.1, 3.3) * 0.2;
    tintColor.setRGB(l + 0.03, l + 0.01, l - 0.02);
    rocks.setColorAt(i, tintColor);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.computeBoundingSphere();
  scene.add(rocks);
  disposables.push(rockGeo, rockMat);

  return {
    groundMesh,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
