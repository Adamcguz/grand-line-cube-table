import { create } from 'zustand'
import type { DeckAction } from '../engine/actions'
import type { Card } from '../engine/cards'
import { type CardIndex, type Deck, createDeck, createTestDeck, deckFromParsed, deckReducer, parseDeckText } from '../engine/deck'
import type { DraftState } from '../engine/draft'
import { deleteDeck, loadDecks, saveDeck } from '../db'

interface Entry {
  deck: Deck
  createdAt: number
}

interface DeckStore {
  entries: Entry[]
  /** Undo history per deck id (in memory only). */
  history: Record<string, Deck[]>
  cards: CardIndex
  cardList: Card[]
  loaded: boolean
  init: (cards: Card[]) => Promise<void>
  get: (id: string) => Deck | undefined
  dispatch: (id: string, action: DeckAction) => void
  undo: (id: string) => void
  /** One deck per human in the draft; running it twice doesn't make duplicates. Returns the deck ids. */
  createFromDraft: (draft: DraftState) => string[]
  importDeck: (text: string, owner: string, name: string) => { id: string | null; unknown: string[] }
  /** A deck built from the whole cube (Milestone 7). Returns its id. */
  createTest: (owner: string, name: string) => string
  remove: (id: string) => void
}

function newId(): string {
  return `k-${Date.now().toString(36)}-${Math.floor(Math.random() * 2 ** 32).toString(36)}`
}

export const useDeckStore = create<DeckStore>((set, get) => {
  const persist = (entry: Entry) =>
    void saveDeck({ id: entry.deck.id, deck: entry.deck, createdAt: entry.createdAt, updatedAt: Date.now() })
  const put = (deck: Deck) => {
    const entries = get().entries
    const i = entries.findIndex((e) => e.deck.id === deck.id)
    const entry = i >= 0 ? { ...(entries[i] as Entry), deck } : { deck, createdAt: Date.now() + entries.length }
    set({ entries: i >= 0 ? entries.map((e, j) => (j === i ? entry : e)) : [...entries, entry] })
    persist(entry)
  }
  return {
    entries: [],
    history: {},
    cards: {},
    cardList: [],
    loaded: false,
    init: async (cards) => {
      if (get().loaded) return
      const rows = await loadDecks()
      set({
        cards: Object.fromEntries(cards.map((c) => [c.num, c])),
        cardList: cards,
        loaded: true,
        entries: rows.map((r) => ({ deck: r.deck, createdAt: r.createdAt })),
      })
    },
    get: (id) => get().entries.find((e) => e.deck.id === id)?.deck,
    dispatch: (id, action) => {
      const deck = get().get(id)
      if (!deck) return
      const next = deckReducer(deck, action, get().cards)
      if (next === deck) return
      set({ history: { ...get().history, [id]: [...(get().history[id] ?? []), deck].slice(-100) } })
      put(next)
    },
    undo: (id) => {
      const stack = get().history[id] ?? []
      const prev = stack.at(-1)
      if (!prev) return
      set({ history: { ...get().history, [id]: stack.slice(0, -1) } })
      put(prev)
    },
    createFromDraft: (draft) => {
      const ids: string[] = []
      draft.seats.forEach((seat, i) => {
        if (seat.kind !== 'human') return
        const existing = get().entries.find(
          (e) => typeof e.deck.source === 'object' && e.deck.source.draftId === draft.id && e.deck.source.seat === i,
        )
        if (existing) {
          ids.push(existing.deck.id)
          return
        }
        const deck = createDeck({
          id: newId(),
          name: `${seat.name}'s draft deck`,
          owner: seat.name,
          source: { draftId: draft.id, seat: i },
          pool: seat.picks,
        })
        put(deck)
        ids.push(deck.id)
      })
      return ids
    },
    createTest: (owner, name) => {
      const deck = createTestDeck({ id: newId(), name: name.trim() || 'Test deck', owner: owner.trim() || 'Player', cards: get().cardList.map((c) => c.num) })
      put(deck)
      return deck.id
    },
    importDeck: (text, owner, name) => {
      const parsed = parseDeckText(text, get().cardList)
      if (parsed.main.length + parsed.side.length === 0 && !parsed.companion) return { id: null, unknown: parsed.unknown }
      const deck = deckFromParsed(parsed, { id: newId(), name: name.trim() || 'Imported deck', owner: owner.trim() || 'Player' })
      put(deck)
      return { id: deck.id, unknown: parsed.unknown }
    },
    remove: (id) => {
      set({ entries: get().entries.filter((e) => e.deck.id !== id) })
      void deleteDeck(id)
    },
  }
})
