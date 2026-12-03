// Helpers for golden card tests (test files only: reads cards.json from disk).
import { readFileSync } from 'node:fs'
import { expect } from 'vitest'
import { parseCardData } from '../cards'
import { indexCards } from '../draft'
import { type Ask, type GameState, type P, type Zone, checkIntegrity } from '../game'
import { formatPool } from '../mana'
import { derived } from './engine'
import { answer, library, play, put, ready, table, where, zone } from './testkit'

export const list = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8'))).cards
export const cards = indexCards(list)

/** Card number by exact name or the part before the comma ("Kaku" → "Kaku, CP0 Giraffe"). */
export const N = (name: string) => {
  const exact = list.filter((c) => c.name === name)
  const hits = exact.length ? exact : list.filter((c) => c.name.startsWith(`${name},`))
  if (hits.length !== 1) throw new Error(`"${name}" matches ${hits.map((c) => c.name).join(', ') || 'nothing'}`)
  return hits[0]!.num
}

export const act = (s: GameState, a: Parameters<typeof play>[1]) => play(s, a, cards)
export const ans = (s: GameState, v: unknown) => answer(s, v, cards)
export const ok = (s: GameState) => {
  expect(checkIntegrity(s)).toEqual([])
  expect(s.log.filter((l) => l.text.includes('Script error'))).toEqual([])
}
export const tokens = (s: GameState, p: P, name?: string) => zone(s, p, 'battlefield').filter((i) => s.cards[i]!.isToken && (!name || s.cards[i]!.spec?.name === name))
export const d = (s: GameState, iid: string) => derived(s, iid, cards)
export const pt = (s: GameState, iid: string) => `${d(s, iid).power}/${d(s, iid).toughness}`
export const life = (s: GameState, p: P) => s.players[p].life
/** A player's floating mana, e.g. "{U}{U}{R}" (Milestone 8). */
export const pool = (s: GameState, p: P = 0) => formatPool(s.players[p].pool)
export const lastLog = (s: GameState, n = 1) => s.log.slice(-n).map((l) => l.text).join('\n')

/** A fresh table (Adam active, main 1) with `lib` basics in each library. */
export const fresh = (lib = 10) => {
  const s = table(cards)
  library(s, cards, 0, lib)
  library(s, cards, 1, lib)
  return s
}
/** Put a card (by name or num) into a zone without events. */
export const P_ = (s: GameState, name: string, p: P = 0, z: Zone = 'battlefield', opts = {}) => put(s, cards, /^\d{3}$|^basic:/.test(name) ? name : N(name), p, z, opts)

/** Play a permanent from hand onto the battlefield (land drop or resolved spell). */
export const enter = (s: GameState, name: string, p: P = 0) => {
  const iid = P_(s, name, p, 'hand')
  return { s: act(s, { type: 'game/move', iid, to: 'battlefield' }), iid }
}
/** Cast from hand: answer target questions, resolve, answer resolve questions. */
export const cast = (s: GameState, name: string, targetAnswers: unknown[] = [], resolveAnswers: unknown[] = []) => {
  const iid = P_(s, name, s.holder, 'hand')
  s = act(s, { type: 'game/cast', iid })
  for (const a of targetAnswers) s = ans(s, a)
  s = act(s, { type: 'game/resolve', iid })
  for (const a of resolveAnswers) s = ans(s, a)
  return { s: ready(s, cards), iid }
}
/** Activate an ability by id and answer its questions. */
export const use = (s: GameState, iid: string, ability: string, answers: unknown[] = []) => {
  s = act(s, { type: 'game/activate', iid, ability })
  for (const a of answers) s = ans(s, a)
  return ready(s, cards)
}
/** Answer a series of questions. */
export const answerAll = (s: GameState, answers: unknown[]) => {
  for (const a of answers) s = ans(s, a)
  return ready(s, cards)
}
/** Go to a phase (fires phase triggers). */
export const phase = (s: GameState, ph: GameState['phase']) => act(s, { type: 'game/setPhase', phase: ph })
/** Deal combat damage. */
export const hit = (s: GameState, source: string, target: string, amount: number) =>
  act(s, { type: 'game/combatDamage', assignments: [{ source, target, amount, step: 2 }] })
/** Move a card (fires events). */
export const mv = (s: GameState, iid: string, to: Zone) => act(s, { type: 'game/move', iid, to })

/** A default answer for any question (first option, the minimum cards, yes…). */
export function defaultAnswer(ask: Ask, variant = 0): unknown {
  switch (ask.kind) {
    case 'target':
      return ask.options[variant % ask.options.length] ?? null
    case 'cards':
      return ask.options.slice(0, Math.max(ask.min, variant ? 0 : Math.min(1, ask.max)))
    case 'mode':
      return variant % ask.labels.length
    case 'yesNo':
      return variant === 0
    case 'number':
      return variant ? ask.min : ask.max
    case 'divide':
      return ask.targets.map((_, i) => (i === 0 ? ask.amount : 0))
    case 'piles':
      return ask.options.slice(0, Math.ceil(ask.options.length / 2))
    case 'arrange':
      return { top: ask.options, bottom: [], graveyard: [], hand: [] }
    case 'color':
      return ask.options[variant % ask.options.length]
  }
}

/** Answer every waiting question with defaults. */
export function settleAll(s: GameState, variant = 0, max = 40): GameState {
  for (let i = 0; i < max && s.pending; i++) s = ans(s, defaultAnswer(s.pending.ask, variant))
  return ready(s, cards)
}

export { where, zone, put, ready }

/** The Milestone 6 batch a card belongs to. */
export type Group = 'W' | 'U' | 'B' | 'R' | 'G' | 'Multi' | 'Artifact' | 'Land'
export const groupOf = (c: { type: string; color: string }): Group =>
  /\bLand\b/.test(c.type) ? 'Land' : !c.color ? 'Artifact' : c.color.length > 1 ? 'Multi' : (c.color as Group)

/** End the turn and dismiss the pass screen for the next player. */
export const endTurn = (s: GameState, times = 1) => {
  for (let i = 0; i < times; i++) s = ready(act(s, { type: 'game/endTurn' }), cards)
  return s
}
