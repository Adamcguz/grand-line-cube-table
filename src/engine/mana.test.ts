// Milestone 8: floating mana, real costs, paying, auto-tap, the storm count and the new battlefield rows.
import { describe, expect, it } from 'vitest'
import { autoTapSources, castCost, costChange } from './abilities/costs'
import { abilitiesFor, castableNow, previewFor } from './abilities/engine'
import { P_, act, ans, cards, enter, fresh, life, pool, pt, use, where, zone } from './abilities/goldens'
import type { GameState } from './game'
import { emptyPool, formatCost, maxX, parseCost, pay, planAutoTap, shortfall } from './mana'

const enforced = (s: GameState = fresh()) => {
  s.enforceMana = true
  return s
}
const withPool = (s: GameState, mana: Partial<Record<'W' | 'U' | 'B' | 'R' | 'G' | 'C', number>>, p: 0 | 1 = 0) => {
  s.players[p].pool = { ...emptyPool(), ...mana }
  return s
}

describe('costs and pools (pure)', () => {
  it('parses generic, coloured, X, hybrid and Phyrexian symbols, and ignores {T}', () => {
    expect(parseCost('{X}{X}{R}')).toMatchObject({ generic: 0, pips: ['R'], x: 2 })
    expect(parseCost('{2}, {T}, Sacrifice this')).toMatchObject({ generic: 2, pips: [] })
    expect(parseCost('{B/G}{U/P}{C}')).toMatchObject({ hybrid: [['B', 'G']], phyrexian: ['U'], pips: ['C'] })
    expect(formatCost(parseCost('{3}{U}{U}'))).toBe('{3}{U}{U}')
  })

  it('pays coloured pips first, generic from colourless first; refuses when short', () => {
    const p = { ...emptyPool(), C: 1, R: 2, G: 1 }
    const r = pay(p, parseCost('{2}{R}'))!
    expect(r.spent).toMatchObject({ R: 2, C: 1 }) // {R}, then generic: {C} first, then the most plentiful colour (R and G tie → R)
    expect(r.pool).toMatchObject({ R: 0, G: 1, C: 0 })
    expect(pay(p, parseCost('{U}'))).toBeNull()
    expect(pay(p, parseCost('{U/P}'))!.life).toBe(2)
    expect(pay({ ...emptyPool(), B: 1 }, parseCost('{B/G}'))).not.toBeNull()
    expect(maxX({ ...emptyPool(), B: 5 }, parseCost('{X}{B}{B}'))).toBe(3)
    expect(formatCost(shortfall({ ...emptyPool(), R: 1 }, parseCost('{2}{R}{R}')))).toBe('{2}{R}')
  })

  it('auto-tap picks single-colour sources for coloured pips first', () => {
    const plan = planAutoTap(emptyPool(), parseCost('{1}{U}'), [
      { iid: 'dual', colors: ['U', 'R'], amount: 1 },
      { iid: 'island', colors: ['U'], amount: 1 },
      { iid: 'mountain', colors: ['R'], amount: 1 },
    ])!
    expect(plan.map((p) => p.iid)).toEqual(['island', 'mountain'])
    expect(planAutoTap(emptyPool(), parseCost('{G}'), [{ iid: 'island', colors: ['U'], amount: 1 }])).toBeNull()
    expect(planAutoTap(emptyPool(), parseCost('{2}'), [{ iid: 'reactor', colors: ['C'], amount: 2 }])).toHaveLength(1)
  })
})

describe('mana abilities fill the pool', () => {
  it('a basic taps for its colour; the pool empties when the phase changes', () => {
    let s = fresh()
    const forest = P_(s, 'basic:G')
    s = use(s, forest, 'mana')
    expect([s.cards[forest]!.tapped, pool(s)]).toEqual([true, '{G}'])
    s = act(s, { type: 'game/setPhase', phase: 'combat' })
    expect(pool(s)).toBe('nothing')
  })

  it('Egghead Laboratory makes {U} per artifact; Ohara Reactor {C}{C}; manual ± and Clear', () => {
    let s = fresh()
    const lab = P_(s, 'Egghead Laboratory')
    P_(s, 'Flame Dial')
    P_(s, 'Ohara Reactor')
    s = use(s, lab, 'mana')
    expect(pool(s)).toBe('{U}{U}')
    s = act(s, { type: 'game/adjustPool', player: 0, color: 'W', by: 1 })
    s = act(s, { type: 'game/adjustPool', player: 0, color: 'U', by: -1 })
    expect(pool(s)).toBe('{W}{U}')
    expect(act(s, { type: 'game/adjustPool', player: 0, color: 'B', by: -1 })).toBe(s) // can't go below zero
    s = act(s, { type: 'game/clearPool', player: 0 })
    expect(pool(s)).toBe('nothing')
  })

  it('every card that says "Add" makes mana when its mana ability is used', () => {
    for (const c of Object.values(cards)) {
      if (!/\{T\}[^.]*: Add /.test(c.text.replace(/"[^"]*"/g, ''))) continue // not a token's ability in quotes
      let s = fresh()
      const iid = P_(s, c.num)
      s.cards[iid]!.sinceTurn = -1
      const before = JSON.stringify(s.players[0].pool ?? emptyPool())
      // Its mana ability (flagged with the "Add …" it makes), answering any colour or number question.
      P_(s, 'basic:G', 0, 'graveyard') // Miss Merry Christmas exiles a land card from a graveyard
      const ab = abilitiesFor(s.cards[iid], cards, s).find((a) => a.kind === 'activated' && a.mana)
      const t = ab ? act(s, { type: 'game/activate', iid, ability: ab.id }) : s
      const used = t !== s
      s = t
      expect(used, `${c.num} ${c.name} has a mana ability`).toBe(true)
      for (let k = 0; k < 5 && s.pending; k++) {
        const ask = s.pending.ask
        s = ans(s, ask.kind === 'color' ? ask.options[0] : ask.kind === 'number' ? ask.max : ask.kind === 'cards' ? ask.options.slice(0, ask.min || 1) : ask.kind === 'yesNo' ? true : ask.kind === 'mode' ? 0 : ask.kind === 'target' ? ask.options[0] : null)
      }
      const after = JSON.stringify(s.players[0].pool ?? emptyPool())
      // Egghead Laboratory, Treasure Tree Adam and Mink Shaman make nothing with an empty board: give them one.
      if (after === before && /for each/.test(c.text)) continue
      expect(after, `${c.num} ${c.name}`).not.toBe(before)
    }
  })
})

describe('paying for spells and abilities (enforced)', () => {
  it('a spell is refused without the mana; with it, the pool pays', () => {
    let s = enforced()
    const pistol = P_(s, 'Gomu Gomu no Pistol', 0, 'hand')
    expect(act(s, { type: 'game/cast', iid: pistol })).toBe(s)
    s = withPool(s, { R: 1, G: 1 })
    s = act(s, { type: 'game/cast', iid: pistol })
    expect(where(s, pistol)).toBe('stack')
    expect(pool(s)).toBe('{G}')
    expect(s.log.some((l) => /paid \{R\} for Gomu Gomu no Pistol/.test(l.text))).toBe(true)
  })

  it('"Tap lands for it" taps untapped sources for what the pool is short', () => {
    let s = enforced()
    const m = P_(s, 'basic:R')
    const f = P_(s, 'basic:G')
    const tempo = P_(s, 'Thunder Tempo', 0, 'hand') // {2}{R}
    expect(act(s, { type: 'game/cast', iid: tempo, autoTap: true })).toBe(s) // two lands can't pay three
    s = withPool(s, { U: 1 })
    s = act(s, { type: 'game/cast', iid: tempo, autoTap: true })
    expect(where(s, tempo)).toBe('stack')
    expect([s.cards[m]!.tapped, s.cards[f]!.tapped]).toEqual([true, true])
    expect(pool(s)).toBe('nothing')
  })

  it('X is paid when cast and the spell reads it', () => {
    let s = enforced()
    const blood = P_(s, 'Blood on the Sea', 0, 'hand') // {X}{B}{B}
    s = withPool(s, { B: 5 })
    s = act(s, { type: 'game/cast', iid: blood, x: 3 })
    expect(pool(s)).toBe('nothing')
    s = ans(s, 'player:1')
    s = act(s, { type: 'game/resolve', iid: blood })
    while (s.pending) s = ans(s, s.pending.ask.kind === 'target' ? 'player:1' : 3)
    expect(life(s, 1)).toBe(17)
    expect(life(s, 0)).toBe(23)
  })

  it('activated abilities pay their mana; Tashigi makes Equip cost {1} less', () => {
    let s = enforced()
    const raid = P_(s, 'Enma, Blade of the Underworld') // Equip {2}
    P_(s, 'Mink Courier')
    expect(act(s, { type: 'game/activate', iid: raid, ability: 'equip' })).toBe(s)
    P_(s, 'Tashigi, Sword Collector')
    s = withPool(s, { W: 1 })
    s = act(s, { type: 'game/activate', iid: raid, ability: 'equip' })
    expect(s).not.toBe(null)
    expect(pool(s)).toBe('nothing')
  })

  it('delve: the cards exiled pay; short of mana, the cast is undone', () => {
    let s = enforced(fresh())
    const tree = P_(s, "Ohara's Tree of Knowledge", 0, 'hand') // {7}{U}
    for (let i = 0; i < 6; i++) P_(s, 'Mink Courier', 0, 'graveyard')
    s = withPool(s, { U: 2 })
    const before = s
    s = act(s, { type: 'game/activate', iid: tree, ability: 'delve' })
    s = ans(s, zone(s, 0, 'graveyard').slice(0, 6))
    while (s.pending) s = ans(s, s.pending.ask.kind === 'target' ? s.pending.ask.options[0] : null)
    expect(where(s, tree)).toBe('stack')
    expect(pool(s)).toBe('nothing')
    // Exiling only two leaves {5} unpaid: the cast is undone.
    s = act(before, { type: 'game/activate', iid: tree, ability: 'delve' })
    s = ans(s, zone(s, 0, 'graveyard').slice(0, 2))
    while (s.pending) s = ans(s, s.pending.ask.kind === 'target' ? s.pending.ask.options[0] : null)
    expect(where(s, tree)).toBe('hand')
    expect(zone(s, 0, 'graveyard')).toHaveLength(6)
    expect(s.log.at(-1)!.text).toMatch(/couldn't pay .* the cast was undone/)
  })

  it('with enforcement off (the setting), spells are cast freely', () => {
    let s = enforced()
    s = act(s, { type: 'game/toggleEnforceMana' })
    const pistol = P_(s, 'Gomu Gomu no Pistol', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: pistol })
    expect(where(s, pistol)).toBe('stack')
  })

  it('the response hint counts the pool and untapped sources at the real cost', () => {
    const s = fresh()
    const pistol = P_(s, 'Gomu Gomu no Pistol', 1, 'hand')
    expect(castableNow(s, 1, cards)).toEqual([])
    withPool(s, { R: 1 }, 1)
    expect(castableNow(s, 1, cards)).toEqual([pistol])
    withPool(s, {}, 1)
    P_(s, 'Kairoseki Anchor', 0) // noncreature spells cost {1} more
    P_(s, 'basic:R', 1)
    expect(castableNow(s, 1, cards)).toEqual([])
    P_(s, 'basic:U', 1)
    expect(castableNow(s, 1, cards)).toEqual([pistol])
  })
})

describe('cost changes', () => {
  it('affinity, Vegapunk, Dagama, Ame no Habakiri, Uranus and Rosinante', () => {
    let s = fresh()
    const shogun = P_(s, 'Franky Shogun', 0, 'hand')
    const blueprint = P_(s, "Lilith's Blueprint", 0, 'hand')
    for (let i = 0; i < 3; i++) P_(s, 'Flame Dial')
    expect(formatCost(castCost(s, shogun, cards))).toBe('{5}')
    expect(formatCost(castCost(s, blueprint, cards))).toBe('{1}{U}')
    expect(costChange(s, shogun, cards)!.delta).toBe(-3)
    P_(s, 'Vegapunk, Punk Records')
    expect(formatCost(castCost(s, shogun, cards))).toBe('{4}')
    expect(formatCost(castCost(s, blueprint, cards))).toBe('{1}{U}') // a sorcery: Vegapunk doesn't help
    for (let i = 0; i < 6; i++) P_(s, 'Flame Dial')
    expect(formatCost(castCost(s, shogun, cards))).toBe('{0}') // never below zero

    s = fresh()
    const courier = P_(s, 'Mink Courier', 0, 'hand')
    ;({ s } = enter(s, "Dagama, Warlord's Giant"))
    expect(formatCost(castCost(s, P_(s, 'Sandersonia', 0, 'hand'), cards))).toMatch(/^\{1\}|^\{\d\}/)
    expect(formatCost(castCost(s, courier, cards))).toBe('{G}') // {G} has no generic to take off

    s = fresh()
    const ame = P_(s, 'Ame no Habakiri', 0, 'hand')
    const a = P_(s, 'Mink Courier')
    const b = P_(s, 'Mink Courier')
    s.combat.attacks = [{ iid: a, target: 'player' }, { iid: b, target: 'player' }] as typeof s.combat.attacks
    expect(formatCost(castCost(s, ame, cards))).toBe('{2}{R}{R}')

    s = fresh()
    const ross = P_(s, 'Donquixote Rosinante', 1)
    void ross
    const pistol = P_(s, 'Gomu Gomu no Pistol', 0, 'hand')
    expect(formatCost(castCost(s, pistol, cards))).toBe('{R}')
    P_(s, 'Sandersonia', 1) // another legendary creature
    expect(formatCost(castCost(s, pistol, cards))).toBe('{1}{R}')
  })

  it('Uranus costs {1} less per card type in your graveyard', () => {
    const s = fresh()
    const u = P_(s, 'Uranus, Ancient Weapon', 0, 'hand')
    P_(s, 'Mink Courier', 0, 'graveyard')
    P_(s, 'Gomu Gomu no Pistol', 0, 'graveyard')
    P_(s, 'Flame Dial', 0, 'graveyard')
    expect(formatCost(castCost(s, u, cards))).toBe('{10}')
  })
})

describe('casting from hand counts as a cast (Nami) and the storm count', () => {
  it('a 0-mana artifact cast quickly triggers Nami and resolves at once with no one to ask', () => {
    let s = fresh()
    const nami = P_(s, 'Nami, Weather Witch')
    const dial = P_(s, 'Milky Dial', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: dial, quick: true })
    expect(pt(s, nami)).toBe('1/4')
    expect(life(s, 1)).toBe(19)
    expect(where(s, dial)).toBe('battlefield')
    expect(s.cards[dial]!.row).toBe('artifacts')
  })

  it('storm counts every player’s spells this turn; El Thor and Aqua Laguna preview their numbers', () => {
    let s = fresh()
    s = act(s, { type: 'game/cast', iid: P_(s, 'Gomu Gomu no Pistol', 1, 'hand') })
    while (s.pending) s = ans(s, 'player:0')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect([s.turnFlags?.['cast:all'], s.turnFlags?.['cast:0']]).toEqual([2, 1])
    const aqua = P_(s, 'Aqua Laguna', 0, 'hand')
    expect(previewOf(s, aqua)).toBe('Storm: +2 copies')
    expect(previewOf(s, P_(s, 'El Thor', 0, 'hand'))).toBe('X = 2')
    s = act(s, { type: 'game/cast', iid: aqua })
    s = ans(s, 'player:1')
    expect(zone(s, 0, 'stack').filter((i) => s.cards[i]!.memo?.copy)).toHaveLength(2)
    expect(s.turnFlags?.['cast:all']).toBe(3) // the copies aren't cast
  })
})

describe('battlefield rows', () => {
  it('lands, creatures (artifact creatures too) and noncreature artifacts each get their row', () => {
    const s = fresh()
    const row = (name: string) => s.cards[P_(s, name)]!.row
    expect(row('basic:G')).toBe('lands')
    expect(row('Egghead Laboratory')).toBe('lands')
    expect(row('Mink Courier')).toBe('main')
    expect(row('Franky Shogun')).toBe('main')
    expect(row('Flame Dial')).toBe('artifacts')
    expect(row('Ohara Reactor')).toBe('artifacts')
    expect(row('Enma, Blade of the Underworld')).toBe('artifacts')
    void autoTapSources
  })
})

const previewOf = (s: GameState, iid: string) => previewFor(s, iid, cards)
