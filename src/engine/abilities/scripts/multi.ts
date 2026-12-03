// Multicolor cards (Milestone 6, batch 6). `text` is the card's text when the script was written.

import type { GameEvent, P } from '../../game'
import { act, anyTarget, attacksSelf, blocksSelf, combatDamagePlayerSelf, creatureDies, dies, entersSelf, etb, landfall, loyalty, manaOf, mv, nakama, spell, tapAbility, tgt, trig, youCast, yourEndStep, yourUpkeep } from '../dsl'
import type { Ability, Ctx, ReadCtx, Script } from '../types'
import { cardType, counterIt, divideDamage, freeze, isCreatureCard, isInstantOrSorcery, nonlandPerm, pickTargets, pname, putFromHand, stackSpells, tok } from './common'

const oppUpkeep = (e: GameEvent, x: ReadCtx) => e.type === 'phase' && e.phase === 'upkeep' && e.active === x.opp
const creatureOrPw = (x: ReadCtx, p?: P) => x.battlefield(p).filter((i) => x.derived(i).isCreature || cardType(x, i, 'Planeswalker'))
const isEquipped = (iid: string, x: ReadCtx) => x.attachedTo(x.self) === iid
const unlessPay = (x: Ctx, who: P, n: number, prompt: string) => {
  if (x.may(`Pay {${n}}? ${prompt}`, who)) {
    x.log(`${pname(x, who)} paid {${n}}`)
    return true
  }
  return false
}
/** "Sulong — {4}: Double its power and toughness until end of turn. Activate only once each turn." */
const sulong = act('sulong', 'Sulong: double power and toughness', '{4}', (x) => {
  const d = x.derived(x.self)
  x.pump(x.self, d.power, d.toughness)
}, { oncePerTurn: true })
/** Escape from the graveyard (Marco, Noland): exile five other cards. */
const escape = (cost: string): Ability => ({
  id: 'escape',
  kind: 'castOption',
  label: 'Cast with escape',
  cost: `${cost}, Exile five other cards from your graveyard`,
  zones: ['graveyard'],
  pay: (x) => {
    const others = x.zone(x.me, 'graveyard').filter((i) => i !== x.self)
    if (others.length < 5) throw new Error('you need five other cards in your graveyard')
    for (const i of x.choose('Escape: exile five other cards from your graveyard', others, { min: 5, max: 5 })) x.exile(i)
  },
  after: (x) => {
    x.memo(x.self, 'escaped', true)
  },
})
const sacrificeUnlessEscaped = trig('sacUnlessEscaped', 'Sacrifice it unless it escaped', entersSelf, (x) => {
  if (!x.inst(x.self)?.memo?.escaped) x.sacrifice(x.self)
})
const CLUE = tok('Clue', 'Artifact — Clue', '', '{2}, Sacrifice this artifact: Draw a card.')
const SWORD = tok('Sword', 'Artifact — Equipment', '', 'Equipped creature gets +1/+0. Equip {1}.')
const SAMURAI = tok('Samurai', 'Creature — Samurai', '2/2', 'Haste', 'R')

export const multiScripts: Script[] = [
  {
    num: '368', // Absolute Justice
    text: "Exile target creature or planeswalker with mana value 3 or less.",
    abilities: [
      spell('Exile a creature or planeswalker with mana value 3 or less', (x) => {
        const t = tgt(x)
        if (t) x.exile(t)
      }, (x) => void x.target('Exile target creature or planeswalker with mana value 3 or less', creatureOrPw(x).filter((i) => mv(x, i) <= 3))),
    ],
  },
  {
    num: '369', // Bartholomew Kuma, Tyrant of the Paw
    text: "Loyalty 4. +1: Return target nonland permanent an opponent controls to its owner's hand. +1: Put a pain counter on Kuma. Prevent all damage that would be dealt to you and other permanents you control this turn. −X: Kuma deals X damage to any target, where X is the number of pain counters on him. Remove all pain counters from him.",
    abilities: [
      loyalty(1, "Return a nonland permanent an opponent controls", (x) => {
        const t = x.target('Return target nonland permanent an opponent controls to its owner’s hand', nonlandPerm(x, x.opp))
        if (t) x.bounce(t)
      }),
      loyalty(1, 'A pain counter; prevent all damage to you and your other permanents this turn', (x) => {
        x.counters(x.self, 'pain', 1)
        x.setTurnFlag(`prevent:player:${x.me}`)
        x.setTurnFlag(`prevent:player:${x.me}:permanents`)
        x.setTurnFlag(`prevent:except:${x.self}`)
        x.log('Kuma: all damage to you and your other permanents is prevented this turn')
      }, 'pain'),
      {
        id: 'loyaltyX',
        kind: 'activated',
        label: 'Deal X damage (X = pain counters); remove them',
        cost: '−X',
        loyalty: 'X',
        effect: (x) => {
          const n = x.inst(x.self)?.counters.pain ?? 0
          x.counters(x.self, 'loyalty', -n)
          const t = x.target(`Kuma deals ${n} damage to any target`, anyTarget(x))
          if (t) x.damage(t, n)
          x.counters(x.self, 'pain', -n)
        },
      },
    ],
  },
  {
    num: '370', // Basil Hawkins, Straw Magician
    text: "Discard a card: Put a +1/+1 counter on Hawkins. Exile three cards from your graveyard: Hawkins gains flying until end of turn. Whenever Hawkins deals damage to a player, draw a card. Prevent all damage that would be dealt to Hawkins by sources without Haki.",
    statics: [{ applies: (i, x) => i === x.self, prevent: (src, _c, x) => !x.derived(src).keywords.includes('haki') && !x.is(src, 'Haki') }],
    abilities: [
      act('counter', 'Put a +1/+1 counter on Hawkins', 'Discard a card', (x) => x.counters(x.self, '+1/+1', 1), {
        pay: (x) => {
          if (!x.zone(x.me, 'hand').length) throw new Error('no card to discard')
          x.discard(x.me, 1)
        },
      }),
      act('fly', 'Hawkins gains flying until end of turn', 'Exile three cards from your graveyard', (x) => x.pump(x.self, 0, 0, ['flying']), {
        pay: (x) => {
          const gy = x.zone(x.me, 'graveyard')
          if (gy.length < 3) throw new Error('you need three cards in your graveyard')
          for (const i of x.choose('Exile three cards from your graveyard', gy, { min: 3, max: 3 })) x.exile(i)
        },
      }),
      trig('draw', 'Draw a card', (e, x) => e.type === 'combatDamage' && e.iid === x.self && e.target === 'player', (x) => x.draw(x.me, 1)),
    ],
  },
  {
    num: '371', // Boa Hancock, Pirate Empress
    text: "Mero Mero Mellow — Whenever a creature attacks you or a planeswalker you control, its controller sacrifices it unless they pay {2}.",
    abilities: [
      trig('mellow', 'Mero Mero Mellow: sacrifice the attacker unless they pay {2}', (e, x) => e.type === 'attacks' && e.controller === x.opp && (e.target === 'player' || x.inst(e.target)?.controller === x.me), (x) => {
        const a = x.event?.type === 'attacks' ? x.event.iid : ''
        if (!a || x.inst(a)?.zone !== 'battlefield') return
        if (!unlessPay(x, x.opp, 2, `(Otherwise sacrifice ${x.name(a)})`)) x.sacrifice(a)
      }),
    ],
  },
  {
    num: '372', // Caesar Clown, Gas-Gas Scientist
    text: "Menace. When Caesar enters, discard your hand, then investigate four times. Caesar gets -3/-0 as long as you have one or fewer cards in hand.",
    statics: [{ applies: (i, x) => i === x.self && x.zone(x.me, 'hand').length <= 1, power: -3 }],
    abilities: [
      etb('Discard your hand, then investigate four times', (x) => {
        const hand = [...x.zone(x.me, 'hand')]
        for (const i of hand) x.move(i, 'graveyard')
        if (hand.length) x.log(`${pname(x, x.me)} discarded their hand`)
        x.token(x.me, CLUE, 4)
      }),
    ],
  },
  {
    num: 'token:Clue',
    text: '{2}, Sacrifice this artifact: Draw a card.',
    abilities: [act('clue', 'Draw a card', '{2}, Sacrifice', (x) => x.draw(x.me, 1), { pay: (x) => x.sacrifice(x.self) })],
  },
  {
    num: '373', // Calgara, Shandian Warrior
    text: "Loyalty 3. +1: Return up to one target land card from your graveyard to your hand. −1: Calgara deals 1 damage to any target. −7: You get an emblem with \"Land cards in your graveyard have retrace.\"",
    abilities: [
      loyalty(1, 'Return up to one land card from your graveyard to hand', (x) => {
        const t = x.target('Return up to one target land card from your graveyard to your hand', x.zone(x.me, 'graveyard').filter((i) => x.is(i, 'Land')), { optional: true })
        if (t) x.returnCard(t, 'hand')
      }),
      loyalty(-1, '1 damage to any target', (x) => {
        const t = x.target('Calgara deals 1 damage to any target', anyTarget(x))
        if (t) x.damage(t, 1)
      }),
      loyalty(-7, 'Emblem: land cards in your graveyard have retrace', (x) => x.emblem(x.me)),
    ],
    emblem: { text: 'Land cards in your graveyard have retrace.' },
  },
  {
    num: '374', // Charlotte Katakuri, Sweet Commander
    text: "Haki. Observation Haki — At the beginning of each opponent's upkeep, look at the top two cards of their library. Put any number of them into their graveyard and the rest back in any order. {U}: Mochi — Katakuri gains hexproof until end of turn.",
    abilities: [
      trig('observe', 'Observation Haki: look at their top two', oppUpkeep, (x) => {
        const top = x.zone(x.opp, 'library').slice(0, 2)
        const a = x.arrange("Their top two: put any number into their graveyard and the rest back in any order", top, ['top', 'graveyard'])
        const lib = x.state.players[x.opp].zones
        lib.library = [...a.top, ...lib.library.filter((i) => !top.includes(i))]
        for (const i of a.graveyard) {
          lib.library.unshift(i)
          x.move(i, 'graveyard')
        }
        x.log(`Katakuri looked at ${pname(x, x.opp)}'s top two: ${a.graveyard.length} into the graveyard`)
      }),
      act('mochi', 'Mochi: hexproof until end of turn', '{U}', (x) => x.pump(x.self, 0, 0, ['hexproof'])),
    ],
  },
  {
    num: '375', // Crocodile, Desert King
    text: "Intangible. Whenever Crocodile attacks, target creature defending player controls gets -2/-2 until end of turn.",
    abilities: [
      trig('attack', 'A defending creature gets -2/-2', attacksSelf, (x) => {
        const t = x.target('Target creature defending player controls gets -2/-2', x.creatures(x.opp))
        if (t) x.pump(t, -2, -2)
      }),
    ],
  },
  {
    num: '376', // Donquixote Doflamingo, Heavenly Demon
    text: "Flying. Ito Ito — When Doflamingo enters, gain control of target creature until the end of your next turn. Untap it; it gains haste. Birdcage — {5}: Doflamingo deals 2 damage to each other creature.",
    abilities: [
      etb('Ito Ito: gain control of a creature until the end of your next turn', (x) => {
        const t = x.target('Gain control of target creature until the end of your next turn', x.creatures().filter((i) => i !== x.self))
        if (!t) return
        const owner = x.inst(t)!.controller
        x.gainControl(t, x.me)
        x.untap(t)
        x.pump(t, 0, 0, ['haste'])
        x.delay('endOfYourNextTurn', 'giveBack', { iid: t, to: owner })
      }),
      {
        id: 'giveBack',
        kind: 'delayed',
        label: 'Control of the creature returns',
        effect: (x) => {
          const t = x.data.iid as string
          if (x.inst(t)?.zone === 'battlefield') x.gainControl(t, x.data.to as P)
        },
      },
      act('birdcage', 'Birdcage: 2 damage to each other creature', '{5}', (x) => x.creatures().filter((i) => i !== x.self).forEach((i) => x.damage(i, 2))),
    ],
  },
  {
    num: '377', // Donquixote Rosinante, Silent Guardian
    text: "Flash. Nagi Nagi — Your opponents can't cast spells during your turn. Spells your opponents cast cost {1} more as long as you control another legendary creature.",
    reminders: ["Your opponents can't cast spells during your turn"],
    costMod: (_spell, caster, x) => (caster !== x.me && x.creatures(x.me).some((i) => i !== x.self && /\bLegendary\b/.test(x.derived(i).types)) ? 1 : 0),
  },
  {
    num: '378', // Dr. Hiriluk
    text: "When Hiriluk dies, return up to two creature cards with mana value 3 or less from your graveyard to your hand. Creatures you control get +1/+1 until end of turn.",
    abilities: [
      dies('Return up to two cheap creature cards; your creatures get +1/+1', (x) => {
        const gy = x.zone(x.me, 'graveyard').filter((i) => i !== x.self && isCreatureCard(x, i) && mv(x, i) <= 3)
        for (const i of x.choose('Return up to two creature cards with mana value 3 or less to your hand', gy, { min: 0, max: 2 })) x.returnCard(i, 'hand')
        for (const c of x.creatures(x.me)) x.pump(c, 1, 1)
      }),
    ],
  },
  {
    num: '380', // Dracule Mihawk, Hawk-Eyes
    text: "First strike, Haki. {1}, {T}: Mihawk deals damage equal to his power to target creature.",
    abilities: [
      tapAbility('slash', 'Damage equal to his power to a creature', '{1}, {T}', (x) => {
        const t = x.target(`Mihawk deals ${x.derived(x.self).power} damage to target creature`, x.creatures().filter((i) => i !== x.self))
        if (t) x.damage(t, x.derived(x.self).power)
      }),
    ],
  },
  {
    num: '381', // Enel, God of Skypiea
    text: "Flying, Intangible. Whenever you cast an instant or sorcery spell, Enel deals 1 damage to any target.",
    abilities: [
      trig('cast', '1 damage to any target', youCast((i, x) => isInstantOrSorcery(x, i)), (x) => {
        const t = x.target('Enel deals 1 damage to any target', anyTarget(x))
        if (t) x.damage(t, 1)
      }),
    ],
  },
  (() => {
    const heads = (x: Ctx) => {
      for (const t of pickTargets(x, 'Three Heads: 1 damage to each of up to three targets', anyTarget(x), 3, 0)) x.damage(t, 1)
    }
    return {
      num: '382', // Figarland Shamrock, Cerberus Blade
      text: "Haki. Three Heads — Whenever Shamrock attacks or blocks, he deals 1 damage to each of up to three targets.",
      abilities: [trig('attack', 'Three Heads: 1 damage to up to three targets', attacksSelf, heads), trig('block', 'Three Heads: 1 damage to up to three targets', blocksSelf, heads)],
    } satisfies Script
  })(),
  {
    num: '383', // Fishman Island Voyage
    text: "Draw two cards. You may put a land card from your hand onto the battlefield.",
    abilities: [
      spell('Draw two; you may put a land onto the battlefield', (x) => {
        x.draw(x.me, 2)
        putFromHand(x, x.me, 'You may put a land card from your hand onto the battlefield', (i) => x.is(i, 'Land'))
      }),
    ],
  },
  {
    num: '384', // Franky, Cyborg Shipwright
    text: "Whenever you cast an artifact spell, create a Treasure token. {T}, Tap two untapped artifacts you control: Create a 4/4 colorless Construct artifact creature token.",
    abilities: [
      trig('artifact', 'Create a Treasure', youCast((i, x) => cardType(x, i, 'Artifact')), (x) => void x.treasure(x.me)),
      tapAbility('construct', 'Create a 4/4 Construct', '{T}, Tap two untapped artifacts you control', (x) => void x.token(x.me, tok('Construct', 'Artifact Creature — Construct', '4/4')), {
        pay: (x) => {
          const arts = x.battlefield(x.me).filter((i) => i !== x.self && cardType(x, i, 'Artifact') && !x.inst(i)?.tapped)
          if (arts.length < 2) throw new Error('you need two untapped artifacts')
          for (const a of x.choose('Tap two untapped artifacts you control', arts, { min: 2, max: 2 })) x.tap(a)
        },
      }),
    ],
  },
  {
    num: '385', // Fujitora, Admiral of Gravity
    text: "Loyalty 4. +1: Up to one target creature gets -2/-2 until end of turn. −4: Meteor — All creatures get -4/-4 until end of turn. −8: You get an emblem with \"Creatures your opponents control get -2/-2 and lose flying.\"",
    abilities: [
      loyalty(1, 'Up to one creature gets -2/-2', (x) => {
        const t = x.target('Up to one target creature gets -2/-2 until end of turn', x.creatures(), { optional: true })
        if (t) x.pump(t, -2, -2)
      }),
      loyalty(-4, 'Meteor: all creatures get -4/-4', (x) => x.creatures().forEach((i) => x.pump(i, -4, -4))),
      loyalty(-8, 'Emblem: opposing creatures get -2/-2 and lose flying', (x) => x.emblem(x.me)),
    ],
    emblem: {
      text: 'Creatures your opponents control get -2/-2 and lose flying.',
      statics: [{ applies: (i, x) => x.inst(i)?.controller === x.opp && x.derived(i).isCreature, power: -2, toughness: -2, removeKeywords: ['flying'] }],
    },
  },
  {
    num: '386', // Gol D. Roger, the Pirate King
    text: "Loyalty 4. +1: Voice of All Things — Look at target opponent's hand and the top card of their library. Draw a card. −2: Conqueror's Haki — Tap all creatures your opponents control with power 3 or less. They don't untap during their controller's next untap step. −10: You get an emblem with \"At the beginning of your upkeep, draw two cards. Creatures you control get +2/+2.\"",
    abilities: [
      loyalty(1, "Voice of All Things: look at their hand and top card; draw", (x) => {
        const seen = [...x.zone(x.opp, 'hand'), ...x.zone(x.opp, 'library').slice(0, 1)]
        x.look(`${pname(x, x.opp)}'s hand and the top card of their library`, seen)
        x.draw(x.me, 1)
      }),
      loyalty(-2, "Conqueror's Haki: tap their creatures with power 3 or less", (x) => x.creatures(x.opp).filter((i) => x.derived(i).power <= 3).forEach((i) => freeze(x, i))),
      loyalty(-10, 'Emblem: draw two each upkeep; your creatures get +2/+2', (x) => x.emblem(x.me)),
    ],
    emblem: {
      text: 'At the beginning of your upkeep, draw two cards. Creatures you control get +2/+2.',
      statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.derived(i).isCreature, power: 2, toughness: 2 }],
      abilities: [trig('upkeep', 'Draw two cards', yourUpkeep, (x) => x.draw(x.me, 2))],
    },
  },
  {
    num: '387', // Gunko, Inevitable Arrow
    text: "{T}: Choose a nonland permanent an opponent controls. At the beginning of your next upkeep, destroy it. This ability doesn't target, and the destruction can't be prevented.",
    abilities: [
      tapAbility('arrow', 'Choose a nonland permanent; destroy it at your next upkeep', '{T}', (x) => {
        const [c] = x.choose("Choose a nonland permanent an opponent controls (doesn't target)", nonlandPerm(x, x.opp))
        if (!c) return
        x.note(c, 'Gunko: destroyed at the beginning of her controller’s next upkeep')
        x.delay('yourNextUpkeep', 'destroy', { iid: c })
      }),
      {
        id: 'destroy',
        kind: 'delayed',
        label: "Gunko's arrow destroys the permanent",
        effect: (x) => {
          const c = x.data.iid as string
          if (x.inst(c)?.zone === 'battlefield') x.destroy(c)
        },
      },
    ],
  },
  {
    num: '388', // Harald, King of Elbaph
    text: "Vigilance. Your opponents can't cast spells during your turn. At the beginning of each opponent's upkeep, they sacrifice a nonland permanent unless they pay {2}.",
    reminders: ["Your opponents can't cast spells during your turn"],
    abilities: [
      trig('upkeep', 'They sacrifice a nonland permanent unless they pay {2}', oppUpkeep, (x) => {
        if (unlessPay(x, x.opp, 2, '(Otherwise sacrifice a nonland permanent)')) return
        const [c] = x.choose('Sacrifice a nonland permanent', nonlandPerm(x, x.opp), { decider: x.opp })
        if (c) x.sacrifice(c)
      }),
    ],
  },
  {
    num: '389', // Imu, Ruler of the Empty Throne
    text: "Loyalty 5. +1: Each opponent discards a card. −3: Exile target nonland permanent. Its owner can't cast spells with that name for as long as Imu remains on the battlefield. −9: Exile all nonland permanents your opponents control.",
    abilities: [
      loyalty(1, 'Each opponent discards a card', (x) => void x.discard(x.opp, 1)),
      loyalty(-3, 'Exile a nonland permanent; its name is locked while Imu remains', (x) => {
        const t = x.target('Exile target nonland permanent', nonlandPerm(x).filter((i) => i !== x.self))
        if (!t) return
        const n = x.name(t)
        x.exile(t)
        x.note(x.self, `Named: ${n} (its owner can't cast spells with that name)`)
      }),
      loyalty(-9, "Exile all your opponents' nonland permanents", (x) => nonlandPerm(x, x.opp).forEach((i) => x.exile(i))),
    ],
  },
  { num: '390', text: "Vigilance. Sulong — {4}: Double Inuarashi's power and toughness until end of turn. Activate only once each turn.", abilities: [sulong] }, // Inuarashi, Lord of the Day
  {
    num: '391', // Jaguar D. Saul, Giant of Ohara
    text: "Other creatures you control have hexproof. When Saul enters, draw a card for each other legendary creature you control.",
    statics: [{ applies: (i, x) => i !== x.self && x.inst(i)?.controller === x.me && x.derived(i).isCreature, keywords: ['hexproof'] }],
    abilities: [etb('Draw a card for each other legendary creature you control', (x) => x.draw(x.me, x.creatures(x.me).filter((i) => i !== x.self && /Legendary/.test(x.derived(i).types)).length))],
  },
  {
    num: '392', // Jewelry Bonney, Toshi Toshi Rebel
    text: "{T}: Choose one — Double the number of each kind of counter on target permanent; or remove all counters from target permanent. Activate only as a sorcery unless you control a Kuma planeswalker or a Straw-Hat. Nakama — Whenever a Straw-Hat enters under your control, untap Bonney.",
    reminders: ['Activate only as a sorcery unless you control a Kuma planeswalker or a Straw-Hat'],
    abilities: [
      tapAbility('toshi', 'Double or remove the counters on a permanent', '{T}', (x) => {
        const t = x.target('Target permanent', x.battlefield())
        const c = t ? x.inst(t) : undefined
        if (!c) return
        if (x.mode('Choose one', ['Double the number of each kind of counter', 'Remove all counters']) === 0) {
          for (const [k, v] of Object.entries(c.counters)) x.counters(t!, k, v)
        } else {
          c.counters = {}
          x.log(`All counters were removed from ${x.name(t!)}`)
        }
      }),
      trig('nakama', 'Nakama: untap Bonney', nakama, (x) => x.untap(x.self)),
    ],
  },
  {
    num: '393', // Jinbe, First Son of the Sea
    text: "Flash. Fishman Karate (Damage this deals can't be prevented. It damages Intangible creatures as though it had Haki.) When Jinbe enters, return up to one target creature to its owner's hand. Other creatures you control can't be blocked by more than one creature.",
    keywords: ['flash', "damage can't be prevented"],
    reminders: ["Other creatures you control can't be blocked by more than one creature"],
    abilities: [
      etb('Return up to one creature to its owner’s hand', (x) => {
        const t = x.target('Return up to one target creature to its owner’s hand', x.creatures().filter((i) => i !== x.self), { optional: true })
        if (t) x.bounce(t)
      }),
    ],
  },
  {
    num: '394', // Joy Boy, Sun God Reborn
    text: "Loyalty 5. +1: Untap all creatures you control. They get +1/+1 until end of turn. −3: Creatures you control gain indestructible until your next turn. −8: You get an emblem with \"Creatures you control get +3/+3 and have haste. At the beginning of your upkeep, untap all permanents you control.\"",
    abilities: [
      loyalty(1, 'Untap your creatures; they get +1/+1', (x) => {
        for (const c of x.creatures(x.me)) {
          x.untap(c)
          x.pump(c, 1, 1)
        }
      }),
      loyalty(-3, 'Your creatures gain indestructible until your next turn', (x) => {
        const cs = x.creatures(x.me)
        for (const c of cs) x.grant(c, ['indestructible'])
        x.delay('yourNextUpkeep', 'endIndestructible', { iids: cs })
      }),
      loyalty(-8, 'Emblem: +3/+3 and haste; untap everything each upkeep', (x) => x.emblem(x.me)),
      {
        id: 'endIndestructible',
        kind: 'delayed',
        label: 'Indestructible from Joy Boy ends',
        effect: (x) => {
          for (const i of (x.data.iids as string[]) ?? []) {
            const c = x.inst(i)
            if (!c?.extraKeywords) continue
            const at = c.extraKeywords.indexOf('indestructible')
            if (at >= 0) c.extraKeywords.splice(at, 1)
          }
        },
      },
    ],
    emblem: {
      text: 'Creatures you control get +3/+3 and have haste. At the beginning of your upkeep, untap all permanents you control.',
      statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.derived(i).isCreature, power: 3, toughness: 3, keywords: ['haste'] }],
      abilities: [trig('upkeep', 'Untap all permanents you control', yourUpkeep, (x) => x.battlefield(x.me).forEach((i) => x.untap(i)))],
    },
  },
  (() => {
    const dig = (x: Ctx) => {
      const top = x.zone(x.me, 'library').slice(0, 10)
      const [c] = x.choose('Put a creature card into your hand', top.filter((i) => isCreatureCard(x, i)), { reveal: top })
      const [n] = x.choose('Put a noncreature card into your hand', top.filter((i) => !isCreatureCard(x, i)), { reveal: top })
      for (const i of [c, n]) if (i) x.move(i, 'hand')
      for (const i of top.filter((i) => i !== c && i !== n)) x.move(i, 'library', { position: 'bottom' })
      x.log(`${pname(x, x.me)} put ${[c, n].filter(Boolean).length} cards into hand and the rest on the bottom`)
    }
    return {
      num: '395', // Kaido, King of the Beasts
      text: "Flying, trample. When Kaido enters or attacks, look at the top ten cards of your library. Put a creature card and a noncreature card from among them into your hand, and the rest on the bottom.",
      abilities: [etb('Top ten: a creature and a noncreature to hand', dig), trig('attack', 'Top ten: a creature and a noncreature to hand', attacksSelf, dig)],
    } satisfies Script
  })(),
  {
    num: '396', // Kawamatsu, Kappa Swordsman
    text: "Kawamatsu can't be blocked except by creatures with flying or reach. When Kawamatsu enters, scry 2.",
    reminders: ["Can't be blocked except by creatures with flying or reach"],
    abilities: [etb('Scry 2', (x) => x.scry(x.me, 2))],
  },
  {
    num: '398', // Koby, Hero of the Marines
    text: "Whenever you cast your second spell each turn, put a +1/+1 counter on Koby. Rokushiki — {U}: Koby gains flying until end of turn.",
    abilities: [
      trig('second', '+1/+1 counter', (e, x) => e.type === 'cast' && e.controller === x.me && x.turnFlag(`cast:${x.me}`) === 2, (x) => x.counters(x.self, '+1/+1', 1)),
      act('fly', 'Rokushiki: flying until end of turn', '{U}', (x) => x.pump(x.self, 0, 0, ['flying'])),
    ],
  },
  {
    num: '399', // Kozuki Oden, Daimyo of Wano
    text: "Loyalty 4. +1: Target creature you control gets +2/+0 and gains double strike until end of turn. −2: Create two 2/2 red Samurai creature tokens with haste. −7: You get an emblem with \"Samurai you control have double strike and trample.\"",
    abilities: [
      loyalty(1, 'Your creature gets +2/+0 and double strike', (x) => {
        const t = x.target('Target creature you control gets +2/+0 and double strike', x.creatures(x.me))
        if (t) x.pump(t, 2, 0, ['double strike'])
      }),
      loyalty(-2, 'Two hasty 2/2 Samurai', (x) => void x.token(x.me, SAMURAI, 2)),
      loyalty(-7, 'Emblem: Samurai have double strike and trample', (x) => x.emblem(x.me)),
    ],
    emblem: {
      text: 'Samurai you control have double strike and trample.',
      statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.is(i, 'Samurai'), keywords: ['double strike', 'trample'] }],
    },
  },
  {
    num: '400', // Kurozumi Orochi, Treacherous Shogun
    text: "Whenever you attack, you may sacrifice another creature or an artifact. If you do, create a black Oni token with menace and toughness 1 that's tapped and attacking. Its power is 2 plus the mana value of the sacrificed permanent.",
    abilities: [
      trig('attack', 'Sacrifice for an Oni attacking', (e, x) => e.type === 'attacks' && e.controller === x.me && !x.turnFlag(`orochi:${x.self}`), (x) => {
        x.setTurnFlag(`orochi:${x.self}`)
        const opts = x.battlefield(x.me).filter((i) => i !== x.self && (x.derived(i).isCreature || cardType(x, i, 'Artifact')))
        const [c] = x.choose('You may sacrifice another creature or an artifact (an Oni enters tapped and attacking)', opts, { min: 0, max: 1 })
        if (!c) return
        const power = 2 + mv(x, c)
        x.sacrifice(c)
        const [oni] = x.token(x.me, tok('Oni', 'Creature — Oni', `${power}/1`, 'Menace', 'B'), 1, { tapped: true })
        if (oni) x.state.combat.attacks.push({ iid: oni, target: 'player' })
      }),
    ],
  },
  {
    num: '402', // Loki, Nidhogg Unbound
    text: "Flying, trample. When Loki enters, each opponent sacrifices two nonland permanents. Whenever Loki attacks, exile target card from a graveyard and you gain 3 life.",
    abilities: [
      etb('Each opponent sacrifices two nonland permanents', (x) => {
        for (const c of x.choose('Sacrifice two nonland permanents', nonlandPerm(x, x.opp), { min: 2, max: 2, decider: x.opp })) x.sacrifice(c)
      }),
      trig('attack', 'Exile a card from a graveyard; gain 3 life', attacksSelf, (x) => {
        const t = x.target('Exile target card from a graveyard', [...x.zone(0, 'graveyard'), ...x.zone(1, 'graveyard')])
        if (t) x.exile(t)
        x.gainLife(x.me, 3)
      }),
    ],
  },
  (() => {
    const blast = (x: Ctx) => {
      const t = x.target('Marco deals 3 damage to any target', anyTarget(x))
      if (t) x.damage(t, 3)
      x.gainLife(x.me, 3)
    }
    return {
      num: '403', // Marco, Phoenix Flames
      text: "Flying. When Marco enters, sacrifice him unless he escaped. Whenever he enters or attacks, he deals 3 damage to any target and you gain 3 life. Escape {R}{R}{W}{W}, exile five other cards.",
      // The enter trigger resolves before the sacrifice.
      abilities: [escape('{R}{R}{W}{W}'), etb('3 damage and 3 life', blast), trig('attack', '3 damage and 3 life', attacksSelf, blast), sacrificeUnlessEscaped],
    } satisfies Script
  })(),
  {
    num: '404', // Marshall D. Teach, Darkness Itself
    text: "Yami Yami — Whenever another creature dies, you may exile it. If you do, put a +1/+1 counter on Teach and he gains that card's activated abilities. {1}{B}: Target creature loses all abilities until end of turn.",
    abilities: [
      trig('yami', 'Yami Yami: exile it; a counter and its activated abilities', creatureDies((lki, x) => lki.iid !== x.self), (x) => {
        const lki = x.event?.type === 'leaves' ? x.event.lki : undefined
        if (!lki || x.inst(lki.iid)?.zone !== 'graveyard') return
        x.exile(lki.iid)
        x.counters(x.self, '+1/+1', 1)
        if (lki.num) {
          const had = String(x.inst(x.self)?.memo?.grants ?? '')
          x.memo(x.self, 'grants', [had, `from:${lki.num}`].filter(Boolean).join(','))
          x.log(`Teach gains the activated abilities of ${x.name(lki.iid)}`)
        }
      }, { optional: true }),
      act('darkness', 'Target creature loses all abilities until end of turn', '{1}{B}', (x) => {
        const t = x.target('Target creature loses all abilities until end of turn', x.creatures())
        if (t) x.pump(t, 0, 0, ['no abilities'])
      }),
    ],
  },
  {
    num: '406', // Monkey D. Dragon, Revolutionary Storm
    text: "The first instant or sorcery spell you cast each turn has storm. At the beginning of your end step, return up to one target nonland permanent to its owner's hand.",
    abilities: [
      trig('storm', 'Storm: copy it for each other spell this turn', (e, x) => e.type === 'cast' && e.controller === x.me && isInstantOrSorcery(x, e.iid) && !x.turnFlag(`dragon:${x.self}`), (x) => {
        x.setTurnFlag(`dragon:${x.self}`)
        const sp = x.event?.type === 'cast' ? x.event.iid : ''
        const n = Math.max(0, x.turnFlag('cast:all') - 1)
        for (let i = 0; i < n; i++) x.copySpell(sp)
        x.log(`Storm: ${n} cop${n === 1 ? 'y' : 'ies'} of ${x.name(sp)}`)
      }),
      trig('end', 'Return up to one nonland permanent', yourEndStep, (x) => {
        const t = x.target('Return up to one target nonland permanent to its owner’s hand', nonlandPerm(x), { optional: true })
        if (t) x.bounce(t)
      }),
    ],
  },
  {
    num: '407', // Monkey D. Garp, Hero of the Marines
    text: "Haki. Fist of Love — Whenever Garp attacks, he deals 4 damage to target creature defending player controls.",
    abilities: [
      trig('attack', 'Fist of Love: 4 damage to a defending creature', attacksSelf, (x) => {
        const t = x.target('Garp deals 4 damage to target creature defending player controls', x.creatures(x.opp))
        if (t) x.damage(t, 4)
      }),
    ],
  },
  {
    num: '408', // Monkey D. Luffy, Gear 5 Nika
    text: "Haste, trample, Haki. Whenever Luffy attacks, choose one — Target creature an opponent controls becomes a 0/1 with no abilities until end of turn; or untap all other creatures you control; or creatures you control get +2/+0 until end of turn.",
    abilities: [
      trig('attack', 'Choose one', attacksSelf, (x) => {
        const m = x.mode('Luffy attacks — choose one', ['Target creature an opponent controls becomes a 0/1 with no abilities', 'Untap all other creatures you control', 'Creatures you control get +2/+0'])
        if (m === 0) {
          const t = x.target('Target creature an opponent controls becomes a 0/1 with no abilities until end of turn', x.creatures(x.opp))
          if (t) {
            x.setPT(t, 0, 1)
            x.pump(t, 0, 0, ['no abilities'])
          }
        }
        if (m === 1) x.creatures(x.me).filter((i) => i !== x.self).forEach((i) => x.untap(i))
        if (m === 2) x.creatures(x.me).forEach((i) => x.pump(i, 2, 0))
      }),
    ],
  },
  (() => {
    const voyage = (x: Ctx) => {
      x.gainLife(x.me, 3)
      x.draw(x.me, 1)
      putFromHand(x, x.me, 'You may put a land card from your hand onto the battlefield', (i) => x.is(i, 'Land'))
    }
    return {
      num: '409', // Montblanc Noland
      text: "When Noland enters, sacrifice him unless he escaped. Whenever Noland enters or attacks, you gain 3 life and draw a card, then you may put a land card from your hand onto the battlefield. Escape—{G}{G}{U}{U}, Exile five other cards from your graveyard.",
      abilities: [escape('{G}{G}{U}{U}'), etb('Gain 3, draw, maybe a land', voyage), trig('attack', 'Gain 3, draw, maybe a land', attacksSelf, voyage), sacrificeUnlessEscaped],
    } satisfies Script
  })(),
  {
    num: '410', // Nami, Weather Witch
    text: "{0}: Add X mana in any combination of {U} and/or {R}, where X is Nami's power. Activate only during your turn and only once each turn. Whenever you cast a noncreature spell, put a +1/+1 counter on Nami and she deals 1 damage to each opponent.",
    abilities: [
      act('mana', 'Add X mana in {U} and/or {R} (X = her power)', '{0}, only during your turn, once each turn', (x) => {
        if (x.activePlayer() !== x.me) return x.log('Nami: only during your turn')
        const n = Math.max(0, x.derived(x.self).power)
        const u = x.number(`Nami adds ${n} mana: how much of it is {U}? (the rest is {R})`, 0, n)
        x.addMana(x.me, [...manaOf('U', u), ...manaOf('R', n - u)])
      }, { oncePerTurn: true, mana: "Add X mana in any combination of {U} and/or {R}, where X is Nami's power" }),
      trig('noncreature', '+1/+1 counter and 1 damage to each opponent', youCast((i, x) => !isCreatureCard(x, i)), (x) => {
        x.counters(x.self, '+1/+1', 1)
        x.damage(`player:${x.opp}`, 1)
      }),
    ],
  },
  {
    num: '411', // Nefertari Vivi, Princess of Alabasta
    text: "Creatures can't attack you or planeswalkers you control unless their controller pays {1} for each of those creatures. Nakama — Whenever a Straw-Hat enters under your control, scry 1 and you gain 2 life.",
    reminders: ["Creatures can't attack you or your planeswalkers unless their controller pays {1} for each"],
    abilities: [
      trig('nakama', 'Nakama: scry 1 and gain 2 life', nakama, (x) => {
        x.scry(x.me, 1)
        x.gainLife(x.me, 2)
      }),
    ],
  },
  { num: '412', text: "Haste. Sulong — {4}: Double Nekomamushi's power and toughness until end of turn. Activate only once each turn.", abilities: [sulong] }, // Nekomamushi, Lord of the Night
  {
    num: '413', // Nico Robin, Demon Child of Ohara
    text: "Flying, deathtouch. When Robin enters, draw a card. Mil Fleur — {2}: Tap target creature.",
    abilities: [
      etb('Draw a card', (x) => x.draw(x.me, 1)),
      act('fleur', 'Mil Fleur: tap target creature', '{2}', (x) => {
        const t = x.target('Tap target creature', x.creatures())
        if (t) x.tap(t)
      }),
    ],
  },
  {
    num: '414', // Pappag, Criminal Brand
    text: "Companion: each nonland card in your starting deck has a different name. Flash. When Pappag enters, copy target instant or sorcery spell you control. When you copy a spell this way, you may pay {R}. If you do, copy it again.",
    keywords: ['flash'],
    abilities: [
      etb('Copy an instant or sorcery you control (pay {R} to copy again)', (x) => {
        const t = x.target('Copy target instant or sorcery spell you control', x.zone(x.me, 'stack').filter((i) => isInstantOrSorcery(x, i)))
        if (!t) return
        x.copySpell(t)
        if (x.may('Pay {R} to copy it again?')) x.copySpell(t)
      }),
    ],
  },
  {
    num: '415', // Pell, Falcon of Alabasta
    text: "Flying. Whenever a creature you control becomes the target of a spell or ability, reveal the top card of your library. If it's a land, put it onto the battlefield; otherwise put it into your hand. This triggers at most twice per creature each turn. When Pell dies, he deals damage to any target equal to the number of times that ability triggered this turn.",
    abilities: [
      trig(
        'targeted',
        'Reveal the top card: a land onto the battlefield, otherwise into your hand',
        (e, x) => e.type === 'targeted' && x.inst(e.iid)?.controller === x.me && x.derived(e.iid).isCreature && x.turnFlag(`pell:${x.self}:${e.iid}`) < 2,
        (x) => {
          const t = x.event?.type === 'targeted' ? x.event.iid : ''
          x.bumpTurnFlag(`pell:${x.self}:${t}`)
          x.bumpTurnFlag(`pellCount:${x.self}`)
          const top = x.zone(x.me, 'library')[0]
          if (!top) return
          x.reveal([top])
          if (x.is(top, 'Land')) x.move(top, 'battlefield')
          else x.move(top, 'hand')
        },
      ),
      dies('Damage equal to the number of times his ability triggered this turn', (x) => {
        const n = x.turnFlag(`pellCount:${x.self}`)
        if (!n) return x.log('Pell: his ability did not trigger this turn')
        const t = x.target(`Pell deals ${n} damage to any target`, anyTarget(x))
        if (t) x.damage(t, n)
      }),
    ],
  },
  {
    num: '416', // Raizo, Mist Ninja
    text: "Ninjutsu {3}{U}{B}. Whenever Raizo deals combat damage to a player, that player exiles the top two cards of their library. You may play them this turn without paying their mana costs.",
    abilities: [
      act('ninjutsu', 'Ninjutsu: swap in for an unblocked attacker', '{3}{U}{B}, Return an unblocked attacker you control to hand', (x) => {
        x.move(x.self, 'battlefield', { controller: x.me, tapped: true })
        x.state.combat.attacks.push({ iid: x.self, target: 'player' })
        x.log(`${pname(x, x.me)} put Raizo onto the battlefield tapped and attacking (ninjutsu)`)
      }, {
        zone: 'hand',
        pay: (x) => {
          const unblocked = x.state.combat.attacks.map((a) => a.iid).filter((i) => x.inst(i)?.controller === x.me && !x.state.combat.blocks.some((b) => b.blocking === i))
          const [a] = x.choose('Return an unblocked attacking creature you control to its owner’s hand', unblocked)
          if (!a) throw new Error('no unblocked attacker')
          x.bounce(a)
        },
      }),
      trig('hit', 'They exile their top two; you may play them free this turn', combatDamagePlayerSelf, (x) => {
        const top = x.zone(x.opp, 'library').slice(0, 2)
        for (const i of top) {
          x.move(i, 'exile')
          const c = x.inst(i)
          if (c) c.playableThisTurn = true
        }
        x.log(`${pname(x, x.opp)} exiled ${top.map((i) => x.name(i)).join(', ')} — ${pname(x, x.me)} may play them this turn without paying their mana costs`)
      }),
    ],
  },
  {
    num: '418', // Roronoa Zoro, King of Hell
    text: "First strike, Haki. When Zoro enters, create a colorless Equipment artifact token named Sword with \"Equipped creature gets +1/+0\" and equip {1}, then attach it to Zoro. Whenever Zoro deals combat damage, destroy target creature defending player controls with toughness less than Zoro's power. As long as Zoro is equipped, he has double strike.",
    statics: [{ applies: (i, x) => i === x.self && x.equippedBy(x.self).length > 0, keywords: ['double strike'] }],
    abilities: [
      etb('Create a Sword and attach it', (x) => {
        const [sw] = x.token(x.me, SWORD)
        if (sw) x.attach(sw, x.self)
      }),
      trig('hit', 'Destroy a defending creature with toughness less than his power', (e, x) => e.type === 'combatDamage' && e.iid === x.self, (x) => {
        const p = x.derived(x.self).power
        const t = x.target(`Destroy target creature defending player controls with toughness less than ${p}`, x.creatures(x.opp).filter((i) => x.derived(i).toughness < p))
        if (t) x.destroy(t)
      }),
    ],
  },
  {
    num: 'token:Sword',
    text: 'Equipped creature gets +1/+0. Equip {1}.',
    statics: [{ applies: isEquipped, power: 1 }],
  },
  {
    num: '419', // Sakazuki, Akainu
    text: "Intangible. When Akainu enters, destroy target creature or planeswalker an opponent controls.",
    abilities: [
      etb('Destroy an opposing creature or planeswalker', (x) => {
        const t = x.target('Destroy target creature or planeswalker an opponent controls', creatureOrPw(x, x.opp))
        if (t) x.destroy(t)
      }),
    ],
  },
  {
    num: '420', // Nami, Cat Burglar
    text: "Flash. Whenever you cast an instant or sorcery spell, create a Treasure token. Whenever Nami deals combat damage to a player, gain control of target artifact that player controls.",
    abilities: [
      trig('cast', 'Create a Treasure', youCast((i, x) => isInstantOrSorcery(x, i)), (x) => void x.treasure(x.me)),
      trig('hit', 'Gain control of an artifact that player controls', combatDamagePlayerSelf, (x) => {
        const t = x.target('Gain control of target artifact that player controls', x.battlefield(x.opp).filter((i) => cardType(x, i, 'Artifact')))
        if (t) x.gainControl(t, x.me)
      }),
    ],
  },
  {
    num: '421', // Sea Forest Burial
    text: "Mill five cards. You may return a creature or land card from among them to your hand.",
    abilities: [
      spell('Mill five; may return a creature or land', (x) => {
        const milled = x.mill(x.me, 5)
        const [c] = x.choose('You may return a creature or land card from among them to your hand', milled.filter((i) => isCreatureCard(x, i) || x.is(i, 'Land')), { min: 0, max: 1 })
        if (c) x.returnCard(c, 'hand')
      }),
    ],
  },
  {
    num: '422', // Shadow Infestation
    text: "Destroy up to X target artifacts and/or enchantments. Create X 2/2 black Zombie tokens plus one for each permanent destroyed this way.",
    abilities: [
      spell('Destroy up to X artifacts/enchantments; Zombies', (x) => {
        const n = Number(x.inst(x.self)?.memo?.x ?? 0)
        let killed = 0
        for (const t of x.targets) if (x.inst(t)?.zone === 'battlefield' && x.destroy(t)) killed++
        x.token(x.me, tok('Zombie', 'Creature — Zombie', '2/2', '', 'B'), n + killed)
      }, (x) => {
        const n = x.xPaid() ?? x.number('X', 0, 10)
        x.memo(x.self, 'x', n)
        pickTargets(x, `Destroy up to ${n} target artifacts and/or enchantments`, x.battlefield().filter((i) => cardType(x, i, 'Artifact') || cardType(x, i, 'Enchantment')), n, 0)
      }),
    ],
  },
  {
    num: '423', // Shanks, Red-Haired Emperor
    text: "Haki. Conqueror's Haki — Creatures your opponents control with power 2 or less can't block.",
    statics: [{ applies: (i, x) => x.inst(i)?.controller === x.opp && x.derived(i).isCreature && x.derived(i).power <= 2, keywords: ["can't block"] }],
  },
  {
    num: '424', // Silvers Rayleigh, the Dark King
    text: "Loyalty 4. Prevent all damage that would be dealt to other planeswalkers you control. Nakama — Whenever a Straw-Hat enters under your control, put a loyalty counter on Rayleigh. +1: Target creature gets +2/+0 and gains Haki until end of turn. Draw a card if it's legendary. −8: You get an emblem with \"Creatures you control have Haki and hexproof.\"",
    statics: [{ applies: (i, x) => i !== x.self && x.inst(i)?.controller === x.me && cardType(x, i, 'Planeswalker'), prevent: () => true }],
    abilities: [
      trig('nakama', 'Nakama: a loyalty counter', nakama, (x) => x.counters(x.self, 'loyalty', 1)),
      loyalty(1, '+2/+0 and Haki; draw if it’s legendary', (x) => {
        const t = x.target('Target creature gets +2/+0 and Haki until end of turn', x.creatures())
        if (!t) return
        x.pump(t, 2, 0, ['haki'])
        if (/Legendary/.test(x.derived(t).types)) x.draw(x.me, 1)
      }),
      loyalty(-8, 'Emblem: your creatures have Haki and hexproof', (x) => x.emblem(x.me)),
    ],
    emblem: {
      text: 'Creatures you control have Haki and hexproof.',
      statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.derived(i).isCreature, keywords: ['haki', 'hexproof'] }],
    },
  },
  {
    num: '425', // Supernova Rally
    text: "Create two 1/1 red Pirate creature tokens. Creatures you control get +2/+0 and gain haste until end of turn.",
    abilities: [
      spell('Two Pirates; +2/+0 and haste', (x) => {
        x.token(x.me, tok('Pirate', 'Creature — Pirate', '1/1', '', 'R'), 2)
        for (const c of x.creatures(x.me)) x.pump(c, 2, 0, ['haste'])
      }),
    ],
  },
  {
    num: '426', // Thunder Lance Tempo
    text: "Choose one — Counter target instant or sorcery spell; or Thunder Lance Tempo deals 3 damage to target creature.",
    abilities: [
      spell('Thunder Lance Tempo', (x) => {
        const t = tgt(x)
        if (!t) return
        if (x.inst(x.self)?.memo?.mode === 0) counterIt(x, t)
        else x.damage(t, 3)
      }, (x) => {
        const m = x.mode('Choose one', ['Counter target instant or sorcery spell', '3 damage to target creature'])
        x.memo(x.self, 'mode', m)
        if (m === 0) x.target('Counter target instant or sorcery spell', stackSpells(x).filter((i) => isInstantOrSorcery(x, i)))
        else x.target('3 damage to target creature', x.creatures())
      }),
    ],
  },
  {
    num: '427', // Trafalgar Law, Room of Ope Ope
    text: "Shambles — Whenever you cast a noncreature spell, you may exchange control of target nonland permanent you control and target nonland permanent an opponent controls with mana value less than or equal to the number of spells you've cast this turn.",
    abilities: [
      trig(
        'shambles',
        'Shambles: exchange control of two nonland permanents',
        youCast((i, x) => !isCreatureCard(x, i)),
        (x) => {
          const n = x.turnFlag(`cast:${x.me}`)
          const mine = x.target('Target nonland permanent you control', nonlandPerm(x, x.me))
          const theirs = x.target(`Target nonland permanent an opponent controls with mana value ${n} or less`, nonlandPerm(x, x.opp).filter((i) => mv(x, i) <= n))
          if (!mine || !theirs) return
          x.gainControl(mine, x.opp)
          x.gainControl(theirs, x.me)
        },
        { optional: true },
      ),
    ],
  },
  {
    num: '428', // Usopp, God of Snipers
    text: "Reach, Haki. Observation Haki — {T}: Usopp deals 2 damage to any target. Pop Green — Whenever a land enters under your control, create a 0/3 green Plant creature token with defender and reach.",
    abilities: [
      tapAbility('snipe', 'Observation Haki: 2 damage to any target', '{T}', (x) => {
        const t = x.target('Usopp deals 2 damage to any target', anyTarget(x))
        if (t) x.damage(t, 2)
      }),
      trig('landfall', 'Pop Green: a 0/3 Plant with defender and reach', landfall, (x) => void x.token(x.me, tok('Plant', 'Creature — Plant', '0/3', 'Defender, reach', 'G'))),
    ],
  },
  {
    num: '430', // Zeff, Red Leg Chef
    text: "When Zeff enters, create two Food tokens. Whenever you sacrifice a Food, Zeff deals 2 damage to target creature.",
    abilities: [
      etb('Create two Food tokens', (x) => void x.food(x.me, 2)),
      trig('food', '2 damage to target creature', (e, x) => e.type === 'sacrificed' && e.controller === x.me && e.lki.spec?.name === 'Food', (x) => {
        const t = x.target('Zeff deals 2 damage to target creature', x.creatures())
        if (t) x.damage(t, 2)
      }),
    ],
  },
]

export { divideDamage }
