# Development checklist

Legend: ✅ done & verified · 🟡 partial · ⬜ not started

## Milestone 1: Foundation & visual prototype ✅ (2026-12-16)
- ✅ Monorepo (npm workspaces), `.gitignore`, git initialised
- ✅ React + TypeScript + Vite client (`apps/web`)
- ✅ React Three Fiber configured; full-screen canvas; 3D chunk lazy-loaded
- ✅ Arena: stage with procedural logo mat, padded bumper, LED strips, tiered stands, instanced animated crowd, big screen, lighting truss with light shafts, dust sparkles, reflective floor (high tier)
- ✅ Lighting: warm key spot (shadows), magenta/cyan rim lights, hemisphere fill, local Lightformer environment
- ✅ Two temporary fighters (original procedural designs) behind a typed character contract
- ✅ Idle animation: bounce with planted feet, breathing, sway, head motion, twitchy raised slap hand, guard hand, blinking, eye darts, expressions (smug/angry)
- ✅ Cinematic camera: orbiting menu shot, wide + two close-up arena shots, damped dolly transitions, hand-held drift, menu-aware off-centre framing, portrait-screen FOV compensation
- ✅ Main menu (Enter the Arena, Graphics High/Low) and arena HUD (nameplates, camera shots, back to menu); keyboard shortcuts
- ✅ Post-processing: bloom, vignette, ACES tone mapping (high); SMAA + vignette (low)
- ✅ Verified on the production build (`npm run build` + `npm run preview`, from the repo root) in headless Firefox:
  - Rendered at 1600×900 and 390×844. Inspected the menu, all three arena shots, the low tier in the arena, and both phone close-ups.
  - Every menu and HUD button clicked (Enter the Arena, Graphics, ← Menu, Wide/Max/Patty), plus the Enter, Esc, 1, 2 and 3 keys.
  - Idle motion confirmed by pixel-diffing two frames 0.4 s apart: the fighter regions change; a static stage-floor control region doesn't.
  - No page errors. One harmless library warning (see below).
- 🟡 The touch-only hiding of key hints hasn't been tested on a real touch device

> These M1 items were later superseded by the full-game build: the arena HUD and camera-shot buttons, and keys 1/2/3. The full-game section below has the details.

### Known limitations / follow-ups
- Characters are sculpted in code, not authored GLBs.
- R3F 9.8 internally uses the deprecated `THREE.Clock` and logs one console warning. This is harmless and should go away when R3F updates.
- Headless FPS readings are capped at 60 and don't represent real devices. Real-device profiling (desktop and mobile) is still to do.
- The UI uses system fonts. A licensed, self-hosted display font would improve the branding.
- Max's eyebrows sit partly under his headband, so his "smug" expression is subtle in close-ups.
- On portrait phones, the jumbotron text sits behind the HUD nameplates in the wide shot.
- Brief note: the architecture write-up was produced alongside Milestone 1 rather than before it. From M2 on, the plan comes first.

## Full game build (multi-agent, branch `full-game`) ✅ 2026-12-16
Built by seven parallel workstreams against shared contracts, then integrated and verified by the coordinator.

- ✅ **Shared combat sim** (`packages/shared`)
  - Deterministic 30 Hz.
  - Quick and heavy slaps, block (chip damage), dodge (invulnerable frames), counters, knockback, hitstop.
  - Rounds (best of 3), timer, tiebreak.
  - 3-level bot and input buffer.
- ✅ **Practice mode**
  - Keyboard and touch controls.
  - Match HUD: health, round pips, timer, banners, pause, results, rematch, difficulty.
- ✅ **Animations**
  - Windup, slap, whiff, recover, block, blockstun, dodge, hitstun, KO fall, taunt, victory.
  - Cross-fades, springs, facial reactions.
- ✅ **Character creator**
  - 11 hair styles, 5 face shapes, outfits, accessories, proportions, handedness, name, presets, randomize.
  - Saved locally.
  - Photo-assisted colour picking that stays on the device.
- ✅ **Effects and audio**
  - Pooled particles and comic words.
  - Shake, KO focus, slow-mo, chromatic pulse.
  - Every sound synthesised in code, with mute.
- ✅ **Multiplayer server** (`apps/server`)
  - Private rooms with 8-character codes, 2-player cap.
  - Ready-up and rematch.
  - Server-authoritative sim; duplicate and replayed intents rejected; rate limits; origin allowlist.
  - Reconnect with a 30 s grace period that pauses the match.
- ✅ **Online client and lobby**
  - Invite links (`?room=CODE`).
  - Interpolation about 83 ms behind; no outcome prediction.
  - Reconnect overlays; resume on reload.
- ✅ **Coordinator-verified**:
  - `npm run typecheck` is clean and 94 tests pass (65 shared, 29 server).
  - **Production build, two separate browsers:** create → invite link → join → ready → slap.
    - Health matched on both clients (`[100,92]`).
    - Reload mid-match resumed the seat.
    - Return slap gave `[92,92]` on both.
  - **Raw socket:** a duplicate and a replayed seq were applied once.
  - **Pages-style build** (no server URL): Play Online is disabled with an honest note.
  - Dev hooks are absent from the production bundle.

### Not done or not verified
- ✅ **Hosting the game server.** It runs on Render's free plan at `https://i-wanna-slap.onrender.com`, and the Pages build reads that address from the `VITE_SERVER_URL` Actions variable. The free server sleeps after about 15 idle minutes and takes up to a minute to wake.
- ⬜ **Real devices.** Touch, performance and audio have not been listened to or felt by a human.
- ⬜ **Rigged GLB characters and the photo-to-3D pipeline.** These need human 3D work; the pipeline is documented in `docs/systems/photo-pipeline.md`.
- ⬜ **PostgreSQL persistence.** Characters are saved in the browser only.
- ⬜ **The lobby sheet** covers the fighters' legs in portrait.
- ⬜ **Known nits:**
  - The server sends `OPPONENT_LEFT` (not `EXPIRED`) when the grace period runs out.
  - Repeated reconnects each restart the grace window.
  - Faces are partly in profile on the match camera (mitigated with a 0.32 rad turn toward the camera).

## Movement, jumping and sculpted characters (branch `movement-and-characters`) 2026-12-17
- ✅ **Walking and spacing:** free left/right movement, shorter honest slap reach, floor range marker, step-in slaps. See `docs/systems/02-movement-and-spacing.md`.
- ✅ **Jumping:** straight and diagonal (somersault), jump-overs that swap sides, one air slap per jump.
- ✅ **Touch layout:** slide pad with jump flick for the left thumb, action cluster for the right.
- ✅ **Balance:** blocking wins the next move, corner pushback, landing cost after air slaps, bots that walk and jump. Checked with scripted matches.
- ✅ **Characters:** body, clothes and hair are one sculpted skinned mesh per fighter (`parts/sculpt.ts`, `bodyFields.ts`, `headFields.ts`, `figure.ts`), replacing the separate primitives. Draw calls for two fighters went from 128 to 14.
- ✅ **Custom bot name** on the main menu, saved in the browser.
- ⬜ **Real phones:** thumb comfort, frame rate and the pause when a new outfit is first built are untested on hardware.
- ⬜ **Known visual nits:** thick brows can poke through a cap brim, a faint elbow line up close, an afro with a headband looks pinched, close-range flips can overlap the rival's head.

## Security pass 2026-12-17
- ✅ **Per-player limits on Render:** the server reads Cloudflare's client-IP header there, so one player can no longer use up everyone's room attempts.
- ✅ **Connection limits:** 30 per address, 600 in total, 300 rooms. Before this, one address opened 600 connections unchallenged.
- ✅ **Flood cut-off:** flooding connections are closed. Three flooders went from 49% of a core to 1% in a local test.
- ✅ **Random state hidden** from match snapshots.
- ✅ **Malformed invite links** show the "Broken invite link" message instead of a blank page.
- ✅ Checked with no problem found: `npm audit`, secrets in git history, foreign origins, malformed payloads, appearance validation, photo handling (stays on the device).
- ⬜ **Large distributed attacks** and deliberate use of the monthly data allowance cannot be fully stopped on a free plan.
- ⬜ No Content-Security-Policy yet (extra hardening; no script-injection hole was found).

## Bangla lines 2026-12-17
- ✅ **Pop-ups, callouts and round results** in Bangla, with a bundled Bangla font. Menus, the countdown and the start banner stay in English letters.
- ✅ **Voice lines:** 112 clips across two male and two female voices, matched to the pop-ups and to each character's Voice setting. Eight clips were still mispronounced after the retakes and are left out (pop-up only). See `docs/systems/03-bangla-lines.md` for the list, credits and how to add more.
- ✅ **Fixed:** a line without a voice clip used to silence the slap sound and stop later effects. Effects, sound and HUD now fail separately.

## Names, voices and audience 2026-12-18
- ✅ **Bangladeshi default names** for the five built-in characters. Characters saved under an old default name are renamed; names a player typed are kept.
- ✅ **Voice setting** (male or female) in the creator, sent to the other player online.
- ⬜ **Voices not judged by ear:** they are synthetic and were checked by a speech recogniser, not a person.
- ✅ **Randomize** picks a new name, voice and look that go together.
- ✅ **Audience:** cartoon spectators with faces, hair, headscarves and caps, Bangladesh flags and Bangla signs. They clap and sway, jump up for big slaps and go wild on a K.O., with camera flashes (left out under reduced motion). Fewer and simpler spectators on Low graphics.
- ⬜ Audience frame rate is untested on real phones.

## Renamed to KOSHAY DE! 2026-12-18
- ✅ New name and the tagline "রাগের একটাই সমাধান" on the menu, ring floor, big screen, start banner, page title and share text. Set in `apps/web/src/game/brand.ts`.
- The repository, web address, server address and saved-character key keep the old name, so shared links and saved characters still work.

## Player count on the menu 2026-12-18
- ✅ "N people have played" under the tagline, counted once per browser when its first match starts. See "Player count" in `docs/systems/server.md`.
- ⬜ **Needs the Upstash settings on Render** (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`). Until then the menu shows no number.

## Black-screen safeguards 2026-12-18
- ✅ A phone reported a black screen on Android. Three causes now show a message or recover instead of a black page: no WebGL (message with tips), game files missing after an update (one automatic reload, then a message), and the GPU dropping the 3D view (rebuilt on Low within about 3 s). Code: `ui/SceneGuard.tsx`, `scene/GameCanvas.tsx`.
- ✅ The Graphics choice is remembered per browser. A phone that had to drop to Low stays on Low.
- ⬜ Not tested on the reporting phone; the actual cause there is unknown.

## Search and link previews 2026-12-19
- ✅ Title and description written for search, canonical address (so `?room=` invite links are not indexed separately), Facebook/WhatsApp/X preview tags with a 1200×630 share image (`public/og-image.jpg`), Google "VideoGame" details, and a phone home-screen icon.
- ✅ The page now carries readable text (name, tagline, English and Bangla description) that search engines can read before the game starts; the game replaces it once loaded.
- ✅ Added to the main site's sitemap (`build/seo.ts` in the `obamaeverywhere.github.io` repository), live 2026-12-19.
- ⬜ Request indexing in Google Search Console and refresh the Facebook preview (owner, by hand).

## Game controllers 2026-12-25
- ✅ Fights with a controller in practice and online, through the same input path and bindings table as the keyboard (`game/input/GamepadInput.tsx`, `padMap.ts`). The stick has hysteresis, so a resting stick doesn't spam the server.
- ✅ Menus by controller (main menu, lobby and room, pause, Controls, results, character editor tabs, sliders and swatches): D-pad/stick moves focus by screen position, A chooses, B goes back, Start pauses. Sliders move with left/right. The photo file chooser and the custom-colour picker open system windows that need a real click or tap.
- ✅ Safety: a controller is only used after its first button press, and that press does nothing else. A press is used once (the A or B that closes a menu doesn't also jump or dodge). The results screen ignores presses for 0.9 s, so mashing can't hit Rematch. Unplugging mid-fight pauses; in 2-player mode the controller gets its seat back when plugged in again.
- ✅ Sound starts only on a real click, tap or key press (controller presses and the controller's scripted menu keys can't unlock it in browsers); a notice asks controller players to click or tap once.
- ✅ Rumble on hits, blocks and K.O. (Chrome/Edge; Firefox has no rumble API). Touch buttons hide while a controller is in use. Xbox, PlayStation and Nintendo button names in the help, pause and menu hints.
- ✅ Same-screen 2 players with two controllers (`game/practice/versus.ts`): "Vs Bot" and "2 Players" share the main button row, P1/P2 labels, round and match results name the winner, no bot.
- ✅ Tested with simulated controllers in a test browser (36 checks, twice clean, plus 5 for the character editor), an online match driven by a simulated controller, the menu at 3 screen sizes with 1 and 2 controllers, and 13 mapping unit tests (`npm test` now includes the web app).
- ⬜ **Not tested with a real controller.** Unusual pads that report a non-standard layout may have mixed-up buttons; the Controls panel says so when that happens.
- ⬜ In the character editor B does nothing (its only "back" is Cancel, which throws edits away); use Save & back or Cancel. Text fields (names) can't be typed with a controller. The slap-reach arc is only drawn for player 1 in 2-player mode. Browsers may need one click or tap before playing sound; a notice says so.

## Arenas 2026-12-25
- ✅ Three new arenas built in code (no downloaded models or images): Rooftop at dusk (pati mat, water tank, washing line, kites, city skyline), Tea Stall at night (chalk ring, tea stall with steaming kettle, rickshaw, sodium lamp, shops with Bangla signboards, tangled wires) and Wedding Hall (striped tent, fairy-light curtains, marigold garlands, couple's stage with "শুভ বিবাহ", guest tables). Each has its own lights, sky, fog and crowd layout.
- ✅ Same fighting floor size in every arena, so the choice never changes the fight.
- ✅ Menu: **Arena** button (beside Graphics, so the menu doesn't grow) cycles the four arenas and Random; the scene behind the menu changes straight away. Saved on the device. Random picks a different arena each match. Works with a controller.
- ✅ Tested in a test browser: cycling, the scene changing, saving across reloads, Random across matches, Low graphics in every arena, menu fit at 3 screen sizes, fights in each arena; no errors.
- ✅ Online, both players see the room creator's arena. The creator can change it in the room between matches; the server checks who asks, accepts only known arenas, limits how fast it changes, and rolls Random once per match for both. Tested with two browsers: join, change, Random, match, reconnect, leave; and the new client against the previous server.
- ⬜ Frame rate in the new arenas is untested on real phones (Low graphics uses fewer buildings, kites, lights and spectators).

## Graphics upgrade 2026-12-25
- ✅ Everyone: soft shadows under fighters and spectators, spectators with legs, lungis/skirts and patterned clothes plus the fighters' cartoon shading, soft-edged light beams, lamps that glow while pale floors no longer do, painted shop interiors, detailed road, colour and light rebalanced per arena.
- ✅ Computers that keep up ("extras", `effects/richFx.ts`): ambient shading (`AmbientShading.tsx`, its own download) and reflective floors in the stadium, tea stall and wedding hall. Off on touch devices; switched off for the visit when the frame rate drops below about 50, before resolution is lowered.
- ✅ Fixed a graphics-memory leak when switching arenas (reflection buffers and environment maps were never freed): steady over 6 full cycles, was +9 textures per cycle.
- ✅ Speed on this computer's Intel graphics at 1080p, old and new builds alternated: High without extras is unchanged; extras add about 20 ms a frame, and were seen switching themselves off.
- ✅ Checked: all arenas, hit and K.O. effects, character editor, Low, phone-size screens, lost 3D context still rebuilds on Low.
- ⬜ Not tested on a real phone or a computer with a dedicated graphics card.

## Smooth gameplay 2026-12-25
Cause: this laptop reaches its long-term power limit after about 7 seconds of play and its graphics chip drops from 1400 to about 450 MHz, so a fight that started at 60 fps fell to 18-38. Processor and graphics share that limit, so both had to do less.
- ✅ The menu is really hidden during fights (it was transparent, but its logo animation and blurred buttons were still drawn), and nothing in the fight HUD blurs the 3D picture any more.
- ✅ Scenery that never moves is merged (`scene/perf/batch.ts`): draw calls 178 -> 95 (rooftop), 156 -> 81 (tea stall), 121 -> 62 (wedding), 83 -> 67 (stadium). Put `userData={{ moves: true }}` on animated groups inside `<StaticScenery>`.
- ✅ Coarser far crowd in the stadium, no visible difference. Coarser fighters and half-rate shadows were tried and dropped: not needed for 60.
- ✅ Sharpness follows the frame rate, aiming for 60 (`scene/perf/governor.ts`): steps down within a second or two, never up during a fight, remembered per device (`koshay.sharpness`). On a browser capped at 30 fps it goes back to full sharpness, because lowering it can't help there.
- ✅ Extras (reflections, ambient shading) only on separate graphics cards and Apple M chips (`richFx.ts`); they are not switched off mid-fight, because that rebuilds the effects. Tested here by forcing them on (`?rich`, DEV).
- ✅ Movement is drawn between the 30 match ticks per second (`matchView.setMotion`) and follows the match exactly (`perf/follow.ts`); the match steps right before drawing (`game/matchClock.ts`). Rules and timing of the fight are unchanged.
- ✅ Freezes removed: the blurred glow on the start banner (0.45-0.84 s), and hit effects are prepared at load instead of at the first slap.
- ✅ Measured here (Intel graphics, power-saver profile, 1080p, Firefox on a hidden screen, a fight on a hot laptop): was 18-42 fps in the tea stall; now 55-62 most of the time in every arena, at 56-100% sharpness, dipping to about 45 for a few seconds while it adjusts. With other heavy programs running it can still drop to the 30s. Key press to movement 164 -> about 28 ms; walking speed unevenness 17% -> 0%.
- ⬜ While the laptop first slows down there are a few seconds of adjusting, with short stutters (up to about 0.15 s) at each step. The device then starts from the remembered level.
- ⬜ Not tested on a real phone, a dedicated graphics card or a high-refresh screen. Online, your own moves still wait for the server (network delay plus about 83 ms).

## Phone picture 2026-12-25
- ✅ Removed the black outline around fighters: it looked uneven and broken, worst on phones (user feedback). Rim lights separate them from the background.
- ✅ Phones keep 4x edge smoothing at every sharpness level, and the picture never goes below 1.25 pixels per CSS pixel on fine screens (Low could reach 518x252).
- ✅ Sideways phones: smaller clock, pause beside the sound button, fighters framed lower, so the HUD no longer covers heads and pop-ups.
- ✅ On screens under 385px tall, pause sits left of DODGE instead of overlapping it.
- ⬜ Checked only with phone-size screens in a desktop browser, not on a real phone.
- ✅ Removed real-time cast shadows in every arena (long dark shapes on the floor, patches on the fighters; user feedback). Only soft contact spots under the feet remain (`GroundShadows.tsx`).
- ✅ Phones on High keep their pixels: the sharpness steps are 2, 2, 1.85, 1.7, 1.6 (was down to 1.25, a visibly stretched picture). The first step down switches the bloom off instead; phones never run the chromatic-aberration pass.
- ⬜ Phone speed with the sharper floor is unmeasured (no real phone). Low is unchanged at 1.25: it is the speed setting.
- ✅ Fighters and crowd: soft wrapped lighting instead of the two-tone ramp, and only a slight tint in folds. The hard dark side and brown creases read as dirty shadows on phones (user feedback).
