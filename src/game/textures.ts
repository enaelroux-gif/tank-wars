import * as THREE from 'three';

export interface MaterialLibrary {
  grassTex: THREE.CanvasTexture;
  roadTex: THREE.CanvasTexture;
  stoneTex: THREE.CanvasTexture;
  woodTex: THREE.CanvasTexture;
  roofSlateTex: THREE.CanvasTexture;
  roofShingleTex: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  castleStoneMat: THREE.MeshStandardMaterial;
  darkStoneMat: THREE.MeshStandardMaterial;
  slateRoofMat: THREE.MeshStandardMaterial;
  woodMat: THREE.MeshStandardMaterial;
  darkWoodMat: THREE.MeshStandardMaterial;
  shingleMat: THREE.MeshStandardMaterial;
  ironMat: THREE.MeshStandardMaterial;
  goldMat: THREE.MeshStandardMaterial;
  royalBlueMat: THREE.MeshStandardMaterial;
  royalBannerMat: THREE.MeshStandardMaterial;
  enemyBannerMat: THREE.MeshStandardMaterial;
  rubbleMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function setupTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

function createGrassTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#5f7e43';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const shade = Math.random();
    if (shade < 0.35) ctx.fillStyle = '#526f39';
    else if (shade < 0.72) ctx.fillStyle = '#6c8d4c';
    else ctx.fillStyle = '#7f9c55';
    ctx.fillRect(x, y, 2 + Math.random() * 4, 2 + Math.random() * 5);
  }
  // subtle wildflowers specks
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(244, 226, 152, 0.45)' : 'rgba(235, 240, 225, 0.35)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  return setupTexture(c, 16, 16, aniso, true);
}

function createRoadTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#7e705c';
  ctx.fillRect(0, 0, 256, 256);
  // Dirt speckles
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(92, 79, 63, 0.45)' : 'rgba(155, 140, 118, 0.38)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 5, 2 + Math.random() * 4);
  }
  // Worn cobblestone pavers
  const rows = 8;
  const cols = 6;
  const rh = 256 / rows;
  const cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const px = col * cw + offset + 3;
      const py = r * rh + 3;
      const pw = cw - 6;
      const ph = rh - 6;
      const v = 132 + Math.floor(Math.random() * 34);
      ctx.fillStyle = `rgb(${v}, ${v - 10}, ${v - 24})`;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(66, 56, 44, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  return setupTexture(c, 1, 6, aniso, true);
}

function createStoneTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#8b8a82';
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const rh = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 4;
    const cw = 256 / cols;
    const offset = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const bx = col * cw + offset;
      const by = r * rh;
      const lum = 152 + Math.floor((Math.random() - 0.5) * 34);
      const warm = Math.floor((Math.random() - 0.3) * 10);
      ctx.fillStyle = `rgb(${lum + warm}, ${lum + Math.floor(warm * 0.5)}, ${lum - 8})`;
      ctx.fillRect(bx + 2, by + 2, cw - 4, rh - 4);
      // subtle top highlight
      ctx.fillStyle = 'rgba(255,250,240,0.12)';
      ctx.fillRect(bx + 2, by + 2, cw - 4, 4);
      // mortar shadow
      ctx.fillStyle = 'rgba(52, 50, 46, 0.42)';
      ctx.fillRect(bx, by + rh - 2, cw, 2);
      ctx.fillRect(bx + cw - 2, by, 2, rh);
    }
  }
  // weathering grain
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(60,58,52,0.15)' : 'rgba(240,236,225,0.12)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 2);
  }
  return setupTexture(c, 2, 2, aniso, true);
}

function createWoodTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#6f4c2f';
  ctx.fillRect(0, 0, 256, 256);
  const planks = 6;
  const pw = 256 / planks;
  for (let i = 0; i < planks; i++) {
    const shade = Math.floor((Math.random() - 0.5) * 26);
    ctx.fillStyle = `rgb(${112 + shade}, ${76 + Math.floor(shade * 0.7)}, ${46 + Math.floor(shade * 0.5)})`;
    ctx.fillRect(i * pw + 1, 0, pw - 2, 256);
    // grain lines
    ctx.fillStyle = 'rgba(42, 25, 12, 0.25)';
    for (let g = 0; g < 16; g++) {
      ctx.fillRect(i * pw + 2 + Math.random() * (pw - 6), 0, 1.5, 256);
    }
    ctx.fillStyle = 'rgba(30, 18, 8, 0.5)';
    ctx.fillRect(i * pw, 0, 2, 256);
  }
  return setupTexture(c, 1, 1, aniso, true);
}

function createRoofTexture(baseHex: string, lightHex: string, darkHex: string, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  const rows = 10;
  const cols = 8;
  const rh = 256 / rows;
  const cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (cw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const px = col * cw + offset;
      const py = r * rh;
      ctx.fillStyle = Math.random() > 0.45 ? baseHex : lightHex;
      ctx.fillRect(px + 1, py + 1, cw - 2, rh - 2);
      ctx.fillStyle = darkHex;
      ctx.fillRect(px, py + rh - 3, cw, 3);
    }
  }
  return setupTexture(c, 2, 2, aniso, true);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(10, 14, 18, 0.55)');
  grad.addColorStop(0.55, 'rgba(10, 14, 18, 0.24)');
  grad.addColorStop(1, 'rgba(10, 14, 18, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const grassTex = createGrassTexture(maxAniso);
  const roadTex = createRoadTexture(maxAniso);
  const stoneTex = createStoneTexture(maxAniso);
  const woodTex = createWoodTexture(maxAniso);
  const roofSlateTex = createRoofTexture('#31445a', '#3d546f', '#1d2835', maxAniso);
  const roofShingleTex = createRoofTexture('#87462d', '#9f5538', '#542919', maxAniso);
  const contactShadowTex = createContactShadowTexture();

  const castleStoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0xd8d3c8,
    roughness: 0.86,
    metalness: 0.04,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x7e7b74,
    roughness: 0.92,
    metalness: 0.06,
  });
  const slateRoofMat = new THREE.MeshStandardMaterial({
    map: roofSlateTex,
    color: 0x5c7694,
    roughness: 0.56,
    metalness: 0.18,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0xb08256,
    roughness: 0.84,
    metalness: 0.02,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0x62442c,
    roughness: 0.9,
    metalness: 0.03,
  });
  const shingleMat = new THREE.MeshStandardMaterial({
    map: roofShingleTex,
    color: 0xb86644,
    roughness: 0.78,
    metalness: 0.04,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x3b424c,
    roughness: 0.36,
    metalness: 0.86,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xdca846,
    roughness: 0.28,
    metalness: 0.88,
  });
  const royalBlueMat = new THREE.MeshStandardMaterial({
    color: 0x22518a,
    roughness: 0.62,
    metalness: 0.1,
  });
  const royalBannerMat = new THREE.MeshStandardMaterial({
    color: 0x1e4e8c,
    roughness: 0.75,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });
  const enemyBannerMat = new THREE.MeshStandardMaterial({
    color: 0x992626,
    roughness: 0.78,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const rubbleMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    color: 0x4b4640,
    roughness: 0.95,
    metalness: 0.05,
  });

  const materials = [
    castleStoneMat,
    darkStoneMat,
    slateRoofMat,
    woodMat,
    darkWoodMat,
    shingleMat,
    ironMat,
    goldMat,
    royalBlueMat,
    royalBannerMat,
    enemyBannerMat,
    rubbleMat,
  ];
  const textures = [
    grassTex,
    roadTex,
    stoneTex,
    woodTex,
    roofSlateTex,
    roofShingleTex,
    contactShadowTex,
  ];

  return {
    grassTex,
    roadTex,
    stoneTex,
    woodTex,
    roofSlateTex,
    roofShingleTex,
    contactShadowTex,
    castleStoneMat,
    darkStoneMat,
    slateRoofMat,
    woodMat,
    darkWoodMat,
    shingleMat,
    ironMat,
    goldMat,
    royalBlueMat,
    royalBannerMat,
    enemyBannerMat,
    rubbleMat,
    dispose: () => {
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
