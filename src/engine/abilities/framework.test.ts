// Milestone 6 framework: planeswalkers, copies, prevention, graveyard replacement, targeting,
// blocks, Cycling, Kicker and mana abilities.
import { describe, expect, it } from 'vitest'
import { CtxImpl, preventedBy } from './ctx'
import { lethalCreatures, proposeCombatDamage, usableAbilities } from './engine'
import { N, P_, act, ans, cards, d, enter, fresh, life, ok, phase, pool, use, where, zone } from './goldens'

const ctx = (s: ReturnType<typeof fresh>, self: string, me: 0 | 1 = 0) => new CtxImpl(s, cards, { num: s.cards[self]?.num ?? '', ability: 't', source: self, controller: me }, [])
const walker = () => {
  for (const c of Object.values(cards)) if (/^Loyalty \d+\./.test(c.text)) return c
  throw new Error('no planeswalker')
}

describe('planeswalkers', () => {
  it('"Loyalty N." enters with N loyalty; 0 loyalty is offered as a death', () => {
    const w = walker()
    const n = Number(/^Loyalty (\d+)/.exec(w.text)![1])
    let { s, iid } = enter(fresh(), w.num)
    expect(s.cards[iid]!.counters.loyalty).toBe(n)
    expect(lethalCreatures(s, cards)).not.toContain(iid)
    const x = ctx(s, iid)
    x.counters(iid, 'loyalty', -n)
    expect(lethalCreatures(s, cards)).toContain(iid)
    s = act(s, { type: 'game/applyDeaths', iids: [iid] })
    expect(where(s, iid)).toBe('graveyard')
  })

  it('combat damage to a planeswalker removes loyalty', () => {
    const w = walker()
    let { s, iid } = enter(fresh(), w.num, 1)
    const before = s.cards[iid]!.counters.loyalty!
    const a = P_(s, 'Thatch', 0)
    s = act(s, { type: 'game/attack', iid: a, target: iid })
    const dmg = proposeCombatDamage(s, cards)
    expect(dmg[0]!.target).toBe(iid)
    s = act(s, { type: 'game/combatDamage', assignments: dmg })
    expect(s.cards[iid]!.counters.loyalty).toBe(before - dmg[0]!.amount)
  })
})

describe('copies', () => {
  it('becomes a copy until it leaves play; token copies; spell copies resolve and vanish', () => {
    const s = fresh()
    const a = P_(s, 'Thatch', 0)
    const b = P_(s, 'Kaku', 1)
    const x = ctx(s, a)
    x.becomeCopy(a, b, { types: ['Fruit-User'], keywords: ['haste'] })
    expect(s.cards[a]!.num).toBe(N('Kaku'))
    expect(d(s, a).keywords).toEqual(expect.arrayContaining(['deathtouch', 'haste']))
    expect(d(s, a).types).toMatch(/Fruit-User/)
    const t = x.tokenCopy(0, b, { keywords: ['haste'] })
    expect(s.cards[t]!.isToken).toBe(true)
    expect(d(s, t).keywords).toContain('haste')
    let s2 = act(s, { type: 'game/move', iid: a, to: 'graveyard' })
    expect(s2.cards[a]!.num).toBe(N('Thatch'))
    ok(s2)

    s2 = fresh()
    const spell = P_(s2, "Captain's Spoils", 0, 'hand')
    s2 = act(s2, { type: 'game/cast', iid: spell })
    const copy = ctx(s2, spell).copySpell(spell)!
    s2 = act(s2, { type: 'game/resolve', iid: copy })
    expect(s2.cards[copy]).toBeUndefined()
    expect(zone(s2, 0, 'battlefield').filter((i) => s2.cards[i]!.spec?.name === 'Treasure')).toHaveLength(2)
    expect(where(s2, spell)).toBe('stack')
    ok(s2)
  })
})

describe('prevention and replacement', () => {
  it('"prevent all damage to you this turn"; "can\'t be prevented" wins', () => {
    const s = fresh()
    const src = P_(s, 'Thatch', 1)
    ctx(s, src, 0).setTurnFlag('prevent:player:0')
    expect(preventedBy(s, cards, src, 'player:0', false)).toBeTruthy()
    s.cards[src]!.extraKeywords = ["damage can't be prevented"]
    expect(preventedBy(s, cards, src, 'player:0', false)).toBeNull()
    ctx(s, src, 1).damage('player:0', 3, src)
    expect(life(s, 0)).toBe(17)
  })

  it('"prevent combat damage" only stops combat damage', () => {
    const s = fresh()
    const a = P_(s, 'Thatch', 0)
    const b = P_(s, 'Kaku', 1)
    ctx(s, b, 1).pump(b, 0, 0, ['prevent combat damage'])
    expect(preventedBy(s, cards, a, b, true)).toBeTruthy()
    expect(preventedBy(s, cards, a, b, false)).toBeNull()
  })

  it('"exile it instead": a card going to the graveyard is exiled and its dies trigger sees exile', () => {
    let s = fresh()
    const thatch = P_(s, 'Thatch', 0) // "When Thatch dies, create two Food tokens"
    ctx(s, thatch).pump(thatch, 0, 0, ['exile if it would die'])
    s = act(s, { type: 'game/move', iid: thatch, to: 'graveyard' })
    expect(where(s, thatch)).toBe('exile')
    expect(zone(s, 0, 'battlefield').filter((i) => s.cards[i]!.spec?.name === 'Food')).toHaveLength(0)

    s = fresh()
    ctx(s, zone(s, 1, 'library')[0]!).setTurnFlag('gyExile:1')
    const c = zone(s, 1, 'library')[0]!
    s = act(s, { type: 'game/move', iid: c, to: 'graveyard' })
    expect(where(s, c)).toBe('exile')
    ok(s)
  })
})

describe('targeting and combat events', () => {
  it("hexproof: the other player's hexproof creature can't be chosen; a chosen permanent fires 'targeted'", () => {
    const s = fresh()
    const a = P_(s, 'Thatch', 1)
    const b = P_(s, 'Kaku', 1)
    s.cards[a]!.extraKeywords = ['hexproof']
    const x = ctx(s, P_(s, 'Yamato', 0))
    s.events = []
    expect(x.target('Choose', [a, b])).toBe(b) // only one legal target left
    expect(s.events.some((e) => e.type === 'targeted' && e.iid === b)).toBe(true)
  })

  it('blocking fires a blocks event', () => {
    let s = fresh()
    const a = P_(s, 'Thatch', 0)
    const b = P_(s, 'Kaku', 1)
    s = act(s, { type: 'game/attack', iid: a, target: 'player' })
    s = act(s, { type: 'game/block', iid: b, blocking: a })
    expect(s.log.at(-1)!.text).toMatch(/blocks/)
  })
})

describe('abilities read from text', () => {
  it('Cycling: from hand, discard it and draw', () => {
    let s = fresh()
    const blue = P_(s, 'All Blue', 0, 'hand')
    expect(usableAbilities(s, blue, cards).map((a) => a.id)).toContain('cycling')
    s = use(s, blue, 'cycling')
    expect(where(s, blue)).toBe('graveyard')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('Mana abilities tap the card and add the mana to the pool (a colour choice asks)', () => {
    let s = fresh()
    const blue = P_(s, 'All Blue', 0)
    s = act(s, { type: 'game/activate', iid: blue, ability: 'mana' })
    expect(s.pending?.ask).toMatchObject({ kind: 'color', options: ['W', 'B', 'G'] })
    s = ans(s, 'G')
    expect(s.cards[blue]!.tapped).toBe(true)
    expect(pool(s)).toBe('{G}')
    const island = P_(s, 'basic:U', 0)
    s = use(s, island, 'mana')
    expect(pool(s)).toBe('{U}{G}')
  })

  it('Kicker is a cast option that remembers it was kicked', () => {
    let s = fresh()
    const k = P_(s, 'Coup de Vent', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: k, ability: 'kicker' })
    expect(where(s, k)).toBe('stack')
    expect(s.cards[k]!.memo?.kicked).toBe(true)
  })

  it('a loyalty ability can be used once per turn', () => {
    const w = walker()
    let { s, iid } = enter(fresh(), w.num)
    const plus = usableAbilities(s, iid, cards).find((a) => a.kind === 'activated' && typeof a.loyalty === 'number' && a.loyalty > 0)
    if (!plus) return // scripted in its color batch
    s = use(s, iid, plus.id)
    expect(usableAbilities(s, iid, cards).some((a) => a.kind === 'activated' && a.loyalty !== undefined)).toBe(false)
    s = phase(s, 'end')
  })
})
