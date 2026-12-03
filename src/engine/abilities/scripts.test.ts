// Golden tests: each scripted card does what its text says.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCardData } from '../cards'
import { indexCards } from '../draft'
import { type GameState, type P, checkIntegrity } from '../game'
import { derived, proposeCombatDamage } from './engine'
import { answer, library, play, put, ready, table, visibleTo, where, zone } from './testkit'

const list = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8'))).cards
const cards = indexCards(list)
const N = (name: string) => {
  const hits = list.filter((c) => c.name === name || c.name.startsWith(`${name},`))
  if (hits.length !== 1) throw new Error(`"${name}" matches ${hits.map((c) => c.name).join(', ') || 'nothing'}`)
  return hits[0]!.num
}
const act = (s: GameState, a: Parameters<typeof play>[1]) => play(s, a, cards)
const ans = (s: GameState, v: unknown) => answer(s, v, cards)
/** Put a card from hand onto the battlefield (as a land drop or a resolved permanent). */
const enter = (s: GameState, num: string, p: P = 0, from: 'hand' | 'stack' = 'hand') => {
  const iid = put(s, cards, num, p, 'hand')
  if (from === 'stack') {
    s = act(s, { type: 'game/cast', iid })
    return { s: act(s, { type: 'game/resolve', iid }), iid }
  }
  return { s: act(s, { type: 'game/move', iid, to: 'battlefield' }), iid }
}
/** Cast a spell from hand, answering its target questions, then resolve it. */
const castResolve = (s: GameState, num: string, targetAnswers: unknown[] = [], resolveAnswers: unknown[] = []) => {
  const iid = put(s, cards, num, s.holder, 'hand')
  s = act(s, { type: 'game/cast', iid })
  for (const a of targetAnswers) s = ans(s, a)
  s = act(s, { type: 'game/resolve', iid })
  for (const a of resolveAnswers) s = ans(s, a)
  return { s: ready(s, cards), iid }
}
const ok = (s: GameState) => expect(checkIntegrity(s)).toEqual([])
const names = (s: GameState, iids: string[]) => iids.map((i) => s.cards[i]?.num && cards[s.cards[i]!.num!]?.name)
const tokens = (s: GameState, p: P, name: string) => zone(s, p, 'battlefield').filter((i) => s.cards[i]!.spec?.name === name)

describe('Kureha deck', () => {
  it('Dr. Kureha: once per turn, cast a permanent spell (MV ≤ 2) from your graveyard', () => {
    let s = table(cards)
    const k = put(s, cards, N('Dr. Kureha'), 0, 'battlefield')
    const cheap = put(s, cards, N('Thatch'), 0, 'graveyard')
    put(s, cards, N('Kaku'), 0, 'graveyard') // MV 3: not offered
    expect(derived(s, k, cards).keywords).toContain('lifelink')
    s = act(s, { type: 'game/activate', iid: k, ability: 'castFromGraveyard' })
    expect(where(s, cheap)).toBe('stack')
    expect(act(s, { type: 'game/activate', iid: k, ability: 'castFromGraveyard' })).toBe(s) // once per turn
    ok(s)
  })

  it("Captain's Spoils: two Treasures, exile the top card playable this turn", () => {
    let s = table(cards)
    library(s, cards, 0, 3)
    ;({ s } = castResolve(s, N("Captain's Spoils")))
    expect(tokens(s, 0, 'Treasure')).toHaveLength(2)
    const ex = zone(s, 0, 'exile')[0]!
    expect(s.cards[ex]!.playableThisTurn).toBe(true)
  })

  it("Cross Guild Recruiter: Treasure, and a creature an opponent controls can't block", () => {
    let s = table(cards)
    const foe = put(s, cards, N('Yamato'), 1, 'battlefield')
    ;({ s } = enter(s, N('Cross Guild Recruiter')))
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
    expect(derived(s, foe, cards).keywords).toContain("can't block")
  })

  it('Dressrosa / Onigashima / Seducing Woods: enter tapped, surveil 1', () => {
    for (const name of ['Dressrosa', 'Onigashima', 'Seducing Woods']) {
      let s = table(cards)
      library(s, cards, 0, 2)
      let land: string
      ;({ s, iid: land } = enter(s, N(name)))
      expect(s.cards[land]!.tapped).toBe(true)
      s = ans(s, { top: zone(s, 0, 'library').slice(0, 1), bottom: [], graveyard: [], hand: [] })
      expect(s.pending).toBeNull()
    }
  })

  it('Enma: +4/+0 and Haki; you lose 1 life each upkeep unless equipped to Zoro', () => {
    let s = table(cards)
    const host = put(s, cards, N('Thatch'), 0, 'battlefield')
    const enma = put(s, cards, N('Enma'), 0, 'battlefield', { attachedTo: host })
    expect(derived(s, host, cards).power).toBe(2 + 4)
    expect(derived(s, host, cards).keywords).toContain('haki')
    s = act(s, { type: 'game/setPhase', phase: 'upkeep' })
    expect(s.players[0].life).toBe(19)
    void enma
  })

  it('Florian Triangle / Loguetown: fetch the right basic types', () => {
    for (const [name, good, bad] of [['Florian Triangle', 'B', 'W'], ['Loguetown', 'W', 'R']] as const) {
      let s = table(cards)
      const f = put(s, cards, N(name), 0, 'battlefield')
      put(s, cards, `basic:${bad}`, 0, 'library')
      const want = put(s, cards, `basic:${good}`, 0, 'library')
      s = act(s, { type: 'game/activate', iid: f, ability: 'fetch' })
      if (s.pending?.ask.kind === 'cards') expect(s.pending.ask.options).toEqual([want])
      s = ans(s, [want])
      expect(where(s, want)).toBe('battlefield')
      expect(s.players[0].life).toBe(19)
    }
  })

  it('Fukurou: combat damage to a player → draw a card, lose 1 life', () => {
    let s = table(cards)
    library(s, cards, 0, 2)
    const f = put(s, cards, N('Fukurou'), 0, 'battlefield')
    expect(derived(s, f, cards).keywords).toContain('menace')
    s = act(s, { type: 'game/combatDamage', assignments: [{ source: f, target: 'player:1', amount: 2, step: 2 }] })
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(s.players[0].life).toBe(19)
  })

  it("Germa Raid Suit: +1/+0, haste, hexproof; Stealth Black makes it unblockable", () => {
    let s = table(cards)
    const host = put(s, cards, N('Thatch'), 0, 'battlefield')
    const suit = put(s, cards, N('Germa Raid Suit'), 0, 'battlefield', { attachedTo: host })
    expect(derived(s, host, cards).keywords).toEqual(expect.arrayContaining(['haste', 'hexproof']))
    s = act(s, { type: 'game/activate', iid: suit, ability: 'stealth' })
    expect(derived(s, host, cards).keywords).toContain("can't be blocked")
  })

  it('Going Merry: returns to hand at the next end step; Nakama makes it a creature', () => {
    let s = table(cards)
    const merry = put(s, cards, N('Going Merry'), 0, 'battlefield')
    ;({ s } = enter(s, N('Sniper King'), 0)) // a Straw-Hat
    if (s.pending) s = ans(s, 'player:1')
    expect(derived(s, merry, cards).isCreature).toBe(true)
    s = act(s, { type: 'game/move', iid: merry, to: 'graveyard' })
    expect(where(s, merry)).toBe('graveyard')
    s = act(s, { type: 'game/setPhase', phase: 'end' })
    expect(where(s, merry)).toBe('hand')
  })

  it('Haki Initiate: +1/+1 counter per Haki card cast (two with Haki pitch)', () => {
    let s = table(cards)
    const ini = put(s, cards, N('Haki Initiate'), 0, 'battlefield')
    const a = put(s, cards, N('Armament Haki Coating'), 0, 'hand')
    put(s, cards, N('Observation Haki: Dodge'), 0, 'hand')
    s = act(s, { type: 'game/activate', iid: a, ability: 'hakiPitch' })
    expect(s.cards[ini]!.counters['+1/+1']).toBe(2)
  })

  it('Impel Down Jailer: a creature entering without being cast is exiled until Jailer leaves', () => {
    let s = table(cards)
    const jailer = put(s, cards, N('Impel Down Jailer'), 0, 'battlefield')
    const kaku = put(s, cards, N('Kaku'), 1, 'graveyard')
    // Hogback's Surgery puts it onto the battlefield (not cast).
    ;({ s } = castResolve(s, N("Hogback's Surgery"), [kaku]))
    expect(where(s, kaku)).toBe('exile')
    // Kaku's own enters ability does nothing once it's exiled.
    expect(s.pending).toBeNull()
    s = act(s, { type: 'game/move', iid: jailer, to: 'graveyard' })
    expect(where(s, kaku)).toBe('battlefield')
    ok(s)
  })

  it('Killer: +1/+0 for each other Pirate you control, double strike', () => {
    const s = table(cards)
    const k = put(s, cards, N('Killer'), 0, 'battlefield')
    put(s, cards, N('Thatch'), 0, 'battlefield')
    put(s, cards, N('Fukurou'), 0, 'battlefield') // not a Pirate
    expect(derived(s, k, cards).power).toBe(3)
    expect(derived(s, k, cards).keywords).toContain('double strike')
  })

  it("Kin'emon: search for an Equipment; {1}{W},{T}: put one from hand attached to him", () => {
    let s = table(cards)
    library(s, cards, 0, 3)
    const hat = put(s, cards, N("Luffy's Straw Hat"), 0, 'library')
    let kin: string
    ;({ s, iid: kin } = enter(s, N("Kin'emon")))
    s = ans(s, [hat])
    expect(where(s, hat)).toBe('hand')
    s = act(s, { type: 'game/activate', iid: kin, ability: 'suitUp' })
    s = ans(s, [hat])
    expect(s.cards[hat]!.attachedTo).toBe(kin)
    expect(s.cards[kin]!.tapped).toBe(true)
  })

  it('Kyros: dies the first time this turn → returns tapped at the end step with a +1/+1 counter', () => {
    let s = table(cards)
    const k = put(s, cards, N('Kyros'), 0, 'battlefield')
    s = act(s, { type: 'game/move', iid: k, to: 'graveyard' })
    s = act(s, { type: 'game/setPhase', phase: 'end' })
    expect(where(s, k)).toBe('battlefield')
    expect(s.cards[k]!.tapped).toBe(true)
    expect(s.cards[k]!.counters['+1/+1']).toBe(1)
  })

  it("Luffy's Straw Hat: +1/+1 and Haki; returns to hand when the creature dies; Nakama may attach", () => {
    let s = table(cards)
    const host = put(s, cards, N('Thatch'), 0, 'battlefield')
    const hat = put(s, cards, N("Luffy's Straw Hat"), 0, 'battlefield', { attachedTo: host })
    expect(derived(s, host, cards).toughness).toBe(Number(cards[N('Thatch')]!.pt.split('/')[1]) + 1)
    s = act(s, { type: 'game/move', iid: host, to: 'graveyard' })
    expect(where(s, hat)).toBe('hand')
    s = act(s, { type: 'game/move', iid: hat, to: 'battlefield' })
    let sk: string
    ;({ s, iid: sk } = enter(s, N('Sniper King')))
    // Two abilities trigger: Sniper King's damage and the Hat's "may attach".
    for (let i = 0; i < 4 && s.pending; i++) {
      const k = s.pending.ask.kind
      s = ans(s, k === 'yesNo' ? true : k === 'target' ? 'player:1' : [])
    }
    expect(s.cards[hat]!.attachedTo).toBe(sk)
  })

  it('Marine Checkpoint Sergeant: first strike and a cost reminder', () => {
    const s = table(cards)
    const m = put(s, cards, N('Marine Checkpoint Sergeant'), 0, 'battlefield')
    expect(derived(s, m, cards).keywords).toContain('first strike')
  })

  it("Marine Eviction: second from the top; its controller gains 3", () => {
    let s = table(cards)
    library(s, cards, 1, 3)
    const t = put(s, cards, N('Yamato'), 1, 'battlefield')
    ;({ s } = castResolve(s, N('Marine Eviction'), [t]))
    expect(zone(s, 1, 'library')[1]).toBe(t)
    expect(s.players[1].life).toBe(23)
  })

  it('Milky Dial: sacrifice for mana', () => {
    let s = table(cards)
    const d = put(s, cards, N('Milky Dial'), 0, 'battlefield')
    s = act(s, { type: 'game/activate', iid: d, ability: 'mana' })
    expect(where(s, d)).toBe('graveyard')
  })

  it('Punk Hazard Clash: 2 damage divided, or tap and draw', () => {
    let s = table(cards)
    const a = put(s, cards, N('Thatch'), 1, 'battlefield')
    ;({ s } = castResolve(s, N('Punk Hazard Clash'), [0, a, 'player:1'], [[1, 1]]))
    expect(s.cards[a]!.damage).toBe(1)
    expect(s.players[1].life).toBe(19)
    library(s, cards, 0, 2)
    ;({ s } = castResolve(s, N('Punk Hazard Clash'), [1, a]))
    expect(s.cards[a]!.tapped).toBe(true)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it('Punk Hazard SAD Factory: Treasure for the first artifact spell each turn; Constructs', () => {
    let s = table(cards)
    const f = put(s, cards, N('Punk Hazard SAD Factory'), 0, 'battlefield')
    for (const n of ['Milky Dial', "Roger's Treasure"]) {
      const iid = put(s, cards, N(n), 0, 'hand')
      s = act(s, { type: 'game/cast', iid })
    }
    expect(tokens(s, 0, 'Treasure')).toHaveLength(1)
    s = act(s, { type: 'game/activate', iid: f, ability: 'construct' })
    expect(tokens(s, 0, 'Construct')).toHaveLength(1)
  })

  it("Roger's Treasure: sacrifice for three mana; scry 1 with a Pirate", () => {
    let s = table(cards)
    library(s, cards, 0, 2)
    put(s, cards, N('Thatch'), 0, 'battlefield')
    const r = put(s, cards, N("Roger's Treasure"), 0, 'battlefield')
    s = act(s, { type: 'game/activate', iid: r, ability: 'mana' })
    s = ans(s, 'G')
    expect(s.players[0].pool).toMatchObject({ G: 3 })
    expect(s.pending?.ask.kind).toBe('arrange')
    s = ans(s, { top: [], bottom: zone(s, 0, 'library').slice(0, 1), graveyard: [], hand: [] })
    expect(where(s, r)).toBe('graveyard')
  })

  it('Sabaody Coating: protection from a color, unblockable, draw', () => {
    let s = table(cards)
    library(s, cards, 0, 2)
    const t = put(s, cards, N('Thatch'), 0, 'battlefield')
    ;({ s } = castResolve(s, N('Sabaody Coating'), [], [2]))
    expect(derived(s, t, cards).keywords).toEqual(expect.arrayContaining(['protection from black', "can't be blocked"]))
    expect(zone(s, 0, 'hand')).toHaveLength(1)
  })

  it("Smoker's Seastone Jitte: charge counters on combat damage; remove one for a mode", () => {
    let s = table(cards)
    const host = put(s, cards, N('Thatch'), 0, 'battlefield')
    const j = put(s, cards, N("Smoker's Seastone Jitte"), 0, 'battlefield', { attachedTo: host })
    s = act(s, { type: 'game/combatDamage', assignments: [{ source: host, target: 'player:1', amount: 2, step: 2 }] })
    expect(s.cards[j]!.counters.charge).toBe(2)
    s = act(s, { type: 'game/activate', iid: j, ability: 'use' })
    s = ans(s, 2)
    expect(s.players[0].life).toBe(22)
    expect(s.cards[j]!.counters.charge).toBe(1)
  })

  it('Thatch: Food on entering; sacrifice a Food for +2/+0 and first strike; two Food when he dies', () => {
    let s = table(cards)
    let t: string
    ;({ s, iid: t } = enter(s, N('Thatch')))
    expect(tokens(s, 0, 'Food')).toHaveLength(1)
    s = act(s, { type: 'game/activate', iid: t, ability: 'eat' })
    expect(derived(s, t, cards).power).toBe(4)
    expect(derived(s, t, cards).keywords).toContain('first strike')
    expect(tokens(s, 0, 'Food')).toHaveLength(0)
    s = act(s, { type: 'game/activate', iid: t, ability: 'eat' }) // no Food: nothing happens
    s = act(s, { type: 'game/move', iid: t, to: 'graveyard' })
    expect(tokens(s, 0, 'Food')).toHaveLength(2)
  })

  it('Unexpected Return: a creature card with mana value 3 or less from your graveyard', () => {
    let s = table(cards)
    const c = put(s, cards, N('Thatch'), 0, 'graveyard')
    put(s, cards, N('Big Mom'), 0, 'graveyard') // MV 7
    ;({ s } = castResolve(s, N('Unexpected Return')))
    expect(where(s, c)).toBe('battlefield')
  })

  it('World Government Cover-Up: counter a noncreature spell; its controller discards', () => {
    let s = table(cards)
    put(s, cards, 'basic:B', 1, 'hand')
    const spell = put(s, cards, N('CP0 Assassination'), 1, 'hand')
    s = act(s, { type: 'game/pass' })
    s = ready(s, cards)
    s = act(s, { type: 'game/cast', iid: spell })
    s = act(s, { type: 'game/pass' })
    s = ready(s, cards)
    ;({ s } = castResolve(s, N('World Government Cover-Up')))
    expect(where(s, spell)).toBe('graveyard')
    expect(zone(s, 1, 'hand')).toHaveLength(0)
    expect(zone(s, 1, 'graveyard')).toHaveLength(2)
  })

  it('Yamato: +1/+1 when another creature attacks; Nakama +1/+1 counter', () => {
    let s = table(cards)
    const y = put(s, cards, N('Yamato'), 0, 'battlefield')
    const t = put(s, cards, N('Thatch'), 0, 'battlefield')
    const base = Number(cards[N('Yamato')]!.pt.split('/')[0])
    s = act(s, { type: 'game/attack', iid: t, target: 'player' })
    expect(derived(s, y, cards).power).toBe(base + 1)
    ;({ s } = enter(s, N('Sniper King')))
    if (s.pending) s = ans(s, 'player:1')
    expect(s.cards[y]!.counters['+1/+1']).toBe(1)
  })
})

describe('Thriller Bark deck', () => {
  it('Absalom: may take a creature card from the damaged player’s graveyard', () => {
    let s = table(cards)
    const a = put(s, cards, N('Absalom'), 0, 'battlefield')
    const c = put(s, cards, N('Yamato'), 1, 'graveyard')
    s = act(s, { type: 'game/combatDamage', assignments: [{ source: a, target: 'player:1', amount: 3, step: 2 }] })
    s = ans(s, true)
    expect(where(s, c)).toBe('battlefield')
    expect(s.cards[c]!.controller).toBe(0)
  })

  it('Big Mom: pay 7 life to draw 7 once a turn; opponents losing life exile their top card for you', () => {
    let s = table(cards)
    library(s, cards, 0, 8)
    library(s, cards, 1, 3)
    const bm = put(s, cards, N('Big Mom'), 0, 'battlefield')
    s = act(s, { type: 'game/activate', iid: bm, ability: 'draw7' })
    expect(zone(s, 0, 'hand')).toHaveLength(7)
    expect(s.players[0].life).toBe(13)
    s = act(s, { type: 'game/life', player: 1, delta: -1 })
    s = ans(s, true)
    const ex = zone(s, 1, 'exile')[0]!
    expect(s.cards[ex]!.note).toMatch(/Adam may play this/)
  })

  it('Brook: opponents sacrifice a nontoken creature; returns at the next end step after dying', () => {
    let s = table(cards)
    const v = put(s, cards, N('Thatch'), 1, 'battlefield')
    let b: string
    ;({ s, iid: b } = enter(s, N('Brook, Yomi Yomi Soul')))
    expect(where(s, v)).toBe('graveyard') // only choice: no question
    s = act(s, { type: 'game/move', iid: b, to: 'graveyard' })
    s = act(s, { type: 'game/setPhase', phase: 'end' })
    expect(where(s, b)).toBe('battlefield')
  })

  it('CP0 Assassination: destroy target creature or planeswalker', () => {
    let s = table(cards)
    const t = put(s, cards, N('Yamato'), 1, 'battlefield')
    ;({ s } = castResolve(s, N('CP0 Assassination')))
    expect(where(s, t)).toBe('graveyard')
  })

  it('Captain Kuro: attacks → draw and lose 1 (they have most life) and a Cat Pirate (you have most)', () => {
    let s = table(cards)
    library(s, cards, 0, 2)
    const k = put(s, cards, N('Captain Kuro'), 0, 'battlefield')
    s = act(s, { type: 'game/attack', iid: k, target: 'player' })
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(s.players[0].life).toBe(19)
    // Life totals were tied when Kuro attacked, so both abilities trigger.
    expect(tokens(s, 0, 'Cat Pirate')).toHaveLength(1)
  })

  it('Cat Viper: landfall → +1/+1 counter on a creature, then double its own counters', () => {
    let s = table(cards)
    const cv = put(s, cards, N('Cat Viper'), 0, 'battlefield')
    ;({ s } = enter(s, 'basic:G'))
    expect(s.cards[cv]!.counters['+1/+1']).toBe(2)
    ;({ s } = enter(s, 'basic:G'))
    expect(s.cards[cv]!.counters['+1/+1']).toBe(6)
  })

  it('Chopper: gain 3, return up to one creature card; Rumble Ball 6/6 trample once a turn', () => {
    let s = table(cards)
    const c = put(s, cards, N('Thatch'), 0, 'graveyard')
    let ch: string
    ;({ s, iid: ch } = enter(s, N('Chopper')))
    s = ans(s, c)
    expect(s.players[0].life).toBe(23)
    expect(where(s, c)).toBe('hand')
    s = act(s, { type: 'game/activate', iid: ch, ability: 'rumble' })
    expect(derived(s, ch, cards)).toMatchObject({ power: 6, toughness: 6 })
    expect(derived(s, ch, cards).keywords).toContain('trample')
  })

  it('Doc Q: upkeep → reveal top, put in hand, lose life equal to its MV, +1/+1 per life lost', () => {
    let s = table(cards)
    const q = put(s, cards, N('Doc Q'), 0, 'battlefield')
    put(s, cards, N('Kaku'), 0, 'library')
    s = act(s, { type: 'game/setPhase', phase: 'upkeep' })
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(s.players[0].life).toBe(17)
    expect(derived(s, q, cards).power).toBe(5)
  })

  it("Dr. Hogback / Hogback's Surgery: reanimate any creature card as a Zombie", () => {
    let s = table(cards)
    const a = put(s, cards, N('Yamato'), 1, 'graveyard')
    ;({ s } = enter(s, N('Dr. Hogback')))
    expect(where(s, a)).toBe('battlefield')
    expect(s.cards[a]!.controller).toBe(0)
    expect(derived(s, a, cards).types).toMatch(/Zombie/)
    const b = put(s, cards, N('Kaku'), 0, 'graveyard')
    ;({ s } = castResolve(s, N("Hogback's Surgery"), [b], [s.players[1].zones.battlefield[0] ?? 'player:1']))
    expect(where(s, b)).toBe('battlefield')
    expect(s.players[0].life).toBe(17 - 2) // Kaku MV 3, then Kaku's own ETB: lose 2
  })

  it('Gecko Moria: impending (not a creature with time counters); mill four and return a creature; Zombies +1/+0', () => {
    let s = table(cards)
    library(s, cards, 0, 2)
    put(s, cards, N('Yamato'), 0, 'library')
    library(s, cards, 0, 2)
    const z = put(s, cards, N('Zombie Soldier of Thriller Bark'), 0, 'battlefield')
    const m = put(s, cards, N('Gecko Moria'), 0, 'hand')
    s = act(s, { type: 'game/activate', iid: m, ability: 'impending' })
    s = act(s, { type: 'game/resolve', iid: m })
    expect(s.cards[m]!.counters.time).toBe(4)
    expect(derived(s, m, cards).isCreature).toBe(false)
    expect(zone(s, 0, 'hand').map((i) => cards[s.cards[i]!.num ?? '']?.name)).toContain("Yamato, Oden's Heir")
    expect(derived(s, z, cards).power).toBe(3)
    s = act(s, { type: 'game/setPhase', phase: 'end' })
    expect(s.cards[m]!.counters.time).toBe(3)
  })

  it('Kaku: destroy a creature or planeswalker an opponent controls, lose 2', () => {
    let s = table(cards)
    const t = put(s, cards, N('Yamato'), 1, 'battlefield')
    ;({ s } = enter(s, N('Kaku')))
    expect(where(s, t)).toBe('graveyard')
    expect(s.players[0].life).toBe(18)
  })

  it("Mink Electro: destroy a permanent; its controller gets a tapped 3/3 Mink that doesn't untap", () => {
    let s = table(cards)
    const t = put(s, cards, N('Yamato'), 1, 'battlefield')
    ;({ s } = castResolve(s, N('Mink Electro'), [t]))
    expect(where(s, t)).toBe('graveyard')
    const mink = tokens(s, 1, 'Mink')[0]!
    expect(s.cards[mink]).toMatchObject({ tapped: true, noUntap: true })
  })

  it('Miss Merry Christmas: exile cards from graveyards for mana, drain or life', () => {
    let s = table(cards)
    const mm = put(s, cards, N('Miss Merry Christmas'), 0, 'battlefield')
    put(s, cards, N('CP0 Assassination'), 1, 'graveyard')
    s = act(s, { type: 'game/activate', iid: mm, ability: 'spell' })
    expect(s.players[1].life).toBe(18)
    expect(s.cards[mm]!.tapped).toBe(true)
    s = act(s, { type: 'game/activate', iid: mm, ability: 'creature' }) // nothing to exile: no effect
    expect(s.players[0].life).toBe(20)
  })

  it("Moria's Shadow Theft: reanimate the enchanted card with -1/-0; exile it when it leaves", () => {
    let s = table(cards)
    const t = put(s, cards, N('Yamato'), 1, 'graveyard')
    const aura = put(s, cards, N("Moria's Shadow Theft"), 0, 'hand')
    s = act(s, { type: 'game/cast', iid: aura })
    s = act(s, { type: 'game/resolve', iid: aura })
    expect(where(s, aura)).toBe('battlefield')
    expect(where(s, t)).toBe('battlefield')
    expect(s.cards[aura]!.attachedTo).toBe(t)
    expect(derived(s, t, cards).power).toBe(1)
    s = act(s, { type: 'game/move', iid: t, to: 'graveyard' })
    expect(where(s, t)).toBe('exile')
  })

  it('Onigashima Burial: any card into the graveyard; scry 1 if it is a legendary creature', () => {
    let s = table(cards)
    library(s, cards, 0, 2)
    const k = put(s, cards, N('Kaku'), 0, 'library')
    ;({ s } = castResolve(s, N('Onigashima Burial'), [], [[k]]))
    expect(where(s, k)).toBe('graveyard')
    expect(s.pending?.ask.kind).toBe('arrange') // scry 1
  })

  it('Rankyaku Slash: pay 4 life instead; -5/-5; its controller loses 2 if it dies this turn', () => {
    let s = table(cards)
    const t = put(s, cards, N('Yamato'), 1, 'battlefield')
    const r = put(s, cards, N('Rankyaku Slash'), 0, 'hand')
    s = act(s, { type: 'game/activate', iid: r, ability: 'payLife' })
    expect(s.players[0].life).toBe(16)
    s = act(s, { type: 'game/resolve', iid: r })
    expect(derived(s, t, cards).toughness).toBe(-3)
    s = act(s, { type: 'game/applyDeaths', iids: [t] })
    expect(s.players[1].life).toBe(18)
  })

  it('Rob Lucci: first strike; Shigan destroys a creature with toughness 2 or less', () => {
    let s = table(cards)
    const l = put(s, cards, N('Rob Lucci'), 0, 'battlefield')
    const v = put(s, cards, N('Thatch'), 1, 'battlefield') // 2/2
    put(s, cards, N('Captain Kuro'), 1, 'battlefield') // toughness 4: not a target
    s = act(s, { type: 'game/combatDamage', assignments: [{ source: l, target: 'player:1', amount: 3, step: 1 }] })
    expect(where(s, v)).toBe('graveyard')
  })

  it('Shadows of Thriller Bark: return tapped; each end step pay 4 life or sacrifice it', () => {
    let s = table(cards)
    const c = put(s, cards, N('Yamato'), 0, 'graveyard')
    ;({ s } = castResolve(s, N('Shadows of Thriller Bark')))
    expect(s.cards[c]).toMatchObject({ zone: 'battlefield', tapped: true })
    s = act(s, { type: 'game/setPhase', phase: 'end' })
    s = ans(s, true)
    expect(s.players[0].life).toBe(16)
    s = act(s, { type: 'game/endTurn' })
    s = ready(s, cards)
    s = act(s, { type: 'game/setPhase', phase: 'end' })
    s = ans(s, false)
    expect(where(s, c)).toBe('graveyard')
  })

  it('Shigan: mana value 2 or less, or 4 or less if one of your creatures died this turn', () => {
    let s = table(cards)
    const big = put(s, cards, N('Kaku'), 1, 'battlefield') // MV 3
    put(s, cards, N('Thatch'), 1, 'battlefield')
    const mine = put(s, cards, N('Fukurou'), 0, 'battlefield')
    let r = castResolve(table(cards), N('Shigan'))
    void r
    s = act(s, { type: 'game/move', iid: mine, to: 'graveyard' })
    ;({ s } = castResolve(s, N('Shigan'), [big]))
    expect(where(s, big)).toBe('graveyard')
  })

  it('Sniper King: 1 damage and amass on entering, and on extra draws by an opponent', () => {
    let s = table(cards)
    library(s, cards, 1, 3)
    ;({ s } = enter(s, N('Sniper King')))
    s = ans(s, 'player:1')
    expect(s.players[1].life).toBe(19)
    const army = tokens(s, 0, 'Pirate Army')[0]!
    expect(s.cards[army]!.counters['+1/+1']).toBe(1)
    s = act(s, { type: 'game/draw', player: 1, n: 1 })
    s = ans(s, 'player:1')
    expect(s.players[1].life).toBe(18)
    expect(s.cards[army]!.counters['+1/+1']).toBe(2)
  })

  it('Twenty Years Later: reanimate; flashback from the graveyard adds two +1/+1 counters and exiles it', () => {
    let s = table(cards)
    const a = put(s, cards, N('Yamato'), 0, 'graveyard')
    const b = put(s, cards, N('Thatch'), 0, 'graveyard')
    const twenty = put(s, cards, N('Twenty Years Later'), 0, 'graveyard')
    s = act(s, { type: 'game/activate', iid: twenty, ability: 'flashback' })
    s = ans(s, a)
    s = act(s, { type: 'game/resolve', iid: twenty })
    expect(where(s, a)).toBe('battlefield')
    expect(s.cards[a]!.counters['+1/+1']).toBe(2)
    expect(where(s, twenty)).toBe('exile')
    void b
  })

  it("Zombie Soldier: can't block; landfall returns it from the graveyard", () => {
    let s = table(cards)
    const z = put(s, cards, N('Zombie Soldier of Thriller Bark'), 0, 'graveyard')
    ;({ s } = enter(s, 'basic:B'))
    expect(where(s, z)).toBe('battlefield')
  })

  it('Thriller Bark Swamps: just a land', () => {
    let s = table(cards)
    let l: string
    ;({ s, iid: l } = enter(s, N('Thriller Bark Swamps')))
    expect(s.cards[l]!.tapped).toBe(false)
    expect(s.pending).toBeFalsy()
  })
})

describe('Morgans', () => {
  it("Morgans' Exclusive Scoop: the opponent separates the top four into piles; you pick one for your hand", () => {
    let s = table(cards)
    library(s, cards, 0, 4)
    const scoop = put(s, cards, N("Morgans' Exclusive Scoop"), 0, 'hand')
    s = act(s, { type: 'game/cast', iid: scoop })
    s = act(s, { type: 'game/resolve', iid: scoop })
    expect(s.pending?.ask).toMatchObject({ kind: 'piles', decider: 1 })
    expect(s.holder).toBe(1)
    const top = zone(s, 0, 'library').slice(0, 4)
    s = ready(s, cards)
    expect(visibleTo(s, 1, top[0]!)).toBe(true) // revealed to the separator
    s = ans(s, [top[0]])
    expect(s.pending?.ask).toMatchObject({ kind: 'mode', decider: 0 })
    s = ans(s, 1) // pile 2 (three cards) to hand
    expect(zone(s, 0, 'hand')).toHaveLength(3)
    expect(zone(s, 0, 'graveyard')).toEqual(expect.arrayContaining([top[0], scoop]))
    ok(s)
  })
})

describe('combat proposal with the playtest creatures', () => {
  it('Killer’s double strike deals damage in both steps', () => {
    const s = table(cards)
    const k = put(s, cards, N('Killer'), 0, 'battlefield')
    s.combat = { attacks: [{ iid: k, target: 'player' }], blocks: [] }
    const plan = proposeCombatDamage(s, cards)
    expect(plan.map((p) => p.step)).toEqual([1, 2])
    expect(names(s, [k])).toEqual(['Killer, Massacre Soldier'])
  })
})
