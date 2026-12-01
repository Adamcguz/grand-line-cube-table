// Golden tests: red cards (Milestone 6, batch 4).
import { describe, expect, it } from 'vitest'
import { lethalCreatures, usableAbilities } from './engine'
import { SCRIPTS } from './registry'
import { N, P_, act, ans, answerAll, cards, cast, d, endTurn, enter, fresh, hit, life, mv, ok, phase, pt, tokens, use, where, zone } from './goldens'

const BIG = 'Sandersonia' // 3/4 legendary, reach, deathtouch
const SMALL = 'Mink Courier' // 1/1
const TOUGH = 'Jarul' // 6/6 trample

describe('red', () => {
  it('#221 Ame no Habakiri: attaches on entering; +1/+1, double strike and trample', () => {
    let s = fresh()
    const c = P_(s, SMALL)
    ;({ s } = enter(s, 'Ame no Habakiri'))
    expect(pt(s, c)).toBe('2/2')
    expect(d(s, c).keywords).toEqual(expect.arrayContaining(['double strike', 'trample']))
  })

  it("#222 #270 Arlong and Namur: Fishman Karate damage can't be prevented", () => {
    for (const n of ['Arlong', 'Namur']) {
      let s = fresh()
      const a = P_(s, n)
      const smoker = P_(s, 'Smoker', 1)
      s = hit(s, a, smoker, 1)
      expect(s.cards[smoker]!.damage).toBe(1)
      expect(d(s, a).keywords).toContain('haste')
    }
  })

  it('#223 Bellamy: combat damage makes a Treasure', () => {
    let s = fresh()
    const b = P_(s, 'Bellamy')
    s = hit(s, b, 'player:1', 2)
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
  })

  it('#224 Boro Breath Dragon: 4 damage divided; evoked, it is sacrificed', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    const b = P_(s, SMALL, 1)
    const red = P_(s, 'Bellamy', 0, 'hand')
    const boro = P_(s, 'Boro Breath Dragon', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: boro, ability: 'evoke' })
    expect(where(s, red)).toBe('exile')
    s = act(s, { type: 'game/resolve', iid: boro })
    s = answerAll(s, [a, b, [3, 1]])
    expect(lethalCreatures(s, cards).sort()).toEqual([b].sort())
    expect(s.cards[a]!.damage).toBe(3)
    expect(where(s, boro)).toBe('graveyard')
  })

  it('#225 Buggy: combat damage from non-Haki creatures is prevented; their deaths make Treasure', () => {
    let s = fresh()
    const b = P_(s, 'Buggy')
    const a = P_(s, BIG, 1)
    s = hit(s, a, b, 3)
    expect(s.cards[b]!.damage ?? 0).toBe(0)
    s = mv(s, a, 'graveyard')
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
  })

  it('#226 Burning Library of Ohara: instants and sorceries gain flashback this turn', () => {
    let s = fresh()
    const g = P_(s, 'Jujika Cross Fire', 0, 'graveyard')
    ;({ s } = cast(s, 'Burning Library of Ohara'))
    expect(usableAbilities(s, g, cards).map((a) => a.id)).toContain('burningFlashback')
    s = act(s, { type: 'game/activate', iid: g, ability: 'burningFlashback' })
    s = ans(s, 'player:1')
    s = act(s, { type: 'game/resolve', iid: g })
    expect(where(s, g)).toBe('exile')
    expect(life(s, 1)).toBe(17)
    s = fresh()
    const h = P_(s, 'Jujika Cross Fire', 0, 'graveyard')
    ;({ s } = cast(s, 'Burning Library of Ohara'))
    s = endTurn(s, 2)
    expect(usableAbilities(s, h, cards).map((a) => a.id)).not.toContain('burningFlashback')
  })

  it('#227 Burning Sea Inferno: X to a player and each creature they control', () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Burning Sea Inferno', ['player:1'], [2]))
    expect(life(s, 1)).toBe(18)
    expect(s.cards[c]!.damage).toBe(2)
  })

  it('#228 Cabaji: a 1/1 hasty Pirate at the beginning of combat', () => {
    let s = fresh()
    P_(s, 'Cabaji')
    s = phase(s, 'combat')
    expect(tokens(s, 0, 'Pirate')).toHaveLength(1)
  })

  it('#229 Cannonball Volley: suspend 1, then it is cast at your next upkeep', () => {
    let s = fresh()
    const v = P_(s, 'Cannonball Volley', 0, 'hand')
    s = use(s, v, 'suspend')
    expect(where(s, v)).toBe('exile')
    s = phase(s, 'upkeep')
    s = answerAll(s, ['player:1'])
    expect(where(s, v)).toBe('stack')
    s = act(s, { type: 'game/resolve', iid: v })
    expect(life(s, 1)).toBe(17)
  })

  it('#230 Capone Bege: Boast after attacking — sacrifice for 2 + mana value damage', () => {
    let s = fresh()
    const b = P_(s, 'Capone Bege')
    P_(s, BIG) // MV 3
    expect(usableAbilities(s, b, cards).map((a) => a.id)).not.toContain('boast')
    s = act(s, { type: 'game/attack', iid: b, target: 'player' })
    s = use(s, b, 'boast', ['player:1'])
    expect(life(s, 1)).toBe(15)
  })

  it('#232 Charlotte Perospero: +1 freezes; −3 deals 4', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Charlotte Perospero'))
    s = use(s, w, 'loyalty+1')
    expect(s.cards[t]!.noUntap).toBe(true)
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-3')
    expect(lethalCreatures(s, cards)).toContain(t)
  })

  it('#233 Colosseum Frenzy: casting from your library pings each opponent', () => {
    let s = fresh()
    P_(s, 'Colosseum Frenzy')
    const top = zone(s, 0, 'library')[0]!
    s = act(s, { type: 'game/move', iid: top, to: 'stack' })
    expect(life(s, 1)).toBe(19)
    expect(SCRIPTS.get(N('Colosseum Frenzy'))!.reminders).toHaveLength(1)
  })

  it("#234 Conqueror's Haki Burst: 3 damage; small creatures can't block", () => {
    let s = fresh()
    const small = P_(s, SMALL, 1)
    ;({ s } = cast(s, "Conqueror's Haki Burst", ['player:1']))
    expect(life(s, 1)).toBe(17)
    expect(d(s, small).keywords).toContain("can't block")
  })

  it('#235 Coup de Burst: sacrifice a land, put a creature in with haste; sacrificed at end step', () => {
    let s = fresh()
    const burst = P_(s, 'Coup de Burst')
    P_(s, 'basic:R')
    const c = P_(s, BIG, 0, 'hand')
    s = use(s, burst, 'burst', [[c]])
    expect(d(s, c).keywords).toContain('haste')
    s = phase(s, 'end')
    expect(where(s, c)).toBe('graveyard')
  })

  it('#237 Dagama: 1 damage; next creature gets a counter; three lands → a 2/2 Giant', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Dagama'))
    expect(life(s, 1)).toBe(19)
    let c: string
    ;({ s, iid: c } = cast(s, SMALL))
    expect(s.cards[c]!.counters['+1/+1']).toBe(1)
    P_(s, 'basic:R')
    P_(s, 'basic:R')
    ;({ s } = enter(s, 'basic:R'))
    expect(tokens(s, 0, 'Giant Warrior')).toHaveLength(1)
    expect(zone(s, 0, 'battlefield').some((i) => s.cards[i]!.num === N('Dagama'))).toBe(false)
  })

  it('#238 Dai Enkai: Entei — X divided among any targets', () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Dai Enkai: Entei', [], [5, c, 'player:1', null, [4, 1]]))
    expect(s.cards[c]!.damage).toBe(4)
    expect(life(s, 1)).toBe(19)
  })

  it('#239 Diamante: +1 a hasty Gladiator (gone at end step); −2 deals 3', () => {
    let s = fresh()
    let w: string
    ;({ s, iid: w } = enter(s, 'Diamante'))
    s = use(s, w, 'loyalty+1')
    expect(tokens(s, 0, 'Gladiator')).toHaveLength(1)
    s = phase(s, 'end')
    expect(tokens(s, 0, 'Gladiator')).toHaveLength(0)
  })

  it('#240 Don Krieg: 1 damage to each other creature when he enters and dies', () => {
    let s = fresh()
    const a = P_(s, SMALL, 1)
    let k: string
    ;({ s, iid: k } = enter(s, 'Don Krieg'))
    expect(s.cards[a]!.damage).toBe(1)
    const b = P_(s, BIG, 1)
    s = mv(s, k, 'graveyard')
    expect(s.cards[b]!.damage).toBe(1)
  })

  it('#241 Dragon Claw Flame: 2 damage, 4 kicked', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Dragon Claw Flame', ['player:1']))
    expect(life(s, 1)).toBe(18)
    const k = P_(s, 'Dragon Claw Flame', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: k, ability: 'kicker' })
    s = ans(s, 'player:1')
    s = act(s, { type: 'game/resolve', iid: k })
    expect(life(s, 1)).toBe(14)
  })

  it('#242 Edward Newgate: 4 to each other creature; attacking destroys a land', () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Edward Newgate'))
    expect(s.cards[c]!.damage).toBe(4)
    const land = P_(s, 'basic:W', 1)
    s = act(s, { type: 'game/attack', iid: w, target: 'player' })
    expect(where(s, land)).toBe('graveyard')
  })

  it('#243 El Thor: 1 + other spells this turn, divided', () => {
    let s = fresh()
    s.turnFlags = { 'cast:0': 2 }
    ;({ s } = cast(s, 'El Thor', [], ['player:1', null]))
    expect(life(s, 1)).toBe(17)
  })

  it('#244 Eustass Kid: artifacts entering ping; Punk Gibson for 10', () => {
    let s = fresh()
    const k = P_(s, 'Eustass Kid')
    ;({ s } = enter(s, 'Enma'))
    s = ans(s, 'player:1')
    expect(life(s, 1)).toBe(19)
    for (let i = 0; i < 4; i++) P_(s, 'Enma')
    s = use(s, k, 'gibson', ['player:1'])
    expect(life(s, 1)).toBe(9)
  })

  it('#245 Fire Fist Barrage: choose three, repeats allowed', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Fire Fist Barrage', [], [1, 1, 1]))
    expect(life(s, 1)).toBe(14)
  })

  it('#246 Fire Fist Flurry: 2 damage, 6 with two card types in your graveyard', () => {
    let s = fresh()
    const c = P_(s, TOUGH, 1)
    ;({ s } = cast(s, 'Fire Fist Flurry'))
    expect(s.cards[c]!.damage).toBe(2)
    P_(s, 'basic:R', 0, 'graveyard')
    ;({ s } = cast(s, 'Fire Fist Flurry'))
    expect(s.cards[c]!.damage).toBe(8)
  })

  it('#247 Flame Phoenix: dies → back to hand at the end step', () => {
    let s = fresh()
    const f = P_(s, 'Flame Phoenix of Onigashima')
    s = mv(s, f, 'graveyard')
    s = phase(s, 'end')
    expect(where(s, f)).toBe('hand')
  })

  it('#248 #255 Pistol and Jujika: 3 damage', () => {
    for (const n of ['Gomu Gomu no Pistol', 'Jujika Cross Fire']) {
      let s = fresh()
      ;({ s } = cast(s, n, ['player:1']))
      expect(life(s, 1)).toBe(17)
    }
  })

  it('#249 Red Hawk: sacrifice two Mountains instead of paying; 4 damage', () => {
    let s = fresh()
    P_(s, 'basic:R')
    P_(s, 'basic:R')
    const r = P_(s, 'Gomu Gomu no Red Hawk', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: r, ability: 'mountains' })
    s = ans(s, 'player:1')
    s = act(s, { type: 'game/resolve', iid: r })
    expect(life(s, 1)).toBe(16)
    expect(zone(s, 0, 'battlefield')).toHaveLength(0)
  })

  it('#250 Heat Ball: add {R}{R}; 1 damage', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Heat Ball', ['player:1']))
    expect(life(s, 1)).toBe(19)
  })

  it('#251 Hiken Barrage: 4 damage divided among creatures', () => {
    let s = fresh()
    const a = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Hiken Barrage'))
    expect(s.cards[a]!.damage).toBe(4)
  })

  it('#252 Ideo: noncreature spells pump him and ping', () => {
    let s = fresh()
    const i = P_(s, 'Ideo')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect(pt(s, i)).toBe('3/2')
    expect(life(s, 1)).toBe(19)
  })

  it('#253 Izo: attacks → 1 damage to each defending creature', () => {
    let s = fresh()
    const izo = P_(s, 'Izo')
    const a = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: izo, target: 'player' })
    expect(s.cards[a]!.damage).toBe(1)
  })

  it('#254 Jozu: damage dealt to him is dealt back', () => {
    let s = fresh()
    const j = P_(s, 'Jozu')
    const a = P_(s, BIG, 1)
    s = hit(s, a, j, 3)
    s = ans(s, a)
    expect(s.cards[a]!.damage).toBe(3)
  })

  it("#256 Kaido's Thunder Bagua: destroy; its controller sacrifices a land", () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    const l = P_(s, 'basic:W', 1)
    ;({ s } = cast(s, "Kaido's Thunder Bagua"))
    expect([where(s, c), where(s, l)]).toEqual(['graveyard', 'graveyard'])
  })

  it('#257 Kanjuro: discard for a temporary Samurai; dies → 2 damage', () => {
    let s = fresh()
    const k = P_(s, 'Kanjuro')
    P_(s, 'basic:R', 0, 'hand')
    s = use(s, k, 'paint')
    expect(tokens(s, 0, 'Samurai')).toHaveLength(1)
    s = mv(s, k, 'graveyard')
    s = ans(s, 'player:1')
    expect(life(s, 1)).toBe(18)
  })

  it('#258 Kid Pirates Raiders: each attacker deals 1 to the defending player', () => {
    let s = fresh()
    const r = P_(s, 'Kid Pirates Raiders')
    s = act(s, { type: 'game/attack', iid: r, target: 'player' })
    expect(life(s, 1)).toBe(19)
  })

  it("#259 Kid's Scrap Smash: destroy an artifact; 3 to its controller", () => {
    let s = fresh()
    const a = P_(s, 'Enma', 1)
    ;({ s } = cast(s, "Kid's Scrap Smash"))
    expect(where(s, a)).toBe('graveyard')
    expect(life(s, 1)).toBe(17)
  })

  it('#260 Koza: two Rebels; Rebels have haste', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Koza'))
    expect(tokens(s, 0, 'Rebel')).toHaveLength(2)
    expect(d(s, tokens(s, 0, 'Rebel')[0]!).keywords).toContain('haste')
  })

  it('#261 Kozuki Raid: a creature with haste until the end step', () => {
    let s = fresh()
    const c = P_(s, BIG, 0, 'hand')
    ;({ s } = cast(s, 'Kozuki Raid', [], [[c]]))
    expect(where(s, c)).toBe('battlefield')
    s = phase(s, 'end')
    expect(where(s, c)).toBe('graveyard')
  })

  it('#262 Lineage Factor Replication: the enchanted creature can copy itself', () => {
    let s = fresh()
    const c = P_(s, BIG)
    ;({ s } = cast(s, 'Lineage Factor Replication'))
    s = use(s, c, 'lineageCopy')
    const copy = tokens(s, 0).find((i) => s.cards[i]!.num === N(BIG))!
    expect(d(s, copy).keywords).toContain('haste')
    expect(d(s, copy).types).toMatch(/Artifact/)
    s = phase(s, 'end')
    expect(s.cards[copy]).toBeUndefined()
    ok(s)
  })

  it('#263 Magma Sea King: */*+1; entering Sea Serpents deal their power', () => {
    let s = fresh()
    P_(s, 'basic:R', 1, 'graveyard')
    P_(s, 'Jujika Cross Fire', 1, 'graveyard')
    let k: string
    ;({ s, iid: k } = enter(s, 'Magma Sea King'))
    expect(pt(s, k)).toBe('2/3')
    s = ans(s, 'player:1')
    expect(life(s, 1)).toBe(18)
  })

  it('#264 Marine Cannon Battery: sacrifice a creature for 1 damage', () => {
    let s = fresh()
    const b = P_(s, 'Marine Cannon Battery')
    P_(s, SMALL)
    s = use(s, b, 'fire', ['player:1'])
    expect(life(s, 1)).toBe(19)
  })

  it('#265 Masira: hits make a Treasure and steal a land onto the battlefield; dash returns her', () => {
    let s = fresh()
    const m = P_(s, 'Masira')
    s = hit(s, m, 'player:1', 2)
    s = ans(s, true)
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
    expect(zone(s, 0, 'battlefield').filter((i) => s.cards[i]!.basic)).toHaveLength(1)
    s = fresh()
    const m2 = P_(s, 'Masira', 0, 'hand')
    s = act(s, { type: 'game/activate', iid: m2, ability: 'dash' })
    s = act(s, { type: 'game/resolve', iid: m2 })
    expect(d(s, m2).keywords).toContain('haste')
    s = phase(s, 'end')
    expect(where(s, m2)).toBe('hand')
  })

  it('#266 Mirage Tempo: two random mana; draw two', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Mirage Tempo'))
    expect(zone(s, 0, 'hand')).toHaveLength(2)
  })

  it('#267 Momonosuke: exert to deal his power to an opposing creature', () => {
    let s = fresh()
    const m = P_(s, 'Momonosuke')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: m, target: 'player' })
    s = ans(s, true)
    expect(s.cards[t]!.damage).toBe(4)
    expect(s.cards[m]!.noUntap).toBe(true)
  })

  it('#268 Mother Flame Ignition: everyone discards and draws seven', () => {
    let s = fresh(10)
    P_(s, SMALL, 1, 'hand')
    ;({ s } = cast(s, 'Mother Flame Ignition'))
    expect([zone(s, 0, 'hand').length, zone(s, 1, 'hand').length]).toEqual([7, 7])
  })

  it('#269 Mr. 2 Bon Clay, Clone-Clone Okama: a hasty token copy, gone at the end step', () => {
    let s = fresh()
    const b = P_(s, 'Mr. 2 Bon Clay, Clone-Clone Okama')
    P_(s, BIG)
    s = use(s, b, 'clone')
    expect(tokens(s, 0)).toHaveLength(1)
    s = phase(s, 'end')
    expect(tokens(s, 0)).toHaveLength(0)
  })

  it('#271 Portgas D. Ace: attacks → 2 damage to a defending creature', () => {
    let s = fresh()
    const a = P_(s, 'Portgas D. Ace')
    const t = P_(s, BIG, 1)
    s = act(s, { type: 'game/attack', iid: a, target: 'player' })
    expect(s.cards[t]!.damage).toBe(2)
  })

  it('#273 Raid on God Valley: loot two; a legendary discard makes a Treasure', () => {
    let s = fresh(0)
    P_(s, BIG, 0, 'library')
    P_(s, 'basic:R', 0, 'library')
    ;({ s } = cast(s, 'Raid on God Valley'))
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
  })

  it('#274 Raid on Onigashima: two hasty Samurai; +1/+0', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Raid on Onigashima'))
    expect(pt(s, tokens(s, 0, 'Samurai')[0]!)).toBe('2/1')
  })

  it('#275 Ripley: discard up to two, draw that many; attacks with 7+ in graveyard → a random playable card', () => {
    let s = fresh()
    const h = P_(s, 'basic:R', 0, 'hand')
    let r: string
    ;({ s, iid: r } = enter(s, 'Ripley'))
    s = ans(s, [h])
    expect(where(s, h)).toBe('graveyard')
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    for (let i = 0; i < 6; i++) P_(s, 'basic:R', 0, 'graveyard')
    s = act(s, { type: 'game/attack', iid: r, target: 'player' })
    const ex = zone(s, 0, 'exile')
    expect(ex).toHaveLength(1)
    expect(s.cards[ex[0]!]!.playableThisTurn).toBe(true)
  })

  it('#276 Ryuma: hits deal that much to a creature that player controls', () => {
    let s = fresh()
    const r = P_(s, 'Ryuma')
    const t = P_(s, BIG, 1)
    s = hit(s, r, 'player:1', 3)
    expect(s.cards[t]!.damage).toBe(3)
  })

  it('#277 Ryusei Kazan: 5 damage; it is exiled instead of dying', () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    ;({ s } = cast(s, 'Ryusei Kazan'))
    s = act(s, { type: 'game/applyDeaths', iids: [c] })
    expect(where(s, c)).toBe('exile')
  })

  it('#278 Sabo: hits destroy an artifact or land; Nakama pings', () => {
    let s = fresh()
    const sabo = P_(s, 'Sabo')
    const l = P_(s, 'basic:W', 1)
    s = hit(s, sabo, 'player:1', 3)
    expect(where(s, l)).toBe('graveyard')
    ;({ s } = enter(s, 'Sniper King'))
    s = answerAll(s, ['player:1'])
    expect(life(s, 1)).toBeLessThanOrEqual(16)
  })

  it('#279 Sanji: Food on entering and attacking; Diable Jambe once a turn', () => {
    let s = fresh()
    let sanji: string
    ;({ s, iid: sanji } = enter(s, 'Sanji'))
    expect(tokens(s, 0, 'Food')).toHaveLength(1)
    const t = P_(s, BIG, 1)
    s = use(s, sanji, 'jambe', [t])
    expect(s.cards[t]!.damage).toBe(2)
    expect(usableAbilities(s, sanji, cards).some((a) => a.id === 'jambe')).toBe(false)
  })

  it('#280 Scopper Gaban: +2 loyalty with Roger; +1 fight; −3 a 5/5 Giant', () => {
    let s = fresh()
    const mine = P_(s, TOUGH)
    const theirs = P_(s, BIG, 1)
    let w: string
    ;({ s, iid: w } = enter(s, 'Scopper Gaban'))
    expect(s.cards[w]!.counters.loyalty).toBe(4)
    s = use(s, w, 'loyalty+1')
    expect(s.cards[theirs]!.damage).toBe(6)
    expect(s.cards[mine]!.damage).toBe(3)
    s = endTurn(s, 2)
    s = use(s, w, 'loyalty-3')
    expect(pt(s, tokens(s, 0, 'Giant')[0]!)).toBe('7/7') // 5/5, plus Jarul's +2/+2 for other Giants
  })

  it('#282 The Tale of Oden: Samurai, loot, then Oden’s Spirit', () => {
    let s = fresh()
    let t: string
    ;({ s, iid: t } = enter(s, 'The Tale of Oden'))
    const [sam] = tokens(s, 0, 'Samurai')
    s = act(s, { type: 'game/attack', iid: sam!, target: 'player' })
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
    s = endTurn(s, 2)
    s = phase(s, 'main1')
    s = ans(s, [])
    expect(s.cards[t]!.counters.lore).toBe(2)
    s = endTurn(s, 2)
    s = phase(s, 'main1')
    expect(where(s, t)).toBe('exile')
    const [spirit] = tokens(s, 0, "Oden's Spirit")
    const big = P_(s, SMALL)
    s = use(s, spirit!, 'copy', [big])
    expect(tokens(s, 0).filter((i) => s.cards[i]!.num === N(SMALL))).toHaveLength(1)
    ok(s)
  })

  it('#283 Thunder Tempo: logs five red mana', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Thunder Tempo'))
    expect(s.log.some((l) => /\{R\}\{R\}\{R\}\{R\}\{R\}/.test(l.text))).toBe(true)
  })

  it('#284 Vista: 2 damage to a creature', () => {
    let s = fresh()
    const t = P_(s, BIG, 1)
    ;({ s } = enter(s, 'Vista'))
    expect(s.cards[t]!.damage).toBe(2)
  })

  it('#285 Volcanic Dragon: 3 damage divided among up to three targets', () => {
    let s = fresh()
    ;({ s } = enter(s, 'Volcanic Dragon of Onigashima'))
    s = answerAll(s, ['player:1', null])
    expect(life(s, 1)).toBe(17)
  })

  it('#286 #288 Wano Festival Lights and Wano Gamble: exiled cards playable through your next turn', () => {
    let s = fresh()
    ;({ s } = cast(s, 'Wano Festival Lights'))
    const ex = zone(s, 0, 'exile')
    expect(ex).toHaveLength(2)
    s = endTurn(s, 2)
    s = phase(s, 'upkeep')
    expect(ex.every((i) => s.cards[i]!.playableThisTurn)).toBe(true)
    s = fresh()
    const top = zone(s, 0, 'library').slice(0, 2)
    ;({ s } = cast(s, 'Wano Gamble', [], [[top[1]]]))
    expect(s.cards[top[1]!]!.playableThisTurn).toBe(true)
    expect(s.cards[top[0]!]!.playableThisTurn).toBe(false)
  })

  it('#287 Wano Fireworks Artisan: instants and sorceries make Fireworks', () => {
    let s = fresh()
    P_(s, 'Wano Fireworks Artisan')
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect(tokens(s, 0, 'Firework')).toHaveLength(1)
  })

  it("#289 Whitebeard's Tremor: 3 to each opponent", () => {
    let s = fresh()
    ;({ s } = cast(s, "Whitebeard's Tremor", [1]))
    expect(life(s, 1)).toBe(17)
  })

  it('#290 Worst Generation Upstart: haste and prowess from its text', () => {
    let s = fresh()
    const w = P_(s, 'Worst Generation Upstart')
    expect(d(s, w).keywords).toEqual(expect.arrayContaining(['haste', 'prowess']))
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect(pt(s, w)).toBe('2/3')
  })

  it('#291 X Drake: looks at a hand; Allosaurus makes him 6/4 with trample once a turn', () => {
    let s = fresh()
    P_(s, BIG, 1, 'hand')
    let x: string
    ;({ s, iid: x } = enter(s, 'X Drake'))
    s = ans(s, [])
    s = use(s, x, 'allosaurus')
    expect(pt(s, x)).toBe('6/4')
    expect(d(s, x).keywords).toContain('trample')
  })

  it("#292 Xebec's Raid: destroy a creature; 2 to its controller", () => {
    let s = fresh()
    const c = P_(s, BIG, 1)
    ;({ s } = cast(s, "Xebec's Raid"))
    expect(where(s, c)).toBe('graveyard')
    expect(life(s, 1)).toBe(18)
  })

  it('#293 Yasopp: 2 damage to a flier or planeswalker', () => {
    let s = fresh()
    const y = P_(s, 'Yasopp')
    const f = P_(s, 'Flame Phoenix of Onigashima', 1)
    s = use(s, y, 'snipe')
    expect(s.cards[f]!.damage).toBe(2)
  })

  it('#294 Yomi Yomi Overflow: graveyard cards have escape (1 life each); sacrificed at end step', () => {
    let s = fresh()
    const o = P_(s, 'Yomi Yomi Overflow')
    const j = P_(s, 'Jujika Cross Fire', 0, 'graveyard')
    for (let i = 0; i < 3; i++) P_(s, 'basic:R', 0, 'graveyard')
    s = act(s, { type: 'game/activate', iid: j, ability: 'escape' })
    expect(zone(s, 0, 'exile')).toHaveLength(3)
    expect(life(s, 0)).toBe(19)
    s = ans(s, 'player:1')
    s = act(s, { type: 'game/resolve', iid: j })
    expect(life(s, 1)).toBe(17)
    s = phase(s, 'end')
    expect(where(s, o)).toBe('graveyard')
  })

  it('#295 Zeus: your first instant or sorcery each turn is copied for each other spell', () => {
    let s = fresh()
    P_(s, 'Zeus')
    s.turnFlags = { 'cast:0': 1 }
    const j = P_(s, 'Thunder Tempo', 0, 'hand')
    s = act(s, { type: 'game/cast', iid: j })
    expect(zone(s, 0, 'stack')).toHaveLength(2)
    s = act(s, { type: 'game/cast', iid: P_(s, 'Thunder Tempo', 0, 'hand') })
    expect(zone(s, 0, 'stack')).toHaveLength(3)
  })
})
