import * as THREE from "three";
import { World, Inter, groundAt, resolve, surfaceAt, HideSpot } from "./world";
import { Stalker } from "./stalker";
import { Human, Dog } from "./entities";
import { audio } from "./audio";
import { buildMaterials } from "./gfx";
import { G, settings, emit, sub, hasItem } from "./state";
import { story } from "./story";

const V3 = THREE.Vector3;

export interface Env { sky: number; fogD: number; sunC: number; sunI: number; sunDir: [number, number, number]; hemiS: number; hemiG: number; hemiI: number; exp: number; stars: number; rain: number; wind: number; storm: number }
export const ENVS: Record<string, Env> = {
  menu: { sky: 0x070b16, fogD: 0.016, sunC: 0x6f86c0, sunI: 0.5, sunDir: [-30, 40, 40], hemiS: 0x24304f, hemiG: 0x0c0c10, hemiI: 0.4, exp: 1.0, stars: 0.8, rain: 0.5, wind: 0.6, storm: 0 },
  d1_day: { sky: 0x9cbfe0, fogD: 0.005, sunC: 0xffe2b0, sunI: 3.4, sunDir: [-30, 24, 40], hemiS: 0xbcd4ee, hemiG: 0x5a5040, hemiI: 1.1, exp: 1.0, stars: 0, rain: 0, wind: 0.2, storm: 0 },
  d1_dusk: { sky: 0xc57250, fogD: 0.009, sunC: 0xff8a4a, sunI: 1.7, sunDir: [-45, 6, 20], hemiS: 0x8a7a9a, hemiG: 0x3a2a2a, hemiI: 0.6, exp: 1.0, stars: 0.1, rain: 0, wind: 0.3, storm: 0 },
  d1_night: { sky: 0x070b16, fogD: 0.016, sunC: 0x6f86c0, sunI: 0.5, sunDir: [30, 40, -30], hemiS: 0x24304f, hemiG: 0x0c0c10, hemiI: 0.32, exp: 1.0, stars: 1, rain: 0, wind: 0.5, storm: 0 },
  d2_morning: { sky: 0xb7c4cf, fogD: 0.011, sunC: 0xdfe6ee, sunI: 1.9, sunDir: [40, 16, 20], hemiS: 0xc4d0dc, hemiG: 0x50504a, hemiI: 0.95, exp: 1.0, stars: 0, rain: 0, wind: 0.3, storm: 0 },
  d2_day: { sky: 0xa9b5bf, fogD: 0.01, sunC: 0xe4e8ee, sunI: 1.5, sunDir: [10, 40, 20], hemiS: 0xbac6d2, hemiG: 0x50504a, hemiI: 0.95, exp: 1.0, stars: 0, rain: 0, wind: 0.4, storm: 0 },
  d2_dusk: { sky: 0x6c6a78, fogD: 0.012, sunC: 0xc2a090, sunI: 0.9, sunDir: [-45, 7, 25], hemiS: 0x7a7a90, hemiG: 0x2a2626, hemiI: 0.5, exp: 1.0, stars: 0.2, rain: 0.2, wind: 0.5, storm: 0 },
  d2_night: { sky: 0x080b14, fogD: 0.018, sunC: 0x5f78b0, sunI: 0.4, sunDir: [30, 40, -30], hemiS: 0x1e2944, hemiG: 0x0a0a0e, hemiI: 0.28, exp: 1.0, stars: 0.5, rain: 0.6, wind: 0.7, storm: 0 },
  d3_morning: { sky: 0x8e9aa6, fogD: 0.014, sunC: 0xb8c4d0, sunI: 1.1, sunDir: [40, 18, 20], hemiS: 0x9aa6b4, hemiG: 0x40403c, hemiI: 0.8, exp: 1.0, stars: 0, rain: 0.4, wind: 0.6, storm: 0 },
  d3_day: { sky: 0x707b88, fogD: 0.016, sunC: 0x98a6b6, sunI: 0.8, sunDir: [0, 35, 20], hemiS: 0x808c9c, hemiG: 0x36363a, hemiI: 0.7, exp: 1.0, stars: 0, rain: 0.7, wind: 0.8, storm: 0.3 },
  d3_night: { sky: 0x05070d, fogD: 0.02, sunC: 0x5a70a8, sunI: 0.45, sunDir: [30, 40, -30], hemiS: 0x1b2540, hemiG: 0x08080b, hemiI: 0.3, exp: 1.0, stars: 0, rain: 1, wind: 1, storm: 1 },
};

interface EnvState { sky: THREE.Color; fogD: number; sunC: THREE.Color; sunI: number; sunDir: THREE.Vector3; hemiS: THREE.Color; hemiG: THREE.Color; hemiI: number; exp: number; stars: number; rain: number; wind: number; storm: number }
const mkEnv = (e: Env): EnvState => ({ sky: new THREE.Color(e.sky), fogD: e.fogD, sunC: new THREE.Color(e.sunC), sunI: e.sunI, sunDir: new V3(...e.sunDir).normalize(), hemiS: new THREE.Color(e.hemiS), hemiG: new THREE.Color(e.hemiG), hemiI: e.hemiI, exp: e.exp, stars: e.stars, rain: e.rain, wind: e.wind, storm: e.storm });

interface Slot { light: THREE.PointLight; lamp: import("./world").Lamp | null; want: import("./world").Lamp | null }

export class Engine {
  renderer!: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(72, 1, 0.05, 240);
  world!: World; stalker!: Stalker; dog!: Dog; sara!: Human;
  hemi!: THREE.HemisphereLight; sun!: THREE.DirectionalLight; fl!: THREE.SpotLight; pool: Slot[] = [];
  rain!: THREE.LineSegments; rainPos!: Float32Array; stars!: THREE.Points; moon!: THREE.Mesh;
  cur = mkEnv(ENVS.menu); tgt = mkEnv(ENVS.menu); envDur = 0.1;
  defaultState: Record<string, unknown> = {};
  pos = new V3(); feetY = 0; yaw = 0; pitch = 0; eyeH = 1.65; bob = 0; stepAcc = 0; fovCur = 72;
  keys = new Set<string>(); locked = false; expectUnlock = false; mode: "menu" | "play" = "menu"; cut = false;
  timers: { t: number; fn: () => void }[] = []; anims: ((dt: number) => boolean)[] = [];
  exhausted = false; poolT = 0; uiT = 0; time = 0; flash = 0; stormT = 8; holding = false; breathLeft = 100; clockT = 0;
  hideSpot: HideSpot | null = null; target: Inter | null = null; container!: HTMLElement; ray = new THREE.Raycaster();
  shake = 0; litNear = 0; ready = false; caughtFlag = false; lightningT = 0;

  mount(el: HTMLElement) {
    if (this.ready) return; this.ready = true; this.container = el;
    const q = settings.quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: q !== "low", powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(this.renderer.domElement); this.renderer.domElement.style.cssText = "width:100%;height:100%;display:block";
    buildMaterials(q);
    this.scene.add(this.camera);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sun.castShadow = true; const sc = this.sun.shadow.camera; sc.left = sc.bottom = -38; sc.right = sc.top = 38; sc.near = 1; sc.far = 180;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05; this.scene.add(this.sun, this.sun.target);
    this.fl = new THREE.SpotLight(0xfff3dc, 0, 24, 0.42, 0.55, 1.5); this.fl.position.set(0.12, -0.08, 0); const ft = new THREE.Object3D(); ft.position.set(0, 0, -5); this.camera.add(this.fl, ft); this.fl.target = ft;
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffd7a0, 0, 8, 2); this.scene.add(l); this.pool.push({ light: l, lamp: null, want: null }); }
    this.scene.fog = new THREE.FogExp2(0x000000, 0.01); this.scene.background = new THREE.Color(0x000000);
    // sky objects
    const sp = new Float32Array(900); for (let i = 0; i < 300; i++) { const a = Math.random() * 6.283, b = Math.random() * 1.3 + 0.1, r = 210; sp[i * 3] = Math.cos(a) * Math.cos(b) * r; sp[i * 3 + 1] = Math.sin(b) * r; sp[i * 3 + 2] = Math.sin(a) * Math.cos(b) * r; }
    const sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); this.stars.frustumCulled = false; this.scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false, transparent: true, opacity: 0 })); this.scene.add(this.moon);
    const rp = new Float32Array(3000 * 6); this.rainPos = rp; for (let i = 0; i < 3000; i++) { const x = (Math.random() - 0.5) * 36, y = Math.random() * 20, z = (Math.random() - 0.5) * 36; rp.set([x, y, z, x - 0.06, y - 0.7, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.BufferAttribute(rp, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaac4e0, transparent: true, opacity: 0.35, fog: true })); this.rain.frustumCulled = false; this.scene.add(this.rain);
    // world
    this.world = new World(q); this.scene.add(this.world.root);
    this.world.onNoise = (p, r) => this.noise(p, r);
    this.stalker = new Stalker(this.world, this.scene);
    this.dog = new Dog(); this.scene.add(this.dog.group); this.world.hitBox(0.8, 1, 1.3, this.dog.group, 0, 0.5, 0.1); this.world.custom("dog", this.dog.group);
    this.sara = new Human("sara"); this.scene.add(this.sara.group); this.world.hitBox(0.9, 1.9, 0.8, this.sara.group, 0, 0.95, 0); this.world.custom("sara", this.sara.group);
    this.sara.group.visible = false;
    this.defaultState = this.world.saveState();
    for (const r of ["living", "kitchen", "porch"]) this.world.setRoom(r, true);
    this.setEnv("menu", 0);
    this.applySettings();
    window.addEventListener("resize", () => this.resize()); this.resize();
    this.bindInput();
    G.loading = false; emit();
    let last = performance.now();
    const loop = (t: number) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; this.tick(dt); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  applySettings() {
    const q = settings.quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q === "low" ? 1 : q === "medium" ? 1.5 : 2));
    this.renderer.shadowMap.enabled = q !== "low"; this.renderer.shadowMap.type = q === "high" ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.sun.castShadow = q !== "low"; const sz = q === "high" ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== sz) { this.sun.shadow.mapSize.set(sz, sz); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; }
    const n = q === "low" ? 3 : q === "medium" ? 4 : 6; this.pool.forEach((s, i) => (s.light.visible = i < n));
    this.camera.far = q === "low" ? 130 : 240; this.camera.updateProjectionMatrix();
    audio.applyVolumes(); this.resize();
  }

  // ---------- scheduling ----------
  after(sec: number, fn: () => void) { this.timers.push({ t: sec, fn }); }
  anim(fn: (dt: number) => boolean) { this.anims.push(fn); }
  clearTimers() { this.timers = []; this.anims = []; }
  setEnv(name: string, dur = 4) {
    const e = ENVS[name]; if (!e) return; this.tgt = mkEnv(e); this.envDur = Math.max(0.01, dur);
    if (dur <= 0.05) this.cur = mkEnv(e);
  }
  fadeOut(ms = 900, cb?: () => void) { G.fadeMs = ms; G.fade = 1; emit(); if (cb) this.after(ms / 1000 + 0.05, cb); }
  fadeIn(ms = 900) { G.fadeMs = ms; G.fade = 0; emit(); }
  teleport(x: number, z: number, yaw: number, floor = 0) { this.pos.set(x, floor, z); this.feetY = floor; this.yaw = yaw; this.pitch = 0; }
  moveAlong(obj: THREE.Object3D, pts: [number, number][], speed: number, done?: () => void, human?: Human) {
    let i = 0;
    this.anim((dt) => {
      if (i >= pts.length) { done?.(); return true; }
      const [tx, tz] = pts[i]; const dx = tx - obj.position.x, dz = tz - obj.position.z, d = Math.hypot(dx, dz);
      if (d < 0.1) { i++; return false; }
      const st = Math.min(d, speed * dt); obj.position.x += dx / d * st; obj.position.z += dz / d * st;
      let diff = Math.atan2(dx, dz) - obj.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff)); obj.rotation.y += diff * Math.min(1, dt * 4);
      human?.walk(dt, speed); return false;
    });
  }
  lightning() { this.flash = 1; audio.thunder(0.3 + Math.random() * 1.8); }
  noise(p: THREE.Vector3, r: number) { if (this.stalker.mode === "ai") this.stalker.hear(p, r); }

  // ---------- state ----------
  frozen() { return G.paused || G.phoneOpen || G.invOpen || !!G.reading || !!G.dialogue || this.cut || G.screen !== "playing" || !!G.ending; }
  inside(x: number, z: number) { return (x > -8 && x < 8 && z > -6 && z < 6) || (x > 8 && x < 15 && z > -6 && z < 3); }

  startPlay() { this.mode = "play"; this.cut = false; this.caughtFlag = false; audio.init(); this.lockPointer(); }
  toMenu() {
    this.mode = "menu"; this.clearTimers(); this.stalker.hide(); this.expectUnlock = true; document.exitPointerLock?.(); audio.ring(false); audio.setHeartbeat(0); audio.setTension(0); audio.setTV(false);
    this.world.setPower(true); this.world.loadState(this.defaultState); this.world.setTV(0); this.world.flicker = 0;
    for (const r of ["living", "kitchen", "porch"]) this.world.setRoom(r, true);
    this.setEnv("menu", 0); this.fl.intensity = 0; G.screen = "menu"; G.paused = false; G.ending = null; G.hidden = false; G.chase = false; G.tension = 0; G.flashlight = false; this.dog.group.visible = true; emit();
  }
  lockPointer() { try { const r = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined; r?.catch?.(() => { }); } catch { /* needs gesture */ } }
  pause() { if (G.paused || G.screen !== "playing" || G.ending) return; G.paused = true; this.expectUnlock = true; document.exitPointerLock?.(); audio.pause(true); emit(); }
  resume() { if (!G.paused) return; G.paused = false; audio.pause(false); this.lockPointer(); emit(); }
  openPhone() {
    if (this.frozen()) return;
    if (G.noPhone) { sub("Ethan", "My phone... I left it in the kitchen.", 3); return; }
    G.phoneOpen = true; this.expectUnlock = true; document.exitPointerLock?.(); audio.click(null, 0.4); story.phoneOpened(); emit();
  }
  closePhone() { if (!G.phoneOpen) return; G.phoneOpen = false; this.lockPointer(); emit(); }
  openInv() { if (this.frozen()) return; G.invOpen = true; this.expectUnlock = true; document.exitPointerLock?.(); emit(); }
  closeInv() { if (!G.invOpen) return; G.invOpen = false; this.lockPointer(); emit(); }
  hide(id: string) {
    const s = this.world.hides[id]; if (!s || G.hidden) return;
    this.hideSpot = s; G.hidden = true; s.door.close(); s.door.cur = 0; s.door.apply(); s.leaf.visible = false;
    this.pos.set(s.pos.x, s.pos.y, s.pos.z); this.feetY = s.pos.y; this.yaw = s.yaw; this.pitch = 0; audio.door(false, s.pos);
    if (this.stalker.mode === "ai" && this.stalker.state === "chase" && this.stalker.alert > 0.5) this.stalker.startCheck(s, true);
    emit();
  }
  unhide() {
    const s = this.hideSpot; if (!s) return; s.leaf.visible = true; s.door.tgt = 1; G.hidden = false; G.breath = null; this.holding = false;
    this.pos.set(s.exit.x, s.exit.y, s.exit.z); this.feetY = s.exit.y; this.hideSpot = null; emit();
  }
  caught() { if (this.caughtFlag || G.ending) return; this.caughtFlag = true; story.ending("toolate"); }

  // ---------- input ----------
  bindInput() {
    const cv = this.renderer.domElement;
    window.addEventListener("keydown", (e) => {
      if (e.repeat && e.code !== "KeyW") { if (["Tab", "Space"].includes(e.code)) e.preventDefault(); return; }
      if (G.screen !== "playing") return;
      if (e.code === "Tab") e.preventDefault();
      this.keys.add(e.code);
      if (e.code === "Escape") { if (G.phoneOpen) this.closePhone(); else if (G.invOpen) this.closeInv(); else if (G.reading) { G.reading = null; emit(); } else if (G.paused) this.resume(); else this.pause(); return; }
      if (G.paused) return;
      if (e.code === "KeyQ" || e.code === "Tab") { if (G.phoneOpen) this.closePhone(); else this.openPhone(); }
      else if (e.code === "KeyI") { if (G.invOpen) this.closeInv(); else this.openInv(); }
      else if (e.code === "KeyE") { if (G.call?.incoming && G.call.state === "ringing") story.answer(); else this.interact(1); }
      else if (e.code === "KeyX" && G.call) story.hangUp();
      else if (e.code === "KeyR") this.interact(2);
      else if (e.code === "Space" && G.dialogue) story.advance();
      else if (e.code === "KeyF" && !this.frozen()) this.toggleFlash();
    });
    window.addEventListener("keyup", (e) => { this.keys.delete(e.code); });
    window.addEventListener("blur", () => this.keys.clear());
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === cv;
      if (!this.locked) { if (G.screen === "playing" && !this.expectUnlock && !G.ending && !G.paused) this.pause(); this.expectUnlock = false; }
      emit();
    });
    document.addEventListener("mousemove", (e) => {
      if (!this.locked || this.frozen()) return;
      this.yaw -= e.movementX * 0.0022 * settings.sens; this.pitch -= e.movementY * 0.0022 * settings.sens * (settings.invertY ? -1 : 1);
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch));
      if (this.hideSpot) { const d = this.yaw - this.hideSpot.yaw; this.yaw = this.hideSpot.yaw + Math.max(-0.9, Math.min(0.9, d)); this.pitch = Math.max(-0.4, Math.min(0.4, this.pitch)); }
    });
    cv.addEventListener("mousedown", () => {
      if (G.screen !== "playing") return;
      if (G.dialogue) { story.advance(); return; }
      if (G.reading) { G.reading = null; emit(); return; }
      if (!this.locked && !G.paused && !G.phoneOpen && !G.invOpen && !G.ending) this.lockPointer();
    });
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  toggleFlash() {
    if (!hasItem("flashlight")) { sub("Ethan", "I should've kept that flashlight on me.", 2.5); return; }
    G.flashlight = !G.flashlight; audio.click(null, 0.5); emit();
  }
  interact(kind: 1 | 2) {
    if (G.choice) { story.choiceMade(); return; }
    if (G.dialogue) { if (kind === 1) story.advance(); return; }
    if (G.reading) { G.reading = null; emit(); return; }
    if (this.frozen() && !G.hidden) return;
    if (G.hidden) { if (!this.stalkerChecking()) this.unhide(); return; }
    const t = this.target; if (!t) return;
    if (kind === 1) { if (t.label()) t.use(); else if (t.use2) t.use2(); } else if (t.use2 && t.label2?.()) t.use2();
    emit();
  }
  stalkerChecking() { return this.stalker.mode === "ai" && this.stalker.state === "check"; }

  // ---------- frame ----------
  tick(dt: number) {
    this.time += dt;
    if (G.paused) { this.render(); return; }
    // timers
    if (this.timers.length) { const run: (() => void)[] = []; this.timers = this.timers.filter((t) => { t.t -= dt; if (t.t <= 0) { run.push(t.fn); return false; } return true; }); run.forEach((f) => f()); }
    if (this.anims.length) this.anims = this.anims.filter((a) => !a(dt));
    this.updateEnv(dt);
    if (this.mode === "menu") this.menuCam(dt); else this.play(dt);
    this.world.update(dt);
    this.dog.update(dt, this.mode === "play" ? this.camera.position : undefined);
    this.updateLights(dt);
    this.updateWeather(dt);
    this.render();
    this.uiT += dt; if (this.uiT > 0.1) { this.uiT = 0; if (G.screen === "playing") emit(); }
  }
  menuCam(dt: number) {
    const a = Math.sin(this.time * 0.05) * 0.6 + 0.35, r = 38;
    this.camera.position.set(4 + Math.sin(a) * r, 3.2 + Math.sin(this.time * 0.1) * 0.6, 14 + Math.cos(a) * r);
    this.camera.lookAt(2, 3.2, 2); this.camera.fov = 55; this.camera.updateProjectionMatrix();
    audio.setListener(this.camera.position, new V3(0, 0, -1)); void dt;
  }
  play(dt: number) {
    const fr = this.frozen();
    // movement
    let f = 0, s = 0;
    if (!fr && !G.hidden) { if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) f++; if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) f--; if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) s++; if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) s--; }
    const moving = f !== 0 || s !== 0;
    const crouch = !fr && !G.hidden && (this.keys.has("KeyC") || this.keys.has("ControlLeft"));
    const chase = G.chase;
    if (G.stamina <= 0.5) this.exhausted = true; if (G.stamina > (chase ? 14 : 35)) this.exhausted = false;
    const sprint = moving && !crouch && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")) && !this.exhausted && !fr;
    let speed = crouch ? 1.15 : sprint ? (chase ? 5.6 : 5.0) : (this.exhausted && chase ? 3.4 : 2.25);
    if (G.blackout && !chase) speed *= 0.95;
    if (sprint) G.stamina = Math.max(0, G.stamina - dt * 8); else G.stamina = Math.min(100, G.stamina + dt * (chase ? 5 : 14) * (moving ? 0.7 : 1));
    if (moving) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      let mx = fx * f + rx * s, mz = fz * f + rz * s; const l = Math.hypot(mx, mz); mx /= l; mz /= l;
      this.pos.x += mx * speed * dt; this.pos.z += mz * speed * dt;
      this.stepAcc += speed * dt; const stride = crouch ? 1.1 : sprint ? 2.0 : 1.45;
      if (this.stepAcc > stride) {
        this.stepAcc = 0; const sf = surfaceAt(this.pos.x, this.pos.z, this.feetY);
        audio.step(sf, crouch ? 0.35 : sprint ? 1.2 : 0.8);
        const nr = (crouch ? 1.6 : sprint ? 11 : 4.8) * (sf === "stairs" ? 1.25 : 1); this.noise(new V3(this.pos.x, this.feetY, this.pos.z), nr);
        if ((sf === "wood" || sf === "stairs") && Math.random() < (sprint ? 0.1 : 0.05)) { audio.creak(new V3(this.pos.x, this.feetY, this.pos.z), 0.4); story.onCreak(); }
      }
      this.bob += dt * speed * 3.2;
    }
    if (!fr && !G.hidden) {
      resolve(this.world.colliders, this.pos, 0.3, this.feetY);
      this.pos.x = Math.max(-38, Math.min(48, this.pos.x)); this.pos.z = Math.max(-32, Math.min(90, this.pos.z));
    }
    this.feetY += (groundAt(this.pos.x, this.pos.z, this.feetY) - this.feetY) * Math.min(1, dt * 14);
    this.pos.y = this.feetY;
    const eyeT = G.hidden ? 1.25 : crouch ? 1.1 : 1.65; this.eyeH += (eyeT - this.eyeH) * Math.min(1, dt * 9);
    const bobAmp = moving ? (sprint ? 0.06 : 0.028) : 0;
    this.shake = chase ? 0.012 : G.tension * 0.004;
    this.camera.position.set(this.pos.x + (Math.random() - 0.5) * this.shake, this.feetY + this.eyeH + Math.sin(this.bob * 2) * bobAmp + (Math.random() - 0.5) * this.shake, this.pos.z + (Math.random() - 0.5) * this.shake);
    this.camera.rotation.order = "YXZ"; this.camera.rotation.set(this.pitch, this.yaw, Math.sin(this.bob) * (sprint ? 0.012 : 0.004) * (moving ? 1 : 0));
    const fovT = settings.fov + (sprint ? 7 : 0) + (chase ? 4 : 0); this.fovCur += (fovT - this.fovCur) * Math.min(1, dt * 6);
    if (Math.abs(this.camera.fov - this.fovCur) > 0.05) { this.camera.fov = this.fovCur; this.camera.updateProjectionMatrix(); }
    // audio listener
    const fwd = new V3(0, 0, -1).applyEuler(this.camera.rotation);
    audio.setListener(this.camera.position, fwd);
    const ins = this.inside(this.pos.x, this.pos.z); audio.setIndoor(ins);

    // flashlight
    this.fl.intensity = G.flashlight && hasItem("flashlight") ? 90 : 0;
    // near-lamp lighting for stalker detection
    let lit = 0; for (const l of this.world.lamps) { if (l.lit > 0.1 && Math.abs(l.pos.y - this.feetY - 1.5) < 1.8 && l.room !== "tv") { const d = Math.hypot(l.pos.x - this.pos.x, l.pos.z - this.pos.z); if (d < 7) lit = Math.max(lit, l.lit * (1 - d / 8)); } }
    this.litNear = lit;
    if (!ins) this.litNear = Math.max(this.litNear, this.cur.sunI > 1 ? 1 : 0.1);

    // stalker
    if (this.stalker.mode !== "off") {
      const res = this.stalker.update(dt, {
        player: new V3(this.pos.x, this.feetY, this.pos.z), eye: this.camera.position.clone(), look: fwd, hidden: G.hidden, crouch, sprint,
        flash: G.flashlight && hasItem("flashlight"), lit: this.litNear, spot: this.hideSpot, lightning: this.flash,
      }, G);
      if (res === "caught") this.caught();
    } else if (G.phase !== "d3_chase") G.chase = false;
    // hiding / breath
    if (G.hidden) {
      const chk = this.stalkerChecking() && !this.stalker.forced;
      const hold = this.keys.has("Space") && this.breathLeft > 0;
      this.breathLeft = hold ? Math.max(0, this.breathLeft - dt * 24) : Math.min(100, this.breathLeft + dt * 35);
      if (chk) { G.breath = { hold: this.breathLeft, need: true }; if (!hold) this.stalker.breathFailT += dt; else this.stalker.breathFailT = Math.max(0, this.stalker.breathFailT - dt * 0.5); if (this.stalker.breathFailT > 1.2) this.caught(); }
      else G.breath = null;
      if (this.stalker.mode === "ai" && this.stalker.state === "check" && this.stalker.forced) G.breath = null;
    }
    // tension & heartbeat
    const alert = this.stalker.mode === "ai" ? this.stalker.alert : 0;
    const tt = G.chase ? 1 : Math.max(alert * 0.8, this.stalker.mode === "ai" ? 0.35 : 0, G.flags.tense ? 0.25 : 0);
    G.tension += (tt - G.tension) * Math.min(1, dt * 1.5);
    audio.setTension(G.tension); audio.setHeartbeat(G.chase ? 140 : G.tension > 0.5 ? 96 : 0);
    // interaction
    this.updateTarget();
    // clock
    this.clockT += dt; if (this.clockT > 4) { this.clockT = 0; G.clock += 1; }
    story.tick(dt);
  }

  updateTarget() {
    this.target = null; G.prompt = ""; G.prompt2 = "";
    if (this.frozen() || G.hidden) { if (G.hidden && !this.stalkerChecking()) G.prompt = "[E] Leave hiding spot"; return; }
    this.ray.setFromCamera(new THREE.Vector2(0, 0), this.camera); this.ray.far = 2.6;
    const hits = this.ray.intersectObjects(this.world.interObjs, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object; let inter: Inter | undefined;
      while (o && !inter) { inter = o.userData.inter as Inter | undefined; o = o.parent; }
      if (!inter) continue;
      const l1 = inter.label(), l2 = inter.label2?.() ?? null; if (!l1 && !l2) continue;
      if (this.world.segBlocked(this.camera.position, h.point, 0.15, true)) continue;
      this.target = inter; G.prompt = l1 ? `[E] ${l1}` : ""; G.prompt2 = l2 ? `[R] ${l2}` : ""; return;
    }
  }

  updateEnv(dt: number) {
    const k = 1 - Math.exp(-dt * 3 / this.envDur), c = this.cur, t = this.tgt;
    c.sky.lerp(t.sky, k); c.sunC.lerp(t.sunC, k); c.hemiS.lerp(t.hemiS, k); c.hemiG.lerp(t.hemiG, k); c.sunDir.lerp(t.sunDir, k).normalize();
    for (const key of ["fogD", "sunI", "hemiI", "exp", "stars", "rain", "wind", "storm"] as const) c[key] += (t[key] - c[key]) * k;
  }
  updateWeather(dt: number) {
    const c = this.cur, cam = this.camera.position;
    const ins = this.mode === "play" && this.inside(this.pos.x, this.pos.z);
    (this.scene.background as THREE.Color).copy(c.sky).multiplyScalar(1 + this.flash * 0.8);
    (this.scene.fog as THREE.FogExp2).color.copy(c.sky); (this.scene.fog as THREE.FogExp2).density = c.fogD * (G.chase ? 1.1 : 1);
    this.hemi.color.copy(c.hemiS); this.hemi.groundColor.copy(c.hemiG);
    const inMul = ins ? (c.sunI > 1 ? 0.5 : 0.75) : 1;
    this.hemi.intensity = c.hemiI * inMul + this.flash * 2.4 + (G.blackout ? 0.1 : 0);
    this.sun.color.copy(c.sunC); this.sun.intensity = c.sunI + this.flash * 2;
    const tp = this.mode === "play" ? this.pos : new V3(0, 0, 0);
    this.sun.position.set(tp.x + c.sunDir.x * 70, c.sunDir.y * 70, tp.z + c.sunDir.z * 70); this.sun.target.position.set(tp.x, 0, tp.z);
    this.renderer.toneMappingExposure = c.exp;
    this.stars.position.copy(cam); (this.stars.material as THREE.PointsMaterial).opacity = c.stars;
    this.moon.position.set(cam.x + c.sunDir.x * 190, cam.y + Math.max(30, c.sunDir.y * 190), cam.z + c.sunDir.z * 190); (this.moon.material as THREE.MeshBasicMaterial).opacity = c.stars * 0.9; this.moon.visible = c.stars > 0.05;
    // rain
    const rv = c.rain > 0.05 && !ins; this.rain.visible = rv;
    if (rv) {
      const pos = this.rainPos; const n = Math.floor(3000 * Math.min(1, c.rain) * (settings.quality === "low" ? 0.4 : 1));
      this.rain.position.set(cam.x, cam.y - 6, cam.z); this.rain.geometry.setDrawRange(0, n * 2);
      for (let i = 0; i < n; i++) { const o = i * 6; let y = pos[o + 1] - 26 * dt; if (y < -2) y += 22; pos[o + 1] = y; pos[o + 4] = y - 0.7; }
      this.rain.geometry.attributes.position.needsUpdate = true; (this.rain.material as THREE.LineBasicMaterial).opacity = 0.2 + 0.2 * c.rain;
    }
    audio.setRain(c.rain * (ins ? 0.8 : 1)); audio.setWind(c.wind);
    // lightning
    if (c.storm > 0.05 && this.mode === "play") { this.stormT -= dt; if (this.stormT <= 0) { this.stormT = (8 + Math.random() * 16) / Math.max(0.3, c.storm); this.lightning(); } }
    this.flash = Math.max(0, this.flash - dt * (this.flash > 0.6 ? 5 : 2.2));
  }
  updateLights(dt: number) {
    this.poolT -= dt; const N = this.pool.filter((s) => s.light.visible).length;
    if (this.poolT <= 0) {
      this.poolT = 0.2; const ref = this.mode === "play" ? this.pos : new V3(-3, 0, 8);
      const refY = this.mode === "play" ? this.feetY : 0;
      const cand = this.world.lamps.filter((l) => l.lit > 0.03 || this.pool.some((s) => s.lamp === l && s.light.intensity > 0.3))
        .map((l) => ({ l, d: Math.hypot(l.pos.x - ref.x, l.pos.z - ref.z) + (Math.abs(l.pos.y - refY - 1.6) > 1.6 ? 7 : 0) - (l.room === "tv" ? 1.5 : 0) }))
        .sort((a, b) => a.d - b.d).slice(0, N).map((q) => q.l);
      const held = new Set(this.pool.map((s) => s.lamp));
      const free = cand.filter((l) => !held.has(l));
      for (const s of this.pool) { if (s.lamp && cand.includes(s.lamp)) s.want = s.lamp; else s.want = free.shift() ?? null; }
    }
    for (const s of this.pool) {
      if (!s.light.visible) { s.light.intensity = 0; continue; }
      const tgt = s.lamp && s.want === s.lamp ? s.lamp.lit * s.lamp.I : 0;
      s.light.intensity += (tgt - s.light.intensity) * Math.min(1, dt * 9);
      if (s.want !== s.lamp && s.light.intensity < 0.4) { s.lamp = s.want; if (s.lamp) { s.light.position.copy(s.lamp.pos); s.light.color.setHex(s.lamp.color); s.light.distance = s.lamp.dist; } }
    }
  }
  render() { this.renderer.render(this.scene, this.camera); }

  // ---------- save / load ----------
  snapshot() {
    return {
      v: 1, day: G.day, phase: G.phase, clock: G.clock, flags: G.flags, inv: G.inv, notes: G.notes, msgs: G.msgs, calls: G.calls, photos: G.photos, tasks: G.tasks, unread: G.unread,
      objective: G.objective, noPhone: G.noPhone, battery: G.phoneBattery, world: this.world.saveState(), pos: [this.pos.x, this.feetY, this.pos.z, this.yaw],
      when: new Date().toLocaleString(),
    };
  }
}

export const engine = new Engine();
