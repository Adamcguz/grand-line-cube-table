// Small helpers for writing card scripts. No imports from the engine, so scripts stay simple.

import type { GameEvent, P, TokenSpec } from '../game'
import type { Color } from '../mana'
import type { ReadCtx, Target } from './types'

export const TREASURE: TokenSpec = { name: 'Treasure', type: 'Token Artifact — Treasure', pt: '', text: '{T}, Sacrifice this artifact: Add one mana of any color.' }
export const FOOD: TokenSpec = { name: 'Food', type: 'Token Artifact — Food', pt: '', text: '{2}, {T}, Sacrifice this artifact: You gain 3 life.' }

export const playerTarget = (p: P): Target => `player:${p}`
export const bothPlayers: Target[] = ['player:0', 'player:1']

// ----- common trigger conditions -----

/** "When this enters" */
export const entersSelf = (e: GameEvent, x: ReadCtx) => e.type === 'enters' && e.iid === x.self
/** "When this dies" (put into a graveyard from the battlefield). */
export const diesSelf = (e: GameEvent, x: ReadCtx) => e.type === 'leaves' && e.iid === x.self && e.to === 'graveyard'
/** "At the beginning of your upkeep" */
export const yourUpkeep = (e: GameEvent, x: ReadCtx) => e.type === 'phase' && e.phase === 'upkeep' && e.active === x.me
/** "At the beginning of your end step" */
export const yourEndStep = (e: GameEvent, x: ReadCtx) => e.type === 'phase' && e.phase === 'end' && e.active === x.me
/** "At the beginning of each end step" */
export const eachEndStep = (e: GameEvent) => e.type === 'phase' && e.phase === 'end'
/** "Whenever this attacks" */
export const attacksSelf = (e: GameEvent, x: ReadCtx) => e.type === 'attacks' && e.iid === x.self
/** "Whenever this deals combat damage to a player" */
export const combatDamagePlayerSelf = (e: GameEvent, x: ReadCtx) => e.type === 'combatDamage' && e.iid === x.self && e.target === 'player'
/** "Whenever a land enters under your control" (landfall) */
export const landfall = (e: GameEvent, x: ReadCtx) => e.type === 'enters' && e.controller === x.me && x.is(e.iid, 'Land')
/** Nakama — "Whenever a Straw-Hat enters under your control" */
export const nakama = (e: GameEvent, x: ReadCtx) => e.type === 'enters' && e.controller === x.me && x.is(e.iid, 'Straw-Hat')

/** Creatures as targets, filtered. */
export const creatureTargets = (x: ReadCtx, filter: (iid: string) => boolean = () => true) => x.creatures().filter(filter)
/** "any target": creatures, planeswalkers and players. */
export const anyTarget = (x: ReadCtx): Target[] => [
  ...x.battlefield().filter((i) => x.derived(i).isCreature || /Planeswalker/.test(x.derived(i).types)),
  ...bothPlayers,
]

// ----- Milestone 6: ability builders (keep each card's script short) -----

import type { Ability, ActivatedAbility, Ctx, SpellAbility, TriggeredAbility } from './types'

type Fx = (x: Ctx) => void
type On = (e: GameEvent, x: ReadCtx) => boolean

/** A spell's effect; `targets` chooses targets when it's cast (read them back with `tgt`). */
export const spell = (label: string, effect: Fx, targets?: Fx): SpellAbility => ({ id: 'spell', kind: 'spell', label, effect, targets })
/** A triggered ability. */
export const trig = (id: string, label: string, on: On, effect: Fx, opts: Partial<TriggeredAbility> = {}): TriggeredAbility => ({ id, kind: 'triggered', label, on, effect, ...opts })
/** "When this enters, …" */
export const etb = (label: string, effect: Fx, opts: Partial<TriggeredAbility> = {}) => trig('etb', label, entersSelf, effect, opts)
/** "When this dies, …" */
export const dies = (label: string, effect: Fx, opts: Partial<TriggeredAbility> = {}) => trig('dies', label, diesSelf, effect, opts)
/** An activated ability ("{2}, {T}: …"). `pay` pays the non-mana costs. */
export const act = (id: string, label: string, cost: string, effect: Fx, opts: Partial<ActivatedAbility> = {}): ActivatedAbility => ({ id, kind: 'activated', label, cost, effect, ...opts })
/** "{T}: …" — taps the card as its cost. */
export const tapAbility = (id: string, label: string, cost: string, effect: Fx, opts: Partial<ActivatedAbility> = {}): ActivatedAbility =>
  act(id, label, cost, effect, {
    ...opts,
    pay: (x) => {
      if (x.inst(x.self)?.tapped) throw new Error('already tapped')
      x.tap(x.self)
      opts.pay?.(x)
    },
  })
/** A planeswalker loyalty ability (+N / −N / −X). */
export const loyalty = (n: number | 'X', label: string, effect: Fx, id?: string): ActivatedAbility => ({
  id: id ?? `loyalty${n === 'X' ? 'X' : n > 0 ? `+${n}` : n}`,
  kind: 'activated',
  label,
  cost: n === 'X' ? '−X' : n > 0 ? `+${n}` : n === 0 ? '0' : `−${-n}`,
  loyalty: n,
  effect,
})

/** A target chosen on cast, if it's still there (on the battlefield or stack, or a player). */
export const tgt = (x: Ctx, i = 0): Target | null => {
  const t = x.targets[i]
  if (!t) return null
  if (t.startsWith('player:')) return t
  const z = x.inst(t)?.zone
  return z === 'battlefield' || z === 'stack' ? t : null
}
/** Same, for a target chosen in a graveyard. */
export const tgtIn = (x: Ctx, zone: string, i = 0): string | null => {
  const t = x.targets[i]
  return t && x.inst(t)?.zone === zone ? t : null
}

// ----- common card tests -----
export const isType = (x: ReadCtx, iid: string, t: string) => new RegExp(`\\b${t}\\b`).test(x.derived(iid).types || x.card(iid)?.type || '')
export const cardIs = (x: ReadCtx, iid: string, t: string) => new RegExp(`\\b${t}\\b`).test(x.card(iid)?.type ?? x.inst(iid)?.spec?.type ?? '')
export const nonland = (x: ReadCtx, iid: string) => !x.is(iid, 'Land')
export const mv = (x: ReadCtx, iid: string) => x.card(iid)?.manaValue ?? 0
export const permanentsOf = (x: ReadCtx, p: P) => x.battlefield(p)
/** "a creature you control" / "an opponent controls" etc. */
export const myCreatures = (x: ReadCtx) => x.creatures(x.me)
export const oppCreatures = (x: ReadCtx) => x.creatures(x.opp)
export const others = (x: ReadCtx, list: string[]) => list.filter((i) => i !== x.self)
/** "Whenever you cast a … spell" */
export const youCast = (filter: (iid: string, x: ReadCtx) => boolean = () => true): On => (e, x) => e.type === 'cast' && e.controller === x.me && filter(e.iid, x)
/** "Whenever another creature you control dies" */
export const creatureDies = (filter: (lki: import('../game').CardInstance, x: ReadCtx) => boolean): On => (e, x) =>
  e.type === 'leaves' && e.to === 'graveyard' && /\bCreature\b/.test([x.cards[e.lki.num ?? '']?.type ?? e.lki.spec?.type ?? '', ...(e.lki.extraTypes ?? [])].join(' ')) && filter(e.lki, x)
/** "At the beginning of combat on your turn" (the Combat phase starts). */
export const yourCombat = (e: GameEvent, x: ReadCtx) => e.type === 'phase' && e.phase === 'combat' && e.active === x.me
/** "At the beginning of your precombat main phase" */
export const yourMain1 = (e: GameEvent, x: ReadCtx) => e.type === 'phase' && e.phase === 'main1' && e.active === x.me
/** "Whenever you draw a card" (not the first in the draw step if `notFirst`). */
export const youDraw = (notFirst = false): On => (e, x) => e.type === 'draw' && e.player === x.me && (!notFirst || !e.firstInDrawStep)
/** "Whenever this blocks" — combat blocks are recorded when declared; scripts get the 'attacks' event only. */
export const attacksAny = (e: GameEvent, x: ReadCtx) => e.type === 'attacks' && e.controller === x.me
export type { Ability }
/** "Whenever this blocks" */
export const blocksSelf = (e: GameEvent, x: ReadCtx) => e.type === 'blocks' && e.iid === x.self
/** "Whenever this becomes blocked" */
export const blockedSelf = (e: GameEvent, x: ReadCtx) => e.type === 'blocks' && e.blocking === x.self

// ----- mana (Milestone 8) -----

/** What an "Add …" phrase makes: fixed mana, or N mana each picked from these colours. */
export interface ManaMake {
  fixed: Color[]
  /** Each of `picks` mana is one of `options`; `same` = all of one colour ("three mana of any one color"). */
  options: Color[]
  picks: number
  same?: boolean
}

const ANY: Color[] = ['W', 'U', 'B', 'R', 'G']
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 }

/** Reads a fixed "Add …" phrase ("Add {R} or {W}", "Add {C}{C}", "Add three mana of any one color"). Null when it varies. */
export function parseAdd(what: string): ManaMake | null {
  const t = what.replace(/^Add\s+/i, '').trim()
  let m = /^(one|two|three|four|five) mana of any (one )?colou?r$/i.exec(t)
  if (m) return { fixed: [], options: ANY, picks: WORDS[m[1]!.toLowerCase()]!, same: !!m[2] }
  m = /^(\{[WUBRGC]\}(?:, )?)+(?:,? or \{[WUBRGC]\})$/.exec(t)
  if (m) return { fixed: [], options: [...t.matchAll(/\{([WUBRGC])\}/g)].map((x) => x[1] as Color), picks: 1 }
  if (/^(\{[WUBRGC]\})+$/.test(t)) return { fixed: [...t.matchAll(/\{([WUBRGC])\}/g)].map((x) => x[1] as Color), options: [], picks: 0 }
  return null
}

/** Carries out an "Add …" phrase: fixed mana goes straight in, a choice asks for the colour. */
export function makeMana(x: Ctx, what: string): void {
  const m = parseAdd(what)
  if (!m) return x.log(`${x.state.players[x.me].name}: ${what} (add it to the pool by hand)`)
  const out = [...m.fixed]
  if (m.picks) {
    if (m.same) {
      const c = x.chooseColor(`${x.name(x.self)}: ${m.picks} mana of which color?`, m.options)
      for (let i = 0; i < m.picks; i++) out.push(c)
    } else for (let i = 0; i < m.picks; i++) out.push(x.chooseColor(`${x.name(x.self)}: add which color?${m.picks > 1 ? ` (${i + 1} of ${m.picks})` : ''}`, m.options))
  }
  x.addMana(x.me, out)
}

/** N mana of one fixed colour ("{U} for each artifact you control"). */
export const manaOf = (c: Color, n: number): Color[] => Array(Math.max(0, n)).fill(c)
