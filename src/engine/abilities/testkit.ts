// Test helpers for card scripts (used by *.test.ts only; tree-shaken from the app).

import type { GameAction } from '../actions'
import type { Card } from '../cards'
import { type CardInstance, type GameState, type P, type Zone, createGame, internals, visibleTo } from '../game'
import { playReducer } from './engine'

export type Cards = Record<string, Card>

const EMPTY = { main: [], side: [], companion: null, basics: { W: 0, U: 0, B: 0, R: 0, G: 0 } }

/** An empty two-player game on turn 2, Adam (0) active and holding the computer, in main phase 1. */
export function table(cards: Cards): GameState {
  const s = createGame({ id: 't', seed: 7, names: ['Adam', 'Claude'], decks: [EMPTY, EMPTY], chooser: 0, freeMulligan: false }, cards)
  s.stage = 'playing'
  s.turn = 2
  s.active = 0
  s.starter = 1
  s.phase = 'main1'
  s.holder = 0
  s.screen = 'table'
  s.players[0].kept = true
  s.players[1].kept = true
  // Card tests check what cards do; the hand-off flow has its own tests (flow.test.ts).
  s.autoHandoffs = false
  s.enforceMana = false // card tests cast freely; mana is tested in mana.test.ts
  return s
}

/** Put a card straight into a zone (no events). `num` may be a basic like 'basic:B'. */
export function put(s: GameState, cards: Cards, num: string, owner: P, zone: Zone, opts: Partial<CardInstance> = {}): string {
  const base = num.startsWith('basic:') ? { basic: num.slice(6) as CardInstance['basic'] } : { num }
  const c = internals.makeInstance(s, { ...base, owner, zone, ...opts }, cards)
  s.cards[c.iid] = c
  s.players[c.zone === 'battlefield' ? c.controller : owner].zones[zone].push(c.iid)
  return c.iid
}

/** Fill a library with basics so draws work. */
export function library(s: GameState, cards: Cards, p: P, n = 10, basic = 'B') {
  for (let i = 0; i < n; i++) put(s, cards, `basic:${basic}`, p, 'library')
}

export function play(s: GameState, a: GameAction, cards: Cards): GameState {
  return playReducer(s, a, cards)
}

/** Dismiss a pass screen if one is up. */
export function ready(s: GameState, cards: Cards): GameState {
  return s.screen === 'pass' ? playReducer(s, { type: 'game/ready' }, cards) : s
}

/** Answer the waiting question (after any pass screen). */
export function answer(s: GameState, value: unknown, cards: Cards): GameState {
  return playReducer(ready(s, cards), { type: 'game/answer', value }, cards)
}

export const zone = (s: GameState, p: P, z: Zone) => s.players[p].zones[z]
export const where = (s: GameState, iid: string) => s.cards[iid]?.zone
export { visibleTo }
