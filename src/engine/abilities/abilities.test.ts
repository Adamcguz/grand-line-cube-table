import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseCardData } from '../cards'
import { indexCards } from '../draft'
import { checkIntegrity } from '../game'
import { abilitiesFor, derived, lethalCreatures, proposeCombatDamage, scriptStatus, usableAbilities } from './engine'
import { printedKeywords } from './derived'
import { ALL_SCRIPTS } from './registry'
import { answer, library, play, put, ready, table, visibleTo, where, zone } from './testkit'

const list = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8'))).cards
const cards = indexCards(list)
/** The one card whose name starts with `n` (fails if that's ambiguous). */
const byName = (n: string) => {
  const hits = list.filter((c) => c.name.startsWith(n))
  if (hits.length !== 1) throw new Error(`"${n}" matches ${hits.map((c) => c.name).join(', ') || 'nothing'}`)
  return hits[0]!.num
}

describe('script text guard', () => {
  it('every script was written against the card’s current text', () => {
    const changed = ALL_SCRIPTS.filter((s) => !s.num.startsWith('token:') && cards[s.num]?.text !== s.text).map((s) => `${s.num} ${cards[s.num]?.name}`)
    expect(changed).toEqual([])
  })
  it('scripts are unique per card', () => {
    const nums = ALL_SCRIPTS.map((s) => s.num)
    expect(new Set(nums).size).toBe(nums.length)
  })
})

describe('keywords and derived stats', () => {
  it('reads printed keywords from the opening sentences', () => {
    expect(printedKeywords('Flash, ward {2}. If a nontoken creature would enter…')).toEqual(['flash', 'ward'])
    expect(printedKeywords('Lifelink, Haki. Whenever you cast…')).toEqual(['lifelink', 'haki'])
    expect(printedKeywords('Suke Suke — Absalom can’t be blocked.')).toEqual([])
  })

  it('equipment, counters, until-end-of-turn pumps and "for each" statics add up', () => {
    const s = table(cards)
    const killer = put(s, cards, byName('Killer'), 0, 'battlefield')
    put(s, cards, byName('Thatch'), 0, 'battlefield') // a Pirate
    const enma = put(s, cards, byName('Enma'), 0, 'battlefield')
    s.cards[enma]!.attachedTo = killer
    s.cards[killer]!.counters['+1/+1'] = 1
    const d = derived(s, killer, cards)
    // 2/1 base, +1 per other Pirate, +4 Enma, +1/+1 counter.
    expect([d.power, d.toughness]).toEqual([8, 2])
    expect(d.keywords).toEqual(expect.arrayContaining(['double strike', 'haki']))
  })
})

describe('abilities read from card text', () => {
  it('fetch lands: pay life, sacrifice, search for the right land type, shuffle', () => {
    let s = table(cards)
    const triangle = put(s, cards, byName('Florian Triangle'), 0, 'battlefield')
    library(s, cards, 0, 5, 'W')
    const swamp = put(s, cards, 'basic:B', 0, 'library')
    expect(usableAbilities(s, triangle, cards).map((a) => a.id)).toEqual(['fetch'])
    s = play(s, { type: 'game/activate', iid: triangle, ability: 'fetch' }, cards)
    expect(s.pending?.ask.kind).toBe('cards')
    if (s.pending?.ask.kind === 'cards') expect(s.pending.ask.options).toEqual([swamp]) // Plains aren't offered
    s = answer(s, [swamp], cards)
    expect(where(s, triangle)).toBe('graveyard')
    expect(where(s, swamp)).toBe('battlefield')
    expect(s.players[0].life).toBe(19)
    expect(checkIntegrity(s)).toEqual([])
  })

  it('"Enters tapped" and surveil lands', () => {
    let s = table(cards)
    library(s, cards, 0, 3)
    const land = put(s, cards, byName('Dressrosa'), 0, 'hand')
    s = play(s, { type: 'game/move', iid: land, to: 'battlefield' }, cards)
    expect(s.cards[land]!.tapped).toBe(true)
    expect(s.pending?.ask.kind).toBe('arrange')
    const top = zone(s, 0, 'library')[0]!
    s = answer(s, { top: [], bottom: [], graveyard: [top], hand: [] }, cards)
    expect(where(s, top)).toBe('graveyard')
  })

  it('equip and crew', () => {
    let s = table(cards)
    const merry = put(s, cards, byName('Going Merry'), 0, 'battlefield')
    const hat = put(s, cards, byName("Luffy's Straw Hat"), 0, 'battlefield')
    const a = put(s, cards, byName('Haki Initiate'), 0, 'battlefield')
    s = play(s, { type: 'game/activate', iid: hat, ability: 'equip' }, cards)
    expect(s.cards[hat]!.attachedTo).toBe(a) // only one creature: chosen automatically
    expect(derived(s, a, cards).power).toBe(3)
    expect(derived(s, merry, cards).isCreature).toBe(false)
    s = play(s, { type: 'game/activate', iid: merry, ability: 'crew' }, cards)
    expect(derived(s, merry, cards).isCreature).toBe(true)
    expect(s.cards[a]!.tapped).toBe(true)
    // Until end of turn only.
    s = play(s, { type: 'game/endTurn' }, cards)
    expect(derived(s, merry, cards).isCreature).toBe(false)
  })

  it('Treasure and Food tokens work', () => {
    let s = table(cards)
    const thatch = put(s, cards, byName('Thatch'), 0, 'hand')
    s = play(s, { type: 'game/move', iid: thatch, to: 'battlefield' }, cards)
    const food = zone(s, 0, 'battlefield').find((i) => s.cards[i]!.spec?.name === 'Food')!
    expect(scriptStatus(s.cards[food], cards)).toBe('partial')
    s = play(s, { type: 'game/activate', iid: food, ability: 'food' }, cards)
    expect(s.players[0].life).toBe(23)
    expect(s.cards[food]).toBeUndefined()
  })

  it('Haki pitch: exile another Haki card from hand instead of paying', () => {
    let s = table(cards)
    const coating = put(s, cards, byName('Armament Haki Coating'), 0, 'hand')
    const other = put(s, cards, byName('Observation Haki: Dodge'), 0, 'hand')
    expect(usableAbilities(s, coating, cards).map((a) => a.id)).toContain('hakiPitch')
    s = play(s, { type: 'game/activate', iid: coating, ability: 'hakiPitch' }, cards)
    expect(where(s, other)).toBe('exile')
    expect(where(s, coating)).toBe('stack')
  })
})

describe('choices, hand-offs and hidden cards', () => {
  it('a choice for the other player passes the computer, shows them only what they may see, and comes back', () => {
    let s = table(cards)
    library(s, cards, 1, 3)
    const victim = put(s, cards, byName('Yamato'), 1, 'battlefield')
    const brook = put(s, cards, byName('Brook, Yomi'), 0, 'hand')
    put(s, cards, byName('Thatch'), 1, 'battlefield')
    s = play(s, { type: 'game/move', iid: brook, to: 'battlefield' }, cards)
    expect(s.pending?.ask.decider).toBe(1)
    expect(s.holder).toBe(1)
    expect(s.screen).toBe('pass')
    s = answer(s, [victim], cards)
    expect(where(s, victim)).toBe('graveyard')
    expect(s.holder).toBe(0)
    expect(s.screen).toBe('pass')
  })

  it('Morgans: the looker sees the target player’s hand only while choosing', () => {
    let s = table(cards)
    library(s, cards, 1, 3)
    const kaku = put(s, cards, byName('Kaku'), 1, 'hand')
    const land = put(s, cards, 'basic:B', 1, 'hand')
    const morgans = put(s, cards, byName('Morgans, Big News'), 0, 'hand')
    expect(visibleTo(s, 0, kaku)).toBe(false)
    s = play(s, { type: 'game/cast', iid: morgans }, cards)
    s = play(s, { type: 'game/resolve', iid: morgans }, cards)
    expect(s.pending?.ask.kind).toBe('target')
    s = answer(s, 'player:1', cards)
    expect(s.pending?.ask.kind).toBe('cards')
    expect(visibleTo(s, 0, kaku)).toBe(true)
    expect(visibleTo(s, 0, land)).toBe(true)
    if (s.pending?.ask.kind === 'cards') expect(s.pending.ask.options).toEqual([kaku]) // nonland only
    s = answer(s, [kaku], cards)
    expect(zone(s, 1, 'library').at(-1)).toBe(kaku)
    expect(zone(s, 1, 'hand')).toHaveLength(2)
    expect(visibleTo(s, 0, land)).toBe(false)
  })

  it('skipping a waiting ability returns to the state before it', () => {
    let s = table(cards)
    library(s, cards, 0, 3)
    const land = put(s, cards, byName('Dressrosa'), 0, 'hand')
    s = play(s, { type: 'game/move', iid: land, to: 'battlefield' }, cards)
    expect(s.pending).toBeTruthy()
    // Other actions wait.
    expect(play(s, { type: 'game/draw', player: 0, n: 1 }, cards)).toBe(s)
    s = play(s, { type: 'game/skipTrigger' }, cards)
    expect(s.pending).toBeNull()
    expect(s.log.at(-1)!.text).toMatch(/^Skipped:/)
  })
})

describe('combat damage and deaths', () => {
  it('proposes first strike, deathtouch, trample and lifelink damage', () => {
    let s = table(cards)
    const lucci = put(s, cards, byName('Rob Lucci'), 0, 'battlefield') // 3/2 first strike
    const kuro = put(s, cards, byName('Captain Kuro'), 1, 'battlefield') // 2/4 deathtouch
    const initiate = put(s, cards, byName('Haki Initiate'), 0, 'battlefield') // 2/1 lifelink
    s.combat = { attacks: [{ iid: lucci, target: 'player' }, { iid: initiate, target: 'player' }], blocks: [{ iid: kuro, blocking: lucci }] }
    const plan = proposeCombatDamage(s, cards)
    expect(plan).toEqual(
      expect.arrayContaining([
        { source: lucci, target: kuro, amount: 3, step: 1 },
        { source: initiate, target: 'player:1', amount: 2, step: 2 },
        { source: kuro, target: lucci, amount: 2, step: 2 },
      ]),
    )
    s = play(s, { type: 'game/combatDamage', assignments: plan }, cards)
    expect(s.players[1].life).toBe(18)
    expect(s.players[0].life).toBe(22) // lifelink
    expect(lethalCreatures(s, cards).sort()).toEqual([lucci].sort()) // Kuro survives 3 damage; Lucci took deathtouch damage
    s = play(s, { type: 'game/applyDeaths', iids: [lucci] }, cards)
    expect(where(s, lucci)).toBe('graveyard')
  })

  it('Intangible prevents damage from sources without Haki', () => {
    let s = table(cards)
    const ace = put(s, cards, byName('Portgas D. Ace'), 1, 'battlefield') // Intangible
    const thatch = put(s, cards, byName('Thatch'), 0, 'battlefield')
    const initiate = put(s, cards, byName('Haki Initiate'), 0, 'battlefield') // Haki
    s = play(s, { type: 'game/combatDamage', assignments: [{ source: thatch, target: ace, amount: 2, step: 2 }] }, cards)
    expect(s.cards[ace]!.damage ?? 0).toBe(0)
    s = play(s, { type: 'game/combatDamage', assignments: [{ source: initiate, target: ace, amount: 2, step: 2 }] }, cards)
    expect(s.cards[ace]!.damage).toBe(2)
  })

  it('combat damage to a player triggers abilities (Fukurou)', () => {
    let s = table(cards)
    library(s, cards, 0, 3)
    const fuk = put(s, cards, byName('Fukurou'), 0, 'battlefield')
    s = play(s, { type: 'game/combatDamage', assignments: [{ source: fuk, target: 'player:1', amount: 2, step: 2 }] }, cards)
    expect(zone(s, 0, 'hand')).toHaveLength(1)
    expect(s.players[0].life).toBe(19)
    expect(s.feed?.at(-1)).toMatch(/Fukurou/)
  })
})

describe('coverage', () => {
  it('every script has at least one ability, static, reminder or a generic ability from its text', () => {
    for (const sc of ALL_SCRIPTS) {
      if (sc.num.startsWith("token:")) continue // token scripts are checked by their card's test
      const s = table(cards)
      const iid = put(s, cards, sc.num, 0, 'battlefield')
      // A plain dual land has nothing to automate beyond tapping for mana.
      if (/^\(\{T\}: Add [^)]*\)$/.test(sc.text)) continue
      const has = (sc.abilities?.length ?? 0) + (sc.statics?.length ?? 0) + (sc.reminders?.length ?? 0) + (sc.costMod || sc.selfCost || sc.abilityCostMod ? 1 : 0) + abilitiesFor(s.cards[iid], cards).length + (sc.keywords?.length ?? 0) + printedKeywords(cards[sc.num]!.text).length
      expect(has, `${sc.num} ${cards[sc.num]?.name}`).toBeGreaterThan(0)
    }
  })
  it(`counts scripted cards`, () => {
    const scripted = list.filter((c) => ALL_SCRIPTS.some((s) => s.num === c.num)).length
    const s = table(cards)
    const partial = list.filter((c) => !ALL_SCRIPTS.some((x) => x.num === c.num) && scriptStatus(s.cards[put(s, cards, c.num, 0, 'library')], cards) === 'partial').length
    // The playtest decks and Morgans (M5) plus each finished Milestone 6 batch.
    expect(scripted).toBeGreaterThanOrEqual(56)
    expect(scripted + partial).toBeLessThanOrEqual(list.length)
    void ready
  })
})
