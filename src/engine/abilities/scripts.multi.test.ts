// Golden tests: multicolor cards (Milestone 6, batch 6).
import { describe, expect, it } from 'vitest'
import { lethalCreatures, usableAbilities } from './engine'
import { SCRIPTS } from './registry'
import { N, P_, act, ans, answerAll, cards, cast, d, endTurn, enter, fresh, hit, life, mv, ok, phase, pt, tokens, use, where, zone, pool } from './goldens'

const BIG = 'Sandersonia' // 3/4 legendary, reach, deathtouch
const SMALL = 'Mink Courier' // 1/1
const TOUGH = 'Jarul' // 6/6
const ART = 'Enma'

describe('multicolor', () => {
  it('#368 Absolute Justice: exile a creature or planeswalker with MV 3 or less', () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    P_(s, TOUGH, 1)
    ;({ s } = cast(s, 'Absolute Justice'))
    expect(where(s, c)).toBe('exile')
  })

  it('#369 Bartholomew Kuma: +1 bounce; +1 pain and prevention; −X pain damage', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let k: string
    ;({ s, iid: k } = enter(s, 'Bartholomew Kuma'))
    s = use(s, k, 'loyalty+1')
    expect(where(s, t)).toBe('hand')
    s = endTurn(s, 2)
    s = use(s, k, 'pain')
    expect(s.cards[k]!.counters.pain).toBe(1)
    const a = P_(s, SMALL, 1)
    s = hit(s, a, 'player:0', 1)
    expect(life(s, 0)).toBe(20)
    s = endTurn(s, 2)
    s = use(s, k, 'loyaltyX', ['player:1'])
    expect(life(s, 1)).toBe(19)
    expect(s.cards[k]!.counters.pain ?? 0).toBe(0)
  })

  it('#370 Basil Hawkins: discard for a counter; damage from non-Haki sources is prevented', () => {
    let s = fresh()
    const h = P_(s, 'Basil Hawkins')
    P_(s, 'basic:B', 0, 'hand')
    s = use(s, h, 'counter')
    expect(s.cards[h]!.counters['+1/+1']).toBe(1)
    const a = P_(s, BIG, 1)
    s = hit(s, a, h, 3)
    expect(s.cards[h]!.damage ?? 0).toBe(0)
    s = hit(s, h, 'player:1', 2)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#371 Boa Hancock: an attacker is sacrificed unless its controller pays {2}', () => {
    let s = fresh()
    P_(s, 'Boa Hancock')
    const a = P_(s, BIG, 1)
    s.holder = 1
    s.active = 1
    s = act(s, { type: 'game/attack', iid: a, target: 'player' })
    s = ans(s, false)
    expect(where(s, a)).toBe('graveyard')
  })

  it('#372 Caesar Clown: discard your hand, four Clues; -3/-0 with one card or fewer', () => {
    let s = fresh()
    P_(s, 'basic:B', 0, 'hand')
    let c: string
    ;({ s, iid: c } = enter(s, 'Caesar Clown'))
    expect(tokens(s, 0, 'Clue')).toHaveLength(4)
    expect(pt(s, c)).toBe('2/5')
    s = use(s, tokens(s, 0, 'Clue')[0]!, 'clue')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#373 Calgara: +1 land back; −1 ping; −7 emblem', () => {
    let s = fresh()
    const l = P_(s, 'basic:G', 0, 'graveyard')
    let w: string
    ;({ s, iid: w } = enter(s, 'Calgara'))
    s = use(s, w, 'loyalty+1', [l])
    expect(where(s, l)).toBe('hand')
    s = endTurn(s, 2)
    s.cards[w]!.counters.loyalty = 7
    s = use(s, w, 'loyalty-7')
    expect(s.emblems?.[0]?.text).toMatch(/retrace/)
  })

  it('#374 Charlotte Katakuri: look at their top two at their upkeep; {U}: hexproof', () => {
    let s = fresh()
    const k = P_(s, 'Charlotte Katakuri')
    s = endTurn(s)
    s = phase(s, 'upkeep')
    const top = zone(s, 1, 'library').slice(0, 2)
    s = ans(s, { top: [top[1]], bottom: [], graveyard: [top[0]], hand: [] })
    expect(zone(s, 1, 'graveyard')).toEqual([top[0]])
    expect(zone(s, 1, 'library')[0]).toBe(top[1])
    expect(d(s, k).keywords).toContain('haki')
  })

  it('#375 Crocodile: attacks → -2/-2', () => {
    let s = fresh()
    const c = P_(s, 'Crocodile')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: c, target: 'player' })
    expect(pt(s, t)).toBe('1/2')
  })

  it('#376 Doflamingo: steals a creature until the end of your next turn; Birdcage', () => {
    let s = fresh()
    const t = P_(s, BIG, 1, 'battlefield', { tapped: true })
    let df: string
    ;({ s, iid: df } = enter(s, 'Donquixote Doflamingo'))
    expect(s.cards[t]!.controller).toBe(0)
    expect(s.cards[t]!.tapped).toBe(false)
    s = phase(s, 'end')
    expect(s.cards[t]!.controller).toBe(0)
    s = endTurn(s, 2)
    s = phase(s, 'end')
    expect(s.cards[t]!.controller).toBe(1)
    const small = P_(s, SMALL, 1)
    s = use(s, df, 'birdcage')
    expect(s.cards[small]!.damage).toBe(2)
  })

  it('#377 #388 #396 #411 Rosinante, Harald, Kawamatsu, Vivi: restrictions are reminders', () => {
    for (const n of ['Donquixote Rosinante', 'Harald', 'Kawamatsu', 'Nefertari Vivi']) expect(SCRIPTS.get(N(n))!.reminders?.length).toBeGreaterThan(0)
  })

  it('#378 Dr. Hiriluk: dies → two cheap creature cards back, +1/+1', () => {
    let s = fresh()
    const h = P_(s, 'Dr. Hiriluk')
    const a = P_(s, BIG, 0, 'graveyard')
    const b = P_(s, SMALL, 0, 'graveyard')
    const c = P_(s, SMALL)
    s = mv(s, h, 'graveyard')
    s = ans(s, [a, b])
    expect([where(s, a), where(s, b)]).toEqual(['hand', 'hand'])
    expect(pt(s, c)).toBe('2/2')
  })

  it('#380 Dracule Mihawk: {1},{T}: damage equal to his power', () => {
    let s = fresh()
    const m = P_(s, 'Dracule Mihawk')
    const t = P_(s, BIG, 1)
    s = use(s, m, 'slash', [t])
    expect(s.cards[t]!.damage).toBe(4)
  })

  it('#381 Enel: instants and sorceries ping', () => {
    let s = fresh()
    P_(s, 'Enel')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    s = ans(s, 'player:1')
    expect(life(s, 1)).toBe(19)
  })

  it('#382 Figarland Shamrock: attacks → 1 damage to up to three targets', () => {
    let s = fresh()
    const f = P_(s, 'Figarland Shamrock')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: f, target: 'player' })
    s = answerAll(s, [t, 'player:1', null])
    expect(s.cards[t]!.damage).toBe(1)
    expect(life(s, 1)).toBe(19)
  })

  it('#383 Fishman Island Voyage: draw two, maybe a land', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Fishman Island Voyage'))
    s = ans(s, [zone(s, 0, 'hand')[0]])
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#384 Franky: artifact spells make Treasure; tap two artifacts for a Construct', () => {
    let s = fresh()
    const f = P_(s, 'Franky')
    s = act(s, { type: 'game/cast', iid: P_(s, ART, 0, 'hand') })
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
    P_(s, ART)
    s = use(s, f, 'construct')
    expect(pt(s, tokens(s, 0, 'Construct')[0]!)).toBe('4/4')
  })

  it('#385 Fujitora: +1 -2/-2; −4 Meteor; −8 emblem', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Fujitora'))
    s = use(s, w, 'loyalty+1', [t])
    expect(pt(s, t)).toBe('1/2')
    s = endTurn(s, 2)
    s.cards[w]!.counters.loyalty = 8
    s = use(s, w, 'loyalty-8')
    const f = P_(s, 'Flame Phoenix of Onigashima', 1)
    expect(pt(s, f)).toBe('2/1')
    expect(d(s, f).keywords).not.toContain('flying')
  })

  it("#386 Gol D. Roger: +1 looks and draws; −2 Conqueror's Haki; −10 emblem", () => {
    let s = fresh()
    const small = P_(s, SMALL, 1)
    const big = P_(s, TOUGH, 1)
    P_(s, BIG, 1, 'hand')
    let w: string
    ;({ s, iid: w } = enter(s, 'Gol D. Roger'))
    s = use(s, w, 'loyalty+1', [[]])
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-2')
    expect([s.cards[small]!.tapped, s.cards[big]!.tapped]).toEqual([true, false])
    s = endTurn(s, 2)
    s.cards[w]!.counters.loyalty = 10
    s = use(s, w, 'loyalty-10')
    const mine = P_(s, SMALL)
    expect(pt(s, mine)).toBe('3/3')
    ok(s)
  })

  it('#387 Gunko: choose a permanent; it is destroyed at your next upkeep', () => {
    let s = fresh()
    const g = P_(s, 'Gunko')
    const t = P_(s, BIG, 1)
    s = use(s, g, 'arrow')
    s = endTurn(s, 2)
    s = phase(s, 'upkeep')
    expect(where(s, t)).toBe('graveyard')
  })

  it('#388 Harald: at their upkeep they sacrifice a nonland permanent unless they pay', () => {
    let s = fresh()
    P_(s, 'Harald')
    const t = P_(s, BIG, 1)
    s = endTurn(s)
    s = phase(s, 'upkeep')
    s = answerAll(s, [false])
    expect(where(s, t)).toBe('graveyard')
  })

  it('#389 Imu: +1 discard; −3 exile; −9 exile all theirs', () => {
    let s = fresh()
    const c = P_(s, BIG, 1, 'hand')
    const t = P_(s, TOUGH, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Imu'))
    s = use(s, w, 'loyalty+1')
    expect(where(s, c)).toBe('graveyard')
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-3', [t])
    expect(where(s, t)).toBe('exile')
  })

  it('#390 #412 Inuarashi and Nekomamushi: Sulong doubles them once a turn', () => {
    for (const n of ['Inuarashi', 'Nekomamushi']) {
      let s = fresh()
      const c = P_(s, n)
      s = use(s, c, 'sulong')
      expect(pt(s, c)).toBe('4/4')
      expect(usableAbilities(s, c, cards).some((a) => a.id === 'sulong')).toBe(false)
    }
  })

  it('#391 Jaguar D. Saul: others have hexproof; draw per other legendary', () => {
    let s = fresh()
    const leg = P_(s, BIG)
    ;({ s } = enter(s, 'Jaguar D. Saul'))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(d(s, leg).keywords).toContain('hexproof')
  })

  it('#392 Jewelry Bonney: double the counters; Nakama untaps her', () => {
    let s = fresh()
    const b = P_(s, 'Jewelry Bonney')
    const c = P_(s, BIG, 0, 'battlefield', { counters: { '+1/+1': 2 } })
    s = use(s, b, 'toshi', [c, 0])
    expect(s.cards[c]!.counters['+1/+1']).toBe(4)
    ;({ s } = enter(s, 'Sniper King'))
    s = answerAll(s, [])
    expect(s.cards[b]!.tapped).toBe(false)
  })

  it('#393 Jinbe: returns up to one creature', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let j: string
    ;({ s, iid: j } = enter(s, 'Jinbe'))
    s = ans(s, t)
    expect(where(s, t)).toBe('hand')
    expect(d(s, j).keywords).toContain("damage can't be prevented")
  })

  it('#394 Joy Boy: +1 untap and +1/+1; −3 indestructible until your next turn; −8 emblem', () => {
    let s = fresh()
    const c = P_(s, SMALL, 0, 'battlefield', { tapped: true })
    let w: string
    ;({ s, iid: w } = enter(s, 'Joy Boy'))
    s = use(s, w, 'loyalty+1')
    expect(s.cards[c]!.tapped).toBe(false)
    expect(pt(s, c)).toBe('2/2')
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-3')
    expect(d(s, c).keywords).toContain('indestructible')
    s = endTurn(s, 2)
    s = phase(s, 'upkeep')
    expect(d(s, c).keywords).not.toContain('indestructible')
  })

  it('#395 Kaido: top ten — a creature and a noncreature to hand', () => {
    let s = fresh(0)
    const cr = P_(s, BIG, 0, 'library')
    const nc = P_(s, ART, 0, 'library')
    for (let i = 0; i < 8; i++) P_(s, 'basic:R', 0, 'library')
    ;({ s } = enter(s, 'Kaido'))
    s = answerAll(s, [[nc]])
    expect([where(s, cr), where(s, nc)]).toEqual(['hand', 'hand'])
  })

  it('#396 Kawamatsu: scry 2', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Kawamatsu'))
    expect(s.pending?.ask.kind).toBe('arrange')
  })

  it('#398 Koby, Hero of the Marines: your second spell each turn adds a counter', () => {
    let s = fresh()
    const k = P_(s, 'Koby')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect(s.cards[k]!.counters['+1/+1']).toBe(1)
  })

  it('#399 Kozuki Oden: −2 two Samurai; −7 emblem gives Samurai double strike', () => {
    let s = fresh()
    let w: string
    ;({ s, iid: w } = enter(s, 'Kozuki Oden'))
    s = use(s, w, 'loyalty-2')
    expect(tokens(s, 0, 'Samurai')).toHaveLength(2)
    s = endTurn(s, 2)
    s.cards[w]!.counters.loyalty = 7
    s = use(s, w, 'loyalty-7')
    expect(d(s, tokens(s, 0, 'Samurai')[0]!).keywords).toEqual(expect.arrayContaining(['double strike', 'trample']))
  })

  it('#400 Kurozumi Orochi: sacrifice for an attacking Oni', () => {
    let s = fresh()
    const o = P_(s, 'Kurozumi Orochi')
    const sac = P_(s, BIG) // MV 3
    s = act(s, { type: 'game/attack', iid: o, target: 'player' })
    s = ans(s, [sac])
    const [oni] = tokens(s, 0, 'Oni')
    expect(pt(s, oni!)).toBe('5/1')
    expect(s.combat.attacks.map((a) => a.iid)).toContain(oni)
  })

  it('#402 Loki: they sacrifice two nonland permanents; attacks exile and gain', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    const b = P_(s, SMALL, 1)
    let l: string
    ;({ s, iid: l } = enter(s, 'Loki'))
    expect([where(s, a), where(s, b)]).toEqual(['graveyard', 'graveyard'])
    s = act(s, { type: 'game/attack', iid: l, target: 'player' })
    s = ans(s, a)
    expect(where(s, a)).toBe('exile')
    expect(life(s, 0)).toBe(23)
  })

  it('#403 #409 Marco and Noland: sacrificed unless they escaped', () => {
    let s = fresh()
    let m: string
    ;({ s, iid: m } = enter(s, 'Marco'))
    s = answerAll(s, ['player:1'])
    expect(where(s, m)).toBe('graveyard')
    expect(life(s, 1)).toBe(17)
    for (let i = 0; i < 5; i++) P_(s, 'basic:R', 0, 'graveyard')
    s = act(s, { type: 'game/activate', iid: m, ability: 'escape' })
    s = act(s, { type: 'game/resolve', iid: m })
    s = answerAll(s, ['player:1'])
    expect(where(s, m)).toBe('battlefield')
    expect(life(s, 1)).toBe(14)
    s = fresh()
    let n: string
    ;({ s, iid: n } = enter(s, 'Montblanc Noland'))
    s = answerAll(s, [[]])
    expect(where(s, n)).toBe('graveyard')
    expect(life(s, 0)).toBe(23)
  })

  it("#404 Marshall D. Teach: exiles dying creatures for counters and their activated abilities", () => {
    let s = fresh()
    const t = P_(s, 'Marshall D. Teach')
    const p = P_(s, 'Paulie', 1)
    s = mv(s, p, 'graveyard')
    s = ans(s, true)
    expect(where(s, p)).toBe('exile')
    expect(s.cards[t]!.counters['+1/+1']).toBe(1)
    expect(usableAbilities(s, t, cards).map((a) => a.id)).toContain('tap')
  })

  it('#406 Monkey D. Dragon: the first instant or sorcery has storm; end step bounce', () => {
    let s = fresh()
    P_(s, 'Monkey D. Dragon')
    s.turnFlags = { 'cast:0': 1, 'cast:all': 1 }
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect(zone(s, 0, 'stack')).toHaveLength(2)
    const t = P_(s, BIG, 1)
    s = phase(s, 'end')
    s = ans(s, t)
    expect(where(s, t)).toBe('hand')
  })

  it('#407 Monkey D. Garp: attacks → 4 damage', () => {
    let s = fresh()
    const g = P_(s, 'Monkey D. Garp')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: g, target: 'player' })
    expect(lethalCreatures(s, cards)).toContain(t)
  })

  it('#408 Monkey D. Luffy, Gear 5: attacks → a creature becomes a 0/1 with no abilities', () => {
    let s = fresh()
    const l = P_(s, 'Monkey D. Luffy')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: l, target: 'player' })
    s = ans(s, 0)
    expect(pt(s, t)).toBe('0/1')
    expect(d(s, t).keywords).not.toContain('deathtouch')
  })

  it('#410 Nami, Weather Witch: noncreature spells grow her and ping', () => {
    let s = fresh()
    const n = P_(s, 'Nami, Weather Witch')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect(pt(s, n)).toBe('1/4')
    expect(life(s, 1)).toBe(19)
    s = use(s, n, 'mana', [0])
    expect(pool(s)).toBe('{R}')
  })

  it('#411 Nefertari Vivi: Nakama scry 1 and gain 2', () => {
    let s = fresh()
    P_(s, 'Nefertari Vivi')
    ;({ s } = enter(s, 'Sniper King'))
    s = answerAll(s, [{ top: [zone(s, 0, 'library')[0]], bottom: [], graveyard: [], hand: [] }])
    expect(life(s, 0)).toBe(22)
  })

  it('#413 Nico Robin: draw; {2}: tap a creature', () => {
    let s = fresh()
    let r: string
    ;({ s, iid: r } = enter(s, 'Nico Robin'))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    const t = P_(s, BIG, 1)
    s = use(s, r, 'fleur', [t])
    expect(s.cards[t]!.tapped).toBe(true)
  })

  it('#414 Pappag: copies your instant or sorcery (again for {R})', () => {
    let s = fresh()
    const sp = P_(s, 'Thunder Tempo', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: sp })
    ;({ s } = enter(s, 'Pappag'))
    s = ans(s, true)
    expect(zone(s, 0, 'stack')).toHaveLength(3)
  })

  it('#415 Pell: your creatures being targeted dig cards (twice each); dies deals that much', () => {
    let s = fresh()
    const p = P_(s, 'Pell')
    const c = P_(s, BIG)
    const foxy = P_(s, 'Foxy', 1)
    s.holder = 1
    s = use(s, foxy, 'beam', [c])
    s.holder = 0
    expect(zone(s, 0, 'battlefield').filter((i) => s.cards[i]!.basic)).toHaveLength(1)
    s = mv(s, p, 'graveyard')
    s = answerAll(s, ['player:1'])
    expect(life(s, 1)).toBe(19)
  })

  it('#416 Raizo: ninjutsu in for an unblocked attacker; hits exile their top two to play free', () => {
    let s = fresh()
    const a = P_(s, SMALL)
    const r = P_(s, 'Raizo', 0, 'hand')
    s = act(s, { type: 'game/attack', iid: a, target: 'player' })
    s = use(s, r, 'ninjutsu')
    expect(where(s, a)).toBe('hand')
    expect(s.combat.attacks.map((x) => x.iid)).toContain(r)
    s = hit(s, r, 'player:1', 5)
    expect(zone(s, 1, 'exile').every((i) => s.cards[i]!.playableThisTurn)).toBe(true)
    expect(zone(s, 1, 'exile')).toHaveLength(2)
  })

  it('#418 Roronoa Zoro, King of Hell: enters with a Sword (+1/+0, double strike); hits destroy', () => {
    let s = fresh()
    let z: string
    ;({ s, iid: z } = enter(s, 'Roronoa Zoro'))
    expect(pt(s, z)).toBe('4/3')
    expect(d(s, z).keywords).toContain('double strike')
    const t = P_(s, SMALL, 1)
    s = hit(s, z, 'player:1', 4)
    expect(where(s, t)).toBe('graveyard')
  })

  it('#419 Sakazuki: destroy an opposing creature or planeswalker', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Sakazuki'))
    expect(where(s, t)).toBe('graveyard')
  })

  it('#420 Nami, Cat Burglar: Treasure for instants and sorceries; steals an artifact on a hit', () => {
    let s = fresh()
    const n = P_(s, 'Nami, Cat Burglar')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
    const a = P_(s, ART, 1)
    s = hit(s, n, 'player:1', 2)
    expect(s.cards[a]!.controller).toBe(0)
  })

  it('#421 Sea Forest Burial: mill five; return a creature or land', () => {
    let s = fresh(0)
    const c = P_(s, BIG, 0, 'library')
    for (let i = 0; i < 4; i++) P_(s, ART, 0, 'library')
    ;({ s } = cast(s, 'Sea Forest Burial', [], [[c]]))
    expect(where(s, c)).toBe('hand')
  })

  it('#422 Shadow Infestation: destroy up to X, then X Zombies plus one per kill', () => {
    let s = fresh()
    const a = P_(s, ART, 1)
    ;({ s } = cast(s, 'Shadow Infestation', [2, a, null]))
    expect(where(s, a)).toBe('graveyard')
    expect(tokens(s, 0, 'Zombie')).toHaveLength(3)
  })

  it("#423 Shanks: their small creatures can't block", () => {
    const s = fresh()
    P_(s, 'Shanks')
    const t = P_(s, SMALL, 1)
    expect(d(s, t).keywords).toContain("can't block")
  })

  it('#424 Silvers Rayleigh: protects your other planeswalkers; +1 pumps; Nakama adds loyalty', () => {
    let s = fresh()
    let r: string
    ;({ s, iid: r } = enter(s, 'Silvers Rayleigh'))
    const other = P_(s, 'Perona', 0, 'battlefield', { counters: { loyalty: 3 } })
    const a = P_(s, BIG, 1)
    s = hit(s, a, other, 3)
    expect(s.cards[other]!.counters.loyalty).toBe(3)
    const leg = P_(s, TOUGH)
    s = use(s, r, 'loyalty+1', [leg])
    expect(pt(s, leg)).toBe('8/6')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    ;({ s } = enter(s, 'Sniper King'))
    s = answerAll(s, [])
    expect(s.cards[r]!.counters.loyalty).toBe(6)
  })

  it('#425 Supernova Rally: two Pirates; +2/+0 and haste', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Supernova Rally'))
    expect(pt(s, tokens(s, 0, 'Pirate')[0]!)).toBe('3/1')
  })

  it('#426 Thunder Lance Tempo: counter an instant/sorcery, or 3 damage', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Thunder Lance Tempo', [1]))
    expect(s.cards[t]!.damage).toBe(3)
    const sp = P_(s, 'Thunder Tempo', 1, 'stack')
    ;({ s } = cast(s, 'Thunder Lance Tempo', [0]))
    expect(where(s, sp)).toBe('graveyard')
  })

  it('#427 Trafalgar Law: Shambles swaps two nonland permanents', () => {
    let s = fresh()
    P_(s, 'Trafalgar Law')
    const mine = P_(s, ART)
    const theirs = P_(s, SMALL, 1)
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    s = answerAll(s, [true, mine, theirs])
    expect([s.cards[mine]!.controller, s.cards[theirs]!.controller]).toEqual([1, 0])
  })

  it('#428 Usopp, God of Snipers: {T}: 2 damage; landfall Plants', () => {
    let s = fresh()
    const u = P_(s, 'Usopp')
    s = use(s, u, 'snipe', ['player:1'])
    expect(life(s, 1)).toBe(18)
    ;({ s } = enter(s, 'basic:G'))
    expect(d(s, tokens(s, 0, 'Plant')[0]!).keywords).toEqual(expect.arrayContaining(['defender', 'reach']))
  })

  it('#430 Zeff: two Food; sacrificing Food deals 2 to a creature', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Zeff'))
    expect(tokens(s, 0, 'Food')).toHaveLength(2)
    const t = P_(s, BIG, 1)
    s = use(s, tokens(s, 0, 'Food')[0]!, 'food')
    s = answerAll(s, [t])
    expect(s.cards[t]!.damage).toBe(2)
    expect(life(s, 0)).toBe(23)
  })
})
