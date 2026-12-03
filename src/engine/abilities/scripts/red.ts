// Red cards (Milestone 6, batch 4). `text` is the card's text when the script was written.

import type { Color } from '../../mana'
import type { GameEvent, P } from '../../game'
import { act, anyTarget, attacksSelf, combatDamagePlayerSelf, creatureDies, dies, diesSelf, entersSelf, etb, loyalty, manaOf, mv, nakama, spell, tapAbility, tgt, trig, youCast, yourCombat, yourMain1, yourUpkeep } from '../dsl'
import type { Ability, Ctx, ReadCtx, Script } from '../types'
import {
  cardType,
  divideDamage,
  graveyardTypes,
  isCreatureCard,
  isInstantOrSorcery,
  pickTargets,
  playableUntilNextTurn,
  pname,
  putFromHand,
  sacrificeAtEnd,
  sacrificeLater,
  stillPlayable,
  exileLater,
  tok,
} from './common'

const creatureOrPw = (x: ReadCtx) => x.battlefield().filter((i) => x.derived(i).isCreature || cardType(x, i, 'Planeswalker'))
const shock = (n: number, prompt = `Deal ${n} damage to any target`) =>
  spell(`${n} damage to any target`, (x) => {
    const t = tgt(x)
    if (t) x.damage(t, n)
  }, (x) => void x.target(prompt, anyTarget(x)))
const sacFor = (x: Ctx, prompt: string, ok: (iid: string) => boolean) => {
  const [c] = x.choose(prompt, x.battlefield(x.me).filter(ok))
  if (!c) throw new Error('nothing to sacrifice')
  const value = mv(x, c)
  x.sacrifice(c)
  return value
}
const isEquipped = (iid: string, x: ReadCtx) => x.attachedTo(x.self) === iid
/** "When you cast your next instant or sorcery spell each turn" (Zeus). */
const firstInstantOrSorcery = (e: GameEvent, x: ReadCtx) => e.type === 'cast' && e.controller === x.me && isInstantOrSorcery(x, e.iid) && !x.turnFlag(`zeus:${x.self}`)
const auraTarget = (x: Ctx) => String(x.inst(x.self)?.memo?.targets ?? '').split(',')[0] ?? ''

export const redScripts: Script[] = [
  {
    num: '221', // Ame no Habakiri
    text: "Flash. This costs {1} less to cast for each attacking creature you control. When this enters, attach it to target creature you control. Equipped creature gets +1/+1 and has double strike and trample. Equip {3}.",
    keywords: ['flash'],
    selfCost: (x) => -x.state.combat.attacks.filter((a) => x.inst(a.iid)?.controller === x.me).length,
    statics: [{ applies: isEquipped, power: 1, toughness: 1, keywords: ['double strike', 'trample'] }],
    abilities: [
      etb('Attach to a creature you control', (x) => {
        const t = x.target('Attach Ame no Habakiri to target creature you control', x.creatures(x.me))
        if (t) x.attach(x.self, t)
      }),
    ],
  },
  { num: '222', text: "Haste, trample. Fishman Karate (Damage this deals can't be prevented. It damages Intangible creatures as though it had Haki.)", keywords: ['haste', 'trample', "damage can't be prevented"] }, // Arlong, Saw-Tooth
  {
    num: '223', // Bellamy, the Hyena
    text: "Haste. Whenever Bellamy deals combat damage to a player, create a Treasure token.",
    abilities: [trig('hit', 'Create a Treasure', combatDamagePlayerSelf, (x) => void x.treasure(x.me))],
  },
  {
    num: '224', // Boro Breath Dragon
    text: "Double strike. Evoke — Exile a red card from your hand. When this enters, it deals 4 damage divided as you choose among any number of target creatures and planeswalkers.",
    keywords: ['double strike'],
    abilities: [
      {
        id: 'evoke',
        kind: 'castOption',
        label: 'Cast with evoke (exile a red card from your hand)',
        cost: 'Exile a red card from your hand',
        zones: ['hand'],
        pay: (x) => {
          const reds = x.zone(x.me, 'hand').filter((i) => i !== x.self && (x.card(i)?.color ?? '').includes('R'))
          const [c] = x.choose('Evoke: exile a red card from your hand', reds, { reveal: reds })
          if (!c) throw new Error('no other red card in hand')
          x.exile(c)
        },
        after: (x) => {
          x.memo(x.self, 'evoked', true)
        },
      },
      etb('4 damage divided among creatures and planeswalkers', (x) => {
        divideDamage(x, 4, pickTargets(x, 'Boro Breath: choose creatures and planeswalkers to damage', creatureOrPw(x).filter((i) => i !== x.self)))
        if (x.inst(x.self)?.memo?.evoked) x.sacrifice(x.self)
      }),
    ],
  },
  {
    num: '225', // Buggy, Star Clown
    text: "Bara Bara: Prevent all combat damage that would be dealt to Buggy by creatures without Haki. Cross Guild: Whenever a creature an opponent controls dies, create a Treasure token.",
    statics: [{ applies: (i, x) => i === x.self, prevent: (src, combat, x) => combat && !x.derived(src).keywords.includes('haki') && !x.is(src, 'Haki') }],
    abilities: [trig('treasure', 'Cross Guild: create a Treasure', creatureDies((lki, x) => lki.controller === x.opp), (x) => void x.treasure(x.me))],
  },
  {
    num: '226', // Burning Library of Ohara
    text: "Each instant and sorcery card in your graveyard gains flashback until end of turn. Its flashback cost is equal to its mana cost.",
    grants: {
      burningFlashback: {
        id: 'burningFlashback',
        kind: 'castOption',
        label: 'Cast with flashback (Burning Library of Ohara)',
        cost: 'Its mana cost',
        zones: ['graveyard'],
        condition: (x) => x.inst(x.self)?.memo?.flashbackTurn === x.state.turn,
        after: (x) => {
          x.memo(x.self, 'flashback', true)
        },
      },
    },
    abilities: [
      spell('Instants and sorceries in your graveyard gain flashback this turn', (x) => {
        for (const i of x.zone(x.me, 'graveyard').filter((i) => i !== x.self && isInstantOrSorcery(x, i))) {
          x.memo(i, 'flashbackTurn', x.state.turn)
          x.memo(i, 'grants', 'burningFlashback')
        }
        x.log('Instant and sorcery cards in your graveyard have flashback until end of turn (cost: their mana cost)')
      }),
    ],
  },
  {
    num: '227', // Burning Sea Inferno
    text: "Burning Sea Inferno deals X damage to target player or planeswalker and each creature that player or that planeswalker's controller controls.",
    abilities: [
      spell(
        'X damage to a player or planeswalker and each creature they control',
        (x) => {
          const t = tgt(x)
          if (!t) return
          const n = x.xPaid() ?? x.number('X', 0, 20)
          const p = x.isPlayer(t) ? x.playerOf(t) : x.inst(t)!.controller
          x.damage(t, n)
          for (const c of x.creatures(p)) x.damage(c, n)
        },
        (x) => void x.target('Target player or planeswalker', [...x.battlefield().filter((i) => cardType(x, i, 'Planeswalker')), 'player:0', 'player:1']),
      ),
    ],
  },
  {
    num: '228', // Cabaji, Acrobat Swordsman
    text: "At the beginning of combat on your turn, create a 1/1 red Pirate creature token with haste. That token attacks this combat if able.",
    abilities: [
      trig('combat', 'Create a 1/1 Pirate with haste (it attacks if able)', yourCombat, (x) => {
        const [t] = x.token(x.me, tok('Pirate', 'Creature — Pirate', '1/1', 'Haste', 'R'))
        if (t) x.note(t, 'Attacks this combat if able')
      }),
    ],
  },
  {
    num: '229', // Cannonball Volley
    text: "Suspend 1 — {R}. Cannonball Volley deals 3 damage to any target.",
    abilities: [
      act('suspend', 'Suspend 1: exile it with a time counter', '{R}', (x) => {
        x.move(x.self, 'exile')
        x.counters(x.self, 'time', 1)
        x.log(`${pname(x, x.me)} suspended Cannonball Volley`)
      }, { zone: 'hand' }),
      trig(
        'time',
        'Remove a time counter; cast it when the last is removed',
        (e, x) => yourUpkeep(e, x) && !!x.inst(x.self)?.counters.time,
        (x) => {
          x.counters(x.self, 'time', -1)
          if (x.inst(x.self)?.counters.time) return
          x.move(x.self, 'stack')
          const t = x.target('Cannonball Volley deals 3 damage to any target', anyTarget(x))
          const c = x.inst(x.self)
          if (c) c.targets = t ? [t] : []
          x.log('Cannonball Volley was cast from suspend — resolve it from the stack')
        },
        { zones: ['exile'] },
      ),
      spell('3 damage to any target', (x) => {
        const t = tgt(x)
        if (t) x.damage(t, 3)
      }, (x) => void x.target('Deal 3 damage to any target', anyTarget(x))),
    ],
  },
  {
    num: '230', // Capone Bege, Big Father
    text: "Menace. Boast: Sacrifice another creature or an artifact: Bege deals damage equal to 2 plus the sacrificed permanent's mana value to any target.",
    abilities: [
      act('boast', 'Boast: damage equal to 2 plus its mana value', 'Sacrifice another creature or an artifact (only if Bege attacked this turn, once each turn)', (x) => {
        const n = 2 + Number(x.inst(x.self)?.memo?.bege ?? 0)
        const t = x.target(`Bege deals ${n} damage to any target`, anyTarget(x))
        if (t) x.damage(t, n)
      }, {
        oncePerTurn: true,
        condition: (x) => x.turnFlag(`attacked:${x.self}`) > 0,
        pay: (x) => {
          const value = sacFor(x, 'Sacrifice another creature or an artifact', (i) => i !== x.self && (x.derived(i).isCreature || cardType(x, i, 'Artifact')))
          x.memo(x.self, 'bege', value)
        },
      }),
    ],
  },
  {
    num: '232', // Charlotte Perospero, Candy Minister
    text: "Loyalty 4. +1: Tap target creature an opponent controls. It doesn't untap during its controller's next untap step. −3: Perospero deals 4 damage to target creature or planeswalker.",
    abilities: [
      loyalty(1, "Tap an opposing creature; it doesn't untap next time", (x) => {
        const t = x.target('Tap target creature an opponent controls', x.creatures(x.opp))
        if (!t) return
        x.tap(t)
        x.noUntap(t)
      }),
      loyalty(-3, '4 damage to a creature or planeswalker', (x) => {
        const t = x.target('4 damage to target creature or planeswalker', creatureOrPw(x).filter((i) => i !== x.self))
        if (t) x.damage(t, 4)
      }),
    ],
  },
  {
    num: '233', // Colosseum Frenzy
    text: "You may look at the top card of your library any time. You may play lands and cast spells from the top of your library. Whenever you cast a spell from your library, Colosseum Frenzy deals 1 damage to each opponent.",
    reminders: ['You may look at the top card of your library any time, and play lands and cast spells from the top'],
    abilities: [
      act('look', 'Look at the top card of your library', '—', (x) => {
        const top = x.zone(x.me, 'library')[0]
        if (top) x.look('The top card of your library (you may play it)', [top])
      }),
      trig('cast', '1 damage to each opponent', (e, x) => e.type === 'cast' && e.controller === x.me && e.from === 'library', (x) => x.damage(`player:${x.opp}`, 1)),
    ],
  },
  {
    num: '234', // Conqueror's Haki Burst
    text: "Haki pitch. Conqueror's Haki Burst deals 3 damage to any target. Creatures with power 2 or less can't block this turn.",
    abilities: [
      spell('3 damage; small creatures can’t block', (x) => {
        const t = tgt(x)
        if (t) x.damage(t, 3)
        for (const c of x.creatures().filter((i) => x.derived(i).power <= 2)) x.pump(c, 0, 0, ["can't block"])
      }, (x) => void x.target('Deal 3 damage to any target', anyTarget(x))),
    ],
  },
  {
    num: '235', // Coup de Burst
    text: "{R}, Sacrifice an artifact or land: You may put a creature card from your hand onto the battlefield. It gains haste. Sacrifice it at the beginning of the next end step.",
    abilities: [
      act('burst', 'Put a creature from your hand in with haste (sacrifice it at end step)', '{R}, Sacrifice an artifact or land', (x) => {
        const c = putFromHand(x, x.me, 'You may put a creature card from your hand onto the battlefield', (i) => isCreatureCard(x, i))
        if (!c) return
        x.pump(c, 0, 0, ['haste'])
        sacrificeAtEnd(x, c)
      }, { pay: (x) => void sacFor(x, 'Sacrifice an artifact or land', (i) => x.is(i, 'Land') || cardType(x, i, 'Artifact')) }),
      sacrificeLater,
    ],
  },
  {
    num: '237', // Dagama, Warlord's Giant
    text: "When Dagama enters, he deals 1 damage to each opponent. The next creature spell you cast this turn costs {1} less, and that creature enters with an additional +1/+1 counter on it. When you control three or more lands, sacrifice Dagama and create a 2/2 red Giant Warrior creature token with haste.",
    costMod: (spell, caster, x) => (caster === x.me && x.turnFlag(`dagama:${x.me}`) > 0 && isCreatureCard(x, spell) ? -1 : 0),
    abilities: [
      etb('1 damage to each opponent; your next creature gets a +1/+1 counter', (x) => {
        x.damage(`player:${x.opp}`, 1)
        x.setTurnFlag(`dagama:${x.me}`)
      }),
      trig('nextCreature', '+1/+1 counter on your next creature', (e, x) => e.type === 'enters' && e.from === 'stack' && e.controller === x.me && x.turnFlag(`dagama:${x.me}`) > 0 && isCreatureCard(x, e.iid), (x) => {
        x.setTurnFlag(`dagama:${x.me}`, 0)
        if (x.event?.type === 'enters') x.counters(x.event.iid, '+1/+1', 1)
      }),
      trig('lands', 'Three lands: sacrifice Dagama, create a 2/2 Giant Warrior with haste', (e, x) => e.type === 'enters' && e.controller === x.me && x.battlefield(x.me).filter((i) => x.is(i, 'Land')).length >= 3, (x) => {
        if (x.inst(x.self)?.zone !== 'battlefield') return
        x.sacrifice(x.self)
        x.token(x.me, tok('Giant Warrior', 'Creature — Giant Warrior', '2/2', 'Haste', 'R'))
      }),
    ],
  },
  {
    num: '238', // Dai Enkai: Entei
    text: "Entei deals X damage divided as you choose among any number of targets.",
    abilities: [
      spell('X damage divided among any number of targets', (x) => {
        const n = x.xPaid() ?? x.number('X', 0, 20)
        divideDamage(x, n, pickTargets(x, 'Entei: choose targets', anyTarget(x)))
      }),
    ],
  },
  {
    num: '239', // Diamante, Colosseum Gladiator
    text: "Loyalty 3. +1: Create a 2/1 red Gladiator creature token with haste. Sacrifice it at the beginning of the next end step. −2: Diamante deals 3 damage to target creature or planeswalker.",
    abilities: [
      loyalty(1, 'A 2/1 Gladiator with haste (sacrificed at end step)', (x) => {
        const [t] = x.token(x.me, tok('Gladiator', 'Creature — Gladiator', '2/1', 'Haste', 'R'))
        if (t) sacrificeAtEnd(x, t)
      }),
      loyalty(-2, '3 damage to a creature or planeswalker', (x) => {
        const t = x.target('3 damage to target creature or planeswalker', creatureOrPw(x).filter((i) => i !== x.self))
        if (t) x.damage(t, 3)
      }),
      sacrificeLater,
    ],
  },
  (() => {
    const ping = (x: Ctx) => {
      for (const c of x.creatures().filter((i) => i !== x.self)) x.damage(c, 1)
    }
    return {
      num: '240', // Don Krieg, Armored Admiral
      text: "Menace. When Don Krieg enters or dies, he deals 1 damage to each other creature.",
      abilities: [etb('1 damage to each other creature', ping), dies('1 damage to each other creature', ping)],
    } satisfies Script
  })(),
  {
    num: '241', // Dragon Claw Flame
    text: "Kicker {4}. Dragon Claw Flame deals 2 damage to any target. If this spell was kicked, it deals 4 damage instead.",
    abilities: [
      spell('2 damage (4 if kicked)', (x) => {
        const t = tgt(x)
        if (t) x.damage(t, x.inst(x.self)?.memo?.kicked ? 4 : 2)
      }, (x) => void x.target('Deal damage to any target', anyTarget(x))),
    ],
  },
  {
    num: '242', // Edward Newgate, Strongest Man in the World
    text: "Trample. When Whitebeard enters, he deals 4 damage to each other creature and each planeswalker your opponents control. Gura Gura: Whenever he attacks, destroy target land.",
    abilities: [
      etb('4 damage to each other creature and each opposing planeswalker', (x) => {
        for (const c of x.creatures().filter((i) => i !== x.self)) x.damage(c, 4)
        for (const w of x.battlefield(x.opp).filter((i) => cardType(x, i, 'Planeswalker') && !x.derived(i).isCreature)) x.damage(w, 4)
      }),
      trig('attack', 'Gura Gura: destroy target land', attacksSelf, (x) => {
        const t = x.target('Destroy target land', x.battlefield().filter((i) => x.is(i, 'Land')))
        if (t) x.destroy(t)
      }),
    ],
  },
  {
    num: '243', // El Thor
    text: "El Thor deals X damage divided as you choose among any number of targets, where X is one plus the number of other spells you've cast this turn.",
    preview: (x) => `X = ${1 + x.turnFlag(`cast:${x.me}`)}`,
    abilities: [
      spell('X damage divided among any number of targets (X = 1 + your other spells)', (x) => {
        const n = 1 + Math.max(0, x.turnFlag(`cast:${x.me}`) - 1)
        divideDamage(x, n, pickTargets(x, `El Thor: choose targets for ${n} damage`, anyTarget(x)))
      }),
    ],
  },
  {
    num: '244', // Eustass Kid, Magnetic Captain
    text: "Whenever an artifact enters under your control, Kid deals 1 damage to any target. Punk Gibson — Sacrifice five artifacts: Kid deals 10 damage to any target.",
    abilities: [
      trig('artifact', '1 damage to any target', (e, x) => e.type === 'enters' && e.controller === x.me && cardType(x, e.iid, 'Artifact'), (x) => {
        const t = x.target('Kid deals 1 damage to any target', anyTarget(x))
        if (t) x.damage(t, 1)
      }),
      act('gibson', 'Punk Gibson: 10 damage to any target', 'Sacrifice five artifacts', (x) => {
        const t = x.target('Kid deals 10 damage to any target', anyTarget(x))
        if (t) x.damage(t, 10)
      }, {
        pay: (x) => {
          const arts = x.battlefield(x.me).filter((i) => cardType(x, i, 'Artifact'))
          if (arts.length < 5) throw new Error('you need five artifacts')
          for (const a of x.choose('Sacrifice five artifacts', arts, { min: 5, max: 5 })) x.sacrifice(a)
        },
      }),
    ],
  },
  {
    num: '245', // Fire Fist Barrage
    text: "Choose three. You may choose the same mode more than once: 1 damage to each creature; 2 damage to each opponent; destroy target artifact.",
    abilities: [
      spell('Choose three (repeats allowed)', (x) => {
        const labels = ['1 damage to each creature', '2 damage to each opponent', 'Destroy target artifact']
        const picks = [0, 1, 2].map((n) => x.mode(`Choose mode ${n + 1} of 3`, labels))
        for (const m of picks.sort()) {
          if (m === 0) for (const c of x.creatures()) x.damage(c, 1)
          if (m === 1) x.damage(`player:${x.opp}`, 2)
          if (m === 2) {
            const t = x.target('Destroy target artifact', x.battlefield().filter((i) => cardType(x, i, 'Artifact')))
            if (t) x.destroy(t)
          }
        }
      }),
    ],
  },
  {
    num: '246', // Fire Fist Flurry
    text: "Fire Fist Flurry deals 2 damage to target creature or planeswalker. It deals 6 damage instead if there are two or more card types among cards in your graveyard.",
    abilities: [
      spell('2 damage (6 with two card types in your graveyard)', (x) => {
        const t = tgt(x)
        if (t) x.damage(t, graveyardTypes(x, x.me) >= 2 ? 6 : 2)
      }, (x) => void x.target('Target creature or planeswalker', creatureOrPw(x))),
    ],
  },
  {
    num: '247', // Flame Phoenix of Onigashima
    text: "Flying, haste. When this dies, return it to its owner's hand at the beginning of the next end step.",
    abilities: [
      trig('dies', 'Return to hand at the next end step', diesSelf, (x) => x.delay('nextEndStep', 'return')),
      {
        id: 'return',
        kind: 'delayed',
        label: 'Flame Phoenix returns to hand',
        effect: (x) => {
          if (x.inst(x.self)?.zone === 'graveyard') x.returnCard(x.self, 'hand')
        },
      },
    ],
  },
  { num: '248', text: "Gomu Gomu no Pistol deals 3 damage to any target.", abilities: [shock(3)] }, // Gomu Gomu no Pistol
  {
    num: '249', // Gomu Gomu no Red Hawk
    text: "You may sacrifice two Mountains rather than pay this spell's mana cost. Red Hawk deals 4 damage to any target.",
    abilities: [
      {
        id: 'mountains',
        kind: 'castOption',
        label: 'Cast by sacrificing two Mountains',
        cost: 'Sacrifice two Mountains',
        zones: ['hand'],
        pay: (x) => {
          const m = x.battlefield(x.me).filter((i) => x.is(i, 'Mountain'))
          if (m.length < 2) throw new Error('you need two Mountains')
          for (const i of x.choose('Sacrifice two Mountains', m, { min: 2, max: 2 })) x.sacrifice(i)
        },
      },
      shock(4),
    ],
  },
  {
    num: '250', // Heat Ball
    text: "Add {R}{R}. Heat Ball deals 1 damage to any target.",
    abilities: [
      spell('Add {R}{R}; 1 damage to any target', (x) => {
        x.addMana(x.me, ['R', 'R'])
        const t = tgt(x)
        if (t) x.damage(t, 1)
      }, (x) => void x.target('Deal 1 damage to any target', anyTarget(x))),
    ],
  },
  {
    num: '251', // Hiken Barrage
    text: "Haki pitch. Hiken Barrage deals 4 damage divided as you choose among any number of target creatures.",
    abilities: [spell('4 damage divided among creatures', (x) => divideDamage(x, 4, pickTargets(x, 'Hiken Barrage: choose creatures', x.creatures())))],
  },
  {
    num: '252', // Ideo, Block Fighter
    text: "Whenever you cast a noncreature spell, Ideo gets +1/+0 until end of turn and deals 1 damage to each opponent.",
    abilities: [
      trig('noncreature', '+1/+0 and 1 damage to each opponent', youCast((i, x) => !isCreatureCard(x, i)), (x) => {
        x.pump(x.self, 1, 0)
        x.damage(`player:${x.opp}`, 1)
      }),
    ],
  },
  {
    num: '253', // Izo, Sixteenth Division Commander
    text: "Haste. Whenever Izo attacks, he deals 1 damage to each creature defending player controls.",
    abilities: [trig('attack', '1 damage to each creature defending player controls', attacksSelf, (x) => x.creatures(x.opp).forEach((c) => x.damage(c, 1)))],
  },
  {
    num: '254', // Jozu, Diamond
    text: "Trample. Whenever Jozu is dealt damage, he deals that much damage to target creature or player.",
    abilities: [
      trig('damaged', 'That much damage to a creature or player', (e, x) => e.type === 'damaged' && e.iid === x.self, (x) => {
        const n = x.event?.type === 'damaged' ? x.event.amount : 0
        const t = x.target(`Jozu deals ${n} damage to target creature or player`, [...x.creatures(), 'player:0', 'player:1'])
        if (t) x.damage(t, n)
      }),
    ],
  },
  { num: '255', text: "Jujika deals 3 damage to any target.", abilities: [shock(3)] }, // Jujika Cross Fire
  {
    num: '256', // Kaido's Thunder Bagua
    text: "Haki pitch. Destroy target creature or planeswalker. Its controller sacrifices a land.",
    abilities: [
      spell('Destroy a creature or planeswalker; its controller sacrifices a land', (x) => {
        const t = tgt(x)
        if (!t) return
        const p = x.inst(t)!.controller
        x.destroy(t)
        const [l] = x.choose('Sacrifice a land', x.battlefield(p).filter((i) => x.is(i, 'Land')), { decider: p })
        if (l) x.sacrifice(l)
      }, (x) => void x.target('Destroy target creature or planeswalker', creatureOrPw(x))),
    ],
  },
  {
    num: '257', // Kanjuro, Flower Capital Painter
    text: "{1}, {T}, Discard a card: Create a 1/1 red Samurai creature token with first strike. Sacrifice it at the beginning of the next end step. When Kanjuro dies, he deals 2 damage to any target.",
    abilities: [
      tapAbility('paint', 'A 1/1 first-strike Samurai (sacrificed at end step)', '{1}, {T}, Discard a card', (x) => {
        const [t] = x.token(x.me, tok('Samurai', 'Creature — Samurai', '1/1', 'First strike', 'R'))
        if (t) sacrificeAtEnd(x, t)
      }, {
        pay: (x) => {
          if (!x.zone(x.me, 'hand').length) throw new Error('no card to discard')
          x.discard(x.me, 1)
        },
      }),
      dies('2 damage to any target', (x) => {
        const t = x.target('Kanjuro deals 2 damage to any target', anyTarget(x))
        if (t) x.damage(t, 2)
      }),
      sacrificeLater,
    ],
  },
  {
    num: '258', // Kid Pirates Raiders
    text: "Haste. Whenever a creature you control attacks, Raiders deals 1 damage to the defending player. If that creature is an artifact, it deals 2 instead.",
    abilities: [
      trig('attack', '1 damage to the defending player (2 for an artifact)', (e, x) => e.type === 'attacks' && e.controller === x.me, (x) => {
        const a = x.event?.type === 'attacks' ? x.event.iid : ''
        x.damage(`player:${x.opp}`, cardType(x, a, 'Artifact') || /\bArtifact\b/.test(x.derived(a).types) ? 2 : 1)
      }),
    ],
  },
  {
    num: '259', // Kid's Scrap Smash
    text: "Destroy target artifact. This deals 3 damage to that artifact's controller.",
    abilities: [
      spell('Destroy target artifact; 3 damage to its controller', (x) => {
        const t = tgt(x)
        if (!t) return
        const p = x.inst(t)!.controller
        x.destroy(t)
        x.damage(`player:${p}`, 3)
      }, (x) => void x.target('Destroy target artifact', x.battlefield().filter((i) => cardType(x, i, 'Artifact')))),
    ],
  },
  {
    num: '260', // Koza, Desert Rebel
    text: "When Koza enters, create two 1/1 red Rebel creature tokens. Rebels you control have haste.",
    statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.is(i, 'Rebel') && x.derived(i).isCreature, keywords: ['haste'] }],
    abilities: [etb('Create two 1/1 Rebels', (x) => void x.token(x.me, tok('Rebel', 'Creature — Rebel', '1/1', '', 'R'), 2))],
  },
  {
    num: '261', // Kozuki Raid
    text: "Put a creature card from your hand onto the battlefield. It gains haste until end of turn. Sacrifice it at the beginning of the next end step.",
    abilities: [
      spell('Put a creature in with haste; sacrifice it at end step', (x) => {
        const c = putFromHand(x, x.me, 'Put a creature card from your hand onto the battlefield', (i) => isCreatureCard(x, i))
        if (!c) return
        x.pump(c, 0, 0, ['haste'])
        x.delay('nextEndStep', 'sacrificeLater', { iid: c })
      }),
      sacrificeLater,
    ],
  },
  {
    num: '262', // Lineage Factor Replication
    text: "Enchanted creature has \"{T}: Create a token that's a copy of this creature, except it's an artifact and has haste. Exile it at the beginning of the next end step.\"",
    statics: [{ applies: (i, x) => x.attachedTo(x.self) === i, grantAbilities: ['lineageCopy'] }],
    grants: {
      lineageCopy: tapAbility('lineageCopy', 'Token copy of this creature (artifact, haste; exiled at end step)', '{T}', (x) => {
        const t = x.tokenCopy(x.me, x.self, { types: ['Artifact'], keywords: ['haste'] })
        x.delay('nextEndStep', 'exileLater', { iid: t })
      }),
      exileLater,
    },
    abilities: [
      spell('Enchant creature', () => {}, (x) => void x.target('Enchant target creature', x.creatures())),
      etb('Attach to the creature', (x) => {
        const t = auraTarget(x)
        if (t && x.inst(t)?.zone === 'battlefield') x.attach(x.self, t)
      }),
    ],
  },
  {
    num: '263', // Magma Sea King
    text: "Magma Sea King's power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1. Whenever Magma Sea King or another Sea Serpent enters under your control, it deals damage equal to its power to any target.",
    statics: [{ applies: (i, x) => i === x.self, power: (_, x) => graveyardTypes(x), toughness: (_, x) => graveyardTypes(x) + 1 }],
    abilities: [
      trig('serpent', 'It deals damage equal to its power to any target', (e, x) => e.type === 'enters' && e.controller === x.me && (e.iid === x.self || x.is(e.iid, 'Sea Serpent')), (x) => {
        const src = x.event?.type === 'enters' ? x.event.iid : x.self
        const n = x.derived(src).power
        const t = x.target(`${x.name(src)} deals ${n} damage to any target`, anyTarget(x))
        if (t) x.damage(t, n, src)
      }),
    ],
  },
  {
    num: '264', // Marine Cannon Battery
    text: "Sacrifice a creature: Marine Cannon Battery deals 1 damage to any target.",
    abilities: [
      act('fire', '1 damage to any target', 'Sacrifice a creature', (x) => {
        const t = x.target('Deal 1 damage to any target', anyTarget(x))
        if (t) x.damage(t, 1)
      }, { pay: (x) => void sacFor(x, 'Sacrifice a creature', (i) => x.derived(i).isCreature) }),
    ],
  },
  {
    num: '265', // Masira, Salvage King
    text: "Whenever Masira deals combat damage to a player, create a Treasure and exile the top card of that player's library. Until end of turn, you may cast that card. If it's an artifact or land card, you may instead put it onto the battlefield under your control (a land enters tapped). Dash {1}{R}.",
    abilities: [
      {
        id: 'dash',
        kind: 'castOption',
        label: 'Cast with dash (haste; returns to hand at end step)',
        cost: '{1}{R}',
        zones: ['hand'],
        after: (x) => {
          x.memo(x.self, 'dashed', true)
        },
      },
      trig('dashed', 'Dash: haste; return to hand at end step', (e, x) => entersSelf(e, x) && !!x.inst(x.self)?.memo?.dashed, (x) => {
        x.pump(x.self, 0, 0, ['haste'])
        x.delay('nextEndStep', 'dashReturn')
      }),
      {
        id: 'dashReturn',
        kind: 'delayed',
        label: 'Masira returns to hand (dash)',
        effect: (x) => {
          if (x.inst(x.self)?.zone === 'battlefield') x.bounce(x.self)
        },
      },
      trig('hit', 'Treasure; exile their top card (you may cast it this turn)', combatDamagePlayerSelf, (x) => {
        x.treasure(x.me)
        const top = x.zone(x.opp, 'library')[0]
        if (!top) return
        x.move(top, 'exile')
        x.log(`${pname(x, x.me)} exiled ${x.name(top)} from the top of ${pname(x, x.opp)}'s library`)
        if ((cardType(x, top, 'Artifact') || x.is(top, 'Land')) && x.may(`Put ${x.name(top)} onto the battlefield under your control instead?`)) {
          x.move(top, 'battlefield', { controller: x.me, tapped: x.is(top, 'Land') })
          return
        }
        const c = x.inst(top)
        if (c) c.playableThisTurn = true
      }),
    ],
  },
  {
    num: '266', // Mirage Tempo
    text: "Add two mana in a random combination of colors. Draw two cards.",
    abilities: [
      spell('Two random mana; draw two', (x) => {
        const colors = ['W', 'U', 'B', 'R', 'G']
        x.addMana(x.me, [x.random(colors, 1)[0] as Color, x.random(colors, 1)[0] as Color])
        x.draw(x.me, 2)
      }),
    ],
  },
  {
    num: '267', // Momonosuke, Dragon Shogun
    text: "Flying, haste. You may exert Momonosuke as he attacks. When you do, he deals damage equal to his power to target creature an opponent controls.",
    abilities: [
      trig('exert', 'Exert: damage equal to his power to an opposing creature', attacksSelf, (x) => {
        x.noUntap(x.self)
        const t = x.target(`Momonosuke deals ${x.derived(x.self).power} damage to target creature an opponent controls`, x.creatures(x.opp))
        if (t) x.damage(t, x.derived(x.self).power)
      }, { optional: true }),
    ],
  },
  {
    num: '268', // Mother Flame Ignition
    text: "Each player discards their hand, then draws seven cards. Add {C}{C}.",
    abilities: [
      spell('Each player discards their hand and draws seven; add {C}{C}', (x) => {
        for (const p of [x.me, x.opp] as P[]) {
          const hand = [...x.zone(p, 'hand')]
          for (const i of hand) x.move(i, 'graveyard')
          if (hand.length) x.log(`${pname(x, p)} discarded their hand`)
        }
        for (const p of [x.me, x.opp] as P[]) x.draw(p, 7)
        x.addMana(x.me, ['C', 'C'])
      }),
    ],
  },
  {
    num: '269', // Mr. 2 Bon Clay, Clone-Clone Okama
    text: "{T}: Create a token copy of another target nontoken creature you control. It gains haste. Sacrifice it at the beginning of the next end step.",
    abilities: [
      tapAbility('clone', 'Token copy of another nontoken creature you control (haste; sacrificed at end step)', '{T}', (x) => {
        const t = x.target('Copy another target nontoken creature you control', x.creatures(x.me).filter((i) => i !== x.self && !x.inst(i)?.isToken))
        if (!t) return
        sacrificeAtEnd(x, x.tokenCopy(x.me, t, { keywords: ['haste'] }))
      }),
      sacrificeLater,
    ],
  },
  { num: '270', text: "Haste. Prowess. Fishman Karate (Damage this deals can't be prevented. It damages Intangible creatures as though it had Haki.)", keywords: ['haste', 'prowess', "damage can't be prevented"] }, // Namur
  {
    num: '271', // Portgas D. Ace, Fire Fist
    text: "Haste, Intangible. Whenever Ace attacks, he deals 2 damage to target creature defending player controls.",
    abilities: [
      trig('attack', '2 damage to a creature defending player controls', attacksSelf, (x) => {
        const t = x.target('Ace deals 2 damage to target creature defending player controls', x.creatures(x.opp))
        if (t) x.damage(t, 2)
      }),
    ],
  },
  {
    num: '273', // Raid on God Valley
    text: "Draw two cards, then discard two cards. If you discarded a legendary card this way, create a Treasure token. Flashback {2}{R}.",
    abilities: [
      spell('Draw two, discard two; a legendary discard makes a Treasure', (x) => {
        x.draw(x.me, 2)
        const gone = x.discard(x.me, 2)
        if (gone.some((i) => /Legendary/.test(x.card(i)?.type ?? ''))) x.treasure(x.me)
      }),
    ],
  },
  {
    num: '274', // Raid on Onigashima
    text: "Create two 1/1 red Samurai creature tokens with haste. Creatures you control get +1/+0 until end of turn.",
    abilities: [
      spell('Two hasty Samurai; your creatures get +1/+0', (x) => {
        x.token(x.me, tok('Samurai', 'Creature — Samurai', '1/1', 'Haste', 'R'), 2)
        for (const c of x.creatures(x.me)) x.pump(c, 1, 0)
      }),
    ],
  },
  {
    num: '275', // Ripley, Elbaph Warrior
    text: "Haste. When Ripley enters, discard up to two cards, then draw that many cards. Whenever Ripley attacks, if there are seven or more cards in your graveyard, exile a card at random from your graveyard. You may play that card this turn.",
    abilities: [
      etb('Discard up to two, draw that many', (x) => {
        const hand = x.zone(x.me, 'hand')
        const gone = x.choose('Discard up to two cards (then draw that many)', hand, { min: 0, max: 2 })
        for (const i of gone) x.move(i, 'graveyard')
        if (gone.length) x.log(`${pname(x, x.me)} discarded ${gone.map((i) => x.name(i)).join(', ')}`)
        x.draw(x.me, gone.length)
      }),
      trig('attack', 'Exile a random graveyard card; you may play it this turn', (e, x) => attacksSelf(e, x) && x.zone(x.me, 'graveyard').length >= 7, (x) => {
        const [c] = x.random(x.zone(x.me, 'graveyard'), 1)
        if (!c) return
        x.move(c, 'exile')
        const i = x.inst(c)
        if (i) i.playableThisTurn = true
        x.log(`${x.name(c)} was exiled at random — playable this turn`)
      }),
    ],
  },
  {
    num: '276', // Ryuma, the Sword God
    text: "First strike. Whenever Ryuma deals combat damage to a player, he deals that much damage to target creature that player controls.",
    abilities: [
      trig('hit', 'That much damage to a creature that player controls', combatDamagePlayerSelf, (x) => {
        const n = x.event?.type === 'combatDamage' ? x.event.amount : 0
        const t = x.target(`Ryuma deals ${n} damage to target creature that player controls`, x.creatures(x.opp))
        if (t) x.damage(t, n)
      }),
    ],
  },
  {
    num: '277', // Ryusei Kazan
    text: "Ryusei Kazan deals 5 damage to target creature or planeswalker. If that permanent would die this turn, exile it instead.",
    abilities: [
      spell('5 damage; if it would die this turn, exile it instead', (x) => {
        const t = tgt(x)
        if (!t) return
        x.pump(t, 0, 0, ['exile if it would die'])
        x.damage(t, 5)
      }, (x) => void x.target('Target creature or planeswalker', creatureOrPw(x))),
    ],
  },
  {
    num: '278', // Sabo, Flame Emperor
    text: "Haste. Dragon Claw — Whenever Sabo deals combat damage to a player, destroy target artifact or land that player controls. Nakama — Whenever a Straw-Hat enters under your control, Sabo deals 1 damage to any target. If that Straw-Hat is a Luffy, Sabo deals 3 damage instead.",
    abilities: [
      trig('hit', 'Dragon Claw: destroy an artifact or land that player controls', combatDamagePlayerSelf, (x) => {
        const t = x.target('Destroy target artifact or land that player controls', x.battlefield(x.opp).filter((i) => x.is(i, 'Land') || cardType(x, i, 'Artifact')))
        if (t) x.destroy(t)
      }),
      trig('nakama', 'Nakama: 1 damage (3 if it’s a Luffy)', nakama, (x) => {
        const sh = x.event?.type === 'enters' ? x.event.iid : ''
        const n = /\bLuffy\b/.test(x.name(sh)) ? 3 : 1
        const t = x.target(`Sabo deals ${n} damage to any target`, anyTarget(x))
        if (t) x.damage(t, n)
      }),
    ],
  },
  {
    num: '279', // Sanji, Black Leg
    text: "Haste. Whenever Sanji enters or attacks, create a Food token. Diable Jambe — Sacrifice a Food: Sanji deals 2 damage to target creature or planeswalker. Activate only once each turn.",
    abilities: [
      etb('Create a Food', (x) => void x.food(x.me)),
      trig('attack', 'Create a Food', attacksSelf, (x) => void x.food(x.me)),
      act('jambe', 'Diable Jambe: 2 damage to a creature or planeswalker', 'Sacrifice a Food', (x) => {
        const t = x.target('Sanji deals 2 damage to target creature or planeswalker', creatureOrPw(x))
        if (t) x.damage(t, 2)
      }, {
        oncePerTurn: true,
        pay: (x) => void sacFor(x, 'Sacrifice a Food', (i) => x.is(i, 'Food')),
      }),
    ],
  },
  {
    num: '280', // Scopper Gaban, Roger's Right Hand
    text: "Loyalty 4. Gaban enters with two additional loyalty counters if you control Roger or Rayleigh. +1: Target creature you control fights target creature you don't control. −3: Create a 5/5 green Giant creature token with trample. −7: Creatures you control get +4/+4 and gain trample until end of turn.",
    abilities: [
      trig('replaceLoyaltyBonus', 'Two more loyalty with Roger or Rayleigh', (e, x) => entersSelf(e, x) && x.battlefield(x.me).some((i) => i !== x.self && /\b(Roger|Rayleigh)\b/.test(x.name(i))), (x) => x.counters(x.self, 'loyalty', 2)),
      loyalty(1, 'Your creature fights one you don’t control', (x) => {
        const a = x.target('Target creature you control', x.creatures(x.me))
        const b = x.target("Target creature you don't control", x.creatures().filter((i) => x.inst(i)?.controller !== x.me))
        if (a && b) x.fight(a, b)
      }),
      loyalty(-3, 'Create a 5/5 green Giant with trample', (x) => void x.token(x.me, tok('Giant', 'Creature — Giant', '5/5', 'Trample', 'G'))),
      loyalty(-7, 'Your creatures get +4/+4 and trample', (x) => x.creatures(x.me).forEach((c) => x.pump(c, 4, 4, ['trample']))),
    ],
  },
  (() => {
    const chapter = (x: Ctx, n: number) => {
      if (n === 1) x.token(x.me, tok('Samurai', 'Creature — Samurai', '2/2', 'Whenever this attacks, create a Treasure.', 'R'))
      if (n === 2) {
        const gone = x.choose('Discard up to two cards (then draw that many)', x.zone(x.me, 'hand'), { min: 0, max: 2 })
        for (const i of gone) x.move(i, 'graveyard')
        x.draw(x.me, gone.length)
      }
      if (n === 3) {
        x.exile(x.self)
        const spirit = x.token(x.me, tok("Oden's Spirit", 'Creature — Spirit', '2/2', '{1}: Create a token copy of another target nonlegendary creature you control. It has haste. Sacrifice it at the next end step.', 'R'))
        x.log(`The Tale of Oden returned as Oden's Spirit${spirit.length ? '' : ''}`)
      }
    }
    const lore = (x: Ctx) => {
      x.counters(x.self, 'lore', 1)
      chapter(x, x.inst(x.self)?.counters.lore ?? 0)
    }
    return {
      num: '282', // The Tale of Oden
      text: "I: Create a 2/2 red Samurai token with \"Whenever this attacks, create a Treasure.\" II: Discard up to two cards, then draw that many. III: Exile this Saga, then return it as Oden's Spirit, a 2/2 Spirit with \"{1}: Create a token copy of another target nonlegendary creature you control. It has haste. Sacrifice it at the next end step.\"",
      abilities: [trig('lore1', 'Chapter I', entersSelf, lore), trig('lore', 'Next chapter', yourMain1, lore)],
    } satisfies Script
  })(),
  {
    num: 'token:Samurai', // The Tale of Oden's Samurai (other Samurai tokens have no text)
    text: 'Whenever this attacks, create a Treasure.',
    abilities: [trig('attack', 'Create a Treasure', (e, x) => attacksSelf(e, x) && /Treasure/.test(x.inst(x.self)?.spec?.text ?? ''), (x) => void x.treasure(x.me))],
  },
  {
    num: "token:Oden's Spirit",
    text: '{1}: Create a token copy of another target nonlegendary creature you control. It has haste. Sacrifice it at the next end step.',
    abilities: [
      act('copy', 'Token copy of another nonlegendary creature you control (haste; sacrificed at end step)', '{1}', (x) => {
        const t = x.target('Copy another target nonlegendary creature you control', x.creatures(x.me).filter((i) => i !== x.self && !/Legendary/.test(x.derived(i).types)))
        if (t) sacrificeAtEnd(x, x.tokenCopy(x.me, t, { keywords: ['haste'] }))
      }),
      sacrificeLater,
    ],
  },
  {
    num: '283', // Thunder Tempo
    text: "Add {R}{R}{R}{R}{R}.",
    abilities: [spell('Add {R}{R}{R}{R}{R}', (x) => x.addMana(x.me, manaOf('R', 5)))],
  },
  {
    num: '284', // Vista, Flower Sword
    text: "First strike. When Vista enters, he deals 2 damage to target creature.",
    abilities: [
      etb('2 damage to target creature', (x) => {
        const t = x.target('Vista deals 2 damage to target creature', x.creatures().filter((i) => i !== x.self))
        if (t) x.damage(t, 2)
      }),
    ],
  },
  (() => {
    const breath = (x: Ctx) => divideDamage(x, 3, pickTargets(x, 'Volcanic Dragon: choose one to three targets', anyTarget(x), 3))
    return {
      num: '285', // Volcanic Dragon of Onigashima
      text: "Flying. Whenever this enters or attacks, it deals 3 damage divided as you choose among one, two or three targets.",
      abilities: [etb('3 damage divided among one to three targets', breath), trig('attack', '3 damage divided among one to three targets', attacksSelf, breath)],
    } satisfies Script
  })(),
  {
    num: '286', // Wano Festival Lights
    text: "Spectacle {R}. Exile the top two cards of your library. Until the end of your next turn, you may play those cards.",
    reminders: ['Spectacle {R}: you may cast it for {R} if an opponent lost life this turn'],
    abilities: [
      spell('Exile the top two; play them until the end of your next turn', (x) => {
        const top = x.zone(x.me, 'library').slice(0, 2)
        for (const i of top) x.move(i, 'exile')
        x.log(`${pname(x, x.me)} exiled ${top.map((i) => x.name(i)).join(', ')} — playable until the end of their next turn`)
        playableUntilNextTurn(x, top)
      }),
      stillPlayable,
    ],
  },
  {
    num: '287', // Wano Fireworks Artisan
    text: "Whenever you cast an instant or sorcery spell, create a 1/1 colorless Firework artifact creature token.",
    abilities: [trig('cast', 'Create a 1/1 Firework', youCast((i, x) => isInstantOrSorcery(x, i)), (x) => void x.token(x.me, tok('Firework', 'Artifact Creature — Firework', '1/1')))],
  },
  {
    num: '288', // Wano Gamble
    text: "Exile the top two cards of your library. Choose one of them. Until the end of your next turn, you may play that card.",
    abilities: [
      spell('Exile the top two; play one until the end of your next turn', (x) => {
        const top = x.zone(x.me, 'library').slice(0, 2)
        for (const i of top) x.move(i, 'exile')
        const [pick] = x.choose('Choose one of them — you may play it until the end of your next turn', top)
        if (pick) {
          x.log(`${pname(x, x.me)} chose ${x.name(pick)}`)
          playableUntilNextTurn(x, [pick])
        }
      }),
      stillPlayable,
    ],
  },
  {
    num: '289', // Whitebeard's Tremor
    text: "Choose one — This deals 2 damage to each creature; or this deals 3 damage to each opponent; or destroy target artifact.",
    abilities: [
      spell("Whitebeard's Tremor", (x) => {
        const m = x.inst(x.self)?.memo?.mode
        if (m === 0) for (const c of x.creatures()) x.damage(c, 2)
        if (m === 1) x.damage(`player:${x.opp}`, 3)
        if (m === 2) {
          const t = tgt(x)
          if (t) x.destroy(t)
        }
      }, (x) => {
        const m = x.mode('Choose one', ['2 damage to each creature', '3 damage to each opponent', 'Destroy target artifact'])
        x.memo(x.self, 'mode', m)
        if (m === 2) x.target('Destroy target artifact', x.battlefield().filter((i) => cardType(x, i, 'Artifact')))
      }),
    ],
  },
  { num: '290', text: "Haste, prowess." }, // Worst Generation Upstart: haste and prowess (read from text)
  {
    num: '291', // X Drake, SWORD Captain
    text: "First strike. When X Drake enters, look at target opponent's hand. Allosaurus — {2}{R}: X Drake becomes 6/4 and gains trample until end of turn. Activate only once each turn.",
    abilities: [
      etb("Look at an opponent's hand", (x) => x.look(`${pname(x, x.opp)}'s hand`, x.zone(x.opp, 'hand'))),
      act('allosaurus', 'Allosaurus: becomes 6/4 with trample', '{2}{R}', (x) => {
        x.setPT(x.self, 6, 4)
        x.pump(x.self, 0, 0, ['trample'])
      }, { oncePerTurn: true }),
    ],
  },
  {
    num: '292', // Xebec's Raid
    text: "Destroy target creature. Xebec's Raid deals 2 damage to that creature's controller.",
    abilities: [
      spell('Destroy a creature; 2 damage to its controller', (x) => {
        const t = tgt(x)
        if (!t) return
        const p = x.inst(t)!.controller
        x.destroy(t)
        x.damage(`player:${p}`, 2)
      }, (x) => void x.target('Destroy target creature', x.creatures())),
    ],
  },
  {
    num: '293', // Yasopp, Red Hair Sniper
    text: "Reach. {T}: Yasopp deals 2 damage to target creature with flying or target planeswalker.",
    abilities: [
      tapAbility('snipe', '2 damage to a flier or a planeswalker', '{T}', (x) => {
        const t = x.target('Yasopp deals 2 damage to target creature with flying or planeswalker', x.battlefield().filter((i) => (x.derived(i).isCreature && x.derived(i).keywords.includes('flying')) || cardType(x, i, 'Planeswalker')))
        if (t) x.damage(t, 2)
      }),
    ],
  },
  {
    num: '294', // Yomi Yomi Overflow
    text: "Each nonland card in your graveyard has escape. The escape cost is its mana cost plus exile three other cards from your graveyard. Whenever a card escapes this turn, you lose 1 life. At the beginning of the end step, sacrifice Overflow.",
    statics: [{ applies: (i, x) => x.inst(i)?.zone === 'graveyard' && x.inst(i)?.owner === x.me && !x.is(i, 'Land'), grantAbilities: ['escape'] }],
    grants: {
      escape: {
        id: 'escape',
        kind: 'castOption',
        label: 'Cast with escape (Yomi Yomi Overflow)',
        cost: 'Its mana cost, and exile three other cards from your graveyard',
        zones: ['graveyard'],
        pay: (x) => {
          const others = x.zone(x.me, 'graveyard').filter((i) => i !== x.self)
          if (others.length < 3) throw new Error('you need three other cards in your graveyard')
          for (const i of x.choose('Escape: exile three other cards from your graveyard', others, { min: 3, max: 3 })) x.exile(i)
          x.loseLife(x.me, 1)
        },
      },
    },
    abilities: [trig('end', 'Sacrifice Yomi Yomi Overflow', (e) => e.type === 'phase' && e.phase === 'end', (x) => x.sacrifice(x.self))],
  },
  {
    num: '295', // Zeus, Homie of the Sky
    text: "Flying. When you cast your next instant or sorcery spell each turn, copy it for each other spell you've cast this turn.",
    abilities: [
      trig('copy', 'Copy it for each other spell cast this turn', firstInstantOrSorcery, (x) => {
        x.setTurnFlag(`zeus:${x.self}`)
        const sp = x.event?.type === 'cast' ? x.event.iid : ''
        const n = Math.max(0, x.turnFlag(`cast:${x.me}`) - 1)
        for (let i = 0; i < n; i++) x.copySpell(sp)
        x.log(`Zeus copied ${x.name(sp)} ${n} time${n === 1 ? '' : 's'}`)
      }),
    ],
  },
]

export type { Ability }
