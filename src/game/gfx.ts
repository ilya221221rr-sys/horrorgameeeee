import * as THREE from "three";

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

type Draw = (g: CanvasRenderingContext2D, s: number, r: () => number) => void;
function canvasTex(size: number, seed: number, draw: Draw, repeat = 1): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d")!; draw(g, size, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.repeat.set(repeat, repeat);
  return t;
}
function speckle(g: CanvasRenderingContext2D, s: number, r: () => number, n: number, light: number, dark: number, size = 1.6) {
  for (let i = 0; i < n; i++) {
    const v = r();
    g.fillStyle = v > 0.5 ? `rgba(255,255,255,${r() * light})` : `rgba(0,0,0,${r() * dark})`;
    g.fillRect(r() * s, r() * s, size * (0.5 + r()), size * (0.5 + r()));
  }
}

export const M: Record<string, THREE.MeshStandardMaterial> = {};
export const glowMats: Record<string, THREE.MeshBasicMaterial> = {};

function mat(name: string, p: THREE.MeshStandardMaterialParameters) { M[name] = new THREE.MeshStandardMaterial(p); return M[name]; }

export function buildMaterials(quality: "low" | "medium" | "high") {
  const S = quality === "low" ? 256 : 512;
  const woodFloor = canvasTex(S, 11, (g, s, r) => {
    const n = 6, pw = s / n;
    for (let i = 0; i < n; i++) {
      let y = -r() * s * 0.5;
      while (y < s) {
        const h = s * (0.5 + r() * 0.5);
        const L = 32 + r() * 14, light = L - 4 + r() * 8;
        g.fillStyle = `hsl(${24 + r() * 8},${42 + r() * 10}%,${light}%)`;
        g.fillRect(i * pw, y, pw, h);
        for (let k = 0; k < 10; k++) { g.fillStyle = `rgba(30,12,0,${0.05 + r() * 0.12})`; g.fillRect(i * pw + r() * pw, y, 0.7 + r(), h); }
        g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(i * pw, y, pw, 1.5);
        y += h;
      }
      g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(i * pw, 0, 1.5, s);
    }
  });
  mat("woodFloor", { map: woodFloor, roughness: 0.55, metalness: 0 });

  const darkWood = canvasTex(S, 12, (g, s, r) => {
    g.fillStyle = "#3a2314"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${r() > 0.5 ? "0,0,0" : "120,70,40"},${r() * 0.18})`; g.fillRect(r() * s, 0, 1 + r() * 2, s); }
  });
  mat("wood", { map: darkWood, roughness: 0.6 });
  const lightWood = canvasTex(S, 13, (g, s, r) => {
    g.fillStyle = "#b08a5c"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${r() > 0.5 ? "60,30,0" : "255,230,190"},${r() * 0.14})`; g.fillRect(r() * s, 0, 1 + r() * 2, s); }
  });
  mat("woodLight", { map: lightWood, roughness: 0.6 });
  mat("door", { map: lightWood, color: 0xe8e0d4, roughness: 0.5 });

  const paper = canvasTex(S, 14, (g, s, r) => {
    g.fillStyle = "#cfc2a8"; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += s / 8) { g.fillStyle = "rgba(120,100,70,0.10)"; g.fillRect(x, 0, s / 16, s); }
    speckle(g, s, r, 3000, 0.05, 0.07);
  });
  mat("wallpaper", { map: paper, roughness: 0.95 });
  const paint = (name: string, col: string, seed: number) => {
    const t = canvasTex(S / 2, seed, (g, s, r) => { g.fillStyle = col; g.fillRect(0, 0, s, s); speckle(g, s, r, 2500, 0.05, 0.06); });
    mat(name, { map: t, roughness: 0.92 });
  };
  paint("paintWhite", "#e4e0d8", 15);
  paint("paintSage", "#a7b09a", 16);
  paint("paintBlue", "#8da0b3", 17);
  paint("paintRose", "#c9aaa0", 18);
  paint("paintGarage", "#9c9a94", 19);
  mat("ceiling", { color: 0xe9e6df, roughness: 1 });
  mat("trim", { color: 0xe8e4dc, roughness: 0.5 });

  const tile = canvasTex(S, 20, (g, s, r) => {
    const n = 4; const w = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const l = 78 + r() * 8; g.fillStyle = (i + j) % 2 ? `hsl(40,12%,${l - 14}%)` : `hsl(40,10%,${l}%)`; g.fillRect(i * w, j * w, w, w); }
    g.strokeStyle = "rgba(60,55,45,0.55)"; g.lineWidth = 2;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * w, 0); g.lineTo(i * w, s); g.moveTo(0, i * w); g.lineTo(s, i * w); g.stroke(); }
  });
  mat("tile", { map: tile, roughness: 0.3 });
  const bathTile = canvasTex(S, 21, (g, s, r) => {
    const n = 8; const w = s / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = `hsl(190,18%,${72 + r() * 6}%)`; g.fillRect(i * w, j * w, w, w); }
    g.strokeStyle = "rgba(255,255,255,0.7)"; g.lineWidth = 2;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * w, 0); g.lineTo(i * w, s); g.moveTo(0, i * w); g.lineTo(s, i * w); g.stroke(); }
  });
  mat("bathTile", { map: bathTile, roughness: 0.25 });
  const carpet = canvasTex(S, 22, (g, s, r) => { g.fillStyle = "#6b6a66"; g.fillRect(0, 0, s, s); speckle(g, s, r, 9000, 0.12, 0.14, 1.3); });
  mat("carpet", { map: carpet, roughness: 1 });
  const rug = canvasTex(S, 23, (g, s, r) => {
    g.fillStyle = "#7a2f2a"; g.fillRect(0, 0, s, s);
    g.strokeStyle = "#d8c08a"; g.lineWidth = 8; g.strokeRect(14, 14, s - 28, s - 28);
    g.strokeStyle = "#3b1a18"; g.lineWidth = 4; g.strokeRect(34, 34, s - 68, s - 68);
    speckle(g, s, r, 5000, 0.12, 0.16, 1.4);
  });
  mat("rug", { map: rug, roughness: 1 });

  const concrete = canvasTex(S, 24, (g, s, r) => { g.fillStyle = "#8d8c88"; g.fillRect(0, 0, s, s); speckle(g, s, r, 6000, 0.12, 0.2, 2); g.strokeStyle = "rgba(0,0,0,.25)"; g.strokeRect(0, 0, s, s); });
  mat("concrete", { map: concrete, roughness: 0.9 });
  const asphalt = canvasTex(S, 25, (g, s, r) => { g.fillStyle = "#2c2d2f"; g.fillRect(0, 0, s, s); speckle(g, s, r, 9000, 0.18, 0.25, 1.8); });
  mat("asphalt", { map: asphalt, roughness: 0.95 });
  const path = canvasTex(S, 26, (g, s, r) => {
    g.fillStyle = "#59574f"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const l = 50 + r() * 14; g.fillStyle = `hsl(35,8%,${l}%)`; g.fillRect(i * s / 4 + 3, j * s / 4 + 3, s / 4 - 6, s / 4 - 6); }
    speckle(g, s, r, 3000, 0.1, 0.15);
  });
  mat("path", { map: path, roughness: 0.95 });
  const grass = canvasTex(S, 27, (g, s, r) => {
    g.fillStyle = "#2f4a26"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `hsl(${85 + r() * 40},${35 + r() * 25}%,${14 + r() * 18}%)`; g.fillRect(r() * s, r() * s, 1.5, 2 + r() * 4); }
  }, 1);
  mat("grass", { map: grass, roughness: 1 });
  const siding = canvasTex(S, 28, (g, s, r) => {
    g.fillStyle = "#7e8a96"; g.fillRect(0, 0, s, s);
    const n = 5, h = s / n;
    for (let i = 0; i < n; i++) { g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(0, i * h + h - 3, s, 3); g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(0, i * h, s, 3); }
    speckle(g, s, r, 3000, 0.06, 0.08);
  });
  mat("siding", { map: siding, roughness: 0.8 });
  const roof = canvasTex(S, 29, (g, s, r) => {
    g.fillStyle = "#33343a"; g.fillRect(0, 0, s, s);
    const n = 8, h = s / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < 8; i++) { const off = (j % 2) * s / 16; g.fillStyle = `hsl(220,6%,${16 + r() * 10}%)`; g.fillRect(i * s / 8 + off + 1, j * h + 1, s / 8 - 2, h - 2); }
  });
  mat("roof", { map: roof, roughness: 0.95 });
  const bark = canvasTex(S / 2, 30, (g, s, r) => {
    g.fillStyle = "#3d2f24"; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${r() > 0.5 ? "0,0,0" : "90,70,50"},${r() * 0.4})`; g.fillRect(r() * s, 0, 1 + r() * 3, s); }
  });
  mat("bark", { map: bark, roughness: 1 });
  mat("leaves", { color: 0x1b3320, roughness: 1, flatShading: true });
  mat("leaves2", { color: 0x24402a, roughness: 1, flatShading: true });

  mat("fabricGray", { color: 0x5b6068, roughness: 1 });
  mat("fabricBeige", { color: 0xb5a58a, roughness: 1 });
  mat("fabricRed", { color: 0x7d2f2f, roughness: 1 });
  mat("fabricBlue", { color: 0x35506b, roughness: 1 });
  mat("fabricWhite", { color: 0xdad6cc, roughness: 1 });
  mat("leather", { color: 0x3b2a22, roughness: 0.55 });
  mat("metal", { color: 0x9aa0a6, metalness: 0.85, roughness: 0.35 });
  mat("steel", { color: 0xc8cdd2, metalness: 0.7, roughness: 0.3 });
  mat("black", { color: 0x111114, roughness: 0.4 });
  mat("plastic", { color: 0x2a2c30, roughness: 0.5 });
  mat("white", { color: 0xe9e9e6, roughness: 0.35 });
  mat("porcelain", { color: 0xf0eee8, roughness: 0.15 });
  mat("pot", { color: 0x9b5a3c, roughness: 0.8 });
  mat("plant", { color: 0x2f6b34, roughness: 0.9, side: THREE.DoubleSide });
  mat("soil", { color: 0x2a1c12, roughness: 1 });
  mat("paperObj", { color: 0xe8e0c8, roughness: 0.9 });
  mat("cardboard", { color: 0x9a7a52, roughness: 0.95 });
  mat("garageDoor", { color: 0xd6d2c8, roughness: 0.6 });
  mat("tarp", { color: 0x4a6a8a, roughness: 0.7 });
  mat("carBody", { color: 0x7a1f22, roughness: 0.35, metalness: 0.5 });
  mat("carDark", { color: 0x1c2630, roughness: 0.2, metalness: 0.3 });
  mat("tire", { color: 0x0e0e0f, roughness: 0.9 });
  mat("skin", { color: 0xc99877, roughness: 0.8 });
  mat("hair", { color: 0x4a3020, roughness: 0.9 });
  mat("clothDark", { color: 0x0e0f12, roughness: 1 });
  mat("clothBlue", { color: 0x3d5a80, roughness: 1 });
  mat("clothPants", { color: 0x2b3038, roughness: 1 });
  mat("fur", { color: 0x9c7a45, roughness: 1 });
  mat("furDark", { color: 0x5a4126, roughness: 1 });
  mat("water", { color: 0x7fb4d6, roughness: 0.1, metalness: 0.2 });
  mat("brick", { color: 0x7a4a3a, roughness: 1 });
  mat("yellowLine", { color: 0xc9a227, roughness: 0.8 });
  mat("sleepbag", { color: 0x39502f, roughness: 1 });
  mat("book1", { color: 0x7a2a2a, roughness: 0.8 });
  mat("book2", { color: 0x2a4a6a, roughness: 0.8 });
  mat("book3", { color: 0x3a5a3a, roughness: 0.8 });
  mat("book4", { color: 0xb8a060, roughness: 0.8 });

  M.glass = new THREE.MeshStandardMaterial({ color: 0x9fb8c8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  M.mirror = new THREE.MeshStandardMaterial({ color: 0xcfd6dc, roughness: 0.03, metalness: 1 });

  for (const r of ["hall", "living", "kitchen", "den", "laundry", "garage", "uphall", "master", "guest", "bath", "office", "storage", "porch"]) {
    glowMats[r] = new THREE.MeshBasicMaterial({ color: 0x050709 });
  }
}

export function makeEmissive(color: number) {
  return new THREE.MeshStandardMaterial({ color: 0x222222, emissive: color, emissiveIntensity: 0, roughness: 0.6 });
}

export function newsTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 144;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, tex: t };
}
