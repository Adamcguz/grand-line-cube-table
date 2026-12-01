import { parseCardData, type CardData } from '../engine/cards'

export async function loadCardData(): Promise<CardData> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/cards.json`)
  if (!res.ok) throw new Error(`Could not load cards.json (${res.status})`)
  return parseCardData(await res.json())
}
