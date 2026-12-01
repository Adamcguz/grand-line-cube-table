// Golden tests: green cards (Milestone 6, batch 5).
import { describe, expect, it } from 'vitest'
import { lethalCreatures, scriptStatus, usableAbilities } from './engine'
import { SCRIPTS } from './registry'
import { N, P_, act, ans, answerAll, cards, cast, d, endTurn, enter, fresh, hit, life, mv, ok, phase, pt, tokens, use, where, zone } from './goldens'

const BIG = 'Sandersonia' // 3/4 legendary, reach, deathtouch
const SMALL = 'Mink Courier' // 1/1 Mink
const ART = 'Enma' // legendary artifact equipment

describe('green', () => {
  it('#296 Adam Tree Seed: enchants a land (the extra {G} is a reminder)', () => {
    let s = fresh()
    const l = P_(s, 'basic:G')
    let a: string
    ;({ s, iid: a } = cast(s, 'Adam Tree Seed'))
    expect(s.cards[a]!.attachedTo).toBe(l)
  })

  it('#297 Ambush Beast: a 3/3 reach Beast that fights', () => {
    let s = fresh()
    const t = P_(s, SMALL, 1)
    ;({ s } = cast(s, 'Ambush Beast', [t]))
    expect(where(s, t)).toBe('battlefield')
    expect(lethalCreatures(s, cards)).toContain(t)
    expect(d(s, tokens(s, 0, 'Beast')[0]!).keywords).toContain('reach')
  })

  it('#298 Aramaki: destroy an artifact or enchantment', () => {
    let s = fresh()
    const a = P_(s, ART, 1)
    ;({ s } = enter(s, 'Aramaki'))
    expect(where(s, a)).toBe('graveyard')
  })

  it('#299 Armament Haki Brawl: +1/+1 and Haki, then fight', () => {
    let s = fresh()
    const mine = P_(s, BIG)
    const theirs = P_(s, SMALL, 1)
    ;({ s } = cast(s, 'Armament Haki Brawl'))
    expect(pt(s, mine)).toBe('4/5')
    expect(d(s, mine).keywords).toContain('haki')
    expect(lethalCreatures(s, cards)).toContain(theirs)
  })

  it('#300 Baku Baku Feast: destroy an artifact; make a Food', () => {
    let s = fresh()
    const a = P_(s, ART, 1)
    ;({ s } = cast(s, 'Baku Baku Feast'))
    expect(where(s, a)).toBe('graveyard')
    expect(tokens(s, 0, 'Food')).toHaveLength(1)
  })

  it('#301 #317 #327 #361 Bepo, Explore Jaya, Log Pose Dash, Treasure Hunter’s Map: extra land drops are reminders', () => {
    for (const n of ['Bepo', 'Explore Jaya', 'Log Pose Dash', "Treasure Hunter's Map"]) expect(SCRIPTS.get(N(n))!.reminders?.length).toBeGreaterThan(0)
    let s = fresh()
    ;({ s } = cast(s, 'Explore Jaya'))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    s = fresh()
    P_(s, 'Log Pose Dash')
    ;({ s } = enter(s, 'basic:G'))
    ;({ s } = enter(s, 'basic:G'))
    expect(life(s, 0)).toBe(19)
    s = fresh()
    const b = P_(s, 'Bepo')
    s = use(s, b, 'look', [[]])
    expect(s.pending ?? null).toBeNull()
  })

  it('#302 Boa Tutor: a creature with mana value 3 or less', () => {
    let s = fresh()
    const c = P_(s, BIG, 0, 'library')
    ;({ s } = cast(s, 'Boa Tutor', [], [[c]]))
    expect(where(s, c)).toBe('hand')
  })

  it('#303 Call of the Sea Kings: sacrifice a green creature; fetch a green creature', () => {
    let s = fresh()
    const sac = P_(s, SMALL)
    const want = P_(s, BIG, 0, 'library')
    ;({ s } = cast(s, 'Call of the Sea Kings', [], [[want]]))
    expect(where(s, sac)).toBe('graveyard')
    expect(where(s, want)).toBe('battlefield')
  })

  it('#304 Calm Belt Sea King Spawn: */*+1', () => {
    const s = fresh()
    const k = P_(s, 'Calm Belt Sea King Spawn')
    P_(s, 'basic:G', 0, 'graveyard')
    expect(pt(s, k)).toBe('1/2')
  })

  it('#305 Carrot: 5/5 with four lands; Nakama +2/+2 and trample', () => {
    let s = fresh()
    const c = P_(s, 'Carrot')
    for (let i = 0; i < 4; i++) P_(s, 'basic:G')
    expect(pt(s, c)).toBe('5/5')
    ;({ s } = enter(s, 'Sniper King'))
    s = answerAll(s, [])
    expect(pt(s, c)).toBe('7/7')
    expect(d(s, c).keywords).toContain('trample')
  })

  it('#308 Curly Dadan: small creatures get +2/+0 and haste', () => {
    const s = fresh()
    P_(s, 'Curly Dadan')
    const c = P_(s, SMALL)
    expect(pt(s, c)).toBe('3/1')
    expect(d(s, c).keywords).toContain('haste')
  })

  it('#309 Dorry and Brogy: +X/+X and trample for your team', () => {
    let s = fresh()
    const c = P_(s, SMALL)
    ;({ s } = enter(s, 'Dorry and Brogy'))
    expect(pt(s, c)).toBe('3/3')
  })

  it("#310 Drum Kingdom Doctor's Remedy: return a creature card, gain 3, draw", () => {
    let s = fresh()
    const g = P_(s, BIG, 0, 'graveyard')
    ;({ s } = cast(s, "Drum Kingdom Doctor's Remedy"))
    expect(where(s, g)).toBe('hand')
    expect(life(s, 0)).toBe(23)
    expect(zone(s, 0, 'hand')).toHaveLength(2)
  })

  it('#311 Drum Kingdom Reindeer Herd: sacrifice for a basic land', () => {
    let s = fresh()
    const r = P_(s, 'Drum Kingdom Reindeer Herd')
    const l = zone(s, 0, 'library')[0]!
    s = use(s, r, 'fetch', [[l]])
    expect(where(s, l)).toBe('battlefield')
    expect(s.cards[l]!.tapped).toBe(true)
  })

  it('#312 Elbaph Charge: up to two cheap creatures from the top six', () => {
    let s = fresh(0)
    const a = P_(s, BIG, 0, 'library')
    const b = P_(s, SMALL, 0, 'library')
    for (let i = 0; i < 4; i++) P_(s, 'basic:G', 0, 'library')
    ;({ s } = cast(s, 'Elbaph Charge', [], [[a, b]]))
    expect([where(s, a), where(s, b)]).toEqual(['battlefield', 'battlefield'])
  })

  it('#313 Elbaph Digging: up to two lands or artifacts from the top five', () => {
    let s = fresh(0)
    const a = P_(s, ART, 0, 'library')
    const l = P_(s, 'basic:G', 0, 'library')
    for (let i = 0; i < 3; i++) P_(s, BIG, 0, 'library')
    ;({ s } = cast(s, 'Elbaph Digging', [], [[a, l]]))
    expect([where(s, a), where(s, l)]).toEqual(['hand', 'hand'])
  })

  it('#314 Elbaph Harvest: one basic tapped onto the battlefield, one to hand', () => {
    let s = fresh()
    const [a, b] = zone(s, 0, 'library')
    ;({ s } = cast(s, 'Elbaph Harvest', [], [[a, b], [b]]))
    expect([where(s, a!), where(s, b!)]).toEqual(['hand', 'battlefield'])
    expect(s.cards[b!]!.tapped).toBe(true)
  })

  it('#315 Elbaph Saga: draw equal to your greatest power', () => {
    let s = fresh()
    P_(s, BIG)
    ;({ s } = cast(s, 'Elbaph Saga'))
    expect(zone(s, 0, 'hand')).toHaveLength(3)
  })

  it('#316 Elbaph Warrior Giant: a 2/2 Giant on entering and dying', () => {
    let s = fresh()
    let g: string
    ;({ s, iid: g } = enter(s, 'Elbaph Warrior Giant'))
    s = mv(s, g, 'graveyard')
    expect(tokens(s, 0, 'Giant Warrior')).toHaveLength(2)
  })

  it('#318 Franky Family Scrapper: exile an artifact or enchantment', () => {
    let s = fresh()
    const a = P_(s, ART, 1)
    ;({ s } = enter(s, 'Franky Family Scrapper'))
    expect(where(s, a)).toBe('exile')
  })

  it('#319 #362 Gedatsu and Wanda: a creature or land from the top', () => {
    for (const n of ['Gedatsu', 'Wanda']) {
      let s = fresh(0)
      const c = P_(s, BIG, 0, 'library')
      for (let i = 0; i < 4; i++) P_(s, ART, 0, 'library')
      ;({ s } = enter(s, n))
      s = ans(s, [c])
      expect(where(s, c)).toBe('hand')
    }
  })

  it('#320 #321 Grand Line Chord and Recruitment: a creature with MV X or less onto the battlefield', () => {
    let s = fresh()
    const c = P_(s, BIG, 0, 'library')
    ;({ s } = cast(s, 'Grand Line Chord', [], [3, [c]]))
    expect(where(s, c)).toBe('battlefield')
    s = fresh()
    const p = P_(s, 'Thatch', 0, 'library') // a red Pirate
    ;({ s } = cast(s, 'Grand Line Recruitment', [], [2, [p]]))
    expect(where(s, p)).toBe('battlefield')
  })

  it('#322 Haki Coating Growth: +3/+3, Haki, hexproof; draw', () => {
    let s = fresh()
    const c = P_(s, SMALL)
    ;({ s } = cast(s, 'Haki Coating Growth'))
    expect(pt(s, c)).toBe('4/4')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#323 Jarul: other Giants get +2/+2', () => {
    const s = fresh()
    P_(s, 'Jarul')
    const g = P_(s, 'Elbaph Warrior Giant')
    expect(pt(s, g)).toBe('6/6')
  })

  it('#324 Kabu and Bian: combat damage makes a Treasure', () => {
    let s = fresh()
    const k = P_(s, 'Kabu and Bian')
    s = hit(s, k, 'player:1', 1)
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
  })

  it("#325 Kung Fu Dugong: a player's graveyard goes to the bottom of their library", () => {
    let s = fresh()
    P_(s, BIG, 1, 'graveyard')
    ;({ s } = enter(s, 'Kung Fu Dugong'))
    s = ans(s, 'player:1')
    expect(zone(s, 1, 'graveyard')).toHaveLength(0)
    expect(zone(s, 1, 'library')).toHaveLength(11)
  })

  it('#326 Little Oars Jr.: +1/+1 counters on your other creatures', () => {
    let s = fresh()
    const c = P_(s, SMALL)
    ;({ s } = enter(s, 'Little Oars Jr.'))
    expect(s.cards[c]!.counters['+1/+1']).toBe(1)
  })

  it('#328 Margaret: a cheap creature onto the battlefield', () => {
    let s = fresh()
    const c = P_(s, BIG, 0, 'library')
    ;({ s } = enter(s, 'Margaret'))
    s = ans(s, [c])
    expect(where(s, c)).toBe('battlefield')
  })

  it('#329 Marigold: a Snake each upkeep', () => {
    let s = fresh()
    P_(s, 'Marigold')
    s = phase(s, 'upkeep')
    expect(tokens(s, 0, 'Snake')).toHaveLength(1)
  })

  it('#330 Mink Alliance: two Minks; +1/+1; legends have vigilance', () => {
    let s = fresh()
    const leg = P_(s, BIG)
    ;({ s } = enter(s, 'Mink Alliance'))
    expect(pt(s, tokens(s, 0, 'Mink Warrior')[0]!)).toBe('2/2')
    expect(d(s, leg).keywords).toContain('vigilance')
  })

  it('#331 #342 #343 #345 #346 #358 Mink Courier, Pekoms, Pound, Sandersonia, Satori, Tontatta Farmer: read from their text', () => {
    let s = fresh()
    for (const n of ['Mink Courier', 'Pekoms', 'Pound', 'Sandersonia', 'Satori', 'Tontatta Farmer']) {
      const c = P_(s, n)
      expect(scriptStatus(s.cards[c], cards)).toBe('scripted')
      const mana = usableAbilities(s, c, cards).find((a) => a.id === 'mana')
      if (mana) s = use(s, c, 'mana')
    }
    const sand = zone(s, 0, 'battlefield').find((i) => s.cards[i]!.num === N('Sandersonia'))!
    expect(d(s, sand).keywords).toEqual(expect.arrayContaining(['reach', 'deathtouch']))
  })

  it('#333 Mink Pack Leader: other Minks +1/+1; Electro hits whatever it blocks', () => {
    let s = fresh()
    const l = P_(s, 'Mink Pack Leader')
    const m = P_(s, SMALL)
    expect(pt(s, m)).toBe('2/2')
    const a = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: a, target: 'player' })
    s = act(s, { type: 'game/block', iid: l, blocking: a })
    expect(s.cards[a]!.damage).toBe(2)
  })

  it('#334 Mink Shaman: {G} for each Forest and other Mink', () => {
    let s = fresh()
    const sh = P_(s, 'Mink Shaman')
    P_(s, 'basic:G')
    P_(s, SMALL)
    s = use(s, sh, 'mana')
    expect(s.log.at(-1)!.text).toMatch(/added \{G\}\{G\}/)
  })

  it('#335 Mink Tracker: landfall Treasure', () => {
    let s = fresh()
    P_(s, 'Mink Tracker')
    ;({ s } = enter(s, 'basic:G'))
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
  })

  it('#336 Mont Blanc Cricket, Jaya Explorer: +1 makes a land a 4/4 haste creature; −1 digs a land', () => {
    let s = fresh()
    const l = P_(s, 'basic:G', 0, 'battlefield', { tapped: true })
    let w: string
    ;({ s, iid: w } = enter(s, 'Mont Blanc Cricket'))
    s = use(s, w, 'loyalty+1')
    expect(s.cards[l]!.tapped).toBe(false)
    expect(pt(s, l)).toBe('4/4')
    expect(d(s, l).isCreature).toBe(true)
    s = endTurn(s, 2)
    const top = zone(s, 0, 'library')[0]!
    s = use(s, w, 'loyalty-1', [[top]])
    expect(where(s, top)).toBe('battlefield')
  })

  it('#337 Montblanc Cricket, Salvage Diver: up to two lands from library or graveyard, tapped', () => {
    let s = fresh()
    const g = P_(s, 'basic:G', 0, 'graveyard')
    const l = zone(s, 0, 'library')[0]!
    ;({ s } = enter(s, 'Montblanc Cricket'))
    s = ans(s, [g, l])
    expect([where(s, g), where(s, l)]).toEqual(['battlefield', 'battlefield'])
  })

  it('#338 News Coo: {1}, {T}: scry 1', () => {
    let s = fresh()
    const n = P_(s, 'News Coo')
    s = use(s, n, 'scry')
    expect(s.pending?.ask.kind).toBe('arrange')
  })

  it('#339 #347 Ohm and Sea Forest Eel: landfall mana is logged', () => {
    for (const n of ['Ohm', 'Sea Forest Eel']) {
      let s = fresh()
      P_(s, n)
      ;({ s } = enter(s, 'basic:G'))
      expect(s.log.some((l) => /added .*mana|added \{/.test(l.text))).toBe(true)
    }
  })

  it('#340 Pedro, Guardian of Zou: dies → a basic land, tapped', () => {
    let s = fresh()
    const p = P_(s, 'Pedro, Guardian of Zou')
    const l = zone(s, 0, 'library')[0]!
    s = mv(s, p, 'graveyard')
    s = ans(s, [l])
    expect(where(s, l)).toBe('battlefield')
  })

  it('#341 Pedro, Mink Warrior: dies → 4 damage to an opposing creature', () => {
    let s = fresh()
    const p = P_(s, 'Pedro, Mink Warrior')
    const t = P_(s, BIG, 1)
    expect(d(s, p).keywords).toEqual(expect.arrayContaining(['vigilance', 'haste', 'haki']))
    s = mv(s, p, 'graveyard')
    expect(s.cards[t]!.damage).toBe(4)
  })

  it('#344 Salvage Dive: return a card from exile (Salvage Dive exiles itself)', () => {
    let s = fresh()
    const e = P_(s, BIG, 0, 'exile')
    let sd: string
    ;({ s, iid: sd } = cast(s, 'Salvage Dive'))
    expect(where(s, e)).toBe('hand')
    expect(where(s, sd)).toBe('exile')
  })

  it('#348 Sea Forest Heart: a Plant per land; landfall grows Plants', () => {
    let s = fresh()
    P_(s, 'basic:G')
    P_(s, 'basic:G')
    ;({ s } = enter(s, 'Sea Forest Heart'))
    expect(tokens(s, 0, 'Plant')).toHaveLength(2)
    ;({ s } = enter(s, 'basic:G'))
    expect(pt(s, tokens(s, 0, 'Plant')[0]!)).toBe('1/2')
  })

  it('#349 Sea Forest Library: draw two more; keep them by paying or put back', () => {
    let s = fresh()
    P_(s, 'Sea Forest Library')
    s = phase(s, 'draw')
    s = ans(s, true)
    const hand = zone(s, 0, 'hand')
    expect(hand.length).toBe(3)
    s = answerAll(s, [hand.slice(0, 2), 0, 2])
    expect(life(s, 0)).toBe(16)
    expect(zone(s, 0, 'hand')).toHaveLength(2)
  })

  it('#350 Sea Forest Reclamation: destroy up to two; draw for a legendary', () => {
    let s = fresh()
    const a = P_(s, ART, 1)
    ;({ s } = cast(s, 'Sea Forest Reclamation', [a, null]))
    expect(where(s, a)).toBe('graveyard')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#351 Sea Forest Scavenger: creature cards grow it; spells shrink it', () => {
    let s = fresh()
    const sc = P_(s, 'Sea Forest Scavenger')
    const c = P_(s, BIG, 1, 'graveyard')
    s = use(s, sc, 'scavenge', [c])
    expect(s.cards[sc]!.counters['+1/+1']).toBe(1)
    expect(life(s, 0)).toBe(21)
  })

  it('#352 Sea King Bite: your creature deals its power', () => {
    let s = fresh()
    P_(s, BIG)
    const t = P_(s, 'Jarul', 1)
    ;({ s } = cast(s, 'Sea King Bite'))
    expect(s.cards[t]!.damage).toBe(3)
  })

  it('#353 Shoujou: a land going to your graveyard pumps him', () => {
    let s = fresh()
    const sh = P_(s, 'Shoujou')
    const l = P_(s, 'basic:G')
    s = mv(s, l, 'graveyard')
    expect(pt(s, sh)).toBe('3/4')
  })

  it('#354 Spirit of Zou: bestowed it enchants; landfall makes a Mink (or a copy if you pay)', () => {
    let s = fresh()
    const host = P_(s, BIG)
    const z = P_(s, 'Spirit of Zou', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: z, ability: 'bestow' })
    s = act(s, { type: 'game/resolve', iid: z })
    expect(s.cards[z]!.attachedTo).toBe(host)
    expect(pt(s, host)).toBe('4/5')
    expect(d(s, z).isCreature).toBe(false)
    ;({ s } = enter(s, 'basic:G'))
    s = ans(s, false)
    expect(pt(s, tokens(s, 0, 'Mink')[0]!)).toBe('2/2') // +1/+1 during your turn
    ok(s)
  })

  it('#355 Sunlight Tree Eve: returns a land; lands to the graveyard make Treants that return lands', () => {
    let s = fresh()
    const g = P_(s, 'basic:G', 0, 'graveyard')
    ;({ s } = enter(s, 'Sunlight Tree Eve'))
    expect(where(s, g)).toBe('battlefield')
    s = mv(s, g, 'graveyard')
    const [treant] = tokens(s, 0, 'Treant')
    expect(pt(s, treant!)).toBe('5/3')
    s = mv(s, treant!, 'graveyard')
    expect(where(s, g)).toBe('battlefield')
    expect(s.cards[g]!.tapped).toBe(true)
  })

  it('#356 Survival on Little Garden: discard a creature card to search for one', () => {
    let s = fresh()
    const sv = P_(s, 'Survival on Little Garden')
    P_(s, SMALL, 0, 'hand')
    const want = P_(s, BIG, 0, 'library')
    s = use(s, sv, 'survive', [[want]])
    expect(where(s, want)).toBe('hand')
  })

  it('#357 Tension Hormones: pay life for mana; +1/+0 per 4 life', () => {
    let s = fresh()
    const c = P_(s, SMALL)
    ;({ s } = cast(s, 'Tension Hormones', [], [8]))
    expect(life(s, 0)).toBe(12)
    expect(pt(s, c)).toBe('3/1')
  })

  it('#359 Tontatta Kingdom Rally: three mana Dwarves', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Tontatta Kingdom Rally'))
    const ds = tokens(s, 0, 'Dwarf')
    expect(ds).toHaveLength(3)
    expect(usableAbilities(s, ds[0]!, cards).map((a) => a.id)).toContain('mana')
  })

  it('#360 Tontatta Memory Keeper: a card back to hand (a land onto the battlefield)', () => {
    let s = fresh()
    const l = P_(s, 'basic:G', 0, 'graveyard')
    const c = P_(s, BIG, 0, 'graveyard')
    ;({ s } = enter(s, 'Tontatta Memory Keeper'))
    s = ans(s, l)
    expect(where(s, l)).toBe('battlefield')
    void c
  })

  it('#363 Wave of the Giants: top X, permanents with MV ≤ X onto the battlefield', () => {
    let s = fresh(0)
    const a = P_(s, BIG, 0, 'library')
    const b = P_(s, 'Jarul', 0, 'library')
    P_(s, 'basic:G', 0, 'library')
    ;({ s } = cast(s, 'Wave of the Giants', [], [3]))
    expect([where(s, a), where(s, b)]).toEqual(['battlefield', 'graveyard'])
  })

  it('#364 Wyper: pay 5 life, 7 damage', () => {
    let s = fresh()
    const w = P_(s, 'Wyper')
    const t = P_(s, 'Jarul', 1)
    s = use(s, w, 'reject', [t])
    expect(s.cards[t]!.damage).toBe(7)
    expect(life(s, 0)).toBe(15)
  })

  it('#365 Yokozuna: a defending creature must block it', () => {
    let s = fresh()
    const y = P_(s, 'Yokozuna')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: y, target: 'player' })
    expect(d(s, t).keywords).toContain('must block Yokozuna')
  })

  it('#366 Zou Crop Rotation: sacrifice a land, fetch any land', () => {
    let s = fresh()
    const l = P_(s, 'basic:G')
    const want = zone(s, 0, 'library')[0]!
    ;({ s } = cast(s, 'Zou Crop Rotation', [], [[want]]))
    expect([where(s, l), where(s, want)]).toEqual(['graveyard', 'battlefield'])
  })

  it('#367 Zunesha: two Minks; attacking copies a token', () => {
    let s = fresh()
    let z: string
    ;({ s, iid: z } = enter(s, 'Zunesha'))
    expect(tokens(s, 0, 'Mink Warrior')).toHaveLength(2)
    s = act(s, { type: 'game/attack', iid: z, target: 'player' })
    s = ans(s, tokens(s, 0)[0])
    expect(tokens(s, 0, 'Mink Warrior')).toHaveLength(3)
  })
})
