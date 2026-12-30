# Prompt: Facetfall in low-poly 3D, in Unity, through Unity MCP

This file is a prompt for an AI coding agent that controls the Unity Editor through MCP. It builds a 3D version of this
game with the same rules. The models are low poly, and their materials use pixel-art textures in the style of the 2D game.

Is the 3D version already there? Then go on with [`unity-features-prompt.md`](unity-features-prompt.md): main menu, three
saves, settings, a tutorial, a gem of the day, leaderboards and more.

## How to use it

You need:

- **Unity 6 (6000.0 or newer)** with an empty project made from the *Universal 3D* (URP) template, open in the Editor.
- **A Unity MCP server** connected to your agent. Both of these work:
  [MCP for Unity](https://github.com/CoplayDev/unity-mcp) (open source) or
  [Unity's own](https://unity.com/blog/unity-ai-mcp-how-to-get-started) (part of the AI Assistant package, may need a
  Unity AI trial or subscription).
- **This repository** cloned on the same computer. The agent reads the rules from `src/core/` and the models from
  [`3d-assets.md`](3d-assets.md).
- An agent that can read and write files on that computer, such as Claude Code started in the Unity project folder.

Fill in the two paths and send this as your first message:

```text
Read <path to facetfall>/docs/unity-prompt.md from "The prompt" down, and <path to facetfall>/docs/3d-assets.md.
Carry out that prompt in the Unity project that is open in the Editor.

REPO = <path to facetfall>
UNITY_PROJECT = <path to the Unity project>
TARGET = phones first (Android and iPhone), Steam later
```

It is a big job, so it is split into phases and will take more than one session. To go on in a new session:

```text
Read Docs/PROGRESS.md in this Unity project, then <path to facetfall>/docs/unity-prompt.md from "The prompt" down.
Go on with the first phase that is not finished.
```

---

# The prompt

You are a senior Unity developer and technical artist. Rebuild **Facetfall**, a finished 2D browser game, as a low-poly 3D
game in the open Unity project, using the Unity MCP tools. The rules, numbers and content stay the same. Only the
presentation changes: flat sprites become low-poly 3D models with lights and cameras. **The pixel-art style stays, in the
textures: every model is low poly, and every material looks like pixel art.**

**The game in one paragraph.** The player taps a mine wall for a sealed geode, smashes its shell, cuts the gem facet by
facet on a timing bar, polishes it through three grits, and sells or keeps it. At the forge they turn raw ore into metal in
five steps, cast jewellery and set their gems in it. Clients at the guild order particular pieces; those pay for better
tools and deeper shafts, on the way from Apprentice to Royal jeweller. The core idea: **speed sets potential, care preserves
it.** Tapping speed sets a gem's highest possible score, every mistake after that subtracts, and nothing ever adds points
back.

## 1. Sources, and which one wins

| Source | Use it for |
|---|---|
| `REPO/src/core/` | **The rules.** Plain TypeScript with no browser code, an injected clock and seeded random numbers. If this prompt and the code differ, the code wins. |
| `REPO/src/core/balance.ts` | Every tunable number |
| `REPO/tests/` | The rule tests to port |
| `REPO/README.md` | How each screen plays, in words |
| `REPO/docs/3d-assets.md` | Every model and material, with colours |
| `REPO/src/ui/views/` | What each screen shows and says, including all texts |
| `REPO/src/assets/`, `REPO/design/gem-game-design/reference/` | How things look. Look at the images before you model or texture a prop or a room. |
| `REPO/art-src/` | The colour ramps and the pixel patterns (bricks, planks, rock, dithering) behind the 2D art, in Python |

Do not change anything in `REPO`. If you cannot read it, stop and say so; do not guess the rules.

## 2. Working with Unity MCP

**Start by listing the tools you have** and match them to the jobs below. Servers use different names, so go by your own
tool list and never call a name you have not seen in it.

| Job | MCP for Unity (CoplayDev), as of December 2026 |
|---|---|
| Switch on more tools | `manage_tools(action="activate", group=…)`. Only `core` is on at first; you want `testing`, `scripting_ext`, `ui` and `vfx`. |
| Refresh and compile | `refresh_unity`, then read the resource `mcpforunity://editor/state` until the Editor is ready |
| Errors | `read_console` |
| Scenes, objects, prefabs | `manage_scene`, `manage_gameobject`, `manage_components`, `manage_prefabs`, `find_gameobjects` |
| Many commands at once | `batch_execute` |
| Run editor code | `execute_code`, or a menu item of your own through `execute_menu_item` |
| Tests | `run_tests`, then `get_test_job` until it is done |
| Look at the result | `manage_camera(action="screenshot", include_image=true)` |
| Play mode | `manage_editor` with `play` and `stop` |
| Packages | `manage_packages` |

Unity's own server has tools whose names start with `Unity_`, such as `Unity_ReadConsole`, `Unity_ManageScene` and
`Unity_ManageGameObject`.

Work like this:

1. **Write C#, UXML, USS and shaders as files on disk**, then refresh. It is faster and safer than sending code through MCP.
2. **After every refresh, wait until compiling is done and read the console.** Fix every error before you use a new type or
   touch a scene. The connection can drop for a moment while scripts reload: wait and try again.
3. **Build content with editor scripts, not by hand.** Meshes, materials, prefabs and rooms come from builder classes with
   a menu item under `Facetfall/Build/…`. Running a builder twice must give the same result and keep asset GUIDs.
4. **Never edit `.unity`, `.prefab` or `.asset` files as text.**
5. **Do not change scenes in Play mode.** Those changes are lost.
6. **Look at what you made.** After every visual change, take a screenshot, compare it with the 2D reference and fix what is
   wrong before you go on. "It compiles" is not "it looks right".
7. **Do not use paid services** (such as AI model, image or audio generation) or the Asset Store unless I say so.

## 3. Decisions already made

- **Fixed cameras, no walking around.** Every bench is a small diorama, like a stage. The camera glides between benches in
  about half a second. This keeps the timing and rubbing games as precise as in 2D.
- **Unity 6, URP, Input System, UI Toolkit.** Add `com.unity.nuget.newtonsoft-json` for saves and
  `com.unity.test-framework` for tests, if they are not there.
- **One scene**, `Main.unity`, with nine rooms as prefabs. Only the active room is switched on.
- **Low-poly models with pixel-art textures.** Section 7 says how. It is not a filter: the game renders at full resolution,
  so the edges of the models are sharp and only the textures are made of pixels.
- **All models and textures are made in code** by the builders, so no outside files are needed. Each model is a prefab with
  the name from the asset list, so that a hand-made FBX can replace it later without touching code. Textures are PNG files,
  so that they can be redrawn by hand.
- **Same content:** 20 species, 20 cuts, 6 metals, 12 pieces of jewellery, 5 shafts, 9 tools, 6 ranks, 16 clients, a logbook
  of 400 entries.
- **Phones first, Steam later.** Touch and mouse both work from the start, and portrait and landscape too. Anything that
  belongs to one store stays behind one interface (section 10).
- **Free, with a shop that only sells looks. No ads,** not even voluntary ones: Steam does not allow rewards for watching
  them.
- **Out of scope:** online features, a server, importing saves from the web version, the two-tabs check, and people as
  characters.

If something is still open, choose the simplest option that plays like the 2D game, write it in `Docs/PROGRESS.md`, and go
on. Ask me only when a wrong guess would cost a lot of work.

## 4. Project structure

```
Assets/Facetfall/
  Core/          the rules, a port of REPO/src/core; asmdef with "No Engine References" on
  Game/          MonoBehaviours: bootstrap, rooms, benches, input, cameras, effects, audio
  Shop/          purchases and looks: the interface, one class per store, the looks themselves
  UI/            UXML, USS and their controllers
  Editor/        builders for meshes, textures, materials, prefabs, rooms and icons
  Art/           Meshes/ Textures/ Materials/ Shaders/ Prefabs/ (all but the shaders made by the builders)
  Tests/EditMode/  ported rule tests and asset checks
  Tests/PlayMode/  the play-through
  Scenes/Main.unity
Docs/PROGRESS.md   what is done, what is next, choices made, known problems
```

- `Core` knows nothing about Unity. The views show its state and call its methods; no rule lives in a MonoBehaviour.
- Keep one `Game` object with `Forge` and `Guild` inside it, as in `game.ts`, and one event that tells views to refresh.
- All numbers go in one `Balance` class with the same groups as `balance.ts`.
- `Core` methods return a result with a reason and a message when something is refused, as in the original.

## 5. Porting the rules to C#

Port file by file and keep the names. These are the places where C# and JavaScript differ:

- **Rounding:** `Math.round(x)` rounds halves up. Use `Math.Floor(x + 0.5)`. C#'s `Math.Round` rounds halves to even and
  gives wrong prices.
- **Numbers:** use `double` for all rules, never `float`.
- **Random numbers and hashes** (`rng.ts`): use `unchecked` `int`/`uint` arithmetic; `>>>` is a shift on `uint`, and
  `Math.imul` is a plain 32-bit multiply.
- **Sorting:** JavaScript's sort is stable and `List.Sort` is not. Use `OrderBy`/`ThenBy`.
- **Time:** the rules work in milliseconds from an injected clock. Judge a press or a release by the **time of the input
  event**, not by the frame it is handled in.

Check values, computed from the original code:

| What | Expected |
|---|---|
| `mulberry32(1)`, first four values | 0.6270739405881613, 0.002735721180215478, 0.5274470399599522, 0.9810509674716741 |
| `hash32(1, 2, 3)` | 3034531621 |
| `hash32(-1, 0xc07)` | 559556673 |
| `facetZone(12345, n)` for n = 0, 1, 2, 3, as start / first green / end | 3/6/8, 15/18/20, 17/20/22, 11/14/16 |
| Ruby with score 71 | sells for 1245, costs 1494 |
| Agate with score 50; pink diamond with score 100 | sell for 10 and 18000 |
| Gold ore, grade A, 12 cm³ | costs 1059, sells back for 740 |
| Green steps on the furnace (0–29) | copper and gold 15–18, silver 14–17, iron and cobalt 21–24, platinum 25–28 |

**The worked example must come out exactly:** 63 live taps → 90, grade A → one gem hit → 85, A → two red facets → 77, B →
two backward grit changes (−2, −4) → 71, B → a ruby that sells for 1245.

### From pixels to 3D

In 2D some rules work on pixels. In 3D the view finds out *what* was hit and the rules only get the answer:

| Rule | 2D | 3D |
|---|---|---|
| Smash, crush | A pixel belongs to a patch, the gem or nothing | A raycast hits a piece, the gem or nothing. Call `Strike(id, target)` and `Crush(id, target)` with that. |
| Number of pieces | 10, with outlines worked out from the seed | 10, fixed per model. The seed only turns the rock around the view axis. |
| Polish | Path length over the gem's pixels, in gem widths | The pointer ray meets a plane through the gem that faces the camera. *Inside* means that the ray hits the gem. Keep the filters of `RubTracker`. |
| Grind | The same, in bowl widths | The same, on the plane of the bowl's rim |
| Sieve | Sideways movement in sieve widths | The same, on the plane of the sieve |
| Shine | 32×32 bitmap | Keep the 32×32 bitmap and give it to the gem shader as a mask |

Shells need one more rule, because the camera never moves around them: **put all pieces on the side that faces the camera.**
The back half is one extra part that cannot be hit and falls away with the last piece. Before the first blow, no part of the
gem may be visible or hittable.

## 6. The rules in short

This is a summary to plan with. Take the details from the files that are named.

**Score.** `score = ceiling − all damage`, never below 0. Grades: S 95+, A 85+, B 70+, C 55+, D 40+, F below that.

| Screen | Rules | File |
|---|---|---|
| **Mine** | One press on the rock is one tap; holding and dragging add nothing. Only taps from the last 10 s count. 70 live taps fill the meter: `ceiling = min(100, round(100 × taps / 70))`. *Extract* unlocks 10 s after the first tap and gives one sealed geode; the species is drawn by the odds of the shaft and stays secret until the first piece of shell is gone. Leaving the mine cancels the attempt. | `mining.ts`, `shafts.ts` |
| **Smash** | A blow on shell removes that piece. A blow on bare gem costs 5 points. A blow on nothing does nothing. Ruby and diamond are tagged *Very rare*, the pink diamond *Ultra rare*. | `shell.ts`, `game.ts` |
| **Cut** | Pick one of 20 cuts; it locks on the first facet. Hold: a marker sweeps back and forth over a bar of 30 steps, 1.2 s each way. Release in the zone of 6 steps, 3 orange and then 3 green, whose place depends on the seed. Green costs 0, orange 2, red 4 and a visible flaw. One try per facet. Show the result for 0.7 s, then turn the gem in 0.45 s. | `cut.ts`, `hold.ts` |
| **Polish** | Pads 400 → 1000 → 3000. Each pass takes 6 gem widths of rubbing, and the player picks the next pad. No skipping. Going back resets all polish and costs 2, then 4, then 6… | `polish.ts` |
| **Market** | `sell = round(base × (0.25 + 1.75 × (score/100)²))`, `buy = ceil(sell × 1.2)`. The merchant has 6 gems of their own (one new after each gem you sell), the last 2 you sold, and 8 lumps of ore (two new after every smelt). Start with 500 coins. | `market.ts` |
| **Crush** | Like Smash. A blow on gravel loses 2% of the metal, 20% at most. | `forge.ts` |
| **Grind** | Rub the pestle: 3 passes of 4 bowl widths. Loses nothing. | `grind.ts` |
| **Sieve** | Shake at 1.8–5 sieve widths per second, for 18 widths in all. Too slow counts for 20%; too hard counts for 60% and loses 3.5% of the metal per width, 45% at most. | `sieve.ts` |
| **Separate** | Pan, magnet or froth, and one try. Right: gold and platinum *pan*, iron and cobalt *magnet*, copper and silver *froth*. Wrong loses 75%. Do not tell the player which is right. | `metal.ts` |
| **Smelt** | Hold to blow air and heat up, let go to cool. Green starts at the melting point. The clock of 10 s starts when green is first reached; every second outside costs 2.5%. Copy the simulation in 10 ms steps exactly. | `furnace.ts` |
| **Cast** | Choose a metal and a piece, or an ingot of any volume. Hold to pour, `min(2.5 s, 0.9 s + 0.2 s per cm³)`; letting go pauses. Metal is used only when the mould is full. | `forge.ts` |
| **Set** | Choose a slot, a finished gem and a setting. *Prongs*: 4 slow bars, +6% / +2% / −8% each. *Flush*: 1 fast bar, +80% / +40% / −20%. The first bar locks the choice. | `setting.ts` |
| **Guild** | 3 orders at a time, up to 6 with the order board. Delivering pays the market price plus a bonus, and 1 to 3 stars. *Pass* is free. A full board always has an easy order on it. Enough stars plus a masterpiece give the next rank. | `orders.ts`, `guild.ts` |
| **Shafts, tools** | 4 extra shafts, where 3 out of 4 gems are of one colour. 9 tools with 3 levels each; they make work faster or more forgiving and never add points. | `shafts.ts`, `tools.ts` |
| **Collection** | Gems (48 at most), jewellery, ingots and ore, 12 per page, with details and *Sell*. The logbook keeps the best score of each species in each cut, for gems the player mined. | `game.ts`, `logbook.ts` |

Things that are easy to forget:

- Only the first finger or button counts, everywhere. A cancelled press never commits a facet.
- A hold commits exactly once, wherever the pointer is released.
- Loose gems for orders must be the player's own work. Gems inside a piece may come from the merchant.
- Items are called by name (*Unknown geode*, *Rough ruby*, *Pear ruby*, *Cobalt trilogy ring*). IDs are never shown.
- Trades happen once: a double click must not pay or charge twice.

## 7. Look

**Style:** chunky, readable low-poly models with pixel-art textures. Flat shading with hard edges, so give every face its own
vertices. Slightly oversized shapes with clean outlines, never thin or fussy. The shape comes from the mesh, the detail
(wood grain, brick seams, rock, scratches) from the pixels.

**Mood:** a dark, cosy workshop. Deep purple shadows, warm lamp light, and gems as the brightest things on screen.

**Materials:** make the 49 from the asset list, each with a pixel-art texture. URP Simple Lit does for everything but gems,
molten metal and lamps.

Rooms and tools get their materials from one **look table** (a ScriptableObject: material name → material). A look from the
shop is another table for the same models. Use it from phase 2 on, even though there is only one look then.

**Pixel-art textures.** These rules make them look like one set:

- **Small and tileable:** 32×32 or 64×64 pixels, 128×128 for the rock wall.
- **Few colours:** one ramp of 5 to 8 tones per material, with hard steps and light dithering between them. No smooth
  gradients and no blur. The ramps are in `art-src/`: `scenes.py` (`ROCK`, `WOODR`, `STEEL`, `STONEW`, `VELVET`, `AWN_R`,
  `AWN_C`), `items.py` (`METAL`, `CHALK`) and `metals.py` (more metals, and `HOST` and `VEIN` for ore).
- **Patterns:** port the ones in `art-src/scenes4.py` (`bricks`, `plank`, `rockv`) and the dithering of `quant` in
  `art-src/core.py`. PNGs from `src/assets/` may be copied where they fit, such as the five rock walls and the felt.
- **Import settings:** filter mode *Point*, compression *None*, no mipmaps, wrap mode *Repeat*.
- **One pixel size everywhere.** Start with 10 texture pixels per unit; at the scale of the facet table that is one pixel of
  the 2D art. If it looks too coarse, double it for everything. Never mix sizes, and never scale a textured prefab to
  resize it: change its mesh.
- **UVs:** project each face flat, line it up with the pixel grid, and do not stretch or rotate the pixels.
- **Light stays out of the texture.** Paint grain, seams, wear and thin edge highlights, and leave light and shadow to Unity.
- **Moving surfaces** (fire, molten metal, water, froth) move in steps of whole pixels, at 8 to 12 frames per second.
- **Particles** are small flat squares or cubes, as large as one texture pixel.
- Use MSAA for the edges of the models. Do not use TAA or FXAA, because they blur the pixels.

**Gem shader** (`Facetfall/Gem`, written in HLSL for URP). Keep it opaque and fake the depth: real transparency and
refraction are slow and sort badly. It needs:

- the six tones of the species in `GEM_PALETTES` (`src/generated/masks.ts`): work out how bright a spot is and pick a tone in
  hard steps, dithered on the pixel grid
- a pixel grid from **object-space position**, in the same pixel size as the textures, so that it works on all 20 cuts without
  UVs and sticks to the gem when it turns
- a bright rim and per-face glints that change as the gem turns, also in whole pixels
- a dull look, changed to shiny pixel by pixel with the polish mask
- patterns on that same grid: agate bands, lapis flecks, turquoise veins, opal patches, moonstone sheen, labradorite flash,
  tourmaline's pink core and green rim, moissanite sparks. Their extra colours are at the top of `art-src/crystals.py`
  (`FIRE`, `MATRIX`, `PYRITE`, `MOON_GLOW`, `LABRADOR_FLASH`, `WATERMELON` and so on).

**Light:** per room one warm key light with shadows, up to three small lamps, and dim purple ambient light. Add light
bloom and a soft vignette. Smelt and Cast get flickering firelight.

**Cameras:** perspective, field of view about 35°. The work piece fills the middle third of the screen. Gems lie with their
flat top towards the camera, tilted about 25°, so that both outline and depth show. Add a second framing for portrait.

**Budgets:** gems 40–250 triangles, props 50–800, a room under 40,000 in all. 60 fps on a mid-range phone.
Bloom and shadows can be turned down in the menu.

**Rooms** (nine for fifteen screens):

| Room | Screens | What stands in it |
|---|---|---|
| Mine | Mine | Rock wall in a timber frame, rails, two lanterns. The wall takes the colour of the shaft. |
| Smash | Smash | Purple brick, shelves with geodes, torches, pedestal |
| Cutting | Cut, Set | Plank wall, workbench, green pendant lamp, gem board, hanging files, gem holder |
| Polishing | Polish | Tan brick, shelves with pigment jars, polishing wheel, felt pad |
| Mill | Crush, Grind, Sieve, Separate | Tan brick, water wheel, sacks, ore piles, one bench per step |
| Furnace | Smelt, Cast | Red brick, furnace with bellows, anvil, ladles, sand mould |
| Market | Market | Striped awning, rock behind it, crates, red lanterns |
| Guild | Guild | Banners, gem cabinets, carpet, order board |
| Collection | Collection, Logbook | Red curtains with gold trim, panels, display counter |

### Making the gems

- **Rough crystals, shells, cuts:** build them around the same centre and on the same scale. Every rough fits inside every
  shell, and every cut inside every rough. Write a test for both.
- **Cuts:** the outline of each cut comes from the facet table at the end of this prompt. Intersect the half-planes for the
  outline (the girdle), then add a crown with a flat table above it and a pointed pavilion below. Start with a table of 55%
  of the width, a crown of 15% and a pavilion of 40%, and adjust by eye.
  - Step cuts (emerald, Asscher, baguette, square) get two or three parallel steps instead of triangles.
  - The cabochon is a smooth dome with a flat back, the rose a dome of triangles with a flat back, the briolette a drop with
    facets all round.
  - The heart is not convex. Build it from two halves.
- **While cutting:** start from the rough. Turn it so that the next facet is at the top under the cutting line. On release,
  slice the mesh with the plane of that facet and let the chip fly off. After the last facet, blend to the finished cut.
- **Flaws:** a red facet adds a second, rough cut that is tilted by `4° + 0.6° × steps missed` and deeper by
  `0.6 + 0.08 × steps missed` units, counting 10 missed steps at most. It must stay visible on the finished gem, also when it
  is set.
- **Set gems:** prongs are four claws towards the corners of the gem and appear one by one. A flush rim is the gem's own
  outline, flaws included, made slightly wider and extruded.

## 8. Interface

Use UI Toolkit, over the 3D view. Take texts from `REPO/src/ui/views/`, `wants.ts` and `names.ts` so that nothing is lost.

- **Always there:** six tabs (Mine, Lapidary, Forge, Market, Guild, Collection), coins, and a menu (sound, reduced motion,
  graphics quality, show tips again, shop, reset save with a confirmation).
- **Workshops:** a hanging wooden sign lists the benches with the number of things waiting at each. Lapidary: Smash, Cut,
  Polish. Forge: Crush, Grind, Sieve, Separate, Smelt, Cast, Set. The tab opens the last bench, or one with work on it.
- **Every bench:** the name of what is on it, its score and grade or the metal left, one line that says what to do next, and
  a button to change what is on the bench.
- **Timing bar:** the same component for Cut, Set and Smelt. It moves in 30 visible steps, and the step on screen is the step
  that is judged. It is screen-space, large, and above everything else.
- **Results** show how the score came about: ceiling, smash, cut, polish, final score, price. Then *Keep*, *Sell* or, when a
  client wants it, *Deliver*.
- **Not by colour alone:** ✓ perfect, ≈ okay, ✕ rough, next to green, orange and red.
- **First-time tips** for every bench. Click or tap anywhere useful; Space and Enter work for the hold button.
- **Icons** for gems, ore, metal and jewellery are photos of the prefabs, taken by an editor script or on demand and cached.
- **Colours:** background `#07050c`, panel `#17111f`, text `#ede6f5`, muted text `#a99cc4`, gold `#f2c14e`, good `#7ee08a`,
  bad `#ff8a90`.
- **Pixel style here too:** the fonts of the 2D game, Silkscreen for labels and Pixelify Sans for names and text (both on
  Google Fonts, with an open licence), and the frames, buttons and bars from `REPO/src/assets/ui_*.png` as 9-slice images,
  scaled by whole numbers. If you cannot get the font files, use the default font and say so.

**Feel:** every action answers at once with movement, particles and sound: swings, flying chips, cracks, dust, sparks, a
glow on perfect facets, coins that count up, a small show for very rare gems. With *reduced motion* on, leave out shaking,
swinging and flying parts.

**Sound:** make the clips in code from the recipes in `REPO/src/ui/sound.ts`. No audio files are needed.

## 9. Saves

- JSON in `Application.persistentDataPath/facetfall.save.json`, with a version number and the fields of `SaveData` in
  `types.ts`.
- Save after every committed action. Save progress in between (rubbing, sieving, smelting) every second, and when the game
  is paused, loses focus or closes.
- Write to a temporary file first and then replace the old one.
- A damaged item costs only that item. If the file cannot be read at all, keep a copy, start fresh and tell the player.

## 10. Shop

The game is free. The shop sells **looks only**: nothing in it changes a score, a price, a chance, a speed or the number of
coins. Never sell coins, geodes, tools, shafts, stars or a way to undo a mistake, and never sell a random result.

Start with three items. Each one is bought once and kept for good (a *non-consumable*):

| ID | Item | What it is |
|---|---|---|
| `supporter_pack` | Supporter pack | A golden look for the pickaxe and the hammer, and a thank-you banner in the guild hall |
| `look_winter` | Winter workshop | Other textures for walls, floors, wood, cloth and lamps in all nine rooms |
| `look_royal` | Royal workshop | The same, in dark blue, marble and gold |

A look changes textures and light colours, never a model. It leaves alone everything that tells the player something: gems,
ores, metals, the rock of each shaft, and the timing bar.

### How it is built

```csharp
public interface IShop
{
    IReadOnlyList<ShopItem> Items { get; }   // id, name, price as the store writes it (or null), owned
    bool Owns(string id);
    Task<BuyResult> Buy(string id);          // Bought, Pending, Cancelled, Failed, AlreadyOwned
    Task Restore();
    event Action Changed;
}
```

| Class | Used for | How |
|---|---|---|
| `FakeShop` | Editor and tests | Acts out every result on demand: bought, cancelled, failed, pending, offline, refunded |
| `UnityIapShop` | Android, iPhone | Unity IAP 5 (`com.unity.purchasing`) |
| `SteamShop` | Steam, later | One DLC per item. Leave it as a stub that says it is not available. |

- `Core` knows nothing about the shop. The rest of the game only asks `Owns(id)` and which look is chosen.
- **The store decides what is owned**, not the save file. Ask it at every start. Remember the last answer in a small file of
  its own, for when the player is offline. No answer, or an empty one while offline, does not mean *not owned*.
- The save file only keeps **which look is chosen**. If that look is no longer owned, after a refund for example, use the
  normal look. *Reset save* never touches purchases.
- Give an item only after the store reports the purchase, and then confirm it with the store. Google refunds purchases that
  are never confirmed.
- A purchase can stay **pending**, for example when a parent has to approve it. Say so, let the player go on, and give the item
  when the approval comes, also after a restart.
- Keep each store's code and package out of builds for other stores, with assembly definitions and define symbols.

**Unity IAP 5**, names as of December 2026 (check them against the installed version, newer ones may offer
`PurchasingController`): get the `StoreController` from `UnityIAPServices.StoreController()`, then `Connect`,
`FetchProducts` and `FetchPurchases`. Buy with `PurchaseProduct`. In `OnPurchasePending`, give the item and call
`ConfirmPurchase`. Also handle `OnPurchaseFailed` and `OnPurchaseDeferred`. `RestoreTransactions` is for Apple.

**Steam**, for later: each item becomes a DLC with its own app ID. Check it with `ISteamApps::BIsSubscribedApp` and open its
page with `ISteamFriends::ActivateGameOverlayToStore`. This needs no server. Steam's in-game purchase API does, so do not
use that one.

### The shop screen

- A button in the menu, and nowhere else. No pop-ups, no timers, no "last chance", no red dots.
- Each item can be tried on in the real room before buying.
- Show the real price, exactly as the store gives it. Never write a price in the code. On Steam the button says *View on
  Steam*.
- Say what the player gets, that it only changes looks, and that it is bought once.
- *Restore purchases* is always there on iPhone; Apple requires it.
- Without a connection the shop says so, and the game plays on as normal.

### What I do myself

Do not make accounts, accept agreements, publish anything or spend money. Write these steps for me in `Docs/SHOP-SETUP.md`:
developer accounts, tax and bank details, making the three products with the same IDs and a price, test accounts, and how to
test on a phone.

## 11. Phases

Do them in order. A phase is finished when everything under *Done when* is true and you have checked it yourself. Then update
`Docs/PROGRESS.md`, commit if the project is a git repository (do not push), and go on to the next phase.

**Phase 0 – Setup.** List your tools and test the connection. Check the Unity version, URP and packages. Read the sources in
section 1. Make the folders, assembly definitions, `Main.unity` and `Docs/PROGRESS.md`.
*Done when:* the console has no errors, an empty test runs, and a screenshot works.

**Phase 1 – Rules.** Port all of `src/core` and its tests: mining, smash, cut, polish, market, saves, forge, guild. Leave out
tests of pixel art and of the web interface.
*Done when:* all check values and the worked example in section 5 are tests, and every test is green.

**Phase 2 – One gem, start to finish.** Build Mine, Smash, Cut and Polish at final quality with one shell, the ruby, the
round cut, the tools they need and the timing bar. Include the pixel-art textures, the gem shader, light, cameras, effects
and sound.
*Done when:* I can mine, smash, cut, polish and sell a ruby in Play mode, and a close-up screenshot of each bench shows
sharp, square texture pixels of the same size on every model, the gem included.
**Stop here.** Show me screenshots of all four benches and ask whether the look and feel are right. This is the one planned
stop, because everything after it copies this style.

**Phase 3 – All gems.** 4 shells, 20 roughs, 20 cuts, 20 gem materials, flaws and the cut picker.
*Done when:* the size tests are green, and two contact sheets look right: all 20 roughs, and all 20 cuts in at least five
species, patterned ones included.

**Phase 4 – Trade.** Market, Collection, logbook, saving, menu and tips.
*Done when:* a game survives a restart in the middle of a shell, a cut and a polish pass.

**Phase 5 – Forge.** The seven benches, 6 ores, 6 metals, 13 castings and both gem settings.
*Done when:* I can go from a lump of ore to a sold ring with a gem in it, and all 12 pieces look right with their gems set.

**Phase 6 – Guild.** Orders, ranks, masterpieces, tools and shafts, with the effect of every tool on its bench and the colours
of the five mine walls.
*Done when:* a test climbs from Apprentice to Royal jeweller, and the guild room shows the orders and the kept masterpieces.

**Phase 7 – Finish.** The remaining decoration, sound, effects, transitions, reduced motion, portrait framing and touch.
*Done when:* every screen has been compared with its 2D reference, at 1920×1080 and at 1080×1920, and no texture is blurred,
stretched or in another pixel size.

**Phase 8 – Shop.** Everything in section 10, with the three items, the shop screen, `FakeShop`, `UnityIapShop` and
`Docs/SHOP-SETUP.md`.
*Done when:* tests with `FakeShop` cover buying, cancelling, failing, a pending purchase that comes through after a restart,
restoring, being offline and a refund; both looks have been checked in all nine rooms; and a test plays the same game with
and without everything bought and gets the same scores and coins. Buying in the real store can only be tested by me, on a
phone. Say clearly that this is still open.

**Phase 9 – Final check.** A PlayMode test that plays the worked example through the real input path, a profile of the
heaviest room, and a build for the target platform.
*Done when:* the build starts and runs, all tests are green, and the console is free of errors and warnings from our code.

## 12. How to report

- After each phase: what works now, screenshots, test results with numbers, and what is still open. Keep it short.
- Say plainly what does not work or was not checked. Never call something done that you have not seen running.
- If a test fails, fix the code. Change a test only when it is wrong compared with `src/core`, and say so.
- If you are stuck on the same problem after three real attempts, write down what you tried and ask me.

Begin with phase 0.

## Appendix: facet table

The planes that make the outline of each cut, in cutting order, seen from the front (from the camera, onto the table). Each
entry is `angle:distance`. The angle is the direction of the facet's normal, in degrees **clockwise from straight up**. The
distance is from the centre, in units of one 2D art pixel; roughs are 22 to 28 units wide, so a scale of 0.1 is a good start.
Material is kept on the inner side of every plane. The exact values are in `CUT_GEOMETRY` in `src/generated/masks.ts`.

| Cut (id) | Facets | Planes |
|---|---|---|
| Round brilliant (`round`) | 12 | 0:8.75 30:8.76 60:8.76 90:8.75 120:8.76 150:8.76 180:8.75 210:8.76 240:8.76 270:8.75 300:8.76 330:8.76 |
| Oval (`oval`) | 12 | 0:6.9 30:7.56 60:8.69 90:9.2 120:8.68 150:7.54 180:6.9 210:7.54 240:8.68 270:9.2 300:8.69 330:7.56 |
| Princess (`princess`) | 4 | 0:6.51 90:6.51 180:6.51 270:6.51 |
| Cushion (`cushion`) | 12 | 0:7.51 30:8.68 60:8.69 90:7.51 120:8.68 150:8.67 180:7.51 210:8.67 240:8.68 270:7.51 300:8.69 330:8.68 |
| Radiant (`radiant`) | 8 | 0:6.25 45:8.84 90:8.45 135:8.84 180:6.25 225:8.84 270:8.45 315:8.84 |
| Emerald cut (`step`) | 8 | 0:5.75 45:8.5 90:8.75 135:8.5 180:5.75 225:8.5 270:8.75 315:8.5 |
| Asscher (`asscher`) | 8 | 0:7.55 45:8.13 90:7.55 135:8.13 180:7.55 225:8.13 270:7.55 315:8.13 |
| Baguette (`baguette`) | 4 | 0:4.05 90:8.55 180:4.05 270:8.55 |
| Pear (`pear`) | 10 | 53.9:5.33 81.9:6.29 109.9:7.35 138:8.23 166:8.73 194:8.73 222:8.23 250.1:7.35 278.1:6.29 306.1:5.33 |
| Heart (`heart`) | 10 | notch 32:8.55 65.8:8.89 99.6:7.89 133.4:5.93 226.6:5.93 260.4:7.89 294.2:8.89 328:8.55 0:7.1 |
| Cabochon (`cabochon`) | 10 | 0:7.4 36:7.84 72:8.49 108:8.49 144:7.84 180:7.4 216:7.84 252:8.49 288:8.49 324:7.84 |
| Marquise (`marquise`) | 8 | 18.3:5.13 54.9:7.56 125.1:7.56 161.7:5.13 198.3:5.13 234.9:7.56 305.1:7.56 341.7:5.13 |
| Trillion (`trillion`) | 9 | 39.5:5.87 60:5.16 80.5:6.48 159.5:7.58 180:6.65 200.5:7.58 279.5:6.48 300:5.16 320.5:5.87 |
| Rose (`rose`) | 12 | every 30° from 0, all 8.35 |
| Briolette (`briolette`) | 8 | 63.2:4.1 96.6:5.86 129.9:7.49 163.3:8.49 196.7:8.49 230.1:7.49 263.4:5.86 296.8:4.1 |
| Portuguese (`portuguese`) | 16 | every 22.5° from 0, all 8.8 |
| Old mine (`oldmine`) | 8 | 0:7.2 45:8.81 90:8.3 135:8.81 180:7.2 225:8.81 270:8.3 315:8.81 |
| Square (`square`) | 4 | every 90° from 0, all 6.43 |
| Hexagon (`hexagon`) | 6 | every 60° from 0, all 7.62 |
| Octagon (`octagon`) | 8 | every 45° from 0, all 8.41 |

The heart's first facet is the notch between its two lobes. It is made of two planes, 303:1.8 and 57:1.8, and material is
kept when it is inside **either** of them. The point of the notch lies 3.3 units above the centre.
