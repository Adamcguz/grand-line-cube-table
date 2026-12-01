import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  EMPTY_QUERY,
  EXPECTED_CARD_COUNT,
  filterCards,
  imageUrl,
  cardBackUrl,
  parseCardData,
  sortCards,
  type Card,
} from './cards'

const data = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8')))
const cards = data.cards
const byName = (n: string) => cards.find((c) => c.name === n) as Card

describe('cards.json', () => {
  it('has 540 unique cards with three-digit numbers', () => {
    expect(cards).toHaveLength(EXPECTED_CARD_COUNT)
    expect(new Set(cards.map((c) => c.num)).size).toBe(EXPECTED_CARD_COUNT)
    expect(cards.every((c) => /^\d{3}$/.test(c.num))).toBe(true)
  })

  it('marks exactly the Power Nine', () => {
    const power = cards.filter((c) => c.power).map((c) => c.name).sort()
    expect(power).toEqual(
      [
        "Ohara's Last Knowledge",
        "Roger's Treasure",
        "Toki's Time-Time Fruit",
        'Vivre Card of Big Mom',
        'Vivre Card of Kaido',
        'Vivre Card of Roger',
        'Vivre Card of Shanks',
        'Vivre Card of Whitebeard',
        'Void Century Reset',
      ].sort(),
    )
  })

  it('has ratings from 0 to 10', () => {
    expect(cards.every((c) => c.rating >= 0 && c.rating <= 10)).toBe(true)
  })

  it('rejects duplicate numbers', () => {
    const dup = { ...data, cards: [cards[0], cards[0]] }
    expect(() => parseCardData(dup)).toThrow(/duplicate/)
  })
})

describe('imageUrl', () => {
  it('joins the base and number', () => {
    expect(imageUrl({ num: '007' }, 'https://x/cards/')).toBe('https://x/cards/007.jpg')
  })
})

describe('filterCards', () => {
  it('returns everything for an empty query', () => {
    expect(filterCards(cards, EMPTY_QUERY)).toHaveLength(EXPECTED_CARD_COUNT)
  })

  it('searches name, type and text with every word', () => {
    const hits = filterCards(cards, { ...EMPTY_QUERY, text: 'kureha companion' })
    expect(hits.map((c) => c.name)).toContain('Dr. Kureha, Witch of Drum')
    expect(hits.every((c) => /companion/i.test(c.text))).toBe(true)
  })

  it('filters by color, colorless and multicolor', () => {
    const blue = filterCards(cards, { ...EMPTY_QUERY, colors: ['U'] })
    expect(blue.length).toBeGreaterThan(0)
    expect(blue.every((c) => c.color.includes('U'))).toBe(true)
    const colorless = filterCards(cards, { ...EMPTY_QUERY, colors: ['C'] })
    expect(colorless.every((c) => c.color === '')).toBe(true)
    const multi = filterCards(cards, { ...EMPTY_QUERY, colors: ['M'] })
    expect(multi.every((c) => c.color.length > 1)).toBe(true)
  })

  it('filters by type, mana value (7 = 7+), rarity and power', () => {
    const instants = filterCards(cards, { ...EMPTY_QUERY, types: ['Instant'] })
    expect(instants.every((c) => c.type.includes('Instant'))).toBe(true)
    const big = filterCards(cards, { ...EMPTY_QUERY, manaValues: [7] })
    expect(big.every((c) => c.manaValue >= 7)).toBe(true)
    const mythics = filterCards(cards, { ...EMPTY_QUERY, rarities: ['Mythic'] })
    expect(mythics.every((c) => c.rarity === 'Mythic')).toBe(true)
    expect(filterCards(cards, { ...EMPTY_QUERY, powerOnly: true })).toHaveLength(9)
  })
})

describe('sortCards', () => {
  it('sorts by rating, highest first', () => {
    const sorted = sortCards(cards, 'rating')
    expect((sorted[0] as Card).rating).toBeGreaterThanOrEqual((sorted.at(-1) as Card).rating)
  })

  it('sorts by mana value', () => {
    const sorted = sortCards(cards, 'manaValue')
    expect((sorted[0] as Card).manaValue).toBe(0)
    expect(byName("Roger's Treasure").manaValue).toBe(0)
  })
})

describe('card back', () => {
  it('resolves to the image repo root, next to the cards folder', () => {
    expect(cardBackUrl(data.imageBase, data.cardBack)).toBe('https://cdn.jsdelivr.net/gh/Adamcguz/grand-line-cube@main/back.jpg')
    expect(cardBackUrl(data.imageFallbackBase, data.cardBack)).toBe('https://raw.githubusercontent.com/Adamcguz/grand-line-cube/main/back.jpg')
  })
})
