# 3D asset list

Every model needed for a low-poly 3D version of Facetfall, with its materials and a short description.

**Style: low-poly models with pixel-art textures.** The shapes are simple 3D meshes with flat shading. The materials look
like the pixel art of the 2D game. See [Texture style](#texture-style).

**About 122 models and 49 materials.** The number stays low because gems and jewellery share meshes: 20 cuts × 20 gem
materials covers all 400 gems, and 13 castings × 6 metals covers all the metalwork.

Hex codes are mid-tones from the palettes in `art-src/`. The textures use the whole ramp around them, from dark to light.

| Part | Models |
|---|---|
| [1. Geodes and rough gems](#1-geodes-and-rough-gems-24) | 24 |
| [2. Finished cuts](#2-finished-cuts-20) | 20 |
| [3. Ore, metal and jewellery](#3-ore-metal-and-jewellery-19) | 19 |
| [4. Tools and benches](#4-tools-and-benches-31) | 31 |
| [5. Rooms and decoration](#5-rooms-and-decoration-28) | 28 |

## Materials

### Texture style

- Small tileable textures, 32×32 or 64×64 pixels (128×128 for the rock wall), with 5 to 8 tones per material.
- Hard steps between the tones, with light dithering. No smooth gradients and no blur.
- The same pixel size on every model, so nothing looks finer or coarser than the rest.
- In Unity: filter mode *Point*, compression *None*, no mipmaps.
- Light and shadow come from the 3D lights. The texture only holds the pattern.

| Material | Pixel pattern |
|---|---|
| Wood | Planks with grain, dark seams and a few knots |
| Steel | Nearly plain, with lighter edge pixels and a few scratches |
| Stone, geode shell | Soft speckles and small cracks |
| Cloth | Woven dither; stitches along the edges of the felt |
| Painted | Plain, with a lighter and a darker tone at the edges |
| Glass, Water | Two or three tones with a few highlight pixels |
| Glow, molten metal | Yellow to orange blotches that move in whole pixels |
| Metals | Three or four tones in broad bands, with small bright pixels |
| Ores | Speckled rock with clusters of vein pixels |
| Rocks | Chunky stones with dark gaps, as in the 2D mine wall |
| Bricks | Rows of bricks with dark seams and a few lighter bricks |
| Gems | The six tones of the species in hard steps, with pixel glints |

### Shared (8)

| Material | Look |
|---|---|
| Wood | Warm brown `#8c5d38`, with a light and a dark tint |
| Steel | Cool grey `#7a7a92`, slightly shiny |
| Stone | Matte grey-purple `#736a84`, dark tint `#3a3440` for clay |
| Cloth | Matte; teal `#2a8478`, dark red `#73173d` or purple `#5e2c9c` tint |
| Painted | Flat colour for small coloured parts |
| Glass | Clear, faint blue |
| Water | Blue, see-through `#1c4a6e` |
| Glow | Emissive orange-yellow `#ffb53a` for lamps, fire and molten metal |

### Metals (6)

| Metal | Colour |
|---|---|
| Iron | `#6f6769` |
| Copper | `#c8642a` |
| Cobalt | `#5f80c0` |
| Silver | `#a8a8bc` |
| Platinum | `#9bbec5` |
| Gold | `#e0a21c` |

### Ores (6)

| Ore | Rock | Vein |
|---|---|---|
| Iron | Rust brown `#673d31` | Orange `#de6a3a` |
| Copper | Olive `#535a48` | Green `#1f9a78` |
| Cobalt | Slate `#454c5f` | Blue `#3f63d6` |
| Silver | Grey `#5d5963` | White `#e6e6f0` |
| Platinum | Near black `#38383f` | Ice blue `#d3ecee` |
| Gold | Beige `#897d74` | Gold `#e0a21c` |

### Rocks (5), bricks (3) and geode shell (1)

| Material | Colour | Used in |
|---|---|---|
| Rock, hillside | Purple `#5e4c74` | First mine, market |
| Rock, ember | Orange-brown `#7a3a29` | Ember shaft |
| Rock, gallery | Blue `#36547c` | Blue gallery |
| Rock, fern | Green `#3b6541` | Fern hollow |
| Rock, star | Pale grey `#747498` | Star vault |
| Brick, purple | `#4b3c66` | Smash room, pedestal |
| Brick, tan | `#6a533b` | Polish room, mill, guild |
| Brick, red | `#985039` | Forge, furnace |
| Geode shell | Chalky grey `#7f7783` | Sealed geodes |

### Gems (20)

The gem materials are listed with their rough crystals in part 1.

## 1. Geodes and rough gems (24)

| Model | Material | Description |
|---|---|---|
| Geode shell ×4 | Geode shell | Lumpy round rock, pre-split into about 10 pieces that break off |
| Agate | Orange `#c3692e`, cream bands `#dccab4` | Sliced nodule, flat base, domed top |
| Lapis lazuli | Opaque blue `#2f47c3`, gold flecks `#f3c94b` | Blocky chunk |
| Labradorite | Grey `#526a70`, blue/teal/gold flash | Broken slab |
| Turquoise | Opaque teal `#2fb395`, dark veins `#2c2217` | Lumpy nugget |
| Citrine | Clear yellow `#e3b820` | Crystal with a point at both ends |
| Amethyst | Clear purple `#a24ad2` | Single crystal point |
| Moonstone | Milky `#c6cde2`, blue sheen `#a9ccff` | Smooth egg |
| Garnet | Dark red `#8d2425` | Round, many-faced ball |
| Topaz | Clear orange `#df8b1b` | Leaning prism, chisel tip |
| Peridot | Lime `#94b824` | Wedge |
| Opal | Milky white `#dbcedf`, rainbow patches | Smooth bean |
| Tourmaline | Pink core `#e04f91`, green rim `#1c8a58` | Bundle of three rods |
| Aquamarine | Clear light blue `#45adca` | Slanted prism, flat ends |
| Moissanite | Pale mint `#b6d6cc`, rainbow sparks | Six-sided pyramid |
| Tanzanite | Blue-violet `#6a5bdf` | Slanted blade |
| Sapphire | Clear blue `#2f6fd6` | Hexagonal barrel on its side |
| Emerald | Clear green `#22b45a` | Upright prism column |
| Ruby | Clear red `#d42a3c` | Flat three-sided tablet |
| Diamond | Near white `#e7edf7`, strong shine | Octahedron |
| Pink diamond | Pink `#ef93c1`, strong shine | Six-pointed star |

## 2. Finished cuts (20)

Each one can take any of the 20 gem materials. *Facets* is how many the player cuts in the game, not how many faces the
model needs.

| Model | Facets | Description |
|---|---|---|
| Round brilliant | 12 | Classic round, flat top, pointed base |
| Oval | 12 | Stretched round |
| Princess | 4 | Square, sharp corners |
| Cushion | 12 | Square, soft rounded corners |
| Radiant | 8 | Rectangle, clipped corners, many facets |
| Emerald cut | 8 | Rectangle, long stepped facets |
| Asscher | 8 | Square version of the emerald cut |
| Baguette | 4 | Slim, simple bar |
| Pear | 10 | Teardrop |
| Heart | 10 | Heart with a top notch |
| Cabochon | 10 | Smooth dome, no facets on the model |
| Marquise | 8 | Narrow eye shape, two points |
| Trillion | 9 | Rounded triangle |
| Rose | 12 | Flat base, faceted dome |
| Briolette | 8 | Hanging drop, faceted all round |
| Portuguese | 16 | Round with extra rows of facets |
| Old mine | 8 | Chunky, soft square |
| Square | 4 | Plain stepped square |
| Hexagon | 6 | Six sides |
| Octagon | 8 | Eight sides |

## 3. Ore, metal and jewellery (19)

| Model | Material | Gem slots | Description |
|---|---|---|---|
| Ore lump ×3 | Ore | – | Angular rock in about 10 breakable chunks; richer ore shows more vein |
| Gravel chunk | Ore | – | Small broken bit, reused many times |
| Dust pile | Ore | – | Low cone; scale it for grit, sand and dust |
| Ingot | Metal | – | Bar with sloped sides |
| Charm | Metal | – | Small star on a loop |
| Band | Metal | – | Plain ring |
| Ring | Metal | 1 | Thin ring |
| Earrings | Metal | 2 | Pair of hooks, one gem each |
| Pendant | Metal | 1 | V-shaped chain |
| Trilogy ring | Metal | 3 | Ring with its gems in a row |
| Brooch | Metal | 1 | Round disc, beaded edge |
| Chain | Metal | – | Two strands and a small loop |
| Bracelet | Metal | 3 | Closed link loop |
| Necklace | Metal | 3 | Open U-shaped chain |
| Armband | Metal | 3 | Wide cuff |
| Crown | Metal | 3 | Pointed crown with ball tips |
| Prong | Metal | – | One small claw, placed 4 times per gem |

## 4. Tools and benches (31)

### Lapidary

| Model | Material | Description |
|---|---|---|
| Pickaxe | Steel, Wood | Curved two-point head |
| Hammer | Steel, Wood | Blocky head for shells and ore |
| Pedestal | Brick, purple | Low block that holds the rock |
| Gem holder (new) | Steel, Wood | Stick that holds the gem while cutting; it floats in 2D |
| Felt pad | Cloth, teal | Round pad with stitched edge |
| Polishing cloth | Cloth, teal | Crumpled rag |
| Grit pad | Wood, Painted | Block in 3 colours: brown 400, blue 1000, grey 3000 |

### Forge

| Model | Material | Description |
|---|---|---|
| Mortar | Stone | Heavy round bowl |
| Pestle | Stone | Rod with rounded ends |
| Sieve | Wood, Steel | Hoop with mesh |
| Catch tray | Wood | Shallow oval tray under the sieve |
| Gold pan | Steel, Water | Wide shallow pan |
| Magnet | Painted red `#c8323e`, Steel | Horseshoe with bare tips |
| Flotation tank | Glass, Steel, Water | Square tank with a separate stirrer |
| Furnace | Brick (red), Stone | Arched mouth, short chimney |
| Bellows | Wood, Cloth, Steel | Needs a squeeze animation |
| Crucible | Stone, dark | Small pot, tilts to pour |
| Sand mould | Wood, Painted sand `#6e543a` | Box where the casting shape fills up |

### Upgrades

The pickaxe is listed above. The water mill is the water wheel in part 5, and the furnace lining can be a lighter inside on
the furnace.

| Model | Material | Description |
|---|---|---|
| Powder keg | Wood, Steel | Small barrel with fuse |
| Fine chisel | Steel, Wood | Slim blade and handle |
| Cutting wheel | Steel | Toothed disc |
| Polishing paste | Glass, Painted | Teal jar with lid |
| Loupe | Glass, Gold, Wood | Magnifying glass |
| Order board | Wood, Painted | Standing board with pinned notes |

### Items and signs

| Model | Material | Description |
|---|---|---|
| Coin | Gold | Thick coin with a simple stamp |
| Chest | Wood, Gold | Chest with a separate lid |
| Logbook | Painted red, Gold | Book with a gem on the cover |
| Star | Gold | Guild star; dark purple `#3a2e55` if not earned |
| Guild shield | Painted purple, Gold | Shield with a star |
| Workshop sign | Wood | Hanging plank for bench names |
| Chain and hook | Steel | Holds up the sign |

## 5. Rooms and decoration (28)

### Building kit

| Model | Material | Description |
|---|---|---|
| Brick wall tile | Brick | Walls for smash, polish, forge and guild; dark tan for the forge floor |
| Plank tile | Wood | Floors and wooden walls |
| Rock wall | Rock | Chunky mine face; one mesh, 5 colours |
| Timber beam | Wood | Mine frame, ceilings, market posts |
| Rail track | Steel, Wood | Short repeating mine rail |
| Lantern | Steel, Glow | Square hanging lamp |
| Wall torch | Wood, Steel, Glow | Small torch in a bracket |
| Shelf | Wood | Plain wall shelf |

### Cutting and polishing rooms

| Model | Material | Description |
|---|---|---|
| Workbench | Wood | Long table for cutting |
| Pendant lamp | Painted green `#246647`, Glow | Cone lamp over the bench |
| Gem display board | Wood | Framed board with 4 gems |
| Hanging file | Steel, Wood | Thin tool, used 3 times |
| Polishing wheel | Cloth (teal), Wood | Big disc on a stand |
| Crate | Wood | Stand and market box |
| Pigment jar | Glass, Painted | Small jar in 4 colours |

### Forge and mill

| Model | Material | Description |
|---|---|---|
| Anvil | Steel, Wood | Anvil on a stump |
| Ladle | Steel | Long spoon, used 3 times |
| Water wheel | Wood, Steel | Big spoked wheel, turns |
| Sack | Cloth, beige | Tied bag |

### Market, guild and collection

| Model | Material | Description |
|---|---|---|
| Market awning | Cloth, red `#c8323e` and cream `#e6d2a8` | Striped, scalloped edge |
| Market lantern | Painted red, Glow | Small round lantern |
| Guild banner | Cloth, Gold | Swallowtail banner with a gem |
| Gem cabinet | Wood | Open cabinet, 3 shelves |
| Carpet | Cloth (red), Gold | Long runner with gold edge |
| Curtain | Cloth, dark red | Tied-back side curtain |
| Curtain top | Cloth, Gold | Draped strip with gold trim |
| Wall panel | Wood, dark red | Collection room wall |
| Display counter | Wood, Gold | Counter with gold edge |

## What does not need a model

- **Effects:** flames, sparks, dust, bubbles, froth and the molten pour work better as particles.
- **UI:** the timing bars, buttons and menus can stay 2D.
- **Characters:** clients are only names and quotes in the game, so people are optional.

## Watch out for

- **Sizes:** every rough must fit inside every shell, and every cut inside every rough. Model them all around the same
  centre and scale.
- **Cutting:** missed facets leave a visible flaw, so slice the rough with planes in code, then swap to the finished cut.
- **Flush settings:** the metal rim follows each gem's outline, flaws included. Generate it in code, or it takes about 20
  extra models.
- **Patterned gems:** agate, lapis, turquoise, opal, labradorite, moonstone and tourmaline need a pattern that works on all
  20 cuts. A position-based shader avoids unwrapping each one. Snap it to the pixel grid, so that it matches the textures.

## Where to start

One full loop: rock wall, pickaxe, one shell, hammer, pedestal, the ruby rough, the round cut, felt pad and cloth. That
tests the look before the rest is built.
