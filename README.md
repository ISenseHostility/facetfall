# Facetfall

A pixel-art gem workshop for the browser. Mine a sealed stone, smash its shell,
cut it facet by facet, polish it through finer grits, then keep or sell that
exact gem.

**Speed sets potential. Care preserves it.** How fast you tap the wall sets a
stone's ceiling (its `maxScore`). Every later mistake subtracts from it, and
nothing gives points back.

## Setup

Needs Node 20 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # typecheck + production build into dist/
npm run preview    # serve dist/
```

The build is static (`base: './'`), so `dist/` can be hosted from any folder. There is no
backend. Progress is saved in `localStorage`.

## Deploy

The site ships as an nginx image (`Dockerfile`, config in `docker/nginx.conf`) and runs as a
Portainer swarm stack (`docker-stack.yml`). The stack runs one replica on the external
`swarm-proxy` overlay network and publishes no port, so point your proxy at the service
name `facetfall` on port 80.

The **Build and deploy** workflow (`.github/workflows/deploy.yml`) only runs when started by
hand from the Actions tab. It always builds the latest commit of the default branch. It does
not run tests or a typecheck, only the Vite build. It pushes `registry.jarno.cc/facetfall:latest`
plus a `sha-<commit>` tag, then calls the Portainer webhook so the service pulls the new image.

Repository secrets it needs:

| Secret | Value |
|---|---|
| `REGISTRY_USERNAME` | user for `registry.jarno.cc` |
| `REGISTRY_PASSWORD` | password or token for that user |
| `PORTAINER_WEBHOOK_URL` | the webhook URL of the `facetfall` service in Portainer |

Before the first deploy, make sure the `swarm-proxy` network already exists in the swarm and
Portainer has credentials for `registry.jarno.cc`.

## How to play

Every screen says what to do next, on most of them in a line at the bottom. Mine, Smash, Cut
and Polish show a short tip the first time; *≡ → Show tips again* brings the tips back. On a
phone the tip is a strip above the art, so it covers nothing; close it with ✕, or it goes away
once the job is done.

On a touch screen only the first finger counts, everywhere in the game. Other fingers are
ignored until the first one is lifted, and pinch zoom is off.

| View | What you do | Input |
|---|---|---|
| **Mine** | Tap the rock wall as fast as you can. Only presses from the last 10 seconds count, and 70 live taps fill the meter. **Extract** unlocks 10 s after your first press and turns the live count into one sealed stone. | One press = one tap (mouse button, one finger or pen). Holding, dragging and presses off the rock add nothing. |
| **Smash** | Tap a piece of shell to knock that whole patch off. Hitting gem that is already exposed costs **−5**. Tapping empty space does nothing. The species shows once the shell starts to open. Each species has its own rough crystal shape, so you can tell them apart without relying on colour. Rubies and diamonds get a gold **Very rare** tag when they are revealed, and the pink diamond a pink **Ultra rare** one. | Tap / click |
| **Cut** | **Choose a cut** opens a grid with all 20 cuts, drawn in your gem's own colours (the number of facets is in brackets): round brilliant (12), oval (12), princess (4), cushion (12), radiant (8), emerald cut (8), asscher (8), baguette (4), pear (10), heart (10), cabochon (10), marquise (8), trillion (9), rose (12), briolette (8), Portuguese (16), old mine (8), square (4), hexagon (6) or octagon (8). The cut locks on the first facet. Press and hold: the marker sweeps along the bar. Release on green for a perfect facet. Orange, the first half of the zone, gives an okay facet (**−2**). Release on red and the facet is rough (**−4**). Only rough facets leave a visible flaw on the gem. Under the bar, green is underlined solid and orange dotted, and each facet's pip shows ✓, ≈ or ✕, so you can tell them apart without colour. There are no retries. | Hold the button or the bar, or hold Space or Enter on the button. You may slide off before letting go. |
| **Polish** | Rub back and forth or in circles over the gem. Each pass needs about six gem widths of real movement. When a pass is done, pick the next finer pad yourself: 400 Coarse → 1000 Medium → 3000 Fine. Going back to a coarser pad resets all polish to dull and costs **−2, −4, −6…** for the 1st, 2nd, 3rd backward switch. | Press and drag on the gem |
| **Market** | Buy finished gems from the merchant or sell your own. Every offer shows species, shape, score, grade and the exact price. | Tap |
| **Collection** | Kept and bought gems, 12 per page, with the full history of each and a Sell button. | Tap |

**Grades:** S 95–100, A 85–94, B 70–84, C 55–69, D 40–54, F 0–39.

**Species:** 20. Rarer stones come out of the wall less often, and the merchant stocks
them less often too. Base prices follow rough real per-carat prices (agate about $2,
diamond about $5,500, pink diamond about $100,000), compressed so cheap stones still
pay: price ∝ real price^0.6. They are scaled so that the average stone, counting rarity,
is worth about 180. Rarity and prices are in `balance.ts`.

| Species | Rough crystal | Rarity (chance per stone) | Base price |
|---|---|---|---|
| Agate | sliced nodule with bands (flat base, domed top) | common (11%) | 15 |
| Lapis lazuli | blocky chunk with gold flecks | common (8%) | 20 |
| Labradorite | broken slab with a blue-green flash | common (7.5%) | 25 |
| Turquoise | lumpy nugget with dark veins | common (8%) | 35 |
| Citrine | point at both ends | common (9%) | 50 |
| Amethyst | crystal point | common (10%) | 55 |
| Moonstone | smooth egg with a blue sheen | uncommon (6.4%) | 65 |
| Garnet | round, many-faced ball | uncommon (6%) | 75 |
| Topaz | leaning prism with a chisel point | uncommon (4.5%) | 125 |
| Peridot | wedge | uncommon (4.5%) | 130 |
| Opal | smooth bean with flashes of colour | scarce (3.5%) | 180 |
| Tourmaline | bundle of three rods, pink to green | scarce (3.5%) | 220 |
| Aquamarine | slanted prism with flat ends | scarce (3.5%) | 250 |
| Moissanite | six-sided pyramid | scarce (3.1%) | 340 |
| Tanzanite | slanted blade | scarce (3.1%) | 390 |
| Sapphire | lying hexagonal barrel | rare (2.8%) | 700 |
| Emerald | upright prism column | rare (2.8%) | 850 |
| Ruby | flat trigonal tablet | very rare (1.3%) | 1100 |
| Diamond | octahedron | very rare (1.3%) | 1600 |
| Pink diamond | six-pointed star | **ultra rare** (0.2%) | 9000 |

The cut does not change the price.

**Prices:** `sell = round(base × (0.25 + 1.75 × (score/100)²))` and
`buy = ceil(sell × 1.20)`. Market, Collection and Polish all use this one function.

Worked example: 63 live taps give 90/A. One gem hit gives 85/A. Two red facets
give 77/B. Two backward grit changes give 71/B. That ruby sells for 1,245.

## Balance settings

Every tunable number is in [`src/core/balance.ts`](src/core/balance.ts):

- `mining`: window length, extract delay, taps for a full meter
- `smash`: gem-hit penalty, number of shell patches, minimum patch size
- `cut`: red and orange penalties, sweep time, number of steps, zone width and how much of it is orange, result and rotation timing
- `polish`: travel per pass, regression step, rubbing filters (jitter, jump, speed limits)
- `rarity`: how often each species is mined or stocked (weights out of 1000)
- `veryRare`, `ultraRare`: species tagged *Very rare* or *Ultra rare* when their shell opens
- `market`: starting coins, base prices, price curve, buy markup, merchant stock size and score range
- `collection`: page size and capacity

Grade bands are next to them in `GRADE_BANDS`. The rules read these values and
the views only display them.

## Saves

- The save lives in `localStorage` under **`facetfall.save`** (versioned, currently `version: 1`).
  It is written after every committed action (a stone extracted, a patch broken, a facet cut,
  a pad changed, a trade). Polishing progress in between is written every second and when the
  page is hidden or closed.
- **Reset:** *≡ → Reset save → Yes, reset*, or open the game with `?reset` in the URL, or delete
  the `facetfall.save` key in your browser's dev tools.
- A save that cannot be read is copied to `facetfall.save.corrupt` before a new workshop starts,
  and the game shows a notice.
- `facetfall.tips` remembers which first-time tips you have seen.

## Assets

The shipped PNGs in `public/assets/` and the hit masks in `src/generated/masks.ts` are
generated and committed. The game itself needs no Python.

To regenerate them (Python 3 with `numpy` and `Pillow`):

```sh
npm run assets     # python3 -I art-src/facetfall_assets.py
```

- `art-src/` holds working copies of the handoff generators. Their paths are now
  project-relative, and scratch output goes to `art-src/out/` (git-ignored).
- `art-src/scenes4.py` was changed so the wall is plain rock: `wall_face4(…, hit=None, geodes=[])`
  has no geodes and no baked hit effect. Impacts are animated at the real tap position instead.
- `art-src/facetfall_assets.py` copies the handoff art. It then builds:
  - both wall faces (152×104 and 75×116)
  - the sealed stone icon (`geode chip=False`)
  - four shell variants (`crystals.shell_geode`, the `items.geode` style at a larger size so every
    rough shape fits)
  - a rough crystal per species (`art-src/crystals.py`: shape, facet shading, palette and surface
    pattern; the original four use the `GEMS` palettes from `items.py`)
  - the 20 cuts (`art-src/gemcuts.py`: facet planes, cutting order, finished-gem shading)
  - two finished-gem atlases, `gems_icon.png` and `gems_work.png`: one 32×32 cell per
    species (row) and cut (column)
  - the cut geometry in `src/generated/masks.ts`, which the game uses to cut and to draw flaws
  - the grit pads
  - pixel masks that match the PNGs exactly, so hit tests use the same pixels you see
- The script checks that every rough fits inside every shell and holds every cut, and that each
  cut's outline is the same for all species.
- Regenerating is deterministic. Running it on this tree reproduces the committed files byte for byte.
- The original design handoff is kept untouched in `design/gem-game-design/`
  (DESIGN.md, reference screenshots, source art).

## Tests

```sh
npm run typecheck  # strict TypeScript
npm test           # Vitest: rules, saves, assets (89 tests)
npm run build && npm run e2e   # browser play-through
```

**`npm test`** checks the rules without a browser, using an injected clock and seeded RNG:

- **Mining:** a tap at 0 ms expires at exactly 10 000 ms; a tap at 1 ms still counts then; an
  empty window cannot extract; taps cannot be reused.
- **Smash:** rock, gem and empty pixels classify correctly; patch sizes; save and reload of a half-open shell.
- **Cut:** one release per facet for all 20 cuts; the next gem can be cut right after the last facet
  of one; zone edges (red, orange, green); orange costs 2 and
  leaves no flaw; red misses leave a visible flaw on every facet of every cut; old saves load with their
  clean facets counted as perfect; cancel; duplicate releases.
- **Polish:** stationary rubbing gives nothing; grit skipping is blocked; repeated regressions;
  save recovery; completion; a perfect run keeps the ceiling.
- **Market:** pricing; insufficient funds; buy then sell; double trades.
- **Rarity:** species are drawn in proportion to their weights; the five dearest stones are the five
  rarest; ruby and diamond are tagged *Very rare* and the pink diamond, about 1 stone in 500,
  *Ultra rare*; the rarity-weighted average price stays near 180.
- **Full example:** 63 taps → 90/A → 85/A → 77/B → 71/B → ruby sells for 1,245, with one wallet credit.
- **Assets:** masks equal the PNG alpha (atlas cells included); clean facets carve exactly the shipped
  outline of every cut; every rough holds every cut; the wall has no geode or gem colours.

**`npm run e2e`** ([`scripts/e2e.cjs`](scripts/e2e.cjs)) plays the whole game in Chromium:

- **Desktop:** 1280×800 with a mouse, following the worked example above exactly (heart cut).
- **Phone:** 390×844 with touch, including several fingers at once, a hold on the button itself,
  slide-off releases and one orange release (pear cut).
- **Next rough:** cuts gems back to back without leaving the bench, by touch and by mouse.
- **Phone sizes:** a first visit to every workbench on four screens from 360×640 to 430×932. The tips
  cover nothing, the hold button is in view and the cut grid fits without scrolling.
- **Reduced motion:** a short extra run.
- **Inputs are real** pointer and touch events. The page's `window.facetfall` handle is used only to
  read state and to choose where to aim.
- **Also checked:** layout (no control outside the stage), reloads mid-shell, mid-polish and after
  trades, double presses on trade buttons, and the reset menu.
- **Screenshots** of every view go to `e2e-shots/` (git-ignored).

It needs Playwright with Chromium; if your machine lacks it:
`npm i -D playwright && npx playwright install chromium`.

Environment variables:

| Variable | Effect |
|---|---|
| `E2E_URL` | Test an already running server instead of starting `vite preview` |
| `E2E_ONLY` | Run one part only: `desktop`, `mobile`, `reduced`, `next` or `phones`. Parts can run at the same time, each with its own `E2E_PORT` and `E2E_OUT` |
| `E2E_PORT` | Port for its own `vite preview` (default 4179) |
| `E2E_OUT` | Screenshot folder |
| `E2E_DSF` | Device scale factor of the screenshots |

## Project layout

```
src/core/        rules, no DOM: balance, score, mining window, shell, cut, polish,
                 market, save (versioned), hold controller, Game
src/ui/          DOM/CSS chrome and Canvas 2D sprites; one view per screen
src/generated/   masks and palettes written by the asset script
public/assets/   shipped pixel art
art-src/         asset generators (working copies)
design/          original handoff, unchanged
tests/           Vitest suite
scripts/e2e.cjs  browser play-through
```
