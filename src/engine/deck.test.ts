import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type Card, isLand, parseCardData } from './cards'
import {
  type Deck,
  companionRule,
  costPips,
  createDeck,
  createTestDeck,
  isTestDeck,
  deckFromParsed,
  deckProblems,
  deckReducer,
  deckStats,
  deckWarnings,
  exportDeck,
  mainCount,
  parseDeckText,
  sideboard,
  suggestBasics,
} from './deck'
import { DEFAULT_SETTINGS, createDraft, draftReducer, indexCards, legalPicks } from './draft'

const cards = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8'))).cards
const index = indexCards(cards)
const byName = (n: string) => cards.find((c) => c.name.startsWith(n)) as Card
const kureha = byName('Dr. Kureha')
const pappag = byName('Pappag')

const nonPerm = (c: Card) => /\b(Instant|Sorcery)\b/.test(c.type)
const lowPerms = cards.filter((c) => !c.power && !nonPerm(c) && !isLand(c) && c.manaValue <= 2 && c !== kureha)
const threeDropCreature = cards.find((c) => /Creature/.test(c.type) && c.manaValue === 3 && c !== kureha && c !== pappag) as Card
const threeDropSpell = cards.find((c) => nonPerm(c) && c.manaValue === 3) as Card

/** A legal 40-card Kureha deck: 23 cheap permanents + 17 basics, Kureha in the companion slot. */
function kurehaDeck(): Deck {
  const main = lowPerms.slice(0, 23).map((c) => c.num)
  let d = createDeck({
    id: 'k',
    name: 'Kureha',
    owner: 'Adam',
    source: 'import',
    pool: [...main, kureha.num, threeDropCreature.num, threeDropSpell.num],
    main,
    basics: { W: 9, U: 0, B: 8, R: 0, G: 0 },
  })
  d = deckReducer(d, { type: 'deck/move', num: kureha.num, to: 'companion' }, index)
  return d
}

function draftedPool(seed = 4): string[] {
  let s = createDraft(cards, { ...DEFAULT_SETTINGS, humans: ['Solo'] }, seed, 'x')
  while (s.screen !== 'done') {
    s = draftReducer(s, { type: 'draft/pick', seat: 0, num: legalPicks(s, 0, index)[0]! }, index)
  }
  return s.seats[0]!.picks
}

describe('moving cards', () => {
  it('keeps pool = main + sideboard + companion with no duplicates', () => {
    const pool = draftedPool()
    let d = createDeck({ id: 'd', name: 'D', owner: 'A', source: 'import', pool })
    expect(sideboard(d)).toEqual(pool)
    for (const n of pool.slice(0, 20)) d = deckReducer(d, { type: 'deck/move', num: n, to: 'main' }, index)
    d = deckReducer(d, { type: 'deck/move', num: pool[0]!, to: 'side' }, index)
    d = deckReducer(d, { type: 'deck/move', num: pool[30]!, to: 'companion' }, index)
    const all = [...d.main, ...sideboard(d), d.companion!]
    expect(all.sort()).toEqual([...pool].sort())
    expect(d.main).toHaveLength(19)
    // Companion only comes from the sideboard.
    expect(deckReducer(d, { type: 'deck/move', num: d.main[0]!, to: 'companion' }, index)).toBe(d)
    // A card not in the pool can't be moved in.
    const outsider = cards.find((c) => !pool.includes(c.num))!.num
    expect(deckReducer(d, { type: 'deck/move', num: outsider, to: 'main' }, index)).toBe(d)
  })

  it('a new companion sends the old one back to the sideboard', () => {
    let d = kurehaDeck()
    d = { ...d, pool: [...d.pool, pappag.num] }
    d = deckReducer(d, { type: 'deck/move', num: pappag.num, to: 'companion' }, index)
    expect(d.companion).toBe(pappag.num)
    expect(sideboard(d)).toContain(kureha.num)
  })

  it('every action logs, and a locked deck refuses changes', () => {
    let d = kurehaDeck()
    const n = d.log.length
    d = deckReducer(d, { type: 'deck/setBasic', color: 'W', count: 10 }, index)
    expect(d.log).toHaveLength(n + 1)
    d = deckReducer(d, { type: 'deck/setBasic', color: 'W', count: 9 }, index)
    d = deckReducer(d, { type: 'deck/lock' }, index)
    expect(d.locked).toBe(true)
    expect(d.log.at(-1)).toBe('Deck locked')
    for (const a of [
      { type: 'deck/move', num: d.main[0]!, to: 'side' },
      { type: 'deck/setBasic', color: 'W', count: 3 },
      { type: 'deck/autoLands' },
    ] as const) {
      expect(deckReducer(d, a, index)).toBe(d)
    }
    d = deckReducer(d, { type: 'deck/unlock' }, index)
    expect(d.locked).toBe(false)
  })
})

describe('deck checks', () => {
  it('a deck under 40 cannot lock; 40 can; over 40 warns', () => {
    let d = kurehaDeck()
    expect(mainCount(d)).toBe(40)
    expect(deckProblems(d, index)).toEqual([])
    const short = deckReducer(d, { type: 'deck/setBasic', color: 'W', count: 8 }, index)
    expect(deckProblems(short, index)[0]!.message).toMatch(/39 cards/)
    expect(deckReducer(short, { type: 'deck/lock' }, index).locked).toBe(false)
    d = deckReducer(d, { type: 'deck/setBasic', color: 'W', count: 10 }, index)
    expect(deckWarnings(d, index)[0]).toMatch(/41 cards/)
    expect(deckReducer(d, { type: 'deck/lock' }, index).locked).toBe(true)
  })

  it('reads companion conditions from card text', () => {
    expect(companionRule(kureha)).toEqual({ kind: 'maxPermanentMV', max: 2 })
    expect(companionRule(pappag)).toEqual({ kind: 'uniqueNonlandNames' })
    expect(companionRule(threeDropSpell)).toBeNull()
  })

  it('a Kureha deck with a 3-drop permanent cannot be locked', () => {
    let d = kurehaDeck()
    d = deckReducer(d, { type: 'deck/move', num: d.main[0]!, to: 'side' }, index)
    d = deckReducer(d, { type: 'deck/move', num: threeDropCreature.num, to: 'main' }, index)
    expect(mainCount(d)).toBe(40)
    const problems = deckProblems(d, index)
    expect(problems).toHaveLength(1)
    expect(problems[0]!.cards).toEqual([threeDropCreature.num])
    expect(problems[0]!.message).toBe('Dr. Kureha: 1 permanent over mana value 2.')
    expect(deckReducer(d, { type: 'deck/lock' }, index).locked).toBe(false)

    // A 3-mana instant or sorcery is fine: it isn't a permanent.
    d = deckReducer(d, { type: 'deck/move', num: threeDropCreature.num, to: 'side' }, index)
    d = deckReducer(d, { type: 'deck/move', num: threeDropSpell.num, to: 'main' }, index)
    expect(deckProblems(d, index)).toEqual([])
    expect(deckReducer(d, { type: 'deck/lock' }, index).locked).toBe(true)
  })

  it('Pappag passes on a singleton deck', () => {
    let d = createDeck({ id: 'p', name: 'P', owner: 'A', source: 'import', pool: [...lowPerms.slice(0, 23).map((c) => c.num), pappag.num], main: lowPerms.slice(0, 23).map((c) => c.num), basics: { W: 0, U: 0, B: 0, R: 17, G: 0 } })
    d = deckReducer(d, { type: 'deck/move', num: pappag.num, to: 'companion' }, index)
    expect(deckProblems(d, index)).toEqual([])
  })
})

describe('stats and auto lands', () => {
  it('counts pips, including hybrid and Phyrexian', () => {
    expect(costPips('{1}{W}{B}')).toEqual({ W: 1, U: 0, B: 1, R: 0, G: 0 })
    expect(costPips('{B/G}{B/G}')).toEqual({ W: 0, U: 0, B: 1, R: 0, G: 1 })
    expect(costPips('{2}{U/P}')).toEqual({ W: 0, U: 1, B: 0, R: 0, G: 0 })
  })

  it('suggests 17 lands minus nonbasic lands, split by pips', () => {
    const white = cards.filter((c) => c.color === 'W' && !isLand(c)).slice(0, 15)
    const red = cards.filter((c) => c.color === 'R' && !isLand(c)).slice(0, 5)
    const land = cards.find((c) => isLand(c))!
    const main = [...white, ...red, land].map((c) => c.num)
    const d = createDeck({ id: 'a', name: 'A', owner: 'A', source: 'import', pool: main, main })
    const s = suggestBasics(d, index)
    expect(s.W + s.U + s.B + s.R + s.G).toBe(16)
    expect(s.W).toBeGreaterThan(s.R)
    expect(s.U + s.B + s.G).toBe(0)
    const after = deckReducer(d, { type: 'deck/autoLands' }, index)
    expect(after.basics).toEqual(s)
    const stats = deckStats(after, index)
    expect(stats.lands).toBe(17)
    expect(stats.creatures + stats.spells).toBe(20)
    expect(stats.curve.reduce((a, b) => a + b, 0)).toBe(20)
  })
})

describe('text export and import', () => {
  it('exported text re-imports identically', () => {
    const pool = draftedPool(9)
    let d = createDeck({ id: 'x', name: 'X', owner: 'A', source: 'import', pool })
    for (const n of pool.slice(0, 23)) d = deckReducer(d, { type: 'deck/move', num: n, to: 'main' }, index)
    d = deckReducer(d, { type: 'deck/move', num: pool[40]!, to: 'companion' }, index)
    d = deckReducer(d, { type: 'deck/autoLands' }, index)
    const text = exportDeck(d, index)
    const parsed = parseDeckText(text, cards)
    expect(parsed.unknown).toEqual([])
    const again = deckFromParsed(parsed, { id: 'y', name: 'Y', owner: 'A' })
    expect([...again.main].sort()).toEqual([...d.main].sort())
    expect(sideboard(again).sort()).toEqual(sideboard(d).sort())
    expect(again.companion).toBe(d.companion)
    expect(again.basics).toEqual(d.basics)
    expect(exportDeck(again, index)).toBe(text)
  })

  it('matches names without accents or case, and reads Draftmancer/MTGA lines', () => {
    const text = [
      'Deck',
      '1 senor pink, hard-boiled',
      '1x Bell-mere, Cocoyasi Mother (GLC) 12',
      `1 ${kureha.name} (GLC) 379`,
      '8 Island',
      '',
      'Sideboard',
      '1 Not A Real Card',
      `1 ${pappag.name}`,
    ].join('\n')
    const p = parseDeckText(text, cards)
    expect(p.main.map((n) => index[n]!.name)).toEqual([
      'Señor Pink, Hard-Boiled',
      'Bell-mère, Cocoyasi Mother',
      kureha.name,
    ])
    expect(p.basics.U).toBe(8)
    expect(p.side).toEqual([pappag.num])
    expect(p.unknown).toEqual(['1 Not A Real Card'])
  })
})

describe('test decks from the whole cube (Milestone 7)', () => {
  it('every cube card is available once; the usual checks apply; export leaves out the rest of the cube', () => {
    let d = createTestDeck({ id: 't', name: 'Test', owner: 'Adam', cards: cards.map((c) => c.num) })
    expect(isTestDeck(d)).toBe(true)
    expect(sideboard(d)).toHaveLength(540)
    expect(deckProblems(d, index).some((p) => /40/.test(p.message))).toBe(true)
    const picks = lowPerms.slice(0, 23).map((c) => c.num)
    for (const num of picks) d = deckReducer(d, { type: 'deck/move', num, to: 'main' }, index)
    d = deckReducer(d, { type: 'deck/move', num: picks[0]!, to: 'main' }, index) // already in: still one copy
    expect(d.main.filter((n) => n === picks[0])).toHaveLength(1)
    d = deckReducer(d, { type: 'deck/setBasic', color: 'R', count: 17 }, index)
    expect(mainCount(d)).toBe(40)
    expect(deckProblems(d, index)).toEqual([])
    expect(sideboard(d)).toHaveLength(540 - 23)
    expect(exportDeck(d, index)).not.toMatch(/Sideboard/)
    d = deckReducer(d, { type: 'deck/lock' }, index)
    expect(d.locked).toBe(true)
  })
})
