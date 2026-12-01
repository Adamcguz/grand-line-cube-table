// Pure card-data helpers. No React, DOM or storage here.

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Mythic'
export type ColorLetter = 'W' | 'U' | 'B' | 'R' | 'G'

export interface Card {
  num: string
  name: string
  cost: string
  manaValue: number
  color: string
  type: string
  pt: string
  text: string
  rarity: Rarity
  rating: number
  power: boolean
  flavor?: string
  crews?: string[]
}

export interface CardData {
  version: string
  imageBase: string
  imageFallbackBase: string
  cardBack: string
  cards: Card[]
}

export const EXPECTED_CARD_COUNT = 540
export const COLORS: ColorLetter[] = ['W', 'U', 'B', 'R', 'G']
export const RARITIES: Rarity[] = ['Common', 'Uncommon', 'Rare', 'Mythic']

/** Validate raw cards.json content and return it typed. Throws with a readable message on bad data. */
export function parseCardData(raw: unknown): CardData {
  if (!raw || typeof raw !== 'object') throw new Error('cards.json is not an object')
  const data = raw as Partial<CardData>
  if (!Array.isArray(data.cards)) throw new Error('cards.json has no cards array')
  for (const key of ['imageBase', 'imageFallbackBase', 'cardBack'] as const) {
    if (typeof data[key] !== 'string') throw new Error(`cards.json is missing ${key}`)
  }
  const seen = new Set<string>()
  data.cards.forEach((c, i) => {
    if (!/^\d{3}$/.test(String(c?.num))) throw new Error(`card #${i} has a bad num: ${c?.num}`)
    if (seen.has(c.num)) throw new Error(`duplicate card num ${c.num}`)
    seen.add(c.num)
    if (!c.name || typeof c.type !== 'string') throw new Error(`card ${c.num} is missing name or type`)
    if (typeof c.rating !== 'number') throw new Error(`card ${c.num} has no rating`)
  })
  return data as CardData
}

export function imageUrl(card: Pick<Card, 'num'>, base: string): string {
  return `${base}${card.num}.jpg`
}

/**
 * The card back lives at the root of the image repo, one folder above `cards/`
 * (e.g. …/grand-line-cube@main/back.jpg), so it resolves against the parent of the image base.
 */
export function cardBackUrl(base: string, cardBack: string): string {
  return new URL(`../${cardBack}`, base).href
}

export function cardColors(card: Pick<Card, 'color'>): ColorLetter[] {
  return COLORS.filter((c) => card.color.includes(c))
}

export function isLand(card: Pick<Card, 'type'>): boolean {
  return /\bLand\b/.test(card.type)
}

/** Main card types shown in filters, in display order. */
export const CARD_TYPES = ['Creature', 'Planeswalker', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land'] as const
export type CardTypeFilter = (typeof CARD_TYPES)[number]

export type ColorFilter = ColorLetter | 'C' | 'M'

export interface CardQuery {
  text: string
  /** Card matches if it has ANY selected color. 'C' = colorless, 'M' = multicolor. */
  colors: ColorFilter[]
  types: CardTypeFilter[]
  /** Mana values to include; 7 means 7 or more. */
  manaValues: number[]
  rarities: Rarity[]
  powerOnly: boolean
}

export const EMPTY_QUERY: CardQuery = {
  text: '',
  colors: [],
  types: [],
  manaValues: [],
  rarities: [],
  powerOnly: false,
}

export function matchesQuery(card: Card, q: CardQuery): boolean {
  if (q.powerOnly && !card.power) return false
  if (q.rarities.length && !q.rarities.includes(card.rarity)) return false
  if (q.manaValues.length) {
    const mv = Math.min(card.manaValue, 7)
    if (!q.manaValues.includes(mv)) return false
  }
  if (q.types.length && !q.types.some((t) => new RegExp(`\\b${t}\\b`).test(card.type))) return false
  if (q.colors.length) {
    const cs = cardColors(card)
    const ok = q.colors.some((f) =>
      f === 'C' ? cs.length === 0 : f === 'M' ? cs.length > 1 : cs.includes(f),
    )
    if (!ok) return false
  }
  const text = q.text.trim().toLowerCase()
  if (text) {
    const hay = `${card.name}\n${card.type}\n${card.text}`.toLowerCase()
    if (!text.split(/\s+/).every((word) => hay.includes(word))) return false
  }
  return true
}

export function filterCards(cards: Card[], q: CardQuery): Card[] {
  return cards.filter((c) => matchesQuery(c, q))
}

export type CardSort = 'number' | 'name' | 'manaValue' | 'rating'

export function sortCards(cards: Card[], by: CardSort): Card[] {
  const out = [...cards]
  switch (by) {
    case 'name':
      return out.sort((a, b) => a.name.localeCompare(b.name))
    case 'manaValue':
      return out.sort((a, b) => a.manaValue - b.manaValue || a.num.localeCompare(b.num))
    case 'rating':
      return out.sort((a, b) => b.rating - a.rating || a.num.localeCompare(b.num))
    default:
      return out.sort((a, b) => a.num.localeCompare(b.num))
  }
}
