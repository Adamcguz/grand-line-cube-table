// Black cards (Milestone 6, batch 3). `text` is the card's text when the script was written.

import type { GameEvent, P } from '../../game'
import { act, anyTarget, attacksSelf, bothPlayers, combatDamagePlayerSelf, creatureDies, dies, entersSelf, etb, landfall, loyalty, manaOf, mv, spell, tapAbility, tgt, tgtIn, trig, yourUpkeep } from '../dsl'
import type { Ability, Ctx, ReadCtx, Script } from '../types'
import { cardType, isCreatureCard, loot, nonlandPerm, pname, tok } from './common'

const SPIRIT = tok('Spirit', 'Creature — Spirit', '1/1', 'Flying', 'B')
const ZOMBIE = tok('Zombie', 'Creature — Zombie', '1/1', '', 'B')
const players = bothPlayers

/** Target player reveals their hand; you choose a nonland card (optionally MV ≤ n); they discard it. */
const handAttack = (x: Ctx, p: P, maxMv = Infinity) => {
  const hand = x.zone(p, 'hand')
  x.reveal(hand, pname(x, p))
  const [c] = x.choose(`Choose a nonland card${maxMv < Infinity ? ` with mana value ${maxMv} or less` : ''} — they discard it`, hand.filter((i) => !x.is(i, 'Land') && mv(x, i) <= maxMv), { reveal: hand })
  if (c) {
    x.move(c, 'graveyard')
    x.log(`${pname(x, p)} discarded ${x.name(c)}`)
  }
}
/** "Target opponent sacrifices a creature" (they choose). */
const edict = (x: Ctx, p: P, filter: (iid: string) => boolean = () => true, what = 'a creature') => {
  const [c] = x.choose(`Sacrifice ${what}`, x.creatures(p).filter(filter), { decider: p })
  if (c) x.sacrifice(c)
  return c
}
const drain = (x: Ctx, p: P, n: number) => {
  x.loseLife(p, n)
  x.gainLife(x.me, n)
}
const oppDraws = (e: GameEvent, x: ReadCtx) => e.type === 'draw' && e.player === x.opp
const isLegendaryCreatureLki = (lki: { num?: string; spec?: { type: string } }, x: ReadCtx) => /Legendary/.test(x.cards[lki.num ?? '']?.type ?? lki.spec?.type ?? '')

export const blackScripts: Script[] = [
  {
    num: '148', // Agent's Report
    text: "Target player reveals their hand. You choose a nonland card from it with mana value 3 or less. That player discards that card.",
    abilities: [
      spell('They discard a nonland card (MV 3 or less) you choose', (x) => {
        const t = tgt(x)
        if (t) handAttack(x, x.playerOf(t), 3)
      }, (x) => void x.target('Target player reveals their hand', players)),
    ],
  },
  {
    num: '149', // Alvida, Iron Mace
    text: "Whenever Alvida or another creature dies, target opponent loses 1 life and you gain 1 life.",
    abilities: [
      trig('dies', 'Drain 1', creatureDies(() => true), (x) => drain(x, x.opp, 1)),
    ],
  },
  {
    num: '151', // Black Hole
    text: "Destroy all creatures. They can't be regenerated.",
    abilities: [spell('Destroy all creatures', (x) => x.creatures().forEach((i) => x.destroy(i)))],
  },
  {
    num: '152', // Black Market Den Den
    text: "Search your library for a card, then shuffle and put it on top. You lose 2 life. You may pay 5 life instead; if you do, put the card into your hand instead.",
    abilities: [
      spell('Search for a card', (x) => {
        const hand = x.mode('Black Market Den Den', ['Put it on top and lose 2 life', 'Pay 5 life and put it into your hand']) === 1
        x.search(x.me, 'Search your library for a card', () => true, { to: hand ? 'hand' : 'top' })
        x.loseLife(x.me, hand ? 5 : 2)
      }),
    ],
  },
  {
    num: '153', // Blood on the Sea
    text: "Target opponent loses X life and you gain X life.",
    abilities: [
      spell('Target opponent loses X life; you gain X', (x) => {
        const n = x.xPaid() ?? x.number('X', 0, 40)
        drain(x, x.opp, n)
      }),
    ],
  },
  {
    num: '154', // Blueno, Door-Door Agent
    text: "When Blueno enters, he can't be blocked this turn. Whenever Blueno deals combat damage to a player, you draw a card and that player discards a card.",
    abilities: [
      etb("Can't be blocked this turn", (x) => x.pump(x.self, 0, 0, ["can't be blocked"])),
      trig('hit', 'Draw; that player discards', combatDamagePlayerSelf, (x) => {
        x.draw(x.me, 1)
        x.discard(x.opp, 1)
      }),
    ],
  },
  {
    num: '155', // Bone-Eater Sea King
    text: "Deathtouch, lifelink. Bone-Eater Sea King's power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1. Whenever Bone-Eater Sea King deals combat damage to a player, mill that many cards. You may return a creature card milled this way to your hand.",
    keywords: ['deathtouch', 'lifelink'],
    statics: [
      {
        applies: (i, x) => i === x.self,
        power: (_, x) => cardTypesInGraveyards(x),
        toughness: (_, x) => cardTypesInGraveyards(x) + 1,
      },
    ],
    abilities: [
      trig('hit', 'Mill that many; may return a creature card milled', combatDamagePlayerSelf, (x) => {
        const n = x.event?.type === 'combatDamage' ? x.event.amount : 0
        const milled = x.mill(x.me, n)
        const [c] = x.choose('You may return a creature card milled this way to your hand', milled.filter((i) => isCreatureCard(x, i)), { min: 0, max: 1 })
        if (c) x.returnCard(c, 'hand')
      }),
    ],
  },
  {
    num: '156', // Bounty Hunter's Payday
    text: "Draw two cards. You lose 2 life.",
    abilities: [
      spell('Draw two, lose 2 life', (x) => {
        x.draw(x.me, 2)
        x.loseLife(x.me, 2)
      }),
    ],
  },
  {
    num: '157', // Brook, Soul King
    text: "Evoke {B}. When Brook enters, target opponent reveals their hand. You choose a nonland card from it. That player discards that card. Then tap up to one target creature that player controls. It doesn't untap during its controller's next untap step.",
    abilities: [
      {
        id: 'evoke',
        kind: 'castOption',
        label: 'Cast with evoke',
        cost: '{B} (sacrificed when it enters)',
        zones: ['hand'],
        after: (x) => {
          x.memo(x.self, 'evoked', true)
        },
      },
      etb('They discard a nonland card you choose; tap one of their creatures', (x) => {
        handAttack(x, x.opp)
        const t = x.target("Tap up to one target creature that player controls (it doesn't untap next time)", x.creatures(x.opp), { optional: true })
        if (t) {
          x.tap(t)
          x.noUntap(t)
        }
        if (x.inst(x.self)?.memo?.evoked) x.sacrifice(x.self)
      }),
    ],
  },
  {
    num: '160', // CP0 Intelligence Report
    text: "Target opponent reveals their hand. You choose a nonland card from it. That player discards that card. You lose 2 life.",
    abilities: [
      spell('They discard a nonland card you choose; you lose 2 life', (x) => {
        handAttack(x, x.opp)
        x.loseLife(x.me, 2)
      }),
    ],
  },
  {
    num: '161', // CP0 Rob Lucci's Order
    text: "Haki pitch. Destroy target nonblack creature.",
    abilities: [
      spell('Destroy target nonblack creature', (x) => {
        const t = tgt(x)
        if (t) x.destroy(t)
      }, (x) => void x.target('Destroy target nonblack creature', x.creatures().filter((i) => !(x.card(i)?.color ?? x.inst(i)?.spec?.color ?? '').includes('B')))),
    ],
  },
  {
    num: '163', // Catarina Devon, Shapeshifter
    text: "When Catarina Devon enters, you may have her become a copy of target creature an opponent controls, except it's black.",
    abilities: [
      trig(
        'copy',
        'Become a copy of an opponent’s creature (except it’s black)',
        entersSelf,
        (x) => {
          const t = x.target('Catarina becomes a copy of target creature an opponent controls', x.creatures(x.opp))
          if (t) x.becomeCopy(x.self, t)
        },
        { optional: true },
      ),
    ],
  },
  {
    num: '164', // Cipher Pol Interrogation
    text: "Target player reveals their hand. You choose a nonland card from it; they discard it. You lose 2 life. Flashback: {2}{B}, pay 2 life.",
    abilities: [
      {
        id: 'flashback',
        kind: 'castOption',
        label: 'Cast with flashback',
        cost: '{2}{B}, Pay 2 life',
        zones: ['graveyard'],
        pay: (x) => x.loseLife(x.me, 2),
        after: (x) => {
          x.memo(x.self, 'flashback', true)
        },
      },
      spell('They discard a nonland card you choose; you lose 2 life', (x) => {
        const t = tgt(x)
        if (t) handAttack(x, x.playerOf(t))
        x.loseLife(x.me, 2)
      }, (x) => void x.target('Target player reveals their hand', players)),
    ],
  },
  {
    num: '165', // Davy Jones' Locker
    text: "Until end of turn, you may play lands and cast spells from your graveyard. If a card would be put into your graveyard this turn, exile it instead. Whenever you cast a spell from your graveyard this turn, you lose 1 life.",
    abilities: [
      spell('Play from your graveyard this turn; cards go to exile instead', (x) => {
        for (const i of x.zone(x.me, 'graveyard')) {
          const c = x.inst(i)
          if (c && i !== x.self) c.playableThisTurn = true
        }
        x.setTurnFlag(`gyExile:${x.me}`)
        x.setTurnFlag(`gyCastLoss:${x.me}`)
        x.log("Until end of turn you may play lands and cast spells from your graveyard (lose 1 life for each spell)")
      }),
    ],
  },
  {
    num: '168', // Emporio Ivankov, Okama Queen
    text: "Death Wink — When Ivankov enters, he deals 2 damage to each creature your opponents control with power 2 or less. Hormones — {B}, {T}: Remove all damage and counters from target creature.",
    abilities: [
      etb('Death Wink: 2 damage to each opposing creature with power 2 or less', (x) => {
        for (const i of x.creatures(x.opp).filter((i) => x.derived(i).power <= 2)) x.damage(i, 2)
      }),
      tapAbility('hormones', 'Hormones: remove all damage and counters from target creature', '{B}, {T}', (x) => {
        const t = x.target('Remove all damage and counters from target creature', x.creatures())
        const c = t ? x.inst(t) : undefined
        if (!c) return
        c.damage = 0
        c.deathtouched = false
        c.counters = {}
        x.log(`${x.name(t!)}: all damage and counters removed`)
      }),
    ],
  },
  {
    num: '169', // Energy Steroid Rush
    text: "Add {B}{B}{B}. You may change any of this mana to a color of your choice. Pay 1 life for each mana whose color you change.",
    abilities: [
      spell('Add {B}{B}{B} (change colors for 1 life each)', (x) => {
        const n = x.number('Change how many of the {B}{B}{B} to another color? (1 life each)', 0, 3)
        const out = manaOf('B', 3 - n)
        for (let k = 0; k < n; k++) out.push(x.chooseColor(`Energy Steroid Rush: which color? (${k + 1} of ${n})`, ['W', 'U', 'R', 'G']))
        if (n) x.loseLife(x.me, n)
        x.addMana(x.me, out)
      }),
    ],
  },
  {
    num: '172', // Hannyabal, Impel Down Deputy
    text: "When Hannyabal enters, target creature an opponent controls gets -2/-2 until end of turn.",
    abilities: [
      etb('Target creature an opponent controls gets -2/-2', (x) => {
        const t = x.target('Target creature an opponent controls gets -2/-2 until end of turn', x.creatures(x.opp))
        if (t) x.pump(t, -2, -2)
      }),
    ],
  },
  {
    num: '173', // Hell's Judgment
    text: "As an additional cost, pay X life. All creatures get -X/-X until end of turn and each planeswalker loses X loyalty.",
    abilities: [
      spell(
        'All creatures get -X/-X; planeswalkers lose X loyalty',
        (x) => {
          const n = Number(x.inst(x.self)?.memo?.x ?? 0)
          for (const i of x.creatures()) x.pump(i, -n, -n)
          for (const i of x.battlefield().filter((i) => cardType(x, i, 'Planeswalker'))) x.counters(i, 'loyalty', -n)
        },
        (x) => {
          const n = x.number('Additional cost: pay X life', 0, Math.max(0, x.life(x.me)))
          x.memo(x.self, 'x', n)
          x.loseLife(x.me, n)
        },
      ),
    ],
  },
  {
    num: '174', // Hody Jones, Monster
    text: "Fishman Karate (Damage this deals can't be prevented. It damages Intangible creatures as though it had Haki.) When Hody enters, creatures your opponents control get -2/-2 until end of turn. Whenever a creature an opponent controls dies, they lose 2 life.",
    keywords: ["damage can't be prevented"],
    abilities: [
      etb('Opposing creatures get -2/-2', (x) => x.creatures(x.opp).forEach((i) => x.pump(i, -2, -2))),
      trig('oppDies', 'They lose 2 life', creatureDies((lki, x) => lki.controller === x.opp), (x) => x.loseLife(x.opp, 2)),
    ],
  },
  {
    num: '175', // Hogback's Dissection
    text: "Destroy target nonartifact creature.",
    abilities: [
      spell('Destroy target nonartifact creature', (x) => {
        const t = tgt(x)
        if (t) x.destroy(t)
      }, (x) => void x.target('Destroy target nonartifact creature', x.creatures().filter((i) => !cardType(x, i, 'Artifact')))),
    ],
  },
  {
    num: '176', // Hogback's Patchwork
    text: "When this enters, mill two cards. When this dies, create a 1/1 black Zombie creature token.",
    abilities: [etb('Mill two', (x) => void x.mill(x.me, 2)), dies('Create a 1/1 Zombie', (x) => void x.token(x.me, ZOMBIE))],
  },
  {
    num: '177', // Hogback's Resurrection
    text: "As an additional cost to cast this spell, sacrifice a creature. Return up to two target creature cards from your graveyard to the battlefield tapped.",
    abilities: [
      spell(
        'Return up to two creature cards tapped',
        (x) => {
          for (const t of x.targets) if (x.inst(t)?.zone === 'graveyard') x.returnCard(t, 'battlefield', { controller: x.me, tapped: true })
        },
        (x) => {
          const [sac] = x.choose('Additional cost: sacrifice a creature', x.creatures(x.me))
          if (sac) x.sacrifice(sac)
          else x.log("Hogback's Resurrection: no creature to sacrifice — check the cost")
          const gy = () => x.zone(x.me, 'graveyard').filter((i) => isCreatureCard(x, i) && !x.targets.includes(i))
          const a = x.target('Return up to two target creature cards (first)', gy(), { optional: true })
          if (a) x.target('Second creature card', gy().filter((i) => i !== a), { optional: true })
        },
      ),
    ],
  },
  {
    num: '179', // Impel Down Level Five Frost
    text: "Destroy all creatures your opponents control with mana value 4 or less. You lose 1 life for each creature destroyed this way.",
    abilities: [
      spell('Destroy their creatures with mana value 4 or less', (x) => {
        let n = 0
        for (const i of x.creatures(x.opp).filter((i) => mv(x, i) <= 4)) if (x.destroy(i)) n++
        x.loseLife(x.me, n)
      }),
    ],
  },
  {
    num: '180', // Impel Down Mass Breakout
    text: "Each player puts a creature card from their graveyard onto the battlefield. Creatures put onto the battlefield this way gain haste until end of turn.",
    abilities: [
      spell('Each player returns a creature card from their graveyard (haste)', (x) => {
        for (const p of [x.me, x.opp] as P[]) {
          const opts = x.zone(p, 'graveyard').filter((i) => isCreatureCard(x, i))
          const [c] = x.choose('Put a creature card from your graveyard onto the battlefield', opts, { decider: p })
          if (!c) continue
          x.returnCard(c, 'battlefield', { controller: p })
          x.pump(c, 0, 0, ['haste'])
        }
      }),
    ],
  },
  {
    num: '181', // Impel Down Torture
    text: "Choose one — Target player discards a card; or target creature gets -2/-2 until end of turn; or target player loses 2 life and you gain 2 life. Escalate—Discard a card.",
    abilities: [
      spell(
        'Impel Down Torture',
        (x) => {
          const modes = String(x.inst(x.self)?.memo?.modes ?? '0').split(',').map(Number)
          const ts = [...x.targets]
          for (const m of modes) {
            const t = ts.shift()
            if (!t) continue
            if (m === 0 && t.startsWith('player:')) x.discard(x.playerOf(t), 1)
            if (m === 1 && x.inst(t)?.zone === 'battlefield') x.pump(t, -2, -2)
            if (m === 2 && t.startsWith('player:')) drain(x, x.playerOf(t), 2)
          }
        },
        (x) => {
          const labels = ['Target player discards a card', 'Target creature gets -2/-2 until end of turn', 'Target player loses 2 life and you gain 2 life']
          const modes: number[] = []
          let left = [0, 1, 2]
          do {
            const m = left[x.mode(modes.length ? 'Escalate: choose another mode' : 'Choose one', left.map((i) => labels[i]!))]!
            modes.push(m)
            left = left.filter((i) => i !== m)
          } while (left.length && x.may('Escalate: discard a card to choose another mode?'))
          modes.sort()
          if (modes.length > 1) x.discard(x.me, modes.length - 1)
          x.memo(x.self, 'modes', modes.join(','))
          for (const m of modes) {
            if (m === 1) x.target('Target creature gets -2/-2', x.creatures())
            else x.target(labels[m]!, players)
          }
        },
      ),
    ],
  },
  {
    num: '183', // Kumacy, Perona's Bodyguard
    text: "Whenever a player sacrifices a permanent, Kumacy deals 1 damage to any target.",
    abilities: [
      trig('sac', '1 damage to any target', (e) => e.type === 'sacrificed', (x) => {
        const t = x.target('Kumacy deals 1 damage to any target', anyTarget(x))
        if (t) x.damage(t, 1)
      }),
    ],
  },
  {
    num: '184', // Kurozumi Curse
    text: "Whenever a creature you control dies, each opponent sacrifices a creature. {2}, Sacrifice a creature: Draw a card.",
    abilities: [
      trig('dies', 'Each opponent sacrifices a creature', creatureDies((lki, x) => lki.controller === x.me), (x) => void edict(x, x.opp)),
      act('draw', 'Draw a card', '{2}, Sacrifice a creature', (x) => x.draw(x.me, 1), {
        pay: (x) => {
          const [c] = x.choose('Sacrifice a creature', x.creatures(x.me))
          if (!c) throw new Error('no creature to sacrifice')
          x.sacrifice(c)
        },
      }),
    ],
  },
  {
    num: '185', // Magellan's Venom Fog
    text: "Target player discards two cards at random.",
    abilities: [
      spell('Target player discards two cards at random', (x) => {
        const t = tgt(x)
        if (!t) return
        const p = x.playerOf(t)
        const gone = x.random(x.zone(p, 'hand'), 2)
        for (const i of gone) x.move(i, 'graveyard')
        if (gone.length) x.log(`${pname(x, p)} discarded ${gone.map((i) => x.name(i)).join(', ')} at random`)
      }, (x) => void x.target('Target player discards two cards at random', players)),
    ],
  },
  {
    num: '186', // Magellan, Chief Warden
    text: "Deathtouch. Whenever an opponent draws a card, they lose 2 life. You gain 2 life whenever you draw a card.",
    abilities: [
      trig('oppDraw', 'That player loses 2 life', oppDraws, (x) => x.loseLife(x.opp, 2)),
      trig('youDraw', 'You gain 2 life', (e, x) => e.type === 'draw' && e.player === x.me, (x) => x.gainLife(x.me, 2)),
    ],
  },
  {
    num: '188', // Mr. 1, Daz Bones
    text: "Mr. 1 can't be dealt damage by creatures with power 3 or less. Whenever Mr. 1 deals combat damage to a player, destroy target creature that player controls.",
    statics: [{ applies: (i, x) => i === x.self, prevent: (src, _c, x) => x.inst(src)?.zone === 'battlefield' && x.derived(src).isCreature && x.derived(src).power <= 3 }],
    abilities: [
      trig('hit', 'Destroy a creature that player controls', combatDamagePlayerSelf, (x) => {
        const t = x.target('Destroy target creature that player controls', x.creatures(x.opp))
        if (t) x.destroy(t)
      }),
    ],
  },
  {
    num: '190', // Perona's Negative Hollows
    text: "At the beginning of your upkeep, create a 1/1 black Spirit token with flying. Sacrifice a Spirit: target creature gets -2/-0 until end of turn.",
    abilities: [
      trig('upkeep', 'Create a 1/1 flying Spirit', yourUpkeep, (x) => void x.token(x.me, SPIRIT)),
      act('hollow', 'Target creature gets -2/-0', 'Sacrifice a Spirit', (x) => {
        const t = x.target('Target creature gets -2/-0 until end of turn', x.creatures())
        if (t) x.pump(t, -2, 0)
      }, {
        pay: (x) => {
          const [c] = x.choose('Sacrifice a Spirit', x.battlefield(x.me).filter((i) => x.is(i, 'Spirit')))
          if (!c) throw new Error('no Spirit to sacrifice')
          x.sacrifice(c)
        },
      }),
    ],
  },
  {
    num: '191', // Perona, Ghost Princess
    text: "Loyalty 3. +1: Create a 1/1 black Spirit creature token with flying. −2: Target creature gets -3/-3 until end of turn.",
    abilities: [
      loyalty(1, 'Create a 1/1 flying Spirit', (x) => void x.token(x.me, SPIRIT)),
      loyalty(-2, 'Target creature gets -3/-3', (x) => {
        const t = x.target('Target creature gets -3/-3 until end of turn', x.creatures())
        if (t) x.pump(t, -3, -3)
      }),
    ],
  },
  {
    num: '193', // Rocks D. Xebec
    text: "Loyalty 4. Whenever a legendary creature dies, put a loyalty counter on Rocks. +1: Each player sacrifices a creature. −3: Rocks deals 4 damage to any target. −8: You get an emblem with \"Whenever a creature an opponent controls dies, that player loses 2 life and you draw a card.\"",
    abilities: [
      trig('legend', 'Put a loyalty counter on Rocks', creatureDies((lki, x) => isLegendaryCreatureLki(lki, x)), (x) => x.counters(x.self, 'loyalty', 1)),
      loyalty(1, 'Each player sacrifices a creature', (x) => {
        for (const p of [x.me, x.opp] as P[]) edict(x, p)
      }),
      loyalty(-3, '4 damage to any target', (x) => {
        const t = x.target('Rocks deals 4 damage to any target', anyTarget(x))
        if (t) x.damage(t, 4)
      }),
      loyalty(-8, 'Emblem: opposing creature deaths drain and draw', (x) => x.emblem(x.me)),
    ],
    emblem: {
      text: 'Whenever a creature an opponent controls dies, that player loses 2 life and you draw a card.',
      abilities: [
        trig('drain', 'That player loses 2 life; you draw a card', creatureDies((lki, x) => lki.controller === x.opp), (x) => {
          x.loseLife(x.opp, 2)
          x.draw(x.me, 1)
        }),
      ],
    },
  },
  {
    num: '194', // Rumbar Pirate Ghost
    text: "Can't block. Whenever a land enters under your control or you sacrifice another creature, you may return Ghost from your graveyard to the battlefield.",
    keywords: ["can't block"],
    abilities: [
      trig(
        'return',
        'Return Rumbar Pirate Ghost from your graveyard',
        (e, x) => landfall(e, x) || (e.type === 'sacrificed' && e.controller === x.me && e.iid !== x.self && /\bCreature\b/.test(x.cards[e.lki.num ?? '']?.type ?? e.lki.spec?.type ?? '')),
        (x) => {
          if (x.inst(x.self)?.zone === 'graveyard') x.returnCard(x.self, 'battlefield', { controller: x.me })
        },
        { zones: ['graveyard'], optional: true },
      ),
    ],
  },
  {
    num: '195', // Sadi, Impel Down Chief Guard
    text: "Menace. Whenever Sadi deals combat damage to a player, put two -1/-1 counters on target creature that player controls.",
    abilities: [
      trig('hit', 'Two -1/-1 counters on a creature that player controls', combatDamagePlayerSelf, (x) => {
        const t = x.target('Put two -1/-1 counters on target creature that player controls', x.creatures(x.opp))
        if (t) x.counters(t, '-1/-1', 2)
      }),
    ],
  },
  (() => {
    const saturn = (x: Ctx) => {
      edict(x, x.opp, (i) => x.derived(i).isCreature || cardType(x, i, 'Planeswalker'), 'a creature or planeswalker')
      const pw = x.battlefield(x.opp).filter((i) => cardType(x, i, 'Planeswalker') && !x.derived(i).isCreature)
      if (!x.creatures(x.opp).length && pw.length) {
        const [w] = x.choose('Sacrifice a planeswalker', pw, { decider: x.opp })
        if (w) x.sacrifice(w)
      }
      x.discard(x.opp, 1)
      x.loseLife(x.opp, 3)
      x.draw(x.me, 1)
      x.gainLife(x.me, 3)
    }
    return {
      num: '196', // Saint Saturn, Warrior God of Science
      text: "Flying. Whenever Saturn enters or attacks, target opponent sacrifices a creature or planeswalker, discards a card, and loses 3 life. You draw a card and gain 3 life.",
      abilities: [etb('Opponent sacrifices, discards, loses 3; you draw and gain 3', saturn), trig('attack', 'Opponent sacrifices, discards, loses 3; you draw and gain 3', attacksSelf, saturn)],
    } satisfies Script
  })(),
  {
    num: '197', // Sanjuan Wolf, Colossal Pirate
    text: "Trample. Sanjuan Wolf can't block. Whenever Sanjuan Wolf attacks, defending player sacrifices a creature with power less than Sanjuan Wolf's power.",
    keywords: ['trample', "can't block"],
    abilities: [
      trig('attack', 'Defending player sacrifices a smaller creature', attacksSelf, (x) => {
        const power = x.derived(x.self).power
        edict(x, x.opp, (i) => x.derived(i).power < power, `a creature with power less than ${power}`)
      }),
    ],
  },
  {
    num: '200', // Shinokuni Gas
    text: "Each opponent sacrifices a creature.",
    abilities: [spell('Each opponent sacrifices a creature', (x) => void edict(x, x.opp))],
  },
  {
    num: '201', // Shiryu of the Rain
    text: "Suke Suke. Shiryu has hexproof as long as he attacked this turn. Whenever Shiryu deals combat damage to a player, destroy target creature that player controls.",
    statics: [{ applies: (i, x) => i === x.self && x.turnFlag(`attacked:${x.self}`) > 0, keywords: ['hexproof'] }],
    abilities: [
      trig('hit', 'Destroy a creature that player controls', combatDamagePlayerSelf, (x) => {
        const t = x.target('Destroy target creature that player controls', x.creatures(x.opp))
        if (t) x.destroy(t)
      }),
    ],
  },
  {
    num: '203', // Soul Contract with Big Mom
    text: "Skip your draw step. Pay 1 life: exile the top card of your library face down; put it into your hand at the beginning of your next end step. You have no maximum hand size.",
    statics: [{ applies: () => false, skipDrawStep: true }],
    reminders: ['You have no maximum hand size'],
    abilities: [
      act('soul', 'Exile the top card face down; it goes to your hand at your next end step', 'Pay 1 life', (x) => {
        const top = x.zone(x.me, 'library')[0]
        if (!top) return
        x.exile(top, { faceDown: true })
        x.delay('yourNextEndStep', 'toHand', { iid: top })
      }, { pay: (x) => x.loseLife(x.me, 1) }),
      {
        id: 'toHand',
        kind: 'delayed',
        label: 'Put the exiled card into your hand',
        effect: (x) => {
          const i = x.data.iid as string
          if (x.inst(i)?.zone === 'exile') {
            x.move(i, 'hand')
            x.log(`${pname(x, x.me)} put the card exiled with Soul Contract into their hand`)
          }
        },
      },
    ],
  },
  {
    num: '204', // Soul Cut
    text: "Target creature gets -1/-1 until end of turn. If a creature died this turn, it gets -13/-13 instead.",
    abilities: [
      spell('Target creature gets -1/-1 (-13/-13 if a creature died this turn)', (x) => {
        const t = tgt(x)
        if (!t) return
        const died = x.turnFlag('died:0') + x.turnFlag('died:1') > 0
        x.pump(t, died ? -13 : -1, died ? -13 : -1)
      }, (x) => void x.target('Target creature', x.creatures())),
    ],
  },
  {
    num: '205', // Soul Pocus Harvest
    preview: (x) => `X = ${2 + 2 * x.turnFlag(`cast:${x.me}`)}`,
    text: "Target player loses X life and you gain X life, where X is two plus twice the number of other spells you've cast this turn.",
    abilities: [
      spell('Target player loses X life; you gain X', (x) => {
        const t = tgt(x)
        if (!t) return
        const n = 2 + 2 * Math.max(0, x.turnFlag(`cast:${x.me}`) - 1)
        drain(x, x.playerOf(t), n)
      }, (x) => void x.target('Target player', players)),
    ],
  },
  {
    num: '206', // Spirit Procession
    text: "Create two 1/1 black Spirit tokens with flying. Flashback {3}{B}.",
    abilities: [spell('Create two 1/1 flying Spirits', (x) => void x.token(x.me, SPIRIT, 2))],
  },
  {
    num: '207', // The Empty Throne
    text: "Look at and play cards from the top of your library, paying life instead of mana. {T}, Sacrifice five nonland permanents: each opponent loses 5 life. Pay 5 life: Untap The Empty Throne.",
    reminders: ['Look at and play cards from the top of your library, paying life instead of mana'],
    abilities: [
      act('look', 'Look at the top card of your library', '—', (x) => {
        const top = x.zone(x.me, 'library')[0]
        if (top) x.look('The top card of your library (you may play it, paying life instead of mana)', [top])
      }),
      tapAbility('throne', 'Each opponent loses 5 life', '{T}, Sacrifice five nonland permanents', (x) => x.loseLife(x.opp, 5), {
        pay: (x) => {
          const perms = nonlandPerm(x, x.me).filter((i) => i !== x.self)
          if (perms.length < 4) throw new Error('you need five nonland permanents')
          const chosen = x.choose('Sacrifice five nonland permanents (The Empty Throne can be one of them)', [x.self, ...perms], { min: 5, max: 5 })
          for (const i of chosen) x.sacrifice(i)
        },
      }),
      act('untap', 'Untap The Empty Throne', 'Pay 5 life', (x) => x.untap(x.self), { pay: (x) => x.loseLife(x.me, 5) }),
    ],
  },
  {
    num: '208', // Thriller Bark Grave Robber
    text: "When this enters, mill three cards. {2}{B}, Exile this from your graveyard: Mill three cards.",
    abilities: [
      etb('Mill three', (x) => void x.mill(x.me, 3)),
      act('mill', 'Mill three cards', '{2}{B}, Exile this from your graveyard', (x) => void x.mill(x.me, 3), { zone: 'graveyard', pay: (x) => x.exile(x.self) }),
    ],
  },
  {
    num: '210', // Underworld Broker's Ledger
    text: "At the beginning of your upkeep, you lose 1 life and draw a card.",
    abilities: [
      trig('upkeep', 'Lose 1 life, draw a card', yourUpkeep, (x) => {
        x.loseLife(x.me, 1)
        x.draw(x.me, 1)
      }),
    ],
  },
  {
    num: '211', // Urouge, Mad Monk
    text: "Whenever Urouge is dealt damage, put that many +1/+1 counters on him.",
    abilities: [
      trig('damaged', 'That many +1/+1 counters', (e, x) => e.type === 'damaged' && e.iid === x.self, (x) => {
        if (x.event?.type === 'damaged') x.counters(x.self, '+1/+1', x.event.amount)
      }),
    ],
  },
  {
    num: '212', // Vasco Shot, Heavy Drinker
    text: "When Vasco Shot enters, you may sacrifice another creature. If you do, draw two cards, then discard a card.",
    abilities: [
      etb('You may sacrifice another creature: draw two, discard one', (x) => {
        const [c] = x.choose('You may sacrifice another creature (draw two, then discard one)', x.creatures(x.me).filter((i) => i !== x.self), { min: 0, max: 1 })
        if (!c) return
        x.sacrifice(c)
        loot(x, 2, 1)
      }),
    ],
  },
  {
    num: '213', // Vergo, Joker's Marine
    text: "Haki. Whenever Vergo deals combat damage to a creature, put a -1/-1 counter on it. Vergo can't be blocked by Marines.",
    reminders: ["Can't be blocked by Marines"],
    abilities: [
      trig('hit', 'Put a -1/-1 counter on that creature', (e, x) => e.type === 'combatDamage' && e.iid === x.self && e.target !== 'player', (x) => {
        if (x.event?.type === 'combatDamage' && x.inst(x.event.target)?.zone === 'battlefield') x.counters(x.event.target, '-1/-1', 1)
      }),
    ],
  },
  {
    num: '214', // Victoria Cindry, Zombie Maid
    text: "Whenever a creature dies, target player loses 1 life and you gain 1 life.",
    abilities: [
      trig('dies', 'Target player loses 1 life; you gain 1', creatureDies(() => true), (x) => {
        const t = x.target('Target player loses 1 life', players)
        if (t) drain(x, x.playerOf(t), 1)
      }),
    ],
  },
  {
    num: '215', // Vinsmoke Reiju, Poison Pink
    text: "Loyalty 4. +1: Put a -1/-1 counter on up to one target creature. −2: Destroy target creature with a -1/-1 counter on it.",
    abilities: [
      loyalty(1, 'A -1/-1 counter on up to one creature', (x) => {
        const t = x.target('Put a -1/-1 counter on up to one target creature', x.creatures(), { optional: true })
        if (t) x.counters(t, '-1/-1', 1)
      }),
      loyalty(-2, 'Destroy a creature with a -1/-1 counter', (x) => {
        const t = x.target('Destroy target creature with a -1/-1 counter on it', x.creatures().filter((i) => !!x.inst(i)?.counters['-1/-1']))
        if (t) x.destroy(t)
      }),
    ],
  },
  {
    num: '216', // Viola, Glare-Glare Seer
    text: "When Viola enters, look at target opponent's hand. Exile a nonland card from it until Viola leaves the battlefield.",
    abilities: [
      etb("Exile a nonland card from an opponent's hand until Viola leaves", (x) => {
        const hand = x.zone(x.opp, 'hand')
        const [c] = x.choose('Exile a nonland card (until Viola leaves)', hand.filter((i) => !x.is(i, 'Land')), { reveal: hand })
        if (c) x.exile(c, { until: x.self, returnTo: 'hand' })
        else x.look(`${pname(x, x.opp)}'s hand`, hand)
      }),
    ],
  },
  {
    num: '217', // Wano's Undying Will
    text: "Put target creature card from your graveyard onto the battlefield with a -1/-1 counter on it. If it's a Samurai, it enters with a +1/+1 counter instead.",
    abilities: [
      spell('Return a creature card with a counter', (x) => {
        const t = tgtIn(x, 'graveyard')
        if (!t) return
        const samurai = x.is(t, 'Samurai')
        x.returnCard(t, 'battlefield', { controller: x.me })
        x.counters(t, samurai ? '+1/+1' : '-1/-1', 1)
      }, (x) => void x.target('Target creature card in your graveyard', x.zone(x.me, 'graveyard').filter((i) => isCreatureCard(x, i)))),
    ],
  },
  {
    num: '218', // Wapol, Baku Baku Glutton
    text: "Sacrifice an artifact or another creature: Put a +1/+1 counter on Wapol and you gain 1 life.",
    abilities: [
      act('eat', '+1/+1 counter and 1 life', 'Sacrifice an artifact or another creature', (x) => {
        x.counters(x.self, '+1/+1', 1)
        x.gainLife(x.me, 1)
      }, {
        pay: (x) => {
          const opts = x.battlefield(x.me).filter((i) => i !== x.self && (x.derived(i).isCreature || cardType(x, i, 'Artifact')))
          const [c] = x.choose('Sacrifice an artifact or another creature', opts)
          if (!c) throw new Error('nothing to sacrifice')
          x.sacrifice(c)
        },
      }),
    ],
  },
]

function cardTypesInGraveyards(x: ReadCtx): number {
  const kinds = ['Artifact', 'Battle', 'Creature', 'Enchantment', 'Instant', 'Kindred', 'Land', 'Planeswalker', 'Sorcery']
  const seen = new Set<string>()
  for (const p of [0, 1] as P[]) {
    for (const i of x.zone(p, 'graveyard')) {
      const t = x.card(i)?.type ?? (x.inst(i)?.basic ? 'Land' : '')
      for (const k of kinds) if (new RegExp(`\\b${k}\\b`).test(t)) seen.add(k)
    }
  }
  return seen.size
}

export type { Ability }
