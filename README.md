# UNTOLD NIGHTS — Episode 1: THE HOUSE SITTER

Realistic first-person psychological horror (no supernatural). Playable vertical slice of the full episode, ~60–90 min depending on exploration.

## Engine choice
Unity/Unreal/Godot were considered. This environment can only produce a Vite/React project that builds to a single `dist/index.html`, so the game is built on **Three.js (WebGL2)** — real-time PBR materials (MeshStandardMaterial + ACES tone mapping), shadow-mapped sun, a pooled dynamic-light system, WebAudio synthesis, pointer-lock FPS controls — with React only for UI (menu, HUD, phone, journal).
It runs in any modern browser and can be packaged as a Windows EXE with Electron (see below).

## Run
```
npm install
npm run dev      # development
npm run build    # -> dist/index.html (single file)
npm run preview
```
Click **NEW GAME**. Headphones recommended.

## Controls
| Key | Action |
|---|---|
| WASD / Mouse | move / look |
| Shift | sprint (stamina; louder) |
| C / Ctrl | crouch (quiet) |
| E | interact (also answer call / say the name at the end) |
| R | secondary action: lock deadbolt on a closed door, hide in wardrobe |
| Q / Tab | phone · **I** inventory + journal · **F** flashlight |
| Space | hold breath while hiding (when the stranger checks your hiding place) |
| Esc | pause (save / load / settings) |

## Story (summary)
Ethan Miller (19) house-sits the Harpers' two-storey house for three days, $600. Sara's last rule: *"If someone knocks on the back door at night, don't open it — even if they say they know the family."*
* **Day 1 – New Job**: meet Sara, feed Moose, water plants, trash, lock up. At dusk a figure stands beyond the garage.
* **Day 2 – Someone Nearby**: Moose stares at the back door, Polaroids on the step, a turned picture frame, an unfamiliar car, an unknown number texting, a figure at the window, knocks on the back door (open it — or not).
* **Day 3 – He's Here**: camp behind the garage shelves, Sara stops answering, an unknown call, storm. The stranger enters with a key, locks the front door, kills the power. Find your phone + keys in the kitchen while he searches upstairs (hide, crouch, hold your breath), unlock the door and run 74 m through the yard to the road.
* **Antagonist**: Nathan Cole (b. 1999) — Sara's first son, born in the guest room, relinquished at 5 days at her father's insistence; 7 returned letters; he never wanted to hurt anyone, only to have the door opened. Revealed only by evidence + the secret ending.

### Endings
* **ESCAPED** – reach the road.
* **TOO LATE** – caught anywhere (in the house or the yard).
* **UNTOLD** (secret) – reach the road with ≥4/5 evidence (including the letters and hidden photograph) and press **E** to say his name when he stops in the rain.
Choices that matter: opening the back door on Day 2 (stalker bolder and faster on Day 3), evidence found, route chosen, noise/flashlight use.

Evidence (5): hidden baby photo (frame in living room), Polaroids (back step), garage notebook, desk-drawer letters (brass key from kitchen junk drawer), adoption box (upstairs storage room).

## Implemented systems
First-person controller (walk/sprint/crouch/stamina, stair heights, AABB collision) · interaction raycast with occlusion · doors (hinged, locked, deadbolt, keyed) · drawers/wardrobes · pickups, keys, inventory, notes/journal · phone (SMS with reply options, calls with scripted lines, contacts, call log, photos, notifications, unknown numbers, torch, battery) · tasks/objectives · scripted story phases · TV with channels · light switches, lamps, blackout/flicker · day/night/weather presets, rain, lightning · stalker AI (waypoint graph pathfinding, vision cone/light/noise detection, hearing, patrol, investigate, hide-check with breath mechanic, outdoor chase) · distant "sightings" that vanish when stared at · dog NPC · autosave/manual save/continue · settings (volume ×3, quality, FOV, sensitivity, invert, subtitles, grain) · 3 endings with epilogues.

## Architecture
```
src/game/state.ts    shared state (G), settings, helpers, item table
src/game/gfx.ts      procedural canvas textures + materials
src/game/audio.ts    WebAudio synth (steps, doors, knocks, dog, thunder, phone, drones, heartbeat) + optional sample overrides
src/game/entities.ts low-poly human, dog, car
src/game/world.ts    whole map: house, rooms, furniture, doors, windows, lamps, yard, forest; colliders; static geometry merged per material
src/game/stalker.ts  antagonist AI + sightings
src/game/engine.ts   renderer, player, lighting pool, weather, interaction, input, save snapshot
src/game/story.ts    phases, tasks, dialogue, messages, calls, events, finale, endings, save/load
src/ui/*.tsx         HUD, phone, menus (main/pause/settings/inventory/ending)
```
Optimisation: static meshes merged per material (~30 draw calls), only 3/4/6 dynamic point lights (pooled and cross-faded onto the nearest lit lamps), one shadowed sun following the player, fake lit windows for exteriors, quality presets (pixel ratio, shadows, lights, draw distance), no per-frame allocations in hot loops beyond small vectors.

## Windows EXE (Electron) — not executed in this environment
```
npm i -D electron electron-builder
```
Add to package.json: `"main": "electron/main.cjs"`, scripts `"app": "vite build --base=./ && electron ."`, `"dist": "vite build --base=./ && electron-builder --win portable"`. `electron/main.cjs` is included (full-screen window, autoplay allowed). Tauri works the same way with `dist/` as frontend.

## Placeholders to replace
* **All audio is synthesised**. To use real recordings put files named `step_wood, step_grass, step_tile, door_open, door_close, creak, knock, bark, growl, thunder, phone_ring, notify, stalker_step, heartbeat, lock, car` (.ogg/.mp3) in `public/audio/` plus `public/audio/manifest.json` (`["door_open.ogg", ...]`), served over http(s).
* **All models** are primitive-built (house, furniture, people, dog, cars, trees) and textures are procedural canvases → replace with glTF assets/PBR textures.
* Photos/evidence art are SVG illustrations; the TV image is a canvas.
* No licensed music is used.

## Known limitations / not verified
* Verified: TypeScript type-check, production build, headless-Chromium (software WebGL) smoke test of menu, rendering of several rooms, and a scripted playthrough through all three days, the finale, chase and all three endings without runtime errors.
* **Not verified by a human**: game feel, balance, real-GPU performance, audio mix (WebAudio cannot be listened to headlessly), pointer-lock behaviour across browsers, gamepad (not supported).
* The ~90-minute length depends on player exploration; content is a dense vertical slice, not hours of unique scenes. Characters are low-poly with no facial animation; no true skeletal animation, no baked GI or post-processing stack (vignette/grain via CSS).
* Door swing has no collision against the player while opening; stalker pathfinding uses a hand-placed waypoint graph and can look rigid in cluttered rooms.
* Texture resolution setting applies on next launch.
