import { create } from 'zustand'
import type { DraftAction } from '../engine/actions'
import { type CardIndex, type DraftSettings, type DraftState, createDraft, draftReducer, indexCards } from '../engine/draft'
import type { Card } from '../engine/cards'
import { loadDraft, loadSetting, saveDraft, saveSetting } from '../db'

const CURRENT_KEY = 'current-draft'

interface DraftStore {
  draft: DraftState | null
  /** State before the last human pick. Cleared when the next human clicks Ready (PRD: undo until then). */
  undoSnapshot: DraftState | null
  cards: CardIndex
  loaded: boolean
  /** Load the saved draft (if any) once the cube is loaded. */
  init: (cards: Card[]) => Promise<void>
  newDraft: (settings: DraftSettings) => void
  dispatch: (action: DraftAction) => void
  undo: () => void
  abandon: () => void
}

function randomSeed(): number {
  // Randomness is generated here, outside the pure engine, and passed in as a seed.
  return Math.floor(Math.random() * 2 ** 32)
}

function newId(): string {
  return `d-${Date.now().toString(36)}-${randomSeed().toString(36)}`
}

export const useDraftStore = create<DraftStore>((set, get) => {
  const persist = () => {
    const { draft, undoSnapshot } = get()
    if (!draft) return
    void saveDraft({ id: draft.id, state: draft, undo: undoSnapshot, updatedAt: Date.now() })
  }
  return {
    draft: null,
    undoSnapshot: null,
    cards: {},
    loaded: false,
    init: async (cards) => {
      if (get().loaded) return
      const index = indexCards(cards)
      const id = await loadSetting<string>(CURRENT_KEY)
      const row = id ? await loadDraft(id) : undefined
      set({ cards: index, loaded: true, draft: row?.state ?? null, undoSnapshot: row?.undo ?? null })
    },
    newDraft: (settings) => {
      const cards = Object.values(get().cards)
      const draft = createDraft(cards, settings, randomSeed(), newId())
      set({ draft, undoSnapshot: null })
      void saveSetting(CURRENT_KEY, draft.id)
      persist()
    },
    dispatch: (action) => {
      const { draft, cards, undoSnapshot } = get()
      if (!draft) return
      const next = draftReducer(draft, action, cards)
      if (next === draft) return
      let undo = undoSnapshot
      if (action.type === 'draft/pick' || action.type === 'draft/autoPick') undo = draft
      if (action.type === 'draft/ready') undo = null
      set({ draft: next, undoSnapshot: undo })
      persist()
    },
    undo: () => {
      const { undoSnapshot } = get()
      if (!undoSnapshot) return
      set({ draft: undoSnapshot, undoSnapshot: null })
      persist()
    },
    abandon: () => {
      set({ draft: null, undoSnapshot: null })
      void saveSetting(CURRENT_KEY, null)
    },
  }
})
