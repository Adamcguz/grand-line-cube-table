// What spells and abilities really cost, and paying for them from the mana pool (Milestone 8).
// Pure: reads the state, and the pay helpers change a draft the caller has already cloned.

import type { Card } from '../cards'
import { type CardInstance, type GameState, type P, instanceName, instanceType, internals } from '../game'
import { type Color, type Cost, type Pool, type Source, addCosts, adjustGeneric, emptyPool, formatCost, formatPool, maxX, parseCost, pay, planAutoTap, poolSize } from '../mana'
import { makeRead } from './ctx'
import { lostAbilities } from './derived'
import { parseAdd } from './dsl'
import { cardText, genericAbilities } from './generic'
import { scriptFor } from './registry'
import type { Ability, ActivatedAbility, CastOption } from './types'

type Cards = Record<string, Card>
const { log } = internals

export function printedCost(c: CardInstance | undefined, cards: Cards): string {
  if (!c || c.basic) return ''
  if (c.spec) return '' // tokens and copies are never cast from a hand
  return c.num ? (cards[c.num]?.cost ?? '') : ''
}

/** +N / −N generic from every cost changer on the battlefield and the card itself. */
function spellDelta(state: GameState, iid: string, caster: P, cards: Cards): number {
  const c = state.cards[iid]
  if (!c) return 0
  let delta = 0
  for (const pl of [0, 1] as P[]) {
    for (const src of state.players[pl].zones.battlefield) {
      const sc = state.cards[src]
      const mod = sc && !lostAbilities(state, sc) ? scriptFor(sc)?.costMod : undefined
      if (mod) delta += mod(iid, caster, makeRead(state, cards, src, sc!.controller))
    }
  }
  const self = scriptFor(c)?.selfCost
  if (self) delta += self(makeRead(state, cards, iid, caster))
  if (/\bAffinity for artifacts\b/i.test(cardText(c, cards))) {
    delta -= state.players[caster].zones.battlefield.filter((i) => state.cards[i] && /\bArtifact\b/.test(instanceType(state.cards[i]!, cards))).length
  }
  return delta
}

/**
 * The mana a spell costs now: its printed cost (or the cast option's), with every cost change applied.
 * `option` is a cast option's id (kicker, flashback, escape, a Haki pitch…).
 */
export function castCost(state: GameState, iid: string, cards: Cards, option?: CastOption, caster?: P): Cost {
  const c = state.cards[iid]
  const who = caster ?? c?.owner ?? 0
  let base = parseCost(printedCost(c, cards))
  if (option) {
    // "Its mana cost plus {1}{R}" (kicker), "Its mana cost, and exile…" (escape), delve: the printed cost.
    // Delve and convoke pay with cards or creatures: the printed cost, lowered when the choices are made.
    if (option.id === 'delve' || option.id === 'convoke') base = parseCost(printedCost(c, cards))
    else if (/^Its mana cost/i.test(option.cost)) base = addCosts(base, parseCost(option.cost.replace(/^Its mana cost/i, '')))
    // Anything else names its own cost: "{2}{B}, Pay 2 life", "Exile a Haki card from your hand" (free).
    else base = parseCost(option.cost.split(/[.(]/)[0])
  }
  return adjustGeneric(base, spellDelta(state, iid, who, cards))
}

/** The mana an activated ability costs now (Equip, Cycling, "{2}, {T}: …"), with Tashigi-style changes. */
export function abilityCost(state: GameState, iid: string, ab: ActivatedAbility, cards: Cards): Cost {
  if (ab.loyalty !== undefined) return parseCost('')
  let cost = parseCost(ab.cost)
  if (cost.generic + cost.pips.length + cost.hybrid.length + cost.phyrexian.length + cost.x === 0) return cost
  let delta = 0
  for (const pl of [0, 1] as P[]) {
    for (const src of state.players[pl].zones.battlefield) {
      const sc = state.cards[src]
      const mod = sc && !lostAbilities(state, sc) ? scriptFor(sc)?.abilityCostMod : undefined
      if (mod) delta += mod(iid, ab.id, makeRead(state, cards, src, sc!.controller))
    }
  }
  cost = adjustGeneric(cost, delta)
  return cost
}

/** Does this cost need any mana at all? */
export const needsMana = (c: Cost) => c.generic + c.pips.length + c.hybrid.length + c.phyrexian.length + c.x > 0

/** The printed mana value next to the real cost: for the badge on a card in hand ("{3}" instead of "{8}"). */
export function costChange(state: GameState, iid: string, cards: Cards): { cost: Cost; delta: number } | null {
  const c = state.cards[iid]
  if (!c || c.basic) return null
  const delta = spellDelta(state, iid, c.owner, cards)
  if (!delta) return null
  return { cost: castCost(state, iid, cards), delta }
}

// ---------- Mana sources ----------

/** The mana abilities of a permanent (the ones that say "Add"). */
export function manaAbilities(c: CardInstance, cards: Cards, abilities: Ability[]): ActivatedAbility[] {
  void c
  void cards
  return abilities.filter((a): a is ActivatedAbility => a.kind === 'activated' && !!a.mana)
}

/**
 * Untapped sources auto-tap may use: basics, and lands or rocks whose mana ability is a plain "{T}: Add …"
 * read from their text (no life, no sacrifice, no side effect). Summoning-sick creatures can't tap.
 */
export function autoTapSources(state: GameState, p: P, cards: Cards): Source[] {
  const out: Source[] = []
  for (const iid of state.players[p].zones.battlefield) {
    const c = state.cards[iid]
    if (!c || c.tapped || c.faceDown) continue
    if (c.basic) {
      out.push({ iid, colors: [c.basic as Color], amount: 1 })
      continue
    }
    const type = instanceType(c, cards)
    if (/\bCreature\b/.test(type) && (c.sinceTurn ?? -1) >= state.turn && !/\bhaste\b/i.test(cardText(c, cards))) continue
    if (lostAbilities(state, c)) continue
    const scripted = new Set((scriptFor(c)?.abilities ?? []).map((a) => a.id))
    let best: Source | null = null
    for (const a of genericAbilities(cardText(c, cards), c.spec?.name)) {
      if (a.kind !== 'activated' || !a.mana || a.cost !== '{T}' || scripted.has(a.id)) continue
      const m = parseAdd(a.mana)
      if (!m) continue
      let src: Source | null = null
      if (m.picks && (m.same || m.picks === 1) && !m.fixed.length) src = { iid, colors: m.options, amount: m.picks }
      else if (!m.picks && m.fixed.length && m.fixed.every((f) => f === m.fixed[0])) src = { iid, colors: [m.fixed[0]!], amount: m.fixed.length }
      // Keep the most flexible way to tap it (Baltigo: {C}, or any color).
      if (src && (!best || src.colors.length * src.amount > best.colors.length * best.amount)) best = src
    }
    if (best) out.push(best)
  }
  return out
}

/** Every untapped source's best mana, counted: how much more mana a player could make (for X and hints). */
export const sourceMana = (sources: Source[]) => sources.reduce((n, s) => n + s.amount, 0)

// ---------- Paying ----------

export type Afford = 'pool' | 'tap' | 'no'

/** Can this player pay the cost: from the pool, by also tapping sources, or not at all? */
export function affordable(state: GameState, p: P, cost: Cost, cards: Cards, x = 0): Afford {
  const pool = state.players[p].pool ?? emptyPool()
  if (pay(pool, cost, x)) return 'pool'
  return planAutoTap(pool, cost, autoTapSources(state, p, cards), x) ? 'tap' : 'no'
}

/** The largest X a player can pay, using the pool and every source. */
export function maxAffordableX(state: GameState, p: P, cost: Cost, cards: Cards): number {
  const pool = { ...(state.players[p].pool ?? emptyPool()) }
  const sources = autoTapSources(state, p, cards)
  let best = maxX(pool, cost)
  for (let x = Math.max(0, best + 1); x <= 40; x++) {
    if (!planAutoTap(pool, cost, sources, x)) break
    best = x
  }
  return Math.max(0, best)
}

/** Taps sources for what the pool is short (on a cloned draft). False when they can't cover it. */
export function autoTap(s: GameState, p: P, cost: Cost, cards: Cards, x = 0): boolean {
  const pool = s.players[p].pool ?? emptyPool()
  const plan = planAutoTap(pool, cost, autoTapSources(s, p, cards), x)
  if (!plan) return false
  const next = { ...pool }
  for (const step of plan) {
    const c = s.cards[step.iid]!
    c.tapped = true
    for (const m of step.mana) next[m] += 1
    log(s, `${s.players[p].name} tapped ${instanceName(c, cards)} for ${step.mana.map((m) => `{${m}}`).join('')}`)
  }
  s.players[p].pool = next
  return true
}

/** Pays from the pool (on a cloned draft): spends the mana, pays life for Phyrexian pips, logs it. False if short. */
export function payFromPool(s: GameState, p: P, cost: Cost, what: string, x = 0): boolean {
  const pool: Pool = s.players[p].pool ?? emptyPool()
  const r = pay(pool, cost, x)
  if (!r) return false
  s.players[p].pool = r.pool
  if (r.life) s.players[p].life -= r.life
  if (poolSize(r.spent) || r.life) log(s, `${s.players[p].name} paid ${formatPool(r.spent) === 'nothing' ? '' : formatPool(r.spent)}${r.life ? ` and ${r.life} life` : ''} for ${what}`)
  return true
}

export { formatCost }
