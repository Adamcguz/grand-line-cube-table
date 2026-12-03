// Colorless artifact cards (Milestone 6, batch 7). `text` is the card's text when the script was written.

import type { GameEvent, P } from '../../game'
import { act, anyTarget, attacksSelf, bothPlayers, dies, entersSelf, etb, loyalty, makeMana, mv, nakama, tapAbility, trig, youCast, yourMain1, yourUpkeep } from '../dsl'
import type { Ability, Ctx, ReadCtx, Script } from '../types'
import { cardType, counterIt, exileLater, isCreatureCard, lookTopPick, nonlandPerm, pickTargets, pname, putFromHand, tok } from './common'

const equippedHost = (x: ReadCtx) => x.attachedTo(x.self)
const isEquipped = (iid: string, x: ReadCtx) => equippedHost(x) === iid
const sacSelf = (x: Ctx) => x.sacrifice(x.self)
const isBasic = (x: ReadCtx, i: string) => !!x.inst(i)?.basic || /\bBasic\b/.test(x.card(i)?.type ?? '')
const isColored = (x: ReadCtx, i: string) => !!(x.card(i)?.color || x.inst(i)?.spec?.color)
const creatureOrPw = (x: ReadCtx, p?: P) => x.battlefield(p).filter((i) => x.derived(i).isCreature || cardType(x, i, 'Planeswalker'))
/** "Whenever equipped creature deals combat damage to a player" */
const equippedHitsPlayer = (e: GameEvent, x: ReadCtx) => e.type === 'combatDamage' && e.target === 'player' && e.iid === equippedHost(x)
/** A Vivre Card: draw when its named legend enters under your control. */
const vivre = (num: string, who: string, text: string): Script => ({
  num,
  text,
  abilities: [trig('legend', `Draw a card (${who} entered)`, (e, x) => e.type === 'enters' && e.controller === x.me && x.name(e.iid) === who, (x) => x.draw(x.me, 1))],
})
const enterWith = (kind: string, n: number) => trig(`replace${kind}`, `Enters with ${n} ${kind} counters`, entersSelf, (x) => x.counters(x.self, kind, n))
/** "Equip Samurai {0}" and similar: attach to a creature of a type. */
const equipType = (type: string, cost: string): Ability =>
  act(`equip${type}`, `Equip ${type}`, cost, (x) => {
    const t = x.target(`Equip ${type}: choose a ${type} you control`, x.creatures(x.me).filter((i) => x.is(i, type)))
    if (t) x.attach(x.self, t)
  })

export const artifactScripts: Script[] = [
  {
    num: '431', // Adam Wood
    text: "{T}: Add {C}{C}. Spend this mana only to cast artifact spells or to crew Vehicles. Artifact creatures you control get +0/+1.",
    reminders: ['Spend its mana only to cast artifact spells or to crew Vehicles'],
    statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.derived(i).isCreature && cardType(x, i, 'Artifact'), toughness: 1 }],
  },
  {
    num: '432', // Calm Belt Barrier
    text: "Creatures with power 4 or greater don't untap during their controllers' untap steps.",
    abilities: [
      trig('end', "Creatures with power 4 or greater don't untap", (e) => e.type === 'phase' && e.phase === 'end', (x) => {
        const big = x.creatures().filter((i) => x.derived(i).power >= 4)
        for (const i of big) x.noUntap(i)
        if (big.length) x.log(`Calm Belt Barrier: ${big.map((i) => x.name(i)).join(', ')} won't untap`)
      }),
    ],
  },
  {
    num: '433', // Den Den Mushi Fleet Signal
    text: "Den Den Mushi Fleet Signal enters with two charge counters on it. At the beginning of your upkeep, you may put a charge counter on Den Den Mushi Fleet Signal. {T}: You may put a creature card with mana value equal to the number of charge counters from your hand onto the battlefield.",
    abilities: [
      enterWith('charge', 2),
      trig('upkeep', 'Put a charge counter on it', yourUpkeep, (x) => x.counters(x.self, 'charge', 1), { optional: true }),
      tapAbility('signal', 'Put a creature with mana value equal to its charge counters from your hand', '{T}', (x) => {
        const n = x.inst(x.self)?.counters.charge ?? 0
        putFromHand(x, x.me, `You may put a creature card with mana value ${n} from your hand onto the battlefield`, (i) => isCreatureCard(x, i) && mv(x, i) === n)
      }),
    ],
  },
  {
    num: '434', // Egghead Assembly Line
    text: "{3}: Untap. {2}, {T}: Create a 1/1 Drone artifact creature token. {1}, {T}, Sacrifice a Drone: Create a 1/1 flying Sky Drone. {T}, Sacrifice a Sky Drone: Create a 4/4 Pacifista Construct.",
    abilities: [
      act('untap', 'Untap Egghead Assembly Line', '{3}', (x) => x.untap(x.self)),
      tapAbility('drone', 'Create a 1/1 Drone', '{2}, {T}', (x) => void x.token(x.me, tok('Drone', 'Artifact Creature — Drone', '1/1'))),
      tapAbility('sky', 'Sacrifice a Drone: create a 1/1 flying Sky Drone', '{1}, {T}, Sacrifice a Drone', (x) => void x.token(x.me, tok('Sky Drone', 'Artifact Creature — Drone', '1/1', 'Flying')), {
        pay: (x) => {
          const [d] = x.choose('Sacrifice a Drone', x.battlefield(x.me).filter((i) => x.inst(i)?.spec?.name === 'Drone'))
          if (!d) throw new Error('no Drone to sacrifice')
          x.sacrifice(d)
        },
      }),
      tapAbility('pacifista', 'Sacrifice a Sky Drone: create a 4/4 Pacifista', '{T}, Sacrifice a Sky Drone', (x) => void x.token(x.me, tok('Pacifista', 'Artifact Creature — Construct', '4/4')), {
        pay: (x) => {
          const [d] = x.choose('Sacrifice a Sky Drone', x.battlefield(x.me).filter((i) => x.inst(i)?.spec?.name === 'Sky Drone'))
          if (!d) throw new Error('no Sky Drone to sacrifice')
          x.sacrifice(d)
        },
      }),
    ],
  },
  {
    num: '436', // Eternal Log Pose
    text: "You may play lands from your graveyard. Whenever a land enters under your control from your graveyard, scry 1.",
    reminders: ['You may play lands from your graveyard'],
    abilities: [trig('land', 'Scry 1', (e, x) => e.type === 'enters' && e.from === 'graveyard' && e.controller === x.me && x.is(e.iid, 'Land'), (x) => x.scry(x.me, 1))],
  },
  {
    num: '437', // Eternal Pose
    text: "When Eternal Pose enters, draw a card. {T}, Sacrifice Eternal Pose: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
    abilities: [
      etb('Draw a card', (x) => x.draw(x.me, 1)),
      tapAbility('fetch', 'Search for a basic land (tapped)', '{T}, Sacrifice', (x) => void x.search(x.me, 'Search for a basic land card', (i) => isBasic(x, i), { to: 'battlefield', tapped: true }), { pay: sacSelf }),
    ],
  },
  {
    num: '438', // Fish-Man Pearl
    text: "{T}: Add one mana of any color. When Fish-Man Pearl enters, scry 1.",
    abilities: [etb('Scry 1', (x) => x.scry(x.me, 1))],
  },
  {
    num: '439', // Flame Dial
    text: "{T}, Sacrifice Flame Dial: It deals 2 damage to any target. {1}, Sacrifice Flame Dial: Draw a card.",
    abilities: [
      tapAbility('fire', '2 damage to any target', '{T}, Sacrifice', (x) => {
        const t = x.target('Flame Dial deals 2 damage to any target', anyTarget(x))
        if (t) x.damage(t, 2)
      }, { pay: sacSelf }),
      act('draw', 'Draw a card', '{1}, Sacrifice', (x) => x.draw(x.me, 1), { pay: sacSelf }),
    ],
  },
  {
    num: '440', // Franky Shogun
    text: "Affinity for artifacts. Trample, ward {4}. When Franky Shogun enters, destroy target nonland permanent. Whenever another artifact enters under your control, put a +1/+1 counter on Franky Shogun. It can't be blocked this turn.",
    keywords: ['trample', 'ward'],
    reminders: ['Ward {4}'],
    abilities: [
      etb('Destroy target nonland permanent', (x) => {
        const t = x.target('Destroy target nonland permanent', nonlandPerm(x).filter((i) => i !== x.self))
        if (t) x.destroy(t)
      }),
      trig('artifact', "+1/+1 counter; can't be blocked this turn", (e, x) => e.type === 'enters' && e.controller === x.me && e.iid !== x.self && cardType(x, e.iid, 'Artifact'), (x) => {
        x.counters(x.self, '+1/+1', 1)
        x.pump(x.self, 0, 0, ["can't be blocked"])
      }),
    ],
  },
  {
    num: '443', // Golden Belfry of Shandora
    text: "{X}, {T}: Untap X target lands. If X is 3 or more, scry 2.",
    abilities: [
      tapAbility('untap', 'Untap X lands (scry 2 if X is 3 or more)', '{X}, {T}', (x) => {
        const n = x.xPaid() ?? x.number('X', 0, 10)
        const lands = pickTargets(x, `Untap up to ${n} target lands`, x.battlefield().filter((i) => x.is(i, 'Land')), n, 0)
        for (const l of lands) x.untap(l)
        if (n >= 3) x.scry(x.me, 2)
      }),
    ],
  },
  {
    num: '444', // Golden Den Den Mushi
    text: "{T}: Add {C}{C}. {6}, {T}, Sacrifice this: Buster Call — Destroy each nonland permanent your opponents control with mana value 2 or less.",
    abilities: [
      tapAbility('busterCall', "Buster Call: destroy each opposing nonland permanent with mana value 2 or less", '{6}, {T}, Sacrifice', (x) => nonlandPerm(x, x.opp).filter((i) => mv(x, i) <= 2).forEach((i) => x.destroy(i)), { pay: sacSelf }),
    ],
  },
  {
    num: '445', // Hogback's Operating Table
    text: "{1}, {T}, Sacrifice a creature: Draw a card.",
    abilities: [
      tapAbility('operate', 'Draw a card', '{1}, {T}, Sacrifice a creature', (x) => x.draw(x.me, 1), {
        pay: (x) => {
          const [c] = x.choose('Sacrifice a creature', x.creatures(x.me))
          if (!c) throw new Error('no creature to sacrifice')
          x.sacrifice(c)
        },
      }),
    ],
  },
  {
    num: '446', // Hogback's Stitch-Clamp
    text: "Equipped creature gets +1/-1. Whenever equipped creature dies, draw two cards. Equip {1}.",
    statics: [{ applies: isEquipped, power: 1, toughness: -1 }],
    abilities: [trig('dies', 'Draw two cards', (e, x) => e.type === 'leaves' && e.to === 'graveyard' && e.attached.includes(x.self), (x) => x.draw(x.me, 2))],
  },
  {
    num: '447', // Impact Dial
    text: "Impact Dial doesn't untap during your untap step. {T}: Add {C}{C}{C}. {4}: Untap Impact Dial. At the beginning of your upkeep, if Impact Dial is tapped, it deals 1 damage to you.",
    abilities: [
      trig('replaceNoUntap', "Doesn't untap during your untap step", entersSelf, (x) => {
        x.memo(x.self, 'lockedBy', x.self)
      }),
      act('untap', 'Untap Impact Dial', '{4}', (x) => x.untap(x.self)),
      trig('upkeep', '1 damage to you (it’s tapped)', (e, x) => yourUpkeep(e, x) && !!x.inst(x.self)?.tapped, (x) => x.damage(`player:${x.me}`, 1)),
    ],
  },
  {
    num: '448', // Jewel of the Golden Lion
    text: "Sacrifice this, Discard your hand: Add three mana of any one color. Activate only any time you could cast an instant.",
    abilities: [
      act('mana', 'Add three mana of any one color', 'Sacrifice this, Discard your hand', (x) => makeMana(x, 'Add three mana of any one color'), {
        mana: 'Add three mana of any one color',
        pay: (x) => {
          const hand = [...x.zone(x.me, 'hand')]
          x.sacrifice(x.self)
          for (const i of hand) x.move(i, 'graveyard')
          if (hand.length) x.log(`${pname(x, x.me)} discarded their hand`)
        },
      }),
    ],
  },
  { num: '449', text: "Noncreature spells cost {1} more to cast.", costMod: (spell, _caster, x) => (isCreatureCard(x, spell) ? 0 : 1) }, // Kairoseki Anchor
  {
    num: '450', // Kikoku, Law's Blade
    text: "Equipped creature gets +2/+2 and has protection from red and from blue. Whenever equipped creature deals combat damage to a player, return target nonland permanent that player controls to its owner's hand. Equip {2}.",
    statics: [{ applies: isEquipped, power: 2, toughness: 2, keywords: ['protection from red', 'protection from blue'] }],
    abilities: [
      trig('hit', 'Return a nonland permanent that player controls', equippedHitsPlayer, (x) => {
        const t = x.target('Return target nonland permanent that player controls to its owner’s hand', nonlandPerm(x, x.opp))
        if (t) x.bounce(t)
      }),
    ],
  },
  {
    num: '451', // Lifeboats of the Merry
    text: "Sacrifice Lifeboats of the Merry: Return target nontoken creature you control to its owner's hand. If it's a Straw-Hat, draw a card.",
    abilities: [
      act('save', 'Return a nontoken creature you control (draw if it’s a Straw-Hat)', 'Sacrifice', (x) => {
        const t = x.target('Return target nontoken creature you control to its owner’s hand', x.creatures(x.me).filter((i) => !x.inst(i)?.isToken))
        if (!t) return
        const sh = x.is(t, 'Straw-Hat')
        x.bounce(t)
        if (sh) x.draw(x.me, 1)
      }, { pay: sacSelf }),
    ],
  },
  {
    num: '452', // Log Pose
    text: "{T}: Add one mana of any color. {1}, {T}, Sacrifice Log Pose: Draw a card.",
    abilities: [tapAbility('draw', 'Draw a card', '{1}, {T}, Sacrifice', (x) => x.draw(x.me, 1), { pay: sacSelf })],
  },
  {
    num: '455', // Nami's Weather Charts
    text: "{1}: Look at the top three cards of your library, then put them back in any order. {T}: Draw a card, then put Nami's Weather Charts on top of its owner's library. When Nami's Weather Charts enters, scry 2.",
    abilities: [
      etb('Scry 2', (x) => x.scry(x.me, 2)),
      act('look', 'Look at the top three and put them back in any order', '{1}', (x) => {
        const top = x.zone(x.me, 'library').slice(0, 3)
        const a = x.arrange('Put them back in any order', top, ['top'])
        const lib = x.state.players[x.me].zones
        lib.library = [...a.top, ...lib.library.filter((i) => !a.top.includes(i))]
      }),
      tapAbility('draw', 'Draw, then put the Charts on top of your library', '{T}', (x) => {
        x.draw(x.me, 1)
        x.move(x.self, 'library', { position: 'top' })
        x.log("Nami's Weather Charts went on top of its owner's library")
      }),
    ],
  },
  {
    num: '456', // National Treasure of Mary Geoise
    text: "When this enters, draw three cards. {T}: Add three mana of any one color. Creatures can't attack you unless their controller pays {1} for each attacking creature. Whenever a creature deals combat damage to you, its controller untaps this, gains control of it, and draws three cards.",
    reminders: ["Creatures can't attack you unless their controller pays {1} for each"],
    abilities: [
      etb('Draw three cards', (x) => x.draw(x.me, 3)),
      trig('stolen', 'Its controller untaps this, gains control of it and draws three', (e, x) => e.type === 'combatDamage' && e.player === x.me && e.controller !== x.me, (x) => {
        const thief = x.event?.type === 'combatDamage' ? x.event.controller : x.opp
        x.untap(x.self)
        x.gainControl(x.self, thief)
        x.draw(thief, 3)
      }),
    ],
  },
  (() => {
    const blast = (x: Ctx) => {
      const t = x.target('Noah deals 3 damage to target creature or planeswalker an opponent controls', creatureOrPw(x, x.opp))
      if (t) x.damage(t, 3)
    }
    return {
      num: '457', // Noah, Fish-Man Island's Ark
      text: "Crew 3. Flying. Whenever Noah enters or attacks, it deals 3 damage to target creature or planeswalker an opponent controls.",
      keywords: ['flying'],
      abilities: [etb('3 damage to an opposing creature or planeswalker', blast), trig('attack', '3 damage to an opposing creature or planeswalker', attacksSelf, blast)],
    } satisfies Script
  })(),
  {
    num: '458', // Ohara Reactor
    text: "{T}: Add {C}{C}. At the beginning of your upkeep, flip a coin. If you lose the flip, Ohara Reactor deals 3 damage to you.",
    abilities: [
      trig('upkeep', 'Flip a coin: lose and it deals 3 damage to you', yourUpkeep, (x) => {
        const [r] = x.random(['heads', 'tails'], 1)
        const won = r === 'heads'
        x.log(`Ohara Reactor: ${pname(x, x.me)} ${won ? 'won' : 'lost'} the flip`)
        if (!won) x.damage(`player:${x.me}`, 3)
      }),
    ],
  },
  {
    num: '459', // Oro Jackson
    text: "Whenever Oro Jackson attacks, put a loyalty counter on each planeswalker you control. Then if you control a legendary creature, draw a card. Crew 3.",
    abilities: [
      trig('attack', 'Loyalty counters on your planeswalkers; draw with a legendary creature', attacksSelf, (x) => {
        for (const w of x.battlefield(x.me).filter((i) => cardType(x, i, 'Planeswalker'))) x.counters(w, 'loyalty', 1)
        if (x.creatures(x.me).some((i) => i !== x.self && /Legendary/.test(x.derived(i).types))) x.draw(x.me, 1)
      }),
    ],
  },
  {
    num: '460', // Pacifista Laser Unit
    text: "This enters with X +1/+1 counters on it. Remove a +1/+1 counter from this: It deals 1 damage to any target. {4}: Put a +1/+1 counter on this.",
    abilities: [
      trig('replaceX', 'Enters with X +1/+1 counters', entersSelf, (x) => {
        const n = x.xPaid() ?? x.number('X (it enters with X +1/+1 counters)', 0, 10)
        x.counters(x.self, '+1/+1', n)
      }),
      act('laser', '1 damage to any target', 'Remove a +1/+1 counter', (x) => {
        const t = x.target('Deal 1 damage to any target', anyTarget(x))
        if (t) x.damage(t, 1)
      }, {
        pay: (x) => {
          if (!x.inst(x.self)?.counters['+1/+1']) throw new Error('no +1/+1 counter to remove')
          x.counters(x.self, '+1/+1', -1)
        },
      }),
      act('charge', 'Put a +1/+1 counter on it', '{4}', (x) => x.counters(x.self, '+1/+1', 1)),
    ],
  },
  {
    num: '461', // Pacifista PX-0
    text: "Deathtouch, lifelink. When Pacifista PX-0 dies, create two 3/3 colorless Construct artifact creature tokens with deathtouch.",
    abilities: [dies('Two 3/3 deathtouch Constructs', (x) => void x.token(x.me, tok('Construct', 'Artifact Creature — Construct', '3/3', 'Deathtouch'), 2))],
  },
  {
    num: '462', // Pacifista PX-1
    text: "Whenever Pacifista PX-1 attacks, it deals 1 damage to each creature defending player controls.",
    abilities: [trig('attack', '1 damage to each creature defending player controls', attacksSelf, (x) => x.creatures(x.opp).forEach((i) => x.damage(i, 1)))],
  },
  {
    num: '463', // Pluton, Ancient Weapon
    text: "Affinity for artifacts. Indestructible. When you cast Pluton, destroy up to two target nonland permanents.",
    keywords: ['indestructible'],
    abilities: [
      trig('cast', 'Destroy up to two nonland permanents', (e, x) => e.type === 'cast' && e.iid === x.self, (x) => {
        for (const t of pickTargets(x, 'Destroy up to two target nonland permanents', nonlandPerm(x), 2, 0)) x.destroy(t)
      }, { zones: ['stack'] }),
    ],
  },
  {
    num: '464', // Pocket Den Den
    text: "{T}, Sacrifice Pocket Den Den: Look at the top card of target player's library. Draw a card at the beginning of the next turn's upkeep.",
    abilities: [
      tapAbility('look', "Look at the top card of a player's library; draw next upkeep", '{T}, Sacrifice', (x) => {
        const t = x.target("Look at the top card of target player's library", bothPlayers)
        if (t) {
          const top = x.zone(x.playerOf(t), 'library')[0]
          if (top) x.look('The top card', [top])
        }
        x.delay('nextUpkeep', 'draw')
      }, { pay: sacSelf }),
      { id: 'draw', kind: 'delayed', label: 'Draw a card (Pocket Den Den)', effect: (x) => x.draw(x.me, 1) },
    ],
  },
  {
    num: '465', // Polar Tang, Heart Pirates' Submarine
    text: "Polar Tang enters with three charge counters on it. {2}, {T}, Remove a charge counter: Draw a card. Then if it has no charge counters, create a Treasure token and it becomes an artifact creature until end of turn. Crew 3.",
    abilities: [
      enterWith('charge', 3),
      tapAbility('dive', 'Draw a card (then, with no charge left, a Treasure and it becomes a creature)', '{2}, {T}, Remove a charge counter', (x) => {
        x.draw(x.me, 1)
        if (!x.inst(x.self)?.counters.charge) {
          x.treasure(x.me)
          x.addTypes(x.self, ['Artifact', 'Creature'], true)
          x.log('Polar Tang becomes an artifact creature until end of turn')
        }
      }, {
        pay: (x) => {
          if (!x.inst(x.self)?.counters.charge) throw new Error('no charge counter to remove')
          x.counters(x.self, 'charge', -1)
        },
      }),
    ],
  },
  {
    num: '466', // Poneglyph
    text: "{T}: Add {C}. {2}, {T}, Sacrifice Poneglyph: Look at the top four cards of your library. Put one into your hand and the rest on the bottom in any order.",
    abilities: [tapAbility('read', 'Top four: one to hand, the rest on the bottom', '{2}, {T}, Sacrifice', (x) => lookTopPick(x, 4, 'Put one into your hand', () => true, 'bottom', true), { pay: sacSelf })],
  },
  {
    num: '468', // Punk Records Archive
    text: "{T}, Sacrifice: Each player exiles their hand face down and draws seven cards. At the beginning of the next end step, each player discards their hand and returns the exiled cards to it.",
    abilities: [
      tapAbility('archive', 'Each player exiles their hand and draws seven', '{T}, Sacrifice', (x) => {
        const saved: Record<string, string[]> = {}
        for (const p of [x.me, x.opp] as P[]) {
          saved[p] = [...x.zone(p, 'hand')]
          for (const i of saved[p]!) x.move(i, 'exile', { faceDown: true })
        }
        x.log('Each player exiled their hand face down')
        for (const p of [x.me, x.opp] as P[]) x.draw(p, 7)
        x.delay('nextEndStep', 'swapBack', { saved })
      }, { pay: sacSelf }),
      {
        id: 'swapBack',
        kind: 'delayed',
        label: 'Each player discards their hand and gets the exiled cards back',
        effect: (x) => {
          const saved = (x.data.saved ?? {}) as Record<string, string[]>
          for (const p of [x.me, x.opp] as P[]) {
            for (const i of [...x.zone(p, 'hand')]) x.move(i, 'graveyard')
            for (const i of saved[p] ?? []) if (x.inst(i)?.zone === 'exile') x.move(i, 'hand')
          }
          x.log('Each player discarded their hand and returned the exiled cards to it')
        },
      },
    ],
  },
  {
    num: '469', // Rain Dinners Casino Chips
    text: "Whenever you discard a card, you may exile it. {T}, Remove an exiled card: Create a Treasure, or a 2/2 black Baroque Works Agent token. If the removed card was a creature card, create both. Activate only during your turn.",
    abilities: [
      trig('discard', 'You may exile the discarded card', (e, x) => e.type === 'toGraveyard' && e.from === 'hand' && x.inst(e.iid)?.owner === x.me, (x) => {
        const c = x.event?.type === 'toGraveyard' ? x.event.iid : ''
        if (x.inst(c)?.zone !== 'graveyard') return
        x.exile(c)
        x.memo(c, 'chips', x.self)
      }, { optional: true }),
      tapAbility('cash', 'Remove an exiled card: Treasure or a 2/2 Agent (both for a creature card)', '{T}, Remove an exiled card (your turn only)', (x) => {
        const chip = String(x.inst(x.self)?.memo?.spent ?? '')
        const c = chip
        const creature = isCreatureCard(x, c)
        const agent = tok('Baroque Works Agent', 'Creature — Human Agent', '2/2', '', 'B')
        if (creature) {
          x.treasure(x.me)
          x.token(x.me, agent)
        } else if (x.mode('Create which?', ['A Treasure', 'A 2/2 Baroque Works Agent']) === 0) x.treasure(x.me)
        else x.token(x.me, agent)
      }, {
        condition: (x) => x.activePlayer() === x.me,
        pay: (x) => {
          const pool = Object.values(x.state.cards).filter((c) => c.zone === 'exile' && c.memo?.chips === x.self).map((c) => c.iid)
          const [c] = x.choose('Remove an exiled card (put it into its owner’s graveyard)', pool, { reveal: pool })
          if (!c) throw new Error('no card exiled with the chips')
          x.memo(c, 'chips', '')
          x.move(c, 'graveyard')
          x.memo(x.self, 'spent', c)
        },
      }),
    ],
  },
  {
    num: '470', // Road Poneglyph Relic
    text: "{T}: Add one mana of any color. {T}: Put a charge counter on Road Poneglyph Relic. At the beginning of your precombat main phase, remove all charge counters from it. Add one mana of any color for each counter removed this way.",
    abilities: [
      tapAbility('charge', 'Put a charge counter on it', '{T}', (x) => x.counters(x.self, 'charge', 1)),
      trig('main', 'Remove all charge counters: one mana each', yourMain1, (x) => {
        const n = x.inst(x.self)?.counters.charge ?? 0
        if (!n) return
        x.counters(x.self, 'charge', -n)
        x.addMana(x.me, Array.from({ length: n }, (_, k) => x.chooseColor(`Road Poneglyph Relic: add which color? (${k + 1} of ${n})`, ['W', 'U', 'B', 'R', 'G'])))
      }),
    ],
  },
  {
    num: '472', // S-Shark, Seraphim Prototype
    text: "Fishman Karate (Damage this deals can't be prevented. It damages Intangible creatures as though it had Haki.) When S-Shark enters, search your library for a land card, put it onto the battlefield tapped, then shuffle.",
    keywords: ["damage can't be prevented"],
    abilities: [etb('Search for a land (tapped)', (x) => void x.search(x.me, 'Search for a land card', (i) => x.is(i, 'Land'), { to: 'battlefield', tapped: true }))],
  },
  {
    num: '473', // Saint Jaygarcia Saturn, Elder of the Gorosei
    text: "Loyalty 4. Whenever you cast a colorless spell, exile target colored permanent. +2: Gain 3 life and draw a card. 0: Saturn deals 3 damage to each colored creature. −9: Each opponent sacrifices all colored permanents.",
    abilities: [
      trig('colorless', 'Exile a colored permanent', youCast((i, x) => !isColored(x, i)), (x) => {
        const t = x.target('Exile target colored permanent', x.battlefield().filter((i) => isColored(x, i)))
        if (t) x.exile(t)
      }),
      loyalty(2, 'Gain 3 life and draw a card', (x) => {
        x.gainLife(x.me, 3)
        x.draw(x.me, 1)
      }),
      loyalty(0, '3 damage to each colored creature', (x) => x.creatures().filter((i) => isColored(x, i)).forEach((i) => x.damage(i, 3))),
      loyalty(-9, 'Each opponent sacrifices all colored permanents', (x) => x.battlefield(x.opp).filter((i) => isColored(x, i)).forEach((i) => x.sacrifice(i))),
    ],
  },
  {
    num: '474', // Sandai Kitetsu, Cursed Blade
    text: "Equipped creature gets +1/+1 and has trample and haste. Flurry: Whenever you cast your second spell each turn, create a 1/1 red Samurai token with prowess and attach Kitetsu to it. Equip {3}.",
    statics: [{ applies: isEquipped, power: 1, toughness: 1, keywords: ['trample', 'haste'] }],
    abilities: [
      trig('flurry', 'Flurry: a 1/1 Samurai with prowess, and Kitetsu attaches to it', (e, x) => e.type === 'cast' && e.controller === x.me && x.turnFlag(`cast:${x.me}`) === 2, (x) => {
        const [s] = x.token(x.me, tok('Samurai', 'Creature — Samurai', '1/1', 'Prowess', 'R'))
        if (s) x.attach(x.self, s)
      }),
    ],
  },
  {
    num: '475', // Sea Prism Cuffs
    text: "Equipped creature can't attack or use activated abilities. Equip {2}. When Sea Prism Cuffs enters, attach it to target creature an opponent controls.",
    statics: [{ applies: isEquipped, keywords: ["can't attack", "can't use activated abilities"] }],
    abilities: [
      etb('Attach to a creature an opponent controls', (x) => {
        const t = x.target('Attach Sea Prism Cuffs to target creature an opponent controls', x.creatures(x.opp))
        if (t) x.attach(x.self, t)
      }),
    ],
  },
  { num: '476', text: "Creature cards in graveyards and libraries can't enter the battlefield. Players can't cast spells from graveyards or libraries.", reminders: ["Creature cards in graveyards and libraries can't enter the battlefield", "Players can't cast spells from graveyards or libraries"] }, // Seastone Prison Cell
  {
    num: '477', // Seastone Totem
    text: "Fruit-Users your opponents control lose all abilities. Activated abilities of other creatures your opponents control can't be activated unless they're mana abilities.",
    statics: [{ applies: (i, x) => x.inst(i)?.controller === x.opp && x.is(i, 'Fruit-User'), loseAbilities: true }],
    reminders: ["Activated abilities of your opponents' other creatures can't be activated unless they're mana abilities"],
  },
  {
    num: '478', // Seraphim Replication Unit
    text: "Whenever a nontoken creature enters under your control, create a token copy of it that's an artifact. Exile that token at the beginning of the next end step.",
    abilities: [
      trig('copy', 'A token copy that’s an artifact (exiled at the next end step)', (e, x) => e.type === 'enters' && e.controller === x.me && !x.inst(e.iid)?.isToken && x.derived(e.iid).isCreature, (x) => {
        const src = x.event?.type === 'enters' ? x.event.iid : ''
        const t = x.tokenCopy(x.me, src, { types: ['Artifact'] })
        x.delay('nextEndStep', 'exileLater', { iid: t })
      }),
      exileLater,
    ],
  },
  {
    num: '479', // Seraphim, Lineage Factor
    text: "You may have Seraphim enter as a copy of a legendary creature card in any graveyard, except it's an artifact and has flying.",
    abilities: [
      trig('replaceCopy', 'Enter as a copy of a legendary creature card in a graveyard', entersSelf, (x) => {
        const opts = [...x.zone(0, 'graveyard'), ...x.zone(1, 'graveyard')].filter((i) => /Legendary.*Creature/.test(x.card(i)?.type ?? ''))
        const [c] = x.choose('Seraphim enters as a copy of which legendary creature card?', opts, { min: 0, max: 1 })
        if (c) x.becomeCopy(x.self, c, { types: ['Artifact'], keywords: ['flying'] })
      }),
    ],
  },
  {
    num: '480', // Shusui, Black Blade
    text: "Equipped creature gets +2/+2 and has protection from black and from red. Whenever it deals combat damage to a player, that player discards a card and you untap up to two lands. Equip {2}. Equip Samurai {0}.",
    statics: [{ applies: isEquipped, power: 2, toughness: 2, keywords: ['protection from black', 'protection from red'] }],
    abilities: [
      equipType('Samurai', '{0}'),
      trig('hit', 'That player discards; untap up to two lands', equippedHitsPlayer, (x) => {
        x.discard(x.opp, 1)
        const lands = x.battlefield(x.me).filter((i) => x.is(i, 'Land') && x.inst(i)?.tapped)
        for (const l of x.choose('Untap up to two lands', lands, { min: 0, max: 2 })) x.untap(l)
      }),
    ],
  },
  {
    num: '482', // The One Piece
    text: "Indestructible. When it enters, you gain protection from everything until your next turn. At the beginning of your upkeep, put a bounty counter on it, then you lose 1 life for each bounty counter. {T}: Draw a card for each bounty counter.",
    keywords: ['indestructible'],
    statics: [{ applies: (t, x) => t === `player:${x.me}` && Number(x.inst(x.self)?.memo?.protectedUntil ?? 0) > x.state.turn, players: true, prevent: () => true }],
    reminders: ['You have protection from everything until your next turn after it enters'],
    abilities: [
      etb('You gain protection from everything until your next turn', (x) => {
        x.memo(x.self, 'protectedUntil', x.state.turn + (x.activePlayer() === x.me ? 2 : 1))
        x.log(`${pname(x, x.me)} has protection from everything until their next turn`)
      }),
      trig('upkeep', 'A bounty counter; lose 1 life for each', yourUpkeep, (x) => {
        x.counters(x.self, 'bounty', 1)
        x.loseLife(x.me, x.inst(x.self)?.counters.bounty ?? 0)
      }),
      tapAbility('draw', 'Draw a card for each bounty counter', '{T}', (x) => x.draw(x.me, x.inst(x.self)?.counters.bounty ?? 0)),
    ],
  },
  {
    num: '483', // Thousand Sunny
    text: "Soldier Dock System — Whenever Thousand Sunny attacks, you may put an artifact card with mana value 3 or less from your hand onto the battlefield. Nakama — Whenever a Straw-Hat enters under your control, draw a card. This ability triggers only once each turn. Crew 3.",
    abilities: [
      trig('attack', 'Soldier Dock System: put an artifact (MV 3 or less) from your hand', attacksSelf, (x) => void putFromHand(x, x.me, 'You may put an artifact card with mana value 3 or less from your hand onto the battlefield', (i) => cardType(x, i, 'Artifact') && mv(x, i) <= 3)),
      trig('nakama', 'Nakama: draw a card (once each turn)', (e, x) => nakama(e, x) && !x.turnFlag(`sunny:${x.self}`), (x) => {
        x.setTurnFlag(`sunny:${x.self}`)
        x.draw(x.me, 1)
      }),
    ],
  },
  {
    num: '484', // Thriller Bark, Ghost Ship
    text: "At the beginning of your upkeep, mill a card. {2}, {T}: Return target creature card with mana value 3 or less from your graveyard to the battlefield.",
    abilities: [
      trig('upkeep', 'Mill a card', yourUpkeep, (x) => void x.mill(x.me, 1)),
      tapAbility('raise', 'Return a creature card (MV 3 or less) to the battlefield', '{2}, {T}', (x) => {
        const t = x.target('Return target creature card with mana value 3 or less from your graveyard to the battlefield', x.zone(x.me, 'graveyard').filter((i) => isCreatureCard(x, i) && mv(x, i) <= 3))
        if (t) x.returnCard(t, 'battlefield', { controller: x.me })
      }),
    ],
  },
  {
    num: '485', // Uranus, Ancient Weapon
    text: "Flying, trample, protection from instants. This costs {1} less for each card type among cards in your graveyard. When you cast Uranus, you gain control of target opponent during that player's next turn. Pairs with Pluton.",
    keywords: ['flying', 'trample', 'protection from instants'],
    reminders: ['Pairs with Pluton'],
    // "This costs {1} less for each card type among cards in your graveyard."
    selfCost: (x) => {
      const types = new Set<string>()
      for (const i of x.zone(x.me, 'graveyard')) for (const t of ['Artifact', 'Creature', 'Enchantment', 'Instant', 'Land', 'Planeswalker', 'Sorcery', 'Battle', 'Kindred']) if (cardType(x, i, t)) types.add(t)
      return -types.size
    },
    abilities: [
      trig('cast', "Control the opponent's next turn", (e, x) => e.type === 'cast' && e.iid === x.self, (x) => {
        x.state.controlNextTurn = { controller: x.me, controlled: x.opp, active: false }
        x.log(`${pname(x, x.me)} will control ${pname(x, x.opp)} during their next turn`)
      }, { zones: ['stack'] }),
    ],
  },
  { num: '486', text: "{T}: Add {C}{C}." }, // Vegapunk's Power Core: mana from text
  vivre('487', 'Big Mom, Soul Pocus', "{T}: Add {B}. When Big Mom, Soul Pocus enters under your control, draw a card."),
  vivre('488', 'Kaido, King of the Beasts', "{T}: Add {R}. When Kaido, King of the Beasts enters under your control, draw a card."),
  vivre('489', 'Gol D. Roger, the Pirate King', "{T}: Add {U}. When Gol D. Roger, the Pirate King enters under your control, draw a card."),
  vivre('490', 'Shanks, Red-Haired Emperor', "{T}: Add {W}. When Shanks, Red-Haired Emperor enters under your control, draw a card."),
  vivre('491', 'Edward Newgate, Strongest Man in the World', "{T}: Add {G}. When Edward Newgate, Strongest Man in the World enters under your control, draw a card."),
  {
    num: '492', // Void Century Chalice
    text: "Void Century Chalice enters with X charge counters on it. Whenever a player casts a spell with mana value equal to the number of charge counters on it, counter that spell.",
    abilities: [
      trig('replaceX', 'Enters with X charge counters', entersSelf, (x) => x.counters(x.self, 'charge', (x.xPaid() ?? x.number('X (charge counters)', 0, 10)))),
      trig('counter', 'Counter a spell with mana value equal to its charge counters', (e, x) => e.type === 'cast' && mv(x, e.iid) === (x.inst(x.self)?.counters.charge ?? 0), (x) => {
        const sp = x.event?.type === 'cast' ? x.event.iid : ''
        counterIt(x, sp)
      }),
    ],
  },
  {
    num: '493', // Wado Ichimonji, Sword of Kuina
    text: "Living weapon. Equipped creature gets +4/+4 and has vigilance and lifelink. {3}: Return Wado Ichimonji to its owner's hand. Equip {5}.",
    statics: [{ applies: isEquipped, power: 4, toughness: 4, keywords: ['vigilance', 'lifelink'] }],
    abilities: [
      etb('Living weapon: a 0/0 Germ, equipped', (x) => {
        const [g] = x.token(x.me, tok('Phyrexian Germ', 'Creature — Phyrexian Germ', '0/0', '', 'B'))
        if (g) x.attach(x.self, g)
      }),
      act('return', 'Return Wado Ichimonji to its owner’s hand', '{3}', (x) => x.bounce(x.self)),
    ],
  },
  {
    num: '494', // Yoru, Supreme Grade Blade
    text: "Equipped creature gets +3/+0 and has Haki and \"Whenever this creature deals combat damage to a creature or planeswalker, destroy it.\" As long as equipped creature is Mihawk, it has double strike. Equip {3}.",
    statics: [
      { applies: isEquipped, power: 3, keywords: ['haki'] },
      { applies: (i, x) => isEquipped(i, x) && /Mihawk/.test(x.name(i)), keywords: ['double strike'] },
    ],
    abilities: [
      trig('slay', 'Destroy the creature or planeswalker it damaged', (e, x) => e.type === 'combatDamage' && e.target !== 'player' && e.iid === equippedHost(x), (x) => {
        if (x.event?.type === 'combatDamage' && x.inst(x.event.target)?.zone === 'battlefield') x.destroy(x.event.target)
      }),
    ],
  },
]

