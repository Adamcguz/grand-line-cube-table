// Smoke test for every card in the cube: play it, use its abilities, run a full turn with combat,
// then let it die — answering every question with defaults (two ways). Nothing may throw, leave a
// question hanging, break a zone, or log a script error.
import { describe, expect, it } from 'vitest'
import { isPermanent } from '../deck'
import { type GameState, type P } from '../game'
import { proposeCombatDamage, usableAbilities } from './engine'
import { act, cards, fresh, list, ok, put, ready, settleAll } from './goldens'

const simple = list.filter((c) => /\bCreature\b/.test(c.type) && c.text.length < 30).slice(0, 2)

function board(): GameState {
  const s = fresh(8)
  for (const p of [0, 1] as P[]) {
    put(s, cards, 'basic:B', p, 'battlefield')
    put(s, cards, 'basic:R', p, 'battlefield')
    for (const c of simple) put(s, cards, c.num, p, 'battlefield')
    put(s, cards, 'basic:G', p, 'hand')
    put(s, cards, simple[0]!.num, p, 'graveyard')
  }
  return s
}

function step(s: GameState, f: (s: GameState) => GameState, v: number) {
  return settleAll(ready(f(s), cards), v)
}

function scenario(num: string, v: number): GameState {
  let s = board()
  const card = cards[num]!
  const iid = put(s, cards, num, 0, 'hand')
  for (const ab of usableAbilities(s, iid, cards)) if (ab.kind === 'activated') s = step(s, (t) => act(t, { type: 'game/activate', iid, ability: ab.id }), v)
  if (s.cards[iid]?.zone === 'hand') {
    if (/\bLand\b/.test(card.type)) s = step(s, (t) => act(t, { type: 'game/move', iid, to: 'battlefield' }), v)
    else {
      s = step(s, (t) => act(t, { type: 'game/cast', iid }), v)
      s = step(s, (t) => act(t, { type: 'game/resolve', iid }), v)
      if (isPermanent(card) && s.cards[iid]?.zone === 'stack') s = step(s, (t) => act(t, { type: 'game/move', iid, to: 'battlefield' }), v)
    }
  }
  if (s.cards[iid]?.zone === 'battlefield') {
    for (const ab of usableAbilities(s, iid, cards)) s = step(s, (t) => act(t, { type: 'game/activate', iid, ability: ab.id }), v)
  }
  for (const ph of ['main2', 'end'] as const) s = step(s, (t) => act(t, { type: 'game/setPhase', phase: ph }), v)
  s = step(s, (t) => act(t, { type: 'game/endTurn' }), v)
  for (const ph of ['upkeep', 'draw', 'main1'] as const) s = step(s, (t) => act(t, { type: 'game/setPhase', phase: ph }), v)
  s = step(s, (t) => act(t, { type: 'game/endTurn' }), v)
  for (const ph of ['upkeep', 'draw', 'main1', 'combat'] as const) s = step(s, (t) => act(t, { type: 'game/setPhase', phase: ph }), v)
  if (s.cards[iid]?.zone === 'battlefield') {
    s = step(s, (t) => act(t, { type: 'game/attack', iid, target: 'player' }), v)
    const foe = s.players[1].zones.battlefield.find((i) => s.cards[i]?.num === simple[0]!.num)
    if (foe && v) s = step(s, (t) => act(t, { type: 'game/block', iid: foe, blocking: iid }), v)
    const dmg = proposeCombatDamage(s, cards)
    if (dmg.length) s = step(s, (t) => act(t, { type: 'game/combatDamage', assignments: dmg }), v)
  }
  for (const ph of ['main2', 'end'] as const) s = step(s, (t) => act(t, { type: 'game/setPhase', phase: ph }), v)
  if (s.cards[iid]?.zone === 'battlefield') s = step(s, (t) => act(t, { type: 'game/move', iid, to: 'graveyard' }), v)
  for (const p of [0, 1] as P[]) for (const g of [...s.players[p].zones.graveyard]) for (const ab of usableAbilities(s, g, cards)) s = step(s, (t) => act(t, { type: 'game/activate', iid: g, ability: ab.id }), v)
  return s
}

describe('every card survives a smoke test', () => {
  it.each(list.map((c) => [c.num, c.name]))('#%s %s', (num) => {
    for (const v of [0, 1]) {
      const s = scenario(num, v)
      ok(s)
      expect(s.pending ?? null).toBeNull()
    }
  })
})
