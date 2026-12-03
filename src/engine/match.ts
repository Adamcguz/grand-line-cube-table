// A match: one to three games between two decks (or a one-player Practice table), with
// sideboarding between games. Pure.

import type { DeckAction, GameAction } from './actions'
import { type Deck, deckReducer, sideboard } from './deck'
import { type CardIndex, type DeckList, type GameState, type P, createGame, other } from './game'
import { playReducer } from './abilities/engine'
import { createRng } from './rng'

export type MatchAction =
  | GameAction
  | { type: 'match/sideboard'; player: P; action: DeckAction }
  /** Done sideboarding: pass to the other player, or start the next game. */
  | { type: 'match/sideboardDone'; player: P }
  /** Show a player's sideboarding screen (after the pass gate). */
  | { type: 'match/sideboardReady' }

export interface MatchPlayer {
  name: string
  deckId: string
  /** The deck as registered (locked) at the start of the match. */
  registered: Deck
  /** The deck for the next game, after sideboarding. */
  current: Deck
}

export interface Match {
  id: string
  practice: boolean
  bestOf: 1 | 3
  freeMulligan: boolean
  players: MatchPlayer[]
  games: { winner: P | null; starter: P }[]
  game: GameState
  stage: 'game' | 'sideboarding' | 'done'
  /** During sideboarding: whose turn it is, and whether they've cleared the pass gate. */
  sideboarder: P
  sideboardGate: boolean
  seed: number
}

export function deckList(deck: Deck): DeckList {
  return { main: [...deck.main], side: sideboard(deck), companion: deck.companion, basics: { ...deck.basics } }
}

export function winsNeeded(m: Pick<Match, 'bestOf'>): number {
  return m.bestOf === 3 ? 2 : 1
}

export function score(m: Match): [number, number] {
  return [0, 1].map((p) => m.games.filter((g) => g.winner === p).length) as [number, number]
}

export interface MatchSetup {
  id: string
  seed: number
  decks: Deck[] // one (practice) or two
  bestOf: 1 | 3
  freeMulligan: boolean
  /** Hand the computer over by itself after spells and attacks (Milestone 7). Default on. */
  autoHandoffs?: boolean
  /** Spells and abilities are paid from floating mana (Milestone 8). Default on. */
  enforceMana?: boolean
}

function newGame(m: Pick<Match, 'id' | 'players' | 'games' | 'freeMulligan' | 'practice'>, seed: number, chooser: P, cards: CardIndex): GameState {
  const [a, b] = m.players
  return createGame(
    {
      id: `${m.id}-g${m.games.length + 1}`,
      seed,
      names: [a!.name, b?.name ?? ''],
      decks: [deckList(a!.current), b ? deckList(b.current) : null],
      chooser,
      freeMulligan: m.freeMulligan,
    },
    cards,
  )
}

export function createMatch(setup: MatchSetup, cards: CardIndex): Match {
  const practice = setup.decks.length === 1
  const players: MatchPlayer[] = setup.decks.map((d) => ({
    name: d.owner,
    deckId: d.id,
    registered: { ...d, locked: false },
    current: { ...d, locked: false, log: [] },
  }))
  // Different names so both players can be told apart on the pass screen.
  if (players.length === 2 && players[0]!.name === players[1]!.name) players[1]!.name = `${players[1]!.name} (2)`
  const rng = createRng(setup.seed)
  const chooser = (practice ? 0 : rng.int(2)) as P
  const base = { id: setup.id, players, games: [], freeMulligan: setup.freeMulligan, practice }
  const game = newGame(base, Math.floor(rng.next() * 2 ** 32), chooser, cards)
  if (setup.autoHandoffs === false) game.autoHandoffs = false
  if (setup.enforceMana === false) game.enforceMana = false
  game.log.unshift({ turn: 0, text: practice ? 'Practice table' : `Game 1 — coin flip: ${players[chooser]!.name} chooses play or draw` })
  return {
    ...base,
    bestOf: practice ? 1 : setup.bestOf,
    game,
    stage: 'game',
    sideboarder: 0,
    sideboardGate: false,
    seed: rng.state(),
  }
}

/** The change list between the registered deck and the current one, e.g. ["+ Shigan", "− Kaku"]. */
export function sideboardChanges(p: MatchPlayer, cards: CardIndex): string[] {
  const name = (n: string) => cards[n]?.name ?? n
  const before = new Set(p.registered.main)
  const after = new Set(p.current.main)
  const out = [
    ...p.current.main.filter((n) => !before.has(n)).map((n) => `+ ${name(n)}`),
    ...p.registered.main.filter((n) => !after.has(n)).map((n) => `− ${name(n)}`),
  ]
  for (const [c, label] of [['W', 'Plains'], ['U', 'Island'], ['B', 'Swamp'], ['R', 'Mountain'], ['G', 'Forest']] as const) {
    const d = p.current.basics[c] - p.registered.basics[c]
    if (d) out.push(`${d > 0 ? '+' : '−'} ${Math.abs(d)} ${label}`)
  }
  if (p.current.companion !== p.registered.companion) {
    out.push(p.current.companion ? `Companion: ${name(p.current.companion)}` : 'No companion')
  }
  return out
}

function startNextGame(m: Match, cards: CardIndex): Match {
  const last = m.games.at(-1)
  // The loser of the last game chooses play or draw.
  const chooser: P = last && last.winner !== null ? other(last.winner) : 0
  const rng = createRng(m.seed)
  const game = newGame(m, Math.floor(rng.next() * 2 ** 32), chooser, cards)
  if (m.game.autoHandoffs === false) game.autoHandoffs = false // the settings carry over to the next game
  if (m.game.enforceMana === false) game.enforceMana = false
  game.log.unshift({ turn: 0, text: `Game ${m.games.length + 1} — ${m.players[chooser]!.name} lost the last game and chooses play or draw` })
  return { ...m, game, stage: 'game', seed: rng.state() }
}

export function matchReducer(m: Match, action: MatchAction, cards: CardIndex): Match {
  switch (action.type) {
    case 'match/sideboard': {
      if (m.stage !== 'sideboarding' || action.player !== m.sideboarder || !m.sideboardGate) return m
      const p = m.players[action.player]
      if (!p) return m
      const current = deckReducer(p.current, action.action, cards)
      if (current === p.current) return m
      return { ...m, players: m.players.map((x, i) => (i === action.player ? { ...x, current } : x)) }
    }
    case 'match/sideboardReady':
      return m.stage === 'sideboarding' ? { ...m, sideboardGate: true } : m
    case 'match/sideboardDone': {
      if (m.stage !== 'sideboarding' || action.player !== m.sideboarder) return m
      if (action.player === 0 && m.players.length > 1) return { ...m, sideboarder: 1, sideboardGate: false }
      return startNextGame(m, cards)
    }
  }
  if (m.stage !== 'game') return m
  const game = playReducer(m.game, action, cards)
  if (game === m.game) return m
  let next: Match = { ...m, game }
  if (game.stage === 'over' && m.game.stage !== 'over') {
    if (m.practice) return { ...next, stage: 'done' }
    const games = [...m.games, { winner: game.winner, starter: game.starter }]
    next = { ...next, games }
    const s = score(next)
    if (Math.max(...s) >= winsNeeded(m)) return { ...next, stage: 'done' }
    // Sideboarding before the next game: player 1 first, behind a pass gate.
    return { ...next, stage: 'sideboarding', sideboarder: 0, sideboardGate: false }
  }
  return next
}
