// Golden tests: blue cards (Milestone 6, batch 2).
import { castCost } from './costs'
import { formatCost } from '../mana'
import { describe, expect, it } from 'vitest'
import { usableAbilities } from './engine'
import { SCRIPTS } from './registry'
import { N, P_, act, ans, answerAll, cards, cast, d, endTurn, enter, fresh, hit, life, mv, ok, phase, pt, tokens, use, where, zone } from './goldens'

const BIG = 'Sandersonia' // 3/4 legendary, reach, deathtouch
const SMALL = 'Mink Courier' // 1/1
const arrangeAll = (s: ReturnType<typeof fresh>) => (s.pending?.ask.kind === 'arrange' ? { top: s.pending.ask.options, bottom: [], graveyard: [], hand: [] } : null)

describe('blue', () => {
  it('#074 Aqua Laguna: target player mills two and draws; Storm copies it', () => {
    let s = fresh()
    s.turnFlags = { 'cast:1': 1, 'cast:all': 1 } // one spell (the opponent's) cast before it this turn: storm counts everyone's
    const iid = P_(s, 'Aqua Laguna', 0, 'hand')
    s = act(s, { type: 'game/cast', iid })
    s = ans(s, 'player:1')
    const copy = zone(s, 0, 'stack').find((i) => i !== iid)!
    expect(s.cards[copy]!.memo?.copy).toBe(true)
    s = act(s, { type: 'game/resolve', iid: copy })
    s = act(s, { type: 'game/resolve', iid })
    expect(zone(s, 1, 'graveyard')).toHaveLength(4)
    expect(zone(s, 1, 'hand')).toHaveLength(2)
    ok(s)
  })

  it('#075 Atlas: a noncreature spell makes a Seraphim with X counters', () => {
    let s = fresh()
    P_(s, 'Atlas')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Den Den Mushi Ring', 0, 'hand') })
    expect(pt(s, tokens(s, 0, 'Seraphim')[0]!)).toBe('1/1')
  })

  it('#076 Baroque Works Informant: {T}: draw, then discard', () => {
    let s = fresh()
    const b = P_(s, 'Baroque Works Informant')
    s = act(s, { type: 'game/activate', iid: b, ability: 'loot' })
    // The only card in hand is the one drawn, so it's discarded without a question.
    expect(zone(s, 0, 'hand')).toHaveLength(0)
    expect(zone(s, 0, 'graveyard')).toHaveLength(1)
  })

  it('#077 Mr. 2 Bon Clay, Okama Kenpo: exiles a creature card from their hand; becomes a copy of it', () => {
    let s = fresh()
    const c = P_(s, BIG, 1, 'hand')
    P_(s, 'basic:W', 1, 'hand')
    let b: string
    ;({ s, iid: b } = enter(s, 'Mr. 2 Bon Clay, Okama Kenpo'))
    expect(where(s, c)).toBe('exile')
    s = use(s, b, 'copy')
    expect(s.cards[b]!.num).toBe(N(BIG))
    expect(usableAbilities(s, b, cards).map((a) => a.id)).toContain('bonClayCopy')
    s = mv(s, b, 'graveyard')
    expect(where(s, c)).toBe('hand')
    expect(s.cards[b]!.num).toBe(N('Mr. 2 Bon Clay, Okama Kenpo'))
    ok(s)
  })

  it('#078 Benn Beckman: scry 2 and draw; with another legendary, flash and +1/+1 for them', () => {
    let s = fresh()
    const leg = P_(s, BIG)
    let b: string
    ;({ s, iid: b } = enter(s, 'Benn Beckman'))
    s = ans(s, arrangeAll(s))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(pt(s, leg)).toBe('4/5')
    expect(d(s, b).keywords).toContain('flash')
  })

  it('#079 Calm Belt Remand: counter, return it to hand, draw', () => {
    let s = fresh()
    const sp = P_(s, BIG, 1, 'stack')
    ;({ s } = cast(s, 'Calm Belt Remand'))
    expect(where(s, sp)).toBe('hand')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#080 Celestial Dragon Tax: countered unless they pay {3}', () => {
    let s = fresh()
    const sp = P_(s, BIG, 1, 'stack')
    ;({ s } = cast(s, 'Celestial Dragon Tax', [], [false]))
    expect(where(s, sp)).toBe('graveyard')
    s = fresh()
    const sp2 = P_(s, BIG, 1, 'stack')
    ;({ s } = cast(s, 'Celestial Dragon Tax', [], [true]))
    expect(where(s, sp2)).toBe('stack')
  })

  it('#081 Charlotte Brûlée: enters as a copy (a Fruit-User too); targeted → back to hand', () => {
    let s = fresh()
    P_(s, BIG, 1)
    let b: string
    ;({ s, iid: b } = enter(s, 'Charlotte Brûlée'))
    s = ans(s, true)
    expect(s.cards[b]!.num).toBe(N(BIG))
    expect(d(s, b).types).toMatch(/Fruit-User/)
    const foxy = P_(s, 'Foxy')
    s = use(s, foxy, 'beam', [b])
    expect(where(s, b)).toBe('hand')
    ok(s)
  })

  it('#082 Charlotte Pudding: +2 bottom a top card; 0 brainstorm; −1 bounce', () => {
    let s = fresh()
    let w: string
    ;({ s, iid: w } = enter(s, 'Charlotte Pudding'))
    const top = zone(s, 1, 'library')[0]
    s = use(s, w, 'loyalty+2', ['player:1', [top]])
    expect(zone(s, 1, 'library').at(-1)).toBe(top)
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty0')
    s = ans(s, zone(s, 0, 'hand').slice(0, 2))
    expect(zone(s, 0, 'hand').length).toBe(1) // drew 3, put 2 back
    s = endTurn(s, 2)
    const c = P_(s, BIG, 1)
    s = use(s, w, 'loyalty-1')
    expect(where(s, c)).toBe('hand')
  })

  it('#083 Clima-Tact Forecast: draw three, put two back on top', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Clima-Tact Forecast'))
    const hand = zone(s, 0, 'hand')
    s = ans(s, hand.slice(0, 2))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(zone(s, 0, 'library').slice(0, 2).sort()).toEqual(hand.slice(0, 2).sort())
  })

  it('#084 Clima-Tact Mirage Feint: return an Island instead of paying; counter unless {1}', () => {
    let s = fresh()
    const island = P_(s, 'basic:U')
    const sp = P_(s, BIG, 1, 'stack')
    const feint = P_(s, 'Clima-Tact Mirage Feint', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: feint, ability: 'islands' })
    expect(where(s, island)).toBe('hand')
    s = act(s, { type: 'game/resolve', iid: feint })
    s = answerAll(s, [false])
    expect(where(s, sp)).toBe('graveyard')
  })

  it('#085 Coup de Vent: bounce a nonland permanent; kicked, draw too', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    const cdv = P_(s, 'Coup de Vent', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: cdv, ability: 'kicker' })
    s = act(s, { type: 'game/resolve', iid: cdv })
    expect(where(s, t)).toBe('hand')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#086 Davy Jones: +1 mills three; −2 swaps creatures; −7 emblem steals each upkeep', () => {
    let s = fresh()
    const mine = P_(s, SMALL)
    const theirs = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Davy Jones'))
    s = use(s, w, 'loyalty+1')
    expect(zone(s, 1, 'graveyard')).toHaveLength(3)
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-2')
    expect([s.cards[mine]!.controller, s.cards[theirs]!.controller]).toEqual([1, 0])
    s = endTurn(s, 2)
    s.cards[w]!.counters.loyalty = 7
    s = use(s, w, 'loyalty-7')
    const victim = P_(s, SMALL, 1)
    s = endTurn(s)
    s = phase(s, 'upkeep')
    s = answerAll(s, [victim])
    expect(s.cards[victim]!.controller).toBe(0)
    ok(s)
  })

  it('#087 Den Den Mushi Ring: scry 1, draw', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Den Den Mushi Ring'))
    s = ans(s, arrangeAll(s))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#088 Den Den Mushi Tip-off: discard as a cost, draw two', () => {
    let s = fresh()
    const junk = P_(s, 'basic:W', 0, 'hand')
    ;({ s } = cast(s, 'Den Den Mushi Tip-off'))
    expect(where(s, junk)).toBe('graveyard')
    expect(zone(s, 0, 'hand')).toHaveLength(2)
  })

  it('#089 #090 #143 Drums of Liberation, Echo of the Void Century, Void Century Reset: everyone draws seven (eight with Luffy)', () => {
    for (const n of ['Drums of Liberation', 'Echo of the Void Century', 'Void Century Reset']) {
      let s = fresh(12)
      P_(s, SMALL, 0, 'graveyard')
      ;({ s } = cast(s, n))
      expect([zone(s, 0, 'hand').length, zone(s, 1, 'hand').length]).toEqual([7, 7])
      expect(zone(s, 0, 'graveyard').filter((i) => s.cards[i]!.num !== N(n))).toHaveLength(0)
    }
    let s = fresh(12)
    P_(s, 'Monkey D. Luffy')
    ;({ s } = cast(s, 'Drums of Liberation'))
    expect(zone(s, 0, 'hand')).toHaveLength(8)
  })

  it('#091 Edison: drawing from an empty library wins; +1 draws then mills', () => {
    let s = fresh(0)
    let e: string
    ;({ s, iid: e } = enter(s, 'Edison'))
    expect(d(s, e).keywords).toContain('flash')
    s = act(s, { type: 'game/draw', player: 0, n: 1 })
    expect(s.winner).toBe(0)
    s = fresh()
    ;({ s, iid: e } = enter(s, 'Edison'))
    s = use(s, e, 'loyalty+1')
    expect([zone(s, 0, 'hand').length, zone(s, 0, 'graveyard').length]).toEqual([1, 1])
  })

  it("#092 Foxy: tap a creature; it doesn't untap next time", () => {
    let s = fresh()
    const f = P_(s, 'Foxy')
    const t = P_(s, BIG, 1)
    s = use(s, f, 'beam', [t])
    expect(s.cards[t]!.tapped && s.cards[t]!.noUntap).toBe(true)
  })

  it('#093 Galley-La Rush Job: draw two, discard two, untap lands', () => {
    let s = fresh()
    const land = P_(s, 'basic:U', 0, 'battlefield', { tapped: true })
    ;({ s } = cast(s, 'Galley-La Rush Job'))
    s = answerAll(s, [[land]]) // the two drawn cards are the whole hand: discarded without a question
    expect(zone(s, 0, 'hand')).toHaveLength(0)
    expect(s.cards[land]!.tapped).toBe(false)
  })

  it('#094 Germa Clone Decanting: put a creature in; pay at the end step or sacrifice it', () => {
    let s = fresh()
    const c = P_(s, BIG, 0, 'hand')
    ;({ s } = cast(s, 'Germa Clone Decanting', [], [[c]]))
    expect(where(s, c)).toBe('battlefield')
    expect(d(s, c).types).toMatch(/Clone/)
    s = phase(s, 'end')
    s = ans(s, false)
    expect(where(s, c)).toBe('graveyard')
  })

  it("#095 Hattori: an opponent's extra draw becomes your Treasure", () => {
    let s = fresh()
    P_(s, 'Hattori')
    s = act(s, { type: 'game/draw', player: 1, n: 1 })
    expect(zone(s, 1, 'hand')).toHaveLength(0)
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
  })

  it('#096 Iceburg: an artifact from the top five', () => {
    let s = fresh(0)
    const a = P_(s, 'Enma', 0, 'library')
    for (let i = 0; i < 4; i++) P_(s, 'basic:U', 0, 'library')
    ;({ s } = enter(s, 'Iceburg'))
    s = ans(s, [a])
    expect(where(s, a)).toBe('hand')
    // Artifact and Vehicle spells cost {1} less (Milestone 8).
    const shogun = P_(s, 'Franky Shogun', 0, 'hand')
    expect(formatCost(castCost(s, shogun, cards))).toBe('{7}') // {8}, −1 for Iceburg (no artifacts yet for affinity)
    P_(s, 'Flame Dial')
    expect(formatCost(castCost(s, shogun, cards))).toBe('{6}') // and −1 affinity
  })

  it('#097 Ito Ito Puppet Strings: control the enchanted creature; it goes back when the Aura leaves', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let aura: string
    ;({ s, iid: aura } = cast(s, 'Ito Ito Puppet Strings'))
    expect(where(s, aura)).toBe('battlefield')
    expect(s.cards[t]!.controller).toBe(0)
    expect(s.cards[aura]!.attachedTo).toBe(t)
    s = mv(s, aura, 'graveyard')
    expect(s.cards[t]!.controller).toBe(1)
    ok(s)
  })

  it('#098 Kenbunshoku: Future Sight — Haki Pitch instead of paying; counter, scry 1', () => {
    let s = fresh()
    const sp = P_(s, BIG, 1, 'stack')
    const pitch = P_(s, 'Armament Haki Coating', 0, 'hand')
    const fs = P_(s, 'Kenbunshoku: Future Sight', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: fs, ability: 'hakiPitch' })
    expect(where(s, pitch)).toBe('exile')
    s = act(s, { type: 'game/resolve', iid: fs })
    s = ans(s, arrangeAll(s))
    expect(where(s, sp)).toBe('graveyard')
  })

  it('#099 #113 #123 Read the Future, Dodge, Sea Prism Barrier: counter the right spells', () => {
    let s = fresh()
    const creature = P_(s, BIG, 1, 'stack')
    const sorcery = P_(s, 'Buster Call', 1, 'stack')
    ;({ s } = cast(s, 'Kenbunshoku: Read the Future'))
    expect([where(s, creature), where(s, sorcery)]).toEqual(['stack', 'graveyard'])
    ;({ s } = cast(s, 'Sea Prism Barrier'))
    s = ans(s, arrangeAll(s))
    expect(where(s, creature)).toBe('graveyard')
    const any = P_(s, 'Buster Call', 1, 'stack')
    ;({ s } = cast(s, 'Observation Haki: Dodge'))
    expect(where(s, any)).toBe('graveyard')
  })

  it('#100 Kokoro: a Vehicle becomes a creature; Vehicle combat damage draws', () => {
    let s = fresh()
    const k = P_(s, 'Kokoro')
    const v = P_(s, 'Going Merry')
    s = use(s, k, 'crew')
    expect(d(s, v).isCreature).toBe(true)
    s = hit(s, v, 'player:1', 3)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it("#101 Kuzan: tap up to two permanents; they don't untap next time", () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    const b = P_(s, SMALL, 1)
    ;({ s } = enter(s, 'Kuzan'))
    s = answerAll(s, [a, b])
    expect([s.cards[a]!.noUntap, s.cards[b]!.noUntap]).toEqual([true, true])
  })

  it('#102 Laboon: exile six cards from your graveyard to cast; scry 1 on opponent upkeeps', () => {
    let s = fresh()
    for (let i = 0; i < 6; i++) P_(s, 'basic:U', 0, 'graveyard')
    const l = P_(s, 'Laboon', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: l })
    expect(zone(s, 0, 'exile')).toHaveLength(6)
    s = act(s, { type: 'game/resolve', iid: l })
    expect(where(s, l)).toBe('battlefield')
    expect(d(s, l).keywords).toContain('hexproof')
    s = endTurn(s)
    s = phase(s, 'upkeep')
    expect(s.pending?.ask.kind).toBe('arrange')
  })

  it('#103 #116 Lilith’s Blueprint and Ohara’s Tree of Knowledge: draw three', () => {
    for (const n of ["Lilith's Blueprint", "Ohara's Tree of Knowledge"]) {
      let s = fresh()
      ;({ s } = cast(s, n))
      expect(zone(s, 0, 'hand')).toHaveLength(3)
    }
  })

  it('#104 Log Pose Check: scry 2, draw', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Log Pose Check'))
    s = ans(s, arrangeAll(s))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#105 Log Pose Reading: reorder the top three, then draw', () => {
    let s = fresh()
    const top = zone(s, 0, 'library').slice(0, 3)
    ;({ s } = cast(s, 'Log Pose Reading', [], [0, { top: [top[2], top[1], top[0]], bottom: [], graveyard: [], hand: [] }]))
    expect(zone(s, 0, 'hand')).toEqual([top[2]])
    expect(zone(s, 0, 'library').slice(0, 2)).toEqual([top[1], top[0]])
  })

  it('#106 Log Pose Search: an instant or sorcery to the top', () => {
    let s = fresh()
    const i = P_(s, 'Buster Call', 0, 'library')
    ;({ s } = cast(s, 'Log Pose Search', [], [[i]]))
    expect(zone(s, 0, 'library')[0]).toBe(i)
  })

  it('#107 Mantra Interruption: draw (the ability is countered by hand)', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Mantra Interruption'))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#108 Miss Goldenweek: counter a cheap spell, or freeze two creatures', () => {
    let s = fresh()
    const sp = P_(s, SMALL, 1, 'stack')
    ;({ s } = enter(s, 'Miss Goldenweek'))
    s = ans(s, 1)
    expect(where(s, sp)).toBe('graveyard')
    s = fresh()
    const a = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Miss Goldenweek'))
    s = answerAll(s, [0, a, null])
    expect(s.cards[a]!.noUntap).toBe(true)
  })

  it('#111 Mr. 3: copy an artifact you control; sacrifice it at the end step', () => {
    let s = fresh()
    const m = P_(s, 'Mr. 3')
    P_(s, 'Enma')
    s = use(s, m, 'copy')
    const copy = zone(s, 0, 'battlefield').find((i) => s.cards[i]!.isToken)!
    expect(s.cards[copy]!.num).toBe(N('Enma'))
    s = phase(s, 'end')
    expect(s.cards[copy]).toBeUndefined()
  })

  it('#112 Neptune: a 3/3 Sea Serpent; Sea Serpents have hexproof', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Neptune'))
    const [t] = tokens(s, 0, 'Sea Serpent')
    expect(d(s, t!).keywords).toContain('hexproof')
  })

  it('#114 Ohara Archaeologist: top three, one to hand, the rest to the graveyard', () => {
    let s = fresh()
    const top = zone(s, 0, 'library').slice(0, 3)
    ;({ s } = enter(s, 'Ohara Archaeologist'))
    s = ans(s, [top[1]])
    expect(where(s, top[1]!)).toBe('hand')
    expect(zone(s, 0, 'graveyard')).toHaveLength(2)
  })

  it("#115 Ohara's Last Knowledge: draw three; may put an instant or sorcery back", () => {
    let s = fresh()
    const inst = P_(s, 'Buster Call', 0, 'graveyard')
    ;({ s } = cast(s, "Ohara's Last Knowledge", ['player:0'], [[inst]]))
    expect(zone(s, 0, 'hand')).toHaveLength(3)
    expect(where(s, inst)).toBe('library')
  })

  it('#117 Otohime: bounce a nonland permanent; scry 1 when you cast a flash spell from hand', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Otohime'))
    expect(where(s, t)).toBe('hand')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Hattori', 0, 'hand') })
    expect(s.pending?.ask.kind).toBe('arrange')
  })

  it('#118 Professor Clover: the Power Nine; scry on noncreature spells; third draw → counters and flying', () => {
    let s = fresh()
    let c: string
    ;({ s, iid: c } = enter(s, 'Professor Clover'))
    expect(zone(s, 0, 'library').length).toBe(19)
    s = act(s, { type: 'game/draw', player: 0, n: 3 })
    expect(s.cards[c]!.counters['+1/+1']).toBe(2)
    expect(d(s, c).keywords).toContain('flying')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Den Den Mushi Ring', 0, 'hand') })
    expect(s.pending?.ask.kind).toBe('arrange')
  })

  it('#119 Punk Records Download: sacrifice an artifact, fetch one, draw if it was nontoken', () => {
    let s = fresh()
    const sac = P_(s, 'Enma')
    const want = P_(s, "Vegapunk's Six Satellites", 0, 'library')
    ;({ s } = cast(s, 'Punk Records Download', [], [[want]]))
    expect(where(s, sac)).toBe('graveyard')
    expect(where(s, want)).toBe('battlefield')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#120 Pythagoras: draw two, discard one', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Pythagoras'))
    s = ans(s, [zone(s, 0, 'hand')[0]])
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(zone(s, 0, 'graveyard')).toHaveLength(1)
  })

  it('#121 Read the Poneglyph: two to hand, one on top, the rest to the graveyard', () => {
    let s = fresh()
    const top = zone(s, 0, 'library').slice(0, 7)
    ;({ s } = cast(s, 'Read the Poneglyph', [], [[top[0], top[1]], [top[2]]]))
    expect(zone(s, 0, 'hand').sort()).toEqual([top[0], top[1]].sort())
    expect(zone(s, 0, 'library')[0]).toBe(top[2])
    expect(zone(s, 0, 'graveyard').length).toBe(5)
  })

  it('#122 Sea King of the Calm Belt: attacks → bounce up to one; Islandcycling', () => {
    let s = fresh()
    const k = P_(s, 'Sea King of the Calm Belt')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: k, target: 'player' })
    s = ans(s, t)
    expect(where(s, t)).toBe('hand')
    s = fresh()
    const island = P_(s, 'basic:U', 0, 'library')
    const sk = P_(s, 'Sea King of the Calm Belt', 0, 'hand')
    s = use(s, sk, 'islandcycling', [[island]])
    expect([where(s, sk), where(s, island)]).toEqual(['graveyard', 'hand'])
  })

  it('#124 Sea Train Puffing Tom: combat damage draws; returns as a noncreature artifact', () => {
    let s = fresh()
    const t = P_(s, 'Sea Train Puffing Tom')
    s = hit(s, t, 'player:1', 3)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    s = mv(s, t, 'graveyard')
    expect(where(s, t)).toBe('battlefield')
    expect(d(s, t).isCreature).toBe(false)
  })

  it("#125 Señor Pink: can't be blocked; combat damage → they discard", () => {
    let s = fresh()
    const p = P_(s, 'Señor Pink')
    const c = P_(s, 'basic:W', 1, 'hand')
    expect(d(s, p).keywords).toContain("can't be blocked")
    s = hit(s, p, 'player:1', 3)
    expect(where(s, c)).toBe('graveyard')
  })

  it('#126 Shakuyaku: name a nonland card from their hand', () => {
    let s = fresh()
    const c = P_(s, BIG, 1, 'hand')
    P_(s, 'basic:W', 1, 'hand')
    let sh: string
    ;({ s, iid: sh } = enter(s, 'Shakuyaku'))
    expect(s.cards[sh]!.note).toMatch(/Sandersonia/)
    void c
  })

  it('#127 Shambles Reversal: counter; add its mana value at your next main phase', () => {
    let s = fresh()
    const sp = P_(s, BIG, 1, 'stack')
    ;({ s } = cast(s, 'Shambles Reversal'))
    expect(where(s, sp)).toBe('graveyard')
    s = endTurn(s, 2)
    s = phase(s, 'main1')
    expect(s.log.some((l) => /Shambles Reversal: Adam adds \d mana/.test(l.text))).toBe(true)
  })

  it('#128 Shiki: +1 freezes a permanent; −2 deals 3; −7 emblem: they sacrifice a land each upkeep', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Shiki'))
    s = use(s, w, 'loyalty+1', [t])
    expect(s.cards[t]!.noUntap).toBe(true)
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-2', ['player:1'])
    expect(life(s, 1)).toBe(17)
    s = endTurn(s, 2)
    s.cards[w]!.counters.loyalty = 7
    s = use(s, w, 'loyalty-7')
    const land = P_(s, 'basic:R', 1)
    s = endTurn(s)
    s = phase(s, 'upkeep')
    s = answerAll(s, [])
    expect(where(s, land)).toBe('graveyard')
  })

  it("#129 Shirahoshi's Command: tap their creatures and draw", () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    ;({ s } = cast(s, "Shirahoshi's Command", [2, 2]))
    expect(s.cards[c]!.tapped).toBe(true)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#130 Shirahoshi: +1 top two split; −3 a 4/4 Sea Serpent', () => {
    let s = fresh()
    const top = zone(s, 0, 'library').slice(0, 2)
    let w: string
    ;({ s, iid: w } = enter(s, 'Shirahoshi'))
    s = use(s, w, 'loyalty+1', [[top[1]]])
    expect([where(s, top[1]!), where(s, top[0]!)]).toEqual(['hand', 'graveyard'])
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-3')
    expect(pt(s, tokens(s, 0, 'Sea Serpent')[0]!)).toBe('4/4')
  })

  it('#131 The Great Flood: everything to hand; each may put a land in tapped', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    const land = P_(s, 'basic:U')
    ;({ s } = cast(s, 'The Great Flood', [], [[land], []]))
    expect(where(s, a)).toBe('hand')
    expect(where(s, land)).toBe('battlefield')
    expect(s.cards[land]!.tapped).toBe(true)
  })

  it('#132 Tidal Season: draw at the next upkeep', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Tidal Season'))
    s = endTurn(s)
    s = phase(s, 'upkeep')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it("#133 Toki's Delay: counter; it goes on top of its owner's library", () => {
    let s = fresh()
    const sp = P_(s, BIG, 1, 'stack')
    ;({ s } = cast(s, "Toki's Delay"))
    expect(zone(s, 1, 'library')[0]).toBe(sp)
  })

  it("#134 Toki's Echo: return their nonland permanents with mana value 3 or less", () => {
    let s = fresh()
    const cheap = P_(s, SMALL, 1)
    const big = P_(s, 'Jarul', 1)
    ;({ s } = cast(s, "Toki's Echo"))
    expect([where(s, cheap), where(s, big)]).toEqual(['hand', 'battlefield'])
  })

  it("#135 Toki's Time Leap: exile it, everyone draws seven, untap lands", () => {
    let s = fresh(10)
    const land = P_(s, 'basic:U', 0, 'battlefield', { tapped: true })
    let tl: string
    ;({ s, iid: tl } = cast(s, "Toki's Time Leap"))
    s = ans(s, [land])
    expect(where(s, tl)).toBe('exile')
    expect(zone(s, 0, 'hand')).toHaveLength(7)
    expect(s.cards[land]!.tapped).toBe(false)
  })

  it("#136 Toki's Time-Time Fruit: an extra turn; back to hand after four upkeeps", () => {
    let s = fresh()
    let f: string
    ;({ s, iid: f } = cast(s, "Toki's Time-Time Fruit"))
    expect(s.extraTurns).toEqual([0])
    expect(s.cards[f]!.counters.time).toBe(4)
    for (let i = 0; i < 4; i++) {
      s = phase(s, 'upkeep')
      s = phase(s, 'main1')
    }
    expect(where(s, f)).toBe('hand')
  })

  it('#137 Tom: put an artifact card from your hand onto the battlefield', () => {
    let s = fresh()
    const t = P_(s, 'Tom')
    const a = P_(s, 'Enma', 0, 'hand')
    s = use(s, t, 'artifact', [[a]])
    expect(where(s, a)).toBe('battlefield')
  })

  it('#138 Ursus Bubble: bounce one; overloaded, all of theirs', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    const b = P_(s, SMALL, 1)
    const u = P_(s, 'Ursus Bubble', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: u, ability: 'overload' })
    s = act(s, { type: 'game/resolve', iid: u })
    expect([where(s, a), where(s, b)]).toEqual(['hand', 'hand'])
  })

  it('#139 Vander Decken IX: combat damage → they return a creature to hand', () => {
    let s = fresh()
    const v = P_(s, 'Vander Decken IX')
    const c = P_(s, BIG, 1)
    s = hit(s, v, 'player:1', 4)
    expect(where(s, c)).toBe('hand')
  })

  it("#140 Vegapunk's Six Satellites: three flying Satellites; one more each upkeep under six", () => {
    let s = fresh()
    ;({ s } = enter(s, "Vegapunk's Six Satellites"))
    expect(tokens(s, 0, 'Satellite')).toHaveLength(3)
    s = phase(s, 'upkeep')
    expect(tokens(s, 0, 'Satellite')).toHaveLength(4)
  })

  it('#141 Vegapunk, Punk Records: first artifact each turn draws, later ones scry', () => {
    let s = fresh()
    P_(s, 'Vegapunk, Punk Records')
    ;({ s } = enter(s, 'Enma'))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    ;({ s } = enter(s, 'Going Merry'))
    expect(s.pending?.ask.kind).toBe('arrange')
  })

  it('#142 Vinsmoke Judge: each player may put a permanent card onto the battlefield', () => {
    let s = fresh()
    const mine = P_(s, BIG, 0, 'hand')
    const theirs = P_(s, SMALL, 1, 'hand')
    ;({ s } = enter(s, 'Vinsmoke Judge'))
    s = answerAll(s, [[mine], [theirs]])
    expect([where(s, mine), where(s, theirs)]).toEqual(['battlefield', 'battlefield'])
    expect(s.cards[theirs]!.controller).toBe(1)
  })

  it('#144 Weatheria Downpour: return two Islands instead of paying; draw two', () => {
    let s = fresh()
    P_(s, 'basic:U')
    P_(s, 'basic:U')
    const w = P_(s, 'Weatheria Downpour', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: w, ability: 'islands' })
    s = act(s, { type: 'game/resolve', iid: w })
    expect(zone(s, 0, 'hand')).toHaveLength(4)
  })

  it("#145 Weatheria's Forecast: exile the top card; may cast it free", () => {
    let s = fresh()
    const top = P_(s, 'Buster Call', 0, 'library', {})
    s.players[0].zones.library = [top, ...s.players[0].zones.library.filter((i) => i !== top)]
    ;({ s } = cast(s, "Weatheria's Forecast", [], [true]))
    expect(where(s, top)).toBe('stack')
  })

  it('#146 Wiretap Den Den: look at a hand and top card; draw', () => {
    let s = fresh()
    P_(s, BIG, 1, 'hand')
    ;({ s } = cast(s, 'Wiretap Den Den', ['player:1'], [[]]))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(s.pending ?? null).toBeNull()
  })
})
