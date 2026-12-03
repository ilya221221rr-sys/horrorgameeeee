import { useState } from "react";
import { G, ITEMS, settings, saveSettings, useGame, emit, Settings } from "../game/state";
import { engine } from "../game/engine";
import { story, evidenceCount, NOTES } from "../game/story";
import { audio } from "../game/audio";
import { PhotoArt } from "./Phone";

const btn = "group relative w-72 border border-white/15 bg-black/40 px-8 py-[min(1.2vh,12px)] text-left text-[min(2.4vh,18px)] uppercase tracking-[0.35em] text-zinc-200 backdrop-blur transition hover:translate-x-2 hover:border-amber-200/60 hover:bg-black/70 hover:text-white disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:translate-x-0";

function Slider({ label, k }: { label: string; k: "master" | "sfx" | "ambience" }) {
  return (
    <label className="flex items-center justify-between gap-4 text-sm"><span className="w-32 text-zinc-300">{label}</span>
      <input type="range" min={0} max={1} step={0.01} value={settings[k]} onChange={(e) => { settings[k] = +e.target.value; saveSettings(); audio.applyVolumes(); emit(); }} className="flex-1 accent-amber-300" /><span className="w-10 text-right text-zinc-400">{Math.round(settings[k] * 100)}</span></label>
  );
}
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  useGame();
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => { settings[k] = v; saveSettings(); if (engine.ready) engine.applySettings(); emit(); };
  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
      <div className="max-h-[92vh] w-[min(760px,94vw)] overflow-y-auto rounded border border-white/15 bg-zinc-950/95 p-8 text-zinc-100 shadow-2xl">
        <h2 className="mb-6 font-serif text-3xl tracking-[0.3em]">SETTINGS</h2>
        <div className="grid gap-8 md:grid-cols-2">
          <div className="space-y-4"><h3 className="text-xs uppercase tracking-[0.3em] text-amber-300">Audio</h3>
            <Slider label="Master" k="master" /><Slider label="Effects" k="sfx" /><Slider label="Ambience" k="ambience" />
            <h3 className="pt-3 text-xs uppercase tracking-[0.3em] text-amber-300">Mouse</h3>
            <label className="flex items-center justify-between gap-4 text-sm"><span className="w-32 text-zinc-300">Sensitivity</span><input type="range" min={0.3} max={2.5} step={0.05} value={settings.sens} onChange={(e) => set("sens", +e.target.value)} className="flex-1 accent-amber-300" /><span className="w-10 text-right text-zinc-400">{settings.sens.toFixed(2)}</span></label>
            <label className="flex items-center justify-between gap-4 text-sm"><span className="w-32 text-zinc-300">Field of view</span><input type="range" min={60} max={100} step={1} value={settings.fov} onChange={(e) => set("fov", +e.target.value)} className="flex-1 accent-amber-300" /><span className="w-10 text-right text-zinc-400">{settings.fov}</span></label>
            <label className="flex items-center gap-3 text-sm text-zinc-300"><input type="checkbox" checked={settings.invertY} onChange={(e) => set("invertY", e.target.checked)} className="accent-amber-300" /> Invert Y axis</label>
          </div>
          <div className="space-y-4"><h3 className="text-xs uppercase tracking-[0.3em] text-amber-300">Graphics</h3>
            <div className="flex gap-2">{(["low", "medium", "high"] as const).map((q) => <button key={q} onClick={() => set("quality", q)} className={`flex-1 border px-3 py-2 text-xs uppercase tracking-widest ${settings.quality === q ? "border-amber-300 bg-amber-300/10 text-amber-200" : "border-white/15 text-zinc-400 hover:border-white/40"}`}>{q}</button>)}</div>
            <p className="text-[11px] leading-relaxed text-zinc-500">Low: no shadows, 3 dynamic lights, 1× pixel ratio. Medium: 1K shadows, 4 lights. High: 2K soft shadows, 6 lights. (Texture resolution applies on next launch.)</p>
            <label className="flex items-center gap-3 text-sm text-zinc-300"><input type="checkbox" checked={settings.grain} onChange={(e) => set("grain", e.target.checked)} className="accent-amber-300" /> Film grain</label>
            <label className="flex items-center gap-3 text-sm text-zinc-300"><input type="checkbox" checked={settings.subtitles} onChange={(e) => set("subtitles", e.target.checked)} className="accent-amber-300" /> Subtitles</label>
            <h3 className="pt-3 text-xs uppercase tracking-[0.3em] text-amber-300">Controls</h3>
            <ul className="space-y-1 text-[13px] text-zinc-400"><li><b className="text-zinc-200">WASD</b> move · <b className="text-zinc-200">Mouse</b> look</li><li><b className="text-zinc-200">Shift</b> sprint · <b className="text-zinc-200">C</b> crouch (quiet)</li><li><b className="text-zinc-200">E</b> interact · <b className="text-zinc-200">R</b> secondary (lock door, hide)</li><li><b className="text-zinc-200">Q / Tab</b> phone · <b className="text-zinc-200">I</b> inventory & journal</li><li><b className="text-zinc-200">F</b> flashlight · <b className="text-zinc-200">Space</b> hold breath (hiding)</li><li><b className="text-zinc-200">Esc</b> pause</li></ul>
          </div>
        </div>
        <button onClick={() => { audio.uiClick(); onClose(); }} className={`${btn} mt-8`}>Back</button>
      </div>
    </div>
  );
}

export function MainMenu() {
  useGame();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bye, setBye] = useState(false);
  const seen = story.endingSeen();
  const hov = () => audio.uiHover();
  if (G.loading) return <div className="fixed inset-0 z-40 flex items-center justify-center bg-black font-serif text-2xl tracking-[0.5em] text-zinc-500">LOADING…</div>;
  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/40 to-transparent" />
      <div className="relative flex h-full flex-col justify-center px-[7vw]">
        <h1 className="title-flicker font-serif text-[min(9vw,13vh,92px)] font-bold leading-none tracking-[0.18em] text-zinc-100">UNTOLD<br />NIGHTS</h1>
        <div className="mt-4 animate-[fadeUp_2s_ease] text-lg uppercase tracking-[0.7em] text-amber-200/80">The House Sitter</div>
        <div className="mt-[4vh] flex flex-col gap-[1.2vh]">
          <button className={btn} onMouseEnter={hov} onClick={() => { audio.init(); audio.uiClick(); story.newGame(); }}>New Game</button>
          <button className={btn} disabled={!story.hasSave()} onMouseEnter={hov} onClick={() => { audio.init(); audio.uiClick(); if (!story.load()) alert("No valid save found."); }}>Continue</button>
          <button className={btn} onMouseEnter={hov} onClick={() => { audio.uiClick(); setSettingsOpen(true); }}>Settings</button>
          <button className={btn} onMouseEnter={hov} onClick={() => { audio.uiClick(); window.close(); setBye(true); }}>Exit</button>
        </div>
        <div className="absolute bottom-3 right-[3vw] flex items-center gap-6 text-[11px] uppercase tracking-[0.3em] text-zinc-500">
          <span>Endings:</span>{(["escaped", "toolate", "untold"] as const).map((e) => <span key={e} className={seen[e] ? "text-amber-200" : "text-zinc-700"}>{seen[e] ? e === "toolate" ? "Too Late" : e : "???"}</span>)}
          <span className="ml-6 normal-case tracking-normal text-zinc-600">Headphones recommended · Best played in the dark</span>
        </div>
      </div>
      {settingsOpen && <SettingsPanel onClose={() => setSettingsOpen(false)} />}
      {bye && <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black text-zinc-400"><p className="font-serif text-3xl tracking-[0.4em]">GOODNIGHT</p><p className="mt-4 text-sm">You can close this tab now.</p><button onClick={() => setBye(false)} className="mt-8 text-xs uppercase tracking-widest underline">Back</button></div>}
    </div>
  );
}

export function PauseMenu() {
  useGame();
  const [s, setS] = useState(false);
  if (s) return <SettingsPanel onClose={() => setS(false)} />;
  return (
    <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="flex flex-col gap-3"><h2 className="mb-4 font-serif text-4xl tracking-[0.4em] text-zinc-200">PAUSED</h2>
        <button className={btn} onClick={() => { audio.uiClick(); engine.resume(); }}>Resume</button>
        <button className={btn} onClick={() => { audio.uiClick(); story.save(); }}>Save game</button>
        <button className={btn} disabled={!story.hasSave()} onClick={() => { audio.uiClick(); G.paused = false; audio.pause(false); story.load(); }}>Load game</button>
        <button className={btn} onClick={() => { audio.uiClick(); setS(true); }}>Settings</button>
        <button className={btn} onClick={() => { audio.uiClick(); audio.pause(false); engine.toMenu(); }}>Quit to menu</button>
        {G.lastSave && <p className="text-xs text-zinc-500">Last save: {G.lastSave}</p>}
      </div>
    </div>
  );
}

export function Inventory() {
  useGame();
  const [tab, setTab] = useState<"items" | "journal">("items");
  const [sel, setSel] = useState<string | null>(null);
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/65 backdrop-blur-sm" onMouseDown={(e) => e.stopPropagation()}>
      <div className="h-[min(560px,88vh)] w-[min(820px,94vw)] rounded border border-white/15 bg-zinc-950/95 p-6 text-zinc-100 shadow-2xl">
        <div className="mb-4 flex items-center gap-4"><button onClick={() => setTab("items")} className={`text-sm uppercase tracking-[0.3em] ${tab === "items" ? "text-amber-300" : "text-zinc-500"}`}>Inventory</button><button onClick={() => setTab("journal")} className={`text-sm uppercase tracking-[0.3em] ${tab === "journal" ? "text-amber-300" : "text-zinc-500"}`}>Journal · Evidence {evidenceCount()}/5</button><button onClick={() => engine.closeInv()} className="ml-auto text-zinc-500 hover:text-white">✕ (I)</button></div>
        {tab === "items" && (
          <div className="grid h-[88%] grid-cols-[1fr_1.2fr] gap-6"><div className="grid auto-rows-min grid-cols-4 gap-2 overflow-y-auto">{G.inv.map((id) => <button key={id} onClick={() => setSel(id)} className={`aspect-square rounded border text-3xl ${sel === id ? "border-amber-300 bg-white/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>{ITEMS[id]?.icon ?? "📦"}</button>)}{G.inv.length === 0 && <p className="col-span-4 text-sm text-zinc-500">Empty pockets.</p>}</div>
            <div className="rounded border border-white/10 bg-black/40 p-4">{sel && ITEMS[sel] ? (<><div className="text-5xl">{ITEMS[sel].icon}</div><div className="mt-3 text-lg">{ITEMS[sel].name}</div><p className="mt-2 text-sm text-zinc-400">{ITEMS[sel].desc}</p>{sel === "flashlight" && <button onClick={() => engine.toggleFlash()} className="mt-4 border border-white/20 px-4 py-1.5 text-xs uppercase tracking-widest hover:bg-white/10">{G.flashlight ? "Turn off" : "Turn on"}</button>}</>) : <p className="text-sm text-zinc-500">Select an item.</p>}</div></div>
        )}
        {tab === "journal" && (
          <div className="grid h-[88%] grid-cols-[1fr_1.4fr] gap-6"><div className="space-y-1 overflow-y-auto">{G.notes.length === 0 && <p className="text-sm text-zinc-500">Nothing found yet.</p>}{G.notes.map((n) => <button key={n.id} onClick={() => setSel(n.id)} className={`block w-full rounded border px-3 py-2 text-left text-sm ${sel === n.id ? "border-amber-300 bg-white/10" : "border-white/10 hover:bg-white/5"}`}>{n.evidence ? "🔎 " : "📄 "}{n.title}</button>)}</div>
            <div className="overflow-y-auto rounded border border-white/10 bg-black/40 p-4">{sel && NOTES[sel] && G.notes.find((n) => n.id === sel) ? (<>{NOTES[sel].art && <PhotoArt id={NOTES[sel].art === "baby" ? "ev_babyphoto" : NOTES[sel].art === "polaroid" ? "ev_polaroids" : NOTES[sel].art === "notebook" ? "ev_camp_log" : NOTES[sel].art === "letters" ? "ev_letters" : NOTES[sel].art === "box" ? "ev_adoption" : "x"} className="mb-3 h-28 w-full rounded" />}<h3 className="mb-2 text-amber-200">{NOTES[sel].title}</h3><p className="whitespace-pre-line text-[13px] leading-relaxed text-zinc-300">{NOTES[sel].body}</p></>) : <p className="text-sm text-zinc-500">Select a document.</p>}</div></div>
        )}
      </div>
    </div>
  );
}

export function Reader() {
  useGame(); const n = G.reading!;
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70" onMouseDown={() => { G.reading = null; emit(); }}>
      <div className="max-h-[88vh] w-[min(560px,92vw)] animate-[fadeUp_.35s_ease] overflow-y-auto rounded-sm bg-[#e6dcc2] p-8 font-serif text-[#2a2118] shadow-[0_0_80px_rgba(0,0,0,.9)] [transform:rotate(-0.6deg)]">
        {n.art && ["baby", "polaroid", "notebook", "letters", "box"].includes(n.art) && <PhotoArt id={n.art === "baby" ? "ev_babyphoto" : n.art === "polaroid" ? "ev_polaroids" : n.art === "notebook" ? "ev_camp_log" : n.art === "letters" ? "ev_letters" : "ev_adoption"} className="mb-4 h-36 w-full rounded-sm" />}
        <h3 className="mb-3 text-xl font-bold">{n.title}</h3><p className="whitespace-pre-line text-[15px] leading-relaxed">{n.body}</p>
        <p className="mt-5 text-right text-xs italic text-[#6a5a44]">{n.evidence ? "Evidence photographed. " : ""}Press E or click to put it down</p>
      </div>
    </div>
  );
}

export function Ending() {
  useGame(); const kind = G.ending!; const e = story.endingText(kind);
  const col = kind === "escaped" ? "text-sky-200" : kind === "toolate" ? "text-red-400" : "text-amber-200";
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-black text-zinc-300">
      <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center px-6 py-16">
        <h1 className={`ending-title font-serif text-7xl tracking-[0.3em] ${col}`}>{e.title}</h1>
        <p className="mt-2 text-sm uppercase tracking-[0.5em] text-zinc-500">{e.sub}</p>
        <div className="mt-10 space-y-5 text-[17px] leading-relaxed">{e.paras.map((p, i) => <p key={i} className="opacity-0 animate-[fadeUp_1.6s_ease_forwards]" style={{ animationDelay: `${2 + i * 2.6}s` }}>{p}</p>)}</div>
        {e.file && <div className="mt-10 border border-amber-200/30 bg-amber-200/5 p-5 font-mono text-[13px] leading-relaxed text-amber-100/90 opacity-0 animate-[fadeUp_1.6s_ease_forwards]" style={{ animationDelay: `${2 + e.paras.length * 2.6}s` }}>{e.file.map((l, i) => <div key={i} className={i === 0 ? "mb-2 font-bold" : ""}>{l}</div>)}</div>}
        <div className="mt-12 flex flex-wrap gap-4 opacity-0 animate-[fadeUp_1.6s_ease_forwards]" style={{ animationDelay: `${3 + e.paras.length * 2.6}s` }}>
          <button className={btn} onClick={() => { audio.uiClick(); engine.toMenu(); }}>Main menu</button>
          <button className={btn} disabled={!story.hasSave()} onClick={() => { audio.uiClick(); story.load(); }}>Retry checkpoint</button>
        </div>
        <p className="mt-6 text-xs text-zinc-600">Evidence found: {evidenceCount()}/5 · {kind !== "untold" ? "There is another ending. It needs the truth — and the courage to use it." : "All the pieces fit."}</p>
      </div>
    </div>
  );
}
