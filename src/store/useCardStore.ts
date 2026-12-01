import { create } from 'zustand'
import { EMPTY_QUERY, type CardData, type CardQuery, type CardSort } from '../engine/cards'
import { loadCardData } from '../data/loadCards'
import { loadSetting, saveSetting } from '../db'

interface BrowserPrefs {
  query: CardQuery
  sort: CardSort
}

interface CardStore {
  data: CardData | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  query: CardQuery
  sort: CardSort
  load: () => Promise<void>
  setQuery: (patch: Partial<CardQuery>) => void
  setSort: (sort: CardSort) => void
  resetQuery: () => void
}

const PREFS_KEY = 'browser-prefs'

export const useCardStore = create<CardStore>((set, get) => {
  const persist = () => {
    const { query, sort } = get()
    void saveSetting(PREFS_KEY, { query, sort } satisfies BrowserPrefs)
  }
  return {
    data: null,
    status: 'idle',
    error: null,
    query: EMPTY_QUERY,
    sort: 'number',
    load: async () => {
      if (get().status === 'loading' || get().status === 'ready') return
      set({ status: 'loading', error: null })
      try {
        const [data, prefs] = await Promise.all([loadCardData(), loadSetting<BrowserPrefs>(PREFS_KEY)])
        set({
          data,
          status: 'ready',
          ...(prefs ? { query: { ...EMPTY_QUERY, ...prefs.query }, sort: prefs.sort } : {}),
        })
      } catch (e) {
        set({ status: 'error', error: e instanceof Error ? e.message : String(e) })
      }
    },
    setQuery: (patch) => {
      set({ query: { ...get().query, ...patch } })
      persist()
    },
    setSort: (sort) => {
      set({ sort })
      persist()
    },
    resetQuery: () => {
      set({ query: EMPTY_QUERY })
      persist()
    },
  }
})
