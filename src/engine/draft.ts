// Booster draft: pack generation, bot picks, the Power rule and the pick/pass flow.
// Pure: no React, DOM, storage or Math.random. Randomness comes from the seeded RNG whose state
// is kept inside DraftState, so the same seed and actions always give the same draft.

import type { DraftAction } from './actions'
import { type Card, type ColorLetter, COLORS, cardColors, isLand } from './cards'
import { type Rng, createRng, shuffle } from './rng'

export type PowerRule = 'unlimited' | 'maxOnePerRound'

export interface DraftSettings {
  /** Human drafter names, 1–4. */
  humans: string[]
  /** Total seats at the table, 2–8. Bots fill the seats humans don't take. */
  seats: number
  powerRule: PowerRule
  /** Pick timer in seconds; 0 = off. */
  timerSeconds: number
  /** How many of every 24 packs are Power packs (1 Power card + 14 regular). Default 9. */
  powerPacksPer24: number
}

export const DEFAULT_SETTINGS: DraftSettings = {
  humans: ['Player 1', 'Player 2'],
  seats: 8,
  powerRule: 'maxOnePerRound',
  timerSeconds: 0,
  powerPacksPer24: 9,
}

export const PACK_SIZE = 15
export const ROUNDS = 3
/** Bots start favouring their colors from this pick on (1-based). */
export const COLOR_COMMIT_PICK = 6

export const BOT_NAMES = ['Luffy', 'Zoro', 'Nami', 'Usopp', 'Sanji', 'Chopper', 'Robin', 'Franky', 'Brook', 'Jinbe']

export interface Seat {
  name: string
  kind: 'human' | 'bot'
  /** Card numbers in pick order. */
  picks: string[]
  /** Power cards taken in the current round (for the Power rule). */
  powerThisRound: number
}

export type DraftScreen = 'pass' | 'pick' | 'done'

export interface DraftState {
  id: string
  seed: number
  settings: DraftSettings
  seats: Seat[]
  /** The pack currently in front of each seat. */
  holding: string[][]
  /** Packs not yet opened: unopened[round][seat]. Rounds already opened are left empty. */
  unopened: string[][][]
  /** 0-based round (pack 1–3 in the UI). */
  round: number
  /** 0-based pick within the round. */
  pick: number
  /** Which seats have already picked at this pick step. */
  pickedThisStep: boolean[]
  /** The human seat whose turn it is (who holds the computer), or null when the draft is over. */
  holder: number | null
  screen: DraftScreen
  rngState: number
  log: string[]
}

export type CardIndex = Record<string, Card>

export function indexCards(cards: Card[]): CardIndex {
  return Object.fromEntries(cards.map((c) => [c.num, c]))
}

/** Seat humans evenly around the table: with 8 seats and 2 humans they sit at 0 and 4. */
export function humanSeatPositions(humans: number, seats: number): number[] {
  return Array.from({ length: humans }, (_, i) => Math.floor((i * seats) / humans))
}

export function powerPackCount(totalPacks: number, per24: number): number {
  return Math.max(0, Math.min(9, Math.round((per24 * totalPacks) / 24)))
}

/** Build every pack for the draft. Returns packs in opening order: packs[round][seat]. */
export function generatePacks(cards: Card[], seats: number, per24: number, rng: Rng): string[][][] {
  const total = seats * ROUNDS
  const power = shuffle(
    cards.filter((c) => c.power).map((c) => c.num),
    rng,
  )
  const regular = shuffle(
    cards.filter((c) => !c.power).map((c) => c.num),
    rng,
  )
  const nPower = Math.min(powerPackCount(total, per24), power.length)
  const powerSlots = new Set(shuffle([...Array(total).keys()], rng).slice(0, nPower))
  let p = 0
  let r = 0
  const flat: string[][] = []
  for (let i = 0; i < total; i++) {
    const pack: string[] = []
    if (powerSlots.has(i)) pack.push(power[p++] as string)
    while (pack.length < PACK_SIZE) {
      const next = regular[r++]
      if (next === undefined) throw new Error('Not enough cards in the cube for this many seats')
      pack.push(next)
    }
    flat.push(shuffle(pack, rng))
  }
  return Array.from({ length: ROUNDS }, (_, round) => flat.slice(round * seats, round * seats + seats))
}

export function createDraft(cards: Card[], settings: DraftSettings, seed: number, id: string): DraftState {
  const humans = settings.humans.map((h) => h.trim()).filter(Boolean)
  if (humans.length < 1 || humans.length > 4) throw new Error('A draft needs 1–4 human drafters')
  if (settings.seats < Math.max(2, humans.length) || settings.seats > 8) throw new Error('Seats must be 2–8')
  const rng = createRng(seed)
  const unopened = generatePacks(cards, settings.seats, settings.powerPacksPer24, rng)
  const humanAt = humanSeatPositions(humans.length, settings.seats)
  let bot = 0
  const seats: Seat[] = Array.from({ length: settings.seats }, (_, i) => {
    const h = humanAt.indexOf(i)
    return h >= 0
      ? { name: humans[h] as string, kind: 'human', picks: [], powerThisRound: 0 }
      : { name: BOT_NAMES[bot++ % BOT_NAMES.length] as string, kind: 'bot', picks: [], powerThisRound: 0 }
  })
  const holding = unopened[0] as string[][]
  const state: DraftState = {
    id,
    seed,
    settings: { ...settings, humans },
    seats,
    holding,
    unopened: unopened.map((r, i) => (i === 0 ? [] : r)),
    round: 0,
    pick: 0,
    pickedThisStep: seats.map(() => false),
    holder: null,
    screen: 'pick',
    rngState: rng.state(),
    log: [`Draft started: ${humans.join(', ')} and ${settings.seats - humans.length} bots`],
  }
  return advance(state, indexCards(cards))
}

export function humanCount(state: DraftState): number {
  return state.seats.filter((s) => s.kind === 'human').length
}

/** +1 = pass left (to the next seat), −1 = pass right. Packs 1 and 3 go left, pack 2 right. */
export function passDirection(round: number): 1 | -1 {
  return round % 2 === 0 ? 1 : -1
}

/** The seat whose pack comes to `seat` this round. */
export function passesFrom(state: DraftState, seat: number): number {
  const n = state.seats.length
  return (seat - passDirection(state.round) + n) % n
}

export function canPick(state: DraftState, seat: number, num: string, cards: CardIndex): boolean {
  const pack = state.holding[seat]
  if (!pack || !pack.includes(num)) return false
  return !isPowerBlocked(state, seat, num, cards)
}

/** True when the Power rule stops this seat taking this card (it's greyed out in the UI). */
export function isPowerBlocked(state: DraftState, seat: number, num: string, cards: CardIndex): boolean {
  if (state.settings.powerRule !== 'maxOnePerRound') return false
  if (!cards[num]?.power) return false
  const s = state.seats[seat]
  const pack = state.holding[seat] ?? []
  // A Power card that's the last card in the pack must be taken, or the draft would stall.
  return !!s && s.powerThisRound >= 1 && pack.length > 1
}

export function legalPicks(state: DraftState, seat: number, cards: CardIndex): string[] {
  return (state.holding[seat] ?? []).filter((n) => canPick(state, seat, n, cards))
}

/** The two colors with the highest summed rating among a pool's picks (ties go in WUBRG order). */
export function topColors(picks: string[], cards: CardIndex): ColorLetter[] {
  const sum: Record<ColorLetter, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  for (const n of picks) {
    const c = cards[n]
    if (!c) continue
    for (const col of cardColors(c)) sum[col] += c.rating
  }
  return [...COLORS].sort((a, b) => sum[b] - sum[a] || COLORS.indexOf(a) - COLORS.indexOf(b)).slice(0, 2)
}

export function colorBonus(card: Card, picks: string[], cards: CardIndex): number {
  if (picks.length + 1 < COLOR_COMMIT_PICK) return 0
  const cols = cardColors(card)
  if (cols.length === 0 || isLand(card)) return 0.5
  const mine = topColors(picks, cards)
  return cols.every((c) => mine.includes(c)) ? 1.5 : -2
}

/** score = rating + colorBonus + powerBonus + noise (noise is ±0.5; pass 0 for no noise). */
export function scoreCard(card: Card, picks: string[], cards: CardIndex, noise: number): number {
  return card.rating + colorBonus(card, picks, cards) + (card.power ? 2 : 0) + noise
}

/** The card a bot (or the timer) takes for this seat. Uses and advances the RNG when `rng` is given. */
export function bestPick(state: DraftState, seat: number, cards: CardIndex, rng?: Rng): string {
  const picks = state.seats[seat]?.picks ?? []
  let best: string | undefined
  let bestScore = -Infinity
  for (const n of legalPicks(state, seat, cards)) {
    const card = cards[n]
    if (!card) continue
    const noise = rng ? rng.next() - 0.5 : 0
    const s = scoreCard(card, picks, cards, noise)
    if (s > bestScore) {
      bestScore = s
      best = n
    }
  }
  if (best === undefined) throw new Error(`Seat ${seat} has nothing to pick`)
  return best
}

function label(state: DraftState): string {
  return `P${state.round + 1}p${state.pick + 1}`
}

/** Take a card for a seat (no legality check; callers check). Returns new state. */
function takeCard(state: DraftState, seat: number, num: string, cards: CardIndex): DraftState {
  const holding = state.holding.map((p, i) => (i === seat ? p.filter((n) => n !== num) : p))
  const seats = state.seats.map((s, i) =>
    i === seat
      ? { ...s, picks: [...s.picks, num], powerThisRound: s.powerThisRound + (cards[num]?.power ? 1 : 0) }
      : s,
  )
  const pickedThisStep = state.pickedThisStep.map((p, i) => (i === seat ? true : p))
  return { ...state, holding, seats, pickedThisStep }
}

/**
 * Run the draft forward until a human has to act: bots pick, packs pass, rounds open.
 * Leaves `holder` on the next human who hasn't picked this step.
 */
function advance(state: DraftState, cards: CardIndex): DraftState {
  let s = state
  const rng = createRng(s.rngState)
  for (;;) {
    if (s.screen === 'done') break
    // Bots pick instantly.
    s.seats.forEach((seat, i) => {
      if (seat.kind === 'bot' && !s.pickedThisStep[i]) s = takeCard(s, i, bestPick(s, i, cards, rng), cards)
    })
    const next = s.seats.findIndex((seat, i) => seat.kind === 'human' && !s.pickedThisStep[i])
    if (next >= 0) {
      s = { ...s, holder: next, screen: humanCount(s) > 1 ? 'pass' : 'pick' }
      break
    }
    // Everyone has picked: pass the packs.
    const n = s.seats.length
    const dir = passDirection(s.round)
    const passed: string[][] = s.holding.map(() => [])
    s.holding.forEach((pack, i) => {
      passed[(i + dir + n) % n] = pack
    })
    s = { ...s, holding: passed, pick: s.pick + 1, pickedThisStep: s.seats.map(() => false) }
    if (s.pick >= PACK_SIZE) {
      const round = s.round + 1
      if (round >= ROUNDS) {
        s = { ...s, round: ROUNDS - 1, pick: PACK_SIZE - 1, holder: null, screen: 'done' }
        s = { ...s, log: [...s.log, 'Draft complete'] }
        break
      }
      s = {
        ...s,
        round,
        pick: 0,
        holding: s.unopened[round] as string[][],
        unopened: s.unopened.map((r, i) => (i === round ? [] : r)),
        seats: s.seats.map((seat) => ({ ...seat, powerThisRound: 0 })),
      }
    }
  }
  return { ...s, rngState: rng.state() }
}

export function draftReducer(state: DraftState, action: DraftAction, cards: CardIndex): DraftState {
  if (state.screen === 'done') return state
  switch (action.type) {
    case 'draft/ready': {
      if (state.screen !== 'pass' || action.seat !== state.holder) return state
      const name = state.seats[action.seat]?.name
      return { ...state, screen: 'pick', log: [...state.log, `${name} took the computer (${label(state)})`] }
    }
    case 'draft/pick':
    case 'draft/autoPick': {
      if (state.screen !== 'pick' || action.seat !== state.holder) return state
      const num = action.type === 'draft/pick' ? action.num : bestPick(state, action.seat, cards)
      if (!canPick(state, action.seat, num, cards)) return state
      const name = state.seats[action.seat]?.name
      const how = action.type === 'draft/autoPick' ? ' (timer)' : ''
      const entry = `${name} picked ${cards[num]?.name ?? num}${how} (${label(state)})`
      const taken = takeCard(state, action.seat, num, cards)
      return advance({ ...taken, log: [...taken.log, entry] }, cards)
    }
  }
}

/** Every card number currently anywhere in the draft (packs and pools). Used by tests. */
export function allDraftCards(state: DraftState): string[] {
  return [
    ...state.holding.flat(),
    ...state.unopened.flat(2),
    ...state.seats.flatMap((s) => s.picks),
  ]
}
