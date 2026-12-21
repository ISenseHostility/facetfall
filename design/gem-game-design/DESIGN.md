# Gem game — design handoff

A browser game in the spirit of Abyssal Lapidary. All art is pixel art. The UI is minimal and works on desktop and mobile.
`reference/` has a screenshot of every screen (desktop 1280×800, mobile 390×844). They were rendered with a fallback font, so use the real fonts listed below.

## Game loop (6 views)

| View | What the player does | Key UI |
|---|---|---|
| **Mine** | Tap the rock wall to dig. Each hit can drop a geode. | Wall face (`wallface.png`), pickaxe hit + "+1 GEODE" pop, depth bar, "found" tray, button to Smash |
| **Smash** | Tap a geode on the pedestal. It takes N hits (5 in the mock) to crack it open and reveal a rough gem. | `geode_crack.png` on `pedestal.png`, hammer, crack-progress pips, queue + "last find" (`geode_open.png`) |
| **Cut** | Timing minigame. A marker sweeps across a red bar with a small green zone. Tap while the marker is in green to cut a facet (8 facets per gem). | Rough gem with dashed cut line, the bar (`ui_seg_red` / `ui_seg_green` / `ui_marker`), facet pips, quality % |
| **Polish** | Hold and drag in circles over the cut gem (desktop) or rub in circles (mobile). Dull patches clear and shine rises to 100%. | `gem_dull.png` on `felt.png`, cloth cursor, teal circular trail, shine bar, value preview |
| **Market** | Buy and sell gems, metals and findings. Prices drift over time. | Filter chips (All/Gems/Metals/Findings), table of item, owned, sell price + trend, buy price, Sell/Buy |
| **Collection** | Showcase of items the player made and kept. Select one to see its details or sell it. | 12 slots (4×3), detail panel (sprite ×6, cut %, shine %, metal, value) |

Nav: desktop uses icon + label tabs in the top bar. Mobile shows the view name at top and an icon-only tab bar at the bottom. The coin balance is always in the top bar.

## Pixel scale rules (important)

- **Backgrounds and UI chrome: 4 css px per art pixel.** Desktop stage art is 320×178, drawn at 1280×712 below an 88px header. Mobile stage art is 98×174, drawn at 392×696 (2px cropped), between a 64px header and an 84px tab bar.
- **Hero sprites are 32×32 art, drawn at 8×** (256px): `geode_crack`, `rough_emerald`, `gem_dull`.
- **Item sprites are 32×32**, drawn at 2× in lists (64px), 3× in desktop collection slots (96px) and 6× in the desktop detail view (192px).
- **Tools are 32×32:** pick and hammer at 4× (128px), cloth at 3×.
- **Nav icons are 16×16 at 3×** (48px). Coins are 8×8 at 2–3×.
- Always use integer scaling and `image-rendering: pixelated`. On canvas, set `imageSmoothingEnabled = false`.

## 9-slice UI pieces (CSS `border-image` or canvas 9-slice)

| File | Art size | Slice | Drawn border |
|---|---|---|---|
| `ui_panel.png` | 16×16 | 5 | 20px |
| `ui_slot*.png` | 8×8 | 2 | 8px |
| `ui_btn_gold/dark/off.png` | 8×8 | 3 | 12px |
| `ui_tab.png` (active tab/chip) | 8×8 | 2 | 8px |
| `ui_bar.png` (bar frame) | 8×8 | 2 | 8px |

Repeating tiles:
- `ui_fill_*` (4×3 → 16×12 px)
- `ui_seg_red/green` (8×10 → 32×40)
- `ui_hdr` (32×22 → 128×88)
- `ui_hdr_m` (32×16 → 128×64)
- `ui_nav_m` (32×21 → 128×84)

`ui_marker.png` is 5×18, drawn at 20×72.

## Style

- **Fonts:** Silkscreen for labels and buttons (16px, uppercase); Pixelify Sans for names and numbers. Both are on Google Fonts.
- **Text over scenes:** use a 2px dark pixel outline (`#07050c`) on all four sides.
- **Colours:**
  - Base dark: `#07050c`
  - Panel: `#17111f`
  - Text: `#ede6f5`
  - Muted: `#a99cc4`
  - Gold: `#f2c14e`
  - Good: `#7ee08a`
  - Bad: `#ff8a90`
- **Gem palettes** (6 tones each) are in `art-src/items.py` → `GEMS`.
- **Motion:** the cut marker moves in steps (`steps(30)`), not smoothly. Respect `prefers-reduced-motion`.

## Assets

`assets/` holds every PNG at native art size. The names say what each one is:
- `bg_*`: desktop scenes
- `bgm_*`: mobile scenes
- `gem_*`, `ingot_*`, jewellery (`ring`, `pendant`, `brooch`, `earrings`)
- `geode*`
- `i_*`: nav icons

`art-src/` holds the Python generators (numpy + Pillow) that drew everything:
- `gen32.py`: sprites
- `scenes4.py`: scenes and props
- `ui4.py`: UI pieces

Run them from that folder to regenerate or tweak the art. They write to the hard-coded folder `/home/claude/gem/art32`, so first change the output path (`O`) near the top of `gen32.py`, `scenes4.py` and `ui4.py`.

## Placeholder data

The coin balance, prices, trends, depth and stats in the mocks are placeholders. Tune them in the game's own data.
