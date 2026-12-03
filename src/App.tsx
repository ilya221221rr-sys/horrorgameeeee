import { useEffect, useRef } from "react";
import { engine } from "./game/engine";
import { audio } from "./game/audio";
import { G, emit, useGame } from "./game/state";
import { story } from "./game/story";
import { HUD, Overlays } from "./ui/HUD";
import { Phone } from "./ui/Phone";
import { Ending, Inventory, MainMenu, PauseMenu, Reader } from "./ui/Menus";

export default function App() {
  const ref = useRef<HTMLDivElement>(null);
  useGame();
  useEffect(() => {
    if (!ref.current) return;
    engine.mount(ref.current);
    (window as unknown as Record<string, unknown>).__untold = { engine, story, G };
    G.hasSave = story.hasSave(); emit();
  }, []);
  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black text-white" onPointerDown={() => audio.init()}>
      <div ref={ref} className="absolute inset-0" />
      <Overlays />
      {G.screen === "menu" && <MainMenu />}
      {G.screen === "playing" && (
        <>
          <HUD />
          {G.phoneOpen && <Phone />}
          {G.invOpen && <Inventory />}
          {G.reading && <Reader />}
          {G.paused && <PauseMenu />}
        </>
      )}
      {G.screen === "ending" && <Ending />}
    </div>
  );
}
