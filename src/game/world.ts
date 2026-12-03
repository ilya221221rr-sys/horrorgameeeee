import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { M, glowMats, makeEmissive, rng, newsTexture } from "./gfx";
import { audio } from "./audio";
import { G, hasItem, sub, toast, ITEMS, emit } from "./state";
import { makeCar } from "./entities";
import { story } from "./story";

export interface Collider { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; wall: boolean; door: boolean; active: boolean }
export interface Inter {
  id: string; objs: THREE.Object3D[];
  label: () => string | null; use: () => void;
  label2?: () => string | null; use2?: () => void;
}
export interface Lamp { id: string; room: string; pos: THREE.Vector3; mat: THREE.MeshStandardMaterial | null; on: boolean; lit: number; I: number; color: number; dist: number }
export class Mover {
  cur = 0; tgt = 0; locked = false; key = ""; bolted = false; lockable = false; collider?: Collider; wasOpen = false; speed = 2.2;
  constructor(public id: string, public name: string, public node: THREE.Object3D, public kind: "rot" | "slide", public amt: number,
    public pos: THREE.Vector3, public baseRot = 0, public basePos = new THREE.Vector3(), public dir = new THREE.Vector3(), public isDoor = false) { }
  apply() {
    if (this.kind === "rot") this.node.rotation.y = this.baseRot + this.cur * this.amt;
    else this.node.position.copy(this.basePos).addScaledVector(this.dir, this.cur * this.amt);
  }
  open() { this.tgt = 1; } close() { this.tgt = 0; }
}
export interface Pickup { id: string; item: string; obj: THREE.Object3D; enabled: boolean; taken: boolean }
export interface HideSpot { id: string; pos: THREE.Vector3; exit: THREE.Vector3; yaw: number; door: Mover; leaf: THREE.Object3D }

export function groundAt(x: number, z: number, y: number) {
  if (x >= 1.7 && x <= 3 && z >= -0.28 && z <= 4.2) return Math.min(16, Math.max(0, Math.floor((4.2 - z) / 0.28) + 1)) * 0.18125;
  if (x > -8 && x < 8 && z > -6 && z < 6) return y > 1.5 ? 2.9 : 0;
  return 0;
}
export function resolve(cs: Collider[], p: THREE.Vector3, r: number, y: number, ignoreDoors = false) {
  for (let it = 0; it < 2; it++) {
    for (const c of cs) {
      if (!c.active || (ignoreDoors && c.door)) continue;
      if (c.y0 > y + 1.6 || c.y1 < y + 0.3) continue;
      if (p.x < c.x0 - r || p.x > c.x1 + r || p.z < c.z0 - r || p.z > c.z1 + r) continue;
      const cx = Math.max(c.x0, Math.min(p.x, c.x1)), cz = Math.max(c.z0, Math.min(p.z, c.z1));
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 < 1e-8) {
        const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, t, b);
        if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === t) p.z = c.z0 - r; else p.z = c.z1 + r;
      } else { const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
    }
  }
}

function worldUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    if (ny >= nx && ny >= nz) uv.setXY(i, p.getX(i), p.getZ(i)); else if (nx >= nz) uv.setXY(i, p.getZ(i), p.getY(i)); else uv.setXY(i, p.getX(i), p.getY(i));
  }
}

const V3 = THREE.Vector3;
export type Surface = "wood" | "grass" | "tile" | "concrete" | "stairs";
export function surfaceAt(x: number, z: number, y: number): Surface {
  if (x >= 1.7 && x <= 3 && z >= -0.28 && z <= 4.2) return "stairs";
  if (x > 8 && x < 15 && z > -6 && z < 3) return "concrete";
  if (x > -8 && x < 8 && z > -6 && z < 6) { const up = y > 1.5; if (!up && ((x < -1 && z < 0) || (x > 3 && z < 0))) return "tile"; if (up && x < -1 && z < -3) return "tile"; return "wood"; }
  if ((x > 9.2 && x < 14.2 && z > 3) || (x > -0.3 && x < 1.3 && z > 6) || (x > -1.5 && x < 3 && z > 6 && z < 8.5)) return "concrete";
  return "grass";
}

export class World {
  root = new THREE.Group();
  colliders: Collider[] = []; inters: Inter[] = []; interObjs: THREE.Object3D[] = [];
  movers: Record<string, Mover> = {}; lamps: Lamp[] = []; pickups: Record<string, Pickup> = {};
  wins: Record<string, { locked: boolean; bar: THREE.Mesh }> = {};
  objs: Record<string, THREE.Object3D> = {};
  hides: Record<string, HideSpot> = {};
  power = true; flicker = 0;
  onNoise: (p: THREE.Vector3, r: number) => void = () => { };
  tv!: { mat: THREE.MeshBasicMaterial; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture; ch: number; t: number; pos: THREE.Vector3 };
  cars: Record<string, THREE.Group> = {};
  roomBulbs: Record<string, number> = {};
  private batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private px = 0; private py = 0; private pz = 0; private ang = 0; private stk: number[][] = [];
  rand = rng(777);

  constructor(public quality: "low" | "medium" | "high") {
    this.build(); this.flush();
  }

  // ---------- stack & primitives ----------
  push(x: number, y: number, z: number, q = 0) {
    this.stk.push([this.px, this.py, this.pz, this.ang]);
    const w = this.tf(x, 0, z); this.px = w.x; this.pz = w.z; this.py += y; this.ang += q * Math.PI / 2;
  }
  pop() { const s = this.stk.pop()!; this.px = s[0]; this.py = s[1]; this.pz = s[2]; this.ang = s[3]; }
  tf(x: number, y: number, z: number) { const c = Math.cos(this.ang), s = Math.sin(this.ang); return new V3(this.px + x * c + z * s, this.py + y, this.pz - x * s + z * c); }
  private place(g: THREE.BufferGeometry, m: THREE.Material) {
    g.rotateY(this.ang); g.translate(this.px, this.py, this.pz);
    const ng = g.index ? g.toNonIndexed() : g; worldUV(ng);
    if (ng !== g) g.dispose();
    let l = this.batches.get(m); if (!l) { l = []; this.batches.set(m, l); } l.push(ng);
  }
  private addCol(lx0: number, lx1: number, lz0: number, lz1: number, ly0: number, ly1: number, wall = false) {
    const pts = [this.tf(lx0, 0, lz0), this.tf(lx1, 0, lz0), this.tf(lx0, 0, lz1), this.tf(lx1, 0, lz1)];
    const c: Collider = {
      x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), z0: Math.min(...pts.map((p) => p.z)), z1: Math.max(...pts.map((p) => p.z)),
      y0: this.py + ly0, y1: this.py + ly1, wall, door: false, active: true,
    };
    this.colliders.push(c); return c;
  }
  B(x: number, y: number, z: number, w: number, h: number, d: number, m: THREE.Material, col = false) {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); this.place(g, m);
    if (col) this.addCol(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h);
  }
  C(x: number, y: number, z: number, rt: number, rb: number, h: number, m: THREE.Material, seg = 12, col = false) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg); g.translate(x, y + h / 2, z); this.place(g, m);
    if (col) { const r = Math.max(rt, rb); this.addCol(x - r, x + r, z - r, z + r, y, y + h); }
  }
  S(x: number, cy: number, z: number, r: number, m: THREE.Material, sy = 1, seg = 9) {
    const g = new THREE.SphereGeometry(r, seg, seg - 2); g.scale(1, sy, 1); g.translate(x, cy, z); this.place(g, m);
  }
  /** dynamic group positioned in current stack frame */
  grp(x = 0, y = 0, z = 0) { const g = new THREE.Group(); const p = this.tf(x, y, z); g.position.copy(p); g.rotation.y = this.ang; this.root.add(g); return g; }
  private dm(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) {
    const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true; parent.add(me); return me;
  }
  private flush() {
    for (const [m, list] of this.batches) {
      const merged = mergeGeometries(list, false); if (!merged) continue;
      const me = new THREE.Mesh(merged, m); me.castShadow = m !== M.glass; me.receiveShadow = true; this.root.add(me);
      list.forEach((g) => g.dispose());
    }
    this.batches.clear();
  }

  // ---------- interactables ----------
  reg(i: Inter) {
    this.inters.push(i);
    for (const o of i.objs) { o.traverse((c) => { if ((c as THREE.Mesh).isMesh) c.userData.inter = i; }); this.interObjs.push(o); }
    return i;
  }
  custom(id: string, obj: THREE.Object3D, extra?: () => boolean) {
    this.objs[id] = obj;
    return this.reg({
      id, objs: [obj],
      label: () => (obj.visible && (!extra || extra()) ? story.label(id) : null),
      use: () => story.use(id),
      label2: () => (obj.visible ? story.label2(id) : null), use2: () => story.use2(id),
    });
  }
  hitBox(w: number, h: number, d: number, parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })); m.position.set(x, y, z); parent.add(m); return m;
  }
  pickup(id: string, item: string, label: string, obj: THREE.Object3D, req?: Mover, enabled = true) {
    const p: Pickup = { id, item, obj, enabled, taken: false }; this.pickups[id] = p; obj.visible = enabled;
    this.reg({
      id, objs: [obj],
      label: () => (p.enabled && !p.taken && (!req || req.cur > 0.6) ? `Take ${label}` : null),
      use: () => { this.take(id); },
    });
    return p;
  }
  take(id: string) {
    const p = this.pickups[id]; if (!p || p.taken) return;
    p.taken = true; p.obj.visible = false; audio.pickup(); giveItem(p.item); story.picked(id);
  }
  setPickup(id: string, on: boolean) { const p = this.pickups[id]; if (!p) return; p.enabled = on; p.obj.visible = on && !p.taken; }

  // movers
  private mover(m: Mover, objs: THREE.Object3D[]) {
    this.movers[m.id] = m;
    this.reg({
      id: m.id, objs,
      label: () => {
        if (m.locked) return m.key && hasItem(m.key) ? `Unlock ${m.name}` : `${cap(m.name)} (locked)`;
        if (m.bolted && m.tgt === 0) return "Unlock deadbolt";
        return `${m.tgt > 0.5 ? "Close" : "Open"} ${m.name}`;
      },
      use: () => this.useMover(m),
      label2: () => (m.lockable && m.tgt === 0 && m.cur < 0.05 && !m.bolted && !m.locked ? "Lock deadbolt" : null),
      use2: () => { m.bolted = true; audio.lock(m.pos); this.onNoise(m.pos, 4); },
    });
  }
  useMover(m: Mover) {
    if (story.doorHook(m)) return;
    if (m.locked) {
      if (m.key && hasItem(m.key)) { m.locked = false; audio.lock(m.pos); toast("Unlocked"); return; }
      audio.click(m.pos, 0.6); this.onNoise(m.pos, 3);
      sub("Ethan", m.id === "door_front" ? "Locked from the inside — and the key's not on me." : "It's locked.", 2.8); return;
    }
    if (m.bolted && m.tgt === 0) { m.bolted = false; audio.lock(m.pos); this.onNoise(m.pos, 5); return; }
    m.tgt = m.tgt > 0.5 ? 0 : 1;
    if (m.kind === "slide") { audio.drawer(m.pos); this.onNoise(m.pos, 5); } else this.onNoise(m.pos, m.isDoor ? 6 : 4);
  }
  door(id: string, name: string, axis: "x" | "z", cx: number, cz: number, fy: number, p: 1 | -1, o: { w?: number; hinge?: 1 | -1; lockable?: boolean; bolted?: boolean; locked?: boolean; key?: string; mat?: THREE.Material } = {}) {
    const w = o.w ?? 0.92, dir = o.hinge ?? 1;
    const pivot = new THREE.Group();
    pivot.position.set(axis === "x" ? cx - dir * w / 2 : cx, fy, axis === "x" ? cz : cz - dir * w / 2);
    const base = axis === "x" ? 0 : -Math.PI / 2; pivot.rotation.y = base;
    this.dm(new THREE.BoxGeometry(w - 0.03, 2.05, 0.045), o.mat ?? M.door, dir * w / 2, 1.025, 0, pivot);
    for (const s of [-1, 1]) this.dm(new THREE.SphereGeometry(0.035, 8, 6), M.steel, dir * (w - 0.1), 1.0, s * 0.045, pivot);
    this.root.add(pivot);
    const A = 1.75, amt = (axis === "x" ? -p * dir : p * dir) * A;
    const m = new Mover(id, name, pivot, "rot", amt, new V3(cx, fy + 1, cz), base, undefined, undefined, true);
    m.lockable = !!o.lockable; m.bolted = !!o.bolted; m.locked = !!o.locked; m.key = o.key ?? "";
    const hw = w / 2;
    const c: Collider = axis === "x"
      ? { x0: cx - hw, x1: cx + hw, z0: cz - 0.07, z1: cz + 0.07, y0: fy, y1: fy + 2.05, wall: false, door: true, active: true }
      : { x0: cx - 0.07, x1: cx + 0.07, z0: cz - hw, z1: cz + hw, y0: fy, y1: fy + 2.05, wall: false, door: true, active: true };
    this.colliders.push(c); m.collider = c;
    this.mover(m, [pivot]);
    // trim around frame
    return m;
  }
  /** drawer facing local +z, sliding out along +z */
  drawer(id: string, name: string, x: number, y: number, z: number, w: number, h: number, d: number, o: { locked?: boolean; key?: string } = {}) {
    const g = this.grp(x, y, z);
    this.dm(new THREE.BoxGeometry(w, h, 0.03), M.woodLight, 0, h / 2, d / 2, g);
    this.dm(new THREE.BoxGeometry(w - 0.04, 0.02, d), M.wood, 0, 0.01, 0, g);
    for (const s of [-1, 1]) this.dm(new THREE.BoxGeometry(0.02, h - 0.04, d), M.wood, s * (w / 2 - 0.02), h / 2, 0, g);
    this.dm(new THREE.BoxGeometry(w - 0.04, h - 0.04, 0.02), M.wood, 0, h / 2, -d / 2 + 0.01, g);
    this.dm(new THREE.BoxGeometry(0.14, 0.03, 0.03), M.steel, 0, h * 0.6, d / 2 + 0.03, g);
    const m = new Mover(id, name, g, "slide", d * 0.9, this.tf(x, y + h / 2, z + d / 2), 0, g.position.clone(), new V3(Math.sin(this.ang), 0, Math.cos(this.ang)));
    m.locked = !!o.locked; m.key = o.key ?? "";
    this.mover(m, [g]); return { m, g };
  }
  /** hinged door at local x (hinge), opens toward +z */
  swing(id: string, name: string, hx: number, y: number, z: number, w: number, h: number, dir: 1 | -1, mat: THREE.Material) {
    const g = this.grp(hx, y, z);
    const leaf = this.dm(new THREE.BoxGeometry(w, h, 0.03), mat, dir * w / 2, h / 2, 0, g);
    this.dm(new THREE.BoxGeometry(0.03, 0.16, 0.03), M.steel, dir * (w - 0.08), h * 0.5, 0.03, g);
    const m = new Mover(id, name, g, "rot", -dir * 1.9, this.tf(hx + dir * w / 2, y + h / 2, z), this.ang);
    this.mover(m, [g]); return { m, g, leaf };
  }

  // ---------- lamps / switches ----------
  lamp(id: string, room: string, x: number, y: number, z: number, type: "ceiling" | "table" | "floor" | "out", opt: { I?: number; color?: number; on?: boolean } = {}) {
    const color = opt.color ?? 0xffd7a0;
    const mat = makeEmissive(color); const g = this.grp(x, y, z);
    let ly = 0;
    if (type === "ceiling") { this.dm(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 14), mat, 0, 0.0, 0, g); this.dm(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 14), M.trim, 0, 0.04, 0, g); ly = -0.15; }
    else if (type === "table") { this.dm(new THREE.CylinderGeometry(0.06, 0.08, 0.2, 8), M.black, 0, 0.1, 0, g); this.dm(new THREE.CylinderGeometry(0.1, 0.17, 0.22, 12, 1, true), mat, 0, 0.3, 0, g); ly = 0.3; (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide; }
    else if (type === "floor") { this.dm(new THREE.CylinderGeometry(0.015, 0.015, 1.4, 6), M.black, 0, 0.7, 0, g); this.dm(new THREE.CylinderGeometry(0.15, 0.1, 0.02, 10), M.black, 0, 0.01, 0, g); this.dm(new THREE.CylinderGeometry(0.12, 0.2, 0.3, 12, 1, true), mat, 0, 1.55, 0, g); (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide; ly = 1.55; }
    else { this.dm(new THREE.BoxGeometry(0.2, 0.3, 0.2), M.black, 0, 0, 0, g); this.dm(new THREE.SphereGeometry(0.1, 8, 6), mat, 0, -0.18, 0, g); ly = -0.2; }
    const L: Lamp = { id, room, pos: this.tf(x, y + ly, z), mat, on: opt.on ?? false, lit: 0, I: opt.I ?? (type === "table" ? 9 : type === "floor" ? 12 : type === "out" ? 22 : 22), color, dist: type === "out" ? 16 : 8 };
    this.lamps.push(L); this.roomBulbs[room] = (this.roomBulbs[room] || 0) + 1; return L;
  }
  sw(id: string, rooms: string[], x: number, y: number, z: number, axisX: boolean) {
    const g = new THREE.Group(); g.position.set(x, y, z); this.root.add(g);
    this.dm(new THREE.BoxGeometry(axisX ? 0.03 : 0.1, 0.15, axisX ? 0.1 : 0.03), M.white, 0, 0, 0, g);
    this.dm(new THREE.BoxGeometry(axisX ? 0.04 : 0.03, 0.05, axisX ? 0.03 : 0.04), M.trim, 0, 0, 0, g);
    this.reg({
      id, objs: [g],
      label: () => (rooms.some((r) => this.anyOn(r)) ? "Turn lights off" : "Turn lights on"),
      use: () => {
        if (!this.power) { audio.click(g.position, 0.6); sub("Ethan", "Nothing. The power's out.", 2.5); return; }
        const on = !rooms.some((r) => this.anyOn(r)); rooms.forEach((r) => this.setRoom(r, on)); audio.switchSnd(g.position); this.onNoise(g.position, 3);
        story.switched(id, on);
      },
    });
  }
  anyOn(room: string) { return this.lamps.some((l) => l.room === room && l.on); }
  setRoom(room: string, on: boolean) { for (const l of this.lamps) if (l.room === room) l.on = on && this.power; }
  setPower(on: boolean) { this.power = on; if (!on) for (const l of this.lamps) l.on = false; }

  // ---------- tv ----------
  tvSet(x: number, y: number, z: number) {
    const g = this.grp(x, y, z);
    this.dm(new THREE.BoxGeometry(1.5, 0.5, 0.45), M.wood, 0, 0.25, 0, g);
    this.dm(new THREE.BoxGeometry(1.15, 0.68, 0.06), M.black, 0, 0.5 + 0.36, 0, g);
    this.dm(new THREE.BoxGeometry(0.2, 0.1, 0.12), M.black, 0, 0.55, 0, g);
    const { canvas, tex } = newsTexture();
    const mat = new THREE.MeshBasicMaterial({ color: 0x050505 });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.07, 0.6), mat); scr.position.set(0, 0.86, 0.035); g.add(scr);
    this.addCol(-0.75, 0.75, -0.22, 0.22, 0, 0.5);
    const hb = this.hitBox(1.2, 0.8, 0.3, g, 0, 0.8, 0.1);
    this.tv = { mat, ctx: canvas.getContext("2d")!, tex, ch: 0, t: 0, pos: this.tf(x, y + 1, z + 0.9) };
    this.lamps.push({ id: "tvlamp", room: "tv", pos: this.tf(x, y + 0.9, z + 0.8), mat: null, on: false, lit: 0, I: 5, color: 0x8fb4ff, dist: 7 });
    this.custom("tv", g); void hb;
  }
  setTV(ch: number) {
    this.tv.ch = ch;
    if (ch === 0) { this.tv.mat.map = null; this.tv.mat.color.set(0x050505); this.tv.mat.needsUpdate = true; }
    else { this.tv.mat.map = this.tv.tex; this.tv.mat.color.set(0xffffff); this.tv.mat.needsUpdate = true; }
    const l = this.lamps.find((q) => q.id === "tvlamp")!; l.on = ch > 0 && this.power; audio.setTV(ch > 0 && this.power, this.tv.pos);
  }
  private drawTV(dt: number) {
    const t = this.tv; if (t.ch === 0) return; t.t += dt; if (t.t < 0.1) return; t.t = 0;
    const c = t.ctx, W = 256, H = 144, now = performance.now() / 1000;
    if (t.ch === 1) {
      const gr = c.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "#143a6b"); gr.addColorStop(1, "#0a1a33"); c.fillStyle = gr; c.fillRect(0, 0, W, H);
      c.fillStyle = "#c9a37c"; c.beginPath(); c.arc(70, 52, 14, 0, 7); c.fill(); c.fillStyle = "#2b3a52"; c.fillRect(48, 68, 44, 60);
      c.fillStyle = "#c61d23"; c.fillRect(0, 100, W, 22); c.fillStyle = "#fff"; c.font = "bold 11px sans-serif"; c.fillText("LARKSPUR 6 NEWS — BREAKING", 8, 114);
      c.fillStyle = "#e9e9e9"; c.fillRect(0, 122, W, 22); c.fillStyle = "#111"; c.font = "10px sans-serif";
      const tx = "Sheriff asks residents on Old Mill Road to report anyone seen camping near private property • Heavy storms expected Friday night • "; const off = (now * 40) % 520;
      c.fillText(tx, 8 - off, 136); c.fillText(tx, 8 - off + 520, 136);
    } else {
      const img = c.createImageData(W, H); for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; } c.putImageData(img, 0, 0);
      c.fillStyle = "rgba(0,0,0,.5)"; c.fillRect(0, 0, W, 16); c.fillStyle = "#9f9"; c.font = "10px monospace"; c.fillText("CH 03   NO SIGNAL", 6, 11);
    }
    t.tex.needsUpdate = true;
  }

  // ---------- windows ----------
  win(id: string, axis: "x" | "z", c: number, fixed: number, fy: number, w: number, h: number, sill: number, room: string, out: 1 | -1, interactive: boolean) {
    const y0 = fy + sill;
    const t = 0.07;
    const bar = (cx: number, cy: number, sx: number, sy: number) => axis === "x" ? this.B(cx, cy - sy / 2, fixed, sx, sy, 0.13, M.trim) : this.B(fixed, cy - sy / 2, cx, 0.13, sy, sx, M.trim);
    bar(c - w / 2 + t / 2, y0 + h / 2 + 0, t, h); bar(c + w / 2 - t / 2, y0 + h / 2, t, h);
    bar(c, y0 + t / 2 + 0.0 + h, w, t); bar(c, y0 + t, w, t * 1.4);
    bar(c, y0 + h / 2 + t, 0.035, h); bar(c, y0 + h / 2 + t / 2, w, 0.035);
    // sill
    if (axis === "x") this.B(c, y0 - 0.04, fixed + out * 0.12, w + 0.2, 0.05, 0.22, M.trim); else this.B(fixed + out * 0.12, y0 - 0.04, c, 0.22, 0.05, w + 0.2, M.trim);
    const gl = new THREE.PlaneGeometry(w - 0.1, h - 0.1); const gw = gl.clone();
    if (axis === "x") { gl.translate(c, y0 + h / 2, fixed); if (out < 0) gw.rotateY(Math.PI); gw.translate(c, y0 + h / 2, fixed - out * 0.1); }
    else { gl.rotateY(Math.PI / 2); gl.translate(fixed, y0 + h / 2, c); gw.rotateY(out * Math.PI / 2); gw.translate(fixed - out * 0.1, y0 + h / 2, c); }
    this.root.add(new THREE.Mesh(gw, glowMats[room] ?? glowMats.hall));
    const glm = new THREE.Mesh(gl, M.glass); glm.renderOrder = 2; this.root.add(glm); gl.computeBoundingSphere();
    const col: Collider = axis === "x" ? { x0: c - w / 2, x1: c + w / 2, z0: fixed - 0.1, z1: fixed + 0.1, y0: y0, y1: y0 + h, wall: false, door: false, active: true }
      : { x0: fixed - 0.1, x1: fixed + 0.1, z0: c - w / 2, z1: c + w / 2, y0: y0, y1: y0 + h, wall: false, door: false, active: true };
    this.colliders.push(col);
    if (interactive) {
      const g = new THREE.Group(); this.root.add(g);
      const bm = new THREE.Mesh(new THREE.BoxGeometry(axis === "x" ? 0.2 : 0.05, 0.04, axis === "x" ? 0.05 : 0.2), new THREE.MeshStandardMaterial({ color: 0x38a14a, emissive: 0x112211 }));
      const ix = axis === "x" ? c : fixed - out * 0.08, iz = axis === "x" ? fixed - out * 0.08 : c;
      bm.position.set(ix, y0 + h * 0.45, iz); g.add(bm);
      const hb = this.hitBox(axis === "x" ? w * 0.8 : 0.2, 0.7, axis === "x" ? 0.2 : w * 0.8, g, ix, y0 + h * 0.5, iz);
      this.wins[id] = { locked: true, bar: bm }; (bm.material as THREE.MeshStandardMaterial).color.set(0xb02a2a);
      this.reg({
        id, objs: [g], label: () => (this.wins[id].locked ? "Unlock window" : "Lock window"),
        use: () => { const s = this.wins[id]; s.locked = !s.locked; (s.bar.material as THREE.MeshStandardMaterial).color.set(s.locked ? 0xb02a2a : 0x38a14a); audio.lock(bm.position); this.onNoise(bm.position, 3); },
      }); void hb;
    }
  }

  // ---------- walls ----------
  wall(axis: "x" | "z", pos: number, a: number, b: number, y0: number, h: number, ops: { c: number; w: number; y?: number; h?: number }[], mA: THREE.Material, mB: THREE.Material, t = 0.15) {
    const seg = (p0: number, p1: number, ya: number, yb: number, col: boolean) => {
      if (p1 - p0 < 0.001 || yb - ya < 0.001) return;
      const mid = (p0 + p1) / 2, len = p1 - p0;
      if (axis === "x") { this.B(mid, ya, pos - t / 4, len, yb - ya, t / 2, mA); this.B(mid, ya, pos + t / 4, len, yb - ya, t / 2, mB); if (col) this.addCol(p0, p1, pos - t / 2, pos + t / 2, ya, yb, true); }
      else { this.B(pos - t / 4, ya, mid, t / 2, yb - ya, len, mA); this.B(pos + t / 4, ya, mid, t / 2, yb - ya, len, mB); if (col) this.addCol(pos - t / 2, pos + t / 2, p0, p1, ya, yb, true); }
    };
    const list = [...ops].sort((p, q) => p.c - q.c); let cur = a;
    for (const o of list) {
      const lo = o.c - o.w / 2, hi = o.c + o.w / 2, sy = o.y ?? 0, top = sy + (o.h ?? 2.1);
      seg(cur, lo, y0, y0 + h, true);
      if (sy > 0) seg(lo, hi, y0, y0 + sy, true);
      if (top < h) seg(lo, hi, y0 + top, y0 + h, false);
      cur = hi;
    }
    seg(cur, b, y0, y0 + h, true);
  }
  slab(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, m: THREE.Material) { this.B((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, m); }

  // ---------- furniture ----------
  sofa(x: number, z: number, q: number, mat: THREE.Material, w = 2.2) {
    this.push(x, 0, z, q);
    this.B(0, 0.1, 0, w, 0.3, 0.9, M.wood, true); this.B(0, 0.4, -0.38, w, 0.5, 0.18, mat, true);
    for (const s of [-1, 1]) this.B(s * (w / 2 - 0.1), 0.4, 0, 0.2, 0.28, 0.9, mat);
    const n = Math.round(w / 0.7); for (let i = 0; i < n; i++) this.B(-w / 2 + 0.2 + (i + 0.5) * ((w - 0.4) / n), 0.4, 0.05, (w - 0.4) / n - 0.02, 0.14, 0.7, mat);
    this.pop();
  }
  chair(x: number, z: number, q: number, mat: THREE.Material = M.fabricBeige) {
    this.push(x, 0, z, q);
    this.B(0, 0.44, 0, 0.42, 0.06, 0.42, mat, true); this.B(0, 0.5, -0.19, 0.42, 0.45, 0.05, M.woodLight);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.B(a * 0.18, 0, b * 0.18, 0.04, 0.44, 0.04, M.woodLight);
    this.pop();
  }
  table(x: number, z: number, w: number, d: number, h: number, q: number, mat: THREE.Material = M.woodLight) {
    this.push(x, 0, z, q);
    this.B(0, h - 0.05, 0, w, 0.05, d, mat, true);
    for (const a of [-1, 1]) for (const b of [-1, 1]) this.B(a * (w / 2 - 0.06), 0, b * (d / 2 - 0.06), 0.06, h - 0.05, 0.06, mat);
    this.pop();
  }
  bed(x: number, z: number, q: number, w: number, l: number, sheet: THREE.Material) {
    this.push(x, 0, z, q);
    this.B(0, 0.15, 0, w, 0.25, l, M.wood, true); this.B(0, 0.4, 0.05, w - 0.06, 0.2, l - 0.14, sheet);
    this.B(0, 0.1, -l / 2 - 0.04, w + 0.1, 1.0, 0.08, M.wood, true);
    this.B(-w / 4, 0.6, -l / 2 + 0.3, w / 2 - 0.1, 0.12, 0.38, M.fabricWhite); if (w > 1.5) this.B(w / 4, 0.6, -l / 2 + 0.3, w / 2 - 0.1, 0.12, 0.38, M.fabricWhite);
    this.B(0, 0.6, l / 2 - 0.5, w - 0.04, 0.03, 0.9, M.fabricGray);
    this.pop();
  }
  shelf(x: number, z: number, q: number, w: number, h: number, d = 0.32, rows = 5) {
    this.push(x, 0, z, q);
    this.B(0, 0, -d / 2 + 0.01, w, h, 0.02, M.wood); this.B(-w / 2 + 0.02, 0, 0, 0.04, h, d, M.wood, true); this.B(w / 2 - 0.02, 0, 0, 0.04, h, d, M.wood, true);
    this.B(0, 0, 0, w, 0.04, d, M.wood); this.B(0, h - 0.04, 0, w, 0.04, d, M.wood);
    const bm = [M.book1, M.book2, M.book3, M.book4];
    for (let r = 1; r < rows; r++) {
      const y = (h / rows) * r; this.B(0, y, 0, w - 0.06, 0.03, d, M.wood);
      let xx = -w / 2 + 0.07; while (xx < w / 2 - 0.12) { const bw = 0.03 + this.rand() * 0.035, bh = (h / rows) * (0.55 + this.rand() * 0.35); if (this.rand() > 0.12) this.B(xx + bw / 2, y + 0.03, 0, bw, bh, d * 0.7, bm[Math.floor(this.rand() * 4)]); xx += bw + 0.004; }
    }
    this.pop();
  }
  frame(x: number, y: number, z: number, w: number, h: number, q: number, col: number) {
    this.push(x, y, z, q);
    this.B(0, 0, 0, w, h, 0.03, M.wood);
    const pm = new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 }); this.B(0, 0.04, 0.012, w - 0.08, h - 0.08, 0.02, pm);
    this.pop();
  }
  plantObj(id: string, x: number, z: number) {
    const g = this.grp(x, 0, z);
    this.dm(new THREE.CylinderGeometry(0.2, 0.15, 0.32, 10), M.pot, 0, 0.16, 0, g);
    this.dm(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 10), M.soil, 0, 0.32, 0, g);
    for (let i = 0; i < 9; i++) { const a = i * 0.7; const l = this.dm(new THREE.ConeGeometry(0.1, 0.7, 4), M.plant, Math.cos(a) * 0.1, 0.65, Math.sin(a) * 0.1, g); l.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); }
    this.hitBox(0.6, 1.1, 0.6, g, 0, 0.6, 0);
    this.addColAbs(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 0, 0.5);
    this.custom(id, g);
  }
  addColAbs(x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) { this.colliders.push({ x0, x1, z0, z1, y0: this.py + y0, y1: this.py + y1, wall: false, door: false, active: true }); }
  wardrobe(id: string, x: number, z: number, q: number) {
    this.push(x, 0, z, q);
    const w = 1.5, d = 0.6, h = 2.1;
    this.B(0, 0, -d / 2 + 0.015, w, h, 0.03, M.wood); this.B(-w / 2 + 0.015, 0, 0, 0.03, h, d, M.wood); this.B(w / 2 - 0.015, 0, 0, 0.03, h, d, M.wood);
    this.B(0, h - 0.03, 0, w, 0.03, d, M.wood); this.B(0, 0, 0, w, 0.04, d, M.wood); this.B(0, 1.65, 0, 0.02, 0.02, d - 0.1, M.steel);
    const cl = [M.fabricBlue, M.fabricRed, M.fabricGray, M.fabricBeige, M.clothDark];
    for (let i = 0; i < 9; i++) this.B(-w / 2 + 0.15 + i * 0.15, 0.8, -0.05, 0.05, 0.85, 0.3, cl[i % cl.length]);
    this.addCol(-w / 2, w / 2, -d / 2, d / 2, 0, h);
    const s = this.swing(id, "wardrobe", -w / 2, 0.02, d / 2, w - 0.01, h - 0.04, 1, M.wood);
    const exit = this.tf(0, 0, d / 2 + 0.55);
    const pos = this.tf(0, 0, 0.0);
    this.hides[id] = { id, pos, exit, yaw: this.ang + Math.PI, door: s.m, leaf: s.leaf };
    const inter = this.inters.find((i) => i.id === id)!;
    inter.label2 = () => (G.hidden ? null : "Hide inside"); inter.use2 = () => story.hide(id);
    this.pop();
  }

  // ---------- BUILD ----------
  build() {
    const Wall = M.wallpaper, PW = M.paintWhite, PS = M.paintSage, PB = M.paintBlue, PR = M.paintRose, PG = M.paintGarage, SD = M.siding, BT = M.bathTile;
    const FL = M.woodFloor;
    this.root.name = "world";
    // ground
    const gp = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), M.grass); gp.rotation.x = -Math.PI / 2; gp.position.y = -0.02; gp.receiveShadow = true; this.root.add(gp);
    M.grass.map!.repeat.set(125, 125);

    // floors
    const f = (x0: number, x1: number, z0: number, z1: number, m: THREE.Material) => this.slab(x0, x1, z0, z1, -0.3, 0, m);
    f(-8, -1, 0, 6, FL); f(-8, -1, -6, 0, M.tile); f(-1, 3, -6, 6, FL); f(3, 8, 0, 6, FL); f(3, 8, -6, 0, M.tile); f(8, 15, -6, 3, M.concrete);
    // ceilings + upper floors (hall with stair opening)
    const sl = (x0: number, x1: number, z0: number, z1: number, up: THREE.Material) => { this.slab(x0, x1, z0, z1, 2.7, 2.8, M.ceiling); this.slab(x0, x1, z0, z1, 2.8, 2.9, up); };
    sl(-8, -1, 0, 6, M.carpet); sl(-8, -1, -3, 0, M.carpet); sl(-8, -1, -6, -3, BT); sl(3, 8, 0, 6, FL); sl(3, 8, -6, 0, FL);
    sl(-1, 1.7, -6, 6, FL); sl(1.7, 3, -6, -0.3, FL); sl(1.7, 3, 4.2, 6, FL);
    this.slab(8, 15, -6, 3, 2.7, 2.8, M.ceiling); this.slab(7.6, 15.4, -6.4, 3.4, 2.85, 3.05, M.roof);
    this.slab(-8.3, 8.3, -6.3, 6.3, 5.6, 5.7, M.ceiling);

    // ----- ground-floor walls -----
    const H = 2.9, HI = 2.7;
    this.wall("x", 6, -8, -1, 0, H, [{ c: -5.5, w: 1.4, y: 0.9, h: 1.3 }, { c: -2.8, w: 1.4, y: 0.9, h: 1.3 }], Wall, SD, 0.25);
    this.wall("x", 6, -1, 3, 0, H, [{ c: 0.5, w: 1.1, h: 2.2 }], PW, SD, 0.25);
    this.wall("x", 6, 3, 8, 0, H, [{ c: 5.5, w: 1.6, y: 0.9, h: 1.3 }], PB, SD, 0.25);
    this.wall("x", -6, -8, -1, 0, H, [{ c: -5.5, w: 1.6, y: 1.0, h: 1.1 }, { c: -3, w: 1.2, y: 1.0, h: 1.1 }], SD, PS, 0.25);
    this.wall("x", -6, -1, 3, 0, H, [{ c: 0.5, w: 1.0, h: 2.1 }], SD, PW, 0.25);
    this.wall("x", -6, 3, 8, 0, H, [{ c: 5.5, w: 0.9, y: 1.2, h: 0.7 }], SD, PW, 0.25);
    this.wall("z", -8, 0, 6, 0, H, [{ c: 3, w: 1.6, y: 0.9, h: 1.3 }], SD, Wall, 0.25);
    this.wall("z", -8, -6, 0, 0, H, [{ c: -3, w: 1.4, y: 1.0, h: 1.1 }], SD, PS, 0.25);
    this.wall("z", 8, 3, 6, 0, H, [], PB, SD, 0.25);
    this.wall("z", 8, 0, 3, 0, H, [], PB, PG, 0.2);
    this.wall("z", 8, -6, 0, 0, H, [{ c: -3, w: 0.95, h: 2.1 }], PW, PG, 0.2);
    this.wall("x", 3, 8, 15, 0, H, [], PG, SD, 0.25);
    this.wall("z", 15, -6, 3, 0, H, [{ c: -1, w: 1.2, y: 1.2, h: 0.8 }], PG, SD, 0.25);
    this.wall("x", -6, 8, 15, 0, H, [{ c: 13, w: 0.95, h: 2.1 }], SD, PG, 0.25);
    this.wall("z", -1, 0, 6, 0, HI, [{ c: 3, w: 1.5, h: 2.2 }], Wall, PW);
    this.wall("z", -1, -6, 0, 0, HI, [{ c: -3, w: 1.4, h: 2.2 }], PS, PW);
    this.wall("x", 0, -8, -1, 0, HI, [], PS, Wall);
    this.wall("z", 3, 0, 6, 0, HI, [{ c: 5.1, w: 0.95, h: 2.1 }], PW, PB);
    this.wall("z", 3, -6, 0, 0, HI, [{ c: -3, w: 0.95, h: 2.1 }], PW, PW);
    this.wall("x", 0, 3, 8, 0, HI, [], PW, PB);
    // ----- upper floor walls -----
    const U = 2.9, HU = 2.8, HUI = 2.7;
    this.wall("x", 6, -8, -1, U, HU, [{ c: -5.5, w: 1.4, y: 0.9, h: 1.3 }, { c: -2.8, w: 1.4, y: 0.9, h: 1.3 }], PR, SD, 0.25);
    this.wall("x", 6, -1, 3, U, HU, [{ c: 0.5, w: 1.2, y: 0.8, h: 1.4 }], PW, SD, 0.25);
    this.wall("x", 6, 3, 8, U, HU, [{ c: 5.5, w: 1.6, y: 0.9, h: 1.3 }], PB, SD, 0.25);
    this.wall("x", -6, -8, -1, U, HU, [{ c: -6.6, w: 0.7, y: 1.3, h: 0.7 }], SD, BT, 0.25);
    this.wall("x", -6, -1, 3, U, HU, [{ c: 0.5, w: 1.0, y: 0.8, h: 1.4 }], SD, PW, 0.25);
    this.wall("x", -6, 3, 8, U, HU, [{ c: 5.5, w: 0.9, y: 1.2, h: 0.7 }], SD, PW, 0.25);
    this.wall("z", -8, 0, 6, U, HU, [{ c: 3, w: 1.6, y: 0.9, h: 1.3 }], SD, PR, 0.25);
    this.wall("z", -8, -3, 0, U, HU, [{ c: -1.5, w: 1.2, y: 0.9, h: 1.3 }], SD, PB, 0.25);
    this.wall("z", -8, -6, -3, U, HU, [], SD, BT, 0.25);
    this.wall("z", 8, 0, 6, U, HU, [], PB, SD, 0.25);
    this.wall("z", 8, -6, 0, U, HU, [], PW, SD, 0.25);
    this.wall("z", -1, 0, 6, U, HUI, [{ c: 3, w: 0.95, h: 2.1 }], PR, PW);
    this.wall("z", -1, -3, 0, U, HUI, [{ c: -1.5, w: 0.95, h: 2.1 }], PB, PW);
    this.wall("z", -1, -6, -3, U, HUI, [{ c: -4.5, w: 0.95, h: 2.1 }], BT, PW);
    this.wall("x", 0, -8, -1, U, HUI, [], PB, PR);
    this.wall("x", -3, -8, -1, U, HUI, [], BT, PB);
    this.wall("z", 3, 0, 6, U, HUI, [{ c: 5.1, w: 0.95, h: 2.1 }], PW, PB);
    this.wall("z", 3, -6, 0, U, HUI, [{ c: -3, w: 0.95, h: 2.1 }], PW, PW);
    this.wall("x", 0, 3, 8, U, HUI, [], PW, PB);

    // ----- windows -----
    const wl: [string, "x" | "z", number, number, number, number, number, string, 1 | -1, boolean][] = [
      ["w_liv1", "x", -5.5, 6, 1.4, 1.3, 0.9, "living", 1, true], ["w_liv2", "x", -2.8, 6, 1.4, 1.3, 0.9, "living", 1, true], ["w_liv3", "z", 3, -8, 1.6, 1.3, 0.9, "living", -1, true],
      ["w_den", "x", 5.5, 6, 1.6, 1.3, 0.9, "den", 1, true], ["w_kit1", "x", -5.5, -6, 1.6, 1.1, 1.0, "kitchen", -1, true], ["w_kit2", "x", -3, -6, 1.2, 1.1, 1.0, "kitchen", -1, true],
      ["w_kit3", "z", -3, -8, 1.4, 1.1, 1.0, "kitchen", -1, true], ["w_lau", "x", 5.5, -6, 0.9, 0.7, 1.2, "laundry", -1, true], ["w_gar", "z", -1, 15, 1.2, 0.8, 1.2, "garage", 1, true],
    ];
    for (const a of wl) this.win(a[0], a[1], a[2], a[3], 0, a[4], a[5], a[6], a[7], a[8], a[9]);
    const wu: [string, "x" | "z", number, number, number, number, number, string, 1 | -1][] = [
      ["u1", "x", -5.5, 6, 1.4, 1.3, 0.9, "master", 1], ["u2", "x", -2.8, 6, 1.4, 1.3, 0.9, "master", 1], ["u3", "z", 3, -8, 1.6, 1.3, 0.9, "master", -1],
      ["u4", "x", 0.5, 6, 1.2, 1.4, 0.8, "uphall", 1], ["u5", "x", 0.5, -6, 1.0, 1.4, 0.8, "uphall", -1], ["u6", "x", 5.5, 6, 1.6, 1.3, 0.9, "office", 1],
      ["u7", "x", -6.6, -6, 0.7, 0.7, 1.3, "bath", -1], ["u8", "x", 5.5, -6, 0.9, 0.7, 1.2, "storage", -1], ["u9", "z", -1.5, -8, 1.2, 1.3, 0.9, "guest", -1],
    ];
    for (const a of wu) this.win(a[0], a[1], a[2], a[3], 2.9, a[4], a[5], a[6], a[7], a[8], false);

    // ----- doors -----
    this.door("door_front", "front door", "x", 0.5, 6, 0, -1, { w: 1.0, lockable: true, hinge: 1, mat: M.paintBlue });
    this.door("door_back", "back door", "x", 0.5, -6, 0, 1, { w: 0.95, lockable: true, hinge: -1, mat: M.paintBlue });
    this.door("door_den", "door", "z", 3, 5.1, 0, 1, { w: 0.9 });
    this.door("door_laundry", "door", "z", 3, -3, 0, 1, { w: 0.9 });
    this.door("door_garage", "garage door", "z", 8, -3, 0, 1, { w: 0.9, hinge: -1 });
    this.door("door_gside", "side door", "x", 13, -6, 0, 1, { w: 0.9, lockable: true, bolted: true, hinge: -1 });
    this.door("door_master", "bedroom door", "z", -1, 3, 2.9, -1, { w: 0.9 });
    this.door("door_guest", "guest room door", "z", -1, -1.5, 2.9, -1, { w: 0.9 });
    this.door("door_bath", "bathroom door", "z", -1, -4.5, 2.9, -1, { w: 0.9 });
    this.door("door_office", "office door", "z", 3, 5.1, 2.9, 1, { w: 0.9 });
    this.door("door_storage", "storage door", "z", 3, -3, 2.9, 1, { w: 0.9 });
    // garage overhead door (visual)
    this.B(11.6, 0, 3.15, 4.9, 2.4, 0.08, M.garageDoor); for (let i = 1; i < 4; i++) this.B(11.6, i * 0.6, 3.2, 4.9, 0.03, 0.03, M.paintGarage);

    // ----- stairs -----
    for (let i = 0; i < 16; i++) this.B(2.35, 0, 4.2 - 0.28 * (i + 0.5), 1.3, 0.18125 * (i + 1), 0.28, M.wood);
    this.colliders.push({ x0: 1.62, x1: 1.78, z0: -0.3, z1: 4.2, y0: 0, y1: 4.6, wall: false, door: false, active: true });
    this.colliders.push({ x0: 1.7, x1: 3, z0: 4.15, z1: 4.25, y0: 2.9, y1: 4.1, wall: false, door: false, active: true });
    {
      const ang = Math.atan(2.9 / 4.48), L = Math.hypot(2.9, 4.48);
      const rg = new THREE.BoxGeometry(0.06, 0.06, L); rg.rotateX(ang); rg.translate(1.72, 0.95 + 1.45, 1.96); this.push(0, 0, 0); this.place(rg, M.wood); this.pop();
      for (let i = 0; i < 8; i++) { const zz = 4.2 - 0.28 * (2 * i + 1); const top = 0.18125 * (2 * i + 1); this.B(1.72, top, zz, 0.04, 0.9, 0.04, M.wood); }
      this.B(1.72, 3.75, 1.95, 0.06, 0.06, 4.5, M.wood); for (let i = 0; i < 6; i++) this.B(1.72, 2.9, -0.2 + i * 0.85, 0.04, 0.88, 0.04, M.wood);
      this.B(2.35, 3.75, 4.2, 1.3, 0.06, 0.06, M.wood); this.B(1.72, 2.9, 4.2, 0.05, 0.88, 0.05, M.wood); this.B(2.95, 2.9, 4.2, 0.05, 0.88, 0.05, M.wood);
    }

    this.groundRooms(); this.upperRooms(); this.exterior();
    this.objs.frame_up = this.objs.frame_up ?? new THREE.Object3D();
  }

  groundRooms() {
    const LIV = "living", KIT = "kitchen", HALL = "hall";
    // LIVING
    this.B(-5.5, 0, 2.3, 3.8, 0.02, 2.8, M.rug);
    this.tvSet(-5.5, 0, 0.3);
    this.sofa(-5.5, 3.7, 2, M.fabricGray); this.table(-5.5, 1.9, 1.1, 0.6, 0.4, 0);
    this.push(-2.5, 0, 1.7, 3); this.B(0, 0.1, 0, 0.8, 0.3, 0.8, M.wood, true); this.B(0, 0.4, -0.32, 0.8, 0.5, 0.15, M.fabricRed, true); this.B(0, 0.4, 0.05, 0.6, 0.14, 0.6, M.fabricRed); for (const s of [-1, 1]) this.B(s * 0.35, 0.4, 0, 0.12, 0.25, 0.8, M.fabricRed); this.pop();
    this.push(-7.4, 0, 2.9); this.B(0, 0, 0, 0.5, 0.55, 0.5, M.wood, true); this.pop(); this.lamp("l_liv_table", LIV, -7.4, 0.55, 2.9, "table");
    this.lamp("l_liv_floor", LIV, -1.5, 0, 1.0, "floor"); this.lamp("l_liv_ceil", LIV, -4.5, 2.7, 3.0, "ceiling", { I: 16 });
    this.shelf(-7.75, 5.0, 1, 1.4, 1.9);
    this.plantObj("plant_living", -1.6, 5.4);
    this.B(-2.6, 0, 0.3, 1.6, 0.85, 0.45, M.wood, true);
    { const g = this.grp(-2.6, 0.85, 0.35); this.dm(new THREE.BoxGeometry(0.24, 0.02, 0.3), M.wood, 0, 0.01, 0, g); this.hitBox(0.35, 0.2, 0.4, g, 0, 0.1, 0); this.custom("frame_turned", g); }
    this.frame(-5.5, 1.5, 0.1, 0.9, 0.6, 0, 0x4a6a7a); this.frame(-7.9, 1.6, 1.5, 0.5, 0.7, 1, 0x7a5a3a); this.frame(-3.5, 1.5, 0.1, 0.5, 0.4, 0, 0x8a8a7a);
    this.sw("sw_living", [LIV], -1.09, 1.3, 1.5, true);
    // KITCHEN
    this.B(-5.0, 0, -5.67, 5.4, 0.88, 0.62, M.paintWhite, true); this.B(-5.0, 0.88, -5.65, 5.4, 0.04, 0.66, M.woodLight);
    this.B(-3.9, 0.9, -5.65, 0.8, 0.02, 0.5, M.steel); this.C(-3.9, 0.9, -5.85, 0.015, 0.015, 0.28, M.steel, 6);
    this.B(-6.3, 0, -5.62, 0.76, 0.9, 0.64, M.steel, true); for (const a of [-1, 1]) for (const b of [-1, 1]) this.C(-6.3 + a * 0.18, 0.9, -5.62 + b * 0.16, 0.09, 0.09, 0.02, M.black, 10);
    this.B(-7.65, 0, -3.05, 0.62, 0.88, 3.7, M.paintWhite, true); this.B(-7.65, 0.88, -3.05, 0.66, 0.04, 3.7, M.woodLight);
    this.push(0, 0, 0); const jd = this.drawerAt("drawer_junk", "junk drawer", -7.33, 0.55, -1.8, 1); this.pop();
    { const pg = this.grpIn(jd.g, 0, 0.04, 0.12); this.dm(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 8), M.metal, 0, 0, 0, pg); this.dm(new THREE.BoxGeometry(0.12, 0.012, 0.03), M.metal, 0.07, 0, 0, pg); this.hitBox(0.3, 0.1, 0.3, pg);
      this.pickup("p_deskkey", "desk_key", "small brass key", pg, jd.m); }
    this.push(-1.6, 0, -5.45); this.B(0, 0, 0, 0.9, 1.85, 0.75, M.steel, true); this.B(0.36, 0.7, 0.39, 0.03, 0.6, 0.03, M.black); this.B(0.36, 1.2, 0.39, 0.03, 0.4, 0.03, M.black); this.B(0, 1.25, 0.378, 0.88, 0.01, 0.01, M.black);
    { const g = this.grp(0, 1.45, 0.385); this.dm(new THREE.PlaneGeometry(0.22, 0.3), M.paperObj, 0, 0, 0, g); this.hitBox(0.3, 0.4, 0.1, g); this.custom("note_fridge", g); }
    this.pop();
    this.table(-4.4, -2.6, 1.8, 0.95, 0.76, 0); this.chair(-4.95, -1.75, 2); this.chair(-3.85, -1.75, 2); this.chair(-4.95, -3.45, 0); this.chair(-3.85, -3.45, 0);
    this.B(-4.4, 0.76, -2.6, 0.5, 0.02, 0.3, M.fabricWhite);
    this.lamp("l_kit_pend", KIT, -4.4, 2.7, -2.6, "ceiling", { I: 20 }); this.lamp("l_kit_ceil", KIT, -2.8, 2.7, -4.8, "ceiling", { I: 14 });
    { const g = this.grp(-1.6, 0, -1.3); this.dm(new THREE.CylinderGeometry(0.12, 0.09, 0.07, 10), M.steel, -0.16, 0.035, 0, g); this.dm(new THREE.CylinderGeometry(0.12, 0.09, 0.07, 10), M.steel, 0.16, 0.035, 0, g);
      const fm = this.dm(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 10), M.cardboard, 0.16, 0.06, 0, g); fm.visible = false; this.objs.bowlFood = fm; this.dm(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 10), M.water, -0.16, 0.05, 0, g); this.hitBox(0.6, 0.2, 0.3, g, 0, 0.1, 0); this.custom("bowl", g); }
    { const g = this.grp(-1.45, 0, -0.55); this.dm(new THREE.BoxGeometry(0.4, 0.6, 0.22), M.cardboard, 0, 0.3, 0, g); this.dm(new THREE.BoxGeometry(0.3, 0.2, 0.01), M.fabricRed, 0, 0.35, 0.115, g); this.hitBox(0.5, 0.7, 0.4, g, 0, 0.35, 0); this.custom("foodbag", g); }
    { const g = this.grp(-7.2, 0, -0.7); this.dm(new THREE.SphereGeometry(0.28, 8, 7), M.black, 0, 0.28, 0, g); this.hitBox(0.6, 0.6, 0.6, g, 0, 0.3, 0); this.pickup("p_trash", "trash", "trash bag", g); }
    { const g = this.grp(-2.5, 0.92, -5.5); this.dm(new THREE.BoxGeometry(0.1, 0.1, 0.08), M.white, 0, 0.05, 0, g); this.dm(new THREE.BoxGeometry(0.04, 0.005, 0.2), M.black, 0.1, 0.002, 0.1, g); this.hitBox(0.3, 0.2, 0.3, g, 0, 0.1, 0.05); this.custom("charger", g);
      const k = this.grp(-3.0, 0.92, -5.4); this.dm(new THREE.TorusGeometry(0.04, 0.008, 6, 12), M.metal, 0, 0.03, 0, k); this.dm(new THREE.BoxGeometry(0.03, 0.01, 0.07), M.metal, 0.04, 0.01, 0.03, k); this.dm(new THREE.BoxGeometry(0.06, 0.02, 0.1), M.black, -0.05, 0.01, 0, k); this.hitBox(0.3, 0.15, 0.3, k, 0, 0.05, 0); this.pickup("p_keys", "keys", "your keys", k, undefined, false); }
    this.sw("sw_kitchen", [KIT], -1.09, 1.3, -1.6, true);
    this.frame(-7.9, 1.7, -5.0, 0.6, 0.5, 1, 0x9a8a5a);
    // HALL
    this.B(0.5, 0, 0, 1.1, 0.02, 9.5, M.rug);
    this.push(-0.7, 0, 5.0, 1); this.B(0, 0, 0, 1.2, 0.8, 0.4, M.wood, true); this.C(0, 0.8, 0, 0.14, 0.1, 0.06, M.steel); this.pop();
    this.B(-0.94, 1.3, 5.0, 0.03, 0.9, 0.7, M.mirror);
    this.C(2.6, 0, 5.5, 0.15, 0.13, 0.55, M.metal, 10, true);
    this.frame(2.9, 1.5, -3.8, 0.4, 0.5, 3, 0x6a6a5a); this.frame(2.9, 1.5, -4.6, 0.5, 0.4, 3, 0x5a6a7a);
    this.lamp("l_hall1", HALL, 0.5, 2.7, 3.2, "ceiling"); this.lamp("l_hall2", HALL, 0.5, 2.7, -3.0, "ceiling");
    this.sw("sw_hall", [HALL], 1.6, 1.3, 5.91, false); this.sw("sw_back", ["back"], 1.5, 1.3, -5.91, false);
    { this.push(1.2, 0, -4.9, 2); const g = this.grp(0, 0, 0); this.dm(new THREE.BoxGeometry(0.42, 0.06, 0.42), M.fabricBeige, 0, 0.44, 0, g); this.dm(new THREE.BoxGeometry(0.42, 0.45, 0.05), M.woodLight, 0, 0.7, -0.19, g);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.dm(new THREE.BoxGeometry(0.04, 0.44, 0.04), M.woodLight, a * 0.18, 0.22, b * 0.18, g);
      this.hitBox(0.6, 1, 0.6, g, 0, 0.5, 0); this.pop(); g.visible = false; this.objs.chair_odd = g; this.custom("chair_odd", g); }
    // DEN
    this.B(5.5, 0, 3.0, 3.6, 0.02, 3.2, M.rug); this.sofa(5.5, 0.6, 0, M.fabricBlue, 2.0);
    this.push(7.65, 0, 2.9, 3); this.B(0, 0, 0, 1.5, 1.1, 0.6, M.black, true); this.B(0, 0.75, 0.33, 1.3, 0.05, 0.18, M.white); this.B(0, 1.1, -0.1, 1.5, 0.3, 0.3, M.black); this.pop();
    this.push(6.8, 0, 2.9, 3); this.B(0, 0.42, 0, 1.0, 0.07, 0.35, M.wood, true); this.B(-0.4, 0, 0, 0.06, 0.42, 0.3, M.wood); this.B(0.4, 0, 0, 0.06, 0.42, 0.3, M.wood); this.pop();
    this.push(7.2, 0, 0.9, 0); this.B(0, 0.1, 0, 0.8, 0.3, 0.8, M.wood, true); this.B(0, 0.4, -0.32, 0.8, 0.5, 0.15, M.fabricBeige, true); this.B(0, 0.4, 0.05, 0.6, 0.14, 0.6, M.fabricBeige); this.pop();
    this.plantObj("plant_den", 3.5, 0.6); this.lamp("l_den_floor", "den", 7.3, 0, 5.2, "floor", { I: 16 });
    this.shelf(7.8, 5.0, 3, 1.2, 1.9); this.sw("sw_den", ["den"], 3.09, 1.3, 4.1, true);
    this.frame(5.5, 1.6, 0.1, 1.0, 0.7, 0, 0x7a6a8a);
    // LAUNDRY
    this.B(7.45, 0, -5.6, 0.7, 0.95, 0.7, M.white, true); this.B(6.65, 0, -5.6, 0.7, 0.95, 0.7, M.white, true); this.C(7.45, 0.45, -5.24, 0.22, 0.22, 0.02, M.black, 12);
    this.B(4.0, 0, -5.6, 0.6, 0.85, 0.55, M.white, true); this.B(4.0, 0.85, -5.6, 0.55, 0.03, 0.5, M.steel);
    this.shelf(5.5, -0.25, 2, 2.2, 1.8, 0.35, 4);
    { const g = this.grp(5.2, 0.95, -0.4); this.dm(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 10), M.metal, 0, 0.1, 0, g); this.dm(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 5), M.metal, 0.14, 0.15, 0, g).rotation.z = 1; this.hitBox(0.4, 0.4, 0.4, g, 0, 0.15, 0); this.pickup("p_can", "can", "watering can", g); }
    this.B(4.0, 0, -0.5, 0.35, 0.3, 0.35, M.cardboard); this.C(7.4, 0, -1.2, 0.18, 0.16, 0.3, M.metal, 10);
    this.lamp("l_lau", "laundry", 5.5, 2.7, -3, "ceiling", { I: 16 }); this.sw("sw_laundry", ["laundry"], 3.09, 1.3, -1.9, true);
    // GARAGE
    this.B(11.2, 0, -1.2, 1.95, 1.3, 4.5, M.tarp, true); this.B(11.2, 1.0, -1.0, 1.5, 0.4, 2.4, M.tarp);
    this.B(11.0, 0, -5.55, 3.4, 0.9, 0.7, M.wood, true); this.B(11.0, 0.9, -5.55, 3.5, 0.05, 0.75, M.woodLight); this.B(10.2, 0.95, -5.5, 0.5, 0.2, 0.25, M.carBody); this.B(12.2, 0.95, -5.7, 0.2, 0.15, 0.2, M.black);
    this.shelf(14.75, -3.0, 3, 3.0, 2.0, 0.4, 4); this.B(9.0, 0, 1.8, 0.6, 0.5, 0.9, M.carBody, true); this.B(9.0, 0.5, 1.5, 0.05, 0.6, 0.05, M.black);
    this.B(9.6, 0, -5.0, 0.7, 0.5, 0.5, M.cardboard, true); this.B(13.5, 0, 1.0, 0.7, 0.9, 0.7, M.cardboard, true); this.B(14.3, 0, 1.4, 0.5, 0.5, 0.5, M.cardboard, true);
    this.lamp("l_gar", "garage", 11.5, 2.7, -1.5, "ceiling", { I: 20 }); this.sw("sw_garage", ["garage"], 8.09, 1.3, -1.8, true);
    // camp (day 3)
    { const g = this.grp(0, 0, 0); this.objs.camp = g; g.visible = false; this.dm(new THREE.BoxGeometry(0.75, 0.14, 1.9), M.sleepbag, 14.0, 0.07, -4.9, g);
      for (let i = 0; i < 4; i++) this.dm(new THREE.CylinderGeometry(0.04, 0.04, 0.1, 8), M.metal, 13.4 + i * 0.1, 0.05, -5.6, g); this.dm(new THREE.CylinderGeometry(0.05, 0.05, 0.25, 8), M.steel, 13.1, 0.12, -5.5, g);
      this.dm(new THREE.BoxGeometry(0.16, 0.1, 0.07), M.black, 13.7, 0.12, -5.8, g);
      const lg = new THREE.Group(); lg.position.set(13.5, 0.05, -4.6); this.dm(new THREE.BoxGeometry(0.16, 0.02, 0.22), M.paperObj, 0, 0.01, 0, lg); this.dm(new THREE.BoxGeometry(0.16, 0.01, 0.01), M.black, 0, 0.025, 0, lg); this.hitBox(0.4, 0.2, 0.4, lg, 0, 0.1, 0); g.add(lg); this.custom("camp_log", lg, () => g.visible);
    }
    // trash bins outdoors
    for (const [x, id] of [[15.6, "bin1"], [16.4, "bin2"]] as [number, string][]) { const g = this.grp(x, 0, 4.8); this.dm(new THREE.CylinderGeometry(0.33, 0.28, 0.9, 10), M.fabricGray, 0, 0.45, 0, g); this.dm(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 10), M.black, 0, 0.92, 0, g); this.hitBox(0.8, 1, 0.8, g, 0, 0.5, 0); this.addColAbs(x - 0.33, x + 0.33, 4.47, 5.13, 0, 0.95); this.custom(id, g); }
    this.lamp("l_porch", "porch", 0.5, 2.7, 6.6, "out", { I: 26 }); this.lamp("l_yard", "yard", 15.2, 3.0, 3.6, "out", { I: 24 }); this.lamp("l_back", "back", 0.5, 2.7, -6.5, "out", { I: 24 });
  }

  drawerAt(id: string, name: string, x: number, y: number, z: number, q: number) { this.push(x, 0, z, q); const r = this.drawer(id, name, 0, y, 0, 0.5, 0.18, 0.5); this.pop(); return r; }
  grpIn(parent: THREE.Object3D, x: number, y: number, z: number) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

  upperRooms() {
    this.push(0, 2.9, 0);
    const MA = "master", GU = "guest", BA = "bath", OF = "office", ST = "storage", UH = "uphall";
    // MASTER
    this.B(-5, 0, 3.0, 3.4, 0.02, 2.4, M.rug); this.bed(-5, 1.35, 0, 1.6, 2.1, M.fabricBlue);
    for (const x of [-6.2, -3.8]) { this.B(x, 0, 0.45, 0.5, 0.55, 0.4, M.wood, true); }
    this.lamp("l_ma1", MA, -6.2, 0.55, 0.45, "table"); this.lamp("l_ma2", MA, -3.8, 0.55, 0.45, "table");
    this.wardrobe("hide_master", -7.65, 4.9, 1);
    this.push(-2.2, 0, 5.65, 2); this.B(0, 0, 0, 1.6, 0.9, 0.5, M.wood, true); this.B(0, 0.9, 0, 0.3, 0.12, 0.2, M.woodLight); this.pop();
    this.frame(-5, 1.6, 0.1, 0.8, 0.6, 0, 0x6a7a8a); this.sw("sw_master", [MA], -1.09, 1.3, 4.6, true);
    // GUEST (Ethan)
    this.bed(-6.75, -1.5, 1, 1.4, 2.0, M.fabricGray);
    { const g = this.grp(-6.75, 0.3, -1.5); this.hitBox(2.0, 0.5, 1.4, g); this.custom("bed_guest", g); }
    this.push(-7.6, 0, -2.5); this.B(0, 0, 0, 0.45, 0.55, 0.5, M.wood, true); this.pop();
    this.lamp("l_gu", GU, -7.6, 0.55, -2.5, "table");
    { const dd = this.drawerAt("drawer_night", "nightstand drawer", -7.37, 0.3, -2.5, 1); const pg = this.grpIn(dd.g, 0, 0.04, 0.1); this.dm(new THREE.BoxGeometry(0.14, 0.01, 0.18), M.paperObj, 0, 0, 0, pg); this.hitBox(0.3, 0.1, 0.3, pg); this.pickup("p_guestnote", "", "folded card", pg, dd.m); }
    this.wardrobe("hide_guest", -3.8, -0.4, 2);
    this.table(-2.5, -2.55, 1.0, 0.5, 0.75, 0, M.woodLight); this.B(-2.3, 0.75, -2.55, 0.35, 0.3, 0.2, M.fabricBlue);
    this.B(-4.5, 0, -1.6, 1.8, 0.02, 1.4, M.rug); this.sw("sw_guest", [GU], -1.09, 1.3, -0.4, true);
    // BATH
    this.B(-7.0, 0, -5.4, 1.7, 0.55, 0.8, M.porcelain, true); this.B(-7.0, 0.5, -5.4, 1.5, 0.05, 0.62, M.water);
    this.B(-2.2, 0, -5.6, 0.4, 0.4, 0.6, M.porcelain, true); this.B(-2.2, 0.4, -5.8, 0.4, 0.4, 0.2, M.porcelain);
    this.B(-4.2, 0, -5.65, 0.9, 0.85, 0.5, M.wood, true); this.B(-4.2, 0.85, -5.65, 0.9, 0.04, 0.5, M.porcelain); this.B(-4.2, 1.2, -5.92, 0.8, 0.7, 0.03, M.mirror);
    this.B(-3.3, 0, -3.6, 0.9, 0.02, 0.5, M.fabricBlue);
    this.lamp("l_ba", BA, -4.4, 2.7, -4.5, "ceiling", { I: 16 }); this.sw("sw_bath", [BA], -1.09, 1.3, -3.4, true);
    // OFFICE
    this.B(5.5, 0, 3.0, 3.0, 0.02, 2.6, M.rug);
    this.B(5.5, 0, 5.4, 1.6, 0.04, 0.7, M.woodLight); this.B(4.8, 0, 5.4, 0.04, 0.75, 0.7, M.woodLight, true); this.B(6.2, 0, 5.4, 0.04, 0.75, 0.7, M.woodLight, true); this.B(5.5, 0.71, 5.4, 1.6, 0.04, 0.7, M.woodLight, true);
    this.B(5.5, 0.75, 5.62, 0.5, 0.3, 0.04, M.black); this.B(5.5, 0.75, 5.55, 0.1, 0.1, 0.1, M.black);
    { const g = this.grp(5.5, 1.0, 5.598); const sm = new THREE.MeshStandardMaterial({ color: 0x111, emissive: 0x335577, emissiveIntensity: 0.0 }); this.dm(new THREE.PlaneGeometry(0.46, 0.26), sm, 0, 0.0, -0.01, g).rotation.y = Math.PI; this.objs.monitor = g; (g as THREE.Object3D).userData.mat = sm; }
    { const dd = this.drawerAt("drawer_desk", "desk drawer", 5.0, 0.4, 5.05, 2); dd.m.locked = true; dd.m.key = "desk_key";
      const pg = this.grpIn(dd.g, 0, 0.04, 0.12); this.dm(new THREE.BoxGeometry(0.22, 0.02, 0.3), M.paperObj, 0, 0.01, 0, pg); this.dm(new THREE.BoxGeometry(0.2, 0.01, 0.01), M.black, 0, 0.025, 0.02, pg); this.hitBox(0.4, 0.15, 0.4, pg, 0, 0.05, 0);
      this.objs.letters_obj = pg; const iv = this.reg({ id: "letters", objs: [pg], label: () => (dd.m.cur > 0.6 && !G.flags.letters ? "Read bundle of letters" : dd.m.cur > 0.6 && G.flags.letters ? "Read letters again" : null), use: () => story.use("letters") }); void iv; }
    this.chair(5.5, 4.55, 0, M.leather); this.B(7.6, 0, 1.0, 0.5, 1.3, 0.6, M.steel, true); this.shelf(6.2, 0.25, 0, 1.6, 1.9);
    this.lamp("l_of", OF, 6.1, 0.75, 5.4, "table"); this.sw("sw_office", [OF], 3.09, 1.3, 3.8, true);
    this.frame(7.9, 1.6, 3.5, 0.8, 0.5, 3, 0x5a7a6a);
    // STORAGE
    this.B(4.6, 0, -1.2, 1.0, 0.6, 0.7, M.cardboard, true); this.B(4.6, 0.6, -1.2, 0.8, 0.5, 0.6, M.cardboard, true); this.B(7.3, 0, -1.0, 1.0, 0.9, 0.8, M.cardboard, true); this.B(6.2, 0, -1.2, 0.6, 0.5, 0.6, M.cardboard, true);
    this.push(7.2, 0, -5.0); this.B(0, 0.25, 0, 1.2, 0.04, 0.65, M.woodLight, true); for (const a of [-1, 1]) for (const b of [-1, 1]) this.B(a * 0.58, 0, b * 0.3, 0.05, 0.95, 0.05, M.woodLight); for (let i = -5; i <= 5; i++) { this.B(i * 0.1, 0.45, -0.3, 0.015, 0.45, 0.015, M.woodLight); this.B(i * 0.1, 0.45, 0.3, 0.015, 0.45, 0.015, M.woodLight); } this.pop();
    { const g = this.grp(4.3, 0, -5.4); this.dm(new THREE.BoxGeometry(0.7, 0.4, 0.5), M.cardboard, 0, 0.2, 0, g); this.dm(new THREE.BoxGeometry(0.4, 0.2, 0.01), M.paperObj, 0, 0.25, 0.255, g); this.hitBox(0.8, 0.5, 0.6, g, 0, 0.25, 0); this.custom("box_adopt", g); }
    this.lamp("l_st", ST, 5.5, 2.7, -3, "ceiling", { I: 14 }); this.sw("sw_storage", [ST], 3.09, 1.3, -4.3, true);
    // UP HALL
    this.B(0.35, 0, 0, 1.1, 0.02, 11, M.rug); this.plantObj("plant_up", -0.5, 5.3);
    this.lamp("l_uh1", UH, 0.5, 2.7, 3.2, "ceiling"); this.lamp("l_uh2", UH, 0.5, 2.7, -3.0, "ceiling");
    this.sw("sw_uphall", [UH], -0.91, 1.3, 0.8, true);
    this.frame(2.9, 1.5, -4.6, 0.6, 0.45, 3, 0x7a6a5a); this.frame(-0.9, 1.5, 1.6, 0.5, 0.65, 1, 0x6a5a6a);
    this.pop();
  }

  exterior() {
    // paths & road
    this.B(11.7, 0, 41.5, 5.0, 0.03, 77, M.concrete); this.B(0.5, 0, 43.5, 1.6, 0.03, 73, M.path); this.B(0.75, 0, 7.3, 4.6, 0.03, 2.6, M.concrete);
    this.B(0, 0, 84.5, 400, 0.03, 9, M.asphalt); for (let x = -90; x < 90; x += 6) this.B(x, 0.03, 84.5, 3, 0.01, 0.15, M.yellowLine);
    this.B(0.75, 0, -7.0, 3.6, 0.03, 2, M.concrete);
    // porch roof + columns
    this.B(0.75, 2.9, 7.4, 4.9, 0.14, 3.0, M.roof); for (const x of [-1.5, 3.0]) this.C(x, 0, 8.7, 0.09, 0.09, 2.9, M.trim, 8, true);
    this.B(0.75, 2.9, -7.2, 3.4, 0.12, 2.4, M.roof); for (const x of [-0.8, 2.3]) this.C(x, 0, -8.2, 0.07, 0.07, 2.9, M.trim, 8);
    // gable roof
    const th = 25 * Math.PI / 180, Lr = 6.7 / Math.cos(th), ry = 5.7 + 6.7 * Math.tan(th) / 2;
    for (const s of [1, -1]) { const g = new THREE.BoxGeometry(17.4, 0.2, Lr); g.rotateX(s * th); g.translate(0, ry + 0.1, s * 3.35); this.pushGeo(g, M.roof); }
    const sh = new THREE.Shape(); sh.moveTo(-6.3, 5.7); sh.lineTo(6.3, 5.7); sh.lineTo(0, 5.7 + 6.3 * Math.tan(th)); sh.closePath();
    for (const x of [8.2, -7.95]) { const g = new THREE.ExtrudeGeometry(sh, { depth: 0.25, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(x, 0, 0); this.pushGeo(g, M.siding); }
    this.B(-5, 5.0, -2.0, 0.9, 4.7, 0.9, M.brick);
    { const g = this.grp(0.3, 0.04, -7.0); this.dm(new THREE.BoxGeometry(0.12, 0.01, 0.15), M.paperObj, 0, 0, 0, g); this.dm(new THREE.BoxGeometry(0.12, 0.01, 0.15), M.paperObj, 0.14, 0, 0.04, g).rotation.y = 0.5; this.hitBox(0.5, 0.15, 0.4, g, 0.05, 0.05, 0); g.visible = false; this.custom("polaroids", g);
      const h = this.grp(0.9, 0.04, -7.3); this.dm(new THREE.BoxGeometry(0.12, 0.01, 0.15), M.paperObj, 0, 0, 0, h).rotation.y = 0.3; this.hitBox(0.35, 0.15, 0.35, h, 0, 0.05, 0); h.visible = false; this.custom("polaroid_night", h); }
    { const hd = new THREE.MeshBasicMaterial({ color: 0xffd89a, fog: false }); this.C(-3, 0, 78, 0.07, 0.09, 6.5, M.black, 6); const hm = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), hd); hm.position.set(-3, 6.7, 78); this.root.add(hm); this.lamp("l_road", "road", -3, 6.4, 78, "out", { I: 40 }); this.lamps[this.lamps.length - 1].on = true; }
    // mailbox
    this.B(3.3, 0, 79.2, 0.1, 1.1, 0.1, M.wood); this.B(3.3, 1.1, 79.2, 0.3, 0.25, 0.5, M.black);
    // shed + fence
    this.B(-16, 0, -16, 3.2, 2.4, 2.6, M.siding, true); this.B(-16, 2.4, -16, 3.6, 0.15, 3.0, M.roof); this.B(-16, 0, -14.68, 0.9, 2.0, 0.05, M.wood);
    for (let x = -26; x <= 30; x += 2) { this.B(x, 0, -30, 0.1, 1.2, 0.1, M.wood); this.B(x + 1, 0.4, -30, 2, 0.1, 0.04, M.wood); this.B(x + 1, 0.8, -30, 2, 0.1, 0.04, M.wood); }
    this.colliders.push({ x0: -26, x1: 31, z0: -30.15, z1: -29.85, y0: 0, y1: 1.2, wall: false, door: false, active: true });
    // cars
    const ec = makeCar(M.carBody); ec.position.set(11.6, 0, 24); this.root.add(ec); this.colliders.push({ x0: 10.5, x1: 12.7, z0: 21.6, z1: 26.4, y0: 0, y1: 1.5, wall: false, door: false, active: true }); this.cars.ethan = ec;
    const suvM = new THREE.MeshStandardMaterial({ color: 0x2c3e50, roughness: 0.3, metalness: 0.5 });
    const sv = makeCar(suvM, true); sv.position.set(11.9, 0, 12); this.root.add(sv); this.cars.suv = sv;
    const sd = makeCar(new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.35, metalness: 0.5 })); sd.position.set(-16, 0, 80.9); sd.rotation.y = Math.PI / 2; sd.visible = false; this.root.add(sd); this.cars.sedan = sd;
    // trees
    const r = rng(4242);
    for (let i = 0; i < 520; i++) {
      const x = -90 + r() * 190, z = -95 + r() * 180;
      if (x > -14 && x < 22 && z > -14 && z < 12) continue;
      const inFront = z > 10 && z < 82 && x > -42 && x < 50, inBack = z < -6 && z > -33 && x > -38 && x < 50;
      if (inFront && (Math.abs(x - 0.5) < 15 || (x > 6 && x < 18) || r() > 0.35)) continue;
      if (inBack && (Math.abs(x - 0.5) < 10 || r() > 0.4)) continue;
      if (z > 80 && z < 92) continue;
      const s = 0.8 + r() * 0.9, h = 5 + r() * 5;
      this.push(x, 0, z); this.C(0, 0, 0, 0.18 * s, 0.28 * s, h * 0.5, M.bark, 6);
      for (let k = 0; k < 3; k++) this.C(0, h * 0.28 + k * h * 0.2, 0, 0.1, (2.4 - k * 0.5) * s, h * 0.38, k % 2 ? M.leaves : M.leaves2, 7);
      this.pop();
      if (x > -42 && x < 50 && z > -34 && z < 92) this.colliders.push({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3, y0: 0, y1: 3, wall: false, door: false, active: true });
    }
    // fallen log + rocks
    this.push(-22, 0, 40); this.C(0, 0.3, 0, 0.3, 0.3, 4, M.bark, 8); this.pop();
  }
  private pushGeo(g: THREE.BufferGeometry, m: THREE.Material) { this.push(0, 0, 0); this.place(g, m); this.pop(); }

  // ---------- runtime ----------
  update(dt: number) {
    for (const m of Object.values(this.movers)) {
      const d = m.tgt - m.cur;
      if (Math.abs(d) > 0.0005) { m.cur += Math.sign(d) * Math.min(Math.abs(d), dt * m.speed); m.apply(); }
      if (m.isDoor) {
        if (m.tgt > 0.5 && !m.wasOpen) { m.wasOpen = true; audio.door(true, m.pos); }
        if (m.tgt === 0 && m.cur < 0.03 && m.wasOpen) { m.wasOpen = false; audio.door(false, m.pos); if (m.cur !== 0) { m.cur = 0; m.apply(); } }
        if (m.collider) m.collider.active = m.cur < 0.3;
      }
    }
    this.flicker = Math.max(0, this.flicker - dt);
    const roomLit: Record<string, number> = {};
    for (const l of this.lamps) {
      let target = l.on && this.power ? 1 : 0;
      if (this.flicker > 0 && target) target = Math.random() > 0.45 ? 1 : 0.05;
      if (l.id === "tvlamp") target = target * (0.6 + 0.4 * Math.random());
      l.lit += (target - l.lit) * Math.min(1, dt * (this.flicker > 0 ? 40 : 12));
      if (l.mat) l.mat.emissiveIntensity = l.lit * 2.6;
      roomLit[l.room] = Math.max(roomLit[l.room] ?? 0, l.lit);
    }
    for (const k of Object.keys(glowMats)) {
      const v = roomLit[k] ?? 0; glowMats[k].color.setRGB(0.02 + v * 0.95, 0.025 + v * 0.7, 0.035 + v * 0.38);
    }
    const mon = this.objs.monitor; if (mon) (mon.userData.mat as THREE.MeshStandardMaterial).emissiveIntensity = this.power ? 0.9 : 0;
    this.drawTV(dt);
  }

  segBlocked(a: THREE.Vector3, b: THREE.Vector3, shorten = 0.12, doors = true) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz); if (len < 0.01) return false;
    const tMax = Math.max(0, 1 - shorten / len);
    for (const c of this.colliders) {
      if (!c.active || (!c.wall && !(doors && c.door))) continue;
      let t0 = 0, t1 = tMax;
      const sl = (o: number, d: number, lo: number, hi: number) => {
        if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
        let ta = (lo - o) / d, tb = (hi - o) / d; if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); return t0 <= t1;
      };
      if (sl(a.x, dx, c.x0, c.x1) && sl(a.z, dz, c.z0, c.z1) && sl(a.y, dy, c.y0, c.y1)) return true;
    }
    return false;
  }
  doorsNear(p: THREE.Vector3, r: number) {
    for (const m of Object.values(this.movers)) if (m.isDoor && m.tgt === 0 && !m.locked && Math.abs(m.pos.y - 1 - (p.y > 1.5 ? 2.9 : 0)) < 0.5 && m.pos.distanceTo(new V3(p.x, m.pos.y, p.z)) < r) { m.bolted = false; m.open(); }
  }

  saveState() {
    const o: Record<string, unknown> = {};
    for (const [k, m] of Object.entries(this.movers)) o["m:" + k] = [m.tgt, m.locked, m.bolted];
    for (const [k, p] of Object.entries(this.pickups)) o["p:" + k] = [p.taken, p.enabled];
    for (const [k, w] of Object.entries(this.wins)) o["w:" + k] = w.locked;
    for (const l of this.lamps) o["l:" + l.id] = l.on;
    return o;
  }
  loadState(o: Record<string, unknown>) {
    for (const [k, v] of Object.entries(o)) {
      const [t, id] = [k.slice(0, 1), k.slice(2)];
      if (t === "m" && this.movers[id]) { const a = v as [number, boolean, boolean]; const m = this.movers[id]; m.tgt = a[0]; m.cur = a[0]; m.locked = a[1]; m.bolted = a[2]; m.wasOpen = a[0] > 0.5; m.apply(); if (m.collider) m.collider.active = m.cur < 0.3; }
      else if (t === "p" && this.pickups[id]) { const a = v as [boolean, boolean]; this.pickups[id].taken = a[0]; this.setPickup(id, a[1]); }
      else if (t === "w" && this.wins[id]) { this.wins[id].locked = v as boolean; (this.wins[id].bar.material as THREE.MeshStandardMaterial).color.set(v ? 0xb02a2a : 0x38a14a); }
      else if (t === "l") { const l = this.lamps.find((q) => q.id === id); if (l) l.on = v as boolean; }
    }
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function giveItem(item: string) {
  if (!item) return;
  if (!G.inv.includes(item)) G.inv.push(item);
  toast(`Picked up: ${ITEMS[item]?.name ?? item}`); emit();
}
