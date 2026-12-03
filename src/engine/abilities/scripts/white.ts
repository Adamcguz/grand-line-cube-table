// White cards (Milestone 6, batch 1). `text` is the card's text when the script was written.

import type { P, TokenSpec } from '../../game'
import {
  act,
  attacksSelf,
  blockedSelf,
  blocksSelf,
  creatureDies,
  dies,
  etb,
  isType,
  loyalty,
  mv,
  nakama,
  nonland,
  spell,
  tapAbility,
  tgt,
  trig,
  yourCombat,
  yourEndStep,
  yourUpkeep,
  anyTarget,
  entersSelf,
} from '../dsl'
import type { Ctx, ReadCtx, Script } from '../types'

const tok = (name: string, type: string, pt: string, text = '', color = 'W'): TokenSpec => ({ name, type: `Token ${type}`, pt, text, color })
const HUMAN = tok('Human', 'Creature — Human', '1/1')
const MARINE_SOLDIER = tok('Human Soldier Marine', 'Creature — Human Soldier Marine', '1/1')
const COLORS = ['white', 'blue', 'black', 'red', 'green']

const name = (x: ReadCtx, iid: string) => x.name(iid)
const isCreatureCard = (x: ReadCtx, iid: string) => /\bCreature\b/.test(x.card(iid)?.type ?? '')
const nonlandPerm = (x: ReadCtx, p: P) => x.battlefield(p).filter((i) => nonland(x, i))
const stackSpells = (x: ReadCtx) => [...x.zone(0, 'stack'), ...x.zone(1, 'stack')].filter((i) => i !== x.self)
const attacking = (x: ReadCtx) => x.state.combat.attacks.map((a) => a.iid).filter((i) => x.inst(i)?.zone === 'battlefield')
const defender = (x: ReadCtx): P => x.opp
/** Tap a creature; it doesn't untap while `by` stays on the battlefield (and, if given, under `controller`). */
const lockDown = (x: Ctx, t: string, controller?: P) => {
  x.tap(t)
  x.memo(t, 'lockedBy', x.self)
  if (controller !== undefined) x.memo(t, 'lockedController', controller)
  x.log(`${name(x, t)} is tapped and doesn't untap while ${name(x, x.self)} remains`)
}
/** Look at the top N, may put one matching card into hand (revealed), the rest on the bottom. */
const lookTopPick = (x: Ctx, n: number, prompt: string, ok: (iid: string) => boolean) => {
  const top = x.zone(x.me, 'library').slice(0, n)
  const [pick] = x.choose(prompt, top.filter(ok), { min: 0, max: 1, reveal: top })
  if (pick) {
    x.reveal([pick])
    x.move(pick, 'hand')
  }
  const rest = top.filter((i) => i !== pick)
  for (const i of rest) x.move(i, 'library', { position: 'bottom' })
  x.log(`${x.state.players[x.me].name} put ${rest.length} card${rest.length === 1 ? '' : 's'} on the bottom`)
}
const exileReturnAtEnd = (x: Ctx, t: string) => {
  const owner = x.inst(t)?.owner
  x.exile(t)
  x.delay('nextEndStep', 'returnExiled', { iid: t, owner })
}
const returnExiled = {
  id: 'returnExiled',
  kind: 'delayed' as const,
  label: 'Return the exiled card',
  effect: (x: Ctx) => {
    const iid = x.data.iid as string
    if (x.inst(iid)?.zone === 'exile') x.returnCard(iid, 'battlefield', { controller: x.inst(iid)!.owner })
  },
}

export const whiteScripts: Script[] = [
  {
    num: '001', // Armament Haki Coating
    text: "Haki pitch. Target creature gets +2/+2 and gains Haki and indestructible until end of turn.",
    abilities: [
      spell(
        '+2/+2, Haki and indestructible',
        (x) => {
          const t = tgt(x)
          if (t) x.pump(t, 2, 2, ['haki', 'indestructible'])
        },
        (x) => void x.target('Target creature gets +2/+2, Haki and indestructible', x.creatures()),
      ),
    ],
  },
  {
    num: '002', // Bartolomeo, Barrier Man
    text: "Defender. {1}: Barrier — Another target creature or planeswalker you control gains hexproof and indestructible until end of turn. Activate only once each turn. Nakama — Whenever a Straw-Hat enters under your control, draw a card.",
    abilities: [
      act('barrier', 'Barrier: another creature or planeswalker you control gains hexproof and indestructible', '{1}', (x) => {
        const t = x.target('Barrier: choose another creature or planeswalker you control', x.battlefield(x.me).filter((i) => i !== x.self && (x.derived(i).isCreature || isType(x, i, 'Planeswalker'))))
        if (t) x.pump(t, 0, 0, ['hexproof', 'indestructible'])
      }, { oncePerTurn: true }),
      trig('nakama', 'Nakama: draw a card', nakama, (x) => x.draw(x.me, 1)),
    ],
  },
  {
    num: '003', // Bell-mère, Cocoyasi Mother
    text: "Lifelink. When Bell-mère dies, create two 1/1 white Human creature tokens.",
    abilities: [dies('Create two 1/1 Humans', (x) => void x.token(x.me, HUMAN, 2))],
  },
  {
    num: '004', // Borsalino, Kizaru
    text: "Flash, Intangible. When Kizaru enters, exile target tapped creature.",
    abilities: [
      etb('Exile target tapped creature', (x) => {
        const t = x.target('Exile target tapped creature', x.creatures().filter((i) => x.inst(i)?.tapped))
        if (t) x.exile(t)
      }),
    ],
  },
  {
    num: '005', // Buster Call
    text: "Destroy all creatures. They can't be regenerated.",
    abilities: [spell('Destroy all creatures', (x) => x.creatures().forEach((i) => x.destroy(i)))],
  },
  {
    num: '006', // Buster Call Evacuation
    text: "Fading 5. Remove a fade counter: exile target creature. When Evacuation leaves the battlefield, return each card exiled with it to the battlefield under its owner's control.",
    abilities: [
      trig('replaceFading', 'Enters with 5 fade counters', entersSelf, (x) => x.counters(x.self, 'fade', 5)),
      trig('fading', 'Fading: remove a fade counter or sacrifice it', yourUpkeep, (x) => {
        if (x.inst(x.self)?.counters.fade) x.counters(x.self, 'fade', -1)
        else x.sacrifice(x.self)
      }),
      act(
        'evacuate',
        'Exile target creature (until Evacuation leaves)',
        'Remove a fade counter',
        (x) => {
          const t = x.target('Exile target creature', x.creatures())
          if (t) x.exile(t, { until: x.self })
        },
        {
          pay: (x) => {
            if (!x.inst(x.self)?.counters.fade) throw new Error('no fade counter to remove')
            x.counters(x.self, 'fade', -1)
          },
        },
      ),
    ],
  },
  {
    num: '007', // Chouchou, Loyal Dog
    text: "First strike, lifelink. At the beginning of your end step, if you gained life this turn, create a 1/1 white Dog token. Dogs you control have vigilance and \"Whenever this creature blocks, you gain 1 life.\" Then if you control ten or more permanents, create a token copy of each token you control.",
    statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.is(i, 'Dog') && x.derived(i).isCreature, keywords: ['vigilance'], grantAbilities: ['dogBlock'] }],
    grants: {
      dogBlock: trig('dogBlock', 'Dog blocks: gain 1 life', blocksSelf, (x) => x.gainLife(x.me, 1)),
    },
    abilities: [
      trig('endStep', 'Dog token; ten permanents copies your tokens', (e, x) => yourEndStep(e, x), (x) => {
        if (x.turnFlag(`gained:${x.me}`) > 0) x.token(x.me, tok('Dog', 'Creature — Dog', '1/1'))
        else x.log('Chouchou: you gained no life this turn')
        if (x.battlefield(x.me).length >= 10) {
          for (const t of x.battlefield(x.me).filter((i) => x.inst(i)?.isToken)) x.tokenCopy(x.me, t)
        }
      }),
    ],
  },
  {
    num: '008', // Coby, Marine Captain
    text: "Double strike. As Coby enters, choose a color. He has protection from that color.",
    abilities: [
      trig('replaceColor', 'Choose a color: protection from it', entersSelf, (x) => {
        const c = COLORS[x.mode('Coby: choose a color (protection from it)', COLORS)]!
        x.grant(x.self, [`protection from ${c}`])
      }),
    ],
  },
  {
    num: '009', // Denjiro, Ame no Habakiri
    text: "Flash, first strike. When Denjiro enters, tap target creature an opponent controls. It doesn't untap during its controller's untap step for as long as Denjiro remains on the battlefield.",
    abilities: [
      etb('Tap an opponent’s creature; it stays tapped while Denjiro remains', (x) => {
        const t = x.target('Tap target creature an opponent controls', x.creatures(x.opp))
        if (t) lockDown(x, t)
      }),
    ],
  },
  {
    num: '010', // Elbaph Shield Bearer
    text: "Vigilance. Other creatures you control with power 3 or greater have ward {2}.",
    statics: [{ applies: (i, x) => i !== x.self && x.inst(i)?.controller === x.me && x.derived(i).isCreature && x.derived(i).power >= 3, keywords: ['ward'] }],
    reminders: ['Ward {2} on your other creatures with power 3 or greater'],
  },
  {
    num: '011', // Escort to Impel Down
    text: "Exile target creature. For as long as it remains exiled, its owner may pay {4} any time they could cast a sorcery to return it to the battlefield tapped.",
    grants: {
      escortReturn: act('escortReturn', 'Pay {4}: return it to the battlefield tapped (Escort to Impel Down)', '{4}, any time you could cast a sorcery', (x) => {
        x.memo(x.self, 'grants', '')
        x.returnCard(x.self, 'battlefield', { controller: x.inst(x.self)!.owner, tapped: true })
      }, { zone: 'exile' }),
    },
    abilities: [
      spell(
        'Exile target creature',
        (x) => {
          const t = tgt(x)
          if (!t) return
          x.exile(t)
          x.memo(t, 'grants', 'escortReturn')
          x.note(t, 'Escort to Impel Down: its owner may pay {4} (sorcery speed) to return it tapped')
        },
        (x) => void x.target('Exile target creature', x.creatures()),
      ),
    ],
  },
  {
    num: '012', // Fisher Tiger, the Liberator
    text: "Haste. Fishman Karate (Damage this deals can't be prevented. It damages Intangible creatures as though it had Haki.) Creatures you control can't become tapped or lose abilities due to spells or abilities your opponents control.",
    keywords: ['haste', "damage can't be prevented"],
    reminders: ["Creatures you control can't become tapped or lose abilities due to your opponents' spells or abilities"],
  },
  {
    num: '013', // Five Elders' Decree
    text: "Exile a nonland permanent an opponent controls of your choice. This spell doesn't target.",
    abilities: [
      spell('Exile a nonland permanent an opponent controls', (x) => {
        const [c] = x.choose("Exile a nonland permanent an opponent controls (doesn't target)", nonlandPerm(x, x.opp))
        if (c) x.exile(c)
      }),
    ],
  },
  {
    num: '014', // Gan Fall, Former God
    text: "Flying. When Gan Fall enters, create Pierre, a legendary 2/2 white Bird creature token with flying.",
    abilities: [etb('Create Pierre', (x) => void x.token(x.me, tok('Pierre', 'Legendary Creature — Bird', '2/2', 'Flying')))],
  },
  {
    num: '015', // Gathering at God Valley
    text: "When Gathering at God Valley enters, create a 2/2 white Human Marine creature token and a 2/2 white Human Pirate creature token. As long as you control a Marine and a Pirate, creatures you control get +1/+0.",
    statics: [
      {
        applies: (i, x) => x.inst(i)?.controller === x.me && x.derived(i).isCreature && x.creatures(x.me).some((c) => x.is(c, 'Marine')) && x.creatures(x.me).some((c) => x.is(c, 'Pirate')),
        power: 1,
      },
    ],
    abilities: [
      etb('Create a Marine and a Pirate', (x) => {
        x.token(x.me, tok('Human Marine', 'Creature — Human Marine', '2/2'))
        x.token(x.me, tok('Human Pirate', 'Creature — Human Pirate', '2/2'))
      }),
    ],
  },
  {
    num: '016', // Ginny, Revolutionary Warrior
    text: "First strike, lifelink. When Ginny dies, search your library for a legendary creature card with mana value 3 or less, reveal it, put it into your hand, then shuffle.",
    abilities: [
      dies('Search for a legendary creature (MV 3 or less)', (x) =>
        void x.search(x.me, 'Search for a legendary creature card with mana value 3 or less', (i) => /Legendary.*Creature/.test(x.card(i)?.type ?? '') && mv(x, i) <= 3, { to: 'hand', reveal: true }),
      ),
    ],
  },
  {
    num: '017', // Gorosei's Edict
    text: "Each opponent exiles a creature and a planeswalker they control.",
    abilities: [
      spell('Each opponent exiles a creature and a planeswalker', (x) => {
        const [c] = x.choose('Exile a creature you control', x.creatures(x.opp), { decider: x.opp })
        const [w] = x.choose('Exile a planeswalker you control', x.battlefield(x.opp).filter((i) => isType(x, i, 'Planeswalker') && i !== c), { decider: x.opp })
        for (const i of [c, w]) if (i) x.exile(i)
      }),
    ],
  },
  {
    num: '019', // Helmeppo, Loyal Aide
    text: "At the beginning of combat on your turn, put a +1/+1 counter on target creature you control. If you control Coby or a Garp, put two +1/+1 counters on it instead.",
    abilities: [
      trig('combat', '+1/+1 counter (two with Coby or a Garp)', yourCombat, (x) => {
        const t = x.target('Put +1/+1 counters on target creature you control', x.creatures(x.me))
        if (!t) return
        const two = x.battlefield(x.me).some((i) => /\b(Coby|Garp)\b/.test(x.name(i)))
        x.counters(t, '+1/+1', two ? 2 : 1)
      }),
    ],
  },
  {
    num: '020', // Hina, Black Cage
    text: "When Hina enters, exile target nonland permanent an opponent controls until Hina leaves the battlefield.",
    abilities: [
      etb('Exile a nonland permanent until Hina leaves', (x) => {
        const t = x.target('Exile target nonland permanent an opponent controls', nonlandPerm(x, x.opp))
        if (t) x.exile(t, { until: x.self })
      }),
    ],
  },
  {
    num: '021', // Holy Knight Garling's Decree
    text: "Exile all nonland permanents with mana value 3 or more.",
    abilities: [
      spell('Exile all nonland permanents with mana value 3 or more', (x) => {
        for (const i of x.battlefield().filter((i) => nonland(x, i) && !x.inst(i)?.isToken && mv(x, i) >= 3)) x.exile(i)
      }),
    ],
  },
  {
    num: '022', // Hyogoro the Flower
    text: "Other legendary creatures you control have Haki. {T}: Target creature gets +1/+1 until end of turn.",
    statics: [{ applies: (i, x) => i !== x.self && x.inst(i)?.controller === x.me && x.derived(i).isCreature && /Legendary/.test(x.derived(i).types), keywords: ['haki'] }],
    abilities: [
      tapAbility('pump', 'Target creature gets +1/+1', '{T}', (x) => {
        const t = x.target('Target creature gets +1/+1 until end of turn', x.creatures())
        if (t) x.pump(t, 1, 1)
      }),
    ],
  },
  {
    num: '023', // Igaram, Loyal Decoy
    text: "Whenever a spell or ability an opponent controls targets another creature you control, you may change the target to Igaram. When Igaram dies, you may put him on top of your library.",
    reminders: ["When an opponent's spell or ability targets another creature you control, you may change the target to Igaram"],
    abilities: [
      dies('Put Igaram on top of your library', (x) => {
        if (x.inst(x.self)?.zone === 'graveyard') {
          x.move(x.self, 'library', { position: 'top' })
          x.log('Igaram was put on top of his owner’s library')
        }
      }, { optional: true }),
    ],
  },
  {
    num: '025', // Impel Down Level Six Cell
    text: "Flash. Ward {2}. When this enters, exile target nonland permanent an opponent controls until this leaves the battlefield.",
    abilities: [
      etb('Exile a nonland permanent until this leaves', (x) => {
        const t = x.target('Exile target nonland permanent an opponent controls', nonlandPerm(x, x.opp))
        if (t) x.exile(t, { until: x.self })
      }),
    ],
  },
  {
    num: '026', // Impel Down Transfer
    text: "Exile target creature. Its controller gains life equal to its power. If it was a Pirate, you gain that life instead (bounty).",
    abilities: [
      spell(
        'Exile target creature; life equal to its power',
        (x) => {
          const t = tgt(x)
          if (!t) return
          const power = Math.max(0, x.derived(t).power)
          const ctl = x.inst(t)!.controller
          const pirate = x.is(t, 'Pirate')
          x.exile(t)
          x.gainLife(pirate ? x.me : ctl, power)
        },
        (x) => void x.target('Exile target creature', x.creatures()),
      ),
    ],
  },
  {
    num: '027', // Kikunojo, Oiran Samurai
    text: "Flash. When Kikunojo enters, exile target attacking creature until Kikunojo leaves the battlefield.",
    abilities: [
      etb('Exile an attacking creature until Kikunojo leaves', (x) => {
        const t = x.target('Exile target attacking creature', attacking(x))
        if (t) x.exile(t, { until: x.self })
      }),
    ],
  },
  {
    num: '029', // Koala, Fish-Man Karate Instructor
    text: "Fishman Karate (Damage this deals can't be prevented. It damages Intangible creatures as though it had Haki.) When Koala enters, create a 1/1 white Human Rebel creature token. Whenever a creature token you control dies, Koala deals 1 damage to any target.",
    keywords: ["damage can't be prevented"],
    abilities: [
      etb('Create a 1/1 Human Rebel', (x) => void x.token(x.me, tok('Human Rebel', 'Creature — Human Rebel', '1/1'))),
      trig('tokenDies', '1 damage to any target', creatureDies((lki, x) => lki.isToken && lki.controller === x.me), (x) => {
        const t = x.target('Koala deals 1 damage to any target', anyTarget(x))
        if (t) x.damage(t, 1)
      }),
    ],
  },
  {
    num: '030', // Kong, Commander-in-Chief
    text: "Vigilance. Whenever you attack, create a 1/1 white Human Soldier Marine creature token that's tapped and attacking.",
    abilities: [
      trig('attack', 'Create a 1/1 Marine tapped and attacking', (e, x) => e.type === 'attacks' && e.controller === x.me && !x.turnFlag(`kong:${x.self}`), (x) => {
        x.bumpTurnFlag(`kong:${x.self}`)
        const [t] = x.token(x.me, MARINE_SOLDIER, 1, { tapped: true })
        if (t) x.state.combat.attacks.push({ iid: t, target: 'player' })
      }),
    ],
  },
  {
    num: '031', // Kozuki Toki, Time-Time Priestess
    text: "Loyalty 3. +1: Exile up to one target creature you control. Return it to the battlefield under its owner's control at the beginning of the next end step. −2: Draw a card.",
    abilities: [
      loyalty(1, 'Exile up to one creature you control; it returns at the next end step', (x) => {
        const t = x.target('Exile up to one target creature you control', x.creatures(x.me), { optional: true })
        if (t) exileReturnAtEnd(x, t)
      }),
      loyalty(-2, 'Draw a card', (x) => x.draw(x.me, 1)),
      returnExiled,
    ],
  },
  {
    num: '032', // Leo, Tontatta Captain
    text: "First strike. Nui Nui — Whenever Leo attacks, tap target creature defending player controls.",
    abilities: [
      trig('attack', 'Nui Nui: tap a creature defending player controls', attacksSelf, (x) => {
        const t = x.target('Tap target creature defending player controls', x.creatures(defender(x)))
        if (t) x.tap(t)
      }),
    ],
  },
  {
    num: '033', // Level Six Silence
    text: "If a card or token would be put into a graveyard from anywhere, exile it instead. When Level Six Silence enters, draw a card.",
    statics: [{ applies: () => false, exileInsteadOfGraveyard: () => true }],
    abilities: [etb('Draw a card', (x) => x.draw(x.me, 1))],
  },
  {
    num: '034', // Lulusia Erased
    text: "Destroy all lands.",
    abilities: [spell('Destroy all lands', (x) => x.battlefield().filter((i) => x.is(i, 'Land')).forEach((i) => x.destroy(i)))],
  },
  {
    num: '035', // Makino, Partys Bar
    text: "Lifelink. Whenever one or more creatures with power 2 or less enter under your control, draw a card. This ability triggers only once each turn. When Makino dies, if she was a creature, return her to the battlefield under her owner's control. She's an enchantment, not a creature.",
    statics: [{ applies: (i, x) => i === x.self && !!x.inst(i)?.memo?.notCreature, notCreature: true }],
    abilities: [
      trig(
        'enter',
        'Draw a card (once each turn)',
        (e, x) => e.type === 'enters' && e.controller === x.me && !x.turnFlag(`makino:${x.self}`) && x.derived(e.iid).isCreature && x.derived(e.iid).power <= 2,
        (x) => {
          x.bumpTurnFlag(`makino:${x.self}`)
          x.draw(x.me, 1)
        },
      ),
      dies('Return Makino as an enchantment', (x) => {
        const lki = x.event?.type === 'leaves' ? x.event.lki : undefined
        if (lki?.memo?.notCreature) return x.log('Makino was not a creature')
        if (x.inst(x.self)?.zone !== 'graveyard') return
        x.returnCard(x.self, 'battlefield', { controller: x.inst(x.self)!.owner })
        x.memo(x.self, 'notCreature', true)
        x.log("Makino is an enchantment, not a creature")
      }),
    ],
  },
  {
    num: '038', // Marine Interception
    text: "Put target attacking creature on the bottom of its owner's library. Its controller gains life equal to its toughness.",
    abilities: [
      spell(
        'Put an attacking creature on the bottom; its controller gains life',
        (x) => {
          const t = tgt(x)
          if (!t) return
          const tough = Math.max(0, x.derived(t).toughness)
          const ctl = x.inst(t)!.controller
          x.move(t, 'library', { position: 'bottom' })
          x.log(`${name(x, t)} was put on the bottom of its owner's library`)
          x.gainLife(ctl, tough)
        },
        (x) => void x.target('Target attacking creature', attacking(x)),
      ),
    ],
  },
  {
    num: '039', // Marine Recruiter
    text: "When this enters, look at the top four cards of your library. You may reveal a Marine card or a creature card with mana value 2 or less from among them and put it into your hand. Put the rest on the bottom in any order.",
    abilities: [
      etb('Look at the top four', (x) =>
        lookTopPick(x, 4, 'You may reveal a Marine card or a creature card with mana value 2 or less', (i) => /\bMarine\b/.test(x.card(i)?.type ?? '') || (isCreatureCard(x, i) && mv(x, i) <= 2)),
      ),
    ],
  },
  {
    num: '040', // Marine Reinforcements
    text: "Create two 1/1 white Human Soldier Marine creature tokens. If you control fewer creatures than an opponent, create three of those tokens instead and you gain 3 life.",
    abilities: [
      spell('Create Marines', (x) => {
        const behind = x.creatures(x.me).length < x.creatures(x.opp).length
        x.token(x.me, MARINE_SOLDIER, behind ? 3 : 2)
        if (behind) x.gainLife(x.me, 3)
      }),
    ],
  },
  {
    num: '041', // Marineford Siege Wall
    text: "Exile all attacking creatures.",
    abilities: [spell('Exile all attacking creatures', (x) => attacking(x).forEach((i) => x.exile(i)))],
  },
  {
    num: '042', // Navy Tithe
    text: "Whenever an opponent casts a spell, that player may pay {1}. If the player doesn't, you create a Treasure token.",
    abilities: [
      trig('tithe', 'Opponent pays {1} or you create a Treasure', (e, x) => e.type === 'cast' && e.controller === x.opp, (x) => {
        if (x.may('Navy Tithe: pay {1}? (If you don’t, they create a Treasure)', x.opp)) x.log(`${x.state.players[x.opp].name} paid {1}`)
        else x.treasure(x.me)
      }),
    ],
  },
  {
    num: '043', // Nefertari Cobra, King of Alabasta
    text: "Loyalty 4. +1: You gain 2 life. Put a +1/+1 counter on up to one target creature. −3: Exile target nonland permanent an opponent controls until Nefertari Cobra leaves the battlefield.",
    abilities: [
      loyalty(1, 'Gain 2 life; +1/+1 counter on up to one creature', (x) => {
        x.gainLife(x.me, 2)
        const t = x.target('Put a +1/+1 counter on up to one target creature', x.creatures(), { optional: true })
        if (t) x.counters(t, '+1/+1', 1)
      }),
      loyalty(-3, 'Exile a nonland permanent until Cobra leaves', (x) => {
        const t = x.target('Exile target nonland permanent an opponent controls', nonlandPerm(x, x.opp))
        if (t) x.exile(t, { until: x.self })
      }),
    ],
  },
  {
    num: '044', // Olvia, Ohara's Scholar
    text: "When Olvia enters, look at the top three cards of your library. You may reveal a legendary card from among them and put it into your hand. Put the rest on the bottom in any order. When Olvia dies, draw a card.",
    abilities: [
      etb('Look at the top three', (x) => lookTopPick(x, 3, 'You may reveal a legendary card', (i) => /Legendary/.test(x.card(i)?.type ?? ''))),
      dies('Draw a card', (x) => x.draw(x.me, 1)),
    ],
  },
  {
    num: '045', // Ori Ori Cage
    text: "Put target nonland permanent into its owner's library just beneath the top X cards.",
    abilities: [
      spell(
        'Put a nonland permanent beneath the top X cards',
        (x) => {
          const t = tgt(x)
          if (!t) return
          const owner = x.inst(t)!.owner
          const n = x.xPaid() ?? x.number('X (it goes just beneath the top X cards)', 0, x.zone(owner, 'library').length)
          x.move(t, 'library', { position: n + 1 })
          x.log(`${name(x, t)} was put into its owner's library beneath the top ${n} cards`)
        },
        (x) => void x.target('Target nonland permanent', x.battlefield().filter((i) => nonland(x, i))),
      ),
    ],
  },
  {
    num: '046', // Paulie, Rope Foreman
    text: "{T}: Tap target artifact or creature.",
    abilities: [
      tapAbility('tap', 'Tap target artifact or creature', '{T}', (x) => {
        const t = x.target('Tap target artifact or creature', x.battlefield().filter((i) => x.derived(i).isCreature || isType(x, i, 'Artifact')))
        if (t) x.tap(t)
      }),
    ],
  },
  {
    num: '047', // Paw Teleport
    text: "Exile target creature. Return it to the battlefield under its owner's control at the beginning of the next end step. Rebound.",
    abilities: [
      spell(
        'Exile a creature; it returns at the next end step',
        (x) => {
          const t = tgt(x)
          if (t) exileReturnAtEnd(x, t)
          // Rebound: cast from hand → exile it; cast it again at your next upkeep.
          const me = x.inst(x.self)
          if (me?.zone === 'stack' && me.castFrom === 'hand' && !me.memo?.copy) {
            x.move(x.self, 'exile')
            x.log('Paw Teleport was exiled (rebound)')
            x.delay('yourNextUpkeep', 'rebound')
          }
        },
        (x) => void x.target('Exile target creature', x.creatures()),
      ),
      returnExiled,
      {
        id: 'rebound',
        kind: 'delayed',
        label: 'Rebound: cast Paw Teleport from exile',
        effect: (x) => {
          if (x.inst(x.self)?.zone !== 'exile') return
          if (!x.may('Rebound: cast Paw Teleport from exile?')) return
          x.move(x.self, 'stack')
          const t = x.target('Exile target creature', x.creatures())
          const c = x.inst(x.self)
          if (c) c.targets = t ? [t] : []
          x.log('Paw Teleport was cast from exile (rebound) — resolve it from the stack')
        },
      },
    ],
  },
  {
    num: '048', // Rebecca, Undefeated Gladiator
    text: "First strike. Whenever Rebecca blocks or becomes blocked, prevent all combat damage that would be dealt to her this turn.",
    abilities: [
      trig('block', 'Prevent all combat damage to Rebecca this turn', (e, x) => (blocksSelf(e, x) || blockedSelf(e, x)) && !x.turnFlag(`rebecca:${x.self}`), (x) => {
        x.bumpTurnFlag(`rebecca:${x.self}`)
        x.pump(x.self, 0, 0, ['prevent combat damage'])
      }),
    ],
  },
  {
    num: '049', // Reverie Veto
    text: "Counter target spell. If it was a creature spell, you gain 3 life.",
    abilities: [
      spell(
        'Counter target spell',
        (x) => {
          const t = tgt(x)
          if (!t || x.inst(t)?.zone !== 'stack') return
          const creature = isCreatureCard(x, t)
          x.counterSpell(t)
          if (creature) x.gainLife(x.me, 3)
        },
        (x) => void x.target('Counter target spell', stackSpells(x)),
      ),
    ],
  },
  {
    num: '050', // Rokushiki Instructor
    text: "Prowess. Whenever you cast a noncreature spell, create a 1/1 white Human Marine token. If it's your second noncreature spell this turn or later, that token enters with a +1/+1 counter.",
    abilities: [
      trig('noncreature', 'Create a 1/1 Human Marine', (e, x) => e.type === 'cast' && e.controller === x.me && !isCreatureCard(x, e.iid), (x) => {
        const [t] = x.token(x.me, tok('Human Marine', 'Creature — Human Marine', '1/1'))
        if (t && x.turnFlag(`noncreature:${x.me}`) >= 2) x.counters(t, '+1/+1', 1)
      }),
    ],
  },
  {
    num: '052', // Seastone Shatter
    text: "Choose one: destroy target artifact or enchantment; or until end of turn, target Fruit-User loses all abilities and can't attack or block.",
    abilities: [
      spell(
        'Seastone Shatter',
        (x) => {
          const t = tgt(x)
          if (!t) return
          if (x.inst(x.self)?.memo?.mode === 1) x.pump(t, 0, 0, ['no abilities', "can't attack", "can't block"])
          else x.destroy(t)
        },
        (x) => {
          const m = x.mode('Choose one', ['Destroy target artifact or enchantment', 'Target Fruit-User loses all abilities and can’t attack or block'])
          x.memo(x.self, 'mode', m)
          if (m === 0) x.target('Destroy target artifact or enchantment', x.battlefield().filter((i) => isType(x, i, 'Artifact') || isType(x, i, 'Enchantment')))
          else x.target('Target Fruit-User', x.battlefield().filter((i) => x.is(i, 'Fruit-User')))
        },
      ),
    ],
  },
  {
    num: '053', // Seastone Warden
    text: "Activated abilities of artifacts and Fruit-Users your opponents control can't be activated.",
    reminders: ["Activated abilities of artifacts and Fruit-Users your opponents control can't be activated"],
  },
  {
    num: '054', // Sengoku the Buddha
    text: "Loyalty 5. +1: Create two 1/1 white Human Soldier Marine creature tokens. −2: Shockwave — Exile target tapped creature. −7: You get an emblem with \"Marines you control get +2/+2 and have vigilance.\"",
    abilities: [
      loyalty(1, 'Create two 1/1 Marines', (x) => void x.token(x.me, MARINE_SOLDIER, 2)),
      loyalty(-2, 'Shockwave: exile target tapped creature', (x) => {
        const t = x.target('Exile target tapped creature', x.creatures().filter((i) => x.inst(i)?.tapped))
        if (t) x.exile(t)
      }),
      loyalty(-7, 'Emblem: Marines you control get +2/+2 and have vigilance', (x) => x.emblem(x.me)),
    ],
    emblem: {
      text: 'Marines you control get +2/+2 and have vigilance.',
      statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && x.derived(i).isCreature && x.is(i, 'Marine'), power: 2, toughness: 2, keywords: ['vigilance'] }],
    },
  },
  {
    num: '055', // Sentomaru, Pacifista Commander
    text: "When Sentomaru enters, create a 3/3 colorless Construct artifact creature token named Pacifista.",
    abilities: [etb('Create Pacifista', (x) => void x.token(x.me, tok('Pacifista', 'Artifact Creature — Construct', '3/3', '', '')))],
  },
  {
    num: '056', // Seraphim Assembly Tech
    text: "When this enters, create a 3/3 colorless Seraphim artifact creature token with first strike. Artifact creature tokens you control have first strike.",
    statics: [{ applies: (i, x) => x.inst(i)?.controller === x.me && !!x.inst(i)?.isToken && isType(x, i, 'Artifact') && x.derived(i).isCreature, keywords: ['first strike'] }],
    abilities: [etb('Create a 3/3 Seraphim', (x) => void x.token(x.me, tok('Seraphim', 'Artifact Creature — Seraphim', '3/3', 'First strike', '')))],
  },
  {
    num: '057', // Seraphim Purge
    text: "Choose one — Destroy all artifact creatures and all creature tokens; or destroy all creatures with power 3 or less.",
    abilities: [
      spell('Seraphim Purge', (x) => {
        const m = x.mode('Choose one', ['Destroy all artifact creatures and all creature tokens', 'Destroy all creatures with power 3 or less'])
        const doomed = x.creatures().filter((i) => (m === 0 ? isType(x, i, 'Artifact') || x.inst(i)?.isToken : x.derived(i).power <= 3))
        for (const i of doomed) x.destroy(i)
      }),
    ],
  },
  {
    num: '058', // Smoker, White Hunter
    text: "Intangible. When Smoker enters, tap target creature an opponent controls. It doesn't untap during its controller's untap step for as long as you control Smoker.",
    abilities: [
      etb('Tap an opponent’s creature; it stays tapped while you control Smoker', (x) => {
        const t = x.target('Tap target creature an opponent controls', x.creatures(x.opp))
        if (t) lockDown(x, t, x.me)
      }),
    ],
  },
  {
    num: '059', // Tama, Millet Girl
    text: "{T}: Another target creature you control gains protection from the color of your choice until end of turn.",
    abilities: [
      tapAbility('protect', 'Another creature you control gains protection from a color', '{T}', (x) => {
        const t = x.target('Another target creature you control', x.creatures(x.me).filter((i) => i !== x.self))
        if (!t) return
        const c = COLORS[x.mode('Protection from which color?', COLORS)]!
        x.pump(t, 0, 0, [`protection from ${c}`])
      }),
    ],
  },
  {
    num: '060', // Tashigi, Sword Collector
    text: "First strike. Equip abilities you activate cost {1} less. Whenever an Equipment enters under your control, you may attach it to Tashigi.",
    abilityCostMod: (source, ability, x) => (ability === 'equip' && x.inst(source)?.controller === x.me ? -1 : 0),
    abilities: [
      trig('equipment', 'Attach the Equipment to Tashigi', (e, x) => e.type === 'enters' && e.controller === x.me && isType(x, e.iid, 'Equipment'), (x) => {
        const eq = x.event?.type === 'enters' ? x.event.iid : ''
        if (eq) x.attach(eq, x.self)
      }, { optional: true }),
    ],
  },
  {
    num: '061', // Terracotta, Alabasta Veteran
    text: "Whenever a nontoken creature you control dies, create a 1/1 white Spirit creature token with flying.",
    abilities: [
      trig('dies', 'Create a 1/1 Spirit with flying', creatureDies((lki, x) => !lki.isToken && lki.controller === x.me), (x) => void x.token(x.me, tok('Spirit', 'Creature — Spirit', '1/1', 'Flying'))),
    ],
  },
  {
    num: '062', // The Reverie
    text: "Choose two: lands; cards in hand; creatures. For each chosen, each player keeps a number equal to the fewest any player controls and discards or sacrifices the rest.",
    abilities: [
      spell('The Reverie', (x) => {
        const kinds = ['Lands', 'Cards in hand', 'Creatures']
        const a = x.mode('Choose the first', kinds)
        const restKinds = kinds.filter((_, i) => i !== a)
        const b = kinds.indexOf(restKinds[x.mode('Choose the second', restKinds)]!)
        for (const k of [a, b].sort()) {
          const of = (p: P) => (k === 0 ? x.battlefield(p).filter((i) => x.is(i, 'Land')) : k === 1 ? x.zone(p, 'hand') : x.creatures(p))
          const keep = Math.min(of(0).length, of(1).length)
          for (const p of [x.me, x.opp] as P[]) {
            const all = of(p)
            if (all.length <= keep) continue
            const kept = x.choose(`The Reverie: keep ${keep} ${kinds[k]!.toLowerCase()}`, all, { min: keep, max: keep, decider: p, reveal: all })
            for (const i of all.filter((i) => !kept.includes(i))) {
              if (k === 1) {
                x.move(i, 'graveyard')
                x.log(`${x.state.players[p].name} discarded ${name(x, i)}`)
              } else x.sacrifice(i)
            }
          }
        }
      }),
    ],
  },
  {
    num: '063', // The Reverie's Truce
    text: "Creatures can't attack you or planeswalkers you control unless their controller pays {2} for each of those creatures. When The Reverie's Truce enters, draw a card.",
    reminders: ["Creatures can't attack you or your planeswalkers unless their controller pays {2} for each"],
    abilities: [etb('Draw a card', (x) => x.draw(x.me, 1))],
  },
  {
    num: '064', // Tsuru, Laundry Vice Admiral
    text: "Woshu Woshu — When Tsuru enters, tap all creatures your opponents control. They lose all abilities until your next turn.",
    abilities: [
      etb('Woshu Woshu: tap all opposing creatures; they lose all abilities until your next turn', (x) => {
        const until = x.state.turn + (x.activePlayer() === x.me ? 2 : 1)
        for (const i of x.creatures(x.opp)) {
          x.tap(i)
          x.memo(i, 'noAbilitiesUntil', until)
        }
        x.log("Tsuru tapped all opposing creatures; they lose all abilities until her controller's next turn")
      }),
    ],
  },
  {
    num: '066', // Uranus Strike
    text: "Destroy all creatures and planeswalkers. You gain 1 life for each permanent destroyed this way.",
    abilities: [
      spell('Destroy all creatures and planeswalkers', (x) => {
        const doomed = x.battlefield().filter((i) => x.derived(i).isCreature || isType(x, i, 'Planeswalker'))
        let n = 0
        for (const i of doomed) if (x.destroy(i)) n++
        x.gainLife(x.me, n)
      }),
    ],
  },
  {
    num: '067', // Vegapunk's Request
    text: "Search your library for an artifact or enchantment card, reveal it, and put it on top of your library. If you control three or more artifacts, put it into your hand instead.",
    abilities: [
      spell('Search for an artifact or enchantment', (x) => {
        const hand = x.battlefield(x.me).filter((i) => isType(x, i, 'Artifact')).length >= 3
        x.search(x.me, 'Search for an artifact or enchantment card', (i) => /\b(Artifact|Enchantment)\b/.test(x.card(i)?.type ?? ''), { to: hand ? 'hand' : 'top', reveal: true })
      }),
    ],
  },
  {
    num: '068', // Vice Admiral Dalmatian
    text: "Flash. Vigilance. When Dalmatian enters, target creature an opponent controls doesn't untap during its controller's next untap step.",
    abilities: [
      etb("A creature doesn't untap next untap step", (x) => {
        const t = x.target("Target creature an opponent controls doesn't untap during its controller's next untap step", x.creatures(x.opp))
        if (t) x.noUntap(t)
      }),
    ],
  },
  {
    num: '069', // Vice Admiral Doberman
    text: "Vigilance. Whenever Doberman attacks, tap target creature defending player controls and you gain 3 life.",
    abilities: [
      trig('attack', 'Tap a creature defending player controls; gain 3 life', attacksSelf, (x) => {
        const t = x.target('Tap target creature defending player controls', x.creatures(defender(x)))
        if (t) x.tap(t)
        x.gainLife(x.me, 3)
      }),
    ],
  },
  {
    num: '070', // Vice Admiral Onigumo
    text: "When Onigumo enters, tap target creature an opponent controls. It doesn't untap during its controller's next untap step.",
    abilities: [
      etb("Tap a creature; it doesn't untap next untap step", (x) => {
        const t = x.target('Tap target creature an opponent controls', x.creatures(x.opp))
        if (!t) return
        x.tap(t)
        x.noUntap(t)
      }),
    ],
  },
  {
    num: '071', // Vice Admiral Strawberry
    text: "When Strawberry enters, return target creature card with mana value 3 or less from your graveyard to the battlefield.",
    abilities: [
      etb('Return a creature card (MV 3 or less) from your graveyard', (x) => {
        const t = x.target('Return target creature card with mana value 3 or less from your graveyard', x.zone(x.me, 'graveyard').filter((i) => isCreatureCard(x, i) && mv(x, i) <= 3))
        if (t) x.returnCard(t, 'battlefield', { controller: x.me })
      }),
    ],
  },
  {
    num: '072', // World Government Decree
    text: "Each player can't cast more than one spell each turn.",
    reminders: ["Each player can't cast more than one spell each turn"],
  },
  {
    num: '073', // Yasuie, Laughing Daimyo
    text: "When Yasuie dies, each opponent loses 2 life, you draw a card, and creatures you control get +1/+1 until end of turn.",
    abilities: [
      dies('Opponent loses 2, you draw, your creatures get +1/+1', (x) => {
        x.loseLife(x.opp, 2)
        x.draw(x.me, 1)
        for (const i of x.creatures(x.me)) x.pump(i, 1, 1)
      }),
    ],
  },
]
