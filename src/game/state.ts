import { useSyncExternalStore } from "react";

export interface Msg { id: number; thread: string; text: string; out: boolean; time: string; failed?: boolean }
export interface CallRec { who: string; kind: "in" | "out" | "missed"; time: string; day: number }
export interface Note { id: string; title: string; body: string; evidence?: boolean; art?: string }
export interface Task { id: string; text: string; done: boolean; optional?: boolean }
export interface Settings {
  master: number; sfx: number; ambience: number;
  quality: "low" | "medium" | "high";
  sens: number; fov: number; invertY: boolean; subtitles: boolean; grain: boolean;
}

const DEF: Settings = { master: 0.8, sfx: 0.9, ambience: 0.8, quality: "medium", sens: 1, fov: 72, invertY: false, subtitles: true, grain: true };
function loadSettings(): Settings {
  try { return { ...DEF, ...JSON.parse(localStorage.getItem("untold_settings") || "{}") }; } catch { return { ...DEF }; }
}
export const settings: Settings = loadSettings();
export function saveSettings() { try { localStorage.setItem("untold_settings", JSON.stringify(settings)); } catch { /* ignore */ } }

export const THREADS: Record<string, { name: string; num: string }> = {
  sara: { name: "Sara Harper", num: "(555) 014-2281" },
  mom: { name: "Mom", num: "(555) 019-7740" },
  jake: { name: "Jake", num: "(555) 013-5562" },
  unk: { name: "Unknown", num: "(555) 014-7733" },
};
export function threadName(id: string) {
  if (id === "unk" && G.flags.letters) return "N. (Unknown)";
  return THREADS[id]?.name ?? id;
}

export type Ending = "escaped" | "toolate" | "untold";

export const G = {
  screen: "menu" as "menu" | "playing" | "ending",
  loading: true,
  paused: false, phoneOpen: false, invOpen: false,
  day: 1, phase: "", clock: 900,
  flags: {} as Record<string, boolean>,
  inv: [] as string[],
  notes: [] as Note[],
  msgs: [] as Msg[],
  calls: [] as CallRec[],
  photos: [] as string[],
  tasks: [] as Task[],
  objective: "",
  unread: {} as Record<string, number>,
  replies: null as null | { thread: string; opts: { id: string; text: string }[] },
  prompt: "", prompt2: "",
  sub: null as null | { who: string; text: string },
  toasts: [] as { id: number; text: string }[],
  banner: null as null | { id: number; title: string; text: string },
  dialogue: null as null | { lines: [string, string][]; i: number },
  reading: null as null | Note,
  card: null as null | { big: string; small: string },
  fade: 0,
  fadeMs: 800,
  call: null as null | { who: string; state: "ringing" | "connected" | "ended"; lines: string[]; incoming: boolean; t: number },
  stamina: 100, hidden: false, flashlight: false, tension: 0, chase: false,
  breath: null as null | { hold: number; need: boolean },
  ending: null as null | Ending,
  hasSave: false,
  phoneBattery: 64,
  noPhone: false,
  choice: null as null | { text: string; t: number },
  blackout: false,
  lastSave: "",
};

let ver = 0;
const subs = new Set<() => void>();
export function emit() { ver++; subs.forEach((f) => f()); }
export function useGame() { return useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => ver); }

export function fmtClock(min: number) {
  const m = Math.floor(min) % 1440; const h = Math.floor(m / 60); const mm = m % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mm.toString().padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

let uid = 1;
export function sub(who: string, text: string, secs = 4) {
  const mine = { who, text };
  G.sub = mine; emit();
  setTimeout(() => { if (G.sub === mine) { G.sub = null; emit(); } }, secs * 1000);
}
export function toast(text: string, secs = 3.2) {
  const id = uid++; G.toasts.push({ id, text }); emit();
  setTimeout(() => { G.toasts = G.toasts.filter((t) => t.id !== id); emit(); }, secs * 1000);
}
export function banner(title: string, text: string, secs = 4.5) {
  const id = uid++; G.banner = { id, title, text }; emit();
  setTimeout(() => { if (G.banner?.id === id) { G.banner = null; emit(); } }, secs * 1000);
}
export function card(big: string, small: string, secs = 4.2) {
  const mine = { big, small };
  G.card = mine; emit();
  setTimeout(() => { if (G.card === mine) { G.card = null; emit(); } }, secs * 1000);
}

export function resetGame() {
  Object.assign(G, {
    paused: false, phoneOpen: false, invOpen: false, day: 1, phase: "", clock: 900, flags: {}, inv: [], notes: [], msgs: [], calls: [],
    photos: [], tasks: [], objective: "", unread: {}, replies: null, prompt: "", prompt2: "", sub: null, toasts: [], banner: null,
    dialogue: null, reading: null, card: null, fade: 0, call: null, stamina: 100, hidden: false, flashlight: false, tension: 0,
    chase: false, breath: null, ending: null, phoneBattery: 64, noPhone: false, choice: null, blackout: false,
  });
}

export const hasItem = (id: string) => G.inv.includes(id);
export const ITEMS: Record<string, { name: string; icon: string; desc: string }> = {
  house_key: { name: "House Keys", icon: "🔑", desc: "A ring with the Harpers' front door key, plus the key to your old Civic." },
  flashlight: { name: "Flashlight", icon: "🔦", desc: "Heavy steel flashlight Sara lent you. Press F to toggle." },
  food: { name: "Dog Food", icon: "🥫", desc: "A scoop of kibble for Moose." },
  can: { name: "Watering Can", icon: "🚿", desc: "Half-full. Plenty for three plants." },
  trash: { name: "Trash Bag", icon: "🗑️", desc: "Kitchen trash. Bins are outside by the garage." },
  desk_key: { name: "Small Brass Key", icon: "🗝️", desc: "Tarnished brass key from the junk drawer. Fits a small lock." },
  keys: { name: "Your Keys", icon: "🔑", desc: "Front door key and your car key." },
  phone: { name: "Your Phone", icon: "📱", desc: "Q / Tab to open." },
};
