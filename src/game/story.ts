import * as THREE from "three";
import { engine } from "./engine";
import { audio } from "./audio";
import { G, emit, sub, toast, banner, card, fmtClock, hasItem, resetGame, threadName, Note, Ending } from "./state";
import type { Mover } from "./world";

const V3 = THREE.Vector3;
const F = () => G.flags;

export const NOTES: Record<string, Note> = {
  instructions: {
    id: "instructions", title: "Instructions — on the fridge", art: "list",
    body: `HARPER HOUSE — WHILE WE'RE AWAY

1. MOOSE — two scoops at 6 PM. Fresh water. He likes to be talked to.
2. PLANTS — living room, den, upstairs hall. A little water. No more.
3. TRASH — bins by the garage, outside.
4. Lock the front and back doors every night. Windows too.
5. If the power goes out, the flashlight is yours.
6. Please stay out of the storage room upstairs. It's only boxes.
7. Sara: (555) 014-2281.
8. If someone knocks on the back door at night, do not open it — even if they say they're a friend of the family.

— S.`,
  },
  guest_card: { id: "guest_card", title: "Folded card", body: "Ethan —\n\nThank you for doing this. Make yourself at home. The guest room is the one at the end of the upstairs hall.\n\nIt used to be mine, when I was your age. The bed is better than it looks.\n\n— Sara" },
  babyphoto: {
    id: "babyphoto", evidence: true, art: "baby", title: "Hidden photograph",
    body: "Behind the glossy print in the picture frame, someone has slipped an older photograph: a teenage girl — Sara, maybe seventeen — in a hospital gown, holding a newborn.\n\nOn the back, in blue ink:\n\n\"Nathan. March 12, 1999.\nI'm sorry. I'm so sorry.\"\n\nSomeone turned this frame face-down on purpose. Someone wanted it found.",
  },
  polaroids: {
    id: "polaroids", evidence: true, art: "polaroid", title: "Polaroids on the back step",
    body: "Three Polaroids, warped by the damp. Each one was taken from outside, through a window.\n\n• You, at the kitchen table, eating cereal.\n• You in the living room with the TV on.\n• You carrying the trash bag to the bins at dusk.\n\nThe dates are written in marker. The first one is from yesterday.\n\nOn the back of the last one: \"You're in my room.\"",
  },
  polaroid_night: { id: "polaroid_night", art: "polaroid", title: "Polaroid, left on the step", body: "A fresh Polaroid, still developing: the back door, seen from the yard. The door is open. You are standing in it.\n\nWritten underneath: \"Thank you.\"" },
  camp_log: {
    id: "camp_log", evidence: true, art: "notebook", title: "Notebook — behind the garage shelves",
    body: "A spiral notebook in neat block capitals. Someone has been living behind these shelves.\n\nMARCH 3 — Sara leaves for Denver on the 14th. M. goes with her. House empty three days. The dog is a problem.\n\nMARCH 8 — Spare key is under the third flowerpot on the porch. She never changed that.\n\nMARCH 14 — A boy arrives 3:40 PM. Young. Careless. Leaves the kitchen window unlocked.\n\nHe sleeps in my room.\n\nI don't want to hurt anyone. I want her to open the door. Twenty-six years. Just open the door.",
  },
  letters: {
    id: "letters", evidence: true, art: "letters", title: "Bundle of letters — desk drawer",
    body: "Seven envelopes addressed to Sara Harper. Every one is stamped REFUSED — RETURN TO SENDER in her handwriting. Every one is signed \"N.\"\n\n2019 — \"I found you. The agency gave me your name after I turned 21. I won't ask for anything. I only want to see the house where I was born.\"\n\n2022 — \"You send the letters back unopened. But you kept the envelopes, and I can see you read the return address.\"\n\nLast one, five weeks ago — \"I came to the back door. You saw me through the glass. You turned off the light. I understand now. I'll stop knocking. I'll wait inside.\"",
  },
  adoption: {
    id: "adoption", evidence: true, art: "box", title: "Box marked \"N. — 1999\"",
    body: "A hospital bracelet: BABY BOY HARPER. A knitted cap, yellowed. A release of parental rights signed by S. Harper, age 17, and countersigned by her father.\n\nFolded under the cap, a note in Sara's handwriting:\n\n\"I kept him five days in the room at the end of the hall. On the sixth day Dad made the call. I have never said his name out loud again.\"\n\nThe room at the end of the hall is the guest room. Your room.",
  },
};
const EVIDENCE = ["babyphoto", "polaroids", "camp", "letters", "adoption"];
export const evidenceCount = () => EVIDENCE.filter((k) => F()[k]).length;

const ROOMS_OUT = ["porch", "yard", "back", "road"];
const GROUND_WINS = ["w_liv1", "w_liv2", "w_liv3", "w_den", "w_kit1", "w_kit2", "w_kit3"];

class Story {
  t = 0; pollT = 0; dlgDone: (() => void) | null = null; msgId = 1; unkDone = false; carState = 0; knockStage = 0; knockT = 0; dogT = 8; finaleStage = 0; callTimer = 0;
  get w() { return engine.world; }
  get st() { return engine.stalker; }

  // ================= generic helpers =================
  say(lines: [string, string][], done?: () => void) { G.dialogue = { lines, i: 0 }; this.dlgDone = done ?? null; audio.uiHover(); emit(); }
  advance() {
    if (!G.dialogue) return; G.dialogue.i++; audio.uiHover();
    if (G.dialogue.i >= G.dialogue.lines.length) { G.dialogue = null; const d = this.dlgDone; this.dlgDone = null; d?.(); }
    emit();
  }
  addTask(id: string, text: string, optional = false) { if (!G.tasks.find((t) => t.id === id)) G.tasks.push({ id, text, done: false, optional }); emit(); }
  setTaskText(id: string, text: string) { const t = G.tasks.find((q) => q.id === id); if (t) t.text = text; }
  has(id: string) { return !!G.tasks.find((t) => t.id === id); }
  done(id: string) { return !!G.tasks.find((t) => t.id === id)?.done; }
  complete(id: string) {
    const t = G.tasks.find((q) => q.id === id); if (!t || t.done) return; t.done = true; toast(`✔ ${t.text}`); audio.click(null, 0.3); emit(); this.progress();
  }
  allRequired(prefix?: string) { const l = G.tasks.filter((t) => !t.optional && (!prefix || t.id.startsWith(prefix))); return l.length > 0 && l.every((t) => t.done); }
  obj(text: string) { G.objective = text; emit(); }
  sight(x: number, z: number, yaw: number, cb: () => void, o: { minDist?: number; maxT?: number } = {}) {
    this.st.minDist = o.minDist ?? 5; this.st.noVanish = false; this.st.showSighting(x, z, 0, yaw, o.maxT ?? 14); this.st.onVanish = cb;
  }
  text(thread: string, body: string, delay = 0, failed = false) {
    const go = () => {
      G.msgs.push({ id: this.msgId++, thread, text: body, out: false, time: fmtClock(G.clock), failed });
      G.unread[thread] = (G.unread[thread] || 0) + 1;
      if (!G.phoneOpen) { audio.notify(); banner(threadName(thread), body); } else audio.notify();
      emit();
    };
    if (delay > 0) engine.after(delay, go); else go();
  }
  out(thread: string, body: string, failed = false) { G.msgs.push({ id: this.msgId++, thread, text: body, out: true, time: fmtClock(G.clock), failed }); emit(); }
  offer(thread: string, opts: { id: string; text: string }[], delay = 2) { engine.after(delay, () => { G.replies = { thread, opts }; emit(); }); }
  sendReply(id: string) {
    if (!G.replies) return; const o = G.replies.opts.find((q) => q.id === id); if (!o) return; const th = G.replies.thread; G.replies = null; this.out(th, o.text); audio.click(null, 0.3);
    switch (id) {
      case "mom1": this.text("mom", "Love you. Lock the doors!", 4); break;
      case "unk_a": this.text("unk", "Someone who used to live here.", 5); break;
      case "unk_b": this.text("unk", "No. It's the right house.", 5); break;
      case "sara_a": this.text("sara", "Don't answer it. Don't text back. Lock the back door and stay inside.", 6); this.complete("d2_sara"); break;
      case "sara_b": this.text("sara", "He's never weird. Keep the doors locked. I'll call when I can.", 6); this.complete("d2_sara"); break;
      case "jake_a": this.text("jake", "WHAT?? call the sheriff rn", 3); this.text("jake", "i called them. roads are flooding, they said they'll swing by when they can. stay inside. im coming first thing tmrw", 22); break;
      case "jake_b": this.text("jake", "k. storm's nasty tho, stay in", 4); break;
    }
  }
  markRead(thread: string) { G.unread[thread] = 0; emit(); }
  phoneOpened() { if (!F().phone_used) { F().phone_used = true; } }

  // ================= notes / evidence =================
  readNote(id: string) {
    const n = NOTES[id]; if (!n) return;
    if (!G.notes.find((q) => q.id === id)) G.notes.push(n);
    if (n.evidence && !F()["ev_" + id]) {
      F()["ev_" + id] = true;
      const key = id === "camp_log" ? "camp" : id; F()[key] = true; G.photos.push("ev_" + id);
      toast(`Evidence photographed (${evidenceCount()}/5) — saved to Photos`, 4.5);
      if (key === "letters") { banner("Contacts", "The unknown number is signed “N.” in the letters.", 5); }
    }
    G.reading = n; audio.paper(); emit();
    if (this.has("d3_evidence")) this.setTaskText("d3_evidence", `Find out who he is — evidence ${evidenceCount()}/5`);
  }

  // ================= interaction labels =================
  label(id: string): string | null {
    const f = F();
    switch (id) {
      case "sara": return G.phase === "d1_arrive" && !f.sara_done ? "Talk to Sara" : null;
      case "dog": return G.day === 1 ? "Pet Moose" : "Check on Moose";
      case "foodbag": return hasItem("food") ? null : "Take a scoop of dog food";
      case "bowl": return hasItem("food") ? "Fill Moose's bowl" : f.fed_today ? "Moose's bowl" : "Moose's bowl (empty)";
      case "plant_living": case "plant_den": case "plant_up": return f["w_" + id] ? null : hasItem("can") ? "Water the plant" : "Plant (soil is dry)";
      case "bin1": case "bin2": return hasItem("trash") ? "Throw out the trash" : null;
      case "note_fridge": return "Read the list on the fridge";
      case "frame_turned": return f.babyphoto ? "Picture frame" : "Pick up the turned picture frame";
      case "polaroids": return "Pick up the Polaroids";
      case "polaroid_night": return "Look at the Polaroid";
      case "camp_log": return "Read the notebook";
      case "camp_bag": return "Search the sleeping bag";
      case "box_adopt": return "Open the box marked “N. — 1999”";
      case "chair_odd": return "Inspect the chair";
      case "charger": return f.docked ? (f.power_out && !f.has_phone ? "Take your phone" : f.has_phone ? null : "Your phone is charging") : G.day === 3 && G.phase !== "d3_morning" && G.phase !== "d3_day" ? "Plug in phone & set keys down" : null;
      case "tv": return G.blackout ? null : this.w.tv.ch === 0 ? "Turn on TV" : "Change channel";
      case "bed_guest": return f.can_sleep ? "Go to sleep" : null;
    }
    return null;
  }
  label2(id: string): string | null { if (id === "tv" && this.w.tv.ch > 0) return "Turn off TV"; return null; }

  use2(id: string) { if (id === "tv") { this.w.setTV(0); audio.click(null, 0.5); } }
  use(id: string) {
    const f = F(), w = this.w;
    switch (id) {
      case "sara": this.talkSara(); break;
      case "dog":
        if (G.day === 1) { sub("Ethan", "Hey, Moose. Good boy. Big job for such a big dog.", 3.5); audio.whine(engine.dog.group.position); f.met_dog = true; }
        else if (G.day === 2) { sub("Ethan", "He won't look at me. He just keeps staring at the back door and shaking.", 4.5); audio.growl(engine.dog.group.position, 1.5, 0.6); this.complete("d2_moose"); }
        else sub("Ethan", "He's under the table, trembling. He knows something's wrong.", 4);
        break;
      case "foodbag": G.inv.push("food"); audio.pickup(); toast("Picked up: Dog Food"); emit(); break;
      case "bowl":
        if (hasItem("food")) {
          G.inv = G.inv.filter((i) => i !== "food"); w.objs.bowlFood.visible = true; audio.eat(w.objs.bowl?.position); f.fed_today = true; emit();
          if (G.day === 2 && G.phase === "d2_morning") { sub("Ethan", "Moose ignores the bowl entirely. He's never done that.", 3.5); } else { this.complete("feed"); this.complete("d2_feed"); this.complete("d3_dog"); sub("Ethan", "Eat up, buddy.", 2.5); }
        } else sub("Ethan", f.fed_today ? "Moose's bowl. Still full." : "Moose's bowl is empty.", 2.5);
        break;
      case "plant_living": case "plant_den": case "plant_up":
        if (!hasItem("can")) { sub("Ethan", "The soil's dry. I need the watering can — Sara said it's in the laundry room.", 3.5); break; }
        f["w_" + id] = true; audio.pour(w.objs[id]?.position); toast("Watered"); emit();
        if (f.w_plant_living && f.w_plant_den && f.w_plant_up) this.complete("water"); break;
      case "bin1": case "bin2": G.inv = G.inv.filter((i) => i !== "trash"); audio.click(null, 0.6); toast("Trash thrown out"); this.complete("trash"); emit(); this.binSight(); break;
      case "note_fridge": this.readNote("instructions"); f.read_list = true; this.complete("list"); break;
      case "frame_turned": this.readNote("babyphoto"); break;
      case "polaroids": w.objs.polaroids.visible = false; this.readNote("polaroids"); this.complete("d2_yard"); break;
      case "polaroid_night": this.readNote("polaroid_night"); break;
      case "camp_log": this.readNote("camp_log"); this.complete("d3_garage"); break;
      case "camp_bag": sub("Ethan", "Damp, still warm in the middle. Cigarette butts, a granola wrapper. Someone has been sleeping right behind the garage shelves.", 6); this.complete("d3_garage"); break;
      case "letters": this.readNote("letters"); break;
      case "box_adopt": this.readNote("adoption"); break;
      case "chair_odd": sub("Ethan", "That chair wasn't there last night. Someone dragged it to the back door, and the mud on the legs is fresh.", 5); break;
      case "charger": this.charger(); break;
      case "tv": this.tvUse(); break;
      case "bed_guest": this.sleep(); break;
    }
  }
  picked(id: string) {
    if (id === "p_can") this.complete("get_can");
    if (id === "p_guestnote") this.readNote("guest_card");
    if (id === "p_deskkey") sub("Ethan", "A small brass key. Looks like it'd fit a desk drawer.", 3.5);
    if (id === "p_keys") this.checkEscapeObjective();
  }
  switched(_id: string, _on: boolean) { void _id; void _on; }
  onCreak() { }
  hide(id: string) { engine.hide(id); }
  doorHook(m: Mover): boolean {
    if (m.id === "door_back" && this.knockStage > 0 && this.knockStage < 5 && m.tgt === 0 && !F().opened_back) {
      F().opened_back = true; m.bolted = false; m.locked = false; m.open(); this.knockStage = 9; this.openedBack(); return true;
    }
    return false;
  }

  // ================= TV =================
  tvUse() {
    const w = this.w; if (!w.power) return;
    const ch = (w.tv.ch + 1) % 3; w.setTV(ch); audio.click(null, 0.5);
    if (ch === 1) { sub("TV", "…the Sheriff's office asks residents of Old Mill Road to report anyone seen camping on private land. Storms are expected to intensify through Friday night…", 8); }
    if (ch === 2) sub("TV", "[static]", 2);
  }

  // ================= Sara =================
  talkSara() {
    F().sara_done = true;
    const sara = engine.sara;
    this.say([
      ["Sara", "Ethan! You made it. Come in, come in — Moose already loves you."],
      ["Ethan", "Thanks for the job, Mrs. Harper. Six hundred for three days is…"],
      ["Sara", "Sara. Please. Mark and I will be in Denver till Thursday — his father's in the hospital. We'll be back Thursday afternoon."],
      ["Sara", "Moose gets two scoops at six. Plants in the living room, the den, and the upstairs hall. Trash goes in the bins by the garage."],
      ["Sara", "Doors locked every night. Windows too. The storms out here knock the power out — take this flashlight."],
      ["Sara", "I wrote everything on the fridge. Read all of it. Especially the last line."],
      ["Ethan", "…The last line?"],
      ["Sara", "If someone knocks on the back door at night — don't open it. Not for anyone. Not even if they say they know the family."],
      ["Ethan", "Okay. Is that a… thing, around here?"],
      ["Sara", "It's a house rule. Humor me. Call if anything feels off. Anything."],
      ["Sara", "The guest room's at the end of the upstairs hall. It's yours. Goodbye, Ethan."],
    ], () => {
      G.inv.push("house_key", "flashlight"); toast("Received: House Keys, Flashlight"); audio.pickup(); emit();
      this.obj("Settle in. Check the list on the fridge.");
      engine.moveAlong(sara.group, [[3.5, 9.5], [10, 10.5], [11.2, 11.4]], 1.7, () => {
        sara.group.visible = false; audio.car(14, new V3(11.9, 1, 12)); engine.after(0.4, () => {
          engine.moveAlong(this.w.cars.suv, [[11.9, 60], [11.9, 78], [14, 86], [70, 86.5], [200, 86.5]], 7.5, () => { this.w.cars.suv.visible = false; });
        });
        engine.after(5, () => this.enterPhase("d1_chores"));
      }, sara);
    });
  }

  // ================= phases =================
  newGame() {
    resetGame(); engine.clearTimers(); this.t = 0; this.unkDone = false; this.carState = 0; this.knockStage = 0; this.finaleStage = 0; this.msgId = 1;
    this.w.loadState(engine.defaultState); this.w.setPower(true); this.w.setTV(0); this.w.flicker = 0; engine.stalker.hide(); engine.caughtFlag = false;
    for (const l of this.w.lamps) l.on = false;
    G.inv = ["phone"]; G.photos = ["moose", "house"]; G.screen = "playing"; G.loading = false;
    G.msgs.push({ id: this.msgId++, thread: "jake", text: "yo did u take the house sitting thing?? 600 bucks to pet a dog lol", out: false, time: "2:41 PM" });
    G.msgs.push({ id: this.msgId++, thread: "mom", text: "So proud of you honey! Call me tonight. Lock the doors, it's the country!", out: false, time: "2:50 PM" });
    G.calls.push({ who: "sara", kind: "out", time: "1:12 PM", day: 1 });
    engine.startPlay(); this.enterPhase("d1_arrive");
    card("UNTOLD NIGHTS", "Episode 1 — The House Sitter", 5);
    engine.fadeOut(1, () => { }); engine.after(0.15, () => engine.fadeIn(2500));
  }
  setProps() {
    const w = this.w, d = G.day, f = F();
    w.objs.frame_turned.visible = d >= 2 && !f.babyphoto;
    if (w.objs.polaroids) w.objs.polaroids.visible = d >= 2 && !f.polaroids;
    if (w.objs.polaroid_night) w.objs.polaroid_night.visible = !!f.opened_back && !f.pn_read;
    w.objs.chair_odd.visible = d >= 2;
    w.objs.camp.visible = d >= 3;
    w.objs.bowlFood.visible = !!f.fed_today;
    w.cars.suv.visible = G.phase === "d1_arrive";
    w.cars.sedan.visible = false;
    engine.sara.group.visible = G.phase === "d1_arrive";
  }
  dogAt(x: number, y: number, z: number, rot: number, lie: boolean, wag = 1) { const d = engine.dog; d.group.position.set(x, y, z); d.group.rotation.y = rot; d.setLie(lie); d.wag = wag; }
  setOutLights(on: boolean) { for (const r of ROOMS_OUT) this.w.setRoom(r, on); }

  enterPhase(p: string, restore = false) {
    G.phase = p; const f = F(), w = this.w; this.t = 0;
    if (p.startsWith("d1")) G.day = 1; else if (p.startsWith("d2")) G.day = 2; else G.day = 3;
    this.setProps(); engine.stalker.onVanish = null;
    switch (p) {
      case "d1_arrive":
        G.clock = 15 * 60 + 10; engine.setEnv("d1_day", 0); this.dogAt(-3.4, 0, 4.7, 1.2, true); this.setOutLights(false);
        if (!restore) { engine.teleport(8, 26, 0.38); this.obj("Meet Sara at the front door."); }
        engine.sara.group.position.set(0.5, 0, 7.4); engine.sara.group.rotation.y = 0.0; engine.sara.group.visible = true;
        break;
      case "d1_chores":
        if (!restore) {
          G.clock = 16 * 60 + 5; this.addTask("feed", "Feed Moose (food bag → bowl in the kitchen)"); this.addTask("water", "Water the plants — living room, den, upstairs hall"); this.addTask("get_can", "Find the watering can (laundry room)", true);
          this.addTask("trash", "Take the trash to the bins by the garage"); this.addTask("lock", "Lock the front and back doors (R on a closed door)"); this.addTask("list", "Read the list on the fridge", true);
          this.obj("Take care of the chores. Sara left a list on the fridge.");
          this.text("sara", "On the road. Moose: 2 scoops at 6. Everything is on the fridge. Read ALL of it. -S", 2);
          this.offer("mom", [{ id: "mom1", text: "All good, Mom. Heading to bed soon." }], 40);
          this.autosave();
        }
        engine.setEnv("d1_day", 0); this.dogAt(-3.4, 0, 4.7, 1.2, true); engine.stalker.hide(); break;
      case "d1_bed":
        this.obj("Go upstairs to the guest room and get some sleep."); f.can_sleep = true; break;
      case "d2_morning":
        G.clock = 7 * 60 + 40; f.can_sleep = false; f.fed_today = false; f.knock_done = false; G.hidden = false;
        engine.setEnv("d2_morning", 0); for (const l of w.lamps) l.on = false; this.setOutLights(false); w.setRoom("porch", false);
        this.dogAt(-0.3, 0, -4.8, Math.PI, false, 0);
        w.movers.door_back.bolted = false; w.movers.door_back.tgt = 0.14; w.movers.door_back.cur = 0.14; w.movers.door_back.apply();
        w.wins.w_liv2.locked = false; (w.wins.w_liv2.bar.material as THREE.MeshStandardMaterial).color.set(0x38a14a);
        this.setProps(); G.inv = G.inv.filter((i) => i !== "trash" && i !== "food");
        if (!restore) {
          engine.teleport(-4.6, -1.0, Math.PI / 2, 2.9); G.tasks = [];
          this.addTask("d2_moose", "Find out why Moose is acting strange"); this.addTask("d2_yard", "Look around outside the back door"); this.addTask("d2_sara", "Reach Sara (call or text her)");
          this.obj("Something is wrong with Moose. Go check on him.");
          card("DAY 2", "Someone Nearby", 4.5); engine.fadeOut(1, () => { }); engine.after(0.2, () => engine.fadeIn(2500));
          this.text("unk", "You're new.", 9);
          engine.after(75, () => { this.text("unk", "Nice dog.", 0); this.offer("unk", [{ id: "unk_a", text: "Who is this?" }, { id: "unk_b", text: "Wrong number." }], 3); });
          this.autosave();
        }
        break;
      case "d2_day":
        G.clock = 12 * 60 + 30; engine.setEnv("d2_day", 6); this.carState = 0;
        if (!restore) {
          this.addTask("d2_house", "Check the downstairs windows (one looked unlocked)"); this.addTask("d2_car", "Look at the unfamiliar car by the road", true);
          this.obj("Something's off. Check the windows — and what's that car at the end of the road?");
          engine.after(5, () => { w.cars.sedan.visible = true; w.cars.sedan.position.set(-16, 0, 80.9); w.cars.sedan.rotation.y = Math.PI / 2; this.carState = 1; this.text("unk", "Is Sara home?", 4); });
          this.autosave();
        } else if (this.carState === 0) this.carState = 1;
        break;
      case "d2_dusk":
        G.clock = 18 * 60 + 5; engine.setEnv("d2_dusk", 8); this.setOutLights(true);
        if (!restore) {
          this.addTask("d2_feed", "Feed Moose at 6 PM"); this.obj("It's getting dark. Feed Moose and keep the doors locked.");
          this.text("sara", "Bad signal at the hospital. Dad's okay. Did you lock the back door last night? Is everything alright?", 8);
          this.offer("sara", [{ id: "sara_a", text: "Someone keeps texting me from an unknown number." }, { id: "sara_b", text: "Everything's fine. Moose is acting weird though." }], 13);
          this.autosave();
        }
        break;
      case "d2_night":
        G.clock = 21 * 60 + 15; engine.setEnv("d2_night", 12); this.setOutLights(true); w.setRoom("back", false); this.knockStage = 0; this.knockT = 0; f.window_fig = false;
        if (!restore) { this.obj("Lock up for the night. Don't open the back door."); this.text("unk", "I can see you in the kitchen.", 20); }
        break;
      case "d2_bed": this.obj("Go to bed. Try to sleep."); f.can_sleep = true; break;
      case "d3_morning":
        G.clock = 8 * 60 + 5; f.can_sleep = false; f.fed_today = false; f.knock_done = false; G.hidden = false;
        engine.setEnv("d3_morning", 0); for (const l of w.lamps) l.on = false; this.setOutLights(false);
        this.dogAt(-4.4, 0, -2.6, 0.6, true, 0); w.setPower(true);
        { const g = w.movers.door_gside; g.bolted = false; g.tgt = 0.25; g.cur = 0.25; g.apply(); }
        this.setProps();
        if (!restore) {
          engine.teleport(-4.6, -1.0, Math.PI / 2, 2.9); G.tasks = [];
          this.addTask("d3_dog", "Feed Moose"); this.addTask("d3_garage", "Check the garage — the side door is open"); this.addTask("d3_evidence", "Find out who he is — evidence 0/5", true);
          this.obj("Sara isn't answering. Feed Moose, then check the garage.");
          card("DAY 3", "He's Here", 4.5); engine.fadeOut(1, () => { }); engine.after(0.2, () => engine.fadeIn(2500));
          this.out("sara", "Sara, please call me. Someone's been outside the house.", true); G.msgs[G.msgs.length - 1].failed = true;
          this.text("unk", f.opened_back ? "You opened it. Then you ran. Why?" : "You didn't open it. Smart. Or lonely?", 10);
          this.text("jake", "storm's coming tonight. u good??", 25); this.offer("jake", [{ id: "jake_a", text: "Not really. Someone's been outside the house." }, { id: "jake_b", text: "I'm fine." }], 28);
          this.autosave();
        }
        break;
      case "d3_day":
        G.clock = 14 * 60 + 40; engine.setEnv("d3_day", 8); this.callTimer = 0;
        if (!restore) { this.obj("Stay inside. Keep the doors locked. Try Sara again."); this.autosave(); engine.after(14, () => this.incomingUnknown()); }
        break;
      case "d3_evening":
        G.clock = 19 * 60 + 40; engine.setEnv("d3_night", 10); this.setOutLights(true); G.phoneBattery = 4;
        for (const r of ["hall", "kitchen"]) w.setRoom(r, true);
        if (!restore) {
          this.addTask("d3_charge", "Plug in your phone (4%) — kitchen counter"); this.obj("Phone's at 4%. Charge it in the kitchen.");
          this.text("sara", "Ethan, I should have told you everything. Leave the house. Go to the road. Don't open ANY door. I'm driving back now.", 4);
          engine.after(6, () => { this.out("sara", "Sara?? What's going on? Who is he?"); G.msgs[G.msgs.length - 1].failed = true; emit(); });
          this.autosave();
        }
        break;
      case "d3_up":
        G.clock = 22 * 60 + 5; this.obj("Wait upstairs for Sara. Keep the lights on."); this.finaleStage = 0;
        this.dogAt(-3.0, 2.9, -1.4, 0.4, true, 0.3); if (!restore) this.autosave();
        break;
      case "d3_finale":
        break;
    }
    this.syncTasks(); emit();
  }
  syncTasks() { /* tasks are authoritative in G.tasks */ }

  // phase progression after any task completes
  progress() {
    const p = G.phase;
    if (p === "d1_chores" && ["feed", "water", "trash", "lock"].every((id) => this.done(id))) this.enterPhase("d1_bed");
    else if (p === "d2_morning" && ["d2_moose", "d2_yard", "d2_sara"].every((id) => this.done(id))) engine.after(3, () => this.enterPhase("d2_day"));
    else if (p === "d2_day" && this.done("d2_house") && this.carState >= 3) engine.after(6, () => this.enterPhase("d2_dusk"));
    else if (p === "d2_dusk" && this.done("d2_feed") && this.done("d2_sara")) engine.after(8, () => this.enterPhase("d2_night"));
    else if (p === "d3_morning" && this.done("d3_dog") && this.done("d3_garage")) engine.after(4, () => this.enterPhase("d3_day"));
    else if (p === "d3_evening" && this.done("d3_charge")) engine.after(3, () => this.enterPhase("d3_up"));
  }

  // ================= day 1 sighting =================
  binSight() {
    if (G.phase !== "d1_chores" || F().d1_sight) return; F().d1_sight = true;
    engine.setEnv("d1_dusk", 6); G.clock = 19 * 60 + 20; this.setOutLights(true); this.w.setRoom("porch", true);
    engine.after(5, () => {
      this.w.flicker = 0.7;
      this.sight(24, -1, -Math.PI / 2, () => {
        sub("Ethan", "…Hello? Is someone out there?", 3.5);
        engine.after(5, () => { sub("Ethan", "Probably a neighbor. Or a deer. A very tall deer.", 4); engine.setEnv("d1_night", 20); G.clock = 20 * 60 + 30; F().tense = true; this.obj("Finish up — and lock both doors."); });
      }, { maxT: 12 });
    });
  }

  // ================= day 2 events =================
  carTick() {
    const sd = this.w.cars.sedan; if (!sd.visible || this.carState !== 1) return;
    const p = engine.pos; const d = Math.hypot(p.x - sd.position.x, p.z - sd.position.z);
    if (!F().car_seen && p.z > 20 && d < 70) { F().car_seen = true; sub("Ethan", "A dark sedan, parked at the end of the road. Engine off. Nobody's getting out.", 5); }
    if (d < 32 || this.t > 100) this.carLeaves();
  }
  carLeaves() {
    const sd = this.w.cars.sedan; this.carState = 2; audio.car(11, sd.position.clone().setY(1));     (sd.userData.head as THREE.MeshStandardMaterial).emissiveIntensity = 2.5;
    engine.after(1.2, () => engine.moveAlong(sd, [[220, 80.9]], 9, () => { sd.visible = false; this.carState = 3; sub("Ethan", "…Gone. I couldn't see the plate.", 3.5); this.complete("d2_car"); this.progress(); }));
  }
  nightTick(dt: number) {
    const f = F();
    this.knockT += dt;
    if (!f.window_fig) {
      const inLiv = engine.pos.x < -1 && engine.pos.z > 0 && engine.pos.z < 6 && engine.feetY < 1;
      if ((this.t > 40 && inLiv) || this.t > 150) {
        f.window_fig = true; this.w.flicker = 0.5; audio.sting();
        this.sight(-9.6, 3.0, Math.PI / 2, () => { sub("Ethan", "…There was someone at the window. Right there.", 4); this.w.flicker = 0.8; engine.after(14, () => { this.knockStage = 1; this.knockT = 0; }); }, { minDist: 0.5, maxT: 16 });
      }
    }
    if (this.knockStage >= 1 && this.knockStage < 5) {
      const door = new V3(0.5, 1.4, -6.4), dog = engine.dog.group.position;
      const sched = [0, 22, 46];
      if (this.knockStage <= 3 && this.knockT >= sched[this.knockStage - 1]) {
        const k = this.knockStage; audio.knock(door, 3, k === 3 ? 1.6 : 1); sub("", "[Knocking at the back door]", 3);
        engine.after(0.6, () => audio.bark(dog, 3, 1)); if (k === 1) this.text("unk", "Open the door, Ethan. It's cold.", 3); if (k === 2) this.w.flicker = 0.4;
        if (k === 3) { audio.knock(door, 2, 1.8); this.text("unk", "Please.", 2); }
        this.knockStage++;
        if (this.knockStage === 4) engine.after(22, () => { if (this.knockStage === 4) { this.knockStage = 5; this.knockEnd(); } });
      }
    }
  }
  knockEnd() {
    sub("", "[Footsteps on wet gravel, moving away from the house]", 4);
    for (let i = 0; i < 5; i++) engine.after(i * 0.65, () => audio.step("grass", 0.8 - i * 0.12, new V3(0.5 + i * 2.2, 0, -8 - i * 2), "stalker"));
    this.text("unk", "Next time.", 4);
    engine.after(8, () => { F().knock_done = true; this.enterPhase("d2_bed"); });
  }
  openedBack() {
    const m = this.w.movers.door_back; audio.sting(); this.w.flicker = 0.6;
    sub("Ethan", "…Nobody's there. Just rain. And something on the step.", 5);
    for (let i = 0; i < 6; i++) engine.after(0.4 + i * 0.5, () => audio.step("grass", 1, new V3(2 + i * 2.5, 0, -9 - i * 2.5), "stalker"));
    this.w.objs.polaroid_night.visible = true; this.text("unk", "Thank you.", 6);
    this.sight(0.5, -22, 0, () => { }, { minDist: 4, maxT: 6 });
    engine.after(10, () => { sub("", "[The footsteps fade. The rain keeps falling]", 3); engine.after(5, () => { if (this.knockStage === 9) { this.knockStage = 5; this.knockEnd(); } }); });
    void m;
  }

  // ================= day 3 events =================
  incomingUnknown() {
    if (G.call) { engine.after(8, () => this.incomingUnknown()); return; }
    G.call = { who: "unk", state: "ringing", lines: [], incoming: true, t: 0 }; audio.ring(true); emit(); this.callTimer = 28;
    banner("Incoming call", "Unknown — (555) 014-7733", 6);
  }
  answer() {
    const c = G.call; if (!c || c.state !== "ringing") return; audio.ring(false); c.state = "connected"; c.t = 0;
    this.playCall(c.who);
  }
  hangUp() {
    const c = G.call; if (!c) return; audio.ring(false);
    if (c.state === "ringing" && c.incoming) { G.calls.push({ who: c.who, kind: "missed", time: fmtClock(G.clock), day: G.day }); this.afterUnknown(); }
    else if (c.state === "connected" && c.who === "unk") this.afterUnknown();
    G.call = null; emit();
  }
  afterUnknown() { if (this.unkDone) return; this.unkDone = true; engine.after(6, () => { if (G.phase === "d3_day") this.enterPhase("d3_evening"); }); }
  callContact(thread: string) {
    if (G.call) return; G.call = { who: thread, state: "ringing", lines: [], incoming: false, t: 0 }; audio.dial(); emit();
    const mine = G.call;
    engine.after(3.6, () => {
      if (G.call !== mine) return; audio.ring(false);
      const ans = this.callAnswers(thread);
      if (!ans) { mine.state = "ended"; mine.lines.push(thread === "sara" ? (G.day === 1 ? "..." : G.day === 2 ? "“Hi, you've reached Sara Harper. Leave a message.” — Voicemail." : "The number you have dialed is not in service. Please check the number and try again.") : "No answer."); G.calls.push({ who: thread, kind: "out", time: fmtClock(G.clock), day: G.day }); if (thread === "sara" && G.day === 2) this.complete("d2_sara"); emit(); engine.after(3, () => { if (G.call === mine) { G.call = null; emit(); } }); }
      else { mine.state = "connected"; this.playCall(thread); G.calls.push({ who: thread, kind: "out", time: fmtClock(G.clock), day: G.day }); }
      emit();
    });
  }
  callAnswers(t: string) { if (t === "sara") return false; if (t === "unk") return false; return true; }
  playCall(thread: string) {
    const c = G.call!; let lines: string[] = [];
    if (thread === "unk") lines = ["[Silence. Rain on the other end of the line.]", "[Slow breathing.]", "“You're sleeping in my room.”", "“Tell her I only wanted her to open the door.”", "[The line goes dead.]"];
    else if (thread === "jake") lines = G.day === 1 ? ["Jake: “Dude! Is the house huge? Send pics.”", "You: “It's a house. Big dog. I'm fine.”", "Jake: “Free money. Don't break anything.”"] : G.day === 2 ? ["Jake: “Unknown number? Probably a prank, man. Block it.”", "Jake: “If it gets weird, call me. I'm two hours away.”"] : ["Jake: “The sheriff said Route 9 is flooding. They'll come when they can.”", "Jake: “Lock everything. I'm coming at first light.”"];
    else if (thread === "mom") lines = ["Mom: “Hi honey! Is it nice there? Are you eating?”", "You: “Yeah, Mom. All good.”", "Mom: “Lock the doors, okay? I love you.”"];
    let i = 0; const mine = c;
    const next = () => {
      if (G.call !== mine) return;
      if (i < lines.length) { mine.lines.push(lines[i++]); emit(); engine.after(thread === "unk" ? 2.8 : 2.3, next); }
      else { mine.state = "ended"; emit(); if (thread === "unk") this.afterUnknown(); engine.after(2, () => { if (G.call === mine) { G.call = null; emit(); } }); }
    };
    next();
  }

  charger() {
    const f = F(), w = this.w;
    if (!f.docked && G.day === 3) {
      f.docked = true; G.noPhone = true; G.inv = G.inv.filter((i) => i !== "house_key" && i !== "phone"); w.setPickup("p_keys", true); G.phoneOpen = false;
      sub("Ethan", "Charging. 4%… I'll leave the keys here with it.", 3.5); audio.click(null, 0.6); emit(); this.complete("d3_charge");
    } else if (f.docked && f.power_out && !f.has_phone) {
      f.has_phone = true; G.noPhone = false; G.inv.unshift("phone"); G.phoneBattery = 6; toast("Picked up: Your Phone"); audio.pickup(); emit();
      this.text("unk", "Don't run. I only want to talk.", 2); this.checkEscapeObjective();
    }
  }
  checkEscapeObjective() {
    const f = F(); const hasKeys = hasItem("keys");
    if (f.has_phone && hasKeys) this.obj("Unlock the front door and RUN to the road!");
    else if (f.has_phone) this.obj("Get your keys — they're on the kitchen counter.");
    else if (hasKeys) this.obj("Get your phone from the kitchen charger.");
  }

  // ================= finale =================
  startFinale() {
    if (G.phase !== "d3_up") return; this.enterPhase("d3_finale");
    const w = this.w, fd = w.movers.door_front, fp = new V3(0.5, 1, 6);
    this.obj("…Did you hear that?"); G.tasks = G.tasks.filter((t) => !t.done); F().tense = true;
    w.setRoom("hall", true); w.setRoom("uhall", true); w.setRoom("uphall", true);
    audio.lock(fp);
    engine.after(1.6, () => { fd.bolted = false; fd.locked = false; fd.open(); this.st.place(0.5, 0, 5.6, Math.PI); this.st.show(true); audio.sting(); });
    engine.after(2.3, () => { this.st.startAI("foyer", "wait", 9); this.st.aggression = F().opened_back ? 1.25 : 1; engine.sara.group.visible = false; });
    engine.after(4.4, () => { fd.close(); });
    engine.after(5.6, () => { fd.bolted = true; fd.locked = true; fd.key = "keys"; audio.lock(fp); });
    engine.after(6.5, () => { sub("Ethan", "That was the front door. Sara? …Mark?", 3.5); w.flicker = 1.2; });
    engine.after(9.5, () => {
      engine.lightning(); w.setPower(false); G.blackout = true; audio.powerDown(new V3(0, 2, 0)); F().power_out = true; this.st.flashOn = true; engine.setEnv("d3_night", 0.1);
      sub("Ethan", "The power. He cut the power.", 3);
      this.addTask("f_gear", "Get your phone and keys from the kitchen"); this.addTask("f_out", "Get out of the house");
      this.obj("Stay quiet. Find your phone and keys in the kitchen. Don't get caught. (C — crouch, Space — hold breath while hiding)");
      G.phoneOpen = false;
    });
  }
  startChase() {
    if (G.phase !== "d3_finale") return; G.phase = "d3_chase"; this.complete("f_out");
    this.obj("RUN! Reach the road!"); G.chase = true; this.st.flashOn = true;
    const wasChasing = this.st.mode === "ai" && this.st.state === "chase" && this.st.lastDist < 9;
    engine.setEnv("d3_night", 1); engine.stalker.hide(); engine.lightning();
    const delay = wasChasing ? 0.9 : F().opened_back ? 1.6 : 2.0;
    engine.after(delay, () => {
      this.w.movers.door_front.open(); this.st.place(0.5, 0, 5.2, Math.PI); this.st.mode = "ai"; this.st.startOutdoor(); this.st.place(0.5, 0, 5.2, 0); audio.sting();
      sub("", "[The front door slams open]", 2.5);
    });
  }
  finalScene() {
    if (G.phase !== "d3_chase") return; G.phase = "d3_end"; engine.cut = true; G.chase = false; G.stamina = 100;
    const p = engine.pos, dirH = new V3(0.5 - p.x, 0, 6 - p.z).normalize(); const sp = new V3(p.x + dirH.x * 14, 0, p.z + dirH.z * 14);
    this.st.showSighting(sp.x, sp.z, 0, Math.atan2(-dirH.x, -dirH.z), 999); this.st.noVanish = true; this.st.light.intensity = 60; this.st.flashOn = true;
    audio.setHeartbeat(70); engine.lightning();
    const canU = evidenceCount() >= 4 && !!F().letters && !!F().babyphoto;
    if (canU) {
      sub("Ethan", "He stopped. He's just… standing there. Twelve feet away. He isn't running anymore.", 5);
      engine.after(3, () => { G.choice = { text: "Say his name — press E", t: 8 }; emit(); });
      engine.after(11.5, () => { if (G.choice) { G.choice = null; this.resolveEscape(); } });
    } else {
      sub("Ethan", "Headlights! Please — please stop —", 3);
      engine.after(1.5, () => this.resolveEscape());
    }
  }
  choiceMade() {
    if (!G.choice) return; G.choice = null; emit(); this.st.light.intensity = 0;
    sub("Ethan", "“…Nathan?”", 3); audio.setHeartbeat(0);
    engine.after(3.5, () => this.ending("untold"));
  }
  resolveEscape() {
    if (G.ending) return;
    const sd = this.w.cars.sedan; sd.visible = true; sd.position.set(-45, 0, 82.6); sd.rotation.y = Math.PI / 2; (sd.userData.head as THREE.MeshStandardMaterial).emissiveIntensity = 3;
    audio.car(7, new V3(-10, 1, 82)); engine.moveAlong(sd, [[engine.pos.x - 6, 82.6]], 14);
    engine.after(3.2, () => { this.st.hide(); });
    engine.after(5.5, () => this.ending("escaped"));
  }
  checkEscape() { }

  // ================= sleeping =================
  sleep() {
    const f = F(); if (!f.can_sleep) return; f.can_sleep = false; engine.cut = true; audio.click(null, 0.4);
    engine.fadeOut(1800, () => {
      engine.cut = false; f.tense = false;
      if (G.phase === "d1_bed") this.enterPhase("d2_morning"); else if (G.phase === "d2_bed") this.enterPhase("d3_morning");
    });
  }

  // ================= tick =================
  tick(dt: number) {
    this.t += dt; const p = G.phase;
    // incoming call timeout
    if (G.call?.incoming && G.call.state === "ringing") { this.callTimer -= dt; if (this.callTimer <= 0) this.hangUp(); }
    // choice timer
    if (G.choice) G.choice.t -= dt;
    this.dogT -= dt;
    if (this.dogT <= 0) {
      this.dogT = 9 + Math.random() * 8; const d = engine.dog.group.position;
      if (G.day === 2 && p !== "d2_bed" && Math.hypot(d.x - engine.pos.x, d.z - engine.pos.z) < 12 && G.phase !== "d2_night") audio.growl(d, 2.2, 0.8);
      if (G.day === 2 && p === "d2_night" && this.knockStage === 0) audio.growl(d, 2.4, 0.8);
      if (G.phase === "d3_finale" && this.st.mode === "ai" && Math.abs(this.st.y - d.y) < 2 && Math.hypot(this.st.pos.x - d.x, this.st.pos.z - d.z) < 9) audio.growl(d, 2, 0.7);
    }
    if (p === "d2_day") this.carTick();
    if (p === "d2_night") this.nightTick(dt);
    if (p === "d3_up" && !this.finaleStage && engine.feetY > 2) { this.finaleStage = 1; engine.after(20, () => this.startFinale()); }
    if (p === "d3_finale") { if (!engine.inside(engine.pos.x, engine.pos.z) && !G.hidden) this.startChase(); }
    if (p === "d3_chase" && engine.pos.z >= 79) this.finalScene();
    this.pollT += dt;
    if (this.pollT > 0.5) {
      this.pollT = 0; const m = this.w.movers;
      if (this.has("lock") && !this.done("lock") && m.door_front.bolted && m.door_back.bolted) this.complete("lock");
      if (this.has("d2_house") && !this.done("d2_house") && GROUND_WINS.every((id) => this.w.wins[id].locked)) this.complete("d2_house");
      if (this.has("d3_evidence")) { /* optional */ }
      if (p === "d3_finale") { this.checkEscapeObjective(); if (hasItem("keys") && F().has_phone) this.complete("f_gear"); }
      if (p === "d2_bed" || p === "d1_bed") { /* wait for sleep */ }
      G.phoneBattery = Math.max(G.day === 3 ? 3 : 8, G.phoneBattery);
    }
  }

  // ================= endings =================
  endingSeen(): Record<string, boolean> { try { return JSON.parse(localStorage.getItem("untold_endings") || "{}"); } catch { return {}; } }
  ending(kind: Ending) {
    if (G.ending) return; G.ending = kind; G.chase = false; G.choice = null; G.phoneOpen = false; G.invOpen = false; G.hidden = false; G.dialogue = null;
    audio.setHeartbeat(0); audio.setTension(0); engine.expectUnlock = true; document.exitPointerLock?.();
    if (kind === "toolate") { audio.sting(); audio.breath(0.7); }
    const s = this.endingSeen(); s[kind] = true; try { localStorage.setItem("untold_endings", JSON.stringify(s)); } catch { /* ignore */ }
    engine.fadeOut(kind === "toolate" ? 300 : 1800, () => { G.screen = "ending"; engine.fadeIn(2500); emit(); });
    emit();
  }
  endingText(kind: Ending): { title: string; sub: string; paras: string[]; file?: string[] } {
    const op = !!F().opened_back, ev = evidenceCount();
    if (kind === "escaped") return {
      title: "ESCAPED", sub: "You made it to the road.",
      paras: [
        "Headlights tear through the rain. A truck driver sees a boy running barefoot down Old Mill Road and does not ask why. He just opens the door.",
        "By the time deputies reach the Harper house, the front door is open, the lights are dead, and the guest-room bed has been slept in by someone else. The house is empty. The back porch light is on.",
        "Sara arrives at dawn, soaked, her husband still asleep in Denver. She tells the deputies she thought he had stopped. When they ask who “he” is, she looks at the floor and says nothing.",
        op ? "You opened the back door once. You will think about that for the rest of your life — about how close it was." : "You never opened the back door. You'll never know what you'd have found on the other side.",
        `You found ${ev} of 5 pieces of the truth. The rest stayed in the dark. Some doors are meant to be opened — but not by you.`,
      ],
    };
    if (kind === "toolate") return {
      title: "TOO LATE", sub: "He was already inside.",
      paras: [
        "The flashlight finds you before your legs give out.",
        "Sara's phone rings in the empty kitchen for hours. Jake's calls go to voicemail. Mom's too.",
        "At dawn the sheriff finds the front door standing open and rain blowing down the hall. In the grass, a ring of keys. In the guest room, the bed made, the card on the nightstand turned face-down.",
        "Nobody ever opened the back door. It didn't matter. He had a key to the front.",
      ],
    };
    return {
      title: "UNTOLD", sub: "You said his name.",
      paras: [
        "The man in the rain stops at ten feet and lowers the flashlight. His hands are shaking harder than yours.",
        "“…How do you know my name?” — “Nathan,” you say again. “You wrote to her for seven years.”",
        "He is twenty-six. Four foster homes. At seventeen, Sara Harper kept him for five days in the room at the end of the upstairs hall — your room — before her father made a call and a stranger signed the papers. She never spoke his name again.",
        "He never came to hurt you. He came to stand in the house where he was born. Every night he knocked, hoping somebody would open the door. Every night somebody turned off the light.",
        "Headlights. Sara's SUV skids onto the shoulder — she turned around at the Colorado line the moment the storm hit. She gets out into the rain and stops. For a long time nobody says anything.",
        "Then she says, very quietly: “Nathan?”",
        op ? "You opened the back door that night. He's the one who left the Polaroid. He wanted you to know he was only saying thank you." : "You never opened the door. He says that was the right call — and that he'd have done the same.",
      ],
      file: [
        "CASE FILE — NATHAN COLE (b. March 12, 1999)",
        "Born: upstairs guest room, Harper house, Old Mill Road.",
        "Relinquished at 5 days. Adopted 1999 → foster care 2006 → 4 placements.",
        "Located birth mother 2019 via agency. 7 letters. All returned: REFUSED.",
        "Spare key: third flowerpot on the front porch. Camped behind the garage shelving for 11 nights.",
        "Sara Harper: Knew. Told no one — not Mark. Left Ethan Miller alone in the house “to keep it from being empty.”",
      ],
    };
  }

  // ================= save/load =================
  autosave() { this.save(true); }
  save(auto = false) {
    try {
      const s = engine.snapshot(); localStorage.setItem("untold_save", JSON.stringify(s)); G.hasSave = true; G.lastSave = s.when;
      if (!auto) toast("Game saved"); else toast("Autosaved", 1.6); emit();
    } catch { toast("Save failed"); }
  }
  hasSave() { try { return !!localStorage.getItem("untold_save"); } catch { return false; } }
  load(): boolean {
    try {
      const raw = localStorage.getItem("untold_save"); if (!raw) return false; const s = JSON.parse(raw);
      resetGame(); engine.clearTimers(); this.knockStage = 0; this.carState = 0; this.unkDone = false; this.finaleStage = 0;
      this.w.loadState(engine.defaultState); this.w.setPower(true); this.w.setTV(0); engine.stalker.hide(); engine.caughtFlag = false;
      for (const l of this.w.lamps) l.on = false;
      Object.assign(G, { day: s.day, phase: s.phase, clock: s.clock, flags: s.flags, inv: s.inv, notes: s.notes, msgs: s.msgs, calls: s.calls, photos: s.photos, tasks: s.tasks, unread: s.unread, objective: s.objective, noPhone: s.noPhone, phoneBattery: s.battery, screen: "playing" });
      this.msgId = (s.msgs.reduce((m: number, q: { id: number }) => Math.max(m, q.id), 0) || 0) + 1;
      this.w.loadState(s.world);
      engine.teleport(s.pos[0], s.pos[2], s.pos[3], s.pos[1]);
      G.blackout = !!F().power_out && G.phase === "d3_finale"; this.w.setPower(!G.blackout);
      engine.startPlay();
      let ph = G.phase; if (ph === "d3_finale" || ph === "d3_chase" || ph === "d3_end") { ph = "d3_up"; F().power_out = false; F().has_phone = false; }
      this.enterPhase(ph, true);
      if (ph === "d3_up") { G.blackout = false; this.w.setPower(true); engine.teleport(-4.6, -1.0, Math.PI / 2, 2.9); }
      engine.fadeOut(1, () => { }); engine.after(0.15, () => engine.fadeIn(1500)); toast("Game loaded"); emit(); return true;
    } catch (e) { console.error(e); return false; }
  }
}

export const story = new Story();
