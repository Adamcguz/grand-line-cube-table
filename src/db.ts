import Dexie, { type EntityTable } from 'dexie'

import type { DraftState } from './engine/draft'
import type { Deck } from './engine/deck'
import type { Match } from './engine/match'

/** Generic key/value settings (filters, preferences, the current draft id). */
export interface SettingRow {
  key: string
  value: unknown
}

/** A saved draft: the state plus the one-step undo snapshot. Written after every action. */
export interface DraftRow {
  id: string
  state: DraftState
  undo: DraftState | null
  updatedAt: number
}

export interface DeckRow {
  id: string
  deck: Deck
  createdAt: number
  updatedAt: number
}

/** A saved match (with its current game), written after every action. */
export interface MatchRow {
  id: string
  match: Match
  updatedAt: number
}

export const db = new Dexie('grand-line-cube-table') as Dexie & {
  settings: EntityTable<SettingRow, 'key'>
  drafts: EntityTable<DraftRow, 'id'>
  decks: EntityTable<DeckRow, 'id'>
  matches: EntityTable<MatchRow, 'id'>
}

db.version(1).stores({
  settings: 'key',
})
db.version(2).stores({
  settings: 'key',
  drafts: 'id, updatedAt',
})
db.version(3).stores({
  settings: 'key',
  drafts: 'id, updatedAt',
  decks: 'id, createdAt',
})
db.version(4).stores({
  settings: 'key',
  drafts: 'id, updatedAt',
  decks: 'id, createdAt',
  matches: 'id, updatedAt',
})

export async function loadSetting<T>(key: string): Promise<T | undefined> {
  try {
    const row = await db.settings.get(key)
    return row?.value as T | undefined
  } catch {
    return undefined
  }
}

export async function saveSetting(key: string, value: unknown): Promise<void> {
  try {
    await db.settings.put({ key, value })
  } catch {
    // Private browsing or blocked storage: the app still works, it just won't remember.
  }
}

export async function saveDraft(row: DraftRow): Promise<void> {
  try {
    await db.drafts.put(row)
  } catch {
    // Storage blocked: the draft still runs, it just can't be resumed.
  }
}

export async function loadDraft(id: string): Promise<DraftRow | undefined> {
  try {
    return await db.drafts.get(id)
  } catch {
    return undefined
  }
}

export async function loadDecks(): Promise<DeckRow[]> {
  try {
    return await db.decks.orderBy('createdAt').toArray()
  } catch {
    return []
  }
}

export async function saveDeck(row: DeckRow): Promise<void> {
  try {
    await db.decks.put(row)
  } catch {
    // Storage blocked: the deck still works this session.
  }
}

export async function deleteDeck(id: string): Promise<void> {
  try {
    await db.decks.delete(id)
  } catch {
    // ignore
  }
}

export async function saveMatch(match: Match): Promise<void> {
  try {
    await db.matches.put({ id: match.id, match, updatedAt: Date.now() })
  } catch {
    // Storage blocked: the game still runs.
  }
}

export async function loadMatch(id: string): Promise<Match | undefined> {
  try {
    return (await db.matches.get(id))?.match
  } catch {
    return undefined
  }
}
