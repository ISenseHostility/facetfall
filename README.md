# Facetfall

A pixel-art gem workshop for the browser. Mine an unknown geode, smash its shell,
cut it facet by facet, polish it through finer grits, then keep or sell that
exact gem. Or set it: buy raw ore, work it down to pure metal at the forge, cast a
ring or a crown and fix your gems in it. Clients at the guild ask for particular pieces, and what
they pay buys better tools and deeper shafts, on the way from apprentice to royal jeweller.

**Speed sets potential. Care preserves it.** How fast you tap the wall sets a
stone's ceiling (its `maxScore`). Every later mistake subtracts from it, and
nothing gives points back. Ore works the same way: its grade sets how much metal is
in the lump, and every step can only lose some.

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

Six tabs lead to the mine, two workshops, the market, the guild and your collection. A workshop has several
benches, all on a wooden sign that hangs from the ceiling: Smash, Cut and Polish in the
**Lapidary**, the seven steps from ore to jewellery in the **Forge**. The sign shows how much is
waiting at each bench; tap one to go there. The tab itself takes you back to the bench you were at,
or to one with work on it.

Everything is called by its name: an *Unknown geode* until its shell opens, then a *Rough ruby*, a
*Pear ruby*, a *Cobalt trilogy ring*. The IDs in the save are never shown.

Every screen says what to do next, on most of them in a line at the bottom. Mine, Smash, Cut,
Polish and every bench of the forge show a short tip the first time; *≡ → Show tips again* brings the tips back. On a
phone the tip is a strip above the art, so it covers nothing; close it with ✕, or it goes away
once the job is done. Turn the phone on its side and the tabs move to the left, with the controls next to the art.

On a touch screen only the first finger counts, everywhere in the game. Other fingers are
ignored until the first one is lifted, and pinch zoom is off.

| View | What you do | Input |
|---|---|---|
| **Mine** | Tap the rock wall as fast as you can. Only presses from the last 10 seconds count, and 70 live taps fill the meter. **Extract** unlocks 10 s after your first press and turns the live count into one geode. The wall is the same on a phone as on a desktop. | One press = one tap (mouse button, one finger or pen). Holding, dragging and presses off the rock add nothing. |
| **Smash** | Tap a piece of shell to knock that whole patch off. Hitting gem that is already exposed costs **−5**. Tapping empty space does nothing. The species shows once the shell starts to open. Each species has its own rough crystal shape, so you can tell them apart without relying on colour. Rubies and diamonds get a gold **Very rare** tag when they are revealed, and the pink diamond a pink **Ultra rare** one. | Tap / click |
| **Cut** | **Choose a cut** opens a grid with all 20 cuts, drawn in your gem's own colours (the number of facets is in brackets): round brilliant (12), oval (12), princess (4), cushion (12), radiant (8), emerald cut (8), asscher (8), baguette (4), pear (10), heart (10), cabochon (10), marquise (8), trillion (9), rose (12), briolette (8), Portuguese (16), old mine (8), square (4), hexagon (6) or octagon (8). The cut locks on the first facet. Press and hold: the marker sweeps along the bar. Release on green for a perfect facet. Orange, the first half of the zone, gives an okay facet (**−2**). Release on red and the facet is rough (**−4**). Only rough facets leave a visible flaw on the gem. Under the bar, green is underlined solid and orange dotted, and each facet's pip shows ✓, ≈ or ✕, so you can tell them apart without colour. There are no retries. | Hold the button or the bar, or hold Space or Enter on the button. You may slide off before letting go. |
| **Polish** | Rub back and forth or in circles over the gem. Each pass needs about six gem widths of real movement. When a pass is done, pick the next finer pad yourself: 400 Coarse → 1000 Medium → 3000 Fine. Going back to a coarser pad resets all polish to dull and costs **−2, −4, −6…** for the 1st, 2nd, 3rd backward switch. | Press and drag on the gem |
| **Forge** | Turn raw ore into metal and metal into jewellery, on seven benches. See [The forge](#the-forge). | |
| **Market** | *Gems* and *Ore* are what the merchant offers, *Sell* is everything of yours that can go: gems, jewellery, ingots and ore. Every line shows what it is, its grade or volume and the exact price. The merchant always has six gems of their own, one of them new after each gem you sell, and next to them the last two you sold. | Tap |
| **Guild** | Orders, upgrades and your rank. See [The guild](#the-guild). | Tap |
| **Collection** | Your gems, jewellery, ingots and ores, 12 per page, with the details of each and a Sell button. From here you can also set gems in a piece, melt an ingot or take ore to the bench it is waiting at. | Tap |
| **Logbook** | The book in the Collection: every species in every cut, 400 in all. A cut is written down when you finish a gem you mined yourself, with the best score you got for it. Cuts you have made carry a ✓ in the list of cuts. | Tap |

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

## The forge

Seven benches in a row, all on the sign. A lot can wait at any of them for as long as you like.
**Change ore** opens a grid with everything that is waiting at the bench, the dearest first, and so does
**Next ore** when you are done with one. At the setting bench *Change piece* does the same for jewellery.

| Bench | What you do | What it can cost |
|---|---|---|
| **Crush** | Tap the ore. Every blow turns one area into gravel, until all of it is gravel. | A blow on gravel scatters **2%** of the metal (20% at most). |
| **Grind** | Press and rub the pestle round the mortar: gravel → grit → sand → dust. The dust is rock and ore mixed. | Nothing |
| **Sieve** | Drag the sieve left and right and keep the marker on green. Too slow and hardly anything falls through. | Shaking too hard throws dust off, metal included (45% at most). |
| **Separate** | Choose panning, magnet or froth flotation. Each metal has one method that works. You can look at all three first, but you only get one try. | The wrong method loses **75%** of what is left. |
| **Smelt** | Hold to blow air, which heats the furnace; let go and it cools. The green starts at the metal's melting point. Stay in it for 10 seconds. The clock starts when you first reach the green, and stops while you are away. | **2.5%** per second outside the green. |
| **Cast** | Choose a metal and what to make. An ingot takes any amount, jewellery takes a fixed volume. Then hold until the mould is full, 1 to 2.5 seconds. Let go and the pour waits for you; the metal is only used once the mould is full. Ingots can be sold, stored, or melted back without loss. | Nothing |
| **Set** | Choose a slot, a finished gem and a setting. Now, or any time later. | See below |

**Grades** of ore say how much of the lump is metal: S 45%, A 35%, B 26%, C 18%, D 11%. Lumps
are 8 to 16 cm³. The merchant always has eight; two of them change every time you smelt.

**Metals**

| Metal | Method that works | Melts at | Ingot price per cm³ |
|---|---|---|---|
| Iron | magnet | 1538 °C | 12 |
| Copper | froth flotation | 1085 °C | 18 |
| Cobalt | magnet | 1495 °C | 32 |
| Silver | froth flotation | 962 °C | 70 |
| Platinum | panning | 1768 °C | 320 |
| Gold | panning | 1064 °C | 420 |

Ore costs 60% of what all the metal in it sells for. You can sell it again at any step before it is smelted,
but always at a loss: the merchant gives 70% of the asking price of the metal that is still in it.

**Jewellery** sells for 1.6 × its metal, plus the work, plus its gems:

| Piece | Metal | Gem slots | Work |
|---|---|---|---|
| Charm | 0.40 cm³ | – | 16 |
| Band | 0.50 cm³ | – | 20 |
| Ring | 0.60 cm³ | 1 | 25 |
| Earrings | 0.80 cm³ | 2 | 34 |
| Pendant | 0.90 cm³ | 1 | 38 |
| Trilogy ring | 1.00 cm³ | 3 | 42 |
| Brooch | 1.20 cm³ | 1 | 50 |
| Chain | 1.50 cm³ | – | 65 |
| Bracelet | 2.20 cm³ | 3 | 95 |
| Necklace | 3.00 cm³ | 3 | 135 |
| Armband | 4.50 cm³ | 3 | 210 |
| Crown | 8.00 cm³ | 3 | 400 |

Every slot is optional. A piece can be sold with empty slots, but not with a gem half set.

**Setting** uses the timing bar from Cut and changes the price of the gem in that slot. The
first bar locks the gem and the setting. There are no retries.

| Setting | Bars | Green | Orange | Red |
|---|---|---|---|---|
| **Prongs** | 4, one per prong. The marker is slow and a third of the bar is good. | +6% each (+24% in all) | +2% each | −8% each |
| **Flush** | 1. The marker is fast and only three steps are good. | +80% | +40% | −20% |

Prongs are the safe +24%. Flush is the gamble that pays: with ordinary timing it adds more on average,
misses included.

A finished piece shows the gem in its own cut, missed facets included. A flush gem has a rim of metal that
follows its outline; prongs are four claws at its corners, and appear one by one as you bend them.

## The guild

The loop: **look at what is asked → make it → deliver → buy an upgrade → take on harder orders.**

**Orders.** Three clients wait at a time. They ask for a colour of gem, a species, a cut, a piece of jewellery, or a mix of
these, with a lowest grade. Delivering pays the market price plus the bonus on the order, and one to three stars. Loose gems
have to be your own work: mined, cut and polished here. The gems in a piece may come from the merchant.
A client you *Pass* on leaves for free, and somebody else comes in after your next stone, smelt or delivery. There are no
deadlines. Any order can be done with the shafts you have open, and a full board always has an easy one on it.

You do not have to remember what is asked: the cut list marks cuts a client *wants* in the gem on your bench, and the finish
panel, the collection and the market say so when somebody is waiting for a gem. The first two have a *Deliver* button.

**Ranks.** With enough stars you show the guild a masterpiece. The guild keeps it, pays its price and a prize, and you go up
a rank. A higher rank brings better paid orders, and more to buy. Stars are counted in all, and never spent.

| To become | Stars | Masterpiece | Prize | Opens |
|---|---|---|---|---|
| Artisan | 5 | any gem, B or better | 300 | Ember shaft, level 2 tools |
| Jeweller | 14 | silver ring with a warm gem, B or better | 1,000 | Blue gallery |
| Master | 28 | silver necklace with 3 blue gems, B or better | 3,000 | Fern hollow, level 3 tools |
| Grand master | 48 | gold armband with 3 green or violet gems, A or better | 8,000 | Star vault |
| Royal jeweller | 74 | gold crown with a ruby, a sapphire and a diamond, A or better | 25,000 | |

**Shafts.** Three out of four gems from a shaft are of its colour. The rest is as on the hillside, where everybody starts.
Once you have more than one, the button on the rock wall switches between them.

| Shaft | Price | Gems |
|---|---|---|
| Ember shaft | 600 | warm: agate, citrine, garnet, topaz, ruby |
| Blue gallery | 2,500 | blue: lapis lazuli, labradorite, turquoise, aquamarine, sapphire |
| Fern hollow | 8,000 | green or violet: amethyst, peridot, tourmaline, tanzanite, emerald |
| Star vault | 25,000 | pale: moonstone, opal, moissanite, diamond, pink diamond |

**Tools** have three levels. Level 1 can be bought at once, level 2 from Artisan and level 3 from Master.

| Tool | Without | Level 1, 2, 3 | Prices |
|---|---|---|---|
| Pickaxe: taps that fill the meter | 70 | 64, 58, 50 | 200, 1,200, 6,000 |
| Blasting powder: chance of a second geode, as good as the first | 0% | 12%, 22%, 35% | 500, 2,500, 10,000 |
| Fine chisel: points lost for hitting the gem | 5 | 4, 3, 2 | 150, 900, 4,500 |
| Cutting wheel: extra green steps on the cutting bar | 0 | 1, 2, 3 | 300, 1,800, 8,000 |
| Polishing paste: speed of polishing | 1× | 1.3×, 1.6×, 2× | 200, 1,000, 5,000 |
| Water mill: speed of grinding and sieving | 1× | 1.3×, 1.7×, 2.2× | 250, 1,200, 6,000 |
| Furnace lining: extra green on the furnace | 0 | 1, 2, 3 | 250, 1,200, 6,000 |
| Loupe: extra green steps when setting gems | 0 | 1, 2, 3 | 400, 2,500, 12,000 |
| Order board: orders at a time | 3 | 4, 5, 6 | 300, 1,500, 5,000 |

Tools make the work faster and more forgiving. They never give points back, so the numbers under
[How to play](#how-to-play) are those of a workshop without any.

## Balance settings

Every tunable number is in [`src/core/balance.ts`](src/core/balance.ts):

- `mining`: window length, extract delay, taps for a full meter
- `smash`: gem-hit penalty, number of shell patches, minimum patch size
- `cut`: red and orange penalties, sweep time, number of steps, zone width and how much of it is orange, result and rotation timing
- `polish`: travel per pass, regression step, rubbing filters (jitter, jump, speed limits)
- `rarity`: how often each species is mined or stocked (weights out of 1000)
- `veryRare`, `ultraRare`: species tagged *Very rare* or *Ultra rare* when their shell opens
- `market`: starting coins, base prices, price curve, buy markup, how many gems the merchant has, how many are new after each one you sell, how many of yours can be bought back, score range
- `market.metal`: what a cm³ of each metal sells for
- `ore`: metal per grade, how often grades and metals turn up, lump sizes, asking price, what selling it back pays, stock
- `crush`, `grind`, `sieve`, `separate`: work per step, speed limits of the sieve, what mistakes cost
- `smelt`: time, width of the green, how fast the furnace heats and cools, loss per second
- `cast`, `set`: what jewellery adds to its metal, how long a pour takes; sweep, zone and price effect of both settings
- `shafts`, `tools`: what each costs, from which rank it is sold, and what it does
- `guild`: orders at a time, stars and prize per rank, how the bonus is worked out, and what clients ask for at each rank
- `collection`: page size and capacity

Grade bands are next to them in `GRADE_BANDS`. The rules read these values and
the views only display them. Methods, melting points, volumes and gem slots are in
[`src/core/metal.ts`](src/core/metal.ts); the masterpieces are in [`src/core/orders.ts`](src/core/orders.ts).

## Saves

- The save lives in `localStorage` under **`facetfall.save`** (versioned, currently `version: 4`; older saves load as they
  are. They start as an apprentice at the guild, and saves from before the logbook get one with the finished gems that are
  still in them).
  It is written after every committed action (a stone extracted, a patch broken, a facet cut,
  a pad changed, a lump crushed, a piece cast, a trade, an order). Progress in between (polishing, grinding,
  sieving, smelting) is written every second and when the page is hidden or closed.
- **Export and import:** *≡ → Export* gives you the save as a file, *≡ → Import* puts it back, here or on another device.
  Browsers can delete a site's data (Safari after about a week without a visit), so export now and then.
- **Reset:** *≡ → Reset save → Yes, reset*, or open the game with `?reset` in the URL, or delete
  the `facetfall.save` key in your browser's dev tools. The sound setting stays as it is.
- **Two tabs:** only the tab that opened the workshop last plays and saves. The other one stops and offers *Play here*.
  `facetfall.tab` holds the id of the tab that is playing.
- **When saving fails** (storage full or blocked) the game says so, marks the ≡ button for as long as it lasts, and tries
  again every second. Export works all the same.
- **A damaged save** loses only what is damaged: a gem, ore, ingot or piece that cannot be read is left out, and the rest
  is kept. The save as it was goes to `facetfall.save.corrupt` first (then `.corrupt.2` up to `.corrupt.5`; the first four are
  never overwritten), and the game shows a notice. Only a save that cannot be read at all starts a new workshop.
- `facetfall.tips` remembers which first-time tips you have seen.

## Assets

The shipped PNGs in `src/assets/`, the hit masks in `src/generated/masks.ts` and the ore masks,
metal colours and gem slots in `src/generated/metals.ts` are generated and committed. The game itself needs no Python.

The build puts a hash of the content in every file name, art included, so [`docker/nginx.conf`](docker/nginx.conf) lets
browsers keep `/assets/` for a year: a new version brings new names, and old art can never show up next to new code.

To regenerate them (Python 3 with `numpy` and `Pillow`):

```sh
npm run assets     # python3 -I art-src/facetfall_assets.py
```

- `art-src/` holds working copies of the handoff generators. Their paths are now
  project-relative, and scratch output goes to `art-src/out/` (git-ignored).
- `art-src/scenes4.py` was changed so the wall is plain rock: `wall_face4(…, hit=None, geodes=[])`
  has no geodes and no baked hit effect. Impacts are animated at the real tap position instead.
- `art-src/facetfall_assets.py` copies the handoff art. It then builds:
  - the wall face (152×104, for every screen)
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
- `art-src/metals.py` draws everything for the forge: raw ore (`ores.png`, one outline per lump
  shape), the pieces without their gem seats (`castings.png`, one cell per metal and piece), the tools of every bench, their
  icons and two backgrounds. Gravel, dust, molten metal and set gems,
  with the metal around them, are drawn by the game itself. Where a gem goes, and how big, is `SLOTS`.
- `art-src/signs.py` draws the workshop sign (board, chain and hook) and the icons of the Lapidary tab and the logbook.
- `art-src/guild.py` draws the guild hall, its tab, the stars and the tools, and recolours the wall face for the four shafts.
- The script checks that every rough fits inside every shell and holds every cut, and that each
  cut's outline is the same for all species.
- Regenerating is deterministic. Running it on this tree reproduces the committed files byte for byte.
- The original design handoff is kept untouched in `design/gem-game-design/`
  (DESIGN.md, reference screenshots, source art).

## Tests

```sh
npm run typecheck  # strict TypeScript
npm test           # Vitest: rules, saves, assets (185 tests)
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
- **Market:** pricing; insufficient funds; buy then sell; double trades; the merchant always has gems of their own.
- **Saves:** one damaged item costs only that item; backups are not overwritten; full, blocked and shared
  storage; reset; export and import; the logbook, also in older saves.
- **Rarity:** species are drawn in proportion to their weights; the five dearest stones are the five
  rarest; ruby and diamond are tagged *Very rare* and the pink diamond, about 1 stone in 500,
  *Ultra rare*; the rarity-weighted average price stays near 180.
- **Full example:** 63 taps → 90/A → 85/A → 77/B → 71/B → ruby sells for 1,245, with one wallet credit.
- **Forge:** buying; ore always sells for less than it cost, at every step; any waiting lot can go on its bench; every area of every lump can be crushed; losses of each step and their limits; the
  sieve judges speed the same at any pointer rate; each metal's method; a player with ordinary
  reactions keeps the furnace in the green for every metal; volumes add up to the last mm³; both
  settings and how hard they are; old saves; the whole line from ore to a sold ring.
- **Guild:** every order at every rank can be made with the shafts that are open, and is met by a thing made for it and not
  by one a point short; delivering, passing and presenting pay once; the climb to the top rank; the odds in each shaft; what
  every tool does and costs; damaged and older saves.
- **Workshops:** which bench a tab opens; stones, ore and jewellery are called by name, and a sealed stone
  never gives away its species; a pour takes longer for more metal.
- **Assets:** masks equal the PNG alpha (atlas cells included); ore masks match the forge art; every
  cut fits every gem slot with its own outline, flaws and four prongs; clean facets carve exactly the shipped
  outline of every cut; every rough holds every cut; the wall has no geode or gem colours.

**`npm run e2e`** ([`scripts/e2e.cjs`](scripts/e2e.cjs)) plays the whole game in Chromium:

- **Desktop:** 1280×800 with a mouse, following the worked example above exactly (heart cut).
- **Phone:** 390×844 with touch, including several fingers at once, a hold on the button itself,
  slide-off releases and one orange release (pear cut).
- **Next rough:** cuts gems back to back without leaving the bench, by touch and by mouse.
- **Guild:** on a desktop and on a phone: pass, deliver, buy a tool, show a masterpiece, open a shaft and dig there, and
  deliver from the bench.
- **Phone sizes:** a first visit to every workbench and the guild on four screens from 360×640 to 430×932. The tips
  cover nothing, the hold button is in view and the cut grid fits without scrolling.
- **A phone on its side:** the same, and every bench of the forge, on seven screens from 740×280 to 932×430.
- **Saves:** the menu by mouse and keyboard, two tabs, blocked and full storage, a save exported on a desktop and
  imported on a phone, a damaged save, and the logbook.
- **Forge:** raw ore from the market to a sold ring with a gem in it, on a desktop and on a phone, then a
  wrong method, a bad flush setting and an ingot sale. Every bench is also checked on the four phone sizes.
- **Ores:** a workshop with 45 lots, on a desktop and on a phone: picking any of them at every bench, the
  furnace that waits meanwhile, and selling ore from the collection and at the market.
- **Motion:** the signs, icons and menu drop, hop and swing, and do none of it under reduced motion.
- **Inputs are real** pointer and touch events. The page's `window.facetfall` handle is used only to
  read state and to choose where to aim.
- **Also checked:** layout (no control outside the stage), no item ID anywhere on screen, the signs, a pour
  that is let go half-way, reloads mid-shell, mid-polish and after
  trades, double presses on trade buttons, and the reset menu.
- **Screenshots** of every view go to `e2e-shots/` (git-ignored).

It needs Playwright with Chromium; if your machine lacks it:
`npm i -D playwright && npx playwright install chromium`.

Environment variables:

| Variable | Effect |
|---|---|
| `E2E_URL` | Test an already running server instead of starting `vite preview` |
| `E2E_ONLY` | Run one part only: `desktop`, `mobile`, `reduced`, `next`, `phones`, `low` (a phone on its side), `saves`, `forge`, `forge-mobile`, `ores`, `ores-mobile`, `forge-phones`, `forge-low`, `guild` or `guild-mobile`. Parts can run at the same time, each with its own `E2E_PORT` and `E2E_OUT` |
| `E2E_PORT` | Port for its own `vite preview` (default 4179) |
| `E2E_OUT` | Screenshot folder |
| `E2E_DSF` | Device scale factor of the screenshots |

## Project layout

```
src/core/        rules, no DOM: balance, score, mining window, shell, cut, polish,
                 market, metal, sieve, furnace, setting, mount, forge, save (versioned),
                 hold controller, logbook, orders, guild, tools, shafts, Game
src/ui/          DOM/CSS chrome and Canvas 2D sprites; one view per screen
src/assets/      shipped pixel art
src/generated/   masks and palettes written by the asset script
art-src/         asset generators (working copies)
design/          original handoff, unchanged
docs/            asset list and Unity prompts for a low-poly 3D version: the game, then menus, saves and
                 extras, then a 3D interface, then the free start and the full game
tests/           Vitest suite
scripts/e2e.cjs  browser play-through
```
