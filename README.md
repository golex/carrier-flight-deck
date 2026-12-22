# Flight Deck

A top-down, to-scale schematic of one cyclic-operations cycle on a Nimitz-class aircraft carrier:
twelve jets launched off four catapults, twelve recovered (with a bolter and a foul-deck wave-off),
and the deck respotted for the next event. Every dot on deck is a person in a colour-coded jersey.

Static site: Vite + vanilla TypeScript + Canvas 2D, no framework.

Live: https://golex.github.io/carrier-flight-deck/ (deployed from `master` by the Pages workflow).

## Run

```
npm install
npm run dev          # http://localhost:5173
npm run build        # dist/ (index.html + about.html)
npm run typecheck
npm test             # launch, recovery, handoffs, tour and replay
npm run test:ui      # build and test desktop and touch controls with Playwright Chromium
```

If Playwright has no local browser yet, run `npx playwright install chromium` before the UI test.

## Follow the choreography

The simulation covers 42 minutes of deck time. **Guided tour** takes about 11 minutes at its automatic speeds. **Explore freely** starts at 4×. Narration is optional in both modes.

- **Live** shows what is happening. Select a timestamp to replay an event with a four-second lead-in, or open a headline to read its explanation. **Moments** and the pins above the time bar jump to key events.
- **Inspect** an aircraft or person by clicking on deck or choosing from the list. Follow the links between pilots and directors. **Locate** centres the subject once, and **Follow** keeps it in view.
- **Explore** offers six camera positions, the jersey filters and emoji signal key, and switches for labels, narration and the landing area. Moving the camera or choosing a manual speed leaves the tour.
- **Space** plays or pauses. **G** toggles the tour, **R** replays the last ten seconds at 1×, **N** jumps to the next event, and **F** toggles Follow. Left and right skip 30 seconds. The bracket keys change speed, **1–6** change view, and **L** toggles labels.

During recovery, the deck turns green after the wire resets, the tail clears the stripe and the crew signals clear. At **21:25**, use **Compare releases** in Live to scrub two runs in sync. Both use the same arrival schedule. In one run 212’s wire hangs up and 107 gets a wave-off. In the other it releases normally and 107 lands on its first approach.

### Preview links

Append a query to the local URL. These examples start paused. Add `&play=1` to start playback.

| Query | Scene |
| --- | --- |
| `?nointro=1&tour=1&t=295` | The salute before the first shot |
| `?nointro=1&tour=1&t=658` | 310’s suspended launch |
| `?nointro=1&tour=1&t=921` | The gear puller hands 203 to the Fly 2 director |
| `?nointro=1&t=921&view=wires&sel=gear-puller` | The same handoff from the crew inspector |
| `?nointro=1&tour=1&t=1285` | The foul-deck decision and comparison |
| `?nointro=1&tour=1&t=1805` | First tow off the bow |

Use `view=deck|bow|waist|wires|island|pattern`, `zoom=2` and `sel=<aircraft or crew id>` for a manual camera and selection.

## Visuals

The renderer puts the ship on a slate sea with swell and chop, a layered wake (prop wash, aerated band, Kelvin arms) and ship and jet shadows. Zooming out past the ship opens the ship's air-search scope as an iris: range rings, the Case I racetrack, the marshal stack and data blocks for every airborne jet (the "Whole pattern" view, key 6). Flair is tied to the timeline: catapult steam, afterburner plumes, the JBD bar and blast cone, tyre smoke, skid marks, bolter sparks, island beacons and BOLTER / WAVE OFF callouts. Query flags: `?fx=0/1/2` (no effects / essentials / everything, the default), `?reduced=1` (reduced motion: frozen sea, no sweep or flicker, same t gives the same pixels) and `?perf=1` (rolling p95 frame and draw ms). Four generated textures (sea height, steam sheet, burner, foam) live in `public/img/fx/`; `node tools/tex.mjs` post-processes the raw generations into them, and every one has a procedural fallback, so the site still renders complete without that folder. The design is in `docs/design/visuals-spec.md`.

## Layout

- `src/data/deck.ts` — measured deck geometry (feet; x forward of the ramp, y positive to starboard), slots, catapults, wires, stations.
- `src/sim/planner/` — the choreography. `toolkit.ts` holds the keyframe builders; `scenario.ts` the roster and times; `launch.ts`, `recovery.ts`, `respot.ts`, `ambient.ts` each build one part of the cycle into a shared `World`; `index.ts` assembles the `Timeline`.
- `src/sim/sample.ts` — samples any entity at a time (binary search over keyframes), which is what makes scrubbing free.
- `src/render/` — deck, aircraft silhouettes, crew, pattern inset, camera.
- `src/ui/` — guided scenes, playback, inspector, wire comparison, side panel, transport, input and narration.
- `docs/research/` — the research notes; `00-DOMAIN-REFERENCE.md` is the consolidated reference the planner follows.
- `tools/` — `shot.mjs` (headless screenshots of the dev server), `tts.mjs` (narration clips, Azure Speech), `image.mjs`, `tex.mjs` (FX texture post-processing), silhouette generator.

## Credentials

`.env` is git-ignored and read only by `tools/env.mjs`. Nothing in the site itself needs a key.
