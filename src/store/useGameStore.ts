import { create } from 'zustand'
import type { Card } from '../engine/cards'
import type { Deck } from '../engine/deck'
import type { CardIndex, TokenSpec } from '../engine/game'
import { type Match, type MatchAction, createMatch, matchReducer } from '../engine/match'
import { upgradeGame } from '../engine/game'
import { loadMatch, loadSetting, saveMatch, saveSetting } from '../db'

const CURRENT_KEY = 'current-match'

export interface TokenPresets {
  common: (TokenSpec & { id: string })[]
  tokenSources: { source: string; num: string; sentence: string }[]
}

interface GameStore {
  match: Match | null
  /** Previous states for undo (in memory only). */
  history: Match[]
  cards: CardIndex
  tokens: TokenPresets
  loaded: boolean
  init: (cards: Card[]) => Promise<void>
  newMatch: (decks: Deck[], bestOf: 1 | 3, freeMulligan: boolean, autoHandoffs?: boolean, enforceMana?: boolean) => void
  dispatch: (action: MatchAction) => void
  canUndo: () => boolean
  undo: () => void
  leave: () => void
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 32)

declare global {
  interface Window {
    /** Read-only access for tests. Hidden information is kept by the pass screen and honor (PRD). */
    __glct?: { match: () => Match | null }
  }
}

export const useGameStore = create<GameStore>((set, get) => {
  window.__glct = { match: () => get().match }
  const persist = (m: Match) => void saveMatch(m)
  return {
    match: null,
    history: [],
    cards: {},
    tokens: { common: [], tokenSources: [] },
    loaded: false,
    init: async (cards) => {
      if (get().loaded) return
      const index = Object.fromEntries(cards.map((c) => [c.num, c]))
      let tokens: TokenPresets = { common: [], tokenSources: [] }
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}data/tokens.json`)
        if (res.ok) tokens = (await res.json()) as TokenPresets
      } catch {
        // Token presets are optional; custom tokens still work.
      }
      const id = await loadSetting<string>(CURRENT_KEY)
      const match = id ? ((await loadMatch(id)) ?? null) : null
      if (match) upgradeGame(match.game, index) // games saved before Milestone 8
      set({ cards: index, tokens, loaded: true, match })
    },
    newMatch: (decks, bestOf, freeMulligan, autoHandoffs = true, enforceMana = true) => {
      const id = `m-${Date.now().toString(36)}-${randomSeed().toString(36)}`
      const match = createMatch({ id, seed: randomSeed(), decks, bestOf, freeMulligan, autoHandoffs, enforceMana }, get().cards)
      set({ match, history: [] })
      void saveSetting(CURRENT_KEY, id)
      persist(match)
    },
    dispatch: (action) => {
      const { match, cards, history } = get()
      if (!match) return
      const next = matchReducer(match, action, cards)
      if (next === match) return
      // Moving between pass screens and table isn't undoable on its own.
      const undoable = action.type !== 'game/ready' && action.type !== 'match/sideboardReady'
      set({ match: next, history: undoable ? [...history, match].slice(-100) : history })
      persist(next)
    },
    canUndo: () => {
      const { match, history } = get()
      const prev = history.at(-1)
      if (!match || !prev || match.stage !== 'game' || prev.stage !== 'game') return false
      // Never undo across a hand-off: the previous state belongs to whoever held the computer then.
      return (
        match.game.screen === 'table' &&
        prev.game.screen === 'table' &&
        prev.game.holder === match.game.holder &&
        prev.game.id === match.game.id &&
        prev.game.privateView === null
      )
    },
    undo: () => {
      if (!get().canUndo()) return
      const history = get().history
      const prev = history.at(-1) as Match
      set({ match: prev, history: history.slice(0, -1) })
      persist(prev)
    },
    leave: () => {
      set({ match: null, history: [] })
      void saveSetting(CURRENT_KEY, null)
    },
  }
})
