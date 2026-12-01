// Current power, toughness, keywords and types of a permanent, after counters, equipment,
// "until end of turn" effects and ongoing (static) abilities. Pure.

import type { Card } from '../cards'
import { type CardInstance, type GameState, type P, instanceType } from '../game'
import { SCRIPTS, scriptFor } from './registry'
import type { Derived, ReadCtx, StaticAbility } from './types'

export const KEYWORDS = [
  'flying',
  'flash',
  'haste',
  'vigilance',
  'trample',
  'lifelink',
  'deathtouch',
  'reach',
  'first strike',
  'double strike',
  'menace',
  'defender',
  'hexproof',
  'indestructible',
  'haki',
  'intangible',
  'ward',
  'prowess',
]

/** Keywords in the card's opening sentences ("Flash, ward {2}." → flash, ward). */
export function printedKeywords(text: string): string[] {
  const out: string[] = []
  for (const sentence of text.split(/(?<=\.)\s+/)) {
    const parts = sentence
      .replace(/\.$/, '')
      .split(/,\s*|\s+and\s+/)
      .map((p) => p.trim().toLowerCase().replace(/^ward\b.*/, 'ward'))
      .filter(Boolean)
    if (parts.length && parts.every((k) => KEYWORDS.includes(k))) out.push(...parts)
    else break
  }
  return out
}

export function parsePT(pt: string | undefined): [number, number] {
  const m = /^\s*(-?\d+)[^/]*\/\s*(-?\d+)/.exec(pt ?? '')
  return m ? [Number(m[1]), Number(m[2])] : [0, 0]
}

/** Type line plus permanent and until-end-of-turn type additions (no statics: avoids loops). */
export function baseTypes(c: CardInstance, cards: Record<string, Card>): string {
  return [instanceType(c, cards), ...(c.extraTypes ?? []), ...(c.eot?.types ?? [])].join(' ')
}

export function hasWord(types: string, word: string): boolean {
  return new RegExp(`(^|[^\\w-])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w-])`).test(types)
}

let depth = 0

/** "Loses all abilities": until end of turn (eot keyword) or until a set turn (memo.noAbilitiesUntil). */
export function lostAbilities(state: GameState | undefined, c: CardInstance): boolean {
  if (c.eot?.keywords.includes('no abilities')) return true
  const until = c.memo?.noAbilitiesUntil
  return typeof until === 'number' && (!state || state.turn < until)
}

/** Every ongoing effect in play: from permanents on the battlefield and from emblems. */
export function eachStatic(state: GameState, makeRead: (self: string, me: P) => ReadCtx, fn: (st: StaticAbility, x: ReadCtx) => void) {
  for (const pl of [0, 1] as P[]) {
    for (const src of state.players[pl].zones.battlefield) {
      const sc = state.cards[src]
      const ss = sc ? scriptFor(sc) : undefined
      if (!sc || !ss?.statics || lostAbilities(state, sc)) continue
      const x = makeRead(src, sc.controller)
      for (const st of ss.statics) fn(st, x)
    }
  }
  for (const em of state.emblems ?? []) {
    const statics = SCRIPTS.get(em.num)?.emblem?.statics
    if (!statics) continue
    const x = makeRead(`emblem:${em.id}`, em.owner)
    for (const st of statics) fn(st, x)
  }
}

export function derivedStats(state: GameState, iid: string, cards: Record<string, Card>, makeRead: (self: string, me: P) => ReadCtx): Derived {
  const c = state.cards[iid]
  if (!c) return { power: 0, toughness: 0, keywords: [], types: '', isCreature: false }
  const card = c.num ? cards[c.num] : undefined
  const script = scriptFor(c)
  const text = c.spec?.text ?? card?.text ?? ''
  let [power, toughness] = parsePT(c.spec?.pt ?? card?.pt)
  // "It becomes a 4/4 creature that's still a land" (for as long as it stays on the battlefield).
  if (typeof c.memo?.basePT === 'string') [power, toughness] = parsePT(c.memo.basePT)
  if (c.eot?.setPT) [power, toughness] = c.eot.setPT
  let types = baseTypes(c, cards)
  const keywords = new Set<string>(script?.keywords ?? printedKeywords(text))
  let notCreature = false
  let lose = lostAbilities(state, c)
  for (const k of c.extraKeywords ?? []) keywords.add(k)

  if (c.zone === 'battlefield' && depth < 3) {
    depth++
    try {
      eachStatic(state, makeRead, (st, x) => {
        if (!st.applies(iid, x)) return
        if (st.power !== undefined) power += typeof st.power === 'function' ? st.power(iid, x) : st.power
        if (st.toughness !== undefined) toughness += typeof st.toughness === 'function' ? st.toughness(iid, x) : st.toughness
        for (const k of st.keywords ?? []) keywords.add(k)
        for (const k of st.removeKeywords ?? []) keywords.delete(k)
        if (st.types?.length) types = `${types} ${st.types.join(' ')}`
        if (st.notCreature) notCreature = true
        if (st.loseAbilities) lose = true
      })
    } finally {
      depth--
    }
  }
  power += (c.counters['+1/+1'] ?? 0) - (c.counters['-1/-1'] ?? 0)
  toughness += (c.counters['+1/+1'] ?? 0) - (c.counters['-1/-1'] ?? 0)
  if (c.eot) {
    power += c.eot.power
    toughness += c.eot.toughness
    for (const k of c.eot.keywords) {
      if (k.startsWith('-')) keywords.delete(k.slice(1))
      else keywords.add(k)
    }
  }
  // Losing all abilities keeps only restrictions ("can't attack") and grants made after it.
  const kw = lose ? [...keywords].filter((k) => k.startsWith("can't") || c.eot?.keywords.includes(k)).filter((k) => k !== 'no abilities') : [...keywords]
  return { power, toughness, keywords: kw, types, isCreature: !notCreature && hasWord(types, 'Creature') }
}
