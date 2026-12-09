// Golden tests: lands (Milestone 6, batch 8).
import { describe, expect, it } from 'vitest'
import { scriptStatus, usableAbilities } from './engine'
import { P_, act, ans, cards, enter, fresh, life, tokens, use, where, zone, pool } from './goldens'

describe('lands', () => {
  it('#495 #504 #505 #509 #519 #524 #529 #535 #540 dual lands tap for either color', () => {
    for (const num of ['495', '504', '505', '509', '519', '524', '529', '535', '540']) {
      let s = fresh()
      const l = P_(s, num)
      expect(scriptStatus(s.cards[l], cards)).toBe('scripted')
      s = act(s, { type: 'game/activate', iid: l, ability: 'mana' })
      const options = (s.pending?.ask as { options: string[] }).options
      expect(options).toHaveLength(2)
      s = ans(s, options[1])
      expect(s.cards[l]!.tapped).toBe(true)
      expect(pool(s)).toBe(`{${options[1]}}`)
    }
  })

  it('#497 #499 #510 #518 #522 #526 #538 surveil lands enter tapped and surveil 1', () => {
    for (const num of ['497', '499', '510', '518', '522', '526', '538']) {
      let s = fresh()
      let l: string
      ;({ s, iid: l } = enter(s, num))
      expect(s.cards[l]!.tapped).toBe(true)
      expect(s.pending?.ask.kind).toBe('arrange')
    }
  })

  it('#501 #511 #514 #516 #525 #527 #531 #532 fetch lands pay 1 life and find one of their two basic types', () => {
    for (const num of ['501', '511', '514', '516', '525', '527', '531', '532']) {
      let s = fresh(0)
      const kinds = /for an? (\w+) or (\w+) card/.exec(cards[num]!.text)!
      const letter: Record<string, string> = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' }
      const want = P_(s, `basic:${letter[kinds[1]!]}`, 0, 'library')
      const l = P_(s, num)
      s = use(s, l, 'fetch', [[want]])
      expect(where(s, want), cards[num]!.name).toBe('battlefield')
      expect(life(s, 0)).toBe(19)
    }
  })

  it('#496 #502 #521 #530 #539 tri-lands have their three basic land types, so fetch lands find them', () => {
    const fetchOffers = (fetchName: string, triome: string) => {
      let s = fresh(0)
      const t = P_(s, triome, 0, 'library')
      s = act(s, { type: 'game/activate', iid: P_(s, fetchName), ability: 'fetch' })
      return (s.pending?.ask as { options?: string[] } | undefined)?.options?.includes(t) ?? false
    }
    expect(cards['496']!.type).toBe('Land — Forest Plains Swamp')
    // Drum Island (Mountain or Forest) finds all five: each has a Mountain or a Forest.
    for (const num of ['496', '502', '521', '530', '539']) expect(fetchOffers('Drum Island', num), cards[num]!.name).toBe(true)
    // The Red Line (Island or Swamp) finds North Blue but not East Blue (Forest Mountain Plains).
    expect(fetchOffers('The Red Line', '521')).toBe(true)
    expect(fetchOffers('The Red Line', '502')).toBe(false)
  })

  it('#496 #502 #521 #530 #539 tri-lands enter tapped and cycle', () => {
    for (const num of ['496', '502', '521', '530', '539']) {
      let s = fresh()
      const l = P_(s, num, 0, 'hand')
      expect(usableAbilities(s, l, cards).map((a) => a.id)).toContain('cycling')
      s = use(s, l, 'cycling')
      expect(where(s, l)).toBe('graveyard')
      let e: string
      ;({ s, iid: e } = enter(s, num))
      expect(s.cards[e]!.tapped).toBe(true)
    }
  })

  it('#498 Baltigo: a loyalty counter on your planeswalker', () => {
    let s = fresh()
    const b = P_(s, 'Baltigo')
    const w = P_(s, 'Perona', 0, 'battlefield', { counters: { loyalty: 3 } })
    s = use(s, b, 'loyalty')
    expect(s.cards[w]!.counters.loyalty).toBe(4)
  })

  it('#503 #534 Egghead Laboratory and Treasure Tree Adam: mana per artifact or creature', () => {
    let s = fresh()
    const e = P_(s, 'Egghead Laboratory')
    P_(s, 'Flame Dial')
    P_(s, 'Flame Dial')
    s = use(s, e, 'mana')
    expect(pool(s)).toBe('{U}{U}')
    const t = P_(s, 'Treasure Tree Adam')
    P_(s, 'Mink Courier')
    s = use(s, t, 'mana')
    expect(pool(s)).toBe('{U}{U}{G}')
  })

  it('#507 Franky House: mana with a reminder', () => {
    let s = fresh()
    const f = P_(s, 'Franky House')
    s = use(s, f, 'mana')
    expect(s.cards[f]!.tapped).toBe(true)
  })

  it("#508 #517 God Valley and Lulusia's Crater: sacrifice to destroy a land", () => {
    let s = fresh()
    const g = P_(s, 'God Valley')
    const t = P_(s, 'basic:W', 1)
    s = use(s, g, 'destroy')
    expect(where(s, t)).toBe('graveyard')
    s = fresh()
    const c = P_(s, "Lulusia's Crater")
    P_(s, 'basic:W', 1)
    const nb = P_(s, 'All Blue', 1)
    s = use(s, c, 'destroy')
    expect(where(s, nb)).toBe('graveyard')
  })

  it('#512 Karakuri Island: a 1/1 Construct', () => {
    let s = fresh()
    const k = P_(s, 'Karakuri Island')
    s = use(s, k, 'construct')
    expect(tokens(s, 0, 'Construct')).toHaveLength(1)
  })

  it('#513 Laugh Tale: draw only with exactly seven cards in hand', () => {
    let s = fresh()
    const l = P_(s, 'Laugh Tale')
    expect(usableAbilities(s, l, cards).map((a) => a.id)).not.toContain('draw')
    for (let i = 0; i < 7; i++) P_(s, 'basic:W', 0, 'hand')
    s = use(s, l, 'draw')
    expect(zone(s, 0, 'hand')).toHaveLength(8)
  })

  it('#520 Mock Town: loot', () => {
    let s = fresh()
    const m = P_(s, 'Mock Town')
    s = use(s, m, 'loot')
    expect(zone(s, 0, 'graveyard')).toHaveLength(1)
  })

  it("#536 #537 Wano's Flower Capital and Water 7: mana that hurts", () => {
    let s = fresh()
    const w = P_(s, "Wano's Flower Capital")
    s = use(s, w, 'mana')
    expect(life(s, 0)).toBe(18)
    const w7 = P_(s, 'Water 7')
    s = use(s, w7, 'mana1', ['B'])
    expect(life(s, 0)).toBe(17)
    expect(pool(s)).toBe('{B}{C}{C}')
    void act
    void ans
  })
})
