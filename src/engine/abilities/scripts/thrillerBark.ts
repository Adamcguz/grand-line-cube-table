// Claude's Black-Green Thriller Bark deck (playtest game 9).

import type { P } from '../../game'
import { anyTarget, attacksSelf, combatDamagePlayerSelf, diesSelf, eachEndStep, entersSelf, landfall, makeMana, yourEndStep, yourUpkeep } from '../dsl'
import type { Ctx, ReadCtx, Script } from '../types'

const graveyardCreatures = (x: ReadCtx, p?: P) =>
  (p === undefined ? [...x.zone(0, 'graveyard'), ...x.zone(1, 'graveyard')] : x.zone(p, 'graveyard')).filter((i) => x.is(i, 'Creature'))
const mv = (x: ReadCtx, iid: string) => x.card(iid)?.manaValue ?? 0
const ARMY = { name: 'Pirate Army', type: 'Token Creature — Pirate Army', pt: '0/0', text: '' }

/** "Amass Pirates N": put N +1/+1 counters on an Army you control, creating a 0/0 Pirate Army first if needed. */
function amass(x: Ctx, n: number) {
  let army = x.battlefield(x.me).find((i) => x.is(i, 'Army'))
  if (!army) army = x.token(x.me, ARMY)[0]
  if (army) x.counters(army, '+1/+1', n)
}

/** Reanimate under my control as a Zombie (Hogback). */
function zombify(x: Ctx, iid: string) {
  x.move(iid, 'battlefield', { controller: x.me })
  x.addTypes(iid, ['Zombie'])
  x.log(`${x.name(iid)} returned under ${x.state.players[x.me].name}'s control — it's a Zombie`)
}

export const thrillerScripts: Script[] = [
  {
    num: '147', // Absalom, Invisible Groom
    text: "Suke Suke — Absalom can't be blocked. Whenever Absalom deals combat damage to a player, you may put a creature card from that player's graveyard onto the battlefield under your control.",
    reminders: ["Can't be blocked"],
    abilities: [
      {
        id: 'hit',
        kind: 'triggered',
        label: "Take a creature card from that player's graveyard",
        optional: true,
        on: combatDamagePlayerSelf,
        effect: (x) => {
          const victim = x.event?.type === 'combatDamage' && x.event.player !== undefined ? x.event.player : x.opp
          const [c] = x.choose("Put which creature card onto the battlefield under your control?", graveyardCreatures(x, victim))
          if (c) {
            x.move(c, 'battlefield', { controller: x.me })
            x.log(`${x.name(c)} entered under ${x.state.players[x.me].name}'s control`)
          }
        },
      },
    ],
  },
  {
    num: '150', // Big Mom, Soul Pocus
    text: "Lifelink. Pay 7 life: Draw seven cards. Activate only once each turn. Whenever an opponent loses life, you may have them exile the top card of their library. You may play cards exiled this way.",
    abilities: [
      {
        id: 'draw7',
        kind: 'activated',
        label: 'Draw seven cards',
        cost: 'Pay 7 life',
        oncePerTurn: true,
        pay: (x) => x.loseLife(x.me, 7),
        effect: (x) => x.draw(x.me, 7),
      },
      {
        id: 'soulPocus',
        kind: 'triggered',
        label: 'They exile their top card; you may play it',
        optional: true,
        on: (e, x) => e.type === 'lifeLoss' && e.player === x.opp,
        effect: (x) => {
          const top = x.zone(x.opp, 'library')[0]
          if (!top) return
          x.move(top, 'exile')
          x.note(top, `${x.state.players[x.me].name} may play this (Big Mom)`)
          x.log(`${x.name(top)} was exiled — ${x.state.players[x.me].name} may play it`)
        },
      },
    ],
  },
  {
    num: '158', // Brook, Yomi Yomi Soul
    text: "Flying. When Brook dies, return him to the battlefield at the beginning of the next end step. Whenever Brook enters, each opponent sacrifices a nontoken creature.",
    abilities: [
      { id: 'dies', kind: 'triggered', label: 'Return at the next end step', on: diesSelf, effect: (x) => x.delay('nextEndStep', 'return') },
      {
        id: 'return',
        kind: 'delayed',
        label: 'Brook returns to the battlefield',
        effect: (x) => {
          if (x.inst(x.self)?.zone === 'graveyard') x.move(x.self, 'battlefield')
        },
      },
      {
        id: 'edict',
        kind: 'triggered',
        label: 'Each opponent sacrifices a nontoken creature',
        on: entersSelf,
        effect: (x) => {
          const options = x.creatures(x.opp).filter((i) => !x.inst(i)?.isToken)
          const [c] = x.choose('Sacrifice a nontoken creature (Brook)', options, { decider: x.opp })
          if (c) x.sacrifice(c)
        },
      },
    ],
  },
  {
    num: '159', // CP0 Assassination
    text: "Destroy target creature or planeswalker.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'CP0 Assassination',
        targets: (x) => void x.target('Destroy target creature or planeswalker', x.battlefield().filter((i) => x.derived(i).isCreature || x.is(i, 'Planeswalker'))),
        effect: (x) => {
          const t = x.targets[0]
          if (t) x.destroy(t)
        },
      },
    ],
  },
  {
    num: '162', // Captain Kuro, Hundred Plans
    text: "Deathtouch. Whenever Kuro attacks the player with the most life or tied for most life, you draw a card and you lose 1 life. Whenever Kuro attacks while you have the most life or are tied for most life, create a 1/1 black Cat Pirate creature token.",
    abilities: [
      {
        id: 'mostLife',
        kind: 'triggered',
        label: 'Draw a card and lose 1 life',
        on: (e, x) => attacksSelf(e, x) && x.life(x.opp) >= x.life(x.me),
        effect: (x) => {
          x.draw(x.me, 1)
          x.loseLife(x.me, 1)
        },
      },
      {
        id: 'cat',
        kind: 'triggered',
        label: 'Create a 1/1 Cat Pirate',
        on: (e, x) => attacksSelf(e, x) && x.life(x.me) >= x.life(x.opp),
        effect: (x) => void x.token(x.me, { name: 'Cat Pirate', type: 'Token Creature — Cat Pirate', pt: '1/1', text: '', color: 'B' }),
      },
    ],
  },
  {
    num: '306', // Cat Viper, Mink Tribe Lord
    text: "Landfall — Whenever a land enters under your control, put a +1/+1 counter on target creature you control, then double the number of +1/+1 counters on Cat Viper.",
    abilities: [
      {
        id: 'landfall',
        kind: 'triggered',
        label: '+1/+1 counter, then double Cat Viper’s counters',
        on: landfall,
        effect: (x) => {
          const t = x.target('Put a +1/+1 counter on target creature you control', x.creatures(x.me))
          if (t) x.counters(t, '+1/+1', 1)
          const have = x.inst(x.self)?.counters['+1/+1'] ?? 0
          if (have) x.counters(x.self, '+1/+1', have)
        },
      },
    ],
  },
  {
    num: '307', // Chopper, Monster Point
    text: "When Chopper enters, you gain 3 life and return up to one target creature card from your graveyard to your hand. Rumble Ball — {2}{G}: Chopper becomes 6/6 and gains trample until end of turn. Activate only once each turn.",
    abilities: [
      {
        id: 'etb',
        kind: 'triggered',
        label: 'Gain 3 life, return a creature card to hand',
        on: entersSelf,
        effect: (x) => {
          x.gainLife(x.me, 3)
          const t = x.target('Return up to one creature card from your graveyard to your hand', graveyardCreatures(x, x.me), { optional: true })
          if (t) x.bounce(t)
        },
      },
      {
        id: 'rumble',
        kind: 'activated',
        label: 'Rumble Ball: becomes 6/6 with trample',
        cost: '{2}{G}',
        oncePerTurn: true,
        effect: (x) => {
          x.setPT(x.self, 6, 6)
          x.pump(x.self, 0, 0, ['trample'])
        },
      },
    ],
  },
  {
    num: '166', // Doc Q, Sickly Doctor
    text: "At the beginning of your upkeep, reveal the top card of your library and put it into your hand. You lose life equal to its mana value. Doc Q gets +1/+1 until end of turn for each life you lost this way.",
    abilities: [
      {
        id: 'upkeep',
        kind: 'triggered',
        label: 'Reveal the top card, put it into hand, lose life',
        on: yourUpkeep,
        effect: (x) => {
          const top = x.zone(x.me, 'library')[0]
          if (!top) return
          const n = mv(x, top)
          x.log(`${x.state.players[x.me].name} revealed ${x.name(top)}`)
          x.move(top, 'hand')
          x.loseLife(x.me, n)
          if (n) x.pump(x.self, n, n)
        },
      },
    ],
  },
  {
    num: '167', // Dr. Hogback, Thriller Bark Surgeon
    text: "When Hogback enters, put target creature card from a graveyard onto the battlefield under your control. It's a Zombie in addition to its other types.",
    abilities: [
      {
        id: 'etb',
        kind: 'triggered',
        label: 'Reanimate a creature card as a Zombie',
        on: entersSelf,
        effect: (x) => {
          const t = x.target('Target creature card in a graveyard', graveyardCreatures(x))
          if (t) zombify(x, t)
        },
      },
    ],
  },
  {
    num: '171', // Gecko Moria, Shadow Asgard
    text: "Impending 4—{1}{B}. Whenever Moria enters or attacks, mill four cards, then return a creature card from your graveyard to your hand. Zombies you control get +1/+0.",
    statics: [
      { applies: (iid, x) => iid !== x.self && x.inst(iid)?.controller === x.me && x.is(iid, 'Zombie'), power: 1 },
      // Impending: not a creature while it has time counters.
      { applies: (iid, x) => iid === x.self && (x.inst(x.self)?.counters.time ?? 0) > 0, notCreature: true },
    ],
    abilities: [
      {
        id: 'impending',
        kind: 'castOption',
        label: 'Cast for its impending cost',
        cost: '{1}{B}',
        zones: ['hand'],
        after: (x) => {
          x.memo(x.self, 'impending', true)
        },
      },
      {
        id: 'impendingCounters',
        kind: 'triggered',
        label: 'Enters with four time counters',
        on: (e, x) => entersSelf(e, x) && x.inst(x.self)?.memo?.impending === true,
        effect: (x) => x.counters(x.self, 'time', 4),
      },
      {
        id: 'impendingTick',
        kind: 'triggered',
        label: 'Remove a time counter',
        on: (e, x) => yourEndStep(e, x) && (x.inst(x.self)?.counters.time ?? 0) > 0,
        effect: (x) => x.counters(x.self, 'time', -1),
      },
      {
        id: 'shadows',
        kind: 'triggered',
        label: 'Mill four, then return a creature card to hand',
        on: (e, x) => entersSelf(e, x) || attacksSelf(e, x),
        effect: (x) => {
          x.mill(x.me, 4)
          const [c] = x.choose('Return a creature card from your graveyard to your hand', graveyardCreatures(x, x.me))
          if (c) x.bounce(c)
        },
      },
    ],
  },
  {
    num: '178', // Hogback's Surgery
    text: "Put target creature card from a graveyard onto the battlefield under your control. It's a Zombie in addition to its other types. You lose life equal to its mana value.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: "Hogback's Surgery",
        targets: (x) => void x.target('Target creature card in a graveyard', graveyardCreatures(x)),
        effect: (x) => {
          const t = x.targets[0]
          if (!t || x.inst(t)?.zone !== 'graveyard') return
          zombify(x, t)
          x.loseLife(x.me, mv(x, t))
        },
      },
    ],
  },
  {
    num: '182', // Kaku, CP0 Giraffe
    text: "Deathtouch. When Kaku enters, destroy target creature or planeswalker an opponent controls. You lose 2 life.",
    abilities: [
      {
        id: 'etb',
        kind: 'triggered',
        label: 'Destroy a creature or planeswalker; lose 2 life',
        on: entersSelf,
        effect: (x) => {
          const t = x.target('Destroy target creature or planeswalker an opponent controls', x.battlefield(x.opp).filter((i) => x.derived(i).isCreature || x.is(i, 'Planeswalker')))
          if (t) x.destroy(t)
          x.loseLife(x.me, 2)
        },
      },
    ],
  },
  {
    num: '332', // Mink Electro
    text: "Destroy target permanent. Its controller creates a 3/3 green Mink creature token. That token enters tapped and doesn't untap during its controller's next untap step.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Mink Electro',
        targets: (x) => void x.target('Destroy target permanent', x.battlefield()),
        effect: (x) => {
          const t = x.targets[0]
          if (!t || x.inst(t)?.zone !== 'battlefield') return
          const controller = x.inst(t)!.controller
          x.destroy(t)
          const [mink] = x.token(controller, { name: 'Mink', type: 'Token Creature — Mink', pt: '3/3', text: '', color: 'G' }, 1, { tapped: true })
          if (mink) x.noUntap(mink)
        },
      },
    ],
  },
  {
    num: '405', // Miss Merry Christmas, Mogu Mogu
    text: "{T}, Exile a land card from a graveyard: Add one mana of any color. {B}, {T}, Exile an instant or sorcery card from a graveyard: Each opponent loses 2 life. {G}, {T}, Exile a creature card from a graveyard: You gain 2 life.",
    abilities: (
      [
        ['land', 'Land', '{T}, Exile a land card from a graveyard', 'Add one mana of any color'],
        ['spell', 'InstantSorcery', '{B}, {T}, Exile an instant or sorcery card from a graveyard', 'Each opponent loses 2 life'],
        ['creature', 'Creature', '{G}, {T}, Exile a creature card from a graveyard', 'You gain 2 life'],
      ] as const
    ).map(([id, kind, cost, label]) => ({
      id,
      kind: 'activated' as const,
      label,
      cost,
      mana: id === 'land' ? 'Add one mana of any color' : undefined,
      pay: (x: Ctx) => {
        const all = [...x.zone(0, 'graveyard'), ...x.zone(1, 'graveyard')]
        const options = all.filter((i) => (kind === 'InstantSorcery' ? x.is(i, 'Instant') || x.is(i, 'Sorcery') : x.is(i, kind)))
        const [c] = x.choose(`Exile a ${kind === 'InstantSorcery' ? 'instant or sorcery' : kind.toLowerCase()} card from a graveyard`, options)
        if (!c) throw new Error('No card to exile')
        x.tap(x.self)
        x.exile(c)
      },
      effect: (x: Ctx) => {
        if (id === 'land') makeMana(x, 'Add one mana of any color')
        else if (id === 'spell') x.loseLife(x.opp, 2)
        else x.gainLife(x.me, 2)
      },
    })),
  },
  {
    num: '187', // Moria's Shadow Theft
    text: "Enchant creature card in a graveyard. When this enters, return the enchanted card to the battlefield under your control and attach this to it. It gets -1/-0. When it leaves the battlefield, its owner exiles it.",
    statics: [{ applies: (iid, x) => x.attachedTo(x.self) === iid, power: -1 }],
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: "Moria's Shadow Theft",
        targets: (x) => void x.target('Enchant creature card in a graveyard', graveyardCreatures(x)),
        effect: () => {},
      },
      {
        id: 'etb',
        kind: 'triggered',
        label: 'Return the enchanted card and attach',
        on: entersSelf,
        effect: (x) => {
          const t = String(x.inst(x.self)?.memo?.targets ?? '').split(',')[0]
          if (!t || x.inst(t)?.zone !== 'graveyard') return x.log("Moria's Shadow Theft: the card is no longer in a graveyard")
          x.move(t, 'battlefield', { controller: x.me })
          x.memo(t, 'exileOnLeave', true)
          x.attach(x.self, t)
        },
      },
    ],
  },
  {
    num: '189', // Onigashima Burial
    text: "Search your library for a card and put it into your graveyard, then shuffle. If it's a legendary creature card, scry 1.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Onigashima Burial',
        effect: (x) => {
          const c = x.search(x.me, 'Search for a card to put into your graveyard', () => true, { to: 'graveyard' })
          if (c && x.is(c, 'Legendary') && x.is(c, 'Creature')) x.scry(x.me, 1)
        },
      },
    ],
  },
  {
    num: '192', // Rankyaku Slash
    text: "You may pay 4 life rather than pay {B}{B}. Target creature gets -5/-5 until end of turn. If it dies this turn, its controller loses 2 life.",
    abilities: [
      {
        id: 'payLife',
        kind: 'castOption',
        label: 'Cast paying 4 life instead of {B}{B}',
        cost: '{1}, Pay 4 life',
        zones: ['hand'],
        pay: (x) => x.loseLife(x.me, 4),
      },
      {
        id: 'spell',
        kind: 'spell',
        label: 'Rankyaku Slash',
        targets: (x) => void x.target('Target creature gets -5/-5', x.creatures()),
        effect: (x) => {
          const t = x.targets[0]
          if (!t || x.inst(t)?.zone !== 'battlefield') return
          x.pump(t, -5, -5)
          x.memo(t, 'rankyaku', `${x.self}@${x.state.turn}`)
        },
      },
      {
        id: 'dies',
        kind: 'triggered',
        label: 'Its controller loses 2 life',
        zones: ['graveyard'],
        on: (e, x) => e.type === 'leaves' && e.to === 'graveyard' && e.lki.memo?.rankyaku === `${x.self}@${x.state.turn}`,
        effect: (x) => {
          if (x.event?.type === 'leaves') x.loseLife(x.event.lki.controller, 2)
        },
      },
    ],
  },
  {
    num: '417', // Rob Lucci, Rokushiki Master
    text: "First strike. Soru — Lucci can't be blocked by more than one creature. Shigan — Whenever Lucci deals combat damage to a player, destroy target creature that player controls with toughness 2 or less.",
    reminders: ["Can't be blocked by more than one creature"],
    abilities: [
      {
        id: 'shigan',
        kind: 'triggered',
        label: 'Shigan: destroy a creature with toughness 2 or less',
        on: combatDamagePlayerSelf,
        effect: (x) => {
          const victim = x.event?.type === 'combatDamage' && x.event.player !== undefined ? x.event.player : x.opp
          const t = x.target('Destroy target creature that player controls with toughness 2 or less', x.creatures(victim).filter((i) => x.derived(i).toughness <= 2))
          if (t) x.destroy(t)
        },
      },
    ],
  },
  { num: '528', text: "({T}: Add {B} or {G}.) Enters tapped. When this enters, surveil 1." }, // Seducing Woods: generic
  {
    num: '198', // Shadows of Thriller Bark
    text: "Put target creature card from your graveyard onto the battlefield tapped. At the beginning of each end step, sacrifice it unless you pay 4 life.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Shadows of Thriller Bark',
        targets: (x) => void x.target('Target creature card in your graveyard', graveyardCreatures(x, x.me)),
        effect: (x) => {
          const t = x.targets[0]
          if (!t || x.inst(t)?.zone !== 'graveyard') return
          x.move(t, 'battlefield', { tapped: true })
          x.memo(t, 'shadowsBy', x.self)
          x.log(`${x.name(t)} returned tapped — pay 4 life each end step or sacrifice it`)
        },
      },
      {
        id: 'upkeepCost',
        kind: 'triggered',
        label: 'Pay 4 life or sacrifice',
        zones: ['graveyard', 'exile'],
        on: (e, x) => eachEndStep(e) && x.battlefield().some((i) => x.inst(i)?.memo?.shadowsBy === x.self),
        effect: (x) => {
          for (const i of x.battlefield().filter((b) => x.inst(b)?.memo?.shadowsBy === x.self)) {
            const ctl = x.inst(i)!.controller
            if (x.may(`Pay 4 life to keep ${x.name(i)}?`, ctl)) x.loseLife(ctl, 4)
            else x.sacrifice(i)
          }
        },
      },
    ],
  },
  {
    num: '199', // Shigan
    text: "Destroy target creature with mana value 2 or less. If a creature you controlled died this turn, destroy target creature with mana value 4 or less instead.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Shigan',
        targets: (x) => {
          const max = x.turnFlag(`died:${x.me}`) > 0 ? 4 : 2
          x.target(`Destroy target creature with mana value ${max} or less`, x.creatures().filter((i) => mv(x, i) <= max))
        },
        effect: (x) => {
          const t = x.targets[0]
          if (t) x.destroy(t)
        },
      },
    ],
  },
  {
    num: '202', // Sniper King, Masked Sharpshooter
    text: "Flash. When Sniper King enters and whenever an opponent draws a card except the first one they draw in each of their draw steps, Sniper King deals 1 damage to any target. Then amass Pirates 1.",
    abilities: [
      {
        id: 'shoot',
        kind: 'triggered',
        label: '1 damage to any target, then amass Pirates 1',
        on: (e, x) => entersSelf(e, x) || (e.type === 'draw' && e.player === x.opp && !e.firstInDrawStep),
        effect: (x) => {
          const t = x.target('Sniper King deals 1 damage to any target', anyTarget(x))
          if (t) x.damage(t, 1)
          amass(x, 1)
        },
      },
    ],
  },
  { num: '533', text: "({T}: Add {B} or {G}.)" }, // Thriller Bark Swamps
  {
    num: '209', // Twenty Years Later
    text: "Return target creature card from your graveyard to the battlefield. Flashback {3}{W}. If cast from your graveyard, it enters with two +1/+1 counters.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: 'Twenty Years Later',
        targets: (x) => void x.target('Target creature card in your graveyard', graveyardCreatures(x, x.me).filter((i) => i !== x.self)),
        effect: (x) => {
          const t = x.targets[0]
          if (!t || x.inst(t)?.zone !== 'graveyard') return
          x.move(t, 'battlefield')
          x.log(`${x.name(t)} returned to the battlefield`)
          if (x.inst(x.self)?.castFrom === 'graveyard') x.counters(t, '+1/+1', 2)
        },
      },
    ],
  },
  {
    num: '220', // Zombie Soldier of Thriller Bark
    text: "This can't block. Landfall — Whenever a land enters under your control, if this card is in your graveyard, return it to the battlefield.",
    reminders: ["Can't block"],
    abilities: [
      {
        id: 'landfall',
        kind: 'triggered',
        label: 'Return to the battlefield',
        zones: ['graveyard'],
        on: (e, x) => landfall(e, x) && x.inst(x.self)?.zone === 'graveyard',
        effect: (x) => {
          if (x.inst(x.self)?.zone === 'graveyard') x.move(x.self, 'battlefield')
        },
      },
    ],
  },
]
