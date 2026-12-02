// Milestone 7: summoning sickness, declaring attackers and blockers, and automatic hand-offs.
import { describe, expect, it } from 'vitest'
import type { GameState } from '../game'
import { canAttack, canBlock, castableNow, summoningSick } from './engine'
import { P_, act, ans, cards, endTurn, enter, fresh, life, ready, where } from './goldens'

const auto = (s: GameState) => {
  s.autoHandoffs = true
  return s
}

describe('summoning sickness and who may attack or block', () => {
  it('a creature that just arrived is sick unless it has haste; next turn it can attack', () => {
    let s = fresh()
    let c: string
    ;({ s, iid: c } = enter(s, 'Mink Courier'))
    expect(summoningSick(s, c, cards)).toBe(true)
    expect(canAttack(s, c, cards)).toBe(false)
    let h: string
    ;({ s, iid: h } = enter(s, 'Worst Generation Upstart')) // haste
    expect(canAttack(s, h, cards)).toBe(true)
    s = endTurn(s, 2)
    expect(canAttack(s, c, cards)).toBe(true)
    s.cards[c]!.tapped = true
    expect(canAttack(s, c, cards)).toBe(false)
  })

  it('defender can’t attack; only the defending player’s untapped creatures can block', () => {
    const s = fresh()
    const wall = P_(s, 'Usopp') // makes defender Plants; use a token below
    void wall
    s.turn = 5
    const mine = P_(s, 'Mink Courier')
    const theirs = P_(s, 'Mink Courier', 1)
    s.cards[mine]!.extraKeywords = ['defender']
    expect(canAttack(s, mine, cards)).toBe(false)
    expect(canBlock(s, theirs, cards)).toBe(true)
    expect(canBlock(s, mine, cards)).toBe(false)
  })
})

describe('declaring attackers and blockers', () => {
  it('attacks tap (not with vigilance), hand the computer to the defender, then blocks hand it back', () => {
    let s = auto(fresh())
    s.turn = 5
    const a = P_(s, 'Mink Courier')
    const v = P_(s, 'Mink Courier')
    const b = P_(s, 'Sandersonia', 1)
    s = act(s, { type: 'game/setPhase', phase: 'combat' })
    s = act(s, { type: 'game/declareAttackers', attacks: [{ iid: a, target: 'player' }, { iid: v, target: 'player', noTap: true }] })
    expect([s.cards[a]!.tapped, s.cards[v]!.tapped]).toEqual([true, false])
    expect(s.combatStep).toBe('blocks')
    expect([s.holder, s.screen]).toEqual([1, 'pass'])
    s = ready(s, cards)
    s = act(s, { type: 'game/declareBlockers', blocks: [{ iid: b, blocking: a }] })
    expect(s.combat.blocks).toEqual([{ iid: b, blocking: a }])
    expect(s.combatStep).toBe('damage')
    expect(s.holder).toBe(0)
    s = ready(s, cards)
    s = act(s, { type: 'game/combatDamage', assignments: [{ source: v, target: 'player:1', amount: 1, step: 2 }] })
    expect(s.combatStep).toBe('done')
    expect(life(s, 1)).toBe(19)
    expect(s.log.some((l) => /Adam attacks with Mink Courier, Mink Courier/.test(l.text))).toBe(true)
  })

  it('no attacks: nothing is handed over', () => {
    let s = auto(fresh())
    s = act(s, { type: 'game/declareAttackers', attacks: [] })
    expect(s.holder).toBe(0)
    expect(s.combatStep).toBe('done')
  })
})

describe('response windows', () => {
  it('casting a spell hands the other player a window; Pass resolves it and returns the computer', () => {
    let s = auto(fresh())
    const p = P_(s, 'Gomu Gomu no Pistol', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: p })
    s = ans(s, 'player:1')
    expect(s.response).toMatchObject({ asker: 0, reason: 'spell' })
    expect([s.holder, s.screen]).toEqual([1, 'pass'])
    s = ready(s, cards)
    s = act(s, { type: 'game/responseDone' })
    expect(life(s, 1)).toBe(17)
    expect(where(s, p)).toBe('graveyard')
    expect(s.response).toBeNull()
    expect(s.holder).toBe(0)
  })

  it('a response stacks on top: both resolve in order and the computer comes back to the first caster', () => {
    let s = auto(fresh())
    const sorcery = P_(s, 'Jujika Cross Fire', 0, 'hand')
    const instant = P_(s, 'Gomu Gomu no Pistol', 1, 'hand')
    s = act(s, { type: 'game/cast', iid: sorcery })
    s = ans(s, 'player:1')
    s = ready(s, cards) // Claude has the computer
    s = act(s, { type: 'game/cast', iid: instant })
    s = ans(s, 'player:0')
    expect(s.response).toMatchObject({ asker: 1, reason: 'spell', returnTo: 0 })
    expect(s.holder).toBe(0)
    s = ready(s, cards)
    s = act(s, { type: 'game/responseDone' }) // Adam passes: the Pistol resolves
    expect(life(s, 0)).toBe(17)
    expect(where(s, sorcery)).toBe('stack')
    expect(s.holder).toBe(1) // Claude may respond to the Jujika again
    s = ready(s, cards)
    s = act(s, { type: 'game/responseDone' })
    expect(life(s, 1)).toBe(17)
    expect(s.holder).toBe(0)
    expect(s.response).toBeNull()
  })

  it('with automatic hand-offs off, a spell just waits on the stack', () => {
    let s = fresh()
    const p = P_(s, 'Gomu Gomu no Pistol', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: p })
    s = ans(s, 'player:1')
    expect(s.response).toBeNull()
    expect(where(s, p)).toBe('stack')
    s = act(s, { type: 'game/toggleAutoHandoffs' })
    expect(s.autoHandoffs).toBe(true)
  })

  it('the response hint lists instants they can pay for with untapped sources', () => {
    const s = fresh()
    const pistol = P_(s, 'Gomu Gomu no Pistol', 1, 'hand')
    P_(s, 'Jujika Cross Fire', 1, 'hand') // a sorcery: never listed
    expect(castableNow(s, 1, cards)).toEqual([])
    P_(s, 'basic:U', 1)
    expect(castableNow(s, 1, cards)).toEqual([])
    P_(s, 'basic:R', 1)
    expect(castableNow(s, 1, cards)).toEqual([pistol])
  })
})
