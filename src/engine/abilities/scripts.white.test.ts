// Golden tests: white cards (Milestone 6, batch 1).
import { describe, expect, it } from 'vitest'
import { usableAbilities, scriptStatus } from './engine'
import { SCRIPTS } from './registry'
import { N, P_, act, ans, answerAll, cards, cast, d, endTurn, enter, fresh, hit, life, mv, ok, phase, pt, tokens, use, where, zone } from './goldens'

// Plain creatures to use as props.
const PIRATE = 'Worst Generation Upstart' // 1/2 Pirate, haste, prowess
const BIG = 'Sandersonia' // 3/4 legendary Fruit-User, reach, deathtouch
const SMALL = 'Mink Courier' // 1/1

describe('white', () => {
  it('#001 Armament Haki Coating: +2/+2, Haki and indestructible', () => {
    let s = fresh()
    const c = P_(s, SMALL)
    ;({ s } = cast(s, 'Armament Haki Coating'))
    expect(pt(s, c)).toBe('3/3')
    expect(d(s, c).keywords).toEqual(expect.arrayContaining(['haki', 'indestructible']))
    ok(s)
  })

  it('#002 Bartolomeo: Barrier once a turn; Nakama draws', () => {
    let s = fresh()
    const b = P_(s, 'Bartolomeo')
    const c = P_(s, SMALL)
    s = use(s, b, 'barrier')
    expect(d(s, c).keywords).toEqual(expect.arrayContaining(['hexproof', 'indestructible']))
    expect(usableAbilities(s, b, cards).some((a) => a.id === 'barrier')).toBe(false)
    ;({ s } = enter(s, 'Sniper King'))
    expect(zone(s, 0, 'hand').length).toBeGreaterThanOrEqual(1)
    ok(s)
  })

  it('#003 Bell-mère: dies → two 1/1 Humans', () => {
    let s = fresh()
    const b = P_(s, 'Bell-mère')
    s = mv(s, b, 'graveyard')
    expect(tokens(s, 0, 'Human')).toHaveLength(2)
  })

  it('#004 Kizaru: exile target tapped creature', () => {
    let s = fresh()
    const t = P_(s, SMALL, 1, 'battlefield', { tapped: true })
    P_(s, BIG, 1)
    ;({ s } = enter(s, 'Borsalino'))
    expect(where(s, t)).toBe('exile')
    expect(d(s, zone(s, 0, 'battlefield')[0]!).keywords).toEqual(expect.arrayContaining(['flash', 'intangible']))
  })

  it('#005 Buster Call: destroy all creatures', () => {
    let s = fresh()
    const a = P_(s, SMALL)
    const b = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Buster Call'))
    expect([where(s, a), where(s, b)]).toEqual(['graveyard', 'graveyard'])
  })

  it('#006 Buster Call Evacuation: fading 5; remove a counter to exile; they return when it leaves', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let e: string
    ;({ s, iid: e } = enter(s, 'Buster Call Evacuation'))
    expect(s.cards[e]!.counters.fade).toBe(5)
    s = use(s, e, 'evacuate')
    expect(where(s, t)).toBe('exile')
    expect(s.cards[e]!.counters.fade).toBe(4)
    s = phase(s, 'upkeep')
    expect(s.cards[e]!.counters.fade).toBe(3)
    s = mv(s, e, 'graveyard')
    expect(where(s, t)).toBe('battlefield')
    ok(s)
  })

  it('#007 Chouchou: a Dog if you gained life; Dogs have vigilance and gain life when blocking', () => {
    let s = fresh()
    const c = P_(s, 'Chouchou')
    s = hit(s, c, 'player:1', 1) // lifelink
    expect(life(s, 0)).toBe(21)
    s = phase(s, 'end')
    const [dog] = tokens(s, 0, 'Dog')
    expect(dog).toBeTruthy()
    expect(d(s, dog!).keywords).toContain('vigilance')
    const a = P_(s, SMALL, 1)
    s = act(s, { type: 'game/attack', iid: a, target: 'player' })
    s = act(s, { type: 'game/block', iid: dog!, blocking: a })
    expect(life(s, 0)).toBe(22)
    ok(s)
  })

  it('#008 Coby: choose a color — protection from it', () => {
    let s = fresh()
    let c: string
    ;({ s, iid: c } = enter(s, 'Coby'))
    s = ans(s, 2)
    expect(d(s, c).keywords).toEqual(expect.arrayContaining(['double strike', 'protection from black']))
  })

  it("#009 Denjiro: taps a creature; it doesn't untap while Denjiro remains", () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let den: string
    ;({ s, iid: den } = enter(s, 'Denjiro'))
    expect(s.cards[t]!.tapped).toBe(true)
    s = endTurn(s)
    expect(s.cards[t]!.tapped).toBe(true)
    s = mv(s, den, 'graveyard')
    s = endTurn(s, 2)
    expect(s.cards[t]!.tapped).toBe(false)
  })

  it('#010 Elbaph Shield Bearer: your other creatures with power 3+ have ward', () => {
    const s = fresh()
    P_(s, 'Elbaph Shield Bearer')
    const big = P_(s, BIG)
    const small = P_(s, SMALL)
    expect(d(s, big).keywords).toContain('ward')
    expect(d(s, small).keywords).not.toContain('ward')
  })

  it('#011 Escort to Impel Down: exiled; its owner may pay {4} to return it tapped', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Escort to Impel Down'))
    expect(where(s, t)).toBe('exile')
    s = use(s, t, 'escortReturn')
    expect(where(s, t)).toBe('battlefield')
    expect(s.cards[t]!.tapped).toBe(true)
    expect(s.cards[t]!.controller).toBe(1)
    ok(s)
  })

  it("#012 Fisher Tiger: haste; its damage can't be prevented (even by Intangible)", () => {
    let s = fresh()
    const f = P_(s, 'Fisher Tiger')
    const smoker = P_(s, 'Smoker', 1)
    expect(d(s, f).keywords).toContain('haste')
    s = hit(s, f, smoker, 3)
    expect(s.cards[smoker]!.damage).toBe(3)
  })

  it("#013 Five Elders' Decree: exile a nonland permanent an opponent controls", () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = cast(s, "Five Elders' Decree"))
    expect(where(s, t)).toBe('exile')
  })

  it('#014 Gan Fall: creates Pierre, a 2/2 flier', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Gan Fall'))
    const [p] = tokens(s, 0, 'Pierre')
    expect(pt(s, p!)).toBe('2/2')
    expect(d(s, p!).keywords).toContain('flying')
  })

  it('#015 Gathering at God Valley: a Marine and a Pirate; then your creatures get +1/+0', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Gathering at God Valley'))
    expect(tokens(s, 0)).toHaveLength(2)
    expect(pt(s, tokens(s, 0)[0]!)).toBe('3/2')
  })

  it('#016 Ginny: dies → search for a legendary creature (MV ≤ 3)', () => {
    let s = fresh()
    const g = P_(s, 'Ginny')
    const want = P_(s, 'Thatch', 0, 'library')
    P_(s, 'Jarul', 0, 'library') // MV too high
    s = mv(s, g, 'graveyard')
    expect(s.pending?.ask.kind === 'cards' && s.pending.ask.options).toEqual([want])
    s = ans(s, [want])
    expect(where(s, want)).toBe('hand')
  })

  it("#017 Gorosei's Edict: the opponent exiles a creature and a planeswalker", () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    const w = P_(s, 'Kozuki Toki', 1)
    ;({ s } = cast(s, "Gorosei's Edict"))
    expect([where(s, c), where(s, w)]).toEqual(['exile', 'exile'])
  })

  it('#019 Helmeppo: +1/+1 counter at combat, two with Coby', () => {
    let s = fresh()
    P_(s, 'Helmeppo')
    const big = P_(s, BIG)
    s = phase(s, 'combat')
    s = ans(s, big)
    expect(s.cards[big]!.counters['+1/+1']).toBe(1)
    P_(s, 'Coby')
    s = act(s, { type: 'game/setPhase', phase: 'main2' })
    s.turnFlags = {}
    s = phase(s, 'combat')
    s = ans(s, big)
    expect(s.cards[big]!.counters['+1/+1']).toBe(3)
  })

  it('#020 Hina: exile until Hina leaves', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let h: string
    ;({ s, iid: h } = enter(s, 'Hina'))
    expect(where(s, t)).toBe('exile')
    s = mv(s, h, 'graveyard')
    expect(where(s, t)).toBe('battlefield')
  })

  it("#021 Holy Knight Garling's Decree: exile nonland permanents with MV 3+", () => {
    let s = fresh()
    const big = P_(s, 'Kaku', 1) // MV 3
    const small = P_(s, PIRATE, 1)
    ;({ s } = cast(s, "Holy Knight Garling's Decree"))
    expect([where(s, big), where(s, small)]).toEqual(['exile', 'battlefield'])
  })

  it('#022 Hyogoro: other legendary creatures have Haki; {T}: +1/+1', () => {
    let s = fresh()
    const h = P_(s, 'Hyogoro the Flower')
    const leg = P_(s, BIG)
    expect(d(s, leg).keywords).toContain('haki')
    expect(d(s, h).keywords).not.toContain('haki')
    s = use(s, h, 'pump', [leg])
    expect(pt(s, leg)).toBe('4/5')
  })

  it('#023 Igaram: may go on top of the library when he dies', () => {
    let s = fresh()
    const i = P_(s, 'Igaram')
    s = mv(s, i, 'graveyard')
    s = ans(s, true)
    expect(zone(s, 0, 'library')[0]).toBe(i)
    expect(SCRIPTS.get(N('Igaram'))!.reminders).toHaveLength(1)
  })

  it('#025 Impel Down Level Six Cell: exile until it leaves', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let c: string
    ;({ s, iid: c } = enter(s, 'Impel Down Level Six Cell'))
    expect(where(s, t)).toBe('exile')
    expect(d(s, c).keywords).toEqual(expect.arrayContaining(['flash', 'ward']))
    s = mv(s, c, 'graveyard')
    expect(where(s, t)).toBe('battlefield')
  })

  it('#026 Impel Down Transfer: its controller gains life equal to its power; you do if it was a Pirate', () => {
    let s = fresh()
    P_(s, BIG, 1)
    ;({ s } = cast(s, 'Impel Down Transfer'))
    expect([life(s, 0), life(s, 1)]).toEqual([20, 23])
    s = fresh()
    P_(s, 'Jarul', 1) // 6/6 Giant, not a Pirate
    const pirate = P_(s, 'Thatch', 1)
    ;({ s } = cast(s, 'Impel Down Transfer', [pirate]))
    expect([life(s, 0), life(s, 1)]).toEqual([22, 20])
  })

  it('#027 Kikunojo: exile an attacking creature until Kikunojo leaves', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    s.combat.attacks.push({ iid: a, target: 'player' })
    let k: string
    ;({ s, iid: k } = enter(s, 'Kikunojo'))
    expect(where(s, a)).toBe('exile')
    s = mv(s, k, 'graveyard')
    expect(where(s, a)).toBe('battlefield')
  })

  it('#029 Koala: a Rebel token; a token of yours dying deals 1 damage', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Koala'))
    const [t] = tokens(s, 0, 'Human Rebel')
    s = mv(s, t!, 'graveyard')
    s = ans(s, 'player:1')
    expect(life(s, 1)).toBe(19)
  })

  it('#030 Kong: whenever you attack, a 1/1 Marine tapped and attacking', () => {
    let s = fresh()
    const k = P_(s, 'Kong')
    s = act(s, { type: 'game/attack', iid: k, target: 'player', noTap: true })
    const [m] = tokens(s, 0, 'Human Soldier Marine')
    expect(s.cards[m!]!.tapped).toBe(true)
    expect(s.combat.attacks.map((a) => a.iid)).toContain(m)
  })

  it('#031 Kozuki Toki: +1 exiles your creature until the end step; −2 draws', () => {
    let s = fresh()
    const c = P_(s, BIG)
    let t: string
    ;({ s, iid: t } = enter(s, 'Kozuki Toki'))
    expect(s.cards[t]!.counters.loyalty).toBe(3)
    s = use(s, t, 'loyalty+1', [c])
    expect(where(s, c)).toBe('exile')
    expect(s.cards[t]!.counters.loyalty).toBe(4)
    s = phase(s, 'end')
    expect(where(s, c)).toBe('battlefield')
    s = endTurn(s, 2)
    s = use(s, t, 'loyalty-2')
    expect(s.cards[t]!.counters.loyalty).toBe(2)
    ok(s)
  })

  it('#032 Leo: attacks → tap a creature defending player controls', () => {
    let s = fresh()
    const l = P_(s, 'Leo')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: l, target: 'player' })
    expect(s.cards[t]!.tapped).toBe(true)
  })

  it('#033 Level Six Silence: draw; cards go to exile instead of graveyards', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Level Six Silence'))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    const c = P_(s, BIG, 1)
    s = mv(s, c, 'graveyard')
    expect(where(s, c)).toBe('exile')
  })

  it('#034 Lulusia Erased: destroy all lands', () => {
    let s = fresh()
    const a = P_(s, 'basic:W')
    const b = P_(s, 'basic:B', 1)
    ;({ s } = cast(s, 'Lulusia Erased'))
    expect([where(s, a), where(s, b)]).toEqual(['graveyard', 'graveyard'])
  })

  it('#035 Makino: draws when a small creature enters (once a turn); returns as an enchantment', () => {
    let s = fresh()
    let m: string
    ;({ s, iid: m } = enter(s, 'Makino'))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    ;({ s } = enter(s, SMALL))
    expect(zone(s, 0, 'hand')).toHaveLength(1) // once each turn
    s = mv(s, m, 'graveyard')
    expect(where(s, m)).toBe('battlefield')
    expect(d(s, m).isCreature).toBe(false)
    s = mv(s, m, 'graveyard')
    expect(where(s, m)).toBe('graveyard')
  })

  it('#038 Marine Interception: attacker to the bottom; its controller gains life equal to its toughness', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    s.combat.attacks.push({ iid: a, target: 'player' })
    ;({ s } = cast(s, 'Marine Interception'))
    expect(zone(s, 1, 'library').at(-1)).toBe(a)
    expect(life(s, 1)).toBe(24)
  })

  it('#039 Marine Recruiter: take a Marine or a cheap creature from the top four', () => {
    let s = fresh(0)
    const lib = [P_(s, 'basic:W', 0, 'library'), P_(s, 'Helmeppo', 0, 'library'), P_(s, 'Jarul', 0, 'library'), P_(s, 'basic:W', 0, 'library')]
    ;({ s } = enter(s, 'Marine Recruiter'))
    expect(s.pending?.ask.kind === 'cards' && s.pending.ask.options).toEqual([lib[1]])
    s = ans(s, [lib[1]])
    expect(where(s, lib[1]!)).toBe('hand')
    expect(zone(s, 0, 'library').slice(-3).sort()).toEqual([lib[0], lib[2], lib[3]].sort())
  })

  it('#040 Marine Reinforcements: three tokens and 3 life when behind', () => {
    let s = fresh()
    P_(s, BIG, 1)
    ;({ s } = cast(s, 'Marine Reinforcements'))
    expect(tokens(s, 0)).toHaveLength(3)
    expect(life(s, 0)).toBe(23)
  })

  it('#041 Marineford Siege Wall: exile all attacking creatures', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    const b = P_(s, SMALL, 1)
    s.combat.attacks.push({ iid: a, target: 'player' })
    ;({ s } = cast(s, 'Marineford Siege Wall'))
    expect([where(s, a), where(s, b)]).toEqual(['exile', 'battlefield'])
  })

  it("#042 Navy Tithe: an opponent's spell — they pay {1} or you get a Treasure", () => {
    let s = fresh()
    P_(s, 'Navy Tithe')
    const sp = P_(s, 'Buster Call', 1, 'hand')
    s.holder = 1
    s = act(s, { type: 'game/cast', iid: sp })
    s = ans(s, false)
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
  })

  it('#043 Nefertari Cobra: +1 life and a counter; −3 exiles until it leaves', () => {
    let s = fresh()
    const c = P_(s, BIG)
    const t = P_(s, SMALL, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Nefertari Cobra'))
    s = use(s, w, 'loyalty+1', [c])
    expect(life(s, 0)).toBe(22)
    expect(s.cards[c]!.counters['+1/+1']).toBe(1)
    s.turnFlags = {}
    s = use(s, w, 'loyalty-3')
    expect(where(s, t)).toBe('exile')
    expect(s.cards[w]!.counters.loyalty).toBe(2)
  })

  it('#044 Olvia: take a legendary card from the top three; draw when she dies', () => {
    let s = fresh(0)
    const leg = P_(s, 'Thatch', 0, 'library')
    P_(s, 'basic:W', 0, 'library')
    P_(s, 'basic:W', 0, 'library')
    let o: string
    ;({ s, iid: o } = enter(s, 'Olvia'))
    s = ans(s, [leg])
    expect(where(s, leg)).toBe('hand')
    s = mv(s, o, 'graveyard')
    expect(zone(s, 0, 'hand')).toHaveLength(2)
  })

  it('#045 Ori Ori Cage: put a permanent beneath the top X cards', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Ori Ori Cage', [], [2]))
    expect(zone(s, 1, 'library').indexOf(t)).toBe(2)
  })

  it('#046 Paulie: {T}: tap target artifact or creature', () => {
    let s = fresh()
    const p = P_(s, 'Paulie')
    const t = P_(s, BIG, 1)
    s = use(s, p, 'tap', [t])
    expect([s.cards[p]!.tapped, s.cards[t]!.tapped]).toEqual([true, true])
  })

  it('#047 Paw Teleport: exile until the end step; rebound casts it again', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let paw: string
    ;({ s, iid: paw } = cast(s, 'Paw Teleport'))
    expect(where(s, t)).toBe('exile')
    expect(where(s, paw)).toBe('exile')
    s = phase(s, 'end')
    expect(where(s, t)).toBe('battlefield')
    s = endTurn(s, 2)
    s = phase(s, 'upkeep')
    s = answerAll(s, [true])
    expect(where(s, paw)).toBe('stack')
    s = act(s, { type: 'game/resolve', iid: paw })
    expect(where(s, t)).toBe('exile')
    expect(where(s, paw)).toBe('graveyard')
  })

  it('#048 Rebecca: blocking or blocked — combat damage to her is prevented', () => {
    let s = fresh()
    const r = P_(s, 'Rebecca')
    const a = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: a, target: 'player' })
    s = act(s, { type: 'game/block', iid: r, blocking: a })
    s = hit(s, a, r, 3)
    expect(s.cards[r]!.damage ?? 0).toBe(0)
  })

  it('#049 Reverie Veto: counter a spell; 3 life if it was a creature spell', () => {
    let s = fresh()
    const sp = P_(s, BIG, 1, 'stack')
    ;({ s } = cast(s, 'Reverie Veto'))
    expect(where(s, sp)).toBe('graveyard')
    expect(life(s, 0)).toBe(23)
  })

  it('#050 Rokushiki Instructor: a Marine per noncreature spell; the second gets a counter', () => {
    let s = fresh()
    const r = P_(s, 'Rokushiki Instructor')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Level Six Silence', 0, 'hand') })
    s = act(s, { type: 'game/cast', iid: P_(s, 'Navy Tithe', 0, 'hand') })
    const ts = tokens(s, 0, 'Human Marine')
    expect(ts).toHaveLength(2)
    expect(s.cards[ts[1]!]!.counters['+1/+1']).toBe(1)
    expect(pt(s, r)).toBe('4/4') // prowess twice
  })

  it('#052 Seastone Shatter: a Fruit-User loses all abilities and can’t attack or block', () => {
    let s = fresh()
    const k = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Seastone Shatter', [1]))
    expect(d(s, k).keywords).not.toContain('deathtouch')
    expect(d(s, k).keywords).toEqual(expect.arrayContaining(["can't attack", "can't block"]))
    s = fresh()
    const art = P_(s, "Vegapunk's Six Satellites", 1)
    ;({ s } = cast(s, 'Seastone Shatter', [0]))
    expect(where(s, art)).toBe('graveyard')
  })

  it('#053 #072 #063 Seastone Warden, World Government Decree, The Reverie’s Truce: restrictions are shown, not enforced', () => {
    for (const n of ['Seastone Warden', 'World Government Decree', "The Reverie's Truce"]) expect(SCRIPTS.get(N(n))!.reminders?.length).toBe(1)
    let s = fresh()
    ;({ s } = enter(s, "The Reverie's Truce"))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(scriptStatus(s.cards[zone(s, 0, 'battlefield')[0]!], cards)).toBe('scripted')
  })

  it('#054 Sengoku: +1 two Marines; −7 emblem makes Marines +2/+2 with vigilance', () => {
    let s = fresh()
    let w: string
    ;({ s, iid: w } = enter(s, 'Sengoku the Buddha'))
    s = use(s, w, 'loyalty+1')
    expect(tokens(s, 0)).toHaveLength(2)
    s.turnFlags = {}
    s.cards[w]!.counters.loyalty = 7
    s = use(s, w, 'loyalty-7')
    expect(s.emblems).toHaveLength(1)
    expect(pt(s, tokens(s, 0)[0]!)).toBe('3/3')
    expect(d(s, tokens(s, 0)[0]!).keywords).toContain('vigilance')
    ok(s)
  })

  it('#054 Sengoku: −2 exiles a tapped creature', () => {
    let s = fresh()
    const t = P_(s, BIG, 1, 'battlefield', { tapped: true })
    let w: string
    ;({ s, iid: w } = enter(s, 'Sengoku the Buddha'))
    s = use(s, w, 'loyalty-2')
    expect(where(s, t)).toBe('exile')
  })

  it('#055 #056 Sentomaru and Seraphim Assembly Tech make artifact creature tokens', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Sentomaru'))
    expect(pt(s, tokens(s, 0, 'Pacifista')[0]!)).toBe('3/3')
    ;({ s } = enter(s, 'Seraphim Assembly Tech'))
    expect(d(s, tokens(s, 0, 'Seraphim')[0]!).keywords).toContain('first strike')
    expect(d(s, tokens(s, 0, 'Pacifista')[0]!).keywords).toContain('first strike')
  })

  it('#057 Seraphim Purge: destroy creatures with power 3 or less', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    const b = P_(s, 'Jarul', 1)
    ;({ s } = cast(s, 'Seraphim Purge', [], [1]))
    expect([where(s, a), where(s, b)]).toEqual(['graveyard', 'battlefield'])
  })

  it('#058 Smoker: the creature stays tapped while you control Smoker', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Smoker'))
    s = endTurn(s)
    expect(s.cards[t]!.tapped).toBe(true)
  })

  it('#059 Tama: another creature gains protection from a color', () => {
    let s = fresh()
    const t = P_(s, 'Tama')
    const c = P_(s, BIG)
    s = use(s, t, 'protect', [4])
    expect(d(s, c).keywords).toContain('protection from green')
  })

  it('#060 Tashigi: may attach an entering Equipment to her', () => {
    let s = fresh()
    const t = P_(s, 'Tashigi')
    let e: string
    ;({ s, iid: e } = enter(s, 'Enma'))
    s = ans(s, true)
    expect(s.cards[e]!.attachedTo).toBe(t)
  })

  it('#061 Terracotta: a nontoken creature of yours dies → 1/1 flying Spirit', () => {
    let s = fresh()
    P_(s, 'Terracotta')
    const c = P_(s, SMALL)
    s = mv(s, c, 'graveyard')
    expect(d(s, tokens(s, 0, 'Spirit')[0]!).keywords).toContain('flying')
  })

  it('#062 The Reverie: each player keeps the fewest creatures and lands', () => {
    let s = fresh()
    const mine = [P_(s, BIG), P_(s, SMALL)]
    P_(s, PIRATE, 1)
    ;({ s } = cast(s, 'The Reverie', [], [2, 0, [mine[0]]]))
    expect(where(s, mine[1]!)).toBe('graveyard')
    expect(where(s, mine[0]!)).toBe('battlefield')
    ok(s)
  })

  it('#064 Tsuru: tap all opposing creatures; they lose all abilities until your next turn', () => {
    let s = fresh()
    const k = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Tsuru'))
    expect(s.cards[k]!.tapped).toBe(true)
    expect(d(s, k).keywords).not.toContain('deathtouch')
    s = endTurn(s)
    expect(d(s, k).keywords).not.toContain('deathtouch')
    s = endTurn(s)
    expect(d(s, k).keywords).toContain('deathtouch')
  })

  it('#066 Uranus Strike: destroy creatures and planeswalkers; gain 1 life each', () => {
    let s = fresh()
    P_(s, BIG, 1)
    P_(s, SMALL)
    ;({ s } = cast(s, 'Uranus Strike'))
    expect(life(s, 0)).toBe(22)
  })

  it("#067 Vegapunk's Request: an artifact or enchantment to the top (to hand with three artifacts)", () => {
    let s = fresh()
    const a = P_(s, 'Enma', 0, 'library', {})
    ;({ s } = cast(s, "Vegapunk's Request", [], [[a]]))
    expect(zone(s, 0, 'library')[0]).toBe(a)
    s = fresh()
    for (let i = 0; i < 3; i++) P_(s, "Vegapunk's Six Satellites")
    const b = P_(s, 'Enma', 0, 'library')
    ;({ s } = cast(s, "Vegapunk's Request", [], [[b]]))
    expect(where(s, b)).toBe('hand')
  })

  it("#068 #070 Dalmatian and Onigumo: the creature doesn't untap next time", () => {
    let s = fresh()
    const t = P_(s, BIG, 1, 'battlefield', { tapped: true })
    ;({ s } = enter(s, 'Vice Admiral Dalmatian'))
    expect(s.cards[t]!.noUntap).toBe(true)
    s = fresh()
    const u = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Vice Admiral Onigumo'))
    expect(s.cards[u]!.tapped && s.cards[u]!.noUntap).toBe(true)
  })

  it('#069 Doberman: attacks → tap a creature, gain 3 life', () => {
    let s = fresh()
    const dob = P_(s, 'Vice Admiral Doberman')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: dob, target: 'player', noTap: true })
    expect(s.cards[t]!.tapped).toBe(true)
    expect(life(s, 0)).toBe(23)
  })

  it('#071 Strawberry: return a creature card (MV ≤ 3) from your graveyard', () => {
    let s = fresh()
    const g = P_(s, BIG, 0, 'graveyard')
    ;({ s } = enter(s, 'Vice Admiral Strawberry'))
    expect(where(s, g)).toBe('battlefield')
  })

  it('#073 Yasuie: dies → opponent loses 2, you draw, your creatures +1/+1', () => {
    let s = fresh()
    const y = P_(s, 'Yasuie')
    const c = P_(s, SMALL)
    s = mv(s, y, 'graveyard')
    expect(life(s, 1)).toBe(18)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(pt(s, c)).toBe('2/2')
  })
})
