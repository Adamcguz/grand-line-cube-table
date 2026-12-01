import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCardData } from './cards'
import {
  DEFAULT_SETTINGS,
  PACK_SIZE,
  ROUNDS,
  type DraftSettings,
  type DraftState,
  allDraftCards,
  bestPick,
  canPick,
  createDraft,
  draftReducer,
  generatePacks,
  humanSeatPositions,
  indexCards,
  isPowerBlocked,
  legalPicks,
  passesFrom,
} from './draft'
import { createRng } from './rng'

const cards = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8'))).cards
const index = indexCards(cards)
const powerNums = new Set(cards.filter((c) => c.power).map((c) => c.num))

const settings = (over: Partial<DraftSettings> = {}): DraftSettings => ({
  ...DEFAULT_SETTINGS,
  humans: ['Adam', 'Bea'],
  ...over,
})

/** Play every human pick with `choose` (default: a random legal card) until the draft ends. */
function playOut(
  start: DraftState,
  seed = 1,
  choose?: (s: DraftState, seat: number) => string,
  onStep?: (before: DraftState, after: DraftState) => void,
): DraftState {
  const rng = createRng(seed)
  let s = start
  for (let guard = 0; s.screen !== 'done' && guard < 10_000; guard++) {
    const seat = s.holder as number
    const before = s
    if (s.screen === 'pass') s = draftReducer(s, { type: 'draft/ready', seat }, index)
    else {
      const legal = legalPicks(s, seat, index)
      const num = choose ? choose(s, seat) : (legal[rng.int(legal.length)] as string)
      s = draftReducer(s, { type: 'draft/pick', seat, num }, index)
    }
    expect(s).not.toBe(before)
    onStep?.(before, s)
  }
  return s
}

describe('pack generation', () => {
  it.each([2, 3, 4, 5, 6, 7, 8])('%i seats: 3 packs of 15 each, no repeats', (seats) => {
    const d = createDraft(cards, settings({ seats, humans: ['Adam'] }), 42, 'x')
    const nums = allDraftCards(d)
    expect(nums).toHaveLength(seats * ROUNDS * PACK_SIZE)
    expect(new Set(nums).size).toBe(nums.length)
  })

  it('8 seats: 24 packs, 9 Power packs, every Power card once, at most one per pack', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const packs = generatePacks(cards, 8, 9, createRng(seed)).flat()
      expect(packs).toHaveLength(24)
      expect(packs.every((p) => p.length === PACK_SIZE)).toBe(true)
      const withPower = packs.filter((p) => p.some((n) => powerNums.has(n)))
      expect(withPower).toHaveLength(9)
      expect(packs.every((p) => p.filter((n) => powerNums.has(n)).length <= 1)).toBe(true)
      expect(packs.flat().filter((n) => powerNums.has(n)).sort()).toEqual([...powerNums].sort())
    }
    // Fewer seats scale the Power packs down: 2 seats = 6 packs = round(9 * 6 / 24) = 2.
    const small = generatePacks(cards, 2, 9, createRng(1)).flat()
    expect(small.filter((p) => p.some((n) => powerNums.has(n)))).toHaveLength(2)
  })

  it('the same seed gives the same draft', () => {
    const a = playOut(createDraft(cards, settings(), 99, 'a'), 5)
    const b = playOut(createDraft(cards, settings(), 99, 'a'), 5)
    expect(a.seats.map((s) => s.picks)).toEqual(b.seats.map((s) => s.picks))
  })
})

describe('seating', () => {
  it('spreads humans evenly and names bots after the Straw Hats', () => {
    expect(humanSeatPositions(2, 8)).toEqual([0, 4])
    expect(humanSeatPositions(3, 6)).toEqual([0, 2, 4])
    const d = createDraft(cards, settings(), 1, 'x')
    expect(d.seats.map((s) => s.name)).toEqual(['Adam', 'Luffy', 'Zoro', 'Nami', 'Bea', 'Usopp', 'Sanji', 'Chopper'])
  })
})

describe('the pick flow', () => {
  it('two humans and six bots finish with 45 picks each and no repeats', () => {
    const end = playOut(createDraft(cards, settings(), 3, 'x'))
    expect(end.screen).toBe('done')
    expect(end.holder).toBeNull()
    for (const s of end.seats) expect(s.picks).toHaveLength(45)
    const all = end.seats.flatMap((s) => s.picks)
    expect(new Set(all).size).toBe(360)
  })

  it('shows a pass screen before every human pick when there are two humans', () => {
    let d = createDraft(cards, settings(), 3, 'x')
    expect(d.screen).toBe('pass')
    expect(d.holder).toBe(0)
    // Picking is refused until the player is ready.
    const num = d.holding[0]![0]!
    expect(draftReducer(d, { type: 'draft/pick', seat: 0, num }, index)).toBe(d)
    d = draftReducer(d, { type: 'draft/ready', seat: 0 }, index)
    expect(d.screen).toBe('pick')
    d = draftReducer(d, { type: 'draft/pick', seat: 0, num: legalPicks(d, 0, index)[0]! }, index)
    expect(d.screen).toBe('pass')
    expect(d.holder).toBe(4)
    // Only the holder can act.
    expect(draftReducer(d, { type: 'draft/ready', seat: 0 }, index)).toBe(d)
  })

  it('skips the pass screen with one human', () => {
    let d = createDraft(cards, settings({ humans: ['Solo'] }), 3, 'x')
    expect(d.screen).toBe('pick')
    d = draftReducer(d, { type: 'draft/pick', seat: 0, num: legalPicks(d, 0, index)[0]! }, index)
    expect(d.screen).toBe('pick')
    expect(d.pick).toBe(1)
  })

  it('passes left, right, left', () => {
    const d = createDraft(cards, settings(), 3, 'x')
    expect(passesFrom(d, 0)).toBe(7)
    expect(passesFrom({ ...d, round: 1 }, 0)).toBe(1)
    expect(passesFrom({ ...d, round: 2 }, 0)).toBe(7)
    // After everyone picks once in round 1, seat 1 holds what was seat 0's pack.
    let s = draftReducer(d, { type: 'draft/ready', seat: 0 }, index)
    const seat0Pack = s.holding[0]!
    const mine = seat0Pack[0]!
    s = draftReducer(s, { type: 'draft/pick', seat: 0, num: mine }, index)
    s = draftReducer(s, { type: 'draft/ready', seat: 4 }, index)
    s = draftReducer(s, { type: 'draft/pick', seat: 4, num: legalPicks(s, 4, index)[0]! }, index)
    expect(s.pick).toBe(1)
    // Seat 1 is a bot, so it has already taken its second pick from that pack.
    const botSecond = s.seats[1]!.picks[1]!
    expect([...s.holding[1]!, botSecond].sort()).toEqual(seat0Pack.filter((n) => n !== mine).sort())
  })

  it('the timer auto-pick takes the best legal card', () => {
    let d = createDraft(cards, settings({ humans: ['Solo'] }), 3, 'x')
    const expected = bestPick(d, 0, index)
    d = draftReducer(d, { type: 'draft/autoPick', seat: 0 }, index)
    expect(d.seats[0]!.picks).toEqual([expected])
    expect(d.log.at(-1)).toContain('(timer)')
  })

  it('appends a log entry for every action', () => {
    let d = createDraft(cards, settings(), 3, 'x')
    const n = d.log.length
    d = draftReducer(d, { type: 'draft/ready', seat: 0 }, index)
    expect(d.log).toHaveLength(n + 1)
    const num = legalPicks(d, 0, index)[0]!
    d = draftReducer(d, { type: 'draft/pick', seat: 0, num }, index)
    expect(d.log.at(-1)).toBe(`Adam picked ${index[num]!.name} (P1p1)`)
  })

  it('undo: restoring the previous snapshot gives back the same pack', () => {
    let d = createDraft(cards, settings(), 3, 'x')
    d = draftReducer(d, { type: 'draft/ready', seat: 0 }, index)
    const snapshot = structuredClone(d)
    const after = draftReducer(d, { type: 'draft/pick', seat: 0, num: d.holding[0]![0]! }, index)
    expect(after.seats[0]!.picks).toHaveLength(1)
    // The reducer never mutates its input, so the snapshot is still the pre-pick state.
    expect(d).toEqual(snapshot)
    expect(d.seats[0]!.picks).toHaveLength(0)
  })
})

describe('Power rule', () => {
  it('max 1 per round: no drafter ends a round with two Power cards unless forced', () => {
    for (let seed = 1; seed <= 15; seed++) {
      let forced = 0
      const greedyPower = (s: DraftState, seat: number) => {
        const legal = legalPicks(s, seat, index)
        return legal.find((n) => powerNums.has(n)) ?? (legal[0] as string)
      }
      const perRound: Record<string, number> = {}
      playOut(createDraft(cards, settings({ seats: 8 }), seed, 'x'), seed, greedyPower, (before, after) => {
        after.seats.forEach((seat, i) => {
          const added = seat.picks.slice(before.seats[i]!.picks.length)
          for (const n of added) {
            if (!powerNums.has(n)) continue
            // Which round did this pick happen in? Pick k (0-based) of a seat is in round floor(k/15).
            const k = seat.picks.indexOf(n)
            const key = `${i}:${Math.floor(k / PACK_SIZE)}`
            perRound[key] = (perRound[key] ?? 0) + 1
            if (k % PACK_SIZE === PACK_SIZE - 1) forced++
          }
        })
      })
      const over = Object.values(perRound).filter((v) => v > 1).length
      expect(over).toBeLessThanOrEqual(forced)
    }
  })

  it('greys out a second Power card, but not with Unlimited', () => {
    let d = createDraft(cards, settings({ humans: ['Solo'], seats: 2 }), 3, 'x')
    const power = [...powerNums][0]!
    const filler = d.holding[0]!.filter((n) => !powerNums.has(n)).slice(0, 2)
    d = {
      ...d,
      holding: [[power, ...filler], d.holding[1]!],
      seats: d.seats.map((s, i) => (i === 0 ? { ...s, powerThisRound: 1 } : s)),
    }
    expect(isPowerBlocked(d, 0, power, index)).toBe(true)
    expect(canPick(d, 0, power, index)).toBe(false)
    expect(draftReducer(d, { type: 'draft/pick', seat: 0, num: power }, index)).toBe(d)
    // As the last card in the pack it must be allowed.
    const last = { ...d, holding: [[power], d.holding[1]!] }
    expect(canPick(last, 0, power, index)).toBe(true)
    const unlimited = { ...d, settings: { ...d.settings, powerRule: 'unlimited' as const } }
    expect(canPick(unlimited, 0, power, index)).toBe(true)
  })
})
