// Green cards (Milestone 6, batch 5). `text` is the card's text when the script was written.

import type { Color } from '../../mana'
import type { GameEvent, P } from '../../game'
import { act, attacksSelf, blockedSelf, blocksSelf, bothPlayers, combatDamagePlayerSelf, dies, entersSelf, etb, landfall, loyalty, makeMana, manaOf, mv, nakama, spell, tapAbility, tgt, tgtIn, trig, yourUpkeep } from '../dsl'
import type { Ctx, ReadCtx, Script } from '../types'
import { cardType, graveyardTypes, isCreatureCard, isInstantOrSorcery, lookTopPick, pickTargets, pname, tok } from './common'

const artOrEnch = (x: ReadCtx) => x.battlefield().filter((i) => cardType(x, i, 'Artifact') || cardType(x, i, 'Enchantment'))
const notMine = (x: ReadCtx) => x.creatures().filter((i) => x.inst(i)?.controller !== x.me)
const creatureOrPwNotMine = (x: ReadCtx) => x.battlefield().filter((i) => x.inst(i)?.controller !== x.me && (x.derived(i).isCreature || cardType(x, i, 'Planeswalker')))
const isBasic = (x: ReadCtx, i: string) => !!x.inst(i)?.basic || /\bBasic\b/.test(x.card(i)?.type ?? '')
const isGreen = (x: ReadCtx, i: string) => (x.card(i)?.color ?? x.inst(i)?.spec?.color ?? '').includes('G')
const lands = (x: ReadCtx, p: P) => x.battlefield(p).filter((i) => x.is(i, 'Land'))
const sacrificeAs = (x: Ctx, prompt: string, ok: (i: string) => boolean) => {
  const [c] = x.choose(prompt, x.battlefield(x.me).filter(ok))
  if (!c) {
    x.log(`${prompt}: nothing to sacrifice — check the cost`)
    return null
  }
  x.sacrifice(c)
  return c
}
const searchToBattlefield = (x: Ctx, prompt: string, ok: (i: string) => boolean, tapped = false) => x.search(x.me, prompt, ok, { to: 'battlefield', tapped })
/** "Whenever a land you control is put into a graveyard" */
const landToGraveyard = (e: GameEvent, x: ReadCtx) => e.type === 'leaves' && e.to === 'graveyard' && e.lki.controller === x.me && (!!e.lki.basic || /\bLand\b/.test(x.cards[e.lki.num ?? '']?.type ?? ''))
const auraHost = (x: ReadCtx) => x.attachedTo(x.self)
const auraTarget = (x: Ctx) => String(x.inst(x.self)?.memo?.targets ?? '').split(',')[0] ?? ''
const TREANT = tok('Treant', 'Creature — Treant', '5/3', 'When this creature dies, return target land card from your graveyard to the battlefield tapped.', 'G')
const returnLand = (x: Ctx, tapped: boolean) => {
  const t = x.target('Return target land card from your graveyard to the battlefield', x.zone(x.me, 'graveyard').filter((i) => x.is(i, 'Land')))
  if (t) x.returnCard(t, 'battlefield', { controller: x.me, tapped })
}

export const greenScripts: Script[] = [
  {
    num: '296', // Adam Tree Seed
    text: "Enchant land. Whenever enchanted land is tapped for mana, its controller adds an additional {G}.",
    reminders: ['Whenever enchanted land is tapped for mana, its controller adds an additional {G}'],
    abilities: [
      spell('Enchant land', () => {}, (x) => void x.target('Enchant target land', x.battlefield().filter((i) => x.is(i, 'Land')))),
      etb('Attach to the land', (x) => {
        const t = auraTarget(x)
        if (t && x.inst(t)?.zone === 'battlefield') x.attach(x.self, t)
      }),
    ],
  },
  {
    num: '297', // Ambush Beast
    text: "Create a 3/3 green Beast creature token with reach. It fights up to one target creature you don't control.",
    abilities: [
      spell('A 3/3 reach Beast that fights up to one creature', (x) => {
        const [beast] = x.token(x.me, tok('Beast', 'Creature — Beast', '3/3', 'Reach', 'G'))
        const t = tgt(x)
        if (beast && t) x.fight(beast, t)
      }, (x) => void x.target("Up to one target creature you don't control", notMine(x), { optional: true })),
    ],
  },
  {
    num: '298', // Aramaki, Ushi Bison Rider
    text: "Trample. When Aramaki enters, destroy target artifact or enchantment.",
    abilities: [
      etb('Destroy target artifact or enchantment', (x) => {
        const t = x.target('Destroy target artifact or enchantment', artOrEnch(x))
        if (t) x.destroy(t)
      }),
    ],
  },
  {
    num: '299', // Armament Haki Brawl
    text: "Haki pitch. Target creature you control gets +1/+1 and gains Haki until end of turn. Then it fights target creature you don't control.",
    abilities: [
      spell('+1/+1 and Haki, then fight', (x) => {
        const [mine, theirs] = [tgt(x, 0), tgt(x, 1)]
        if (!mine) return
        x.pump(mine, 1, 1, ['haki'])
        if (theirs) x.fight(mine, theirs)
      }, (x) => {
        x.target('Target creature you control', x.creatures(x.me))
        x.target("Target creature you don't control", notMine(x))
      }),
    ],
  },
  {
    num: '300', // Baku Baku Feast
    text: "Destroy target artifact or enchantment. Create a Food token.",
    abilities: [
      spell('Destroy an artifact or enchantment; create a Food', (x) => {
        const t = tgt(x)
        if (t) x.destroy(t)
        x.food(x.me)
      }, (x) => void x.target('Destroy target artifact or enchantment', artOrEnch(x))),
    ],
  },
  {
    num: '301', // Bepo, Heart Pirates Navigator
    text: "You may look at the top card of your library any time. You may play lands from the top of your library. You may play an additional land each turn.",
    reminders: ['You may play lands from the top of your library', 'You may play an additional land each turn'],
    abilities: [
      act('look', 'Look at the top card of your library', '—', (x) => {
        const top = x.zone(x.me, 'library')[0]
        if (top) x.look('The top card of your library (you may play it if it’s a land)', [top])
      }),
    ],
  },
  {
    num: '302', // Boa Tutor
    text: "Search your library for a creature card with mana value 3 or less, reveal it, put it into your hand, then shuffle.",
    abilities: [spell('Search for a creature (MV 3 or less)', (x) => void x.search(x.me, 'Search for a creature card with mana value 3 or less', (i) => isCreatureCard(x, i) && mv(x, i) <= 3, { to: 'hand', reveal: true }))],
  },
  {
    num: '303', // Call of the Sea Kings
    text: "As an additional cost, sacrifice a green creature. Search your library for a green creature card, put it onto the battlefield, then shuffle.",
    abilities: [
      spell(
        'Search for a green creature and put it onto the battlefield',
        (x) => void searchToBattlefield(x, 'Search for a green creature card', (i) => isCreatureCard(x, i) && isGreen(x, i)),
        (x) => void sacrificeAs(x, 'Additional cost: sacrifice a green creature', (i) => x.derived(i).isCreature && isGreen(x, i)),
      ),
    ],
  },
  {
    num: '304', // Calm Belt Sea King Spawn
    text: "Calm Belt Sea King Spawn's power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1.",
    statics: [{ applies: (i, x) => i === x.self, power: (_, x) => graveyardTypes(x), toughness: (_, x) => graveyardTypes(x) + 1 }],
  },
  {
    num: '305', // Carrot, Sulong Rabbit
    text: "Haste. As long as you control four or more lands, Carrot is 5/5. Nakama — Whenever a Straw-Hat enters under your control, Carrot gets +2/+2 and gains trample until end of turn.",
    statics: [{ applies: (i, x) => i === x.self && lands(x, x.me).length >= 4, power: 3, toughness: 3 }],
    abilities: [trig('nakama', 'Nakama: +2/+2 and trample', nakama, (x) => x.pump(x.self, 2, 2, ['trample']))],
  },
  {
    num: '308', // Curly Dadan, Mountain Bandit
    text: "Other creatures you control with power 2 or less get +2/+0 and have haste.",
    statics: [{ applies: (i, x) => i !== x.self && x.inst(i)?.controller === x.me && x.derived(i).isCreature && x.derived(i).power <= 2, power: 2, keywords: ['haste'] }],
  },
  {
    num: '309', // Dorry and Brogy, Elbaph Duelists
    text: "Trample. When this enters, creatures you control gain trample and get +X/+X until end of turn, where X is the number of creatures you control.",
    abilities: [
      etb('Your creatures get +X/+X and trample', (x) => {
        const n = x.creatures(x.me).length
        for (const c of x.creatures(x.me)) x.pump(c, n, n, ['trample'])
      }),
    ],
  },
  {
    num: '310', // Drum Kingdom Doctor's Remedy
    text: "Return target creature card from your graveyard to your hand. You gain 3 life. Draw a card.",
    abilities: [
      spell('Return a creature card; gain 3; draw', (x) => {
        const t = tgtIn(x, 'graveyard')
        if (t) x.returnCard(t, 'hand')
        x.gainLife(x.me, 3)
        x.draw(x.me, 1)
      }, (x) => void x.target('Return target creature card from your graveyard to your hand', x.zone(x.me, 'graveyard').filter((i) => isCreatureCard(x, i)))),
    ],
  },
  {
    num: '311', // Drum Kingdom Reindeer Herd
    text: "{T}: Add {G}. Sacrifice this: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
    abilities: [
      act('fetch', 'Search for a basic land (tapped)', 'Sacrifice this', (x) => void searchToBattlefield(x, 'Search for a basic land card', (i) => isBasic(x, i), true), { pay: (x) => x.sacrifice(x.self) }),
    ],
  },
  {
    num: '312', // Elbaph Charge
    text: "Look at the top six cards of your library. You may put up to two creature cards with mana value 3 or less from among them onto the battlefield. Put the rest on the bottom in a random order.",
    abilities: [
      spell('Top six: up to two cheap creatures onto the battlefield', (x) => {
        const top = x.zone(x.me, 'library').slice(0, 6)
        const picks = x.choose('Put up to two creature cards with mana value 3 or less onto the battlefield', top.filter((i) => isCreatureCard(x, i) && mv(x, i) <= 3), { min: 0, max: 2, reveal: top })
        for (const i of picks) x.move(i, 'battlefield', { controller: x.me })
        if (picks.length) x.log(`${pname(x, x.me)} put ${picks.map((i) => x.name(i)).join(', ')} onto the battlefield`)
        const rest = x.random(top.filter((i) => !picks.includes(i)), 6)
        for (const i of rest) x.move(i, 'library', { position: 'bottom' })
      }),
    ],
  },
  {
    num: '313', // Elbaph Digging
    text: "Look at the top five cards of your library. Put up to two land and/or artifact cards from among them into your hand. Put the rest on the bottom in any order.",
    abilities: [
      spell('Top five: up to two lands or artifacts to hand', (x) => {
        const top = x.zone(x.me, 'library').slice(0, 5)
        const picks = x.choose('Put up to two land and/or artifact cards into your hand', top.filter((i) => x.is(i, 'Land') || cardType(x, i, 'Artifact')), { min: 0, max: 2, reveal: top })
        for (const i of picks) x.move(i, 'hand')
        for (const i of top.filter((i) => !picks.includes(i))) x.move(i, 'library', { position: 'bottom' })
        x.log(`${pname(x, x.me)} put ${picks.length} card${picks.length === 1 ? '' : 's'} into their hand and the rest on the bottom`)
      }),
    ],
  },
  {
    num: '314', // Elbaph Harvest
    text: "Search your library for up to two basic land cards. Put one onto the battlefield tapped and the other into your hand, then shuffle.",
    abilities: [
      spell('Two basic lands: one onto the battlefield tapped, one to hand', (x) => {
        const basics = x.zone(x.me, 'library').filter((i) => isBasic(x, i))
        const picks = x.choose('Search for up to two basic land cards', basics, { min: 0, max: 2, reveal: basics })
        const [field] = picks.length > 1 ? x.choose('Which one goes onto the battlefield tapped? (the other goes to your hand)', picks, { reveal: picks }) : picks
        for (const i of picks) {
          if (i === field) x.move(i, 'battlefield', { tapped: true })
          else x.move(i, 'hand')
        }
        x.shuffle(x.me)
        x.log(`${pname(x, x.me)} searched for ${picks.length} basic land${picks.length === 1 ? '' : 's'} and shuffled`)
      }),
    ],
  },
  {
    num: '315', // Elbaph Saga
    text: "Draw cards equal to the greatest power among creatures you control.",
    abilities: [spell('Draw cards equal to your greatest power', (x) => x.draw(x.me, Math.max(0, ...x.creatures(x.me).map((i) => x.derived(i).power))))],
  },
  (() => {
    const giant = (x: Ctx) => void x.token(x.me, tok('Giant Warrior', 'Creature — Giant Warrior', '2/2', '', 'G'))
    return {
      num: '316', // Elbaph Warrior Giant
      text: "Trample. When this enters or dies, create a 2/2 green Giant Warrior creature token.",
      abilities: [etb('Create a 2/2 Giant Warrior', giant), dies('Create a 2/2 Giant Warrior', giant)],
    } satisfies Script
  })(),
  {
    num: '317', // Explore Jaya
    text: "You may play an additional land this turn. Draw a card. Lands you play this turn enter untapped.",
    reminders: ['You may play an additional land this turn; lands you play this turn enter untapped'],
    abilities: [spell('Draw a card', (x) => x.draw(x.me, 1))],
  },
  {
    num: '318', // Franky Family Scrapper
    text: "When this enters, exile target artifact or enchantment.",
    abilities: [
      etb('Exile target artifact or enchantment', (x) => {
        const t = x.target('Exile target artifact or enchantment', artOrEnch(x))
        if (t) x.exile(t)
      }),
    ],
  },
  {
    num: '319', // Gedatsu, Sky Island Priest
    text: "When Gedatsu enters, look at the top five cards of your library. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom in any order.",
    abilities: [etb('Top five: a creature or land', (x) => lookTopPick(x, 5, 'You may reveal a creature or land card', (i) => isCreatureCard(x, i) || x.is(i, 'Land')))],
  },
  {
    num: '320', // Grand Line Chord
    text: "Convoke. Search your library for a creature card with mana value X or less, put it onto the battlefield, then shuffle.",
    abilities: [
      spell('Search for a creature with mana value X or less', (x) => {
        const n = x.xPaid() ?? x.number('X', 0, 15)
        searchToBattlefield(x, `Search for a creature card with mana value ${n} or less`, (i) => isCreatureCard(x, i) && mv(x, i) <= n)
      }),
    ],
  },
  {
    num: '321', // Grand Line Recruitment
    text: "Search your library for a creature card with mana value X or less that's green or a Pirate, put it onto the battlefield, then shuffle.",
    abilities: [
      spell('Search for a green or Pirate creature with mana value X or less', (x) => {
        const n = x.xPaid() ?? x.number('X', 0, 15)
        searchToBattlefield(x, `Search for a green or Pirate creature card with mana value ${n} or less`, (i) => isCreatureCard(x, i) && mv(x, i) <= n && (isGreen(x, i) || cardType(x, i, 'Pirate')))
      }),
    ],
  },
  {
    num: '322', // Haki Coating Growth
    text: "Haki pitch. Target creature gets +3/+3 and gains Haki and hexproof until end of turn. Draw a card.",
    abilities: [
      spell('+3/+3, Haki and hexproof; draw', (x) => {
        const t = tgt(x)
        if (t) x.pump(t, 3, 3, ['haki', 'hexproof'])
        x.draw(x.me, 1)
      }, (x) => void x.target('Target creature gets +3/+3, Haki and hexproof', x.creatures())),
    ],
  },
  {
    num: '323', // Jarul, Elder of Elbaph
    text: "Trample. Other Giants you control get +2/+2.",
    statics: [{ applies: (i, x) => i !== x.self && x.inst(i)?.controller === x.me && x.derived(i).isCreature && x.is(i, 'Giant'), power: 2, toughness: 2 }],
  },
  {
    num: '324', // Kabu and Bian, Tontatta Fighters
    text: "Kabu and Bian can't be blocked by creatures with power 3 or greater. Whenever Kabu and Bian deal combat damage to a player, create a Treasure token.",
    reminders: ["Can't be blocked by creatures with power 3 or greater"],
    abilities: [trig('hit', 'Create a Treasure', combatDamagePlayerSelf, (x) => void x.treasure(x.me))],
  },
  {
    num: '325', // Kung Fu Dugong, Reef Guardian
    text: "Flash, reach. When this enters, target player puts all the cards from their graveyard on the bottom of their library in a random order.",
    abilities: [
      etb("Target player's graveyard goes to the bottom of their library", (x) => {
        const t = x.target('Target player puts their graveyard on the bottom of their library', bothPlayers)
        if (!t) return
        const p = x.playerOf(t)
        const gy = x.random(x.zone(p, 'graveyard'), x.zone(p, 'graveyard').length)
        for (const i of gy) x.move(i, 'library', { position: 'bottom' })
        x.log(`${pname(x, p)} put ${gy.length} cards from their graveyard on the bottom of their library`)
      }),
    ],
  },
  {
    num: '326', // Little Oars Jr.
    text: "Trample. When Little Oars Jr. enters, put a +1/+1 counter on each other creature you control.",
    abilities: [etb('+1/+1 counter on each other creature you control', (x) => x.creatures(x.me).filter((i) => i !== x.self).forEach((i) => x.counters(i, '+1/+1', 1)))],
  },
  {
    num: '327', // Log Pose Dash
    text: "You may play any number of lands on each of your turns. Whenever you play a land, if it wasn't your first land this turn, Log Pose Dash deals 1 damage to you.",
    reminders: ['You may play any number of lands on each of your turns'],
    abilities: [
      trig('land', '1 damage to you (not your first land this turn)', (e, x) => e.type === 'enters' && e.from === 'hand' && e.controller === x.me && x.is(e.iid, 'Land'), (x) => {
        if (x.bumpTurnFlag(`landsPlayed:${x.me}`) > 1) x.damage(`player:${x.me}`, 1)
      }),
    ],
  },
  {
    num: '328', // Margaret, Amazon Lily Warrior
    text: "When Margaret enters, search your library for a creature card with mana value 3 or less, put it onto the battlefield, then shuffle.",
    abilities: [etb('Search for a creature (MV 3 or less) onto the battlefield', (x) => void searchToBattlefield(x, 'Search for a creature card with mana value 3 or less', (i) => isCreatureCard(x, i) && mv(x, i) <= 3))],
  },
  {
    num: '329', // Marigold, Boa Sister
    text: "Reach. At the beginning of your upkeep, create a 1/1 green Snake creature token.",
    abilities: [trig('upkeep', 'Create a 1/1 Snake', yourUpkeep, (x) => void x.token(x.me, tok('Snake', 'Creature — Snake', '1/1', '', 'G')))],
  },
  {
    num: '330', // Mink Alliance
    text: "When Mink Alliance enters, create two 1/1 green Mink Warrior creature tokens. Creatures you control get +1/+1. Legendary creatures you control have vigilance.",
    statics: [
      { applies: (i, x) => x.inst(i)?.controller === x.me && x.derived(i).isCreature, power: 1, toughness: 1 },
      { applies: (i, x) => x.inst(i)?.controller === x.me && x.derived(i).isCreature && /Legendary/.test(x.derived(i).types), keywords: ['vigilance'] },
    ],
    abilities: [etb('Create two 1/1 Mink Warriors', (x) => void x.token(x.me, tok('Mink Warrior', 'Creature — Mink Warrior', '1/1', '', 'G'), 2))],
  },
  { num: '331', text: "{T}: Add {W} or {G}." }, // Mink Courier: mana ability read from text
  {
    num: '333', // Mink Pack Leader
    text: "Other Minks you control get +1/+1. Electro — Whenever this blocks or becomes blocked by a creature, it deals 2 damage to that creature.",
    statics: [{ applies: (i, x) => i !== x.self && x.inst(i)?.controller === x.me && x.derived(i).isCreature && x.is(i, 'Mink'), power: 1, toughness: 1 }],
    abilities: [
      trig('electro', 'Electro: 2 damage to that creature', (e, x) => blocksSelf(e, x) || blockedSelf(e, x), (x) => {
        if (x.event?.type !== 'blocks') return
        const other = x.event.iid === x.self ? x.event.blocking : x.event.iid
        x.damage(other, 2)
      }),
    ],
  },
  {
    num: '334', // Mink Shaman
    text: "{T}: Add {G} for each Forest and each other Mink you control.",
    abilities: [
      tapAbility('mana', 'Tap: add {G} for each Forest and each other Mink you control', '{T}', (x) => {
        const n = x.battlefield(x.me).filter((i) => x.is(i, 'Forest') || (i !== x.self && x.is(i, 'Mink'))).length
        if (n) x.addMana(x.me, manaOf('G', n))
        else x.log('Mink Shaman: no Forests or other Minks, no mana')
      }, { mana: 'Add {G} for each Forest and each other Mink you control' }),
    ],
  },
  {
    num: '335', // Mink Tracker
    text: "Landfall: create a Treasure token.",
    abilities: [trig('landfall', 'Landfall: create a Treasure', landfall, (x) => void x.treasure(x.me))],
  },
  {
    num: '336', // Mont Blanc Cricket, Jaya Explorer
    text: "Loyalty 4. Whenever you tap a Forest for mana, add an additional {G}. +1: Untap target land you control. It becomes a 4/4 Elemental creature with haste that's still a land. −1: Look at the top three cards of your library. You may put a land card from among them onto the battlefield. Put the rest on the bottom.",
    reminders: ['Whenever you tap a Forest for mana, add an additional {G}'],
    abilities: [
      loyalty(1, 'Untap a land; it becomes a 4/4 Elemental creature with haste', (x) => {
        const t = x.target('Untap target land you control (it becomes a 4/4 Elemental creature with haste)', lands(x, x.me))
        if (!t) return
        x.untap(t)
        x.addTypes(t, ['Creature', 'Elemental'])
        x.memo(t, 'basePT', '4/4')
        x.grant(t, ['haste'])
      }),
      loyalty(-1, 'Top three: a land onto the battlefield', (x) => {
        const top = x.zone(x.me, 'library').slice(0, 3)
        const [l] = x.choose('You may put a land card onto the battlefield', top.filter((i) => x.is(i, 'Land')), { min: 0, max: 1, reveal: top })
        if (l) x.move(l, 'battlefield')
        for (const i of top.filter((i) => i !== l)) x.move(i, 'library', { position: 'bottom' })
        x.log(`${pname(x, x.me)} ${l ? `put ${x.name(l)} onto the battlefield and ` : ''}put the rest on the bottom`)
      }),
    ],
  },
  (() => {
    const dive = (x: Ctx) => {
      const lib = x.zone(x.me, 'library').filter((i) => x.is(i, 'Land'))
      const gy = x.zone(x.me, 'graveyard').filter((i) => x.is(i, 'Land'))
      const picks = x.choose('Search your library or graveyard for up to two land cards (onto the battlefield tapped)', [...lib, ...gy], { min: 0, max: 2, reveal: [...lib, ...gy] })
      for (const i of picks) x.move(i, 'battlefield', { tapped: true })
      x.shuffle(x.me)
      x.log(`${pname(x, x.me)} put ${picks.length} land${picks.length === 1 ? '' : 's'} onto the battlefield tapped and shuffled`)
    }
    return {
      num: '337', // Montblanc Cricket, Salvage Diver
      text: "Trample. Whenever Cricket enters or attacks, search your library or graveyard for up to two land cards, put them onto the battlefield tapped, then shuffle.",
      abilities: [etb('Up to two lands onto the battlefield tapped', dive), trig('attack', 'Up to two lands onto the battlefield tapped', attacksSelf, dive)],
    } satisfies Script
  })(),
  {
    num: '338', // News Coo
    text: "Flying. {T}: Add one mana of any color. {1}, {T}: Scry 1.",
    abilities: [tapAbility('scry', 'Scry 1', '{1}, {T}', (x) => x.scry(x.me, 1))],
  },
  {
    num: '339', // Ohm, Sky Island Priest
    text: "Landfall: Add one mana of any color.",
    abilities: [trig('landfall', 'Landfall: add one mana of any color', landfall, (x) => makeMana(x, 'Add one mana of any color'))],
  },
  {
    num: '340', // Pedro, Guardian of Zou
    text: "{T}: Add {G}. When Pedro dies, search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
    abilities: [dies('Search for a basic land (tapped)', (x) => void searchToBattlefield(x, 'Search for a basic land card', (i) => isBasic(x, i), true))],
  },
  {
    num: '341', // Pedro, Mink Warrior
    text: "Vigilance, haste, Haki. Pedro can't be blocked by creatures with power 2 or less. When Pedro dies, he deals 4 damage to target creature or planeswalker an opponent controls.",
    reminders: ["Can't be blocked by creatures with power 2 or less"],
    abilities: [
      dies('4 damage to an opposing creature or planeswalker', (x) => {
        const t = x.target('Pedro deals 4 damage to target creature or planeswalker an opponent controls', x.battlefield(x.opp).filter((i) => x.derived(i).isCreature || cardType(x, i, 'Planeswalker')))
        if (t) x.damage(t, 4)
      }),
    ],
  },
  { num: '342', text: "{T}: Add {G}{G}. Spend this mana only to cast creature spells.", reminders: ['Spend this mana only to cast creature spells'] }, // Pekoms, Big Mom Pirate
  { num: '343', text: "{T}: Add {G}." }, // Pound, Mink Tribe Guard
  {
    num: '344', // Salvage Dive
    text: "Return target card from your graveyard or exile to your hand. If you returned an exiled card this way, exile Salvage Dive.",
    abilities: [
      spell('Return a card from your graveyard or exile', (x) => {
        const t = x.targets[0]
        const z = t ? x.inst(t)?.zone : undefined
        if (!t || (z !== 'graveyard' && z !== 'exile')) return
        x.returnCard(t, 'hand')
        if (z === 'exile') {
          x.move(x.self, 'exile')
          x.log('Salvage Dive was exiled')
        }
      }, (x) => void x.target('Return target card from your graveyard or exile to your hand', [...x.zone(x.me, 'graveyard'), ...x.zone(x.me, 'exile')].filter((i) => i !== x.self))),
    ],
  },
  { num: '345', text: "Reach, deathtouch." }, // Sandersonia, Boa Sister: reach and deathtouch from text
  { num: '346', text: "Reach. Hexproof. {T}: Add one mana of any color." }, // Satori, Sky Island Priest: reach, hexproof and mana from text
  {
    num: '347', // Sea Forest Eel
    text: "Landfall: add one mana of any color. After the first two triggers each turn, add one mana of a random color instead.",
    abilities: [
      trig('landfall', 'Landfall: add one mana', landfall, (x) => {
        const n = x.bumpTurnFlag(`eel:${x.self}`)
        const color = n > 2 ? (x.random(['W', 'U', 'B', 'R', 'G'], 1)[0] as Color) : null
        if (color) x.log('Sea Forest Eel: a random color')
        x.addMana(x.me, [color ?? x.chooseColor('Sea Forest Eel: add which color?', ['W', 'U', 'B', 'R', 'G'])])
      }),
    ],
  },
  {
    num: '348', // Sea Forest Heart
    text: "When this enters, create a 0/1 green Plant creature token for each land you control. Landfall — Whenever a land enters under your control, put a +1/+1 counter on each Plant you control.",
    abilities: [
      etb('A 0/1 Plant for each land you control', (x) => void x.token(x.me, tok('Plant', 'Creature — Plant', '0/1', '', 'G'), lands(x, x.me).length)),
      trig('landfall', 'Landfall: +1/+1 counter on each Plant', landfall, (x) => x.battlefield(x.me).filter((i) => x.is(i, 'Plant')).forEach((i) => x.counters(i, '+1/+1', 1))),
    ],
  },
  {
    num: '349', // Sea Forest Library
    text: "You may draw two additional cards each draw step. If you do, choose two cards in your hand drawn this turn. For each, pay 4 life, pay {4}, or put it back on top.",
    abilities: [
      trig(
        'draw',
        'Draw two additional cards',
        (e, x) => e.type === 'draw' && e.player === x.me && e.firstInDrawStep,
        (x) => {
          const before = new Set(x.zone(x.me, 'hand'))
          x.draw(x.me, 2)
          const drawn = x.zone(x.me, 'hand').filter((i) => !before.has(i))
          const lastDraw = x.event?.type === 'draw' ? x.zone(x.me, 'hand').filter((i) => before.has(i)).slice(-1) : []
          const recent = [...lastDraw, ...drawn]
          const two = x.choose('Choose two cards drawn this turn (for each: pay 4 life, pay {4}, or put it back on top)', recent, { min: Math.min(2, recent.length), max: 2, reveal: recent })
          for (const c of two) {
            const m = x.mode(`${x.name(c)}: how do you keep it?`, ['Pay 4 life', 'Pay {4}', 'Put it back on top'])
            if (m === 0) x.loseLife(x.me, 4)
            if (m === 1) x.log(`${pname(x, x.me)} paid {4} for ${x.name(c)}`)
            if (m === 2) {
              x.move(c, 'library', { position: 'top' })
              x.log(`${pname(x, x.me)} put a card back on top`)
            }
          }
        },
        { optional: true },
      ),
    ],
  },
  {
    num: '350', // Sea Forest Reclamation
    text: "Destroy up to two target artifacts and/or enchantments. Draw a card if you destroyed a legendary permanent this way.",
    abilities: [
      spell('Destroy up to two artifacts/enchantments; draw if one was legendary', (x) => {
        let legend = false
        for (const t of x.targets) {
          if (x.inst(t)?.zone !== 'battlefield') continue
          const l = /Legendary/.test(x.derived(t).types)
          if (x.destroy(t) && l) legend = true
        }
        if (legend) x.draw(x.me, 1)
      }, (x) => void pickTargets(x, 'Destroy up to two target artifacts and/or enchantments', artOrEnch(x), 2, 0)),
    ],
  },
  {
    num: '351', // Sea Forest Scavenger
    text: "{G}: Exile target card from a graveyard. If it was a creature card, put a +1/+1 counter on Scavenger and you gain 1 life. If it was an instant or sorcery card, put a -1/-1 counter on Scavenger and you lose 1 life.",
    abilities: [
      act('scavenge', 'Exile a card from a graveyard', '{G}', (x) => {
        const t = x.target('Exile target card from a graveyard', [...x.zone(0, 'graveyard'), ...x.zone(1, 'graveyard')])
        if (!t) return
        const creature = isCreatureCard(x, t)
        const spellCard = isInstantOrSorcery(x, t)
        x.exile(t)
        if (creature) {
          x.counters(x.self, '+1/+1', 1)
          x.gainLife(x.me, 1)
        } else if (spellCard) {
          x.counters(x.self, '-1/-1', 1)
          x.loseLife(x.me, 1)
        }
      }),
    ],
  },
  {
    num: '352', // Sea King Bite
    text: "Target creature you control deals damage equal to its power to target creature or planeswalker you don't control.",
    abilities: [
      spell('Your creature deals damage equal to its power', (x) => {
        const [mine, theirs] = [tgt(x, 0), tgt(x, 1)]
        if (mine && theirs) x.damage(theirs, x.derived(mine).power, mine)
      }, (x) => {
        x.target('Target creature you control', x.creatures(x.me))
        x.target("Target creature or planeswalker you don't control", creatureOrPwNotMine(x))
      }),
    ],
  },
  {
    num: '353', // Shoujou, Sonar Diver
    text: "You may play lands from your graveyard. Whenever a land you control is put into a graveyard, Shoujou gets +1/+1 until end of turn and you may play an additional land this turn.",
    reminders: ['You may play lands from your graveyard'],
    abilities: [
      trig('land', '+1/+1 and an additional land this turn', landToGraveyard, (x) => {
        x.pump(x.self, 1, 1)
        x.log('Shoujou: you may play an additional land this turn')
      }),
    ],
  },
  {
    num: '354', // Spirit of Zou
    text: "Bestow {2}{G}. Enchanted creature gets +1/+1. Landfall: you may pay {1}{G}. If you do, create a token copy of enchanted creature; otherwise create a 1/1 green Mink token. Mink tokens you control have trample and get +1/+1 during your turn.",
    statics: [
      { applies: (i, x) => i === x.self && !!auraHost(x), notCreature: true },
      { applies: (i, x) => i === auraHost(x), power: 1, toughness: 1 },
      { applies: (i, x) => x.inst(i)?.controller === x.me && !!x.inst(i)?.isToken && x.is(i, 'Mink') && x.activePlayer() === x.me, power: 1, toughness: 1, keywords: ['trample'] },
      { applies: (i, x) => x.inst(i)?.controller === x.me && !!x.inst(i)?.isToken && x.is(i, 'Mink') && x.activePlayer() !== x.me, keywords: ['trample'] },
    ],
    abilities: [
      {
        id: 'bestow',
        kind: 'castOption',
        label: 'Cast with bestow (as an Aura)',
        cost: '{2}{G}',
        zones: ['hand'],
        after: (x) => {
          x.memo(x.self, 'bestowed', true)
          x.target('Bestow: enchant target creature', x.creatures())
        },
      },
      trig('bestowed', 'Attach to the creature', (e, x) => entersSelf(e, x) && !!x.inst(x.self)?.memo?.bestowed, (x) => {
        const t = auraTarget(x)
        if (t && x.inst(t)?.zone === 'battlefield') x.attach(x.self, t)
      }),
      trig('landfall', 'Landfall: pay {1}{G} for a copy, or make a Mink', landfall, (x) => {
        const host = auraHost(x)
        if (host && x.may(`Pay {1}{G} to create a token copy of ${x.name(host)}? (Otherwise a 1/1 Mink)`)) x.tokenCopy(x.me, host)
        else x.token(x.me, tok('Mink', 'Creature — Mink', '1/1', '', 'G'))
      }),
    ],
  },
  {
    num: '355', // Sunlight Tree Eve, World Root
    text: "When Eve enters, return target land card from your graveyard to the battlefield. Whenever a land you control is put into a graveyard, create a 5/3 green Treant token with \"When this creature dies, return target land card from your graveyard to the battlefield tapped.\"",
    abilities: [
      etb('Return a land card from your graveyard', (x) => returnLand(x, false)),
      trig('land', 'Create a 5/3 Treant', landToGraveyard, (x) => void x.token(x.me, TREANT)),
    ],
  },
  {
    num: 'token:Treant',
    text: 'When this creature dies, return target land card from your graveyard to the battlefield tapped.',
    abilities: [dies('Return a land card from your graveyard tapped', (x) => returnLand(x, true))],
  },
  {
    num: '356', // Survival on Little Garden
    text: "{G}, Discard a creature card: Search your library for a creature card, reveal it, put it into your hand, then shuffle.",
    abilities: [
      act('survive', 'Search for a creature card', '{G}, Discard a creature card', (x) => void x.search(x.me, 'Search for a creature card', (i) => isCreatureCard(x, i), { to: 'hand', reveal: true }), {
        pay: (x) => {
          const opts = x.zone(x.me, 'hand').filter((i) => isCreatureCard(x, i))
          const [c] = x.choose('Discard a creature card', opts)
          if (!c) throw new Error('no creature card to discard')
          x.move(c, 'graveyard')
          x.log(`${pname(x, x.me)} discarded ${x.name(c)}`)
        },
      }),
    ],
  },
  {
    num: '357', // Tension Hormones
    text: "Until end of turn, any time you could activate a mana ability, you may pay 1 life. If you do, add {C}. Creatures you control get +1/+0 until end of turn for each 4 life you paid this way.",
    reminders: ['Until end of turn you may pay 1 life for {C} any time you could activate a mana ability; creatures get +1/+0 for each 4 life paid'],
    abilities: [
      spell('Pay life for colorless mana; +1/+0 per 4 life', (x) => {
        const n = x.number('How much life do you pay now? (1 life = {C})', 0, Math.max(0, x.life(x.me)))
        if (!n) return
        x.loseLife(x.me, n)
        x.addMana(x.me, manaOf('C', n))
        const bonus = Math.floor(n / 4)
        if (bonus) for (const c of x.creatures(x.me)) x.pump(c, bonus, 0)
      }),
    ],
  },
  { num: '358', text: "{T}: Add {G}." }, // Tontatta Farmer
  {
    num: '359', // Tontatta Kingdom Rally
    text: "Create three 1/1 green Dwarf creature tokens with \"{T}: Add {G}.\"",
    abilities: [spell('Create three 1/1 Dwarves with "{T}: Add {G}"', (x) => void x.token(x.me, tok('Dwarf', 'Creature — Dwarf', '1/1', '{T}: Add {G}.', 'G'), 3))],
  },
  {
    num: '360', // Tontatta Memory Keeper
    text: "When this enters, return target card from your graveyard to your hand. If it's a land card, put it onto the battlefield tapped instead.",
    abilities: [
      etb('Return a card from your graveyard (a land onto the battlefield tapped)', (x) => {
        const t = x.target('Return target card from your graveyard', x.zone(x.me, 'graveyard'))
        if (!t) return
        if (x.is(t, 'Land')) x.returnCard(t, 'battlefield', { controller: x.me, tapped: true })
        else x.returnCard(t, 'hand')
      }),
    ],
  },
  { num: '361', text: "You may play an additional land on each of your turns.", reminders: ['You may play an additional land on each of your turns'] }, // Treasure Hunter's Map
  {
    num: '362', // Wanda, Zou Guardian
    text: "Vigilance. When Wanda enters, look at the top four cards of your library. You may reveal a creature or land card from among them and put it into your hand. Put the rest on the bottom in any order.",
    abilities: [etb('Top four: a creature or land', (x) => lookTopPick(x, 4, 'You may reveal a creature or land card', (i) => isCreatureCard(x, i) || x.is(i, 'Land')))],
  },
  {
    num: '363', // Wave of the Giants
    text: "Look at the top X cards of your library. Put all permanent cards with mana value X or less from among them onto the battlefield. Put the rest into your graveyard.",
    abilities: [
      spell('Top X: permanents with mana value X or less onto the battlefield', (x) => {
        const n = x.xPaid() ?? x.number('X', 0, x.zone(x.me, 'library').length)
        const top = x.zone(x.me, 'library').slice(0, n)
        const isPerm = (i: string) => /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(x.card(i)?.type ?? (x.inst(i)?.basic ? 'Land' : ''))
        const put = top.filter((i) => isPerm(i) && mv(x, i) <= n)
        for (const i of put) x.move(i, 'battlefield', { controller: x.me })
        for (const i of top.filter((i) => !put.includes(i))) x.move(i, 'graveyard')
        x.log(`Wave of the Giants: ${put.length} onto the battlefield, ${top.length - put.length} into the graveyard`)
      }),
    ],
  },
  {
    num: '364', // Wyper, Shandian Berserker
    text: "Reject Dial — {T}, Pay 5 life: Wyper deals 7 damage to target creature or planeswalker.",
    abilities: [
      tapAbility('reject', 'Reject Dial: 7 damage to a creature or planeswalker', '{T}, Pay 5 life', (x) => {
        const t = x.target('Wyper deals 7 damage to target creature or planeswalker', x.battlefield().filter((i) => x.derived(i).isCreature || cardType(x, i, 'Planeswalker')))
        if (t) x.damage(t, 7)
      }, { pay: (x) => x.loseLife(x.me, 5) }),
    ],
  },
  {
    num: '365', // Yokozuna, Sumo Frog
    text: "Vigilance. Whenever Yokozuna attacks, target creature defending player controls blocks it this turn if able.",
    abilities: [
      trig('attack', 'A defending creature must block it', attacksSelf, (x) => {
        const t = x.target('Target creature defending player controls blocks Yokozuna this turn if able', x.creatures(x.opp))
        if (t) x.pump(t, 0, 0, ['must block Yokozuna'])
      }),
    ],
  },
  {
    num: '366', // Zou Crop Rotation
    text: "As an additional cost to cast this spell, sacrifice a land. Search your library for a land card, put it onto the battlefield, then shuffle.",
    abilities: [
      spell(
        'Search for a land and put it onto the battlefield',
        (x) => void searchToBattlefield(x, 'Search for a land card', (i) => x.is(i, 'Land')),
        (x) => void sacrificeAs(x, 'Additional cost: sacrifice a land', (i) => x.is(i, 'Land')),
      ),
    ],
  },
  {
    num: '367', // Zunesha, Walking Elephant
    text: "When Zunesha enters, create two 2/2 green Mink Warrior creature tokens. Whenever Zunesha attacks, create a token that's a copy of target token you control. Crew 4.",
    abilities: [
      etb('Create two 2/2 Mink Warriors', (x) => void x.token(x.me, tok('Mink Warrior', 'Creature — Mink Warrior', '2/2', '', 'G'), 2)),
      trig('attack', 'Copy a token you control', attacksSelf, (x) => {
        const t = x.target('Create a token that’s a copy of target token you control', x.battlefield(x.me).filter((i) => x.inst(i)?.isToken))
        if (t) x.tokenCopy(x.me, t)
      }),
    ],
  },
]
