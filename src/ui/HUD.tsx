import { G, fmtClock, settings, useGame } from "../game/state";
import { engine } from "../game/engine";
import { story } from "../game/story";

export function Overlays() {
  useGame();
  const t = G.screen === "playing" ? G.tension : 0;
  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-10" style={{ background: `radial-gradient(ellipse at center, rgba(0,0,0,0) ${55 - t * 25}%, rgba(0,0,0,${0.55 + t * 0.35}) 100%)` }} />
      {settings.grain && <div className="grain pointer-events-none fixed inset-0 z-10 opacity-[0.07] mix-blend-overlay" />}
      {G.screen === "playing" && G.chase && <div className="pointer-events-none fixed inset-0 z-10 animate-pulse bg-red-900/10" />}
      <div className="pointer-events-none fixed inset-0 z-[60] bg-black" style={{ opacity: G.fade, transition: `opacity ${G.fadeMs}ms ease-in-out` }} />
    </>
  );
}

export function HUD() {
  useGame();
  const tasks = G.tasks;
  const showLock = !engine.locked && !G.paused && !G.phoneOpen && !G.invOpen && !G.reading && !G.ending && !G.dialogue;
  return (
    <div className="pointer-events-none fixed inset-0 z-20 font-sans text-white">
      {/* crosshair */}
      {!G.hidden && !G.phoneOpen && !G.invOpen && <div className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 transition-all ${G.prompt || G.prompt2 ? "h-2.5 w-2.5 ring-2 ring-white/40" : "h-1 w-1"}`} />}
      {(G.prompt || G.prompt2) && !G.dialogue && (
        <div className="absolute left-1/2 top-[56%] -translate-x-1/2 text-center text-[15px] drop-shadow-[0_2px_4px_rgba(0,0,0,.9)]">
          {G.prompt && <div className="rounded bg-black/40 px-3 py-1">{G.prompt}</div>}{G.prompt2 && <div className="mt-1 rounded bg-black/40 px-3 py-1 text-zinc-300">{G.prompt2}</div>}
        </div>
      )}
      {/* objective */}
      <div className="absolute left-5 top-5 max-w-xs text-sm drop-shadow-[0_1px_3px_rgba(0,0,0,.9)]">
        <div className="text-[11px] uppercase tracking-[0.25em] text-amber-300/80">Day {G.day} · {fmtClock(G.clock)}</div>
        {G.objective && <div className="mt-1 font-medium text-zinc-100">{G.objective}</div>}
        <ul className="mt-2 space-y-0.5 text-[13px] text-zinc-300">{tasks.map((t) => <li key={t.id} className={t.done ? "text-zinc-500 line-through" : ""}>{t.done ? "☑" : "☐"} {t.text}{t.optional && !t.done ? " (optional)" : ""}</li>)}</ul>
      </div>
      {/* toasts */}
      <div className="absolute right-5 top-5 flex flex-col items-end gap-1.5">{G.toasts.map((t) => <div key={t.id} className="animate-[fadeUp_.3s_ease] rounded bg-black/55 px-3 py-1.5 text-[13px]">{t.text}</div>)}</div>
      {G.banner && !G.phoneOpen && (
        <div key={G.banner.id} className="absolute left-1/2 top-4 w-80 -translate-x-1/2 animate-[dropIn_.4s_ease] rounded-2xl border border-white/10 bg-zinc-900/90 px-4 py-2.5 shadow-xl backdrop-blur">
          <div className="text-[11px] uppercase tracking-wider text-sky-400">📱 {G.banner.title}</div><div className="mt-0.5 line-clamp-2 text-[13px] text-zinc-100">{G.banner.text}</div><div className="mt-0.5 text-[10px] text-zinc-500">Q — open phone</div>
        </div>
      )}
      {/* subtitles */}
      {G.sub && (settings.subtitles || !G.sub.who) && !G.dialogue && (
        <div className="absolute bottom-24 left-1/2 max-w-2xl -translate-x-1/2 rounded bg-black/55 px-5 py-2 text-center text-[16px] leading-snug">
          {G.sub.who ? <span><b className="text-amber-200">{G.sub.who}:</b> {G.sub.text}</span> : <i className="text-zinc-300">{G.sub.text}</i>}
        </div>
      )}
      {/* dialogue */}
      {G.dialogue && (
        <div className="pointer-events-auto absolute bottom-16 left-1/2 w-[min(720px,92vw)] -translate-x-1/2 cursor-pointer rounded-lg border border-white/10 bg-black/75 px-6 py-4 backdrop-blur" onClick={() => story.advance()}>
          <div className="text-xs uppercase tracking-[0.25em] text-amber-300">{G.dialogue.lines[G.dialogue.i][0]}</div>
          <div className="mt-1 text-[17px] leading-relaxed">{G.dialogue.lines[G.dialogue.i][1]}</div>
          <div className="mt-2 text-right text-[11px] text-zinc-500">click / E / Space ▸</div>
        </div>
      )}
      {/* stamina & breath */}
      {G.stamina < 99 && <div className="absolute bottom-8 left-1/2 h-1.5 w-52 -translate-x-1/2 overflow-hidden rounded bg-white/15"><div className={`h-full ${G.stamina < 25 ? "bg-red-500" : "bg-white/80"}`} style={{ width: `${G.stamina}%` }} /></div>}
      {G.breath && <div className="absolute bottom-16 left-1/2 w-64 -translate-x-1/2 text-center"><div className="mb-1 text-sm tracking-widest text-red-300">HOLD YOUR BREATH — hold SPACE</div><div className="h-2 overflow-hidden rounded bg-white/15"><div className="h-full bg-sky-300" style={{ width: `${G.breath.hold}%` }} /></div></div>}
      {G.hidden && (<><div className="absolute inset-x-0 top-0 h-[43%] bg-black/95" /><div className="absolute inset-x-0 bottom-0 h-[43%] bg-black/95" /><div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-sm text-zinc-400">[E] Leave hiding spot · [Space] hold breath</div></>)}
      {G.choice && <div className="absolute bottom-1/4 left-1/2 -translate-x-1/2 animate-pulse rounded border border-white/30 bg-black/60 px-8 py-3 text-xl tracking-widest">{G.choice.text}</div>}
      {G.call?.incoming && G.call.state === "ringing" && !G.phoneOpen && (
        <div className="absolute left-1/2 top-24 w-72 -translate-x-1/2 animate-pulse rounded-2xl border border-red-900 bg-zinc-900/95 p-4 text-center"><div className="text-xs uppercase tracking-widest text-red-400">Incoming call</div><div className="my-1 text-lg">Unknown</div><div className="text-sm text-zinc-300">[E] Answer &nbsp; [X] Decline</div></div>
      )}
      {G.card && (<div className="absolute inset-0 flex flex-col items-center justify-center bg-black/30"><div className="animate-[cardIn_4s_ease_forwards] text-center"><div className="font-serif text-6xl tracking-[0.35em]">{G.card.big}</div><div className="mt-3 text-lg uppercase tracking-[0.5em] text-zinc-300">{G.card.small}</div></div></div>)}
      {showLock && <div className="absolute inset-x-0 bottom-1/3 text-center text-lg text-zinc-300"><span className="rounded bg-black/60 px-4 py-2">Click to resume control</span></div>}
    </div>
  );
}
