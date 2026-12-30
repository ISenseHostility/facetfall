# Prompt: a low-poly 3D interface for the 3D version

This file is a prompt for an AI coding agent that controls the Unity Editor through MCP. The interface of the 3D version still
looks like the flat pixel art of the browser game. This prompt turns it into **real low-poly objects with pixel textures**: a
timber beam as top bar, a signboard on chains, boards, brass buttons you can push in.

| A bench | A list on a phone | The main menu |
|---|---|---|
| ![Bench](unity-ui-3d/bench.png) | ![Market](unity-ui-3d/market-portrait.png) | ![Menu](unity-ui-3d/main-menu.png) |

These pictures are a mock-up, made with the measurements and the method below. The background is the old 2D one, and the small
models are stand-ins: the game has better ones.

**When:** after the last phase of [`unity-features-prompt.md`](unity-features-prompt.md). Best **before**
[`unity-full-game-prompt.md`](unity-full-game-prompt.md), so that the screens of that prompt are made in the new style at once. The
other way round works too.

## How to use it

You need the Unity project open in the Editor, a connected Unity MCP server, and this repository on the same computer. Commit or
copy the Unity project first. Then fill in the paths and send this:

```text
Read <path to facetfall>/docs/unity-ui-3d-prompt.md from "The prompt" down, and look at the pictures in
<path to facetfall>/docs/unity-ui-3d/. Carry it out in the Unity project that is open in the Editor.

REPO = <path to facetfall>
UNITY_PROJECT = <path to the Unity project>
```

To go on in a new session:

```text
Read Docs/PROGRESS.md in this Unity project, then <path to facetfall>/docs/unity-ui-3d-prompt.md from "The prompt" down.
Go on with the first phase that is not finished.
```

---

# The prompt

You are a senior Unity developer and technical artist. The open Unity project holds a working low-poly 3D version of
**Facetfall**, a gem workshop game. Its rooms and gems are 3D, but its interface is flat. Make the interface out of low-poly
models with pixel textures, in the same style as the rooms. **Change how it looks, not what it does.**

## 1. Sources, and which one wins

| Source | Use it for |
|---|---|
| This prompt and `REPO/docs/unity-ui-3d/*.png` | How the interface looks and how it is built |
| The Unity project and its `Docs/PROGRESS.md` | What is there now, and the names it uses |
| `REPO/docs/unity-prompt.md` | Unity MCP (section 2), the rules for pixel textures (7), the texts and functions of the interface (8) |
| `REPO/art-src/ui4.py`, `signs.py`, `scenes.py` | The colours of every part: frames, buttons, wood, iron |

Do not change anything in `REPO`. Names here are suggestions: if the project has its own, use those.

**These lines of the older prompts no longer hold:**

- "The frames, buttons and bars from `ui_*.png` as 9-slice images." They become models.
- "Icons are photos of the prefabs", for everything the player sees large enough. Those become the models themselves.
- In the asset list: "UI: the timing bars, buttons and menus can stay 2D."

**These still hold:**

- Every text, number, button, shortcut and rule of the interface. Nothing moves to another screen and no step is added.
- ✓ ≈ ✕ and other signs next to colours, never colour alone. The step you see on the timing bar is the step that is judged.
- Touch targets of at least 44 points, a visible focus, text up to 150%, *Reduced motion*, landscape and portrait.
- The scores, prices and times of the game. No old rule test may change.

## 2. The one trick that makes it work

**The front of every object is parallel to the screen.** In perspective such a face stays an exact rectangle, so text and touch
areas fit on it to the pixel. The *sides* do show, because the eye is in the middle of the screen: you see the underside of the top
bar, the top of the bottom bar and the inner side of a panel at the edge. That, with chamfered edges, chains and shadows, makes
it 3D. **Never tilt a board**, also not with the mouse or the phone: the text would no longer fit and would get blurred.

Small models *on* a board (pickaxe, coin, gem) may turn freely. They have no text on them.

**The maths.** Work in screen pixels, with the origin in the middle. The camera has a field of view of 50° (vertical) and stands at
`D = (H / 2) / tan(25°)` from the plane z = 0, with z towards the player. To make a front face at height `z` cover a rectangle on
screen, multiply its position and size by `(D − z) / D`.

A face that moves from `z0` to `z1` (a button going in) shifts and shrinks a little on screen. Move its text along with
`p' = middle + (p − middle) × (D − z0) / (D − z1)`.

A board that sways turns only around the z axis, round the point it hangs from. Text and model then turn by the same angle and stay
together. In the mock-up the fronts were on their rectangles to within a millionth of a pixel, also at 3° of sway. Make that a
test: under half a pixel at five screen sizes.

## 3. How to build it

**UI Toolkit keeps doing the layout, the text, the scrolling, the input and the focus.** All screens and their tests stay. Only
the painted backgrounds go; meshes come in their place.

1. An element that is a solid thing gets a class, such as `solid-gold` or `solid-panel`, and no background or border of its own.
2. A `SolidBinder` follows those elements. When one is shown, moved, resized or changes class, it takes a mesh from a pool and
   builds it on the element's rectangle, with the measurements of section 4. Use the rectangle **without** sway: `worldBound` is
   the box around a turned element and would be too large.
3. The meshes live on a layer of their own, far away from the rooms. A camera draws them into a **transparent render texture of
   the full screen size**. That texture is the first child of the UI document, so it lies behind the text and in front of the room.

```text
room camera → screen
interface camera → texture → [ UI document "base":    texture, then text ]
window camera    → texture → [ UI document "window":  dark veil, texture, then text ]   only while a window is open
                             [ UI document "message": the same, for messages, tips and the tutorial ]
```

*Why this way:* it works in every Unity 6, the text stays razor sharp, input needs no new code, and the render scale and
post-processing of the room do not touch the interface. A second camera in a stack would share both. World-space UI Toolkit (from
6.2) is not needed, and Unity's manual does not say how it is hidden by meshes.

- **Three layers at most.** A window always covers what is under it, text included. Free the texture of a layer that is empty.
- **Draw a layer again only when something in it changed.** A screen at rest costs nothing then.
- **Text and board move in the same frame.** Update the meshes after UI Toolkit has done its layout and before the cameras draw.
  Check it by scrolling a long list quickly and comparing one frame.
- **Lists:** the material has a clip rectangle in screen pixels, so that rows end neatly at the edge of the list. Rows out of view
  have no meshes.
- **Edges:** 4× MSAA in the texture, no other smoothing. The texture is sRGB, so that colours stay exact. Look at the edges
  against a light background: a dark rim is fine as long as it is thinner than a pixel; otherwise divide colour by alpha in one
  extra pass.

**The material** `Facetfall/Interface` (HLSL for URP) has no real lights, so the interface looks the same in all rooms:

```text
colour = texture × (1 + 0.45 × n.y − 0.2 × n.x)      in linear colour; n = normal of the face, on screen
```

So a front keeps **exactly** the colour of its texture, a top edge is 1.45 times as bright, an underside 0.55, a left side 1.2 and a
right side 0.8. Test it: the middle of a gold button is `#f2c14e` on screen. Gems keep their own gem shader.

**Shadows** are one extra pass: the same mesh pressed flat onto the board it stands on, moved by (0.35, −0.7) per unit of height,
dark `#05030a` at 50%, clipped to that board, and with a stencil so that overlaps do not get darker. No shadow maps. Leave this
pass out at quality *Low*.

**Limits:** 12,000 triangles for the interface with shadows, 60 draw calls (combine what stands still on one board), and 2 ms on
the mid-range phone of the first prompt. The bench in the picture has about 5,500 triangles.

## 4. The kit

Measurements are in **tp**, *texture pixels*: one tp is one pixel of the pixel textures. It is a whole number of screen pixels and
the same everywhere on screen: 4 units of the UI panel in landscape and 3 on a phone in portrait, rounded to whole screen pixels.
*Front* is the height of the front face above the plane of the layer, *depth* is how thick it is.

| Class | What it is | Front | Depth | Details |
|---|---|---|---|---|
| `beam` | Dark timber beam, full width | 0 | 16 | Planks of 8 tp, an iron bolt every 44 tp above and below, never under a button |
| `sign` | Lighter wood, two planks | 2 | 5 | Hangs on two chains of real links, 9 tp from its ends, with an iron plate and a bolt |
| `panel` | Slab of dark slate in a purple painted frame | 0, frame 2 | 4, frame 6 | Frame 2.5 wide, a gold bolt on each corner |
| `gold` | Brass block, the main button | 3 | 3 | Chamfer 0.9. Pressed: front at 1 |
| `dark` | Purple painted wood, other buttons | 3 | 3 | The same |
| `off` | A button that cannot be used | 0.6 | 0.6 | Nearly sunk into the board, dull, no shadow |
| `active` | The chosen tab or bench | 0.3, frame 1.6 | – | A purple plate in a gold frame 1.4 wide |
| `slot` | A tray for one gem or piece | 0.2, frame 1.5 | – | Frame 1.2 wide; gold when chosen |
| `groove` | A bar: score, stars, progress | 0.2, frame 1.2 | – | The filling is a row of small blocks, front 1.5 |
| `tile` | Facet marks, grades | 1.5 | 1.5 | Empty: only a thin frame |
| `ledge` | The line between two rows | 1.6 | 1.6 | 2 tp high, purple |
| `tag` | The number of things waiting | 5 | 1.4 | A small gold plate with dark figures |
| `channel` | The timing bar | −1, blocks 1.5 | 5 | An iron trough with 30 blocks |
| `marker` | The marker of the timing bar | 4 | 3 | A white steel pin with a head above and below |

**The timing bar** stays the clearest thing on screen: large, still, and in front of everything else in its layer. Under the green
blocks lies a white rail, under the orange ones a row of small studs, so it can be read without colour. The cold side of the
furnace is blue. Nothing of it sways, shines or throws a shadow on the steps.

**Textures** follow section 7 of the first prompt: 32×32, 5 tones per material, point filter, nothing stretched, one pixel size.

- Grain runs along the length of a plank, a frame or a beam.
- **Behind text it is calm.** On gold, slate and purple use only tones close to the main colour. Dark text on gold uses
  `#f2c14e`, `#f6cb62` and `#ebb643`; light text on slate uses `#1b1425`, `#211a2e` and `#15101d`; on purple, light and gold text use
  `#43355f`, `#4a3b68` and `#56467a`.
- **Text on wood always has the dark outline** of the 2D game: without it the light grain is only 2.5 to 1 against the text. All
  other text has at least 4.5 to 1 against *every* tone behind it. Make that a test of the ramps.

**Models:** use the game's own prefabs. Mine: pickaxe. Lapidary: a cut gem. Forge: anvil. Market: coin. Guild: shield. Collection:
chest. Logbook: book. On the signs: hammer, cutting wheel, polishing pad, mortar, sieve, magnet, furnace, mould, ring. In slots, rows
and the cut picker: the real gem in its real cut, flaws included. Give each a fixed angle at which its outline is clear. New are only
the kit above, the chain, the knob, the lever and the letters of the logo.

## 5. Every part of the interface

| Now | Becomes |
|---|---|
| Top bar | A **beam** across the screen, with the six models on it and their names. You see its underside. |
| Tab bar on a phone | A second beam at the bottom, of which you see the top. Models only. |
| Number on a tab or bench | A **tag** that hops when the number goes up |
| Coins | The coin model with the number. It spins once when money comes in. |
| ≡ button | A purple block with three raised bars |
| Bench list of Lapidary and Forge | The **signboard** on chains under the beam |
| Goal line | A narrow plank under the beam on two short hooks, on the left, or under the title in portrait |
| Panels of a bench | **Panel** boards, with grooves, tiles and buttons on them |
| Facet marks | Tiles that turn over once, from empty to ✓, ≈ or ✕ |
| Messages | A small plank that drops from the beam on two short chains, and goes up again |
| Tips and tutorial | A slate with a brass pin. The ring around the thing to touch is four gold corners. |
| Rows of Market and Guild | A tray with the model, the texts, a button, and a **ledge** under it |
| Tabs inside a board | Flat names; the chosen one is an **active** plate |
| Collection | A cabinet with trays; the detail board has a large tray in which the piece turns slowly |
| Logbook | An open book: red cover with gold corners round a dark page, a tray per cut, and a page that turns |
| Cut picker | A display case with 20 trays. The one a client wants has a gold tag. |
| Results, promotion, *Are you sure?* | A panel that is let down on two chains from above the screen |
| Settings | A panel. Sliders: a brass knob in a groove. Switches: a small lever, up is on, with *On* or *Off* beside it. |
| Scroll bar | A thin groove with a brass knob |
| Main menu | The logo in thick letters, and the buttons as planks hanging under each other on chains |
| Slot screen | Three signs side by side, or under each other in portrait. An empty slot is a bare plank with a **+**. |
| Gem of the day, royal commission | The same panels; the royal card is red with gold and has a small crown on top |
| Full game and looks screen, if they are there | The same panels, trays and buttons |

**The logo:** take the pixels of the word FACETFALL in the font Silkscreen at 8 px, and make a gold block of each pixel, with a
purple layer behind it that sticks out by 1 tp. Combine it into one mesh.

**The looks** (winter, royal, golden tools) also have a table for the interface: other textures for beam, sign and frame. Gold
buttons, the timing bar, tags and everything behind text stay the same.

## 6. Movement

It has to feel like wood and brass, but never make anyone wait. **Input counts from the first moment**, also while a board is still
moving, and every touch area is already in its final place.

| What | How |
|---|---|
| Press a button | Front from 3 to 1 tp in 0.05 s, back in 0.1 s, with the text; dust or a spark only on the main button |
| Mouse over | 0.5 tp up and a little lighter |
| Go to another bench | The sign sways: 3°, 1.5°, 0.5°, done in 0.6 s. The chosen model hops. |
| Come into a workshop | The sign is let down on its chains in 0.35 s, with a small sway |
| Open a window | The panel comes down in 0.3 s, and goes up in 0.2 s |
| A number goes up | The tag hops; the coins count up as they do now |
| At rest | Nothing moves, except the model on the chosen tab, which turns slowly once every 8 seconds |

Sounds: wood on wood for boards, a light click for brass, a rattle for the chain, made in code like the other sounds, in the group
*Interface*, and soft. With **Reduced motion** boards appear at once, nothing sways or turns, and a pressed button still goes in.

## 7. Phases

In this order. A phase is finished when everything under *Done when* is true and you have checked it yourself. Then update
`Docs/PROGRESS.md`, commit if the project is a git repository (do not push), and go on.

**Phase 0 – Look around.** Read `Docs/PROGRESS.md`. If a phase of `unity-features-prompt.md` is not finished, stop and tell me. Run
all tests. Take a screenshot of **every** screen and window at 1920×1080 and 1080×1920, as the "before". List every background,
border and icon in the UXML and USS, with the part of section 4 or 5 it becomes.
*Done when:* the tests are green, and nothing on that list is without a place.

**Phase 1 – The kit, on one bench.** The binder, the layer *base*, the material with its shadows, and all parts for the Cut bench:
beam, sign, panels, facet tiles, score bar, timing bar, button. Also one window, the cut picker, for the layer *window*.
*Done when:* the test of section 2 is green at 1920×1080, 1280×800, 2400×1080, 1080×1920 and 720×1280; the colour test is green; the
window covers the text under it; the sign sways with its text; a press lands on the same button as before at every size; and
the limits of section 3 hold in the profiler.
**Stop here.** Show me the Cut bench and the cut picker beside the "before" pictures, in landscape and in portrait, and ask whether
the look is right. Everything after this copies it.

**Phase 2 – All benches.** The Mine, Lapidary and Forge, with messages, tips and results.
*Done when:* a gem and a ring can be made from start to finish, and each bench has been compared with its "before" for missing texts.

**Phase 3 – The large boards.** Market, Guild, Collection, logbook and their windows, with scrolling.
*Done when:* a full collection, a full market and the longest order texts have been scrolled at both sizes, with no text or model past
the edge of its list.

**Phase 4 – Everything around it.** Main menu with the logo, slots, settings, tutorial, gem of the day, royal commission, looks, and
the full game screens if they are there.
*Done when:* no flat background of the old interface is left. Remove the copies of `ui_*.png` that nothing uses any more from
the Unity project.

**Phase 5 – Movement and sound.** Section 6.
*Done when:* a test shows that the first press after opening a window or changing bench counts at once, and *Reduced motion* has been
checked on every screen.

**Phase 6 – Final check.** All tests, and a play-through with only the keyboard and one with only touch. Every screen in both
sizes at 100% and 150% text, and in grey, to check that nothing depends on colour. Frame time and memory on the heaviest screen
beside those from before this work. Builds for Android and for a computer.
*Done when:* all of that is good, and `Docs/UI-KIT.md` explains in one page how to make a new screen with the kit.

## 8. How to report

- After each phase: what works now, screenshots beside the "before", test results with numbers, and what is still open. Keep it short.
- Say plainly what was not checked. How it feels under a finger and how warm a phone gets, only I can check.
- **Readable wins over pretty.** If a part gets harder to read or to hit than before, make it plainer and tell me.
- If an old test fails, fix the code. Change a test only where it looks for a background that is now a mesh, and name it.
- If you are stuck on the same problem after three real attempts, write down what you tried and ask me.

Begin with phase 0.
