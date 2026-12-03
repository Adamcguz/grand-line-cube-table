// Golden tests: colorless artifact cards (Milestone 6, batch 7).
import { castCost } from './costs'
import { formatCost } from '../mana'
import { describe, expect, it } from 'vitest'
import { scriptStatus, usableAbilities } from './engine'
import { SCRIPTS } from './registry'
import { N, P_, act, ans, answerAll, cards, cast, d, endTurn, enter, fresh, hit, life, mv, ok, phase, pt, tokens, use, where, zone } from './goldens'

const BIG = 'Sandersonia' // 3/4 legendary green
const SMALL = 'Mink Courier' // 1/1 green
const TOUGH = 'Jarul' // 6/6 green

describe('artifacts', () => {
  it('#431 Adam Wood: artifact creatures get +0/+1', () => {
    const s = fresh()
    P_(s, 'Adam Wood')
    const p = P_(s, 'Pacifista PX-1')
    expect(pt(s, p)).toBe('4/5')
  })

  it("#432 Calm Belt Barrier: big creatures don't untap", () => {
    let s = fresh()
    P_(s, 'Calm Belt Barrier')
    const big = P_(s, TOUGH, 1, 'battlefield', { tapped: true })
    s = phase(s, 'end')
    s = endTurn(s)
    expect(s.cards[big]!.tapped).toBe(true)
  })

  it('#433 Den Den Mushi Fleet Signal: two charge counters; put in a creature with that mana value', () => {
    let s = fresh()
    let f: string
    ;({ s, iid: f } = enter(s, 'Den Den Mushi Fleet Signal'))
    expect(s.cards[f]!.counters.charge).toBe(2)
    const c = P_(s, 'Thatch', 0, 'hand') // MV 2
    s = use(s, f, 'signal', [[c]])
    expect(where(s, c)).toBe('battlefield')
  })

  it('#434 Egghead Assembly Line: Drone → Sky Drone → Pacifista', () => {
    let s = fresh()
    const e = P_(s, 'Egghead Assembly Line')
    s = use(s, e, 'drone')
    s = use(s, e, 'untap')
    s = use(s, e, 'sky')
    expect(tokens(s, 0, 'Sky Drone')).toHaveLength(1)
    s = use(s, e, 'untap')
    s = use(s, e, 'pacifista')
    expect(pt(s, tokens(s, 0, 'Pacifista')[0]!)).toBe('4/4')
  })

  it('#436 Eternal Log Pose: a land entering from your graveyard → scry 1', () => {
    let s = fresh()
    P_(s, 'Eternal Log Pose')
    const l = P_(s, 'basic:G', 0, 'graveyard')
    s = mv(s, l, 'battlefield')
    expect(s.pending?.ask.kind).toBe('arrange')
  })

  it('#437 Eternal Pose: draw; sacrifice for a basic land', () => {
    let s = fresh()
    let e: string
    ;({ s, iid: e } = enter(s, 'Eternal Pose'))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    const l = zone(s, 0, 'library')[0]!
    s = use(s, e, 'fetch', [[l]])
    expect(where(s, l)).toBe('battlefield')
  })

  it('#438 Fish-Man Pearl: scry 1 on entering', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Fish-Man Pearl'))
    expect(s.pending?.ask.kind).toBe('arrange')
  })

  it('#439 Flame Dial: 2 damage, or draw', () => {
    let s = fresh()
    const f = P_(s, 'Flame Dial')
    s = use(s, f, 'fire', ['player:1'])
    expect(life(s, 1)).toBe(18)
    const g = P_(s, 'Flame Dial')
    s = use(s, g, 'draw')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it("#440 Franky Shogun: destroys a nonland permanent; artifacts entering grow it and make it unblockable", () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let f: string
    ;({ s, iid: f } = enter(s, 'Franky Shogun'))
    expect(where(s, t)).toBe('graveyard')
    ;({ s } = enter(s, 'Flame Dial'))
    expect(s.cards[f]!.counters['+1/+1']).toBe(1)
    expect(d(s, f).keywords).toEqual(expect.arrayContaining(['trample', "can't be blocked"]))
  })

  it('#443 Golden Belfry of Shandora: untap X lands; scry 2 for 3+', () => {
    let s = fresh()
    const b = P_(s, 'Golden Belfry of Shandora')
    const l = P_(s, 'basic:G', 0, 'battlefield', { tapped: true })
    s = use(s, b, 'untap', [1, l])
    expect(s.cards[l]!.tapped).toBe(false)
  })

  it('#444 Golden Den Den Mushi: Buster Call destroys their cheap nonland permanents', () => {
    let s = fresh()
    const g = P_(s, 'Golden Den Den Mushi')
    const cheap = P_(s, SMALL, 1)
    const big = P_(s, TOUGH, 1)
    s = use(s, g, 'busterCall')
    expect([where(s, cheap), where(s, big)]).toEqual(['graveyard', 'battlefield'])
  })

  it("#445 Hogback's Operating Table: sacrifice a creature to draw", () => {
    let s = fresh()
    const t = P_(s, "Hogback's Operating Table")
    P_(s, SMALL)
    s = use(s, t, 'operate')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it("#446 Hogback's Stitch-Clamp: +1/-1; the equipped creature dying draws two", () => {
    let s = fresh()
    const c = P_(s, BIG)
    P_(s, "Hogback's Stitch-Clamp", 0, 'battlefield', { attachedTo: c })
    expect(pt(s, c)).toBe('4/3')
    s = mv(s, c, 'graveyard')
    expect(zone(s, 0, 'hand')).toHaveLength(2)
  })

  it("#447 Impact Dial: doesn't untap; {4} untaps; tapped at upkeep hurts", () => {
    let s = fresh()
    let i: string
    ;({ s, iid: i } = enter(s, 'Impact Dial'))
    s = use(s, i, 'mana')
    s = endTurn(s, 2)
    expect(s.cards[i]!.tapped).toBe(true)
    s = phase(s, 'upkeep')
    expect(life(s, 0)).toBe(19)
    s = use(s, i, 'untap')
    expect(s.cards[i]!.tapped).toBe(false)
  })

  it('#448 Jewel of the Golden Lion: sacrifice it and discard your hand for mana', () => {
    let s = fresh()
    const j = P_(s, 'Jewel of the Golden Lion')
    P_(s, 'basic:G', 0, 'hand')
    s = use(s, j, 'mana')
    expect(zone(s, 0, 'hand')).toHaveLength(0)
    expect(where(s, j)).toBe('graveyard')
  })

  it('#449 #476 Kairoseki Anchor taxes noncreature spells; Seastone Prison Cell reminders', () => {
    const s = fresh()
    P_(s, 'Kairoseki Anchor', 1)
    expect(formatCost(castCost(s, P_(s, 'Gomu Gomu no Pistol', 0, 'hand'), cards))).toBe('{1}{R}')
    expect(formatCost(castCost(s, P_(s, 'Mink Courier', 0, 'hand'), cards))).toBe(cards[N('Mink Courier')]!.cost)
    expect(SCRIPTS.get(N('Seastone Prison Cell'))!.reminders?.length).toBeGreaterThan(0)
  })

  it("#450 Kikoku, Law's Blade: +2/+2, protection; hits bounce", () => {
    let s = fresh()
    const c = P_(s, BIG)
    P_(s, 'Kikoku', 0, 'battlefield', { attachedTo: c })
    expect(d(s, c).keywords).toEqual(expect.arrayContaining(['protection from red', 'protection from blue']))
    const t = P_(s, TOUGH, 1)
    s = hit(s, c, 'player:1', 5)
    expect(where(s, t)).toBe('hand')
  })

  it('#451 Lifeboats of the Merry: save a creature; draw for a Straw-Hat', () => {
    let s = fresh()
    const l = P_(s, 'Lifeboats of the Merry')
    const sh = P_(s, 'Sniper King')
    s = use(s, l, 'save')
    expect(where(s, sh)).toBe('hand')
    expect(zone(s, 0, 'hand')).toHaveLength(2)
  })

  it('#452 Log Pose: sacrifice to draw', () => {
    let s = fresh()
    const l = P_(s, 'Log Pose')
    s = use(s, l, 'draw')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it("#455 Nami's Weather Charts: draw, then it goes on top", () => {
    let s = fresh()
    const n = P_(s, "Nami's Weather Charts")
    s = use(s, n, 'draw')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(zone(s, 0, 'library')[0]).toBe(n)
  })

  it('#456 National Treasure of Mary Geoise: draw three; a combat hit steals it', () => {
    let s = fresh()
    let t: string
    ;({ s, iid: t } = enter(s, 'National Treasure of Mary Geoise'))
    expect(zone(s, 0, 'hand')).toHaveLength(3)
    const a = P_(s, BIG, 1)
    s = hit(s, a, 'player:0', 3)
    expect(s.cards[t]!.controller).toBe(1)
    expect(zone(s, 1, 'hand')).toHaveLength(3)
  })

  it("#457 Noah: 3 damage on entering", () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let n: string
    ;({ s, iid: n } = enter(s, 'Noah'))
    expect(s.cards[t]!.damage).toBe(3)
    expect(usableAbilities(s, n, cards).map((a) => a.id)).toContain('crew')
  })

  it('#458 Ohara Reactor: a coin flip each upkeep', () => {
    let s = fresh()
    P_(s, 'Ohara Reactor')
    s = phase(s, 'upkeep')
    expect(s.log.some((l) => /Ohara Reactor: Adam (won|lost) the flip/.test(l.text))).toBe(true)
  })

  it('#459 Oro Jackson: attacking adds loyalty and draws with a legend', () => {
    let s = fresh()
    const o = P_(s, 'Oro Jackson')
    const w = P_(s, 'Perona', 0, 'battlefield', { counters: { loyalty: 3 } })
    P_(s, BIG)
    s = act(s, { type: 'game/attack', iid: o, target: 'player' })
    expect(s.cards[w]!.counters.loyalty).toBe(4)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#460 Pacifista Laser Unit: X counters; remove one for 1 damage', () => {
    let s = fresh()
    let p: string
    ;({ s, iid: p } = enter(s, 'Pacifista Laser Unit'))
    s = ans(s, 3)
    expect(pt(s, p)).toBe('3/3')
    s = use(s, p, 'laser', ['player:1'])
    expect(life(s, 1)).toBe(19)
    expect(pt(s, p)).toBe('2/2')
  })

  it('#461 Pacifista PX-0: dies → two deathtouch Constructs', () => {
    let s = fresh()
    const p = P_(s, 'Pacifista PX-0')
    s = mv(s, p, 'graveyard')
    expect(d(s, tokens(s, 0, 'Construct')[0]!).keywords).toContain('deathtouch')
  })

  it('#462 Pacifista PX-1: attacks → 1 to each defending creature', () => {
    let s = fresh()
    const p = P_(s, 'Pacifista PX-1')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: p, target: 'player' })
    expect(s.cards[t]!.damage).toBe(1)
  })

  it('#463 Pluton: casting it destroys up to two nonland permanents', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    const b = P_(s, TOUGH, 1)
    const p = P_(s, 'Pluton', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: p })
    s = answerAll(s, [a, b])
    expect([where(s, a), where(s, b)]).toEqual(['graveyard', 'graveyard'])
  })

  it('#464 Pocket Den Den: look at a top card; draw next upkeep', () => {
    let s = fresh()
    const p = P_(s, 'Pocket Den Den')
    s = use(s, p, 'look', ['player:1', []])
    s = endTurn(s)
    s = phase(s, 'upkeep')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#465 Polar Tang: three charges; the last makes a Treasure and a creature', () => {
    let s = fresh()
    let t: string
    ;({ s, iid: t } = enter(s, 'Polar Tang'))
    s.cards[t]!.counters.charge = 1
    s = use(s, t, 'dive')
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
    expect(d(s, t).isCreature).toBe(true)
  })

  it('#466 Poneglyph: top four, one to hand', () => {
    let s = fresh()
    const p = P_(s, 'Poneglyph')
    const top = zone(s, 0, 'library')[0]!
    s = use(s, p, 'read', [[top]])
    expect(where(s, top)).toBe('hand')
  })

  it('#468 Punk Records Archive: new seven; the old hands come back at end step', () => {
    let s = fresh(10)
    const a = P_(s, 'Punk Records Archive')
    const keep = P_(s, BIG, 0, 'hand')
    s = use(s, a, 'archive')
    expect(zone(s, 0, 'hand')).toHaveLength(7)
    s = phase(s, 'end')
    expect(zone(s, 0, 'hand')).toEqual([keep])
  })

  it('#469 Rain Dinners Casino Chips: exile discards; spend one for a Treasure', () => {
    let s = fresh()
    const c = P_(s, 'Rain Dinners Casino Chips')
    const h = P_(s, 'basic:G', 0, 'hand')
    s = act(s, { type: 'game/move', iid: h, to: 'graveyard' })
    s = ans(s, true)
    expect(where(s, h)).toBe('exile')
    s = use(s, c, 'cash', [0])
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
  })

  it('#470 Road Poneglyph Relic: stores charge for your next main phase', () => {
    let s = fresh()
    const r = P_(s, 'Road Poneglyph Relic')
    s = use(s, r, 'charge')
    s = endTurn(s, 2)
    s = phase(s, 'main1')
    expect(s.cards[r]!.counters.charge ?? 0).toBe(0)
    expect(s.log.some((l) => /Road Poneglyph Relic/.test(l.text))).toBe(true)
  })

  it('#472 S-Shark: fetch a land tapped', () => {
    let s = fresh()
    const l = zone(s, 0, 'library')[0]!
    ;({ s } = enter(s, 'S-Shark'))
    s = ans(s, [l])
    expect(where(s, l)).toBe('battlefield')
  })

  it('#473 Saint Jaygarcia Saturn: colorless spells exile colored permanents; 0 burns colored creatures', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Saint Jaygarcia Saturn'))
    s = act(s, { type: 'game/cast', iid: P_(s, 'Flame Dial', 0, 'hand') })
    expect(where(s, t)).toBe('exile')
    const c = P_(s, SMALL, 1)
    s = use(s, w, 'loyalty0')
    expect(s.cards[c]!.damage).toBe(3)
  })

  it('#474 Sandai Kitetsu: your second spell makes a Samurai and Kitetsu attaches', () => {
    let s = fresh()
    const k = P_(s, 'Sandai Kitetsu')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    const [sam] = tokens(s, 0, 'Samurai')
    expect(s.cards[k]!.attachedTo).toBe(sam)
    expect(d(s, sam!).keywords).toEqual(expect.arrayContaining(['trample', 'haste']))
  })

  it("#475 Sea Prism Cuffs: attaches to an opposing creature; it can't attack", () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Sea Prism Cuffs'))
    expect(d(s, t).keywords).toContain("can't attack")
  })

  it('#477 Seastone Totem: their Fruit-Users lose all abilities', () => {
    const s = fresh()
    P_(s, 'Seastone Totem')
    const t = P_(s, BIG, 1)
    expect(d(s, t).keywords).not.toContain('deathtouch')
  })

  it('#478 Seraphim Replication Unit: nontoken creatures get an artifact copy until end step', () => {
    let s = fresh()
    P_(s, 'Seraphim Replication Unit')
    ;({ s } = enter(s, SMALL))
    const copy = tokens(s, 0)[0]!
    expect(d(s, copy).types).toMatch(/Artifact/)
    s = phase(s, 'end')
    expect(s.cards[copy]).toBeUndefined()
  })

  it('#479 Seraphim, Lineage Factor: enters as a copy of a legend in a graveyard', () => {
    let s = fresh()
    P_(s, BIG, 1, 'graveyard')
    let sf: string
    ;({ s, iid: sf } = enter(s, 'Seraphim, Lineage Factor'))
    s = ans(s, [zone(s, 1, 'graveyard')[0]])
    expect(s.cards[sf]!.num).toBe(N(BIG))
    expect(d(s, sf).keywords).toContain('flying')
  })

  it('#480 Shusui: equip Samurai for {0}; hits make them discard and untap lands', () => {
    let s = fresh()
    const sam = P_(s, 'Denjiro')
    const sh = P_(s, 'Shusui')
    s = use(s, sh, 'equipSamurai')
    expect(pt(s, sam)).toBe('4/5')
    const c = P_(s, 'basic:G', 1, 'hand')
    s = hit(s, sam, 'player:1', 4)
    s = answerAll(s, [[]])
    expect(where(s, c)).toBe('graveyard')
  })

  it('#482 The One Piece: protection until your next turn; bounty upkeep; draw per counter', () => {
    let s = fresh()
    let o: string
    ;({ s, iid: o } = enter(s, 'The One Piece'))
    const a = P_(s, BIG, 1)
    s = hit(s, a, 'player:0', 3)
    expect(life(s, 0)).toBe(20)
    s = endTurn(s, 2)
    s = phase(s, 'upkeep')
    expect(s.cards[o]!.counters.bounty).toBe(1)
    expect(life(s, 0)).toBe(19)
    s = use(s, o, 'draw')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#483 Thousand Sunny: attacking puts a cheap artifact in; Nakama draws once a turn', () => {
    let s = fresh()
    const ts = P_(s, 'Thousand Sunny')
    const a = P_(s, 'Flame Dial', 0, 'hand')
    s = act(s, { type: 'game/attack', iid: ts, target: 'player' })
    s = ans(s, [a])
    expect(where(s, a)).toBe('battlefield')
  })

  it('#484 Thriller Bark, Ghost Ship: mill each upkeep; raise a cheap creature', () => {
    let s = fresh()
    const g = P_(s, 'Thriller Bark, Ghost Ship')
    s = phase(s, 'upkeep')
    expect(zone(s, 0, 'graveyard')).toHaveLength(1)
    const c = P_(s, BIG, 0, 'graveyard')
    s = use(s, g, 'raise', [c])
    expect(where(s, c)).toBe('battlefield')
  })

  it("#485 Uranus, Ancient Weapon: casting it takes control of the opponent's next turn", () => {
    let s = fresh()
    const u = P_(s, 'Uranus, Ancient Weapon', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: u })
    expect(s.controlNextTurn).toEqual({ controller: 0, controlled: 1, active: false })
    ok(s)
  })

  it("#486 Vegapunk's Power Core: mana read from its text", () => {
    const s = fresh()
    const v = P_(s, "Vegapunk's Power Core")
    expect(scriptStatus(s.cards[v], cards)).toBe('scripted')
  })

  it('#487 #488 #489 #490 #491 Vivre Cards: draw when their legend enters', () => {
    for (const [card, legend] of [
      ['Vivre Card of Big Mom', 'Big Mom'],
      ['Vivre Card of Kaido', 'Kaido'],
      ['Vivre Card of Roger', 'Gol D. Roger'],
      ['Vivre Card of Shanks', 'Shanks'],
      ['Vivre Card of Whitebeard', 'Edward Newgate'],
    ] as const) {
      let s = fresh()
      P_(s, card)
      ;({ s } = enter(s, legend))
      expect(s.log.some((l) => /Adam drew a card/.test(l.text)), card).toBe(true)
    }
  })

  it('#492 Void Century Chalice: counters spells with mana value equal to its counters', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Void Century Chalice'))
    s = ans(s, 1)
    const sp = P_(s, 'Jujika Cross Fire', 1, 'hand')
    s.holder = 1
    s = act(s, { type: 'game/cast', iid: sp })
    s = ans(s, 'player:0') // its target first, then the Chalice counters it
    expect(where(s, sp)).toBe('graveyard')
  })

  it('#493 Wado Ichimonji: living weapon Germ 4/4 with vigilance and lifelink', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Wado Ichimonji'))
    const [g] = tokens(s, 0, 'Phyrexian Germ')
    expect(pt(s, g!)).toBe('4/4')
    expect(d(s, g!).keywords).toEqual(expect.arrayContaining(['vigilance', 'lifelink']))
  })

  it('#494 Yoru: +3/+0 and Haki; destroys what it damages; Mihawk gets double strike', () => {
    let s = fresh()
    const m = P_(s, 'Dracule Mihawk')
    P_(s, 'Yoru', 0, 'battlefield', { attachedTo: m })
    expect(pt(s, m)).toBe('7/3')
    expect(d(s, m).keywords).toContain('double strike')
    const t = P_(s, TOUGH, 1)
    s = hit(s, m, t, 1)
    expect(where(s, t)).toBe('graveyard')
  })
})
