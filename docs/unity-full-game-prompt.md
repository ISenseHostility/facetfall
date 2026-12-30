# Prompt: free start and one full game for the 3D version

This file is a prompt for an AI coding agent that controls the Unity Editor through MCP. It is **the step after**
[`unity-features-prompt.md`](unity-features-prompt.md): only start it when the last phase of that prompt is finished.

It replaces the shop with looks by one simple offer, at **3.99 everywhere**:

| Where | What people get |
|---|---|
| Android and iPhone | Free up to and including the second guild rank, *Artisan*. Then one purchase of 3.99 for the full game. |
| Steam | The full game for 3.99, and the same free part as a demo |

No ads, and nothing else to buy, ever.

## How to use it

You need the Unity project with the features of the last prompt, open in the Editor, a connected Unity MCP server, and this
repository on the same computer. Commit or copy the Unity project first. Then fill in the paths and send this:

```text
Read <path to facetfall>/docs/unity-full-game-prompt.md from "The prompt" down.
Carry it out in the Unity project that is open in the Editor. The features of unity-features-prompt.md are already in it.

REPO = <path to facetfall>
UNITY_PROJECT = <path to the Unity project>
```

To go on in a new session:

```text
Read Docs/PROGRESS.md in this Unity project, then <path to facetfall>/docs/unity-full-game-prompt.md from "The prompt" down.
Go on with the first phase that is not finished.
```

---

# The prompt

You are a senior Unity developer. The open Unity project holds a working low-poly 3D version of **Facetfall**, a gem workshop
game. Change how it is sold: a free part, and one purchase for the full game. Do not change how it plays except where this
prompt says so.

## 1. Sources, and which one wins

| Source | Use it for |
|---|---|
| This prompt | How the game is sold. It wins over the two older prompts. |
| The Unity project and its `Docs/PROGRESS.md` | What is there now, the names it uses, and the choices made |
| `REPO/docs/unity-features-prompt.md` | Working method (section 2), goals (10), saves (4), menu (5) |
| `REPO/docs/unity-prompt.md` | Unity MCP (section 2), the interface (8), and how the shop is built (10) |

Do not change anything in `REPO`. Class and file names here are suggestions: if the project has its own names, use those.

**These lines of the older prompts no longer hold:**

- "Free, with a shop that only sells looks", and the three items `supporter_pack`, `look_winter` and `look_royal`. There is one
  item now, `full_game`, and the looks belong to it.
- "One DLC per item" on Steam. There is a full game and a demo instead, and no DLC.

**These still hold:**

- **Paying never makes anyone better at the game.** The same taps and cuts give the same scores, prices and chances in the free
  part and in the full game. Never sell coins, geodes, tools, stars or a way to undo a mistake.
- Titles, trophies and decorations are earned, never sold.
- No ads, no pop-ups that nobody asked for, no timers, no "last chance", no red dots.
- The store decides what is owned, not the save file, and no answer does not mean *not owned*.
- No accounts and no server.
- Old saves load, with everything in them. The worked example still gives 90, 85, 77, 71 and 1245.

Nothing has been released yet, so nobody owns the old items. If `Docs/PROGRESS.md` says otherwise, stop and tell me.

## 2. The free part

**One gate, in one place:** without the full game, the guild does not accept the masterpiece that makes an Artisan a Jeweller.
Everything later in the game already waits for a rank, so it needs no locks of its own.

| In the free part | Only in the full game |
|---|---|
| The ranks Apprentice and Artisan | Jeweller, Master, Grand master, Royal jeweller |
| The hillside and the Ember shaft | The Blue gallery, Fern hollow and Star vault |
| Every bench, all cuts, all metalwork | |
| Tools up to level 2 | Tools at level 3 |
| Pip, both chapters of the tutorial, three workshops | Royal commissions |
| Logbook, titles, decorations and trophies | |
| Gem of the day, **every day, for everyone** | |
| The normal look | Winter workshop, royal workshop, golden tools, the banner in the guild hall |

**The free part never stops.** Someone who does not buy can go on as an Artisan for as long as they like: digging, cutting, filling
orders and filling the logbook. Nothing gets worse or slower.

**The rules, in `Core`:**

- `Game` gets `Func<bool> full` when it is made. The default is *yes*, so all existing tests stay as they are.
- `Balance.guild.freeRanks = 2`. The gate is **closed** when `!full() && rank + 1 >= freeRanks`.
- `Present` with a closed gate fails with reason `full`. The masterpiece stays in the workshop.
- **Stars wait too.** With a closed gate and enough stars for the masterpiece, a delivery pays its coins and bonus but adds no stars.
  Without this, someone who plays on for a while and then buys has the stars for all later ranks at once, and only the
  masterpieces are left to do. (In a trial they had about 95 stars after 40 more digs; the top rank needs 74.) The delivery that
  reaches the number still counts in full. Order cards then simply leave out the stars, and the star bar in the guild says, small:
  *Full. Stars count again in the full game.*
- `waiting()`, the number on the guild button, leaves the masterpiece out while the gate is closed. Otherwise that badge never goes
  away, and it would be an advertisement.
- **A workshop that is already further is never locked.** After a refund, or with a save from another device, a Jeweller stays a
  Jeweller with everything that is open. Only the next rank waits. Locking out someone who did pay is worse than being
  generous to someone who did not.

*How long it is:* a simple bot with 55 to 65 taps per dig got to the gate after about 18 geodes (13 to 44), and a slow one with 45
taps after about 38. With the metalwork that should be half an hour to an hour. Measure it in phase 4.

## 3. Four builds, one game

All builds hold the same content. A define symbol per build profile chooses the class behind `IShop`:

| Build | Class | `Owns("full_game")` | Button |
|---|---|---|---|
| Android, iPhone | `UnityIapShop` | What the store says | Buys it |
| Steam, full game | `SteamFullShop` | Always yes | None |
| Steam, demo | `SteamDemoShop` | Always no | Opens the Steam page of the full game |
| Editor and tests | `FakeShop` | As the test wants | Acts out every result |

- `IShop` stays as it is, with one item. Owning `full_game` means owning every look. If the project has no shop yet, build it from
  section 10 of the first prompt, with this one item.
- **On phones** `full_game` is a *non-consumable*. Everything the first prompt says about pending, cancelled and failed purchases,
  confirming, restoring and being offline still holds.
- **Take it away only when the store is sure:** connected, a successful answer, and not in it, at two starts in a row. On Google
  Play an empty list while offline proves nothing.
- **The change works at once.** When `Changed` fires, the gate opens in the workshop that is being played, without a restart. One
  purchase counts for all three workshops.
- **On Steam** no Steam package is needed. The demo opens `steam://store/<app ID>`, and the web page of the game if that does not
  work. Keep the app ID in one settings asset. While it is empty, the button says *Coming to Steam*. (Valve advises the Steam
  Overlay for this, but that needs a package. Leave it for later.)
- Unity IAP and its code stay out of the Steam builds.
- Show *Demo* small in the corner of the main menu in the demo, and nowhere else. On phones never call it a demo or a trial: it is
  the free part of the game.

**Saves go along.** The demo and the full game have **exactly the same company and product name** in the Player Settings, so they use
the same save folder. Someone who buys the game goes on where the demo stopped. Write in `Docs/PROGRESS.md` that these
names must stay the same in both builds and must not change after release.

## 4. Where the player sees it

Be open about it from the start, ask once, and then leave people alone.

| Moment | What it shows |
|---|---|
| The list of ranks in the guild, from the start | The four later ranks with a small gold label *Full game*. Also on shafts and tools that need one of those ranks. |
| Becoming an Artisan | One extra line in the panel: *The free part goes up to your next masterpiece.* |
| Pressing *Show* with the masterpiece for Jeweller | The full game screen. This is the only time it opens by itself, and only because the player pressed the button. |
| The menus | A normal button *Full game* in the place of *Shop*. After buying it is called *Looks*. |

**The goal line** works as before, until the player has pressed *Show* and chosen *Not now*. Save that as one field in the slot. From
then on `present`, `stars` and `masterpiece` are left out while the gate is closed, also when pinned and in the panel after a gem,
and the line shows the closest `page` instead. Buying brings them back.

**The full game screen:**

- **What you get**, one line with a small picture each: four more ranks up to Royal jeweller, three deeper shafts, the best level of
  every tool, royal commissions, and three looks. Check every line against the game before you write it.
- *Everything you have made stays, and you go on right where you are.*
- *One purchase. No ads, and nothing else to buy.*
- **The button with the price exactly as the store gives it**, such as *Full game – € 3,99*. Never write a price in the code. In the
  demo it says *View on Steam*.
- *Not now*, just as large and easy to press. It goes back to where the player was.
- *Restore purchase* on phones. Apple requires it.
- Without a connection, or without a price from the store: say so, and leave the buy button off.

**After buying:** a short thank-you with the sound of a promotion. If the masterpiece was ready, the button says *Show your
masterpiece*, and the player becomes a Jeweller there and then.

**The looks screen** is the old shop screen without prices: the normal, winter and royal workshop, and golden tools on or off. In
the free part it can be opened from the full game screen, and every look can be tried on in the real room. Leaving the
screen puts the normal look back.

## 5. What I do myself

Do not make accounts, accept agreements, publish anything or spend money. Rewrite `Docs/SHOP-SETUP.md` as steps for me. Look up the
current names of the screens first.

- **Google Play and App Store:** the app is free, with one non-consumable `full_game`. Base price US$3.99, and €3.99 for the euro
  even if the store suggests something else. The stores work out the other currencies. If I made the three old items already:
  switch them off.
- **Steam:** the full game at US$3.99 and €3.99, and a demo made from the page of the full game. The demo has its own app ID, depots
  and builds. For the saves, turn on Steam Cloud for both, with the exact folder and file patterns, and fill in the app ID of the full
  game under *Shared cloud APP ID* of the demo. That only works once the full game is released. The price cannot be changed
  in the first 30 days after release.
- **What the store page must say.** Apple requires that the description and screenshots make clear what needs a purchase. Write me a
  draft in `Docs/STORE-TEXT.md`, in plain words: a short line, a description, and the sentence *Free up to the rank of
  Artisan. One purchase unlocks the full game.* Name for each screenshot whether it shows the free part.
- **Testing a purchase** with a test account on a real Android phone and a real iPhone, including a restore after reinstalling, and
  a refund.

## 6. Phases

In this order. A phase is finished when everything under *Done when* is true and you have checked it yourself. Then update
`Docs/PROGRESS.md`, commit if the project is a git repository (do not push), and go on.

**Phase 0 – Look around.** Read `Docs/PROGRESS.md`. **If a phase of `unity-features-prompt.md` is not finished, stop and tell me.**
Run all tests. List every place that uses the shop, the three old items, `waiting()` and the goals.
*Done when:* the tests are green and I have that list.

**Phase 1 – The gate.** Section 2, in `Core`, with the goals of section 4.
*Done when:* tests show that
- with the same seed and the same input, the free part and the full game are identical up to the gate, scores and coins included;
- 40 digs past the gate the player is still an Artisan, only the hillside and the Ember shaft are open, no tool is above level 2, the
  order board is full and the stars have stopped;
- after buying, the masterpiece that was waiting is accepted at once, and the next rank still needs its own stars;
- a save of a Master opens without the full game, keeps everything, and cannot go up a rank.

**Phase 2 – The purchase and the screens.** `UnityIapShop` with one item, `FakeShop`, and everything in section 4.
*Done when:* tests with `FakeShop` cover buying at the gate, buying from the menu, cancelling, failing, a pending purchase that
comes through after a restart, restoring, being offline after buying, a store that answers with an empty list once, and a refund;
buying opens the gate in all three workshops; and no text mentions the old items.
**Stop here.** Show me the list of ranks, the full game screen, the thank-you and the looks screen, in landscape and in
portrait, and ask whether the tone is right.

**Phase 3 – Steam.** The full game and the demo as two build profiles.
*Done when:* both builds start on this computer, a workshop made in the demo goes on in the full game with everything in it,
neither build contains Unity IAP, and the full game shows no *Full game* label or button anywhere.

**Phase 4 – Final check.** Play the free part from a new workshop to the gate through the real input path, and note how many gems
and minutes it took. Then buy, become a Jeweller and open the next shaft. Then the same with *Not now* and ten more gems: no panel,
message or goal about the full game may come up by itself. All tests, and builds for Android and for both Steam versions.
*Done when:* the builds start and run, the tests are green, the console is free of errors and warnings from our code, and
`Docs/SHOP-SETUP.md` and `Docs/STORE-TEXT.md` are ready.

## 7. How to report

- After each phase: what works now, screenshots, test results with numbers, and what is still open. Keep it short.
- Say plainly what was not checked. Real purchases, the iPhone build and the Steam pages can only be checked by me.
- If the free part takes less than 25 or more than 75 minutes, tell me and suggest a change. Do not change the rules for it yourself.
- If an old test fails, fix the code. Change a test only where this prompt changes the rule, and name it.
- If you are stuck on the same problem after three real attempts, write down what you tried and ask me.

Begin with phase 0.
