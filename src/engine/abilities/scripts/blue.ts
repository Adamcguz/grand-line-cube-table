// Blue cards (Milestone 6, batch 2). `text` is the card's text when the script was written.

import type { GameEvent, P } from '../../game'
import { act, anyTarget, attacksSelf, bothPlayers, combatDamagePlayerSelf, diesSelf, entersSelf, etb, loyalty, manaOf, mv, spell, tapAbility, tgt, trig, youCast, yourUpkeep } from '../dsl'
import type { Ability, Ctx, ReadCtx, Script } from '../types'
import {
  brainstorm,
  cardType,
  counterIt,
  counterUnless,
  ctl,
  freeze,
  isCreatureCard,
  isInstantOrSorcery,
  lookTopPick,
  loot,
  nonlandPerm,
  pname,
  putFromHand,
  sacrificeAtEnd,
  sacrificeLater,
  stackSpells,
  tok,
  wheel,
} from './common'

const SEA_SERPENT = (pt: string) => tok('Sea Serpent', 'Creature — Sea Serpent', pt, '', 'U')
const oppUpkeep = (e: GameEvent, x: ReadCtx) => e.type === 'phase' && e.phase === 'upkeep' && e.active === x.opp
const targetSpell = (prompt: string, ok: (iid: string, x: ReadCtx) => boolean = () => true) => (x: Ctx) => void x.target(prompt, stackSpells(x).filter((i) => ok(i, x)))
const playerTargets = bothPlayers

/** Storm: when you cast it, copy it for each other spell cast before it this turn. */
const storm: Ability = trig(
  'storm',
  'Storm: copy it for each spell cast before it this turn',
  (e, x) => e.type === 'cast' && e.iid === x.self && !x.inst(x.self)?.memo?.copy,
  (x) => {
    // Every player's spells count, not only yours.
    const n = Math.max(0, x.turnFlag('cast:all') - 1)
    for (let i = 0; i < n; i++) x.copySpell(x.self)
    x.log(`Storm: ${n} cop${n === 1 ? 'y' : 'ies'}`)
  },
  { zones: ['stack'] },
)
/** On the card in hand: how many copies storm would make if it were cast now. */
const stormPreview = (x: ReadCtx) => {
  const n = x.turnFlag('cast:all')
  return `Storm: +${n} cop${n === 1 ? 'y' : 'ies'}`
}
/** "You may return N Islands you control to their owner's hand rather than pay this spell's mana cost." */
const returnIslands = (n: number): Ability => ({
  id: 'islands',
  kind: 'castOption',
  label: `Cast by returning ${n === 1 ? 'an Island' : `${n} Islands`}`,
  cost: `Return ${n === 1 ? 'an Island' : `${n} Islands`} you control to hand`,
  zones: ['hand'],
  pay: (x) => {
    const islands = x.battlefield(x.me).filter((i) => x.is(i, 'Island'))
    if (islands.length < n) throw new Error(`you need ${n} Island${n === 1 ? '' : 's'}`)
    for (const i of x.choose(`Return ${n} Island${n === 1 ? '' : 's'} you control to hand`, islands, { min: n, max: n })) x.bounce(i)
  },
})
const vehicleOf = (x: ReadCtx, iid: string) => cardType(x, iid, 'Vehicle')

export const blueScripts: Script[] = [
  {
    num: '074', // Aqua Laguna
    text: "Storm. Target player mills two cards, then draws a card.",
    preview: stormPreview,
    abilities: [
      spell(
        'Target player mills two, then draws a card',
        (x) => {
          const t = tgt(x)
          if (!t) return
          const p = x.playerOf(t)
          x.mill(p, 2)
          x.draw(p, 1)
        },
        (x) => void x.target('Target player', playerTargets),
      ),
      storm,
    ],
  },
  {
    num: '075', // Atlas, Pythagoras' Brother
    text: "Whenever you cast a noncreature spell, create a 0/0 colorless Seraphim artifact creature token, then put X +1/+1 counters on it, where X is that spell's mana value.",
    abilities: [
      trig('noncreature', 'Create a Seraphim with X +1/+1 counters', youCast((i, x) => !isCreatureCard(x, i)), (x) => {
        const spellId = x.event?.type === 'cast' ? x.event.iid : ''
        const n = mv(x, spellId)
        const [t] = x.token(x.me, tok('Seraphim', 'Artifact Creature — Seraphim', '0/0'))
        if (t && n) x.counters(t, '+1/+1', n)
      }),
    ],
  },
  {
    num: '076', // Baroque Works Informant
    text: "{T}: Draw a card, then discard a card.",
    abilities: [tapAbility('loot', 'Draw a card, then discard a card', '{T}', (x) => loot(x, 1, 1))],
  },
  (() => {
    const becomeCopy = (id: string): Ability =>
      act(id, 'Become a copy of a creature card exiled with Bon Clay (mana value X)', '{X}', (x) => {
        const exiled = Object.values(x.state.cards).filter((c) => c.exiledBy === x.self && c.zone === 'exile').map((c) => c.iid)
        const [c] = x.choose('Bon Clay becomes a copy of which exiled creature card? (X = its mana value)', exiled)
        if (!c) return x.log('Bon Clay has no exiled creature card to copy')
        x.becomeCopy(x.self, c)
        x.memo(x.self, 'grants', 'bonClayCopy')
      })
    return {
      num: '077', // Mr. 2 Bon Clay, Okama Kenpo
      text: "When Bon Clay enters, each opponent reveals their hand. For each opponent, exile a creature card they revealed until Bon Clay leaves the battlefield. {X}: Bon Clay becomes a copy of a creature card exiled with him with mana value X, except he has this ability.",
      grants: { bonClayCopy: becomeCopy('bonClayCopy') },
      abilities: [
        etb('Each opponent reveals their hand; exile a creature card from it', (x) => {
          const hand = x.zone(x.opp, 'hand')
          x.reveal(hand, pname(x, x.opp))
          const [c] = x.choose('Exile a creature card they revealed (until Bon Clay leaves)', hand.filter((i) => isCreatureCard(x, i)), { reveal: hand })
          if (c) x.exile(c, { until: x.self, returnTo: 'hand' })
        }),
        becomeCopy('copy'),
      ],
    } satisfies Script
  })(),
  {
    num: '078', // Benn Beckman, First Mate
    text: "When Beckman enters, scry 2, then draw a card. As long as you control another legendary creature, Beckman has flash and other legendary creatures you control get +1/+1.",
    statics: [
      { applies: (i, x) => i === x.self && x.creatures(x.me).some((c) => c !== x.self && /Legendary/.test(x.derived(c).types)), keywords: ['flash'] },
      { applies: (i, x) => i !== x.self && x.inst(i)?.controller === x.me && x.derived(i).isCreature && /Legendary/.test(x.derived(i).types), power: 1, toughness: 1 },
    ],
    abilities: [
      etb('Scry 2, then draw a card', (x) => {
        x.scry(x.me, 2)
        x.draw(x.me, 1)
      }),
    ],
  },
  {
    num: '079', // Calm Belt Remand
    text: "Counter target spell. Return it to its owner's hand. Draw a card.",
    abilities: [
      spell('Counter target spell, return it to hand; draw', (x) => {
        const t = tgt(x)
        if (counterIt(x, t) && t) x.bounce(t)
        x.draw(x.me, 1)
      }, targetSpell('Counter target spell')),
    ],
  },
  {
    num: '080', // Celestial Dragon Tax
    text: "Counter target spell unless its controller pays {3}.",
    abilities: [spell('Counter target spell unless its controller pays {3}', (x) => counterUnless(x, tgt(x), 3), targetSpell('Counter target spell unless its controller pays {3}'))],
  },
  (() => {
    const bounce = (id: string): Ability =>
      trig(id, 'Return Brûlée to her owner’s hand', (e, x) => e.type === 'targeted' && e.iid === x.self, (x) => {
        if (x.inst(x.self)?.zone === 'battlefield') x.bounce(x.self)
      })
    return {
      num: '081', // Charlotte Brûlée, Mirror Mistress
      text: "You may have Brûlée enter as a copy of a creature on the battlefield, except she's a Fruit-User in addition to its other types. When she becomes the target of a spell or ability, return her to her owner's hand.",
      grants: { bruleeBounce: bounce('bruleeBounce') },
      abilities: [
        trig(
          'replaceCopy',
          'Enter as a copy of a creature',
          entersSelf,
          (x) => {
            const t = x.target('Brûlée enters as a copy of which creature?', x.creatures().filter((i) => i !== x.self))
            if (!t) return
            x.becomeCopy(x.self, t, { types: ['Fruit-User'] })
            x.memo(x.self, 'grants', 'bruleeBounce')
          },
          { optional: true },
        ),
        bounce('bounce'),
      ],
    } satisfies Script
  })(),
  {
    num: '082', // Charlotte Pudding, Memory Witch
    text: "Loyalty 3. +2: Look at the top card of target player's library. You may put that card on the bottom of that player's library. 0: Draw three cards, then put two cards from your hand on top of your library in any order. −1: Return target creature to its owner's hand. −12: Exile all cards from target player's library, then that player shuffles their hand into their library.",
    abilities: [
      loyalty(2, 'Look at the top card of a player’s library; you may put it on the bottom', (x) => {
        const t = x.target('Target player', playerTargets)
        if (!t) return
        const p = x.playerOf(t)
        const top = x.zone(p, 'library')[0]
        if (!top) return
        const [b] = x.choose('You may put it on the bottom', [top], { min: 0, max: 1, reveal: [top] })
        if (b) {
          x.move(b, 'library', { position: 'bottom' })
          x.log(`${pname(x, x.me)} put the top card of ${pname(x, p)}'s library on the bottom`)
        }
      }),
      loyalty(0, 'Draw three, then put two back on top', (x) => brainstorm(x, 3, 2)),
      loyalty(-1, 'Return target creature to its owner’s hand', (x) => {
        const t = x.target('Return target creature to its owner’s hand', x.creatures())
        if (t) x.bounce(t)
      }),
      loyalty(-12, 'Exile a player’s library; they shuffle their hand into their library', (x) => {
        const t = x.target('Target player', playerTargets)
        if (!t) return
        const p = x.playerOf(t)
        for (const i of [...x.zone(p, 'library')]) x.move(i, 'exile')
        for (const i of [...x.zone(p, 'hand')]) x.move(i, 'library')
        x.shuffle(p)
        x.log(`${pname(x, p)}'s library was exiled; they shuffled their hand into their library`)
      }),
    ],
  },
  {
    num: '083', // Clima-Tact Forecast
    text: "Draw three cards, then put two cards from your hand on top of your library in any order.",
    abilities: [spell('Draw three, put two back', (x) => brainstorm(x, 3, 2))],
  },
  {
    num: '084', // Clima-Tact Mirage Feint
    text: "You may return an Island you control to its owner's hand rather than pay this spell's mana cost. Counter target spell unless its controller pays {1}.",
    abilities: [returnIslands(1), spell('Counter target spell unless its controller pays {1}', (x) => counterUnless(x, tgt(x), 1), targetSpell('Counter target spell unless its controller pays {1}'))],
  },
  {
    num: '085', // Coup de Vent
    text: "Kicker {1}{U}. Return target nonland permanent to its owner's hand. If this spell was kicked, draw a card.",
    abilities: [
      spell(
        'Return a nonland permanent; draw if kicked',
        (x) => {
          const t = tgt(x)
          if (t) x.bounce(t)
          if (x.inst(x.self)?.memo?.kicked) x.draw(x.me, 1)
        },
        (x) => void x.target('Return target nonland permanent to its owner’s hand', nonlandPerm(x)),
      ),
    ],
  },
  {
    num: '086', // Davy Jones, Curse of the Sea
    text: "Loyalty 4. +1: Each opponent mills three cards. −2: Davy Back Fight — Exchange control of target creature you control and target creature an opponent controls. −7: You get an emblem with \"At the beginning of each opponent's upkeep, gain control of target creature that player controls.\"",
    abilities: [
      loyalty(1, 'Each opponent mills three', (x) => void x.mill(x.opp, 3)),
      loyalty(-2, 'Davy Back Fight: exchange control of two creatures', (x) => {
        const mine = x.target('Target creature you control', x.creatures(x.me))
        const theirs = x.target('Target creature an opponent controls', x.creatures(x.opp))
        if (!mine || !theirs) return
        x.gainControl(mine, x.opp)
        x.gainControl(theirs, x.me)
      }),
      loyalty(-7, 'Emblem: steal a creature each opponent upkeep', (x) => x.emblem(x.me)),
    ],
    emblem: {
      text: "At the beginning of each opponent's upkeep, gain control of target creature that player controls.",
      abilities: [
        trig('steal', 'Gain control of a creature that player controls', oppUpkeep, (x) => {
          const t = x.target('Gain control of target creature that player controls', x.creatures(x.opp))
          if (t) x.gainControl(t, x.me)
        }),
      ],
    },
  },
  {
    num: '087', // Den Den Mushi Ring
    text: "Scry 1, then draw a card.",
    abilities: [
      spell('Scry 1, then draw', (x) => {
        x.scry(x.me, 1)
        x.draw(x.me, 1)
      }),
    ],
  },
  {
    num: '088', // Den Den Mushi Tip-off
    text: "As an additional cost to cast this spell, discard a card. Draw two cards.",
    abilities: [spell('Draw two cards', (x) => x.draw(x.me, 2), (x) => void x.discard(x.me, 1))],
  },
  {
    num: '089', // Drums of Liberation
    text: "Each player shuffles their hand and graveyard into their library, then draws seven cards. If you control Luffy, you draw eight instead.",
    abilities: [spell('Each player shuffles hand and graveyard in, draws seven', (x) => wheel(x, (p) => (p === x.me && x.creatures(x.me).some((i) => /\bLuffy\b/.test(x.name(i))) ? 8 : 7)))],
  },
  {
    num: '090', // Echo of the Void Century
    text: "Each player shuffles their hand and graveyard into their library, then draws seven cards. Flashback {2}{U}.",
    abilities: [spell('Each player shuffles hand and graveyard in, draws seven', (x) => wheel(x))],
  },
  {
    num: '091', // Edison, Vegapunk's Satellite of Genius
    text: "Loyalty 4. Flash. If you would draw a card while your library has no cards in it, you win the game instead. +1: Draw a card, then mill a card. −2: Target player mills four cards.",
    keywords: ['flash'],
    abilities: [
      trig('win', 'You win the game (drew from an empty library)', (e, x) => e.type === 'drawEmpty' && e.player === x.me, (x) => x.win(x.me)),
      loyalty(1, 'Draw a card, then mill a card', (x) => {
        x.draw(x.me, 1)
        x.mill(x.me, 1)
      }),
      loyalty(-2, 'Target player mills four', (x) => {
        const t = x.target('Target player mills four cards', playerTargets)
        if (t) x.mill(x.playerOf(t), 4)
      }),
    ],
  },
  {
    num: '092', // Foxy, Silver Fox
    text: "Slow-Slow Beam: {T}: Tap target creature. It doesn't untap during its controller's next untap step.",
    abilities: [
      tapAbility('beam', "Slow-Slow Beam: tap a creature; it doesn't untap next time", '{T}', (x) => {
        const t = x.target('Tap target creature', x.creatures())
        if (t) freeze(x, t)
      }),
    ],
  },
  {
    num: '093', // Galley-La Rush Job
    text: "Draw two cards, then discard two cards. Untap up to three lands or artifacts.",
    abilities: [
      spell('Draw two, discard two, untap up to three lands or artifacts', (x) => {
        loot(x, 2, 2)
        const tapped = x.battlefield(x.me).filter((i) => x.inst(i)?.tapped && (x.is(i, 'Land') || cardType(x, i, 'Artifact')))
        for (const i of x.choose('Untap up to three lands or artifacts', tapped, { min: 0, max: 3 })) x.untap(i)
      }),
    ],
  },
  {
    num: '094', // Germa Clone Decanting
    text: "You may put a creature card from your hand onto the battlefield. If you do, sacrifice it at the beginning of the next end step unless you pay its mana cost reduced by up to {2}. A creature put onto the battlefield this way is a Clone in addition to its other types.",
    abilities: [
      spell('Put a creature card from your hand onto the battlefield', (x) => {
        const c = putFromHand(x, x.me, 'You may put a creature card from your hand onto the battlefield', (i) => isCreatureCard(x, i))
        if (!c) return
        x.addTypes(c, ['Clone'])
        x.delay('nextEndStep', 'clonePay', { iid: c })
      }),
      {
        id: 'clonePay',
        kind: 'delayed',
        label: 'Pay for the Clone or sacrifice it',
        effect: (x) => {
          const c = x.data.iid as string
          if (x.inst(c)?.zone !== 'battlefield') return
          if (x.may(`Pay ${x.name(c)}'s mana cost (reduced by up to {2}) to keep it?`, ctl(x, c))) x.log(`${pname(x, ctl(x, c))} paid to keep ${x.name(c)}`)
          else x.sacrifice(c)
        },
      },
    ],
  },
  {
    num: '095', // Hattori, Lucci's Pigeon
    text: "Flash, flying. If an opponent would draw a card except the first one they draw in each of their draw steps, instead you create a Treasure token.",
    statics: [{ applies: () => false, replaceOpponentDraw: true }],
  },
  {
    num: '096', // Iceburg, Galley-La Mayor
    text: "Artifact and Vehicle spells you cast cost {1} less to cast. When Iceburg enters, look at the top five cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on the bottom in any order.",
    costMod: (spell, caster, x) => (caster === x.me && (cardType(x, spell, 'Artifact') || cardType(x, spell, 'Vehicle')) ? -1 : 0),
    abilities: [etb('Look at the top five for an artifact', (x) => lookTopPick(x, 5, 'You may reveal an artifact card', (i) => cardType(x, i, 'Artifact')))],
  },
  {
    num: '097', // Ito Ito Puppet Strings
    text: "Enchant creature. You control enchanted creature.",
    abilities: [
      spell('Enchant creature', () => {}, (x) => void x.target('Enchant target creature', x.creatures())),
      etb('Gain control of the enchanted creature', (x) => {
        const t = String(x.inst(x.self)?.memo?.targets ?? '').split(',')[0]
        if (!t || x.inst(t)?.zone !== 'battlefield') return
        x.attach(x.self, t)
        x.gainControl(t, x.me)
      }),
      trig('leaves', 'Control of the creature returns', (e, x) => e.type === 'leaves' && e.iid === x.self, (x) => {
        const lki = x.event?.type === 'leaves' ? x.event.lki : undefined
        const t = String(lki?.memo?.targets ?? '').split(',')[0]
        const c = t ? x.inst(t) : undefined
        if (t && c?.zone === 'battlefield' && c.controller !== c.owner) x.gainControl(t, c.owner)
      }),
    ],
  },
  {
    num: '098', // Kenbunshoku: Future Sight
    text: "Haki Pitch: You may exile a Haki card from your hand rather than pay this spell's mana cost. Counter target spell. Scry 1.",
    abilities: [
      {
        id: 'hakiPitch',
        kind: 'castOption',
        label: 'Cast with Haki Pitch (exile a Haki card instead of paying)',
        cost: 'Exile a Haki card from your hand',
        zones: ['hand'],
        pay: (x) => {
          const haki = x.zone(x.me, 'hand').filter((i) => i !== x.self && x.is(i, 'Haki'))
          const [c] = x.choose('Haki Pitch: exile a Haki card from your hand', haki, { reveal: haki })
          if (!c) throw new Error('no other Haki card in hand')
          x.exile(c)
          x.memo(x.self, 'hakiPitched', true)
        },
      },
      spell('Counter target spell; scry 1', (x) => {
        counterIt(x, tgt(x))
        x.scry(x.me, 1)
      }, targetSpell('Counter target spell')),
    ],
  },
  {
    num: '099', // Kenbunshoku: Read the Future
    text: "Haki pitch. Counter target noncreature spell.",
    abilities: [spell('Counter target noncreature spell', (x) => void counterIt(x, tgt(x)), targetSpell('Counter target noncreature spell', (i, x) => !isCreatureCard(x, i)))],
  },
  {
    num: '100', // Kokoro, Sea Train Conductor
    text: "{T}: Target Vehicle becomes an artifact creature until end of turn. Whenever a Vehicle you control deals combat damage to a player, draw a card.",
    abilities: [
      tapAbility('crew', 'Target Vehicle becomes an artifact creature until end of turn', '{T}', (x) => {
        const t = x.target('Target Vehicle', x.battlefield().filter((i) => vehicleOf(x, i)))
        if (t) {
          x.addTypes(t, ['Artifact', 'Creature'], true)
          x.log(`${x.name(t)} becomes an artifact creature until end of turn`)
        }
      }),
      trig('vehicleHit', 'Draw a card', (e, x) => e.type === 'combatDamage' && e.target === 'player' && e.controller === x.me && vehicleOf(x, e.iid), (x) => x.draw(x.me, 1)),
    ],
  },
  {
    num: '101', // Kuzan, Aokiji
    text: "Flash, Intangible. When Kuzan enters, tap up to two target permanents. They don't untap during their controllers' next untap step.",
    abilities: [
      etb('Tap up to two permanents; they stay tapped next untap', (x) => {
        const first = x.target('Tap up to two target permanents (first)', x.battlefield().filter((i) => i !== x.self), { optional: true })
        if (!first) return
        freeze(x, first)
        const second = x.target('Tap a second target permanent', x.battlefield().filter((i) => i !== x.self && i !== first), { optional: true })
        if (second) freeze(x, second)
      }),
    ],
  },
  {
    num: '102', // Laboon, the Waiting Whale
    text: "As an additional cost to cast this spell, exile six cards from your graveyard. Hexproof. At the beginning of each opponent's upkeep, scry 1.",
    keywords: ['hexproof'],
    abilities: [
      spell('Laboon', () => {}, (x) => {
        const gy = x.zone(x.me, 'graveyard')
        const ex = x.choose('Additional cost: exile six cards from your graveyard', gy, { min: Math.min(6, gy.length), max: 6 })
        for (const i of ex) x.exile(i)
        if (ex.length < 6) x.log(`Laboon: only ${ex.length} cards to exile — check the cost`)
      }),
      trig('upkeep', 'Scry 1', oppUpkeep, (x) => x.scry(x.me, 1)),
    ],
  },
  {
    num: '103', // Lilith's Blueprint
    text: "Affinity for artifacts. Draw three cards.",
    abilities: [spell('Draw three cards', (x) => x.draw(x.me, 3))],
  },
  {
    num: '104', // Log Pose Check
    text: "Scry 2, then draw a card.",
    abilities: [
      spell('Scry 2, then draw', (x) => {
        x.scry(x.me, 2)
        x.draw(x.me, 1)
      }),
    ],
  },
  {
    num: '105', // Log Pose Reading
    text: "Look at the top three cards of your library. Put them back in any order, or shuffle. Draw a card.",
    abilities: [
      spell('Look at the top three, reorder or shuffle; draw', (x) => {
        const top = x.zone(x.me, 'library').slice(0, 3)
        if (x.mode('Log Pose Reading', ['Put them back in any order', 'Shuffle your library']) === 1) {
          x.shuffle(x.me)
          x.log(`${pname(x, x.me)} shuffled their library`)
        } else {
          const a = x.arrange('Put them back in any order', top, ['top'])
          const lib = x.state.players[x.me].zones
          lib.library = [...a.top, ...lib.library.filter((i) => !a.top.includes(i))]
          x.log(`${pname(x, x.me)} reordered the top three cards`)
        }
        x.draw(x.me, 1)
      }),
    ],
  },
  {
    num: '106', // Log Pose Search
    text: "Search your library for an instant or sorcery card, reveal it, then shuffle and put that card on top.",
    abilities: [spell('Search for an instant or sorcery; put it on top', (x) => void x.search(x.me, 'Search for an instant or sorcery card', (i) => isInstantOrSorcery(x, i), { to: 'top', reveal: true }))],
  },
  {
    num: '107', // Mantra Interruption
    text: "Counter target activated or triggered ability. Draw a card.",
    reminders: ['Counter the ability by hand: undo or ignore its effect (triggered abilities resolve on their own)'],
    abilities: [spell('Counter target activated or triggered ability; draw', (x) => {
      x.log('Mantra Interruption: counter the ability by hand')
      x.draw(x.me, 1)
    })],
  },
  {
    num: '108', // Miss Goldenweek, Color Trap
    text: "Flash. When Miss Goldenweek enters, choose one — Tap up to two target creatures. They don't untap during their controllers' next untap steps; or counter target spell with mana value 2 or less.",
    abilities: [
      etb('Choose one: tap up to two creatures, or counter a cheap spell', (x) => {
        if (x.mode('Choose one', ["Tap up to two target creatures; they don't untap next time", 'Counter target spell with mana value 2 or less']) === 1) {
          const t = x.target('Counter target spell with mana value 2 or less', stackSpells(x).filter((i) => mv(x, i) <= 2))
          counterIt(x, t)
          return
        }
        const a = x.target('Tap up to two target creatures (first)', x.creatures(), { optional: true })
        if (!a) return
        freeze(x, a)
        const b = x.target('Second creature', x.creatures().filter((i) => i !== a), { optional: true })
        if (b) freeze(x, b)
      }),
    ],
  },
  {
    num: '111', // Mr. 3, Candle Artist
    text: "{2}: Create a token copy of target artifact you control. Sacrifice it at the beginning of the next end step. Activate only during your turn.",
    abilities: [
      act('copy', 'Token copy of an artifact you control (sacrifice it at end step)', '{2}, only during your turn', (x) => {
        if (x.activePlayer() !== x.me) return x.log('Mr. 3: only during your turn')
        const t = x.target('Copy target artifact you control', x.battlefield(x.me).filter((i) => cardType(x, i, 'Artifact')))
        if (!t) return
        sacrificeAtEnd(x, x.tokenCopy(x.me, t))
      }),
      sacrificeLater,
    ],
  },
  {
    num: '112', // Neptune, King of Fishman Island
    text: "When Neptune enters, create a 3/3 blue Sea Serpent token. Sea Serpents you control have hexproof.",
    statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.is(i, 'Sea Serpent'), keywords: ['hexproof'] }],
    abilities: [etb('Create a 3/3 Sea Serpent', (x) => void x.token(x.me, SEA_SERPENT('3/3')))],
  },
  {
    num: '113', // Observation Haki: Dodge
    text: "Haki pitch. Counter target spell.",
    abilities: [spell('Counter target spell', (x) => void counterIt(x, tgt(x)), targetSpell('Counter target spell'))],
  },
  {
    num: '114', // Ohara Archaeologist
    text: "When this enters, look at the top three cards of your library. Put one into your hand and the rest into your graveyard.",
    abilities: [etb('Top three: one to hand, the rest to the graveyard', (x) => lookTopPick(x, 3, 'Put one into your hand', () => true, 'graveyard', true))],
  },
  {
    num: '115', // Ohara's Last Knowledge
    text: "Target player draws three cards. Then that player may put an instant or sorcery card from their graveyard in their library, then shuffle.",
    abilities: [
      spell(
        'Target player draws three; may put an instant or sorcery from their graveyard into their library',
        (x) => {
          const t = tgt(x)
          if (!t) return
          const p = x.playerOf(t)
          x.draw(p, 3)
          const opts = x.zone(p, 'graveyard').filter((i) => isInstantOrSorcery(x, i))
          const [c] = x.choose('You may put an instant or sorcery card from your graveyard into your library', opts, { min: 0, max: 1, decider: p })
          if (c) {
            x.move(c, 'library')
            x.shuffle(p)
            x.log(`${pname(x, p)} put ${x.name(c)} into their library and shuffled`)
          }
        },
        (x) => void x.target('Target player draws three cards', playerTargets),
      ),
    ],
  },
  {
    num: '116', // Ohara's Tree of Knowledge
    text: "Delve. Draw three cards. This spell can't be countered.",
    reminders: ["This spell can't be countered"],
    abilities: [spell('Draw three cards', (x) => x.draw(x.me, 3))],
  },
  {
    num: '117', // Otohime, Mermaid Queen
    text: "When Otohime enters, return target nonland permanent to its owner's hand. Whenever you cast a spell from your hand with flash, scry 1.",
    abilities: [
      etb('Return a nonland permanent to its owner’s hand', (x) => {
        const t = x.target('Return target nonland permanent to its owner’s hand', nonlandPerm(x).filter((i) => i !== x.self))
        if (t) x.bounce(t)
      }),
      trig('flash', 'Scry 1', (e, x) => e.type === 'cast' && e.controller === x.me && e.from === 'hand' && /(^|\.\s|,\s)Flash\b/i.test(x.card(e.iid)?.text ?? ''), (x) => x.scry(x.me, 1)),
    ],
  },
  {
    num: '118', // Professor Clover, Ohara's Head
    text: "When Clover enters, shuffle the Power Nine into your library. Whenever you cast a noncreature spell, scry 1. Whenever you draw your third card each turn, put two +1/+1 counters on Clover. He gains flying for as long as he has a +1/+1 counter on him.",
    statics: [{ applies: (i, x) => i === x.self && !!x.inst(i)?.counters['+1/+1'], keywords: ['flying'] }],
    abilities: [
      etb('Shuffle the Power Nine into your library', (x) => x.conjurePowerNine(x.me)),
      trig('noncreature', 'Scry 1', youCast((i, x) => !isCreatureCard(x, i)), (x) => x.scry(x.me, 1)),
      trig('thirdDraw', 'Two +1/+1 counters', (e, x) => e.type === 'draw' && e.player === x.me && x.turnFlag(`draws:${x.me}`) === 3, (x) => x.counters(x.self, '+1/+1', 2)),
    ],
  },
  {
    num: '119', // Punk Records Download
    text: "As an additional cost, sacrifice an artifact. Search your library for an artifact card, put it onto the battlefield, then shuffle. If you sacrificed a nontoken artifact, draw a card.",
    abilities: [
      spell(
        'Search for an artifact and put it onto the battlefield',
        (x) => {
          x.search(x.me, 'Search for an artifact card', (i) => cardType(x, i, 'Artifact'), { to: 'battlefield' })
          if (x.inst(x.self)?.memo?.sacNontoken) x.draw(x.me, 1)
        },
        (x) => {
          const arts = x.battlefield(x.me).filter((i) => cardType(x, i, 'Artifact'))
          const [a] = x.choose('Additional cost: sacrifice an artifact', arts)
          if (!a) return x.log('Punk Records Download: no artifact to sacrifice — check the cost')
          if (!x.inst(a)?.isToken) x.memo(x.self, 'sacNontoken', true)
          x.sacrifice(a)
        },
      ),
    ],
  },
  {
    num: '120', // Pythagoras, Elbaph Genius
    text: "Flying. When Pythagoras enters, draw two cards, then discard a card.",
    abilities: [etb('Draw two, then discard one', (x) => loot(x, 2, 1))],
  },
  {
    num: '121', // Read the Poneglyph
    text: "Delve. Look at the top seven cards of your library. Put two into your hand, one on top of your library, and the rest into your graveyard.",
    abilities: [
      spell('Top seven: two to hand, one on top, the rest to the graveyard', (x) => {
        const top = x.zone(x.me, 'library').slice(0, 7)
        const hand = x.choose('Put two into your hand', top, { min: Math.min(2, top.length), max: 2, reveal: top })
        const left = top.filter((i) => !hand.includes(i))
        const [onTop] = x.choose('Put one on top of your library', left, { min: Math.min(1, left.length), max: 1, reveal: left })
        for (const i of hand) x.move(i, 'hand')
        for (const i of left.filter((i) => i !== onTop)) x.move(i, 'graveyard')
        if (onTop) {
          const lib = x.state.players[x.me].zones
          lib.library = [onTop, ...lib.library.filter((i) => i !== onTop)]
        }
        x.log(`${pname(x, x.me)} put two cards into hand, one on top and ${Math.max(0, left.length - 1)} into the graveyard`)
      }),
    ],
  },
  {
    num: '122', // Sea King of the Calm Belt
    text: "Delve. Hexproof. Whenever Sea King of the Calm Belt attacks, return up to one target nonland permanent to its owner's hand. Islandcycling {2}.",
    keywords: ['hexproof'],
    abilities: [
      trig('attack', 'Return up to one nonland permanent', attacksSelf, (x) => {
        const t = x.target('Return up to one target nonland permanent to its owner’s hand', nonlandPerm(x), { optional: true })
        if (t) x.bounce(t)
      }),
      act(
        'islandcycling',
        'Islandcycling: discard this, search for an Island',
        '{2}',
        (x) => void x.search(x.me, 'Search for an Island card', (i) => x.is(i, 'Island'), { to: 'hand', reveal: true }),
        {
          zone: 'hand',
          pay: (x) => {
            x.move(x.self, 'graveyard')
            x.log(`${pname(x, x.me)} cycled Sea King of the Calm Belt`)
          },
        },
      ),
    ],
  },
  {
    num: '123', // Sea Prism Barrier
    text: "Counter target creature spell. Scry 1.",
    abilities: [
      spell('Counter target creature spell; scry 1', (x) => {
        counterIt(x, tgt(x))
        x.scry(x.me, 1)
      }, targetSpell('Counter target creature spell', (i, x) => isCreatureCard(x, i))),
    ],
  },
  {
    num: '124', // Sea Train Puffing Tom
    text: "Flash. Whenever a creature you control deals combat damage to a player, draw a card. When Puffing Tom dies, if it was a creature, return it to the battlefield under its owner's control. It's an artifact, not a creature.",
    statics: [{ applies: (i, x) => i === x.self && !!x.inst(i)?.memo?.notCreature, notCreature: true }],
    abilities: [
      trig('hit', 'Draw a card', (e, x) => e.type === 'combatDamage' && e.target === 'player' && e.controller === x.me && isCreatureCard(x, e.iid), (x) => x.draw(x.me, 1)),
      trig('dies', 'Return as an artifact, not a creature', diesSelf, (x) => {
        const lki = x.event?.type === 'leaves' ? x.event.lki : undefined
        if (lki?.memo?.notCreature || x.inst(x.self)?.zone !== 'graveyard') return
        x.returnCard(x.self, 'battlefield', { controller: x.inst(x.self)!.owner })
        x.memo(x.self, 'notCreature', true)
      }),
    ],
  },
  {
    num: '125', // Señor Pink, Hard-Boiled
    text: "Sui Sui: Señor Pink can't be blocked. Whenever he deals combat damage to a player, that player discards a card.",
    keywords: ["can't be blocked"],
    abilities: [trig('hit', 'That player discards a card', combatDamagePlayerSelf, (x) => void x.discard(x.opp, 1))],
  },
  {
    num: '126', // Shakuyaku, Information Broker
    text: "When Shakky enters, look at target opponent's hand and choose a nonland card name. Spells with the chosen name can't be cast as long as Shakky remains on the battlefield.",
    reminders: ["Spells with the chosen name can't be cast while Shakky remains"],
    abilities: [
      etb("Look at an opponent's hand and name a nonland card", (x) => {
        const hand = x.zone(x.opp, 'hand')
        const named = x.choose("Choose a nonland card name (spells with that name can't be cast)", hand.filter((i) => !x.is(i, 'Land')), { reveal: hand })
        const n = named[0] ? x.name(named[0]) : ''
        if (!n) return x.log("Shakky: no nonland card in the opponent's hand")
        x.note(x.self, `Named: ${n}`)
        x.log(`Shakky named ${n}: spells with that name can't be cast while she remains`)
      }),
    ],
  },
  {
    num: '127', // Shambles Reversal
    text: "Counter target spell. At the beginning of your next main phase, add mana equal to its mana value in any combination of that spell's colors (colorless if it had none).",
    abilities: [
      spell('Counter target spell; add mana at your next main phase', (x) => {
        const t = tgt(x)
        if (!t || x.inst(t)?.zone !== 'stack') return
        const n = mv(x, t)
        const colors = x.card(t)?.color ?? ''
        counterIt(x, t)
        x.delay('yourNextMain1', 'mana', { n, colors })
      }, targetSpell('Counter target spell')),
      {
        id: 'mana',
        kind: 'delayed',
        label: 'Add mana (Shambles Reversal)',
        effect: (x) => x.log(`Shambles Reversal: ${pname(x, x.me)} adds ${x.data.n} mana in any combination of ${x.data.colors ? `{${String(x.data.colors).split('').join('}/{')}}` : 'colorless'}`),
      },
    ],
  },
  {
    num: '128', // Shiki, the Golden Lion
    text: "Loyalty 4. +1: Fuwa Fuwa — Tap target nonland permanent. It doesn't untap during its controller's next untap step. −2: Shiki deals 3 damage to any target. −7: You get an emblem with \"At the beginning of each opponent's upkeep, that player sacrifices a land.\"",
    abilities: [
      loyalty(1, "Fuwa Fuwa: tap a nonland permanent; it doesn't untap next time", (x) => {
        const t = x.target('Tap target nonland permanent', nonlandPerm(x))
        if (t) freeze(x, t)
      }),
      loyalty(-2, '3 damage to any target', (x) => {
        const t = x.target('Shiki deals 3 damage to any target', anyTarget(x))
        if (t) x.damage(t, 3)
      }),
      loyalty(-7, 'Emblem: each opponent sacrifices a land each upkeep', (x) => x.emblem(x.me)),
    ],
    emblem: {
      text: "At the beginning of each opponent's upkeep, that player sacrifices a land.",
      abilities: [
        trig('land', 'That player sacrifices a land', oppUpkeep, (x) => {
          const lands = x.battlefield(x.opp).filter((i) => x.is(i, 'Land'))
          const [l] = x.choose('Sacrifice a land', lands, { decider: x.opp })
          if (l) x.sacrifice(l)
        }),
      ],
    },
  },
  {
    num: '129', // Shirahoshi's Command
    text: "Choose two: counter target spell; return target nonland permanent to its owner's hand; tap all creatures your opponents control; draw a card.",
    abilities: [
      spell(
        "Shirahoshi's Command",
        (x) => {
          const modes = String(x.inst(x.self)?.memo?.modes ?? '').split(',').map(Number)
          const ts = [...x.targets]
          for (const m of modes) {
            if (m === 0) counterIt(x, ts.shift())
            if (m === 1) {
              const t = ts.shift()
              if (t && x.inst(t)?.zone === 'battlefield') x.bounce(t)
            }
            if (m === 2) for (const i of x.creatures(x.opp)) x.tap(i)
            if (m === 3) x.draw(x.me, 1)
          }
        },
        (x) => {
          const labels = ['Counter target spell', 'Return target nonland permanent to its owner’s hand', 'Tap all creatures your opponents control', 'Draw a card']
          const a = x.mode('Choose the first mode', labels)
          const restIdx = labels.map((_, i) => i).filter((i) => i !== a)
          const b = restIdx[x.mode('Choose the second mode', restIdx.map((i) => labels[i]!))]!
          const modes = [a, b].sort()
          x.memo(x.self, 'modes', modes.join(','))
          for (const m of modes) {
            if (m === 0) x.target('Counter target spell', stackSpells(x))
            if (m === 1) x.target('Return target nonland permanent', nonlandPerm(x))
          }
        },
      ),
    ],
  },
  {
    num: '130', // Shirahoshi, Mermaid Princess
    text: "Loyalty 3. +1: Look at the top two cards of your library. Put one into your hand and the other into your graveyard. −3: Create a 4/4 blue Sea Serpent creature token.",
    abilities: [
      loyalty(1, 'Top two: one to hand, the other to the graveyard', (x) => lookTopPick(x, 2, 'Put one into your hand', () => true, 'graveyard', true)),
      loyalty(-3, 'Create a 4/4 Sea Serpent', (x) => void x.token(x.me, SEA_SERPENT('4/4'))),
    ],
  },
  {
    num: '131', // The Great Flood
    text: "Return all permanents to their owners' hands. Then each player may put a land card from their hand onto the battlefield tapped.",
    abilities: [
      spell('Return all permanents to hand; each player may put a land onto the battlefield tapped', (x) => {
        for (const i of x.battlefield()) x.move(i, 'hand')
        x.log('All permanents were returned to their owners’ hands')
        for (const p of [x.me, x.opp] as P[]) putFromHand(x, p, 'You may put a land card from your hand onto the battlefield tapped', (i) => x.is(i, 'Land'), { tapped: true })
      }),
    ],
  },
  {
    num: '132', // Tidal Season
    text: "Add {U}{U}{U}. Draw a card at the beginning of the next turn's upkeep.",
    abilities: [
      spell('Add {U}{U}{U}; draw at the next upkeep', (x) => {
        x.addMana(x.me, manaOf('U', 3))
        x.delay('nextUpkeep', 'draw')
      }),
      { id: 'draw', kind: 'delayed', label: 'Draw a card (Tidal Season)', effect: (x) => x.draw(x.me, 1) },
    ],
  },
  {
    num: '133', // Toki's Delay
    text: "Counter target spell. Put it on top of its owner's library instead of into that player's graveyard.",
    abilities: [
      spell('Counter target spell; put it on top of its owner’s library', (x) => {
        const t = tgt(x)
        if (!counterIt(x, t) || !t) return
        x.move(t, 'library', { position: 'top' })
        x.log(`${x.name(t)} was put on top of its owner's library`)
      }, targetSpell('Counter target spell')),
    ],
  },
  {
    num: '134', // Toki's Echo
    text: "Return all nonland permanents your opponents control with mana value 3 or less to their owners' hands.",
    abilities: [spell("Return opponents' nonland permanents with mana value 3 or less", (x) => nonlandPerm(x, x.opp).filter((i) => mv(x, i) <= 3).forEach((i) => x.bounce(i)))],
  },
  {
    num: '135', // Toki's Time Leap
    text: "Exile Time Leap. Each player shuffles their hand and graveyard into their library, then draws seven cards. You untap up to six lands.",
    abilities: [
      spell('Exile it; each player shuffles hand and graveyard in and draws seven; untap up to six lands', (x) => {
        x.move(x.self, 'exile')
        wheel(x)
        const lands = x.battlefield(x.me).filter((i) => x.is(i, 'Land') && x.inst(i)?.tapped)
        for (const l of x.choose('Untap up to six lands', lands, { min: 0, max: 6 })) x.untap(l)
      }),
    ],
  },
  {
    num: '136', // Toki's Time-Time Fruit
    text: "Take an extra turn after this one. Exile Toki's Time-Time Fruit with four time counters on it. At the beginning of your upkeep, remove a time counter from it. When the last is removed, return it to your hand.",
    abilities: [
      spell('Take an extra turn; exile it with four time counters', (x) => {
        x.extraTurn(x.me)
        x.move(x.self, 'exile')
        x.counters(x.self, 'time', 4)
      }),
      trig(
        'time',
        'Remove a time counter',
        yourUpkeep,
        (x) => {
          x.counters(x.self, 'time', -1)
          if (!x.inst(x.self)?.counters.time) x.returnCard(x.self, 'hand')
        },
        { zones: ['exile'] },
      ),
    ],
  },
  {
    num: '137', // Tom, Legendary Shipwright
    text: "{1}{U}, {T}: You may put an artifact card from your hand onto the battlefield.",
    abilities: [tapAbility('artifact', 'Put an artifact card from your hand onto the battlefield', '{1}{U}, {T}', (x) => void putFromHand(x, x.me, 'You may put an artifact card from your hand onto the battlefield', (i) => cardType(x, i, 'Artifact')))],
  },
  {
    num: '138', // Ursus Bubble
    text: "Return target nonland permanent an opponent controls to its owner's hand. Its owner can't cast spells with that name until your next turn. Overload {6}{U}.",
    reminders: ["Its owner can't cast spells with that name until your next turn"],
    abilities: [
      {
        id: 'overload',
        kind: 'castOption',
        label: 'Cast with overload',
        cost: '{6}{U}',
        zones: ['hand'],
        after: (x) => {
          x.memo(x.self, 'overload', true)
        },
      },
      spell(
        'Return a nonland permanent an opponent controls',
        (x) => {
          if (x.inst(x.self)?.memo?.overload) return nonlandPerm(x, x.opp).forEach((i) => x.bounce(i))
          const t = tgt(x)
          if (t) x.bounce(t)
        },
        (x) => {
          if (x.inst(x.self)?.memo?.overload) return
          x.target('Return target nonland permanent an opponent controls', nonlandPerm(x, x.opp))
        },
      ),
    ],
  },
  {
    num: '139', // Vander Decken IX
    text: "Hexproof. Whenever Vander Decken IX deals combat damage to a player, that player returns a creature they control to its owner's hand.",
    abilities: [
      trig('hit', 'That player returns a creature they control to hand', combatDamagePlayerSelf, (x) => {
        const [c] = x.choose('Return a creature you control to its owner’s hand', x.creatures(x.opp), { decider: x.opp })
        if (c) x.bounce(c)
      }),
    ],
  },
  {
    num: '140', // Vegapunk's Six Satellites
    text: "When this enters, create three 1/1 colorless Satellite artifact creature tokens with flying. At the beginning of your upkeep, if you control fewer than six Satellites, create a Satellite token.",
    abilities: [
      etb('Create three Satellites', (x) => void x.token(x.me, tok('Satellite', 'Artifact Creature — Satellite', '1/1', 'Flying'), 3)),
      trig('upkeep', 'Create a Satellite', (e, x) => yourUpkeep(e, x) && x.battlefield(x.me).filter((i) => x.is(i, 'Satellite')).length < 6, (x) =>
        void x.token(x.me, tok('Satellite', 'Artifact Creature — Satellite', '1/1', 'Flying')),
      ),
    ],
  },
  {
    num: '141', // Vegapunk, Punk Records
    text: "Artifact spells you cast cost {1} less. Whenever an artifact enters under your control, draw a card if it's the first artifact this turn; otherwise scry 1.",
    costMod: (spell, caster, x) => (caster === x.me && cardType(x, spell, 'Artifact') ? -1 : 0),
    abilities: [
      trig('artifact', 'Draw (first artifact this turn) or scry 1', (e, x) => e.type === 'enters' && e.controller === x.me && cardType(x, e.iid, 'Artifact'), (x) => {
        if (x.bumpTurnFlag(`vegapunk:${x.self}`) === 1) x.draw(x.me, 1)
        else x.scry(x.me, 1)
      }),
    ],
  },
  {
    num: '142', // Vinsmoke Judge, Germa King
    text: "When Judge enters, each player may put an artifact, creature, enchantment, or land card from their hand onto the battlefield.",
    abilities: [
      etb('Each player may put a permanent card from hand onto the battlefield', (x) => {
        for (const p of [x.me, x.opp] as P[]) putFromHand(x, p, 'You may put an artifact, creature, enchantment or land card from your hand onto the battlefield', (i) => /\b(Artifact|Creature|Enchantment|Land)\b/.test(x.card(i)?.type ?? (x.inst(i)?.basic ? 'Land' : '')))
      }),
    ],
  },
  {
    num: '143', // Void Century Reset
    text: "Each player shuffles their hand and graveyard into their library, then draws seven cards.",
    abilities: [spell('Each player shuffles hand and graveyard in, draws seven', (x) => wheel(x))],
  },
  {
    num: '144', // Weatheria Downpour
    text: "You may return two Islands you control to their owner's hand rather than pay this spell's mana cost. Draw two cards.",
    abilities: [returnIslands(2), spell('Draw two cards', (x) => x.draw(x.me, 2))],
  },
  {
    num: '145', // Weatheria's Forecast
    text: "Storm. Exile the top card of your library. You may cast that card without paying its mana cost.",
    preview: stormPreview,
    abilities: [
      spell('Exile the top card; you may cast it free', (x) => {
        const top = x.zone(x.me, 'library')[0]
        if (!top) return
        x.move(top, 'exile')
        x.log(`${pname(x, x.me)} exiled ${x.name(top)}`)
        if (x.is(top, 'Land')) return
        if (x.may(`Cast ${x.name(top)} without paying its mana cost?`)) {
          x.move(top, 'stack')
          x.log(`${pname(x, x.me)} cast ${x.name(top)} without paying its mana cost`)
        }
      }),
      storm,
    ],
  },
  {
    num: '146', // Wiretap Den Den
    text: "Look at target player's hand and the top card of their library. Draw a card.",
    abilities: [
      spell(
        'Look at a player’s hand and top card; draw',
        (x) => {
          const t = tgt(x)
          if (t) {
            const p = x.playerOf(t)
            const seen = [...x.zone(p, 'hand'), ...x.zone(p, 'library').slice(0, 1)]
            x.look(`${pname(x, p)}'s hand and the top card of their library`, seen)
            x.log(`${pname(x, x.me)} looked at ${pname(x, p)}'s hand and top card`)
          }
          x.draw(x.me, 1)
        },
        (x) => void x.target('Target player', playerTargets),
      ),
    ],
  },
]
