import * as THREE from "three";
import { settings } from "./state";

/**
 * Procedural audio. Every sound is synthesised with WebAudio so the game ships without audio files.
 * To replace a placeholder with a real recording, drop `public/audio/<id>.ogg` (or .mp3) next to the build and
 * the sample will be picked up automatically (see SAMPLE_IDS / loadOverrides).
 */
export const SAMPLE_IDS = ["step_wood", "step_grass", "step_tile", "door_open", "door_close", "creak", "knock", "bark", "growl", "thunder", "phone_ring", "notify", "wind", "rain", "tv", "stalker_step", "heartbeat", "lock", "car"];

type Surface = "wood" | "grass" | "tile" | "concrete" | "stairs";

class AudioSys {
  ctx: AudioContext | null = null;
  master!: GainNode; sfx!: GainNode; amb!: GainNode; ambLP!: BiquadFilterNode;
  noise!: AudioBuffer;
  rainG!: GainNode; windG!: GainNode; droneG!: GainNode; tvG!: GainNode; tvAM!: GainNode; tvPan!: PannerNode;
  samples: Record<string, AudioBuffer> = {};
  heart = 0; heartBpm = 0; ringT = 0; tvT = 0; windT = 0; tvOn = false;

  init() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC(); this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
    this.master = ctx.createGain(); this.master.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.amb = ctx.createGain(); this.ambLP = ctx.createBiquadFilter(); this.ambLP.type = "lowpass"; this.ambLP.frequency.value = 20000;
    this.amb.connect(this.ambLP); this.ambLP.connect(this.master);
    // noise buffers
    const len = ctx.sampleRate * 3; this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const brown = ctx.createBuffer(1, len, ctx.sampleRate); const bd = brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.5; }
    const loop = (buf: AudioBuffer) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; };
    // rain
    this.rainG = ctx.createGain(); this.rainG.gain.value = 0;
    const rs = loop(this.noise); const rh = ctx.createBiquadFilter(); rh.type = "highpass"; rh.frequency.value = 1100;
    const rl = ctx.createBiquadFilter(); rl.type = "lowpass"; rl.frequency.value = 7500;
    rs.connect(rh); rh.connect(rl); rl.connect(this.rainG); this.rainG.connect(this.amb);
    // wind
    this.windG = ctx.createGain(); this.windG.gain.value = 0;
    const ws = loop(brown); const wf = ctx.createBiquadFilter(); wf.type = "bandpass"; wf.frequency.value = 380; wf.Q.value = 0.7;
    ws.connect(wf); wf.connect(this.windG); this.windG.connect(this.amb);
    this.windT = window.setInterval(() => { wf.frequency.setTargetAtTime(220 + Math.random() * 500, ctx.currentTime, 1.2); }, 1800);
    // drone (tension)
    this.droneG = ctx.createGain(); this.droneG.gain.value = 0;
    const dl = ctx.createBiquadFilter(); dl.type = "lowpass"; dl.frequency.value = 220;
    for (const [f, t] of [[55, "sine"], [58.2, "sine"], [82.4, "sawtooth"], [27.5, "sine"]] as [number, OscillatorType][]) {
      const o = ctx.createOscillator(); o.type = t; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = t === "sawtooth" ? 0.12 : 0.5; o.connect(g); g.connect(dl); o.start();
    }
    dl.connect(this.droneG); this.droneG.connect(this.master);
    // TV murmur
    this.tvG = ctx.createGain(); this.tvG.gain.value = 0; this.tvAM = ctx.createGain(); this.tvAM.gain.value = 0.5;
    const ts = loop(this.noise); const tf = ctx.createBiquadFilter(); tf.type = "bandpass"; tf.frequency.value = 1100; tf.Q.value = 0.9;
    this.tvPan = new PannerNode(ctx, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 1.5, rolloffFactor: 1.4 });
    ts.connect(tf); tf.connect(this.tvAM); this.tvAM.connect(this.tvG); this.tvG.connect(this.tvPan); this.tvPan.connect(this.sfx);
    this.tvT = window.setInterval(() => {
      if (!this.tvOn) return;
      this.tvAM.gain.setTargetAtTime(0.1 + Math.random() * 0.9, ctx.currentTime, 0.05);
      tf.frequency.setTargetAtTime(700 + Math.random() * 1200, ctx.currentTime, 0.05);
    }, 170);
    this.applyVolumes();
    void this.loadOverrides();
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.master; this.sfx.gain.value = settings.sfx; this.amb.gain.value = settings.ambience;
  }
  pause(p: boolean) { if (!this.ctx) return; if (p) void this.ctx.suspend(); else void this.ctx.resume(); }

  /** Optional real recordings: put files in public/audio/ and list them in public/audio/manifest.json, e.g. ["door_open.ogg","knock.mp3"] */
  async loadOverrides() {
    if (!this.ctx || !/^https?:/.test(location.protocol)) return;
    try {
      const mr = await fetch("audio/manifest.json"); if (!mr.ok) return;
      const files: string[] = await mr.json();
      for (const f of files) {
        const id = f.replace(/\.(ogg|mp3|wav)$/, "");
        if (!SAMPLE_IDS.includes(id)) continue;
        const r = await fetch("audio/" + f); if (!r.ok) continue;
        this.samples[id] = await this.ctx.decodeAudioData(await r.arrayBuffer());
      }
    } catch { /* placeholders stay */ }
  }

  setListener(p: THREE.Vector3, f: THREE.Vector3) {
    if (!this.ctx) return;
    const l = this.ctx.listener;
    if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0; }
  }

  private dest(pos?: THREE.Vector3 | null, vol = 1): AudioNode {
    const ctx = this.ctx!; const g = ctx.createGain(); g.gain.value = vol; g.connect(this.sfx);
    if (!pos) return g;
    const p = new PannerNode(ctx, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 1.6, maxDistance: 120, rolloffFactor: 1.25, positionX: pos.x, positionY: pos.y, positionZ: pos.z });
    p.connect(g); return p;
  }
  private sample(id: string, pos?: THREE.Vector3 | null, vol = 1) {
    const b = this.samples[id]; if (!b || !this.ctx) return false;
    const s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.dest(pos, vol)); s.start(); return true;
  }
  private nb(d: AudioNode, t: number, dur: number, type: BiquadFilterType, f: number, q: number, vol: number, f2?: number) {
    const ctx = this.ctx!; const s = ctx.createBufferSource(); s.buffer = this.noise;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur); fl.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.012, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(d); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  private osc(d: AudioNode, t: number, dur: number, type: OscillatorType, f: number, f2: number, vol: number, att = 0.01, filt?: [BiquadFilterType, number, number]) {
    const ctx = this.ctx!; const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f2), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let last: AudioNode = o;
    if (filt) { const fl = ctx.createBiquadFilter(); fl.type = filt[0]; fl.frequency.value = filt[1]; fl.Q.value = filt[2]; o.connect(fl); last = fl; }
    last.connect(g); g.connect(d); o.start(t); o.stop(t + dur + 0.05);
  }
  private T() { return this.ctx!.currentTime; }

  step(surface: Surface, vol = 1, pos?: THREE.Vector3 | null, who: "player" | "stalker" = "player") {
    if (!this.ctx) return;
    if (this.sample(who === "stalker" ? "stalker_step" : "step_" + (surface === "grass" ? "grass" : surface === "tile" || surface === "concrete" ? "tile" : "wood"), pos, vol)) return;
    const d = this.dest(pos, vol * 0.8), t = this.T(), j = 0.85 + Math.random() * 0.3;
    switch (surface) {
      case "wood": case "stairs":
        this.nb(d, t, 0.13, "bandpass", 170 * j, 1.3, 0.8); this.nb(d, t, 0.05, "bandpass", 900 * j, 2, 0.22); this.osc(d, t, 0.1, "sine", 80 * j, 40, 0.5);
        if (surface === "stairs") this.nb(d, t + 0.04, 0.1, "bandpass", 120, 1.2, 0.5);
        break;
      case "grass": this.nb(d, t, 0.22, "bandpass", 1500 * j, 0.5, 0.35); this.nb(d, t, 0.1, "lowpass", 300, 1, 0.3); break;
      case "tile": this.nb(d, t, 0.07, "bandpass", 1500 * j, 2.4, 0.5); this.osc(d, t, 0.08, "sine", 110, 60, 0.35); break;
      default: this.nb(d, t, 0.09, "bandpass", 1000 * j, 1.2, 0.45); this.osc(d, t, 0.08, "sine", 90, 50, 0.3);
    }
  }
  creak(pos?: THREE.Vector3 | null, vol = 0.5) {
    if (!this.ctx || this.sample("creak", pos, vol)) return;
    const d = this.dest(pos, vol), t = this.T(), f = 120 + Math.random() * 120;
    this.osc(d, t, 0.7 + Math.random() * 0.5, "sawtooth", f, f * (0.6 + Math.random() * 0.8), 0.18, 0.1, ["bandpass", 420, 5]);
  }
  door(open: boolean, pos?: THREE.Vector3 | null) {
    if (!this.ctx) return;
    if (this.sample(open ? "door_open" : "door_close", pos, 1)) return;
    const d = this.dest(pos, 1), t = this.T();
    if (open) { this.nb(d, t, 0.08, "bandpass", 2600, 6, 0.3); this.osc(d, t + 0.04, 0.9, "sawtooth", 180, 240, 0.12, 0.2, ["bandpass", 500, 6]); }
    else { this.nb(d, t, 0.2, "lowpass", 320, 0.8, 0.9); this.osc(d, t, 0.18, "sine", 70, 35, 0.8); this.nb(d, t + 0.01, 0.06, "bandpass", 2200, 5, 0.3); }
  }
  click(pos?: THREE.Vector3 | null, vol = 0.5) { if (!this.ctx) return; const d = this.dest(pos, vol), t = this.T(); this.nb(d, t, 0.03, "bandpass", 3200, 7, 0.5); this.nb(d, t + 0.07, 0.03, "bandpass", 2400, 7, 0.35); }
  lock(pos?: THREE.Vector3 | null) { if (!this.ctx || this.sample("lock", pos)) return; const d = this.dest(pos, 0.8), t = this.T(); this.nb(d, t, 0.05, "bandpass", 1900, 9, 0.6); this.osc(d, t + 0.1, 0.1, "square", 700, 500, 0.12); this.nb(d, t + 0.18, 0.06, "bandpass", 1400, 8, 0.6); }
  knock(pos?: THREE.Vector3 | null, n = 3, heavy = 1) {
    if (!this.ctx) return;
    if (this.sample("knock", pos, heavy)) return;
    const d = this.dest(pos, 1.2 * heavy), t = this.T();
    for (let i = 0; i < n; i++) { const tt = t + i * (0.36 + Math.random() * 0.08); this.osc(d, tt, 0.14, "sine", 125, 55, 1, 0.003); this.nb(d, tt, 0.1, "lowpass", 700, 1, 0.9); }
  }
  bark(pos?: THREE.Vector3 | null, n = 2, vol = 1) {
    if (!this.ctx) return;
    if (this.sample("bark", pos, vol)) return;
    const d = this.dest(pos, vol), t = this.T();
    for (let i = 0; i < n; i++) { const tt = t + i * 0.34; this.osc(d, tt, 0.2, "sawtooth", 360, 170, 0.5, 0.01, ["bandpass", 850, 2.5]); this.nb(d, tt, 0.14, "bandpass", 1100, 2, 0.3); }
  }
  growl(pos?: THREE.Vector3 | null, dur = 2.2, vol = 1) {
    if (!this.ctx || this.sample("growl", pos, vol)) return;
    const ctx = this.ctx, d = this.dest(pos, vol), t = this.T();
    const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(62, t); o.frequency.linearRampToValueAtTime(52, t + dur);
    const lf = ctx.createOscillator(); lf.frequency.value = 19; const lg = ctx.createGain(); lg.gain.value = 0.5; lf.connect(lg);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur); lg.connect(g.gain);
    const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = 380;
    o.connect(fl); fl.connect(g); g.connect(d); o.start(t); lf.start(t); o.stop(t + dur + 0.1); lf.stop(t + dur + 0.1);
    this.nb(d, t, dur, "bandpass", 400, 1, 0.15);
  }
  whine(pos?: THREE.Vector3 | null) { if (!this.ctx) return; const d = this.dest(pos, 0.5), t = this.T(); this.osc(d, t, 0.9, "sine", 520, 880, 0.35, 0.2); this.osc(d, t + 0.5, 0.8, "sine", 820, 420, 0.3, 0.1); }
  eat(pos?: THREE.Vector3 | null) { if (!this.ctx) return; const d = this.dest(pos, 0.6), t = this.T(); for (let i = 0; i < 7; i++) this.nb(d, t + i * 0.16, 0.06, "bandpass", 2200, 2, 0.4); }
  pour(pos?: THREE.Vector3 | null) { if (!this.ctx) return; const d = this.dest(pos, 0.6), t = this.T(); this.nb(d, t, 1.6, "bandpass", 3000, 0.8, 0.35, 1800); }
  thunder(delay = 0.4) {
    if (!this.ctx || this.sample("thunder", null, 1)) return;
    const d = this.dest(null, 1.1), t = this.T() + delay;
    this.nb(d, t, 4.5, "lowpass", 500, 0.6, 1, 60); this.nb(d, t + 0.5, 3, "lowpass", 220, 1, 0.7, 40); this.osc(d, t, 3, "sine", 48, 28, 0.6, 0.3);
  }
  powerDown(pos?: THREE.Vector3 | null) { if (!this.ctx) return; const d = this.dest(pos, 1), t = this.T(); this.osc(d, t, 0.9, "sawtooth", 140, 22, 0.35, 0.01, ["lowpass", 500, 1]); this.nb(d, t, 0.1, "lowpass", 600, 1, 0.9); this.nb(d, t + 0.05, 0.05, "bandpass", 3000, 5, 0.4); }
  pickup() { if (!this.ctx) return; const d = this.dest(null, 0.5), t = this.T(); this.nb(d, t, 0.06, "bandpass", 2400, 3, 0.4); this.nb(d, t + 0.05, 0.05, "bandpass", 3000, 3, 0.3); }
  paper() { if (!this.ctx) return; const d = this.dest(null, 0.5), t = this.T(); this.nb(d, t, 0.28, "bandpass", 3800, 0.7, 0.35, 2200); }
  drawer(pos?: THREE.Vector3 | null) { if (!this.ctx) return; const d = this.dest(pos, 0.7), t = this.T(); this.nb(d, t, 0.35, "lowpass", 500, 1, 0.5, 250); this.osc(d, t + 0.3, 0.1, "sine", 90, 50, 0.4); }
  notify() { if (!this.ctx || this.sample("notify")) return; const d = this.dest(null, 0.45), t = this.T(); this.osc(d, t, 0.25, "sine", 1318, 1318, 0.5, 0.005); this.osc(d, t + 0.12, 0.35, "sine", 1760, 1760, 0.5, 0.005); }
  buzz(pos?: THREE.Vector3 | null) {
    if (!this.ctx) return; const ctx = this.ctx, d = this.dest(pos, 0.8), t = this.T();
    const o = ctx.createOscillator(); o.type = "square"; o.frequency.value = 95; const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = 350;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
    for (let i = 0; i < 4; i++) { g.gain.setValueAtTime(0.35, t + i * 0.16); g.gain.setValueAtTime(0, t + i * 0.16 + 0.1); }
    o.connect(fl); fl.connect(g); g.connect(d); o.start(t); o.stop(t + 0.7); this.nb(d, t, 0.6, "bandpass", 800, 1, 0.12);
  }
  ring(on: boolean, pos?: THREE.Vector3 | null) {
    clearInterval(this.ringT); if (!on || !this.ctx) return;
    const once = () => {
      if (this.sample("phone_ring", pos)) return;
      const d = this.dest(pos, 0.5), t = this.T();
      for (let i = 0; i < 6; i++) this.osc(d, t + i * 0.12, 0.08, "sine", i % 2 ? 1046 : 880, i % 2 ? 1046 : 880, 0.5, 0.005);
    };
    once(); this.ringT = window.setInterval(once, 1900);
  }
  dial() { if (!this.ctx) return; const d = this.dest(null, 0.3), t = this.T(); for (let i = 0; i < 3; i++) this.osc(d, t + i * 1.2, 0.8, "sine", 425, 425, 0.35, 0.02); }
  car(dur = 8, pos?: THREE.Vector3 | null) {
    if (!this.ctx || this.sample("car", pos)) return; const ctx = this.ctx, d = this.dest(pos, 1.2), t = this.T();
    const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(48, t); o.frequency.linearRampToValueAtTime(95, t + dur * 0.5); o.frequency.linearRampToValueAtTime(60, t + dur);
    const fl = ctx.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = 280; const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.45, t + 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(d); o.start(t); o.stop(t + dur + 0.1); this.nb(d, t, dur, "lowpass", 400, 0.5, 0.2, 200);
  }
  breath(vol = 0.5) { if (!this.ctx) return; const d = this.dest(null, vol), t = this.T(); this.nb(d, t, 0.7, "bandpass", 900, 0.8, 0.5, 400); this.nb(d, t + 0.8, 0.9, "bandpass", 500, 0.8, 0.5, 1000); }
  sting() { if (!this.ctx) return; const d = this.dest(null, 0.7), t = this.T(); this.osc(d, t, 3, "sine", 60, 40, 0.5, 1.2); this.osc(d, t, 3, "sawtooth", 233, 220, 0.04, 1.5, ["lowpass", 400, 1]); }
  uiHover() { if (!this.ctx) return; const d = this.dest(null, 0.35), t = this.T(); this.osc(d, t, 0.05, "sine", 1500, 1500, 0.15, 0.002); }
  uiClick() { if (!this.ctx) return; const d = this.dest(null, 0.6), t = this.T(); this.osc(d, t, 0.18, "sine", 130, 60, 0.7, 0.004); this.nb(d, t, 0.05, "bandpass", 2000, 3, 0.25); }
  switchSnd(pos?: THREE.Vector3 | null) { this.click(pos, 0.7); }

  setRain(v: number) { if (this.ctx) this.rainG.gain.setTargetAtTime(v * 0.55, this.T(), 0.8); }
  setWind(v: number) { if (this.ctx) this.windG.gain.setTargetAtTime(v * 0.9, this.T(), 0.8); }
  setTension(v: number) { if (this.ctx) this.droneG.gain.setTargetAtTime(v * 0.28, this.T(), 0.8); }
  setIndoor(inside: boolean) { if (this.ctx) this.ambLP.frequency.setTargetAtTime(inside ? 650 : 18000, this.T(), 0.25); }
  setTV(on: boolean, pos?: THREE.Vector3) {
    this.tvOn = on; if (!this.ctx) return;
    this.tvG.gain.setTargetAtTime(on ? 0.12 : 0, this.T(), 0.1);
    if (pos) { this.tvPan.positionX.value = pos.x; this.tvPan.positionY.value = pos.y; this.tvPan.positionZ.value = pos.z; }
  }
  setHeartbeat(bpm: number) {
    if (bpm === this.heartBpm) return; this.heartBpm = bpm; clearInterval(this.heart);
    if (!this.ctx || bpm <= 0) return;
    const beat = () => {
      if (this.sample("heartbeat")) return;
      const d = this.dest(null, 0.9), t = this.T(); this.osc(d, t, 0.14, "sine", 62, 38, 0.9, 0.005); this.osc(d, t + 0.19, 0.12, "sine", 54, 34, 0.6, 0.005);
    };
    beat(); this.heart = window.setInterval(beat, 60000 / bpm);
  }
}

export const audio = new AudioSys();
