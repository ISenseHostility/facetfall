# Prompt: menus, saves, daily gem and more for the 3D version

This file is a prompt for an AI coding agent that controls the Unity Editor through MCP. It adds twelve things to the
**existing** 3D version of Facetfall, the one built with [`unity-prompt.md`](unity-prompt.md):

| Asked for | Section |
|---|---|
| Multiple saves | [4](#4-saves-three-workshops) |
| Main menu | [5](#5-main-menu) |
| Settings (audio, video and more) | [6](#6-settings) |
| Bigger hauls | [7](#7-bigger-hauls) |
| Perfect streaks | [8](#8-perfect-streaks) |
| Logbook rewards | [9](#9-logbook-rewards) |
| Always show the next goal | [10](#10-next-goal) |
| An apprentice | [11](#11-the-apprentice) |
| Royal commissions | [12](#12-royal-commissions) |
| Guided tutorial | [13](#13-guided-tutorial) |
| Gem of the day | [14](#14-gem-of-the-day) |
| Online leaderboard, one for all platforms | [15](#15-leaderboards) |

## How to use it

You need the Unity project with the 3D version, open in the Editor, a connected Unity MCP server, and this repository on the
same computer. Commit or copy the Unity project first. Then fill in the paths and send this:

```text
Read <path to facetfall>/docs/unity-features-prompt.md from "The prompt" down.
Carry it out in the Unity project that is open in the Editor. The 3D version of the game is already in it.

REPO = <path to facetfall>
UNITY_PROJECT = <path to the Unity project>
```

It takes more than one session. To go on in a new one:

```text
Read Docs/PROGRESS.md in this Unity project, then <path to facetfall>/docs/unity-features-prompt.md from "The prompt" down.
Go on with the first phase that is not finished.
```

---

# The prompt

You are a senior Unity developer. The open Unity project holds a working low-poly 3D version of **Facetfall**, a gem workshop
game. Add the features below to it, using the Unity MCP tools. Do not rebuild what is there, and do not change how it plays
except where this prompt says so.

## 1. Sources, and which one wins

| Source | Use it for |
|---|---|
| This prompt | **The new features.** They do not exist in the 2D game, so there is no code to copy. |
| The Unity project and its `Docs/PROGRESS.md` | What is there now, the names it uses, and the choices made |
| `REPO/docs/unity-prompt.md` | Working with Unity MCP (section 2), the look (7), the interface (8), the shop (10), reporting (12). All of that still holds, except what section 3 below changes. |
| `REPO/src/core/`, `REPO/tests/` | The existing rules. File names in this prompt, such as `guild.ts`, point here. |

Do not change anything in `REPO`. Class and file names in this prompt are suggestions: if the project has its own names, use
those.

## 2. How to work

- Write C#, UXML and USS as files on disk, refresh, wait until compiling is done, and read the console before you go on.
- **Rules go in `Core`**, without Unity types, with an injected clock and seeded random numbers, and with tests. Views only show
  them. All new numbers go in `Balance`.
- Content comes from the editor builders, so that it can be built again. Never edit scenes, prefabs or assets as text.
- After every visual change, take a screenshot in landscape and in portrait and look at it.
- Do not use paid services or the Asset Store; Unity Leaderboards (section 15) is the one service that comes in. Do not make
  accounts, publish anything or spend money.
- If something is open, choose the simplest option, write it in `Docs/PROGRESS.md` and go on. Ask me only when a wrong guess
  would cost a lot of work.

## 3. What changes, and what must stay the same

**These lines of the first prompt no longer hold:** "out of scope: online features" (a leaderboard comes in, still without a
server of our own), and one save file (there are three now).

**These still hold, and the new features must not break them:**

- Speed sets potential, care preserves it. **Nothing ever adds points to a gem.** No reward, streak or rank does.
- The worked example still gives the same result: 63 live taps → 90, then 85, 77 and 71, and a ruby that sells for 1245.
- The shop sells looks only. Titles, trophies and decorations are **earned and never sold**. Nothing in the shop helps on a
  leaderboard.
- No ads, no red dots for the shop, no countdowns, no "come back or lose it".
- Old saves load, with everything in them.
- The effects never delay the player: the times in `balance.ts` stay as they are.

**New random draws come after the old ones.** When a new feature does nothing, for example a haul of one geode, the same seed
must give the same game as before.

## 4. Saves: three workshops

Three slots, each with its own coins, rank, logbook and everything else.

| File in `Application.persistentDataPath` | Holds | Goes to Steam Cloud |
|---|---|---|
| `facetfall.slot1.json` to `slot3.json` | One workshop each | Yes |
| `facetfall.profile.json` | What belongs to the player: the last slot played, results of the gem of the day, scores that still have to be sent | Yes |
| `facetfall.settings.json` | Settings of this device (section 6) | No |

The shop keeps its own file, as it is now.

**New in a slot:** `name`, `playMs`, `savedAt`, `streak`, `tutorial`, `pinnedGoal`, `title`, `decor`, `court`, `helper`. Raise
the version of the save by one and add a step to the migration that fills these in.

- **The old save becomes slot 1.** Copy `facetfall.save.json` to slot 1, read it back, and only then rename the old file to
  `facetfall.save.old.json`. Never delete it. Sound and other settings in it move to the settings file.
- All that the first prompt says about saving holds for every slot: a temporary file first, a damaged item costs only that
  item, and a file that cannot be read is kept as a copy. **One damaged slot never touches another.**
- **Changing slots:** save, throw away the whole `Game` object with its views, and load the other. Nothing of the first slot may
  be left on a bench or in a list.
- **The slot screen** shows a card per slot: name, rank, title, coins, `n of 400` logbook, play time and when it was last
  played. Read these from the file without starting the game or changing the file.
- An empty card says *New workshop*. A name is 1 to 20 characters, *Workshop 1* if the player types nothing.
- **Delete** asks for confirmation with the name of the workshop, and puts the focus on *Cancel*. It replaces *Reset save*.

## 5. Main menu

The game starts here. It is not a flat screen but a tenth view of the 3D world: the cutting room at night, lit only by the
green lamp, with a large finished gem turning slowly in the gem holder. Use the best gem of the last slot, or a round ruby.
No new models are needed.

- **The logo:** *FACETFALL* in the pixel font, large, in the gold and purple of the interface.
- **Buttons**, in this order:

| Button | What it does |
|---|---|
| Continue | Opens the last slot. Name and rank are under it. Hidden on a first start. |
| Workshops | The slot screen. On a first start it is called *New workshop*, is the main button, and starts slot 1 with the tutorial. |
| Gem of the day | Section 14. Says *Not played yet* or shows today's result. |
| Leaderboards | Section 15 |
| Settings | Section 6 |
| Shop | Only if the project has the shop |
| Credits | The game, the fonts and their licence, the packages used |
| Quit | Only on a computer |

- The first frame that reacts to input comes within 3 seconds on a phone. Load rooms after that.
- **In the game**, the ≡ menu gets *Resume*, *Settings*, *Leaderboards*, *Main menu*, and keeps the shop button. *Main menu*
  saves first and needs no confirmation.
- Escape on a computer and Back on Android close the top window; with nothing open they open the ≡ menu. In the main menu Back
  leaves the app.
- Everything can be reached with mouse, touch and keyboard (arrows, Enter, Escape), with a visible focus.

## 6. Settings

One screen with four tabs, the same from the main menu and in the game. **Every change works at once** and is saved to the
settings file. Each tab has *Back to default*. Show only what works on this device.

| Tab | Setting | Values, default in bold |
|---|---|---|
| Audio | Main volume | 0–100, **80** |
| | Effects: tools, gems, coins | 0–100, **100** |
| | Interface: buttons and messages | 0–100, **70** |
| | Mute when the game is in the background | **On**, off |
| Video, computer only | Display | **Full screen window**, window |
| | Resolution, for a window | What the screen offers, **the largest that fits** |
| | V-sync | **On**, off |
| | Frame limit, when V-sync is off | 30, **60**, 120, none |
| Video, everywhere | Quality | Low, **Medium on phones, High on computers**, or Custom |
| | Shadows | Off, low, high |
| | Bloom | On, off |
| | Render scale | 70, 85, 100% |
| | Edge smoothing (MSAA) | Off, 2×, 4× |
| | Frame rate, phones only | 30, **60** |
| Game | Show the next goal | **On**, off |
| | Vibration, phones only | **On**, off |
| | Online boards, and what goes with it (section 15) | On, **off until the player says yes** |
| | Play the tutorial again, Show tips again | Buttons |
| Accessibility | Reduced motion | **As the system says where Unity can tell, else off** |
| | Text size | **100**, 125, 150% |

- *Quality* sets the four lines under it. Changing one of those makes it *Custom*.
- After a new resolution or display mode ask *Keep this?* and go back by yourself after 15 seconds.
- Never offer TAA or FXAA: they blur the pixel textures. At a render scale under 100%, check that the interface stays sharp.
- **Volume in code:** Unity has no public way to create an Audio Mixer from a script. Send every sound through one class that
  multiplies its own volume with that of its group and the main volume. Sliders play a short sound when they are let go.
- There is no music slider, because there is no music. Do not add music now.
- At 150% text no text may be cut off, also on a phone of 360×640 points.

## 7. Bigger hauls

A really good dig gives two or three geodes, so there is less tapping per gem.

| The dig | Geodes |
|---|---|
| Ceiling under 95 | 1 |
| Ceiling 95 or more | 2 |
| 20% more live taps than a full meter: `live × 5 ≥ full × 6` | 3 |

| Pickaxe | Taps for a full meter | 2 geodes from | 3 geodes from |
|---|---|---|---|
| None | 70 | 67 | 84 |
| Level 1 | 64 | 61 | 77 |
| Level 2 | 58 | 55 | 70 |
| Level 3 | 50 | 48 | 60 |

- Every geode of a haul has the ceiling of the dig. The species of each is drawn on its own.
- Blasting powder still gives its chance of **one more on top**, so four is the most. Draw its chance after the haul.
- However many come up, it is one dig: new clients come in once.
- `Extract` returns a list of stones instead of `stone` and `second`.
- **The meter runs on to 120%**, with a mark for two and one for three geodes, each with its number. Reaching a mark gives a
  sound and a flash.
- The geodes drop out of the wall one after the other, 0.15 s apart, each a little higher in tone.
- Ported tests that tap 67 times or more now get two geodes. Change only what they count, and say which ones you changed.

*Why these numbers:* a simple bot with an average of 60 taps needed about 111 digs instead of 164 to reach the top rank, and got
2.6 geodes per dig instead of 1.3.

## 8. Perfect streaks

Sound and sparkle build up with every perfect facet in a row. **It changes no score, price or chance.**

- A perfect facet adds one. An okay or a rough facet ends the streak. It goes on from one gem to the next and is saved, with
  the best streak ever. Only the cutting bench counts.
- **Sound:** the *green* sound of `sound.ts` goes up the major scale. For streak 1 to 8, multiply its frequencies by
  `2^(n/12)` with n = 0, 2, 4, 5, 7, 9, 11, 12. From 8 on it stays at the top and gets a soft second voice a fifth higher.

| Streak | On screen |
|---|---|
| 1–2 | As it is now |
| 3–5 | `×3` next to the bar, twice the sparks |
| 6–9 | The edges of the gem glow for a moment |
| 10–15 | The lamp over the bench flares, sparks fall on the table |
| 16 and up | The gem lights the whole room for half a second |

- The number stands beside the timing bar and never over it. Nothing moves the bar, the marker or the camera, and nothing
  makes the next facet start later.
- **When it ends**, the number just fades. No sad sound, no message. A new best shows *Best streak: 23* once, after the gem.
- With reduced motion: only the sound and the number.

## 9. Logbook rewards

A page is one species: 20 cuts. A page gives something three times:

| Cuts on the page | Reward |
|---|---|
| 5 | A **title** |
| 10 | A **decoration** for the collection room |
| 20, the finished page | The **trophy** |

*Why three steps:* even a bot that always cuts what is missing needs about 150 geodes to finish its first page. The first title
comes after 25 to 30.

**Rewards follow from the logbook.** Work them out with a function `Rewards.Of(logbook)` and do not save what was earned. An old
save then has everything it deserves at once. Save only what the player chose to show.

**Titles.** The player picks one in the logbook. It stands under the rank in the guild and on the card of the slot.

| Species | Title | Species | Title |
|---|---|---|---|
| Agate | Pebble collector | Amethyst | Violet hand |
| Citrine | Seller of sunlight | Peridot | Cutter of spring |
| Garnet | Keeper of embers | Tourmaline | Of two colours |
| Topaz | Golden hand | Tanzanite | Watcher at dusk |
| Ruby | Heart of fire | Emerald | Gardener of stone |
| Lapis lazuli | Painter of night | Moonstone | Moon walker |
| Labradorite | Friend of the northern lights | Opal | Catcher of rainbows |
| Turquoise | Merchant of the sky | Moissanite | Finder of stars |
| Aquamarine | Voice of the sea | Diamond | The unbreakable |
| Sapphire | Keeper of the deep | Pink diamond | One in five hundred |

**Decorations.** Each of the four colours in `shafts.ts` has five species. From cheapest to dearest (`SPECIES_IN`) they give a
**carpet, vase, lamp, banner and wall clock** in that colour. That is five models in four colours: use the carpet, lantern and
banner that are there, and make only the vase and the clock. The collection room has one fixed place for each kind. Tap the
place to choose a colour or leave it empty. There is no free placing.

**Trophies.** A wall of 20 niches in the collection room, one per species: a large gem of that species, in the cut the player
did best, on a small gold pedestal. Niches that are not earned show a dark shape and `7 of 20`. All 400 cuts give the title
*The complete jeweller* and a gold frame around the wall.

When a reward is earned, the finish panel of the gem shows it, with a button to go and look. The page in the logbook shows all
three rewards from the start, and how many cuts are still to go.

## 10. Next goal

The player always sees what to work towards, and after every gem what is close. Put this in `Core`: `Goals.All(state)`,
`Goals.Next(state)` and `Goals.AfterGem(state, stone)`. Each goal has a kind, `have`, `need`, and a bench or room to go to.

| Kind | When | Text |
|---|---|---|
| `present` | The masterpiece is made and the stars are there | *Show your silver ring to the guild* |
| `deliver` | Something in the workshop will do for an order | *Captain Orla's gem is ready* |
| `stars` | Not enough stars yet | *2 stars to Jeweller* |
| `masterpiece` | Enough stars, but not made yet | *Masterpiece: still needs a sapphire, A or better* |
| `royal` | At the top rank | *Royal commission 12: a gold crown* |
| `page` | A page with at least one cut, not finished | *Ruby page: 7 of 20 cuts*, and under it *3 more for a banner* |
| `wanted` | An order that nothing will do for yet | *A client wants a pear cut* |
| `buy` | The cheapest tool or shaft that this rank may buy | *180 coins to the fine chisel*, or *You can buy the fine chisel* |

**The goal line** is always on screen, small, at the top of every room. It shows the first of these that exists:

1. the goal the player pinned
2. `present`, then `deliver`
3. the road to the next rank: `stars` or `masterpiece`, and `royal` at the top

Tap it to go to the right place. A button beside it opens the list of all goals, where one can be pinned. During the tutorial
the line shows the step of the tutorial.

**After every gem** the finish panel shows up to three lines under the price, one per kind:

1. first `deliver`, if this gem will do for an order
2. then the page of **this gem's species**, if this gem was new in the logbook
3. then the closest of the rest, by `have ÷ need`

- `masterpiece` counts its parts: each gem that is there, and the piece. The text names one part that is missing.
- `royal` counts the same way. `wanted` counts as 0.5, and 0.3 when the order is not easy (`isEasy` in `orders.ts`).
- Bars fill while the panel opens, from the old value to the new one.
- The gem of the day is not a goal: it has its own button and does not ask for attention in the workshop.

*Why the line does not simply show the closest goal:* in a trial that was nearly always a logbook page or something to buy, and
the road to the next rank hardly ever came up.

Check: an Artisan with 12 stars has 7 of 9, and the line says *2 stars to Jeweller*.

## 11. The apprentice

They grind and sieve ore while the player is away, so something is ready on return. The apprentice is called **Pip** and comes
when the player becomes an **Artisan**, the rank after Apprentice. An older save with that rank has Pip at once.

- **Pip works only while this workshop is not being played:** the game is closed, in the background, or another slot is open.
- **Pip takes** lots that wait at *Grind* and *Sieve*, oldest first, and finishes one lot before the next. Not raw ore, not
  *Separate*, not the furnace. Those stay the player's own work.
- **Time:** 20 minutes per step, divided by the speed of the water mill, and 8 hours at most per absence. That is 12 lots in a
  night, or 26 with the best mill. Time left over is kept in `helper` for next time.
- **Care:** grinding loses nothing. Sieving loses 10% of the metal, so doing it well yourself is still better. Add
  `(0.1 / spillPerWidth) × the part that still had to be sieved` to `spill`, and let `sieveLoss` do the rest.
- **The clock** is the wall clock, from the last save or from the moment the game was paused. Less than a minute, or a clock that
  was set back, counts as nothing.
- **On return**, one panel: *While you were away, Pip ground 3 lots and sieved 2*, with *Go to Separate* and *Thanks*. If there
  was nothing to do, no panel. The first time, the grind bench explains: *Leave crushed ore here, and Pip will work on it while
  you are away.*
- There are no people in the game, so show Pip by a stool, a small apron on a hook and a lit lamp in the mill room.
- No notifications on the phone.

## 12. Royal commissions

Endless, ever harder orders after the top rank. When the player is Royal jeweller, a red and gold card with a crown hangs above
the other orders: **one commission at a time**, next to the normal board and not in one of its places.

Every delivery raises the level by one, starting at 1. The level sets what is asked:

| Level | Piece, one of | Metal, one of | Gems |
|---|---|---|---|
| 1–4 | Ring, pendant, brooch, earrings | Silver, platinum, gold | One colour, all in the same named cut |
| 5–9 | Trilogy ring, bracelet, necklace | Platinum, gold | 3 of one colour, each in its own named cut |
| 10–14 | Bracelet, necklace, armband | Platinum, gold | 3 of one named species |
| 15 and up | Necklace, armband, crown | Platinum, gold | 3 different named species, each in its own named cut |

- **Lowest score:** `min(95, 85 + floor(level / 5))` for every gem. Show that number (*score 87 or better*). A grade letter would
  be wrong here.
- **Species and colours** are drawn as in `orders.ts`: only species from `askable(open shafts)`, so that it can always be done.
- **Pay:** the market price, plus `bonusFor(want, 5, open) × (1 + 0.05 × level)`, rounded to 5. With all shafts open the bonus
  is about 980 at level 1, 2,200 at level 5, 3,100 at level 10, 4,700 at level 15 and 9,700 at level 50.
- It is an `Order` like any other, with 3 stars, so `candidates`, `deliver` and *Set* work as they are. It has dice of its own, so
  the normal orders stay the same.
- *Pass* is free and keeps the level. The next one comes after the next stone, smelt or delivery.
- After every fifth level a wax seal is added to a banner in the guild hall. The level is on the card of the slot.

## 13. Guided tutorial

It teaches by doing, in the real workshop, with the player's first gem. Two chapters, and both can be skipped at any moment.

**How a step works.** The steps are a list in `Core`, each with a text, a place to point at, what the player may do, and when it is
done. The view dims everything else a little, puts a ring around the thing to touch, and shows one or two short sentences in
a box that never covers it. Other buttons are off during a step, except ≡ and *Skip*. A step ends when the player **did** it,
never by pressing *Next*.

### Chapter 1: the first gem (about 5 minutes)

The first geode is always one amethyst with seed 322, whatever the taps. Everything else follows the normal rules, with the
player's own score. Its four zones are 11/14/16, 12/15/17, 15/18/20 and 16/19/21: never close to the start of the bar.

| Step | What the player does | What it teaches |
|---|---|---|
| 1 | Taps the rock | Fast tapping sets how good the gem can become |
| 2 | Presses *Extract* | Only the last 10 seconds count. In this chapter it also waits for 35 live taps. |
| 3 | Knocks the shell off | Tap rock, not gem: a hit on the gem costs 5 |
| 4 | Chooses the princess cut | Every cut has its own number of facets, this one has 4 |
| 5 | Practises the bar | Hold, and let go on green. It does not count, and goes on until one green or three tries. |
| 6 | Cuts 4 facets | Green costs nothing, orange 2, red 4 |
| 7 | Rubs, and picks each next pad | Three pads, from coarse to fine. Never go back. |
| 8 | Looks at the result | Highest score, minus the mistakes, is the score. The score sets the price. |
| 9 | Goes to the guild and delivers it | Orders pay the price, a bonus and stars |
| 10 | Looks at the goal line | This always says what comes next |

If the gem is below grade D, or no order wants it, steps 9 and 10 go to the market instead and the player sells it there.

### Chapter 2: the first metal (about 4 minutes)

It starts when the player opens the forge for the first time, after chapter 1. The guild gives one lump: grade B, 12 cm³, of
the metal that the plain order on the board asks for, or copper if there is none.

Crush → Grind → Sieve → Separate → Smelt → Cast → deliver. One step per bench, with the rule of that bench in one sentence.

- At *Separate*, say that each metal has one method that works and that there is one try. **Do not say which.** A wrong choice is
  part of the game: with careful work before it, there is still enough metal left for a charm or a band.
- At *Cast*, point at the piece the client asked for. If there is too little metal, let the player pour an ingot.

### Around it

- The step is saved in the slot. After a restart it goes on where it was.
- **Skip** asks once, ends the chapter and lets the gem or lump stay where it is.
- A save that has mined before has chapter 1 done; one that has smelted has chapter 2 done.
- **Play the tutorial again** (settings) runs in a **practice workshop**: a second `Game` that keeps its save in memory only.
  Nothing in it reaches the slots, the logbook or the leaderboards. Show *Practice* at the top.
- The first-time tips stay for benches the tutorial has not shown. Mark the ones it covered as seen.
- Test every step on a phone in portrait, with the largest text.

## 14. Gem of the day

Everyone gets the same geode each day, with one try and a score to share. It needs no server: the date decides the gem.

**The gem.** `day` is the number of days from 1 January 1970 to today's date on the device's calendar, so a new gem comes at
midnight, local time. With `hash32`, `mulberry32` and the order of `SPECIES` and `SHAPES` in `types.ts`:

```text
block   = floor(day / 20)
species = shuffle(SPECIES, hash32(block, 0xda1))[day % 20]
cut     = shuffle(SHAPES,  hash32(block, 0xda2))[day % 20]
seed    = hash32(day, 0xda3) >>> 1
shell   = hash32(day, 0xda4) % 4

shuffle(list, seed): rng = mulberry32(seed); for i = last index down to 1: j = floor(rng() × (i + 1)), swap i and j
```

So every 20 days all species and all cuts come by once. Make these values tests:

| Date | `day` | Species | Cut | Seed | Shell | Zone of facet 1 |
|---|---|---|---|---|---|---|
| 31 December 2026 | 20818 | topaz | baguette | 1823975817 | 3 | 14/17/19 |
| 1 January 2027 | 20819 | pinkdiamond | cabochon | 490066848 | 0 | 9/12/14 |
| 2 January 2027 | 20820 | peridot | square | 614441854 | 2 | 24/27/29 |
| 3 January 2027 | 20821 | opal | asscher | 1064790720 | 0 | 10/13/15 |
| 4 January 2027 | 20822 | agate | round | 2118920729 | 0 | 7/10/12 |
| 29 February 2028 | 21243 | peridot | octagon | 717158523 | 1 | 14/17/19 |

(Zone: start / first green / end, from `facetZone`.)

**Playing it**

- Smash, cut and polish, no mining. The ceiling is 100, the cut is fixed, and **no tools count**: it is the same for a beginner
  and a Royal jeweller.
- It is the player's, not a slot's. It runs in a guest workshop like the practice one, with only these three benches, and pays
  **no coins and no logbook entry**. A prize could be had by changing the clock.
- **One try.** Every blow and facet is saved in the profile at once. Closing the game does not give a new try; it goes on where
  it was, also after midnight. An unfinished gem is gone when a newer day is opened.
- A date before the last one played cannot be opened.

**The result** shows the gem, the score and grade, and every facet as ✓, ≈ or ✕. Also a page with the results of this month.
Missing a day costs nothing, and the game does not count days in a row.

**Sharing.** *Share* copies this text, and on a phone opens the share menu. It does not give away the species or the cut:

```text
Facetfall, 4 January 2027
87/100, grade A
🟩🟩🟧🟩🟩🟩🟥🟩🟩🟧🟩🟩
1 gem hit
```

Leave out the last line without mistakes; after going back a pad add *1 step back in polishing*. The emoji are only in the
copied text: the fonts of the game do not have them. Keep the phone's share menu behind an interface, `IShare`: an intent on
Android, a small native plugin on iPhone, and only copying elsewhere.

**For the leaderboard**, many players will reach 100. Facets on the **middle step of the green** break ties:
`value = score × 100 + floor(99 × middle hits / facets)`. The example above, with 5 middle hits, gives 8741. Show the middle hits
in the result as *5 dead centre*. The score itself does not change.

## 15. Leaderboards

**One board for everybody**, on Android, iPhone and computers, with **Unity Leaderboards**. Everyone gets the same gem of the day,
so everyone belongs on the same list. It needs no server of our own. Everything goes through one interface, like the shop:

```csharp
public interface ILeaderboards
{
    BoardState State { get; }                  // Off, Offline, Ready
    void Submit(string board, int value);      // keeps the best; sends it later when offline
    Task<BoardPage> Read(string board, BoardView view);   // AroundMe, Top
    event Action Changed;
}
```

| Class | Used for |
|---|---|
| `FakeLeaderboards` | Editor and tests: other players, empty, slow, offline, refused, a board that was just emptied |
| `UnityLeaderboards` | The real thing, on every platform |

When the boards are off or cannot be reached, the screen shows the player's own best results and says why.

### The boards

| Board | ID | Value, highest first | Emptied |
|---|---|---|---|
| Gem of the day | `day_0` to `day_6` | As in section 14 | Every 7 days |
| Royal commissions | `royal` | Highest number delivered in one slot | Every 30 days |
| Logbook | `logbook` | `cuts × 100000 + sum of all best scores`, for the best slot | Every 30 days |

**Seven boards take turns for the gem of the day**, because a game cannot make new boards by itself: the board is `day_` and
`day % 7`. So `day_0` is Thursday and `day_4` is Monday. Each is emptied at **09:00 UTC on the day before its date**, just before
that date begins anywhere on earth. Every time zone can then play its whole day, and there are more than four days left to send a
result from a phone that was offline.

**Check before sending a day.** Ask the service when this board is emptied next (`GetVersionsAsync`, `NextReset`). It must be
09:00 UTC on the sixth day after the date of the gem, give or take a minute. If not, the clock of the device is wrong or the result
is too late: keep it as an own result and do not send it. For 4 January 2027 that moment is 10 January 2027, 09:00 UTC.

**`royal` and `logbook` are emptied too**, so that they show who is playing now, and players who left or deleted their data
disappear by themselves. The game knows its own values from the saves. At every start it compares them with
`GetPlayerScoreAsync` and sends what is missing or better.

Write each board as a `.lb` file; the file name is the ID. This is `day_4.lb`:

```json
{
  "$schema": "https://ugs-config-schemas.unity3d.com/v1/leaderboards.schema.json",
  "Name": "Gem of the day, Monday",
  "SortOrder": "desc",
  "UpdateType": "keepBest",
  "ResetConfig": { "Start": "2027-01-10T09:00:00Z", "Schedule": "@every 168h" }
}
```

- `Start` is the first such moment after the boards go online. Use `@every 168h` and `@every 720h` and no cron times: the
  documentation does not say in which time zone those run.
- No archives: old results are not shown anywhere, so do not keep them.
- Check the field names against the schema. A board that exists cannot always be changed, so get it right in *development* first.

### The screen

- Tabs: *Today*, *Yesterday*, *Royal commissions*, *Logbook*. It opens on *Around me*, with *Top 100* next to it.
- A row has rank, name and value in words (*87, 5 dead centre*; *312 cuts*). The player's own row stands out. Say *Place 12 of 340*
  if the service gives a total. Check whether it counts ranks from 0, and show them from 1.
- There is no friends list. Friends compare with the shared text of section 14.
- The game never waits for the board. Failing is not an error the player has to close.
- Practice workshops never send anything.
- **Scores can be faked**, because they come from the player's own device. That is why the screen opens on *Around me*. Leave out
  rows that cannot exist: over 10099 for a day, over 40040000 for the logbook.

### Names and privacy

- **Ask first.** Nothing is sent, and nobody is signed in, before the player says yes to: *Join the online boards? Other players see
  your name and your scores.* Ask it the first time the leaderboards are opened, not before. *No* is fine, and can be changed in the
  settings.
- **Names are never typed.** The game makes them from a list of 40 friendly words and the 20 gems, such as *Quiet Garnet*. The
  player gets three to choose from and *Three others*. No filter for bad words is needed then. Send it with
  `UpdatePlayerNameAsync` without the space (`QuietGarnet`); the service adds a number such as `#12345`.
- **Never trust a name that comes in.** If it is not made of our two lists, show *Unknown jeweller*. Show it as plain text,
  without rich text tags.
- **Delete my online data** in the settings: explain, ask once, then call `DeleteAccountAsync`, forget the name and switch the boards
  off. That does not take the scores off the boards; they go when a board is emptied. Say so: *Your scores disappear within
  30 days.*
- Players are signed in anonymously, with nothing to fill in. After installing again they are a new player. That costs little,
  because the boards are emptied and the game sends its best values again.

New lines on the *Game* tab of the settings: *Online boards* (on, **off** until the player says yes), *Choose another name*, and
*Delete my online data*. The last two only show when the boards are on.

### Unity's services

- **Packages:** `com.unity.services.leaderboards` (2.4.1 in December 2026), `com.unity.services.authentication` (3.9.1) and
  `com.unity.services.deployment`. Check the newest versions, and the names below against the installed ones.
- **Start:** `UnityServices.InitializeAsync` once, in one class for the whole game. If the shop starts it already, use that. Then
  `SignInAnonymouslyAsync`, only after a yes. It signs in the same player again after a restart.
- **Calls:** `AddPlayerScoreAsync`, `GetPlayerScoreAsync`, `GetPlayerRangeAsync` for *Around me*, `GetScoresAsync` for *Top 100*,
  `GetVersionsAsync`.
- **Limit:** 60 requests per minute for each player. Keep a page for a minute before asking again, and after a 429 wait as long as
  the answer says. Send again at the next start and every few minutes, never in a tight loop.
- **Environments:** the Editor and test builds use `development`, release builds `production`
  (`InitializationOptions.SetEnvironmentName`). A test score must never reach the real boards.
- **Messages from Unity (Digital Services Act):** a game that uses Unity's sign-in must show them. After signing in, compare
  `LastNotificationDate` with the last one read and show what `GetNotificationsAsync` gives. When signing in is refused, show the
  `Notifications` of the `AuthenticationException`.
- Only `UnityLeaderboards` and the class that starts the services may use these packages. The game has to work fully without them,
  also when Unity stops the service or starts asking money for it.

### What I do myself

You cannot do these, because they need my accounts. Write them for me as steps in `Docs/ONLINE-SETUP.md`:

- Make a project in the Unity Cloud Dashboard, link it in *Project Settings → Services*, and add the environment `development`.
- Put the boards online with *Services → Deployment*, first in `development`, then in `production`, and check there that the next
  reset of each board is right.
- What Unity's services cost. Leaderboards is *free for a limited time*, so look at the pricing page before release.
- A privacy policy, and the answers for the privacy forms of the App Store and Google Play: an anonymous player ID, a made-up
  name and scores. Write a first version of both for me to check.

Until the project is linked, test with `FakeLeaderboards` and say that the real boards are not tested. Once it is linked, send one
result to `development` and read it back.

### Steam, later

The Steam build uses the same boards. Do not add Steam packages now. Write in `Docs/STEAM-SETUP.md` what is needed then:

- **Steam Cloud** for the saves. Auto-Cloud needs no code: give the exact folder and file patterns for the slots and the profile, and
  leave out the settings and the shop. Company and product name in the Player Settings decide the save folder, so **they must not
  change after release**.
- **Signing in with Steam**, which Unity's service supports, so that somebody with two computers is one player on the boards.

## 16. Phases

In this order. A phase is finished when everything under *Done when* is true and you have checked it yourself. Then update
`Docs/PROGRESS.md`, commit if the project is a git repository (do not push), and go on.

**Phase 0 – Look around.** List your MCP tools. Read `Docs/PROGRESS.md` and the code. Run all tests and play one gem. Write down
which class does what, and which parts of the first prompt are not built yet. If a feature here needs something that is missing
(orders need the guild, Pip needs the forge), put it off and say so; do not build half of the first prompt on the way. Keep a
copy of a real save in the test folder as an example of an old save.
*Done when:* the tests are green, and I have a short list of what is there and what is missing. If tests are red before you
start, stop and tell me.

**Phase 1 – Saves.** Slots, profile, settings file and migration, with a plain slot screen.
*Done when:* tests cover the old save becoming slot 1 with the same coins, gems and rank, a damaged slot beside two good ones,
and switching slots in the middle of a cut.

**Phase 2 – Main menu and settings.** Everything in sections 5 and 6.
*Done when:* every setting has been changed and seen or heard to work, in the menu and in the game, and is still there after a
restart.
**Stop here.** Show me the main menu, the slot screen and all four settings tabs, in landscape and in portrait, and ask whether
the look is right.

**Phase 3 – Hauls, streaks and rewards.** Sections 7, 8 and 9.
*Done when:* the table of taps is a test; a test plays the same gems with and without a streak and gets the same scores and prices;
and the collection room has been looked at empty, half full and complete.

**Phase 4 – Next goal.** Section 10.
*Done when:* tests cover every kind of goal and the order of the line and the panel, and the line fits on every screen without
covering a button or the work.

**Phase 5 – Pip and the royal commissions.** Sections 11 and 12.
*Done when:* tests cover 10 minutes, 8 hours, a week and a clock that was set back, for a lot that is half sieved; and 200
commissions in a row can all be made with the shafts that are open, also when only the hillside is.

**Phase 6 – Tutorial.** Section 13, now that everything it points at exists.
*Done when:* a PlayMode test plays both chapters through the real input path, once well and once as badly as possible, and both
end; and skipping and restarting work at every step.

**Phase 7 – Gem of the day.** Section 14.
*Done when:* the table of dates is a test, a gem survives a restart after every blow and facet, tools of the slot make no
difference, and the shared text is exactly right.

**Phase 8 – Leaderboards.** Section 15.
*Done when:* tests cover the board and the reset moment for every day of a year in time zones from UTC−12 to UTC+14, a clock that
is a week ahead, a result that is too late, a worse score, being offline and sending later, a board that was emptied, and the
limit on requests; a test shows that nothing goes online before the player says yes; and the game plays as normal without a
connection.

**Phase 9 – Final check.** All tests, the worked example, and a whole evening of play in fast motion: a new workshop, the tutorial,
the first rank, Pip, a second slot, the gem of the day. Every new screen at 1920×1080, 1280×800, 1080×1920 and 720×1280. Builds
for a computer and for Android.
*Done when:* both builds start and run, the tests are green, the console is free of errors and warnings from our code, and
everything in section 3 that must stay the same has been checked.

## 17. How to report

- After each phase: what works now, screenshots, test results with numbers, and what is still open. Keep it short.
- Say plainly what does not work or was not checked, and what only I can check: the real boards in `production`, Steam Cloud, and the
  share menu on an iPhone.
- If an old test fails, fix the code. Change a test only where this prompt changes the rule, and name it.
- If you are stuck on the same problem after three real attempts, write down what you tried and ask me.

Begin with phase 0.
