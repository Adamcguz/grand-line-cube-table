# Grand Line Cube Table

A single-computer web app for drafting, deck building and playing Adam's 540-card One Piece MTG cube. Players pass one computer (or phone) back and forth. There is no server. **Read `PRD.md` before any work. It is the spec.**

## How we work

- Build **one milestone at a time** (PRD → "Milestones and acceptance criteria"). Start each one in plan mode, show the plan, wait for approval, then build.
- A milestone is done only when its "Done when" checks pass. Add tests that prove them.
- After each milestone, update the **Status** section at the bottom of this file and commit.
- Keep changes small and commit often, with clear messages.

## Stack

- Vite + React + TypeScript (strict), Tailwind, dnd-kit (drag and drop, including touch), Zustand.
- Saving: IndexedDB via Dexie, after every action.
- Tests: Vitest (reducers, bots, deck checks), Playwright (pass screen, mobile landscape).
- Deploy: GitHub Pages through a GitHub Actions workflow on every push to `main`. Set Vite's `base` to `/grand-line-cube-table/`.
- Installable PWA (manifest + service worker that caches the app and card images).

## Data (do not edit by hand)

- `public/data/cards.json`: all 540 cards. Fields are `num`, `name`, `cost`, `manaValue`, `color`, `type`, `pt`, `text`, `rarity`, `rating` (0–10, used by bots), `power` (Power Nine) and optional `flavor` / `crews`. Image URL = `imageBase + num + ".jpg"`, falling back to `imageFallbackBase`. The card back is `back.jpg`.
- `public/data/tokens.json`: one-click Treasure and Food tokens, plus every token-making sentence in the cube (`tokenSources`), used as presets in the Create Token dialog.
- The cube owner regenerates these files. If data looks wrong, flag it; don't patch it in code.

## Architecture rules

- **All game, draft and deck logic lives in pure reducers** in `src/engine/` with no React, no DOM, no IndexedDB and no `Math.random` inside them. Pass randomness in as a seeded RNG. The reducers must stay pure so a server can run them later for online play.
- Every user action is a typed object in a discriminated union (`src/engine/actions.ts`). Components dispatch actions; they never mutate state.
- Every action appends a human-readable log entry. Undo = restore the previous state snapshot.
- **Hidden information:** the view renders a hand, a library or a face-down card face up only when the current `holder` may see it. Anything else renders as `back.jpg`. A pass screen (no card faces visible) appears whenever `holder` changes.
- The table is a tabletop simulator, not a rules engine. Don't enforce Magic rules unless the PRD says so (deck size, companion check, Power draft rule).

## UI rules

- Clicking or tapping any card opens a zoom showing the **whole card** (object-fit: contain, never cropped).
- Every screen must work on a phone in **landscape** (test at 844×390 and 1180×820). In portrait, show "Rotate your device".
- Long-press = right-click menu on touch. Touch targets ≥ 44 px.

## Commands

- `npm run dev`: local dev server
- `npm test`: Vitest
- `npm run test:e2e`: Playwright (desktop, phone-landscape and tablet-landscape projects). Set `LOCAL_CARDS_DIR` to a checkout of `Adamcguz/grand-line-cube/cards` to serve card images from disk instead of the CDN.
- `npm run build`: production build (must pass before every commit)

## Status

- [x] Milestone 1: Foundation: card data loader, card browser with filters (saved in IndexedDB), full-card zoom, rotate prompt, PWA, GitHub Pages deploy. 14 unit + 18 e2e tests.
- [x] Milestone 2: Draft: setup (1–4 humans, 2–8 seats, Power rule, timer), Power/Regular packs, PRD bot scoring, pass screen with undo, pick screen (zoom → Pick, double-click), results with bot pools and owner-gated human pools, IndexedDB resume. Engine in `src/engine/draft.ts`. 37 unit + 29 e2e tests (full 2-human draft runs on desktop and phone).
- [x] Milestone 3: Deck building: Decks list behind a pass-to-owner gate, Build decks from a finished draft, import (this app's export, Draftmancer/MTGA text, accent-insensitive names), builder with Deck/Sideboard columns by mana value, dnd-kit drag (mouse + touch hold; pointer-based drops, companion slot wins), zoom actions as a non-drag fallback, basics (popover on short screens) + Auto lands, companion conditions read from card text (Kureha, Pappag), lock/unlock, undo, export. Engine in `src/engine/deck.ts`. 48 unit + 38 e2e tests. Deferred to M4: Practice table and between-games sideboard swap list.
- [x] Milestone 4: Play table: engine in `src/engine/game.ts` (zones, stack, tap/counters/attach/control, tokens, library actions incl. scry/surveil/look/search/Nth/Captain's Spoils/Power Nine, Katakuri top look and hand reveal behind pass screens, wheel + Hattori, coin/dice, Uranus, phases/extra turns, combat records, London mulligan, one `visibleTo` rule) and `src/engine/match.ts` (best of 1/3, loser chooses, sideboarding with change list, Practice). Table UI in `src/components/table/`: holder sits at the bottom, pass screen on every hand-off, card menu on right-click/long-press, dnd-kit drag between zones, zone sheets, combat arrows, one battlefield row per player on short screens. Basics and tokens are drawn by the app. `window.__glct.match()` exposes state read-only for tests. Fixtures: `e2e/fixtures/kureha.txt`, `thriller-bark.txt` (playtest game 9). 77 unit + 50 e2e tests (full Kureha vs Thriller Bark game through the UI with the hidden-hand check after every step). Playwright has a 15 s action timeout.
- [x] Milestone 5: Card scripts — framework and playtest decks. Search quick filters (lands, basics, land types) and "Look at a hand" (Morgans) on the table. Ability engine in `src/engine/abilities/`: `playReducer` (engine.ts) wraps `gameReducer`; scripts use the `Ctx` API (ctx.ts); a choice throws `Pause`, becomes `state.pending` (with `base` + `answers`) and is replayed when answered, so reducers stay pure; the table shows the run's progress while it waits. Choices for the other player hand the computer over behind a pass screen; cards offered from a hidden zone are visible only to the decider (`visibleTo`). Triggers come from events (enters, leaves/dies, cast, attacks, combatDamage, phase, draw, lifeLoss); no-choice triggers resolve on their own (`state.feed`), "may" and choices prompt. Delayed triggers, exile-until, exile-on-leave, derived stats (derived.ts), proposed combat damage and lethal-damage deaths. `generic.ts` reads Equip, Crew, Haki pitch, Flashback, fetch lands, Enters tapped, surveil lands, Treasure and Food from card text for every card. Scripts: `scripts/kureha.ts`, `thrillerBark.ts`, `morgans.ts` (56 cards); each records its card text and a test flags changes. UI: abilities in the card menu, `AbilityUI.tsx` (decision prompt, combat damage, deaths banner, trigger feed), P/T badges, Scripted/Partly/Manual chips and Card Browser filter. 148 unit + 58 e2e tests.
- [x] Milestone 6: Card scripts — the rest of the cube. All 540 cards are scripted (`scripts/white.ts`, `blue.ts`, `black.ts`, `red.ts`, `green.ts`, `multi.ts`, `artifacts.ts`, `lands.ts`; `MANUAL.ts` is empty). Rules the table doesn't enforce (cost changes, "can't cast/attack/block" taxes, extra land drops) are card `reminders`. Framework added: planeswalkers (Loyalty N., `loyalty()` abilities once a turn, 0 loyalty in the deaths banner), emblems (`state.emblems`, ✦ chip), copies (`copyOf`, `becomeCopy`, `tokenCopy`, `copySpell`), damage prevention (`preventedBy`, statics `prevent`, turn flags, "damage can't be prevented"), exile-instead-of-graveyard and Hattori/Soul Contract draw replacements, events (`toGraveyard`, `targeted`, `blocks`, `sacrificed`, `damaged`, `drawEmpty`), granted abilities (`grants`, `grantAbilities`, `memo.grants`, `from:<num>`), losing abilities, ability `condition`s, token scripts (`token:<name>`), more delayed timings, seeded `random`, and Cycling, Kicker, Delve, Prowess and mana abilities read from text. Tests: a golden test per card (`scripts.<batch>.test.ts`), `coverage.test.ts` (every card scripted or manual, every script tested), `smoke.test.ts` (every card played through a turn two ways), `framework.test.ts`; e2e spot checks per batch in `e2e/play-cube.spec.ts`. 1130 unit + 72 e2e tests.
- [x] Milestone 7: Smoother play and test decks. Instants and sorceries cast by double-click or drag (onto the stack or battlefield) with their prompts. Summoning sickness (`sinceTurn`, 💤 badge); `canAttack`/`canBlock`/`castableNow` in `abilities/engine.ts`. Tap-to-attack (player or planeswalker) and tap-to-block bars in `CombatBar.tsx` (`game/declareAttackers`, `game/declareBlockers`, `combatStep`); the damage sheet opens by itself. Automatic hand-offs (`autoHandoffs`, on by default, off in Practice; match setup checkbox and More menu): casting opens a Respond/Pass window for the other player (`response.reason 'spell'`, `windowFor`/`chainReturn` in `playReducer`), responses chain and resolve in order, instants they can pay for are outlined green. Test decks (`createTestDeck`, `source: 'cube'`): the builder's sideboard becomes a searchable Cube column (120 shown). Older play specs turn hand-offs off at setup; `e2e/play-flow.spec.ts` covers the new flow. 1139 unit + 78 e2e tests.
- [x] Milestone 8: Mana pool, cost changes, storm count and a tidier battlefield. `src/engine/mana.ts` (pure: `parseCost`, `pay`, `shortfall`, `maxX`, `planAutoTap`) and `abilities/costs.ts` (`castCost`, `abilityCost`, `costChange`, `autoTapSources`, `affordable`, `autoTap`, `payFromPool`). Each player has a `pool` that empties when the phase changes; mana abilities carry `mana: 'Add …'` and call `makeMana`/`x.addMana` (colour choices are a `color` ask); basics get a mana ability. Mana costs are enforced (`enforceMana`, on by default: match setup checkbox and More menu): `playReducer` pays casts, cast options and activated abilities from the pool or refuses; `autoTap` ("Tap lands for it"), X chosen up front (`action.x`, scripts read `x.xPaid()`), delve/convoke paid after their choices (`payLater`, undone if short). Script fields `costMod`, `selfCost`, `abilityCostMod`, `preview`; affinity read from text. Storm counts `cast:all` (every player). Dragging or double-clicking any nonland card from hand casts it (`quick`: a permanent resolves at once when no one is asked); "Put onto battlefield (not cast)" stays in the menu. UI: `ManaBar.tsx` (pool chip and sheet, `PayBar`, `payOrAsk`), card notes (real cost, storm/X previews, `manaPreview` for variable sources), storm chip, combat bar now sits in the layout. Rows: lands (left), artifacts (right), creatures (front); `upgradeGame` moves old saves. Older play specs turn enforcement off at setup; `e2e/play-mana.spec.ts` covers the new flow. 1157 unit + 83 e2e tests.
