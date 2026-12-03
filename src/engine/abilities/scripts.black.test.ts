// Golden tests: black cards (Milestone 6, batch 3).
import { describe, expect, it } from 'vitest'
import { lethalCreatures } from './engine'
import { SCRIPTS } from './registry'
import { N, P_, act, ans, answerAll, cards, cast, d, endTurn, enter, fresh, hit, life, mv, ok, phase, pt, tokens, use, where, zone, pool } from './goldens'

const BIG = 'Sandersonia' // 3/4 legendary, reach, deathtouch (black? no — green)
const SMALL = 'Mink Courier' // 1/1
const MID = 'Thatch' // 2/2 legendary Pirate (makes Food when it dies)

describe('black', () => {
  it("#148 Agent's Report: they discard a nonland card (MV ≤ 3) you choose", () => {
    let s = fresh()
    const cheap = P_(s, SMALL, 1, 'hand')
    P_(s, 'Jarul', 1, 'hand')
    P_(s, 'basic:W', 1, 'hand')
    ;({ s } = cast(s, "Agent's Report", ['player:1']))
    expect(where(s, cheap)).toBe('graveyard')
  })

  it('#149 Alvida: any creature dying drains 1', () => {
    let s = fresh()
    P_(s, 'Alvida')
    const c = P_(s, SMALL, 1)
    s = mv(s, c, 'graveyard')
    expect([life(s, 0), life(s, 1)]).toEqual([21, 19])
  })

  it('#151 Black Hole: destroy all creatures', () => {
    let s = fresh()
    const a = P_(s, SMALL)
    const b = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Black Hole'))
    expect([where(s, a), where(s, b)]).toEqual(['graveyard', 'graveyard'])
  })

  it('#152 Black Market Den Den: a card on top for 2 life, or in hand for 5', () => {
    let s = fresh()
    const want = P_(s, BIG, 0, 'library')
    ;({ s } = cast(s, 'Black Market Den Den', [], [1, [want]]))
    expect(where(s, want)).toBe('hand')
    expect(life(s, 0)).toBe(15)
  })

  it('#153 Blood on the Sea: drain X', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Blood on the Sea', [], [4]))
    expect([life(s, 0), life(s, 1)]).toEqual([24, 16])
  })

  it("#154 Blueno: can't be blocked the turn it enters; hits draw and discard", () => {
    let s = fresh()
    const c = P_(s, 'basic:W', 1, 'hand')
    let b: string
    ;({ s, iid: b } = enter(s, 'Blueno'))
    expect(d(s, b).keywords).toContain("can't be blocked")
    s = hit(s, b, 'player:1', 4)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(where(s, c)).toBe('graveyard')
  })

  it('#155 Bone-Eater Sea King: */*+1 from card types in graveyards; mills on hit', () => {
    let s = fresh()
    const k = P_(s, 'Bone-Eater Sea King')
    expect(pt(s, k)).toBe('0/1')
    P_(s, 'basic:W', 1, 'graveyard')
    P_(s, 'Buster Call', 0, 'graveyard')
    expect(pt(s, k)).toBe('2/3')
    expect(d(s, k).keywords).toEqual(expect.arrayContaining(['deathtouch', 'lifelink']))
    const cr = P_(s, SMALL, 0, 'library')
    s.players[0].zones.library = [cr, ...s.players[0].zones.library.filter((i) => i !== cr)]
    s = hit(s, k, 'player:1', 2)
    s = ans(s, [cr])
    expect(where(s, cr)).toBe('hand')
  })

  it("#156 Bounty Hunter's Payday: draw two, lose 2", () => {
    let s = fresh()
    ;({ s } = cast(s, "Bounty Hunter's Payday"))
    expect(zone(s, 0, 'hand')).toHaveLength(2)
    expect(life(s, 0)).toBe(18)
  })

  it('#157 Brook, Soul King: discard and tap; evoked, he is sacrificed', () => {
    let s = fresh()
    const c = P_(s, BIG, 1, 'hand')
    const t = P_(s, SMALL, 1)
    const b = P_(s, 'Brook, Soul King', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: b, ability: 'evoke' })
    s = act(s, { type: 'game/resolve', iid: b })
    s = answerAll(s, [t])
    expect(where(s, c)).toBe('graveyard')
    expect(s.cards[t]!.tapped && s.cards[t]!.noUntap).toBe(true)
    expect(where(s, b)).toBe('graveyard')
  })

  it('#160 CP0 Intelligence Report: discard, lose 2', () => {
    let s = fresh()
    const c = P_(s, BIG, 1, 'hand')
    ;({ s } = cast(s, 'CP0 Intelligence Report'))
    expect(where(s, c)).toBe('graveyard')
    expect(life(s, 0)).toBe(18)
  })

  it("#161 CP0 Rob Lucci's Order: destroy a nonblack creature", () => {
    let s = fresh()
    const black = P_(s, 'Hogback\'s Patchwork', 1)
    const other = P_(s, BIG, 1)
    ;({ s } = cast(s, "CP0 Rob Lucci's Order"))
    expect([where(s, black), where(s, other)]).toEqual(['battlefield', 'graveyard'])
  })

  it('#163 Catarina Devon: may become a copy of an opposing creature', () => {
    let s = fresh()
    P_(s, BIG, 1)
    let c: string
    ;({ s, iid: c } = enter(s, 'Catarina Devon'))
    s = ans(s, true)
    expect(s.cards[c]!.num).toBe(N(BIG))
  })

  it('#164 Cipher Pol Interrogation: discard, lose 2; flashback for {2}{B} and 2 life', () => {
    let s = fresh()
    const c = P_(s, BIG, 1, 'hand')
    const cp = P_(s, 'Cipher Pol Interrogation', 0, 'graveyard')
    s = act(s, { type: 'game/activate', iid: cp, ability: 'flashback' })
    s = ans(s, 'player:1')
    s = act(s, { type: 'game/resolve', iid: cp })
    expect(where(s, c)).toBe('graveyard')
    expect(where(s, cp)).toBe('exile')
    expect(life(s, 0)).toBe(16)
  })

  it("#165 Davy Jones' Locker: graveyard cards playable; cards go to exile instead; casting from it costs 1 life", () => {
    let s = fresh()
    const g = P_(s, 'Buster Call', 0, 'graveyard')
    ;({ s } = cast(s, "Davy Jones' Locker"))
    expect(s.cards[g]!.playableThisTurn).toBe(true)
    const locker = zone(s, 0, 'exile').find((i) => s.cards[i]!.num === N("Davy Jones' Locker"))
    expect(locker).toBeTruthy() // the Locker itself is exiled instead of going to the graveyard
    s = act(s, { type: 'game/cast', iid: g })
    expect(life(s, 0)).toBe(19)
  })

  it('#168 Emporio Ivankov: 2 damage to small opposing creatures; Hormones clears damage and counters', () => {
    let s = fresh()
    const small = P_(s, SMALL, 1)
    const big = P_(s, BIG, 1)
    let iv: string
    ;({ s, iid: iv } = enter(s, 'Emporio Ivankov'))
    expect(lethalCreatures(s, cards)).toContain(small)
    expect(s.cards[big]!.damage ?? 0).toBe(0)
    s.cards[big]!.counters['+1/+1'] = 2
    s = use(s, iv, 'hormones', [big])
    expect(s.cards[big]!.counters).toEqual({})
  })

  it('#169 Energy Steroid Rush: {B}{B}{B}, changing colors for 1 life each', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Energy Steroid Rush', [], [0]))
    expect(pool(s)).toBe('{B}{B}{B}')
    s = fresh()
    ;({ s } = cast(s, 'Energy Steroid Rush', [], [1, 'R']))
    expect(pool(s)).toBe('{B}{B}{R}')
    expect(life(s, 0)).toBe(19)
  })

  it('#172 Hannyabal: -2/-2 to an opposing creature', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Hannyabal'))
    expect(pt(s, t)).toBe('1/2')
  })

  it("#173 Hell's Judgment: pay X life; all creatures -X/-X, planeswalkers lose X", () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    const w = P_(s, 'Perona', 1, 'battlefield', { counters: { loyalty: 3 } })
    ;({ s } = cast(s, "Hell's Judgment", [2]))
    expect(life(s, 0)).toBe(18)
    expect(pt(s, c)).toBe('1/2')
    expect(s.cards[w]!.counters.loyalty).toBe(1)
  })

  it('#174 Hody Jones: opposing creatures -2/-2; their creatures dying cost them 2 life', () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Hody Jones'))
    expect(pt(s, c)).toBe('1/2')
    s = mv(s, c, 'graveyard')
    expect(life(s, 1)).toBe(18)
  })

  it("#175 Hogback's Dissection: destroy a nonartifact creature", () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = cast(s, "Hogback's Dissection"))
    expect(where(s, t)).toBe('graveyard')
  })

  it("#176 Hogback's Patchwork: mill two; dies → Zombie", () => {
    let s = fresh()
    let p: string
    ;({ s, iid: p } = enter(s, "Hogback's Patchwork"))
    expect(zone(s, 0, 'graveyard')).toHaveLength(2)
    s = mv(s, p, 'graveyard')
    expect(tokens(s, 0, 'Zombie')).toHaveLength(1)
  })

  it("#177 Hogback's Resurrection: sacrifice a creature; up to two creature cards return tapped", () => {
    let s = fresh()
    const sac = P_(s, SMALL)
    const a = P_(s, BIG, 0, 'graveyard')
    ;({ s } = cast(s, "Hogback's Resurrection", [a, null]))
    expect(where(s, sac)).toBe('graveyard')
    expect(where(s, a)).toBe('battlefield')
    expect(s.cards[a]!.tapped).toBe(true)
    ok(s)
  })

  it('#179 Impel Down Level Five Frost: destroy their MV ≤ 4 creatures, lose 1 each', () => {
    let s = fresh()
    P_(s, BIG, 1)
    const big = P_(s, 'Jarul', 1)
    ;({ s } = cast(s, 'Impel Down Level Five Frost'))
    expect(where(s, big)).toBe('battlefield')
    expect(life(s, 0)).toBe(19)
  })

  it('#180 Impel Down Mass Breakout: each player returns a creature card with haste', () => {
    let s = fresh()
    const a = P_(s, BIG, 0, 'graveyard')
    const b = P_(s, SMALL, 1, 'graveyard')
    ;({ s } = cast(s, 'Impel Down Mass Breakout'))
    expect([where(s, a), where(s, b)]).toEqual(['battlefield', 'battlefield'])
    expect(s.cards[b]!.controller).toBe(1)
    expect(d(s, a).keywords).toContain('haste')
  })

  it('#181 Impel Down Torture: escalate — -2/-2 and drain 2 for one discard', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    const junk = P_(s, 'basic:W', 0, 'hand')
    ;({ s } = cast(s, 'Impel Down Torture', [1, true, 1, false, 'player:1']))
    expect(where(s, junk)).toBe('graveyard')
    expect(pt(s, t)).toBe('1/2')
    expect([life(s, 0), life(s, 1)]).toEqual([22, 18])
  })

  it('#183 Kumacy: a sacrifice → 1 damage', () => {
    let s = fresh()
    P_(s, 'Kumacy')
    const w = P_(s, 'Wapol')
    const food = P_(s, SMALL)
    s = use(s, w, 'eat', [[food], 'player:1'])
    expect(life(s, 1)).toBe(19)
  })

  it('#184 Kurozumi Curse: your creature dies → they sacrifice; {2}, sacrifice: draw', () => {
    let s = fresh()
    const k = P_(s, 'Kurozumi Curse')
    const mine = P_(s, SMALL)
    const theirs = P_(s, BIG, 1)
    s = use(s, k, 'draw')
    expect(where(s, mine)).toBe('graveyard')
    expect(where(s, theirs)).toBe('graveyard')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it("#185 Magellan's Venom Fog: two random discards", () => {
    let s = fresh()
    for (let i = 0; i < 4; i++) P_(s, 'basic:W', 1, 'hand')
    ;({ s } = cast(s, "Magellan's Venom Fog", ['player:1']))
    expect(zone(s, 1, 'hand')).toHaveLength(2)
    expect(zone(s, 1, 'graveyard')).toHaveLength(2)
  })

  it('#186 Magellan: their draws cost 2 life; yours gain 2', () => {
    let s = fresh()
    P_(s, 'Magellan')
    s = act(s, { type: 'game/draw', player: 1, n: 1 })
    s = act(s, { type: 'game/draw', player: 0, n: 1 })
    expect([life(s, 0), life(s, 1)]).toEqual([22, 18])
  })

  it("#188 Mr. 1: small creatures can't damage him; hits destroy a creature", () => {
    let s = fresh()
    const m = P_(s, 'Mr. 1')
    const small = P_(s, SMALL, 1)
    s = hit(s, small, m, 1)
    expect(s.cards[m]!.damage ?? 0).toBe(0)
    s = hit(s, m, 'player:1', 4)
    expect(where(s, small)).toBe('graveyard')
  })

  it("#190 Perona's Negative Hollows: a Spirit each upkeep; sacrifice a Spirit for -2/-0", () => {
    let s = fresh()
    const h = P_(s, "Perona's Negative Hollows")
    const t = P_(s, BIG, 1)
    s = phase(s, 'upkeep')
    expect(tokens(s, 0, 'Spirit')).toHaveLength(1)
    s = use(s, h, 'hollow', [t])
    expect(pt(s, t)).toBe('1/4')
  })

  it('#191 Perona: +1 Spirit; −2 gives -3/-3', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Perona'))
    s = use(s, w, 'loyalty+1')
    expect(d(s, tokens(s, 0, 'Spirit')[0]!).keywords).toContain('flying')
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-2', [t])
    expect(pt(s, t)).toBe('0/1')
  })

  it('#193 Rocks D. Xebec: legends dying add loyalty; +1 each player sacrifices; emblem drains', () => {
    let s = fresh()
    let w: string
    ;({ s, iid: w } = enter(s, 'Rocks D. Xebec'))
    const leg = P_(s, BIG, 1)
    const mine = P_(s, SMALL)
    s = use(s, w, 'loyalty+1')
    expect([where(s, leg), where(s, mine)]).toEqual(['graveyard', 'graveyard'])
    expect(s.cards[w]!.counters.loyalty).toBe(6) // 4 + 1 + a legendary died
    s = endTurn(s, 2)
    s.cards[w]!.counters.loyalty = 8
    s = use(s, w, 'loyalty-8')
    const v = P_(s, SMALL, 1)
    s = mv(s, v, 'graveyard')
    expect(life(s, 1)).toBe(18)
    ok(s)
  })

  it('#194 Rumbar Pirate Ghost: returns from the graveyard on landfall', () => {
    let s = fresh()
    const g = P_(s, 'Rumbar Pirate Ghost', 0, 'graveyard')
    ;({ s } = enter(s, 'basic:B'))
    s = ans(s, true)
    expect(where(s, g)).toBe('battlefield')
    expect(d(s, g).keywords).toContain("can't block")
  })

  it('#195 Sadi: hits put two -1/-1 counters on their creature', () => {
    let s = fresh()
    const sadi = P_(s, 'Sadi')
    const t = P_(s, BIG, 1)
    s = hit(s, sadi, 'player:1', 3)
    expect(s.cards[t]!.counters['-1/-1']).toBe(2)
  })

  it('#196 Saint Saturn: they sacrifice, discard, lose 3; you draw and gain 3', () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    const h = P_(s, 'basic:W', 1, 'hand')
    ;({ s } = enter(s, 'Saint Saturn'))
    expect([where(s, c), where(s, h)]).toEqual(['graveyard', 'graveyard'])
    expect([life(s, 0), life(s, 1)]).toEqual([23, 17])
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#197 Sanjuan Wolf: attacks → they sacrifice a smaller creature', () => {
    let s = fresh()
    const w = P_(s, 'Sanjuan Wolf')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: w, target: 'player' })
    expect(where(s, t)).toBe('graveyard')
  })

  it('#200 Shinokuni Gas: each opponent sacrifices a creature', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Shinokuni Gas'))
    expect(where(s, t)).toBe('graveyard')
  })

  it('#201 Shiryu: hexproof once he attacked; hits destroy a creature', () => {
    let s = fresh()
    const sh = P_(s, 'Shiryu of the Rain')
    expect(d(s, sh).keywords).not.toContain('hexproof')
    s = act(s, { type: 'game/attack', iid: sh, target: 'player' })
    expect(d(s, sh).keywords).toContain('hexproof')
    const t = P_(s, BIG, 1)
    s = hit(s, sh, 'player:1', 4)
    expect(where(s, t)).toBe('graveyard')
  })

  it('#203 Soul Contract with Big Mom: skip your draw step; pay 1 life to bank a card', () => {
    let s = fresh()
    const sc = P_(s, 'Soul Contract with Big Mom')
    s = phase(s, 'draw')
    expect(zone(s, 0, 'hand')).toHaveLength(0)
    const top = zone(s, 0, 'library')[0]!
    s = use(s, sc, 'soul')
    expect(where(s, top)).toBe('exile')
    s = phase(s, 'end')
    expect(where(s, top)).toBe('hand')
    expect(life(s, 0)).toBe(19)
  })

  it('#204 Soul Cut: -1/-1, or -13/-13 if a creature died this turn', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Soul Cut'))
    expect(pt(s, t)).toBe('2/3')
    s = mv(s, P_(s, SMALL), 'graveyard')
    ;({ s } = cast(s, 'Soul Cut'))
    expect(pt(s, t)).toBe('-11/-10')
  })

  it('#205 Soul Pocus Harvest: drain 2 plus twice your other spells this turn', () => {
    let s = fresh()
    s.turnFlags = { 'cast:0': 1 }
    ;({ s } = cast(s, 'Soul Pocus Harvest', ['player:1']))
    expect(life(s, 1)).toBe(16)
  })

  it('#206 Spirit Procession: two flying Spirits (flashback too)', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Spirit Procession'))
    expect(tokens(s, 0, 'Spirit')).toHaveLength(2)
  })

  it('#207 The Empty Throne: sacrifice five nonland permanents — they lose 5; pay 5 to untap', () => {
    let s = fresh()
    const t = P_(s, 'The Empty Throne')
    const perms = [P_(s, SMALL), P_(s, SMALL), P_(s, SMALL), P_(s, SMALL)]
    s = use(s, t, 'throne', [[t, ...perms]])
    expect(life(s, 1)).toBe(15)
    expect(SCRIPTS.get(N('The Empty Throne'))!.reminders).toHaveLength(1)
  })

  it('#208 Thriller Bark Grave Robber: mill three; from the graveyard, exile it to mill three', () => {
    let s = fresh()
    let r: string
    ;({ s, iid: r } = enter(s, 'Thriller Bark Grave Robber'))
    expect(zone(s, 0, 'graveyard')).toHaveLength(3)
    s = mv(s, r, 'graveyard')
    s = use(s, r, 'mill')
    expect(where(s, r)).toBe('exile')
    expect(zone(s, 0, 'graveyard')).toHaveLength(6)
  })

  it("#210 Underworld Broker's Ledger: upkeep, lose 1 and draw", () => {
    let s = fresh()
    P_(s, "Underworld Broker's Ledger")
    s = phase(s, 'upkeep')
    expect(life(s, 0)).toBe(19)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('#211 Urouge: damage becomes +1/+1 counters', () => {
    let s = fresh()
    const u = P_(s, 'Urouge')
    const a = P_(s, BIG, 1)
    s = hit(s, a, u, 3)
    expect(s.cards[u]!.counters['+1/+1']).toBe(3)
  })

  it('#212 Vasco Shot: may sacrifice another creature to draw two, discard one', () => {
    let s = fresh()
    const c = P_(s, SMALL)
    ;({ s } = enter(s, 'Vasco Shot'))
    s = answerAll(s, [[c]])
    s = ans(s, [zone(s, 0, 'hand')[0]])
    expect(where(s, c)).toBe('graveyard')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(zone(s, 0, 'graveyard')).toHaveLength(2)
  })

  it('#213 Vergo: combat damage to a creature adds a -1/-1 counter', () => {
    let s = fresh()
    const v = P_(s, 'Vergo')
    const t = P_(s, BIG, 1)
    s = hit(s, v, t, 3)
    expect(s.cards[t]!.counters['-1/-1']).toBe(1)
    expect(d(s, v).keywords).toContain('haki')
  })

  it('#214 Victoria Cindry: a creature dies → target player loses 1, you gain 1', () => {
    let s = fresh()
    P_(s, 'Victoria Cindry')
    s = mv(s, P_(s, SMALL, 1), 'graveyard')
    s = ans(s, 'player:1')
    expect([life(s, 0), life(s, 1)]).toEqual([21, 19])
  })

  it('#215 Vinsmoke Reiju: +1 a -1/-1 counter; −2 destroys a creature with one', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Vinsmoke Reiju'))
    s = use(s, w, 'loyalty+1', [t])
    expect(s.cards[t]!.counters['-1/-1']).toBe(1)
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-2')
    expect(where(s, t)).toBe('graveyard')
  })

  it("#216 Viola: exile a nonland card from their hand until she leaves", () => {
    let s = fresh()
    const c = P_(s, BIG, 1, 'hand')
    P_(s, 'basic:W', 1, 'hand')
    let v: string
    ;({ s, iid: v } = enter(s, 'Viola'))
    expect(where(s, c)).toBe('exile')
    s = mv(s, v, 'graveyard')
    expect(where(s, c)).toBe('hand')
  })

  it("#217 Wano's Undying Will: back with a -1/-1 counter (+1/+1 for a Samurai)", () => {
    let s = fresh()
    const c = P_(s, BIG, 0, 'graveyard')
    ;({ s } = cast(s, "Wano's Undying Will"))
    expect(s.cards[c]!.counters['-1/-1']).toBe(1)
    s = fresh()
    const sam = P_(s, 'Denjiro', 0, 'graveyard')
    ;({ s } = cast(s, "Wano's Undying Will"))
    s = answerAll(s, [zone(s, 1, 'battlefield')[0] ?? null])
    expect(s.cards[sam]!.counters['+1/+1']).toBe(1)
  })

  it('#218 Wapol: sacrifice an artifact or another creature for a counter and 1 life', () => {
    let s = fresh()
    const w = P_(s, 'Wapol')
    P_(s, SMALL)
    s = use(s, w, 'eat')
    expect(s.cards[w]!.counters['+1/+1']).toBe(1)
    expect(life(s, 0)).toBe(21)
    void MID
  })
})
