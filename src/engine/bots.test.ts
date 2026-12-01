import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type Card, cardColors, isLand, parseCardData } from './cards'
import {
  DEFAULT_SETTINGS,
  COLOR_COMMIT_PICK,
  type DraftState,
  colorBonus,
  createDraft,
  draftReducer,
  indexCards,
  legalPicks,
  scoreCard,
  topColors,
} from './draft'
import { createRng } from './rng'

const cards = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8'))).cards
const index = indexCards(cards)
const mono = (color: string) =>
  cards.filter((c) => c.color === color && !isLand(c) && !c.power).map((c) => c.num)
const find = (pred: (c: Card) => boolean) => cards.find(pred) as Card

const whiteCard = find((c) => c.color === 'W' && !isLand(c) && !c.power)
const blackCard = find((c) => c.color === 'B' && !isLand(c) && !c.power)
const wbCard = find((c) => c.color === 'WU' && !isLand(c))
const colorless = find((c) => c.color === '' && !isLand(c) && !c.power)

describe('bot scoring', () => {
  const wuPool = [...mono('W').slice(0, 3), ...mono('U').slice(0, 3)]

  it('picks 1–5 ignore color', () => {
    const fourPicks = wuPool.slice(0, 4)
    expect(colorBonus(blackCard, fourPicks, index)).toBe(0)
    expect(scoreCard(blackCard, fourPicks, index, 0)).toBe(blackCard.rating)
  })

  it(`from pick ${COLOR_COMMIT_PICK}: on-color +1.5, off-color −2, colorless +0.5`, () => {
    expect(topColors(wuPool, index).sort()).toEqual(['U', 'W'])
    expect(colorBonus(whiteCard, wuPool, index)).toBe(1.5)
    expect(colorBonus(wbCard, wuPool, index)).toBe(1.5)
    expect(colorBonus(blackCard, wuPool, index)).toBe(-2)
    expect(colorBonus(colorless, wuPool, index)).toBe(0.5)
  })

  it('Power cards get +2', () => {
    const power = find((c) => c.power)
    expect(scoreCard(power, [], index, 0)).toBe(power.rating + 2)
  })
})

describe('bots in a full draft', () => {
  // "Ends in two colors": every bot can build a deck from its top two colors plus colorless cards
  // (at least 30 of its 45 picks), and most of its colored picks after committing are on-color.
  it('end in two colors', () => {
    const ratios: number[] = []
    for (let seed = 1; seed <= 20; seed++) {
      let s: DraftState = createDraft(cards, { ...DEFAULT_SETTINGS, humans: ['A', 'B'] }, seed, 'x')
      const rng = createRng(seed * 31)
      while (s.screen !== 'done') {
        const seat = s.holder as number
        if (s.screen === 'pass') s = draftReducer(s, { type: 'draft/ready', seat }, index)
        else {
          const legal = legalPicks(s, seat, index)
          s = draftReducer(s, { type: 'draft/pick', seat, num: legal[rng.int(legal.length)]! }, index)
        }
      }
      for (const seat of s.seats.filter((x) => x.kind === 'bot')) {
        const top = topColors(seat.picks, index)
        const inColors = (c: Card) => cardColors(c).every((col) => top.includes(col))
        const pool = seat.picks.map((n) => index[n]!)
        expect(pool.filter(inColors).length).toBeGreaterThanOrEqual(30)
        const later = pool.slice(COLOR_COMMIT_PICK - 1).filter((c) => cardColors(c).length > 0)
        ratios.push(later.filter(inColors).length / later.length)
      }
    }
    const avg = ratios.reduce((a, b) => a + b, 0) / ratios.length
    expect(avg).toBeGreaterThanOrEqual(0.8)
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(0.6)
  })
})
