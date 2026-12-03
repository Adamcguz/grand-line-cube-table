# Grand Line Cube Table — PRD

Nov 30, 2026 · @Adam

## Overview

Grand Line Cube Table is a single-computer app where players draft Adam's 540-card One Piece MTG cube against rating-aware bots, build 40-card decks, and play each other by **passing the same computer back and forth**. It replaces Draftmancer for drafting and the hand-run Claude artifact for playing. There is no server and no internet play.

The play table is a **tabletop simulator, not a rules engine**: players move cards and track state by hand, as at a real table. Because both players share one screen, the app hides private cards behind a "pass the device" screen whenever control changes hands.

**Goals**

- Draft this cube on one computer: one or more human drafters plus bots that pick using the cube's own ratings.
- Build each human's deck from their pool in the same app, with basics added automatically.
- Play best-of-one or best-of-three matches between two humans on the same computer, with each player's hand hidden while the other has the device.
- Show full card art and text on click, readable on a laptop and fully playable on a phone or tablet held in landscape.
- Run with no backend: published free on GitHub Pages, with all state saved in the browser.

**Non-goals (v1)**

- Online or networked play, join links, or accounts.
- Enforcing Magic rules, the stack or priority automatically.
- Playing against a bot opponent; bots only draft (a Claude-powered opponent is a possible v2, see Decisions).
- Editing card data inside the app; the cube JSON is the source of truth.

**Users**

| User | Wants |
| --- | --- |
| Cube owner (Adam) | Run drafts, test archetypes, update cards by replacing the JSON and images |
| A friend at the same table | Draft and play by taking turns at the computer, with no setup |
| Solo tester | Draft against 7 bots, then practice draws with the deck |

## Card data and assets

The app loads one static `cards.json` (540 cards) plus card images hosted on GitHub; nothing about cards is hard-coded. Swapping the JSON and images updates the cube.

**Card record** (one per card, keyed by collector number `001`–`540`)

| Field | Example | Notes |
| --- | --- | --- |
| `num` | `471` | Collector number, zero-padded string; primary key |
| `name` | Roger's Treasure | Unique within the cube |
| `cost` | `{0}`, `{1}{W}{B}`, `{B/G}` | MTG mana symbols, hybrid allowed; mana value derived |
| `color` | `WB`, `''` | WUBRG letters; empty = colorless |
| `type` | Legendary Creature — Human Doctor | Supertypes, types, subtypes |
| `pt` | `3/2` | Blank for non-creatures |
| `text` | Rules text | Plain text with `{T}`-style symbols |
| `rarity` | Common … Mythic | Display and pack balancing |
| `rating` | `0`–`10` | Bot pick value (see Drafting) |
| `power` | `true` | Marks the Power Nine |
| `flavor`, `crews` | optional | Shown on card zoom only |

**Images.** Each card has `https://raw.githubusercontent.com/Adamcguz/grand-line-cube/main/cards/NNN.jpg` (488×683 JPG) plus `back.jpg`. The app shows the image as the card; text fields power search, filters and tooltips. Image URLs take a `?v=` cache-buster so updated art shows up.

**Power Nine.** Roger's Treasure, the five Vivre Cards (Big Mom, Kaido, Roger, Shanks, Whitebeard), Ohara's Last Knowledge, Toki's Time-Time Fruit and Void Century Reset. They appear in the draft through the Power pack layout, and Professor Clover shuffles a copy of all nine into its controller's library, so the play table needs a "conjure the Power Nine into my library" action.

**Tokens.** A small `tokens.json` holds one-click Treasure and Food tokens plus all 81 token-making sentences in the cube with their source cards, which the Create Token dialog offers as editable presets. The table also allows a fully custom token (name, P/T, text).

**Rules reference.** The eight rules cards (R01–R08: Haki, Nakama, Fishman Karate and others) ship as images and a glossary panel.

Handoff: Claude Code gets `cards.json` exported from the current master file `cube_540.json` with ratings merged in.

## Draft setup and drafting

One computer runs an 8-seat booster draft: the humans at the table take seats, bots fill the rest, and a pass screen hides each human's picks from the next. Default format: 3 packs of 15, 45 picks each, passing left, right, left.

**Draft setup**

1. Click New Draft and enter the human drafters' names (1–4; usually 2).
2. Set total seats (2–8), the Power rule, and an optional pick timer (off by default).
3. The app seats humans evenly around the table and names the bots after Straw Hat crew members.
4. Click Start. The draft saves after every pick, so closing the browser and reopening resumes it.

**Pack generation** (matches the current Draftmancer file)

- The 540-card cube is shuffled once per draft; no card appears twice.
- Of the 24 packs, 9 are Power packs (1 Power Nine card + 14 regular) and 15 are Regular packs (15 regular). Each Power card appears at most once. Layout weights are configurable.
- Power rule options: Unlimited, or "Max 1 Power per drafter per round"; the app greys out a Power card the player can't take.

**Taking turns on one computer**

- Bots pick instantly. When a pack reaches a human, the screen shows "Adam's pick — pass the computer to Adam" with all cards hidden until that player clicks Ready.
- After a human picks, the screen blanks again before the next human's turn, so nobody sees another player's picks or pack.
- With one human, the pass screen is skipped and picks flow straight through.
- An "Undo last pick" button works until the next human clicks Ready.

**Pick screen**

- The current pack shown as card images; click to zoom the full card, double-click or confirm to pick.
- That player's picks so far shown below, grouped by color and mana value, with a running color count.
- Shows pack number, pick number, the timer if on, and which seat passes to you.

**Bot pick logic**

Bots pick by a score built from the card's 0–10 rating:

```latex
score = rating + colorBonus + powerBonus + noise
```

- **Picks 1–5:** no color bonus; the bot takes the best card.
- **From pick 6:** the bot commits to its top two colors by summed rating of its picks. On-color cards get +1.5; off-color get −2; colorless and land cards get +0.5.
- **Power:** +2, and the bot obeys the Power rule.
- **Noise:** random ±0.5 so bots don't all draft identically.
- Bot pools are saved and viewable after the draft.

**After the draft** each human's 45-card pool goes to deck building, one player at a time, behind the same pass screen.

## Deck building

Players drag cards from their pool into a 40-card main deck, add basics with +/− buttons, optionally choose a companion, and lock the deck in. Players build one at a time; each opens their pool from the pass screen, and a locked deck is hidden from the other player.

**Layout**

- Two areas: Deck (top) and Sideboard (bottom), each laid out in columns by mana value 0–7+, like the Draftmancer deck screen.
- Header shows counts by type (creatures, non-creature spells, lands), color pips and a mana curve.
- Filters: color, type, mana value, text search. Click any card for the full-size zoom.
- Basic lands (Plains, Island, Swamp, Mountain, Forest) are unlimited and not part of the pool. An "Auto lands" button suggests 17 split by color pips.

**Rules the app checks**

- Main deck at least 40 cards; warns but allows more.
- Companion: one card can be moved from the sideboard into a Companion slot. If the card declares a deckbuilding condition, the app checks it. Dr. Kureha: every permanent card in the main deck has mana value 2 or less. Failing cards are highlighted, and the deck can't be locked until it passes.
- Between games of a match, players can swap cards between deck and sideboard; the app shows the change list.

**Saving**

- Decks save in the browser automatically. Export as text (`1 Card Name` per line) and import from the same format, plus the Draftmancer export, so old decks can be loaded.
- A "Practice" button starts a solo table with the deck against nobody, to test draws and mulligans.

## Play table

Two players share one screen and pass the computer back and forth; the app shows only the hand of the player who has the computer, and blanks the screen every time it changes hands. Players apply the rules themselves. Everything below comes from what the playtest games needed.

**Passing the computer**

- The app always knows who is "holding" the computer. Their hand is face up at the bottom; the other player's hand shows as card backs with a count.
- A Pass button (and the end of each turn) shows a full-screen "Pass to Adam" screen with no cards visible until that player clicks Ready.
- Response windows: when a player casts a spell or uses an ability, they can click "Ask for a response". The computer passes to the opponent, who can respond or click OK and pass it back.
- Actions that show one player's secret cards to the other (Katakuri looking at the opponent's top two, Brook revealing a hand) open a private panel only after a pass screen.
- A "Table view" toggle hides both hands for when both players are looking at the screen together.

**Zones (per player)**

| Zone | Shown | Notes |
| --- | --- | --- |
| Library | Count only | Order kept by the app; never displayed except through library actions |
| Hand | Face up only for the player holding the computer | "Reveal hand" shows it to both |
| Battlefield | Both | Two rows: lands and mana rocks; creatures and other permanents |
| Graveyard | Both | Ordered, newest on top |
| Exile | Both | Cards can be face down (owner-only) or tagged "playable until end of turn" |
| Stack | Both | Spells sit here until the caster clicks Resolve |
| Companion | Both | Card starts here; "Pay {3}: put into hand" button |
| Sideboard | Owner only | For best-of-three |

**Card actions** (right-click or long-press menu, plus drag between zones)

- Tap / untap; "doesn't untap next untap step" flag.
- Counters: +1/+1, −1/−1, loyalty, charge, time, bounty, or a custom name; shown as badges.
- Attach to another permanent (equipment, auras); attachments move with it and drop off when it leaves the battlefield or stops being a creature.
- Change control (Ito Ito Puppet Strings, Hogback's Surgery) while keeping the owner, so the card returns to its owner's graveyard or hand.
- Free-text note on a card ("marked by Gunko", "exiled by Hina").
- Create token from `tokens.json` or custom; copy a card; turn a card face down.
- Every card opens a full-size zoom on click, with the whole card visible (not cropped).

**Library actions**

- Draw N, mill N, shuffle, reveal the top card.
- Scry N and surveil N: a panel of the top N cards to drag to top (in order), bottom or graveyard.
- Look at top N and choose some for hand, some for top, rest to graveyard (Read the Poneglyph).
- Search library for a card, with a shuffle afterward (Florian Triangle, Kin'emon).
- Put a card Nth from the top (Marine Eviction).
- Exile top N face up, tagged playable this turn (Captain's Spoils).
- Let the opponent look at my top N and order or mill them (Katakuri), after a pass screen.
- Conjure the Power Nine into a library (Clover).

**Shared actions**

- Wheel: both players shuffle hand and graveyard into the library and draw seven (Void Century Reset, Echo). A player with a replacement effect like Hattori can mark the opponent's draws as replaced, which turns them into the caster's Treasures.
- Coin flip and dice roll, shown on screen and logged (Ohara Reactor).
- Control the opponent's next turn (Uranus): that player's hand is shown to the controller for the turn.

**Turns**

- Phase bar: Untap, Upkeep, Draw, Main 1, Combat, Main 2, End. Untap untaps the active player's permanents, except flagged ones. Draw draws one card.
- Extra-turn counter queues turns for a player (Toki's Time-Time Fruit).
- Upkeep reminders: cards can carry a "remind me at upkeep" note (Gunko's mark, Enma's life loss, Reactor flip).
- Combat: click attackers to tap them and draw an arrow to the player or a planeswalker; the defender adds block arrows. Damage is applied by hand.

**Game flow**

- Choose play or draw (the loser of the last game chooses), London mulligan helper with each player's opening hand behind a pass screen, and an optional house rule for a free mulligan.
- Life totals with ±1 and ±5 buttons; the log records every change.
- Undo the last action.
- Best-of-three match with sideboarding between games; match score shown.
- An action log; cards from a hidden zone appear as "a card".
- Concede button.

**Phone and tablet (landscape)**

- Every screen (draft, deck building, play) works in landscape on a phone; in portrait the app shows "Rotate your device".
- Play layout on a phone: opponent's battlefield on the top half, yours on the bottom, your hand as a horizontal strip; library, graveyard, exile and the log collapse into tappable counters that open as sheets.
- Long-press replaces right-click; tap opens the full-card zoom; drag works with touch.
- Touch targets at least 44 px; card thumbnails sized by screen height.
- Test sizes: 844×390 (iPhone 14 landscape) and 1180×820 (iPad landscape).
- Installable as a home-screen app (PWA) so it opens full screen without the browser bar.

## Card scripts (cards that work as written)

Each of the 540 cards can carry a script that makes its abilities do what the text says. The players stay in charge: scripts carry out effects and ask for choices, but they never stop a play, and the manual table actions above stay available for anything a script doesn't cover. Only these 540 cards are supported; no outside cards or general Magic rules are needed.

**What players see**

- A card's menu lists its abilities as buttons with their cost. Casting a spell asks for its targets; the effect runs when the spell resolves.
- Choices appear as prompts: legal targets light up on the table; other choices (cards from a hand, library or graveyard, modes, yes/no, numbers, divided damage, piles, order) open a sheet. If the other player must decide (Brook's sacrifice, Morgans' Exclusive Scoop piles), the computer passes to them behind a pass screen and comes back afterward.
- Cards offered from a hand or library are shown only to the player choosing.
- Look at a player's hand and act on one card from it (Morgans, Big News: bottom of the library, then they draw).
- Search has quick filters for lands, basics and each land type (fetch lands such as Florian Triangle).

**Rules the scripts follow**

- **Triggers:** when a scripted card's trigger happens, it resolves on its own if it needs no choices (logged, and Undo takes it back). "May" abilities and anything needing a choice wait as a prompt with Resolve / Skip. Delayed triggers ("at the beginning of the next end step") fire at the right time. Replacement effects (Impel Down Jailer) are offered as a prompt when their event happens.
- **Mana:** honor system. Mana costs are shown and players tap their own lands. Other costs ({T}, sacrifice, pay life, remove counters, discard, exile from a graveyard) are paid by the button.
- **Ongoing effects:** cards show their current power, toughness and keywords (equipment, "+1/+0 for each other Pirate", Haki, counters, pumps until end of turn). Restrictions ("can't block", "can't be blocked by creatures with lesser power") are shown as reminders, not enforced.
- **Combat damage:** after blocks, the app proposes the damage from current power and toughness (first strike, double strike, deathtouch, lifelink, trample, Haki against Intangible). Players confirm or edit it; then the app offers which creatures died, and their death triggers follow.
- **Coverage and data changes:** every card shows "Scripted" or "Manual". Each script records the rules text it was written for; if `cards.json` changes a card's text, a test flags that script for review.

## Tech stack and architecture

A single React app runs entirely in the browser: no server, no accounts, and all draft, deck and game state saved locally so it survives a refresh.

[Architecture diagram: Player at computer → Action → Pure reducer → Game state (incl. who holds the computer) → View for the holder → Pass screen → next player. Every action is saved to IndexedDB; card images load from GitHub / jsDelivr.]

Every action goes through one reducer, so undo, the log and saving all fall out of the same path; the view layer decides what to show based on who holds the computer.

| Layer | Choice | Why |
| --- | --- | --- |
| App | Vite + React + TypeScript, Tailwind, dnd-kit for drag and drop | Familiar stack; fast dev server |
| State | Zustand store calling pure reducers | Every action is a plain object; easy to test, log and undo |
| Saving | IndexedDB (via Dexie), saved after every action | Refresh or close the tab and pick up where you left off |
| Hosting | GitHub Pages, deployed by a GitHub Actions workflow on every push to `main`; `npm run dev` for local work | No backend to run or pay for |
| Images | GitHub raw URLs, or jsDelivr (`cdn.jsdelivr.net/gh/Adamcguz/grand-line-cube@main/cards/NNN.jpg`) for faster loads; cached by the browser | No image hosting cost |
| Tests | Vitest for reducers and bot logic; Playwright for the pass screen | Proves the other player's hand never renders while they don't hold the computer |

**How state flows**

1. The UI dispatches an action, for example `{type: "move", card: "c42", to: "graveyard"}` or `{type: "pick", seat: 2, card: "c17"}`.
2. A pure reducer applies it and appends a log entry; the previous state is kept for undo.
3. The new state is saved to IndexedDB.
4. The view renders from the state plus `holder` (who has the computer). Cards in a zone the holder can't see render as backs.

**Data model**

- `Draft` — seats (name, human or bot), settings (seats, Power rule, timer), 24 packs, current round and pick, pick history per seat.
- `Deck` — owner, main card list, sideboard, companion, basic land counts, locked flag.
- `Match` — two players, best-of, games won, current game.
- `GameState` — turn, active player, holder, phase, extra-turn queue, stack, per-player life and zones, log.
- `CardInstance` — instance id, card number, owner, controller, zone, position, tapped, counters, attached to, face down, flags ("doesn't untap", "playable this turn"), note.

**Hidden information** is kept by the pass screen and honor, not encryption. Anyone opening the browser's developer tools could see the full state, which is fine for friends at the same table.

## Milestones and acceptance criteria

Build in milestones, each usable on its own; hand Claude Code one milestone at a time and test before moving on. Milestones 5–8 were added after v1 shipped.

1. **Foundation** — Vite app, `cards.json` loader, card image component with full-size zoom, card browser with search and filters, IndexedDB saving. *Done when* all 540 cards display with correct art and the zoom shows the whole card.
2. **Draft** — draft setup, pack generation with Power packs, pick screen, bots, pass screen between human drafters. *Done when* two humans and six bots finish a draft on one computer; bots end in two colors; no card repeats; the Power rule holds; neither human's picks show on the other's turn; closing and reopening the tab resumes the draft.
3. **Deck building** — pool view, deck and sideboard, basics, companion check, import and export. *Done when* a Kureha deck with a 3-drop permanent can't be locked, and exported text re-imports identically.
4. **Play table** — zones, card actions, library and shared actions, pass screen, response hand-off, phases, log, undo, best-of-three. *Done when* a Playwright test shows the non-holder's hand never renders face up, and a full game from the playtests (Kureha vs Thriller Bark) can be played start to finish.
5. **Card scripts: framework and playtest decks** — the ability engine (effects, targets, choices, triggers, ongoing effects, combat damage and deaths), search quick filters, looking at a hand, and scripts for the 54 cards in the Kureha and Thriller Bark decks plus both Morgans cards. *Done when* each of those cards resolves as written through its abilities with a test; a Kureha vs Thriller Bark game plays through the UI using the scripts with the hidden-hand check passing after every step; and every unscripted card still works through the manual table.
6. **Card scripts: the rest of the cube** — the remaining cards in batches by color (white, blue, black, red, green, multicolor, artifacts, lands). *Done when* every card is scripted, or listed as manual with the reason, and every scripted card has a test.
7. **Smoother play and test decks** — casting by double-click or drag, tap-to-attack and tap-to-block with summoning sickness tracked, automatic hand-offs after spells and attacks (a match setting, on by default, never in Practice), and test decks built from the whole cube. *Done when* dragging or double-clicking an instant or sorcery casts it with its prompts; in combat only creatures that can attack are highlighted (summoning sickness and haste respected), attacks are declared by tapping, the defender gets the computer and blocks by tapping, and the damage sheet opens by itself; casting a spell hands the other player a Respond/Pass screen, Pass resolves it and a response stacks on top and goes back; a test deck can be built from the whole cube with search, locked at 40+, and played (including in Practice); and the hidden-hand check still passes after every step.
8. **Mana pool, cost changes, storm count and a tidier battlefield** — tapping lands and mana rocks floats mana in a visible pool (a colour picker when a source makes more than one colour; the pool empties when the phase changes); spells and abilities are paid from the pool automatically and can't be cast without the mana (a match setting, on by default), with "Tap lands for it" when untapped sources can cover the rest and an X chooser for X spells; cost changes (affinity, Iceburg, Vegapunk, Dagama, Ame no Habakiri, Uranus, Rosinante, the noncreature taxes, Tashigi's Equip) are applied and shown on cards in hand; variable sources (Egghead Laboratory, Nami) show what they'd make; the storm count (every player's spells this turn) is shown and storm uses it, with El Thor, Soul Pocus Harvest and storm cards previewing their numbers in hand; any nonland card dragged or double-clicked from hand is cast (so cast triggers fire); lands sit on the left and noncreature artifacts on the right. *Done when* Nami triggers on a dragged 0-mana artifact; tapping fills the pool and phases empty it; a cast is paid or refused, and "Tap lands for it" works; Franky Shogun's badge drops as artifacts enter and Egghead Laboratory shows its mana; the storm chip and El Thor's X are shown and storm copies count both players' spells; lands are left and artifacts right on desktop, tablet and phone; and the hidden-hand check still passes after every step.

**Decisions**

- **Hosting:** published to GitHub Pages, and every screen must work on a phone in landscape.
- **Bot opponents:** not in v1. Bots that play need either a full rules engine for all 540 custom cards (very large) or a Claude-powered opponent that reads the table and picks actions through the Claude API, the way the playtests worked (v2, needs your own API key entered in settings). The card scripts (Milestones 5 and 6) are a stepping stone: they describe each card's abilities in a form a future engine or opponent can use.
- **Card behaviour:** scripts carry out each card's text, but the players stay in charge (no rules enforcement beyond the checks named here), so one shared computer stays quick to pass back and forth.
- **Mana (Milestone 8):** mana costs are enforced: spells and abilities are paid from the floating pool and can't be cast without it. Players can turn this off (match setup or the More menu) to test odd interactions by hand, and can adjust the pool by hand when an effect makes mana the table doesn't know about.
- **Hand-offs (Milestone 7):** after a spell or an attack the computer always goes to the other player, even when they have nothing to cast, so the hand-off never tells anyone what the other player holds. Players can turn automatic hand-offs off (match setup or the table's More menu) and use "Ask for a response" instead.
- **Pure reducers:** required, so a server for online play can be added later without a rewrite.
- **Draft formats:** booster draft only for v1.
