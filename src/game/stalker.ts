import * as THREE from "three";
import { Human } from "./entities";
import { World, HideSpot, groundAt, resolve, surfaceAt } from "./world";
import { audio } from "./audio";

const V3 = THREE.Vector3;
const NODE_DEFS: [string, number, number, number][] = [
  ["foyer", 0.5, 4.9, 0], ["hallMid", 0.5, 1.0, 0], ["hallBack", 0.5, -4.4, 0], ["stairBot", 2.3, 5.0, 0], ["hL3", 0.2, 3.0, 0], ["hLm3", 0.2, -3.0, 0],
  ["livDoor", -1, 3.0, 0], ["livA", -2.8, 3.0, 0], ["livB", -3.5, 1.0, 0], ["livC", -3.5, 5.0, 0],
  ["kitDoor", -1, -3.0, 0], ["kitA", -2.6, -3.0, 0], ["kitB", -2.6, -1.0, 0], ["kitC", -2.8, -4.6, 0],
  ["denDoorH", 2.4, 5.1, 0], ["denDoor", 3, 5.1, 0], ["denA", 4.6, 4.6, 0], ["denB", 5.5, 2.0, 0],
  ["lauDoorH", 2.3, -3.0, 0], ["lauDoor", 3, -3.0, 0], ["lauA", 4.6, -3.0, 0], ["lauB", 6.0, -2.0, 0],
  ["garDoor", 8, -3, 0], ["garA", 9.3, -3.0, 0], ["garB", 9.3, -0.5, 0], ["garC", 9.8, 1.8, 0], ["garD", 13, -4.6, 0], ["garE", 13.2, 0.8, 0],
  ["uhA", 0.5, 4.8, 2.9], ["uhB", 0.5, 1.5, 2.9], ["uhC", 0.5, -1.2, 2.9], ["uhD", 0.5, -4.5, 2.9], ["stairTop", 2.35, -1.2, 2.9],
  ["uhMa", 0.2, 3.0, 2.9], ["masDoor", -1, 3.0, 2.9], ["master", -3.0, 3.2, 2.9], ["masterB", -5.0, 4.8, 2.9],
  ["uhGu", 0.2, -1.5, 2.9], ["guDoor", -1, -1.5, 2.9], ["guest", -3.0, -1.5, 2.9], ["guestB", -4.6, -1.6, 2.9],
  ["uhBa", 0.2, -4.5, 2.9], ["baDoor", -1, -4.5, 2.9], ["bath", -3.0, -4.3, 2.9],
  ["uhOf", 2.3, 5.1, 2.9], ["ofDoor", 3, 5.1, 2.9], ["office", 5.0, 3.3, 2.9], ["officeB", 4.5, 1.5, 2.9],
  ["uhSt", 2.3, -3.0, 2.9], ["stDoor", 3, -3.0, 2.9], ["storage", 5.0, -3.0, 2.9], ["storageB", 6.0, -2.4, 2.9],
];
const UP_ROOMS = ["guest", "master", "bath", "office", "storage", "uhB", "uhD"];
const DOWN_ROOMS = ["living", "kitchen", "den", "laundry", "garage", "foyer"].map((r) => ({ living: "livA", kitchen: "kitA", den: "denA", laundry: "lauA", garage: "garA", foyer: "foyer" }[r]!));

export interface SCtx { player: THREE.Vector3; eye: THREE.Vector3; look: THREE.Vector3; hidden: boolean; crouch: boolean; sprint: boolean; flash: boolean; lit: number; spot: HideSpot | null; lightning: number }
export type SState = "wait" | "patrol" | "investigate" | "chase" | "check" | "outdoor";

export class Stalker {
  human = new Human("stalker"); group = this.human.group;
  light = new THREE.SpotLight(0xfff0cc, 0, 18, 0.45, 0.6, 1.4); target = new THREE.Object3D();
  mode: "off" | "sighting" | "ai" = "off"; state: SState = "wait";
  pos = new V3(); y = 0; yaw = 0; alert = 0;
  nodes: { id: string; x: number; z: number; y: number; n: number[] }[] = [];
  path: number[] = []; pi = 0; finalPos = new V3(); hasFinal = false;
  waitT = 0; loseT = 0; stepAcc = 0; gaze = 0; sightT = 0; checkT = 0; forced = false; repath = 0; outT = 0; patrolQ: string[] = []; hearPos = new V3();
  aggression = 1; flashOn = true; lastDist = 99;
  onVanish: (() => void) | null = null;
  checkSpot: HideSpot | null = null;
  breathFailT = 0; pausing = 0; minDist = 5; noVanish = false;

  constructor(public world: World, scene: THREE.Scene) {
    this.group.visible = false; scene.add(this.group);
    this.light.position.set(0.25, 1.3, 0.2); this.group.add(this.light); scene.add(this.target); this.light.target = this.target;
    this.nodes = NODE_DEFS.map((d) => ({ id: d[0], x: d[1], z: d[2], y: d[3], n: [] }));
    const A = new V3(), B = new V3();
    for (let i = 0; i < this.nodes.length; i++) for (let j = i + 1; j < this.nodes.length; j++) {
      const a = this.nodes[i], b = this.nodes[j];
      if (Math.abs(a.y - b.y) > 0.5 || Math.hypot(a.x - b.x, a.z - b.z) > 14) continue;
      A.set(a.x, a.y + 1, a.z); B.set(b.x, b.y + 1, b.z);
      if (!world.segBlocked(A, B, 0, false)) { a.n.push(j); b.n.push(i); }
    }
    const si = (id: string) => this.nodes.findIndex((n) => n.id === id);
    const s1 = si("stairBot"), s2 = si("stairTop"); this.nodes[s1].n.push(s2); this.nodes[s2].n.push(s1);
  }
  idx(id: string) { return this.nodes.findIndex((n) => n.id === id); }

  place(x: number, y: number, z: number, yaw = 0) { this.pos.set(x, y, z); this.y = y; this.yaw = yaw; this.syncMesh(); }
  syncMesh() { this.group.position.set(this.pos.x, this.y, this.pos.z); this.group.rotation.y = this.yaw; }
  show(v: boolean) { this.group.visible = v; }
  showSighting(x: number, z: number, y: number, yaw: number, maxT = 14) {
    this.mode = "sighting"; this.place(x, y, z, yaw); this.show(true); this.gaze = 0; this.sightT = maxT; this.light.intensity = 0; this.human.still(10);
  }
  hide() { this.mode = "off"; this.show(false); this.light.intensity = 0; }
  startAI(startNode: string, state: SState = "wait", wait = 6) {
    const n = this.nodes[this.idx(startNode)]; this.mode = "ai"; this.state = state; this.place(n.x, n.y, n.z, Math.PI); this.show(true); this.waitT = wait; this.alert = 0;
    this.path = []; this.patrolQ = []; this.flashOn = true;
  }
  startOutdoor() { this.mode = "ai"; this.state = "outdoor"; this.outT = 0; this.show(true); this.flashOn = true; }

  // ---- pathfinding ----
  nearest(p: THREE.Vector3) {
    let best = 0, bd = 1e9; const A = new V3(p.x, p.y + 1, p.z), B = new V3();
    const up = p.y > 1.5 ? 2.9 : 0;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i]; if (Math.abs(n.y - up) > 1.5 && !(p.y > 0.3 && p.y < 2.6)) continue;
      let d = Math.hypot(n.x - p.x, n.z - p.z) + Math.abs(n.y - p.y) * 3;
      B.set(n.x, n.y + 1, n.z); if (d < 9 && this.world.segBlocked(A, B, 0, false)) d += 6;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  goTo(p: THREE.Vector3) {
    const s = this.nearest(this.pos), e = this.nearest(p);
    const dist = new Array(this.nodes.length).fill(1e9), prev = new Array(this.nodes.length).fill(-1), done = new Array(this.nodes.length).fill(false);
    dist[s] = 0;
    for (let k = 0; k < this.nodes.length; k++) {
      let u = -1, bd = 1e9; for (let i = 0; i < dist.length; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
      if (u < 0 || u === e) break; done[u] = true;
      for (const v of this.nodes[u].n) { const w = Math.hypot(this.nodes[u].x - this.nodes[v].x, this.nodes[u].z - this.nodes[v].z) + Math.abs(this.nodes[u].y - this.nodes[v].y) * 1.5; if (dist[u] + w < dist[v]) { dist[v] = dist[u] + w; prev[v] = u; } }
    }
    const path: number[] = []; for (let c = e; c >= 0; c = prev[c]) { path.unshift(c); if (c === s) break; }
    this.path = path; this.pi = 0; this.finalPos.copy(p); this.hasFinal = true;
  }
  private moveTo(tx: number, tz: number, speed: number, dt: number) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.22) return true;
    const st = Math.min(d, speed * dt); this.pos.x += dx / d * st; this.pos.z += dz / d * st;
    resolve(this.world.colliders, this.pos, 0.28, this.y, true);
    const ty = Math.atan2(dx, dz); let diff = ty - this.yaw; diff = Math.atan2(Math.sin(diff), Math.cos(diff)); this.yaw += diff * Math.min(1, dt * 7);
    this.y += (groundAt(this.pos.x, this.pos.z, this.y) - this.y) * Math.min(1, dt * 10);
    this.stepAcc += st; const stride = speed > 3 ? 1.6 : 1.0;
    if (this.stepAcc > stride) { this.stepAcc = 0; audio.step(surfaceAt(this.pos.x, this.pos.z, this.y), speed > 3 ? 1.2 : 0.9, new V3(this.pos.x, this.y, this.pos.z), "stalker"); }
    this.human.walk(dt, speed);
    return false;
  }
  private follow(dt: number, speed: number) {
    while (this.pi < this.path.length) {
      const n = this.nodes[this.path[this.pi]];
      if (this.moveTo(n.x, n.z, speed, dt)) { this.pi++; continue; }
      return false;
    }
    if (this.hasFinal) { if (this.moveTo(this.finalPos.x, this.finalPos.z, speed, dt)) { this.hasFinal = false; return true; } return false; }
    return true;
  }
  private pickPatrol() {
    if (this.patrolQ.length === 0) {
      const sh = (a: string[]) => a.map((v) => [Math.random(), v] as [number, string]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
      this.patrolQ = [...sh(UP_ROOMS), ...sh(DOWN_ROOMS), ...sh([...UP_ROOMS, ...DOWN_ROOMS])];
    }
    const id = this.patrolQ.shift()!; const n = this.nodes[this.idx(id)]; this.goTo(new V3(n.x, n.y, n.z)); this.hasFinal = false;
  }
  hear(p: THREE.Vector3, radius: number) {
    if (this.mode !== "ai" || this.state === "chase" || this.state === "outdoor" || this.state === "check") return;
    const eff = Math.hypot(p.x - this.pos.x, p.z - this.pos.z) + Math.abs(p.y - this.y) * 2.2;
    if (eff < radius * this.aggression) { this.state = "investigate"; this.hearPos.copy(p); this.goTo(p); this.waitT = 3; this.alert = Math.max(this.alert, 0.35); }
  }
  startCheck(spot: HideSpot, forced: boolean) { this.state = "check"; this.checkSpot = spot; this.forced = forced; this.checkT = forced ? 1.6 : 4.2; this.breathFailT = 0; this.hasFinal = false; this.path = []; this.goTo(spot.exit); }

  /** returns "caught" when the player is reached */
  update(dt: number, c: SCtx, g: { chase: boolean }): "caught" | "ok" {
    this.human.still(dt);
    if (this.mode === "off") return "ok";
    // bob + flashlight aim
    if (this.mode === "sighting") {
      this.syncMesh(); this.sightT -= dt;
      const to = new V3(this.pos.x - c.eye.x, 0, this.pos.z - c.eye.z); const dist = to.length(); to.normalize();
      const look2 = new V3(c.look.x, 0, c.look.z).normalize();
      if (to.dot(look2) > 0.94 && dist < 80 && !this.world.segBlocked(c.eye, new V3(this.pos.x, this.y + 1.5, this.pos.z), 0, true)) this.gaze += dt; else this.gaze = Math.max(0, this.gaze - dt * 0.3);
      if (!this.noVanish && (this.gaze > 1.4 || dist < this.minDist || this.sightT <= 0)) { this.hide(); this.onVanish?.(); }
      return "ok";
    }
    const eyeS = new V3(this.pos.x, this.y + 1.6, this.pos.z);
    const toP = new V3(c.player.x - this.pos.x, 0, c.player.z - this.pos.z); const dist = toP.length(); this.lastDist = dist;
    const fwd = new V3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const dirn = dist > 0.01 ? toP.clone().multiplyScalar(1 / dist) : fwd;
    const range = (4.5 + c.lit * 7 + (c.flash ? 6 : 0) + c.lightning * 8) * (c.crouch ? 0.7 : c.sprint ? 1.35 : 1);
    const los = !this.world.segBlocked(eyeS, c.eye, 0, true) && Math.abs(c.player.y - this.y) < 1.6;
    let seen = !c.hidden && los && ((dist < range && fwd.dot(dirn) > 0.15) || dist < 2.2);
    if (this.state === "outdoor") seen = true;
    if (seen) this.alert = Math.min(1.2, this.alert + dt * (0.5 + (1 - Math.min(1, dist / range)) * 2.2)); else this.alert = Math.max(0, this.alert - dt * 0.25);
    g.chase = this.state === "chase" || this.state === "outdoor";
    if (this.state !== "chase" && this.state !== "outdoor" && this.alert >= 1) { this.state = "chase"; this.loseT = 0; this.checkSpot = null; }
    this.world.doorsNear(this.pos, 1.6);
    this.light.intensity = this.flashOn ? 55 : 0;
    const aim = new V3(Math.sin(this.yaw), -0.12, Math.cos(this.yaw)); this.target.position.set(this.pos.x + aim.x * 6, this.y + 1.3 + aim.y * 6, this.pos.z + aim.z * 6);

    switch (this.state) {
      case "wait": this.waitT -= dt; if (this.waitT <= 0) { this.state = "patrol"; this.pausing = 0; this.pickPatrol(); } break;
      case "patrol": {
        if (this.pausing > 0) {
          this.pausing -= dt; this.yaw += dt * 0.6;
          if (this.pausing <= 0) this.pickPatrol();
          break;
        }
        if (this.follow(dt, 1.55)) {
          this.pausing = 2 + Math.random() * 2;
          if (c.hidden && c.spot && Math.hypot(c.spot.pos.x - this.pos.x, c.spot.pos.z - this.pos.z) < 4.5 && Math.abs(c.spot.pos.y - this.y) < 1.5 && Math.random() < 0.6) this.startCheck(c.spot, false);
        }
        break;
      }
      case "investigate":
        if (this.follow(dt, 2.2)) { this.waitT -= dt; this.yaw += dt * 0.8; if (this.waitT <= 0) { this.state = "patrol"; this.waitT = 0; this.pickPatrol(); }
          if (c.hidden && c.spot && Math.hypot(c.spot.pos.x - this.pos.x, c.spot.pos.z - this.pos.z) < 3.5 && Math.abs(c.spot.pos.y - this.y) < 1.5 && Math.random() < 0.5 * dt) this.startCheck(c.spot, false); }
        break;
      case "chase": {
        const sp = 3.9 + 0.35 * this.aggression;
        if (seen) { this.loseT = 0; this.repath = 0; this.hasFinal = false; this.path = []; this.moveTo(c.player.x, c.player.z, sp, dt); if (los === false || Math.abs(c.player.y - this.y) > 1) { this.repath -= dt; } }
        else {
          this.loseT += dt; this.repath -= dt;
          if (this.repath <= 0) { this.repath = 0.6; this.goTo(c.player); }
          this.follow(dt, sp);
          if (this.loseT > 7) { this.state = "investigate"; this.hearPos.copy(c.player); this.goTo(c.player); this.waitT = 3; this.alert = 0.3; }
        }
        if (seen && Math.abs(c.player.y - this.y) > 0.8) { this.goTo(c.player); this.follow(dt, sp); }
        break;
      }
      case "check": {
        const s = this.checkSpot!;
        if (this.hasFinal || this.pi < this.path.length) { this.follow(dt, 2.4); }
        else {
          s.door.open(); this.yaw += (Math.atan2(s.pos.x - this.pos.x, s.pos.z - this.pos.z) - this.yaw) * Math.min(1, dt * 6);
          this.checkT -= dt;
          if (c.hidden && this.forced && this.checkT <= 0) return "caught";
          if (this.checkT <= 0) { s.door.close(); this.state = "patrol"; this.waitT = 0; this.pickPatrol(); }
        }
        break;
      }
      case "outdoor": {
        this.outT += dt; const sp = Math.min(6.4, 4.8 + 0.2 * this.outT) + (this.aggression > 1 ? 0.2 : 0);
        this.moveTo(c.player.x, c.player.z, sp, dt); this.human.walk(dt, sp * 1.5);
        break;
      }
    }
    this.syncMesh();
    if (this.state !== "check" && dist < 0.95 && Math.abs(c.player.y - this.y) < 1.3 && (this.state === "outdoor" || los)) return "caught";
    return "ok";
  }
}
