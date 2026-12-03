import { useEffect, useState } from "react";
import { G, THREADS, fmtClock, threadName, useGame } from "../game/state";
import { story } from "../game/story";
import { engine } from "../game/engine";
import { audio } from "../game/audio";

export function PhotoArt({ id, className = "" }: { id: string; className?: string }) {
  const common = { viewBox: "0 0 120 90", className, preserveAspectRatio: "xMidYMid slice" } as const;
  switch (id) {
    case "moose": return (<svg {...common}><rect width="120" height="90" fill="#7a9a5a" /><rect y="55" width="120" height="35" fill="#4d6b34" /><ellipse cx="60" cy="58" rx="26" ry="14" fill="#9c7a45" /><circle cx="84" cy="42" r="11" fill="#9c7a45" /><rect x="90" y="42" width="9" height="7" rx="2" fill="#5a4126" /><path d="M78 33 l-3 -10 l8 6z" fill="#5a4126" /><rect x="42" y="64" width="6" height="16" fill="#9c7a45" /><rect x="70" y="64" width="6" height="16" fill="#9c7a45" /><path d="M34 52 q-12 -8 -8 -18" stroke="#5a4126" strokeWidth="5" fill="none" /></svg>);
    case "house": return (<svg {...common}><rect width="120" height="90" fill="#a9c6e0" /><rect y="62" width="120" height="28" fill="#496b35" /><rect x="22" y="36" width="64" height="30" fill="#7e8a96" /><path d="M16 38 L54 14 L92 38z" fill="#33343a" /><rect x="86" y="46" width="26" height="20" fill="#8d8c88" /><rect x="48" y="48" width="9" height="18" fill="#3b5a80" /><rect x="30" y="44" width="11" height="9" fill="#cfe3f0" /><rect x="64" y="44" width="11" height="9" fill="#cfe3f0" /></svg>);
    case "ev_babyphoto": return (<svg {...common}><rect width="120" height="90" fill="#cdbf9f" /><rect x="8" y="8" width="104" height="74" fill="#d8cdb3" stroke="#a89a78" /><circle cx="48" cy="36" r="11" fill="#c99877" /><path d="M32 30 q16 -22 32 0 l2 18 h-36z" fill="#4a3020" /><rect x="34" y="46" width="30" height="30" rx="6" fill="#b7c7d3" /><ellipse cx="72" cy="58" rx="14" ry="9" fill="#f1e6cf" /><circle cx="80" cy="54" r="5" fill="#d9a684" /></svg>);
    case "ev_polaroids": return (<svg {...common}><rect width="120" height="90" fill="#1a1e27" /><g transform="rotate(-6 40 45)"><rect x="12" y="12" width="50" height="62" fill="#e9e4d6" /><rect x="16" y="16" width="42" height="42" fill="#35455a" /><rect x="26" y="28" width="22" height="26" fill="#d8b66a" /><circle cx="37" cy="36" r="5" fill="#222" /></g><g transform="rotate(8 85 45)"><rect x="60" y="18" width="50" height="62" fill="#e9e4d6" /><rect x="64" y="22" width="42" height="42" fill="#1e2a38" /><rect x="72" y="30" width="26" height="30" fill="#e6c98a" /></g></svg>);
    case "ev_camp_log": return (<svg {...common}><rect width="120" height="90" fill="#2a2a28" /><rect x="22" y="10" width="76" height="72" fill="#e8e0c8" /><g stroke="#333" strokeWidth="1.6">{[20, 28, 36, 44, 52, 60, 68].map((y) => <line key={y} x1="30" x2={92 - (y % 3) * 8} y1={y} y2={y} />)}</g><circle cx="26" cy="20" r="2" fill="#555" /><circle cx="26" cy="40" r="2" fill="#555" /><circle cx="26" cy="60" r="2" fill="#555" /></svg>);
    case "ev_letters": return (<svg {...common}><rect width="120" height="90" fill="#3b2a22" /><g transform="rotate(-8 60 45)"><rect x="20" y="22" width="64" height="42" fill="#e5dcc4" /><path d="M20 22 L52 46 L84 22" stroke="#9a8a6a" fill="none" /></g><g transform="rotate(5 60 45)"><rect x="34" y="30" width="64" height="42" fill="#efe6cf" /><rect x="52" y="44" width="30" height="10" fill="none" stroke="#b02a2a" strokeWidth="1.6" /><text x="54" y="52" fontSize="7" fill="#b02a2a" fontFamily="monospace">REFUSED</text></g></svg>);
    case "ev_adoption": return (<svg {...common}><rect width="120" height="90" fill="#2c2a28" /><rect x="22" y="30" width="76" height="46" fill="#9a7a52" /><rect x="22" y="22" width="76" height="12" fill="#a98862" /><rect x="40" y="46" width="40" height="16" fill="#e8e0c8" /><text x="44" y="57" fontSize="8" fill="#333" fontFamily="serif">N. — 1999</text></svg>);
  }
  return <svg {...common}><rect width="120" height="90" fill="#333" /></svg>;
}
export const PHOTO_NAMES: Record<string, string> = { moose: "Moose", house: "Harper house", ev_babyphoto: "Hidden photograph", ev_polaroids: "Polaroids", ev_camp_log: "Notebook", ev_letters: "Letters", ev_adoption: "Box “N. — 1999”" };

type View = { app: "home" | "messages" | "thread" | "calls" | "contacts" | "photos" | "photo"; id?: string };

export function Phone() {
  useGame();
  const [v, setV] = useState<View>({ app: "home" });
  const totalUnread = Object.values(G.unread).reduce((a, b) => a + b, 0);
  useEffect(() => { if (v.app === "thread" && v.id && (G.unread[v.id] || 0) > 0) story.markRead(v.id); });
  const noSvc = G.day === 3 && G.phase !== "d3_morning";
  const back = () => setV(v.app === "thread" ? { app: "messages" } : v.app === "photo" ? { app: "photos" } : { app: "home" });

  const threads = Array.from(new Set(G.msgs.map((m) => m.thread)));
  const last = (t: string) => [...G.msgs].reverse().find((m) => m.thread === t)!;
  threads.sort((a, b) => last(b).id - last(a).id);
  const contacts = ["sara", "mom", "jake", ...(threads.includes("unk") ? ["unk"] : [])];

  const CallScreen = () => {
    const c = G.call!;
    return (
      <div className="absolute inset-0 z-20 flex flex-col items-center bg-gradient-to-b from-zinc-800 to-black px-5 pt-14 text-white">
        <div className="text-xs uppercase tracking-widest text-zinc-400">{c.state === "ringing" ? (c.incoming ? "incoming call" : "calling…") : c.state === "connected" ? "connected" : "call ended"}</div>
        <div className="mt-2 text-2xl font-light">{threadName(c.who)}</div>
        <div className="text-xs text-zinc-400">{THREADS[c.who]?.num}</div>
        <div className="mt-5 flex w-full flex-1 flex-col gap-2 overflow-y-auto text-sm text-zinc-200">{c.lines.map((l, i) => <p key={i} className={`animate-[fadeUp_.5s_ease] ${l.startsWith("[") ? "italic text-zinc-400" : ""}`}>{l}</p>)}</div>
        <div className="mb-8 flex gap-8">
          {c.incoming && c.state === "ringing" && <button onClick={() => story.answer()} className="h-14 w-14 rounded-full bg-green-600 text-2xl hover:bg-green-500">📞</button>}
          <button onClick={() => story.hangUp()} className="h-14 w-14 rounded-full bg-red-600 text-2xl hover:bg-red-500">✕</button>
        </div>
      </div>
    );
  };

  const Icon = ({ label, emoji, onClick, badge, active }: { label: string; emoji: string; onClick: () => void; badge?: number; active?: boolean }) => (
    <button onClick={onClick} className="group flex flex-col items-center gap-1">
      <div className={`relative flex h-14 w-14 items-center justify-center rounded-2xl text-2xl shadow-lg transition group-hover:scale-105 ${active ? "bg-amber-300 text-black" : "bg-white/15 backdrop-blur"}`}>
        {emoji}{!!badge && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold">{badge}</span>}
      </div>
      <span className="text-[11px] text-white/90">{label}</span>
    </button>
  );

  return (
    <div className="pointer-events-auto fixed bottom-0 right-[4vw] z-30 origin-bottom animate-[phoneUp_.35s_ease] [transform:rotate(-2deg)]" style={{ height: "min(92vh, 700px)", aspectRatio: "9/18.5" }}>
      <div className="relative h-full w-full overflow-hidden rounded-[2.6rem] border-[10px] border-zinc-900 bg-black shadow-[0_0_60px_rgba(0,0,0,.8)] ring-1 ring-zinc-700">
        <div className="absolute left-1/2 top-2 z-30 h-5 w-24 -translate-x-1/2 rounded-full bg-black" />
        <div className="absolute inset-x-0 top-0 z-20 flex justify-between px-6 pt-2.5 text-[11px] font-medium text-white"><span>{fmtClock(G.clock)}</span><span>{noSvc ? "No service" : "▂▄▆█"}  🔋{G.phoneBattery}%</span></div>
        {G.call && <CallScreen />}
        {v.app === "home" && (
          <div className="flex h-full flex-col bg-[radial-gradient(circle_at_30%_20%,#3a4a6a,#10131c_70%)] px-5 pb-6 pt-14">
            <div className="mb-6 text-center text-white"><div className="text-5xl font-thin">{fmtClock(G.clock).split(" ")[0]}</div><div className="text-xs text-white/60">Day {G.day} · {G.day === 3 && G.phase !== "d3_morning" ? "storm warning" : "light rain"}</div></div>
            <div className="grid grid-cols-4 gap-y-5">
              <Icon label="Messages" emoji="💬" badge={totalUnread} onClick={() => setV({ app: "messages" })} />
              <Icon label="Phone" emoji="📞" onClick={() => setV({ app: "calls" })} />
              <Icon label="Contacts" emoji="👤" onClick={() => setV({ app: "contacts" })} />
              <Icon label="Photos" emoji="🖼️" onClick={() => setV({ app: "photos" })} />
              <Icon label="Torch" emoji="🔦" active={G.flashlight} onClick={() => engine.toggleFlash()} />
            </div>
            <div className="mt-auto rounded-2xl bg-black/40 p-3 text-center text-[11px] text-white/60">{G.phoneBattery <= 10 ? "⚠ Low battery" : "Q / Tab to close"}</div>
          </div>
        )}
        {v.app !== "home" && (
          <div className="flex h-full flex-col bg-zinc-950 pt-11 text-white">
            <div className="flex items-center gap-2 border-b border-zinc-800 px-3 pb-2"><button onClick={back} className="text-lg text-sky-400">‹</button>
              <div className="flex-1 text-center text-sm font-semibold">{v.app === "messages" ? "Messages" : v.app === "thread" ? threadName(v.id!) : v.app === "calls" ? "Recents" : v.app === "contacts" ? "Contacts" : v.app === "photo" ? PHOTO_NAMES[v.id!] : "Photos"}</div><div className="w-4" /></div>
            <div className="flex-1 overflow-y-auto">
              {v.app === "messages" && (threads.length === 0 ? <p className="p-6 text-center text-sm text-zinc-500">No messages</p> : threads.map((t) => (
                <button key={t} onClick={() => setV({ app: "thread", id: t })} className="flex w-full items-center gap-3 border-b border-zinc-900 px-3 py-3 text-left hover:bg-zinc-900">
                  <div className={`flex h-10 w-10 items-center justify-center rounded-full text-sm ${t === "unk" ? "bg-red-900" : "bg-zinc-700"}`}>{t === "unk" ? "?" : threadName(t)[0]}</div>
                  <div className="min-w-0 flex-1"><div className="flex justify-between text-sm font-medium"><span>{threadName(t)}</span><span className="text-[10px] text-zinc-500">{last(t).time}</span></div><div className="truncate text-xs text-zinc-400">{last(t).text}</div></div>
                  {(G.unread[t] || 0) > 0 && <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />}
                </button>)))}
              {v.app === "thread" && (
                <div className="flex min-h-full flex-col justify-end gap-2 p-3">
                  {G.msgs.filter((m) => m.thread === v.id).map((m) => (
                    <div key={m.id} className={`flex flex-col ${m.out ? "items-end" : "items-start"}`}>
                      <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-[13px] leading-snug ${m.out ? "bg-sky-600" : v.id === "unk" ? "bg-red-950 text-red-100" : "bg-zinc-800"}`}>{m.text}</div>
                      <span className="mt-0.5 text-[9px] text-zinc-500">{m.time}{m.failed ? <span className="text-red-500"> · Not delivered ⚠</span> : ""}</span>
                    </div>))}
                  {G.replies && G.replies.thread === v.id && <div className="mt-2 flex flex-col gap-1.5 border-t border-zinc-800 pt-2">{G.replies.opts.map((o) => <button key={o.id} onClick={() => story.sendReply(o.id)} className="rounded-xl border border-sky-700 px-3 py-2 text-left text-[12px] text-sky-300 hover:bg-sky-950">{o.text}</button>)}</div>}
                  {v.id === "unk" && !G.replies && <p className="pt-2 text-center text-[10px] text-zinc-600">This number can't receive replies.</p>}
                </div>)}
              {v.app === "calls" && (G.calls.length === 0 ? <p className="p-6 text-center text-sm text-zinc-500">No recent calls</p> : [...G.calls].reverse().map((c, i) => (
                <button key={i} onClick={() => story.callContact(c.who)} className="flex w-full items-center justify-between border-b border-zinc-900 px-4 py-3 text-left hover:bg-zinc-900">
                  <div><div className={`text-sm ${c.kind === "missed" ? "text-red-400" : ""}`}>{threadName(c.who)}</div><div className="text-[11px] text-zinc-500">{c.kind === "in" ? "Incoming" : c.kind === "out" ? "Outgoing" : "Missed call"} · Day {c.day}</div></div>
                  <span className="text-xs text-zinc-500">{c.time}</span></button>)))}
              {v.app === "contacts" && contacts.map((t) => (
                <div key={t} className="flex items-center justify-between border-b border-zinc-900 px-4 py-3"><div><div className="text-sm">{threadName(t)}</div><div className="text-[11px] text-zinc-500">{THREADS[t].num}</div></div>
                  <button disabled={!!G.call} onClick={() => { audio.click(null, 0.3); story.callContact(t); }} className="rounded-full bg-green-700 px-3 py-1.5 text-sm hover:bg-green-600 disabled:opacity-40">📞</button></div>))}
              {v.app === "photos" && <div className="grid grid-cols-3 gap-1 p-1">{G.photos.map((p) => <button key={p} onClick={() => setV({ app: "photo", id: p })} className="aspect-square overflow-hidden bg-zinc-800"><PhotoArt id={p} className="h-full w-full" /></button>)}</div>}
              {v.app === "photo" && <div className="p-3"><PhotoArt id={v.id!} className="w-full rounded-lg" /><p className="mt-3 text-center text-sm text-zinc-300">{PHOTO_NAMES[v.id!]}</p>{v.id!.startsWith("ev_") && <p className="mt-1 text-center text-[11px] text-amber-500">Evidence — see Journal (I) for details</p>}</div>}
            </div>
          </div>
        )}
        <div className="absolute inset-x-0 bottom-1 z-30 flex justify-center"><button onClick={() => setV({ app: "home" })} className="h-1 w-24 rounded-full bg-white/60" /></div>
      </div>
    </div>
  );
}
