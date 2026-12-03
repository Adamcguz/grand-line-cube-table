// Adam's Mardu Kureha deck (playtest game 9). `text` is filled from cards.json by tools/fill-script-text.

import type { GameEvent } from '../../game'
import { anyTarget, combatDamagePlayerSelf, diesSelf, entersSelf, makeMana, nakama, TREASURE, yourUpkeep } from '../dsl'
import type { ReadCtx, Script } from '../types'

const isPermanentCard = (x: ReadCtx, iid: string) => /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(x.card(iid)?.type ?? '')
const manaValue = (x: ReadCtx, iid: string) => x.card(iid)?.manaValue ?? 0
const equipped = (x: ReadCtx) => x.attachedTo(x.self)
const isEquipped = (iid: string, x: ReadCtx) => equipped(x) === iid

export const kurehaScripts: Script[] = [
  {
    num: '379', // Dr. Kureha, Witch of Drum
    text: "Companion: each permanent card in your starting deck has mana value 2 or less. Lifelink. During each of your turns, you may cast one permanent spell with mana value 2 or less from your graveyard.",
    keywords: ['lifelink'],
    abilities: [
      {
        id: 'castFromGraveyard',
        kind: 'activated',
        label: 'Cast a permanent spell (mana value 2 or less) from your graveyard',
        cost: 'Its mana cost',
        oncePerTurn: true,
        effect: (x) => {
          if (x.activePlayer() !== x.me) return x.log('Kureha: only during your turn')
          const options = x.zone(x.me, 'graveyard').filter((i) => isPermanentCard(x, i) && manaValue(x, i) <= 2)
          const [card] = x.choose('Cast which permanent spell from your graveyard?', options)
          if (card) {
            x.move(card, 'stack')
            x.log(`${x.state.players[x.me].name} cast ${x.name(card)} from the graveyard (Kureha)`)
          }
        },
      },
    ],
  },
  {
    num: '231', // Captain's Spoils
    text: "Create two Treasure tokens. Then exile the top card of your library. You may play that card this turn.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: "Captain's Spoils",
        effect: (x) => {
          x.treasure(x.me, 2)
          const top = x.zone(x.me, 'library')[0]
          if (!top) return
          x.move(top, 'exile')
          const c = x.inst(top)
          if (c) c.playableThisTurn = true
          x.log(`${x.name(top)} exiled — playable this turn`)
        },
      },
    ],
  },
  {
    num: '236', // Cross Guild Recruiter
    text: "Haste. When this enters, create a Treasure token. Target creature an opponent controls can't block this turn.",
    abilities: [
      {
        id: 'etb',
        kind: 'triggered',
        label: "Treasure, and a creature can't block",
        on: entersSelf,
        effect: (x) => {
          x.token(x.me, TREASURE)
          const t = x.target("Target creature an opponent controls can't block this turn", x.creatures(x.opp))
          if (t) x.pump(t, 0, 0, ["can't block"])
        },
      },
    ],
  },
  { num: '500', text: "({T}: Add {W} or {B}.) Enters tapped. When this enters, surveil 1." }, // Dressrosa: generic
  {
    num: '435', // Enma, Blade of the Underworld
    text: "Equipped creature gets +4/+0 and has Haki. At the beginning of your upkeep, if Enma is attached to a creature, you lose 1 life. As long as equipped creature is Zoro, it has trample and Enma's upkeep life loss doesn't happen. Equip {2}.",
    statics: [
      { applies: isEquipped, power: 4, keywords: ['haki'] },
      { applies: (iid, x) => isEquipped(iid, x) && /Zoro/.test(x.name(iid)), keywords: ['trample'] },
    ],
    abilities: [
      {
        id: 'upkeep',
        kind: 'triggered',
        label: 'Lose 1 life',
        on: (e, x) => yourUpkeep(e, x) && !!equipped(x),
        effect: (x) => {
          const host = equipped(x)
          if (!host) return
          if (/Zoro/.test(x.name(host))) return x.log('Enma: equipped to Zoro, no life loss')
          x.loseLife(x.me, 1)
        },
      },
    ],
  },
  { num: '506', text: "{T}, Pay 1 life, Sacrifice this: Search your library for a Swamp or Mountain card, put it onto the battlefield, then shuffle." }, // Florian Triangle: generic fetch
  {
    num: '170', // Fukurou, Zipper Mouth
    text: "Menace. Whenever Fukurou deals combat damage to a player, you draw a card and lose 1 life.",
    abilities: [
      {
        id: 'hit',
        kind: 'triggered',
        label: 'Draw a card and lose 1 life',
        on: combatDamagePlayerSelf,
        effect: (x) => {
          x.draw(x.me, 1)
          x.loseLife(x.me, 1)
        },
      },
    ],
  },
  {
    num: '441', // Germa Raid Suit
    text: "Equipped creature gets +1/+0 and has haste and hexproof. Stealth Black — {2}: Equipped creature can't be blocked this turn. Equip {1}.",
    statics: [{ applies: isEquipped, power: 1, keywords: ['haste', 'hexproof'] }],
    abilities: [
      {
        id: 'stealth',
        kind: 'activated',
        label: "Stealth Black: equipped creature can't be blocked this turn",
        cost: '{2}',
        effect: (x) => {
          const host = equipped(x)
          if (host) x.pump(host, 0, 0, ["can't be blocked"])
          else x.log('Germa Raid Suit is not attached')
        },
      },
    ],
  },
  {
    num: '442', // Going Merry
    text: "Crew 1. When Going Merry is put into a graveyard from the battlefield, return it to its owner's hand at the beginning of the next end step. Nakama — Whenever a Straw-Hat enters under your control, Going Merry becomes an artifact creature until end of turn.",
    abilities: [
      { id: 'dies', kind: 'triggered', label: 'Return to hand at the next end step', on: diesSelf, effect: (x) => x.delay('nextEndStep', 'return') },
      {
        id: 'return',
        kind: 'delayed',
        label: 'Going Merry returns to hand',
        effect: (x) => {
          if (x.inst(x.self)?.zone === 'graveyard') x.bounce(x.self)
        },
      },
      {
        id: 'nakama',
        kind: 'triggered',
        label: 'Becomes an artifact creature until end of turn',
        on: nakama,
        effect: (x) => {
          x.addTypes(x.self, ['Artifact', 'Creature'], true)
          x.log('Going Merry becomes an artifact creature until end of turn')
        },
      },
    ],
  },
  {
    num: '018', // Haki Initiate
    text: "Lifelink, Haki. Whenever you cast a Haki card or exile a Haki card for Haki pitch, put a +1/+1 counter on Haki Initiate.",
    abilities: [
      {
        id: 'haki',
        kind: 'triggered',
        label: '+1/+1 counter',
        on: (e: GameEvent, x) => e.type === 'cast' && e.controller === x.me && x.is(e.iid, 'Haki'),
        effect: (x) => {
          const cast = x.event?.type === 'cast' ? x.event.iid : ''
          // Casting with Haki pitch also exiled a Haki card: one more counter.
          x.counters(x.self, '+1/+1', x.inst(cast)?.memo?.hakiPitched ? 2 : 1)
        },
      },
    ],
  },
  {
    num: '024', // Impel Down Jailer
    text: "Flash, ward {2}. If a nontoken creature would enter and it wasn't cast, exile it instead until Jailer leaves the battlefield.",
    abilities: [
      {
        id: 'replaceEnter',
        kind: 'triggered',
        label: 'Exile it instead (until Jailer leaves)',
        on: (e, x) => e.type === 'enters' && e.iid !== x.self && e.from !== 'stack' && !x.inst(e.iid)?.isToken && x.is(e.iid, 'Creature'),
        effect: (x) => {
          if (x.event?.type === 'enters') x.exile(x.event.iid, { until: x.self })
        },
      },
    ],
  },
  {
    num: '397', // Killer, Massacre Soldier
    text: "Double strike. Killer gets +1/+0 for each other Pirate you control.",
    statics: [{ applies: (iid, x) => iid === x.self, power: (_iid, x) => x.battlefield(x.me).filter((i) => i !== x.self && x.is(i, 'Pirate')).length }],
  },
  {
    num: '028', // Kin'emon, Fox-Fire
    text: "When Kin'emon enters, search your library for an Equipment card, reveal it, and put it into your hand. {1}{W}, {T}: You may put an Equipment card from your hand onto the battlefield attached to Kin'emon.",
    abilities: [
      {
        id: 'etb',
        kind: 'triggered',
        label: 'Search for an Equipment card',
        on: entersSelf,
        effect: (x) => void x.search(x.me, 'Search for an Equipment card', (i) => x.is(i, 'Equipment'), { to: 'hand', reveal: true }),
      },
      {
        id: 'suitUp',
        kind: 'activated',
        label: 'Put an Equipment from your hand onto the battlefield attached to Kin\'emon',
        cost: '{1}{W}, {T}',
        pay: (x) => x.tap(x.self),
        effect: (x) => {
          const options = x.zone(x.me, 'hand').filter((i) => x.is(i, 'Equipment'))
          const [eq] = x.choose('Put which Equipment onto the battlefield?', options, { min: 0, max: 1 })
          if (!eq) return
          x.move(eq, 'battlefield')
          x.attach(eq, x.self)
        },
      },
    ],
  },
  {
    num: '401', // Kyros, Undefeated Gladiator
    text: "Kyros can't be blocked by creatures with lesser power. When Kyros dies for the first time each turn, return him to the battlefield tapped at the beginning of the next end step with a +1/+1 counter.",
    reminders: ["Can't be blocked by creatures with lesser power"],
    abilities: [
      {
        id: 'dies',
        kind: 'triggered',
        label: 'Return at the next end step',
        on: (e, x) => diesSelf(e, x) && x.turnFlag(`kyros:${x.self}`) === 0,
        effect: (x) => {
          x.bumpTurnFlag(`kyros:${x.self}`)
          x.delay('nextEndStep', 'return')
        },
      },
      {
        id: 'return',
        kind: 'delayed',
        label: 'Kyros returns tapped with a +1/+1 counter',
        effect: (x) => {
          if (x.inst(x.self)?.zone !== 'graveyard') return
          x.move(x.self, 'battlefield', { tapped: true })
          x.counters(x.self, '+1/+1', 1)
        },
      },
    ],
  },
  { num: '515', text: "{T}, Pay 1 life, Sacrifice this: Search your library for a Plains or Swamp card, put it onto the battlefield, then shuffle." }, // Loguetown: generic fetch
  {
    num: '453', // Luffy's Straw Hat
    text: "Equipped creature gets +1/+1 and has Haki. Whenever equipped creature dies, return Luffy's Straw Hat to your hand. Nakama — Whenever a Straw-Hat enters under your control, you may attach Luffy's Straw Hat to it. Equip {1}.",
    statics: [{ applies: isEquipped, power: 1, toughness: 1, keywords: ['haki'] }],
    abilities: [
      {
        id: 'hostDies',
        kind: 'triggered',
        label: "Return Luffy's Straw Hat to hand",
        on: (e, x) => e.type === 'leaves' && e.to === 'graveyard' && e.attached.includes(x.self),
        effect: (x) => x.bounce(x.self),
      },
      {
        id: 'nakama',
        kind: 'triggered',
        label: "Attach Luffy's Straw Hat to the new Straw-Hat",
        optional: true,
        on: nakama,
        effect: (x) => {
          if (x.event?.type === 'enters') x.attach(x.self, x.event.iid)
        },
      },
    ],
  },
  {
    num: '036', // Marine Checkpoint Sergeant
    text: "First strike. Noncreature spells cost {1} more to cast.",
    costMod: (spell, _caster, x) => (/\bCreature\b/.test(x.card(spell)?.type ?? '') ? 0 : 1),
  },
  {
    num: '037', // Marine Eviction
    text: "Put target creature into its owner's library second from the top. Its controller gains 3 life.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Marine Eviction',
        targets: (x) => void x.target('Put target creature second from the top', x.creatures()),
        effect: (x) => {
          const t = x.targets[0]
          if (!t || x.inst(t)?.zone !== 'battlefield') return
          const controller = x.inst(t)!.controller
          const n = x.name(t)
          x.move(t, 'library', { position: 2 })
          x.log(`${n} was put second from the top of its owner's library`)
          x.gainLife(controller, 3)
        },
      },
    ],
  },
  {
    num: '454', // Milky Dial
    text: "{T}, Sacrifice Milky Dial: Add one mana of any color.",
    abilities: [
      {
        id: 'mana',
        kind: 'activated',
        label: 'Sacrifice for one mana of any color',
        cost: '{T}, Sacrifice',
        mana: 'Add one mana of any color',
        pay: (x) => x.sacrifice(x.self),
        effect: (x) => makeMana(x, 'Add one mana of any color'),
      },
    ],
  },
  { num: '523', text: "({T}: Add {B} or {R}.) Enters tapped. When this enters, surveil 1." }, // Onigashima: generic
  {
    num: '272', // Punk Hazard Clash
    text: "Choose one — This deals 2 damage divided as you choose among one or two targets; or tap target permanent and draw a card.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Punk Hazard Clash',
        targets: (x) => {
          const m = x.mode('Choose one', ['2 damage divided among one or two targets', 'Tap target permanent and draw a card'])
          x.memo(x.self, 'mode', m)
          if (m === 0) {
            const first = x.target('First target (2 damage, or split)', anyTarget(x))
            if (first) x.target('Second target (optional)', anyTarget(x).filter((t) => t !== first), { optional: true })
          } else x.target('Tap target permanent', x.battlefield())
        },
        effect: (x) => {
          if (x.memo(x.self, 'mode') === 1) {
            const t = x.targets[0]
            if (t) {
              x.tap(t)
              x.log(`${x.name(t)} was tapped`)
            }
            x.draw(x.me, 1)
            return
          }
          const ts = x.targets
          if (!ts.length) return
          const split = ts.length === 2 ? x.divide('Divide 2 damage', 2, ts) : [2]
          ts.forEach((t, i) => x.damage(t, split[i] ?? 0))
        },
      },
    ],
  },
  {
    num: '467', // Punk Hazard SAD Factory
    text: "Whenever you cast your first artifact spell each turn, create a Treasure token. {2}, {T}: Create a 1/1 colorless Construct artifact creature token.",
    abilities: [
      {
        id: 'firstArtifact',
        kind: 'triggered',
        label: 'Treasure for your first artifact spell this turn',
        on: (e, x) => e.type === 'cast' && e.controller === x.me && x.is(e.iid, 'Artifact') && x.turnFlag(`artifactSpell:${x.me}`) === 0,
        effect: (x) => {
          x.bumpTurnFlag(`artifactSpell:${x.me}`)
          x.token(x.me, TREASURE)
        },
      },
      {
        id: 'construct',
        kind: 'activated',
        label: 'Create a 1/1 Construct',
        cost: '{2}, {T}',
        pay: (x) => x.tap(x.self),
        effect: (x) => void x.token(x.me, { name: 'Construct', type: 'Token Artifact Creature — Construct', pt: '1/1', text: '' }),
      },
    ],
  },
  {
    num: '471', // Roger's Treasure
    text: "{T}, Sacrifice: Add three mana of any one color. If you control a Pirate, scry 1.",
    abilities: [
      {
        id: 'mana',
        kind: 'activated',
        label: 'Sacrifice for three mana of one color',
        cost: '{T}, Sacrifice',
        mana: 'Add three mana of any one color',
        pay: (x) => x.sacrifice(x.self),
        effect: (x) => {
          makeMana(x, 'Add three mana of any one color')
          if (x.battlefield(x.me).some((i) => x.is(i, 'Pirate'))) x.scry(x.me, 1)
        },
      },
    ],
  },
  {
    num: '051', // Sabaody Coating
    text: "Target creature you control gains protection from the color of your choice until end of turn and can't be blocked this turn. Draw a card.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Sabaody Coating',
        targets: (x) => void x.target('Target creature you control', x.creatures(x.me)),
        effect: (x) => {
          const t = x.targets[0]
          if (t && x.inst(t)?.zone === 'battlefield') {
            const colors = ['white', 'blue', 'black', 'red', 'green']
            const c = colors[x.mode('Protection from which color?', colors.map((k) => k[0]!.toUpperCase() + k.slice(1)))] ?? 'white'
            x.pump(t, 0, 0, [`protection from ${c}`, "can't be blocked"])
          }
          x.draw(x.me, 1)
        },
      },
    ],
  },
  {
    num: '481', // Smoker's Seastone Jitte
    text: "Whenever equipped creature deals combat damage, put two charge counters on this. Remove a charge counter: Choose one — Equipped creature gets +2/+2 until end of turn; or target creature gets -1/-1 and loses Intangible until end of turn; or you gain 2 life. Equip {2}.",
    statics: [{ applies: isEquipped, removeKeywords: ['intangible'] }],
    abilities: [
      {
        id: 'charge',
        kind: 'triggered',
        label: 'Two charge counters',
        on: (e, x) => e.type === 'combatDamage' && e.iid === equipped(x),
        effect: (x) => x.counters(x.self, 'charge', 2),
      },
      {
        id: 'use',
        kind: 'activated',
        label: 'Remove a charge counter: choose one',
        cost: 'Remove a charge counter',
        pay: (x) => {
          if (!(x.inst(x.self)?.counters.charge ?? 0)) throw new Error('No charge counters')
          x.counters(x.self, 'charge', -1)
        },
        effect: (x) => {
          const m = x.mode('Choose one', ['Equipped creature gets +2/+2', 'Target creature gets -1/-1 and loses Intangible', 'You gain 2 life'])
          if (m === 0) {
            const host = equipped(x)
            if (host) x.pump(host, 2, 2)
          } else if (m === 1) {
            const t = x.target('Target creature gets -1/-1 and loses Intangible', x.creatures())
            if (t) x.pump(t, -1, -1, ['-intangible'])
          } else x.gainLife(x.me, 2)
        },
      },
    ],
  },
  {
    num: '281', // Thatch, Fourth Division Commander
    text: "When Thatch enters, create a Food token. Sacrifice a Food: Thatch gets +2/+0 and gains first strike until end of turn. When Thatch dies, create two Food tokens.",
    abilities: [
      { id: 'etb', kind: 'triggered', label: 'Create a Food', on: entersSelf, effect: (x) => void x.food(x.me) },
      {
        id: 'eat',
        kind: 'activated',
        label: '+2/+0 and first strike until end of turn',
        cost: 'Sacrifice a Food',
        pay: (x) => {
          const foods = x.battlefield(x.me).filter((i) => x.inst(i)?.spec?.name === 'Food' || x.is(i, 'Food'))
          const [f] = x.choose('Sacrifice which Food?', foods)
          if (!f) throw new Error('No Food to sacrifice')
          x.sacrifice(f)
        },
        effect: (x) => x.pump(x.self, 2, 0, ['first strike']),
      },
      { id: 'dies', kind: 'triggered', label: 'Create two Food tokens', on: diesSelf, effect: (x) => void x.food(x.me, 2) },
    ],
  },
  {
    num: '065', // Unexpected Return
    text: "Return target creature card with mana value 3 or less from your graveyard to the battlefield.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Unexpected Return',
        targets: (x) => void x.target('Target creature card (mana value 3 or less) in your graveyard', x.zone(x.me, 'graveyard').filter((i) => x.is(i, 'Creature') && manaValue(x, i) <= 3)),
        effect: (x) => {
          const t = x.targets[0]
          if (t && x.inst(t)?.zone === 'graveyard') {
            x.move(t, 'battlefield')
            x.log(`${x.name(t)} returned to the battlefield`)
          }
        },
      },
    ],
  },
  {
    num: '219', // World Government Cover-Up
    text: "Counter target noncreature spell. Its controller discards a card.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'World Government Cover-Up',
        targets: (x) =>
          void x.target(
            'Counter target noncreature spell',
            [...x.zone(0, 'stack'), ...x.zone(1, 'stack')].filter((i) => i !== x.self && !x.is(i, 'Creature')),
          ),
        effect: (x) => {
          const t = x.targets[0]
          if (!t || x.inst(t)?.zone !== 'stack') return
          const controller = x.inst(t)!.controller
          x.counterSpell(t)
          x.discard(controller, 1)
        },
      },
    ],
  },
  {
    num: '429', // Yamato, Oden's Heir
    text: "Vigilance, Haki. Whenever another creature you control attacks, Yamato gets +1/+1 until end of turn. Nakama — Whenever a Straw-Hat enters under your control, put a +1/+1 counter on Yamato.",
    abilities: [
      {
        id: 'ally',
        kind: 'triggered',
        label: '+1/+1 until end of turn',
        on: (e, x) => e.type === 'attacks' && e.controller === x.me && e.iid !== x.self,
        effect: (x) => x.pump(x.self, 1, 1),
      },
      { id: 'nakama', kind: 'triggered', label: '+1/+1 counter', on: nakama, effect: (x) => x.counters(x.self, '+1/+1', 1) },
    ],
  },
]

