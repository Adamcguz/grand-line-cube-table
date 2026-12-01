import Dexie, { type EntityTable } from 'dexie'

/** Generic key/value settings (filters, preferences). Drafts, decks and games get their own tables later. */
export interface SettingRow {
  key: string
  value: unknown
}

export const db = new Dexie('grand-line-cube-table') as Dexie & {
  settings: EntityTable<SettingRow, 'key'>
}

db.version(1).stores({
  settings: 'key',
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
