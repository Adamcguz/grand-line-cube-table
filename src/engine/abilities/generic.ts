// Abilities worded the same way across the cube, read straight from a card's text, so every card
// with them works without its own script: Equip, Crew, Haki pitch, Flashback, fetch lands,
// "Enters tapped", surveil lands, and the Treasure and Food tokens.

import type { Card } from '../cards'
import type { CardInstance, P } from '../game'
import { entersSelf, makeMana } from './dsl'
import type { Ability } from './types'

const BASIC_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']

export function genericAbilities(text: string, tokenName?: string): Ability[] {
  const out: Ability[] = []

  if (tokenName === 'Treasure') {
    out.push({
      id: 'treasure',
      kind: 'activated',
      label: 'Sacrifice for one mana of any color',
      cost: '{T}, Sacrifice',
      mana: 'Add one mana of any color',
      pay: (x) => x.sacrifice(x.self),
      effect: (x) => makeMana(x, 'Add one mana of any color'),
    })
  }
  if (tokenName === 'Food') {
    out.push({
      id: 'food',
      kind: 'activated',
      label: 'Gain 3 life',
      cost: '{2}, {T}, Sacrifice',
      pay: (x) => x.sacrifice(x.self),
      effect: (x) => x.gainLife(x.me, 3),
    })
  }

  const equip = /\bEquip (\{[^}]*\}(?:\{[^}]*\})*)/.exec(text)
  if (equip) {
    out.push({
      id: 'equip',
      kind: 'activated',
      label: 'Equip',
      cost: equip[1]!,
      effect: (x) => {
        const t = x.target('Equip: choose a creature you control', x.creatures(x.me).filter((i) => i !== x.self))
        if (t) x.attach(x.self, t)
      },
    })
  }

  const crew = /\bCrew (\d+)/.exec(text)
  if (crew) {
    const need = Number(crew[1])
    out.push({
      id: 'crew',
      kind: 'activated',
      label: `Crew ${need}`,
      cost: `Tap creatures with total power ${need} or more`,
      effect: (x) => {
        const options = x.creatures(x.me).filter((i) => i !== x.self && !x.inst(i)?.tapped)
        const crew = x.choose(`Crew ${need}: tap creatures with total power ${need} or more`, options, { min: 1, max: options.length })
        const power = crew.reduce((t, i) => t + x.derived(i).power, 0)
        for (const i of crew) x.tap(i)
        x.addTypes(x.self, ['Artifact', 'Creature'], true)
        x.log(`${crew.map((i) => x.name(i)).join(', ')} crewed ${x.name(x.self)}${power < need ? ` (only ${power} power — check Crew ${need})` : ''}`)
      },
    })
  }

  if (/\bHaki pitch\b/.test(text)) {
    out.push({
      id: 'hakiPitch',
      kind: 'castOption',
      label: 'Cast with Haki pitch',
      cost: 'Exile another Haki card from your hand',
      zones: ['hand'],
      pay: (x) => {
        const haki = x.zone(x.me, 'hand').filter((i) => i !== x.self && x.is(i, 'Haki'))
        const [card] = x.choose('Haki pitch: exile another Haki card from your hand', haki, { reveal: haki })
        if (card) {
          x.exile(card)
          x.memo(x.self, 'hakiPitched', true)
        } else x.log('No other Haki card in hand to pitch')
      },
    })
  }

  const flashback = /\bFlashback (\{[^.]*?\})(?=[.\s])/.exec(text)
  if (flashback) {
    out.push({
      id: 'flashback',
      kind: 'castOption',
      label: 'Cast with flashback',
      cost: flashback[1]!,
      zones: ['graveyard'],
      after: (x) => {
        x.memo(x.self, 'flashback', true)
      },
    })
  }

  // Fetch lands: "{T}, Pay 1 life, Sacrifice this: Search your library for a Swamp or Mountain card,
  // put it onto the battlefield, then shuffle."
  const fetch = /\{T\}, Pay (\d+) life, Sacrifice this: Search your library for an? (\w+) or (\w+) card, put it onto the battlefield, then shuffle\./.exec(text)
  if (fetch) {
    const life = Number(fetch[1])
    const kinds = [fetch[2]!, fetch[3]!].filter((k) => BASIC_TYPES.includes(k))
    out.push({
      id: 'fetch',
      kind: 'activated',
      label: `Search for a ${kinds.join(' or ')} card`,
      cost: `{T}, Pay ${life} life, Sacrifice`,
      pay: (x) => {
        x.loseLife(x.me, life)
        x.sacrifice(x.self)
      },
      effect: (x) =>
        void x.search(x.me, `Search for a ${kinds.join(' or ')} card`, (i) => kinds.some((k) => x.is(i, k)), { to: 'battlefield' }),
    })
  }

  if (/(^|\.\)?\s)Enters tapped\./.test(text) || /\(\{T\}: Add [^)]*\) Enters tapped\./.test(text)) {
    out.push({ id: 'entersTapped', kind: 'triggered', label: 'Enters tapped', on: entersSelf, effect: (x) => x.tap(x.self) })
  }

  // Planeswalkers: "Loyalty N." — enters with N loyalty counters.
  const loyalty = /^Loyalty (\d+)\./.exec(text)
  if (loyalty) {
    const n = Number(loyalty[1])
    out.push({
      id: 'replaceLoyalty',
      kind: 'triggered',
      label: `Enters with ${n} loyalty`,
      on: entersSelf,
      effect: (x) => {
        x.counters(x.self, 'loyalty', n)
        x.memo(x.self, 'loyaltySet', true)
      },
    })
  }

  const cycling = /\bCycling (\{[^.]*?\})(?=[.\s])/.exec(text)
  if (cycling) {
    out.push({
      id: 'cycling',
      kind: 'activated',
      label: 'Cycling: discard this, draw a card',
      cost: cycling[1]!,
      zone: 'hand',
      pay: (x) => {
        x.move(x.self, 'graveyard')
        x.log(`${x.state.players[x.me].name} cycled ${x.name(x.self)}`)
      },
      effect: (x) => x.draw(x.me, 1),
    })
  }

  const kicker = /\bKicker (\{[^.]*?\})(?=[.\s])/.exec(text)
  if (kicker) {
    out.push({
      id: 'kicker',
      kind: 'castOption',
      label: 'Cast with kicker',
      cost: `Its mana cost plus ${kicker[1]!}`,
      zones: ['hand'],
      after: (x) => {
        x.memo(x.self, 'kicked', true)
      },
    })
  }

  if (/(^|\.\s)Delve\./.test(text)) {
    out.push({
      id: 'delve',
      kind: 'castOption',
      label: 'Cast with delve',
      cost: 'Exile cards from your graveyard to pay for {1} each',
      zones: ['hand'],
      pay: (x) => {
        const gy = x.zone(x.me, 'graveyard').filter((i) => i !== x.self)
        const ex = x.choose('Delve: exile any number of cards from your graveyard (each pays for {1})', gy, { min: 0, max: gy.length })
        for (const i of ex) x.exile(i)
        x.memo(x.self, 'delved', ex.length)
        x.log(`Delve: exiled ${ex.length} card${ex.length === 1 ? '' : 's'}`)
      },
    })
  }

  // Convoke: each creature tapped while casting pays for {1} or one mana of its color.
  if (/(^|\.\s)Convoke\./.test(text)) {
    out.push({
      id: 'convoke',
      kind: 'castOption',
      label: 'Cast with convoke',
      cost: 'Tap creatures you control to help pay',
      zones: ['hand'],
      pay: (x) => {
        const ready = x.creatures(x.me).filter((i) => !x.inst(i)?.tapped)
        const tapped = x.choose('Convoke: tap any number of your creatures (each pays for {1} or one mana of its color)', ready, { min: 0, max: ready.length })
        for (const i of tapped) x.tap(i)
        x.memo(x.self, 'convoked', tapped.join(','))
        x.log(`Convoke: tapped ${tapped.length} creature${tapped.length === 1 ? '' : 's'}`)
      },
    })
  }

  // Mana abilities: the button taps the card and adds the mana to the pool (Milestone 8).
  for (const m of text.matchAll(/(?:^|[.(]\s*)\{T\}(, Pay (\d+) life)?: (Add [^.)]+)[.)]/g)) {
    const life = m[2] ? Number(m[2]) : 0
    const what = m[3]!
    const id = `mana${out.filter((o) => o.id.startsWith('mana')).length || ''}`
    out.push({
      id,
      kind: 'activated',
      label: `Tap: ${what.replace(/^Add/, 'add')}`,
      cost: life ? `{T}, Pay ${life} life` : '{T}',
      mana: what,
      pay: (x) => {
        if (x.inst(x.self)?.tapped) throw new Error('already tapped')
        x.tap(x.self)
        if (life) x.loseLife(x.me, life)
      },
      effect: (x) => makeMana(x, what),
    })
  }

  if (/(^|\.\s|,\s)Prowess\b/i.test(text)) {
    out.push({
      id: 'prowess',
      kind: 'triggered',
      label: 'Prowess: +1/+1 until end of turn',
      on: (e, x) => e.type === 'cast' && e.controller === x.me && !/\bCreature\b/.test(x.card(e.iid)?.type ?? x.inst(e.iid)?.spec?.type ?? ''),
      effect: (x) => x.pump(x.self, 1, 1),
    })
  }

  const surveil = /When this enters, surveil (\d+)\./.exec(text)
  if (surveil) {
    const n = Number(surveil[1])
    out.push({ id: 'surveilLand', kind: 'triggered', label: `Surveil ${n}`, on: entersSelf, effect: (x) => x.surveil(x.me, n) })
  }
  return out
}

export function cardText(c: CardInstance, cards: Record<string, Card>): string {
  return c.spec?.text ?? (c.num ? (cards[c.num]?.text ?? '') : '')
}

export type { P }
