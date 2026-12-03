// The card-script engine. `playReducer` wraps the table's `gameReducer`: after every action it
// turns events into triggered abilities and runs them. An ability that needs a player's choice
// pauses as `state.pending` (handing the computer to whoever must choose); the answer replays the
// ability from its starting state. Pure.

import type { GameAction } from '../actions'
import type { Card } from '../cards'
import {
  type AbilityRun,
  type CardInstance,
  type GameEvent,
  type GameState,
  type P,
  type Pending,
  type Zone,
  gameReducer,
  handoffsOn,
  instanceName,
  manaEnforced,
  stackOrder,
  internals,
  other,
} from '../game'
import { CtxImpl, Pause, makeRead, preventedBy } from './ctx'
import { derivedStats, eachStatic, lostAbilities } from './derived'
import { cardText, genericAbilities } from './generic'
import { isPermanent } from '../deck'
import { type Cost, adjustGeneric, formatCost, poolSize } from '../mana'
import { parseAdd } from './dsl'
import { abilityCost, affordable, autoTap, castCost, needsMana, payFromPool } from './costs'
import { GRANTED, SCRIPTS, scriptFor } from './registry'
import { MANUAL_REASON } from './scripts/MANUAL'
import type { Ability, CastOption, Derived, SpellAbility } from './types'

type Cards = Record<string, Card>
const { clone, log, setHolder, moveCard } = internals

// ---------- Looking up abilities ----------

/**
 * A card's abilities: its script's, the ones read from its text, and (given the state) the ones
 * other cards give it. A card that lost all its abilities has none.
 */
export function abilitiesFor(c: CardInstance | undefined, cards: Cards, state?: GameState): Ability[] {
  if (!c) return []
  if (lostAbilities(state, c)) return []
  const script = scriptFor(c)
  // A basic land taps for its colour like any other mana ability (Milestone 8).
  const generic = genericAbilities(c.basic ? `{T}: Add {${c.basic}}.` : cardText(c, cards), c.spec?.name)
  const own = script?.abilities ?? []
  const out = [...own, ...generic.filter((g) => !own.some((a) => a.id === g.id))]
  const granted = new Set<string>(typeof c.memo?.grants === 'string' ? c.memo.grants.split(',') : [])
  if (state) {
    // Grants reach any zone (escape for cards in a graveyard); losing abilities only on the battlefield.
    eachStatic(state, (self, me) => makeRead(state, cards, self, me), (st, x) => {
      if (st.grantAbilities && st.applies(c.iid, x)) for (const g of st.grantAbilities) granted.add(g)
      if (st.loseAbilities && c.zone === 'battlefield' && st.applies(c.iid, x)) granted.add('__lose')
    })
  }
  if (granted.has('__lose')) return []
  for (const g of granted) {
    // "from:<num>": the activated abilities of another card (Marshall D. Teach's Yami Yami).
    if (g.startsWith('from:')) {
      const num = g.slice(5)
      const donor = [...(SCRIPTS.get(num)?.abilities ?? []), ...genericAbilities(cards[num]?.text ?? '')]
      for (const ab of donor) if (ab.kind === 'activated' && !out.some((a) => a.id === ab.id)) out.push(ab)
      continue
    }
    const ab = GRANTED.get(g)
    if (ab && !out.some((a) => a.id === ab.id)) out.push(ab)
  }
  return out
}

export function findAbility(c: CardInstance | undefined, id: string, cards: Cards, state?: GameState): Ability | undefined {
  return abilitiesFor(c, cards, state).find((a) => a.id === id)
}

/** The ability a run refers to: a card's, or an emblem's ('emblem:<id>' abilities). */
function abilityOf(state: GameState, run: AbilityRun, cards: Cards): Ability | undefined {
  if (run.ability.startsWith('emblem:')) {
    const id = run.ability.slice(7)
    return SCRIPTS.get(run.num)?.emblem?.abilities?.find((a) => a.id === id)
  }
  // Delayed parts of granted abilities ("exile it at the next end step") live in the grants map.
  return findAbility(state.cards[run.source] ?? (run.data?.lki as CardInstance | undefined), run.ability, cards, state) ?? GRANTED.get(run.ability)
}

export function spellAbility(c: CardInstance | undefined, cards: Cards): SpellAbility | undefined {
  return abilitiesFor(c, cards).find((a): a is SpellAbility => a.kind === 'spell')
}

/** "scripted": the card has its own script. "partial": only abilities read from its text. */
export function scriptStatus(c: CardInstance | undefined, cards: Cards): 'scripted' | 'partial' | 'manual' {
  if (!c) return 'manual'
  if (c.num && MANUAL_REASON.has(c.num)) return 'manual'
  if (scriptFor(c)) return 'scripted'
  return genericAbilities(cardText(c, cards), c.spec?.name).length ? 'partial' : 'manual'
}

export function derived(state: GameState, iid: string, cards: Cards): Derived {
  return derivedStats(state, iid, cards, (self, me) => makeRead(state, cards, self, me))
}

/** Abilities the holder can use on this card right now (from its current zone). */
export function usableAbilities(state: GameState, iid: string, cards: Cards): Ability[] {
  const c = state.cards[iid]
  if (!c) return []
  return abilitiesFor(c, cards, state).filter((a) => {
    if (a.kind === 'activated') {
      if (c.zone !== (a.zone ?? 'battlefield')) return false
      if (a.oncePerTurn && state.turnFlags?.[`once:${iid}:${a.id}`]) return false
      if (a.condition && !a.condition(makeRead(state, cards, iid, c.controller))) return false
      if (a.loyalty !== undefined) {
        // One loyalty ability per planeswalker each turn, and only with enough loyalty to pay.
        if (state.turnFlags?.[`loyalty:${iid}`]) return false
        if (typeof a.loyalty === 'number' && a.loyalty < 0 && (c.counters.loyalty ?? 0) < -a.loyalty) return false
      }
      return true
    }
    if (a.kind === 'castOption') return a.zones.includes(c.zone) && (!a.condition || a.condition(makeRead(state, cards, iid, c.owner)))
    return false
  })
}

// ---------- Running an ability ----------

/** When paused, `state` is the run so far, shown on the table while the player answers. */
type Result = { done: true; state: GameState } | { done: false; ask: Pending['ask']; state: GameState }

function execute(base: GameState, run: AbilityRun, answers: unknown[], cards: Cards): Result {
  const s = clone(base)
  s.events = []
  s.pending = null
  const src = s.cards[run.source]
  const ab = abilityOf(s, run, cards)
  if (!ab) return { done: true, state: s }
  const x = new CtxImpl(s, cards, run, answers)
  try {
    if (run.castTargets) {
      const sp = spellAbility(src, cards)
      if (ab.kind === 'castOption') runCastOption(x, ab, src, cards)
      sp?.targets?.(x)
      const c = s.cards[run.source]
      if (c && (sp?.targets || x.picked.length)) {
        c.targets = x.picked
        if (x.picked.length) log(s, `${instanceName(c, cards)} targets ${x.picked.map((t) => (t.startsWith('player:') ? s.players[Number(t.slice(7)) as P].name : x.name(t))).join(', ')}`)
      }
      return { done: true, state: s }
    }
    switch (ab.kind) {
      case 'triggered':
        if (ab.optional && !x.may(`${ab.label}?`)) {
          log(s, `${x.name(run.source)}: skipped "${ab.label}"`)
          return { done: true, state: s }
        }
        ab.effect(x)
        break
      case 'activated':
        if (typeof ab.loyalty === 'number') x.counters(run.source, 'loyalty', ab.loyalty)
        ab.pay?.(x)
        ab.effect(x)
        break
      case 'delayed':
        ab.effect(x)
        break
      case 'spell': {
        ab.effect(x)
        const c = s.cards[run.source]
        if (c?.zone === 'stack') {
          const toExile = c.memo?.flashback === true
          moveCard(s, cards, run.source, toExile ? 'exile' : 'graveyard')
          log(s, `${instanceName(c, cards)} resolved${toExile ? ' (exiled — flashback)' : ''}`)
        }
        break
      }
      case 'castOption':
        runCastOption(x, ab, src, cards)
        break
    }
    return { done: true, state: s }
  } catch (e) {
    if (e instanceof Pause) {
      // Show what the ability has done so far; its events are re-made when it's replayed.
      s.events = []
      return { done: false, ask: e.ask, state: s }
    }
    // A cost that can't be paid (no Food to sacrifice, no charge counter…): nothing happens.
    const s2 = clone(base)
    s2.pending = null
    // A bug in a script (not a cost that can't be paid) is marked so tests catch it.
    const bug = e instanceof TypeError || e instanceof RangeError || e instanceof ReferenceError
    log(s2, `${labelFor(base, run, cards)}: ${bug ? 'Script error — ' : ''}${e instanceof Error ? e.message : 'could not be done'}`)
    return { done: true, state: s2 }
  }
}

function runCastOption(x: CtxImpl, ab: CastOption, src: CardInstance | undefined, cards: Cards) {
  if (!src || src.zone === 'stack') return
  ab.pay?.(x)
  moveCard(x.state, cards, src.iid, 'stack')
  log(x.state, `${x.state.players[x.me].name} cast ${instanceName(src, cards)} (${ab.label.toLowerCase()})`)
  ab.after?.(x)
}

function labelFor(state: GameState, run: AbilityRun, cards: Cards): string {
  const c = state.cards[run.source]
  const ab = abilityOf(state, run, cards)
  if (run.ability.startsWith('emblem:')) return `Emblem (${cards[run.num]?.name ?? 'planeswalker'}): ${ab?.label ?? ''}`
  const name = c ? instanceName(c, cards) : 'A card'
  return run.castTargets ? `${name}: choose targets` : `${name}: ${ab?.label ?? run.ability}`
}

/** Start an ability now (or queue it), then settle everything that follows. */
function startRun(s: GameState, run: AbilityRun, cards: Cards): GameState {
  s.queue = [run, ...(s.queue ?? [])]
  return settle(s, cards)
}

function handOff(s: GameState, decider: P, reason: string) {
  if (!s.solo && decider !== s.holder) setHolder(s, decider, reason)
}

// ---------- Events → triggers ----------

function processEvent(s: GameState, e: GameEvent, cards: Cards) {
  // Bookkeeping: "a creature you controlled died this turn".
  if (e.type === 'leaves' && e.to === 'graveyard') {
    const types = [cardType(e.lki, cards), ...(e.lki.extraTypes ?? []), ...(e.lki.eot?.types ?? [])].join(' ')
    if (/\bCreature\b/.test(types)) {
      s.turnFlags ??= {}
      s.turnFlags[`died:${e.lki.controller}`] = (s.turnFlags[`died:${e.lki.controller}`] ?? 0) + 1
    }
  }
  // "When it leaves the battlefield, its owner exiles it" (Moria's Shadow Theft).
  if (e.type === 'leaves' && e.lki.memo?.exileOnLeave && e.to !== 'exile' && s.cards[e.iid]) {
    moveCard(s, cards, e.iid, 'exile')
    log(s, `${instanceName(e.lki, cards)} was exiled instead`)
  }
  if (e.type === 'attacks') {
    s.turnFlags ??= {}
    s.turnFlags[`attacked:${e.iid}`] = 1
  }
  // Davy Jones' Locker: "Whenever you cast a spell from your graveyard this turn, you lose 1 life."
  if (e.type === 'cast' && e.from === 'graveyard' && s.turnFlags?.[`gyCastLoss:${e.controller}`]) {
    s.players[e.controller].life -= 1
    log(s, `${s.players[e.controller].name} lost 1 life (cast from the graveyard — Davy Jones' Locker)`)
    ;(s.events ??= []).push({ type: 'lifeLoss', player: e.controller, amount: 1 })
  }
  if (e.type === 'draw') {
    s.turnFlags ??= {}
    s.turnFlags[`draws:${e.player}`] = (s.turnFlags[`draws:${e.player}`] ?? 0) + 1
  }
  if (e.type === 'lifeGain') {
    s.turnFlags ??= {}
    s.turnFlags[`gained:${e.player}`] = (s.turnFlags[`gained:${e.player}`] ?? 0) + e.amount
  }
  if (e.type === 'cast') {
    s.turnFlags ??= {}
    s.turnFlags[`cast:${e.controller}`] = (s.turnFlags[`cast:${e.controller}`] ?? 0) + 1
    // The storm count: every player's spells this turn (copies aren't cast, so they don't count).
    s.turnFlags['cast:all'] = (s.turnFlags['cast:all'] ?? 0) + 1
    if (!/\bCreature\b/.test(cardType(e.iid in s.cards ? s.cards[e.iid]! : ({} as CardInstance), cards))) s.turnFlags[`noncreature:${e.controller}`] = (s.turnFlags[`noncreature:${e.controller}`] ?? 0) + 1
  }
  // "Exiled until X leaves the battlefield" comes back (Impel Down Jailer).
  if (e.type === 'leaves') {
    for (const c of Object.values(s.cards)) {
      if (c.exiledBy === e.iid && c.zone === 'exile') {
        c.exiledBy = undefined
        const toHand = c.memo?.returnTo === 'hand'
        if (c.memo) delete c.memo.returnTo
        moveCard(s, cards, c.iid, toHand ? 'hand' : 'battlefield')
        log(s, `${instanceName(c, cards)} returned to ${toHand ? 'its owner’s hand' : 'the battlefield'} (${instanceName(e.lki, cards)} left)`)
      }
    }
  }
  // Delayed triggers.
  if (e.type === 'phase' && s.delayed?.length) {
    const fire = s.delayed.filter(
      (d) =>
        (d.when === 'nextEndStep' && e.phase === 'end') ||
        (d.when === 'yourNextEndStep' && e.phase === 'end' && e.active === d.run.controller) ||
        (d.when === 'endOfYourNextTurn' && e.phase === 'end' && e.active === d.run.controller && s.turn > d.turnSet) ||
        (d.when === 'yourNextUpkeep' && e.phase === 'upkeep' && e.active === d.run.controller && s.turn > d.turnSet) ||
        (d.when === 'nextUpkeep' && e.phase === 'upkeep' && s.turn > d.turnSet) ||
        (d.when === 'yourNextMain1' && e.phase === 'main1' && e.active === d.run.controller && s.turn > d.turnSet),
    )
    if (fire.length) {
      s.delayed = s.delayed.filter((d) => !fire.includes(d))
      s.queue = [...(s.queue ?? []), ...fire.map((d) => d.run)]
    }
  }
  // Triggered abilities: cards on the battlefield, cards with graveyard/exile abilities, and a
  // card's own "leaves"/"dies" abilities wherever it went (looking back at how it was).
  const runs: AbilityRun[] = []
  const first: AbilityRun[] = []
  const consider = (c: CardInstance, controller: P, selfLeaves: boolean) => {
    for (const ab of abilitiesFor(c, cards, selfLeaves ? undefined : s)) {
      if (ab.kind !== 'triggered') continue
      if (!selfLeaves && !(ab.zones ?? ['battlefield']).includes(c.zone)) continue
      const x = makeRead(s, cards, c.iid, controller)
      let hit = false
      try {
        hit = ab.on(e, x)
      } catch {
        hit = false
      }
      if (!hit) continue
      const run: AbilityRun = { num: c.num ?? `token:${c.spec?.name}`, ability: ab.id, source: c.iid, controller, event: e }
      // A token that left play no longer exists: its own "dies" ability runs from how it was.
      if (selfLeaves && !s.cards[c.iid]) run.data = { lki: c }
      // "Enters tapped" and replacement-style abilities ("…exile it instead") go first.
      if (ab.id === 'entersTapped' || ab.id.startsWith('replace')) first.push(run)
      else runs.push(run)
    }
  }
  // Emblems trigger like permanents that are always in play.
  for (const em of s.emblems ?? []) {
    for (const ab of SCRIPTS.get(em.num)?.emblem?.abilities ?? []) {
      if (ab.kind !== 'triggered') continue
      let hit = false
      try {
        hit = ab.on(e, makeRead(s, cards, `emblem:${em.id}`, em.owner))
      } catch {
        hit = false
      }
      if (hit) runs.push({ num: em.num, ability: `emblem:${ab.id}`, source: `emblem:${em.id}`, controller: em.owner, event: e })
    }
  }
  const leaving = e.type === 'leaves' ? e.iid : null
  for (const p of [s.active, other(s.active)] as P[]) {
    for (const iid of [...s.players[p].zones.battlefield, ...s.players[p].zones.graveyard, ...s.players[p].zones.exile, ...s.players[p].zones.stack]) {
      const c = s.cards[iid]
      if (c && iid !== leaving) consider(c, c.controller, false)
    }
  }
  if (e.type === 'leaves') consider(s.cards[e.iid] ?? e.lki, e.lki.controller, true)
  s.queue = [...first, ...(s.queue ?? []), ...runs]
}

function cardType(c: CardInstance, cards: Cards): string {
  return c.spec?.type ?? (c.num ? (cards[c.num]?.type ?? '') : c.basic ? 'Basic Land' : '')
}

/**
 * "If a card would be put into a graveyard, exile it instead" (Level Six Silence, Davy Jones'
 * Locker, Ryusei Kazan). Runs before triggers so "dies" abilities see where it really went.
 */
function replaceGraveyardMoves(s: GameState, events: GameEvent[], cards: Cards) {
  for (const e of events) {
    if (e.type !== 'toGraveyard') continue
    const c = s.cards[e.iid]
    if (!c || c.zone !== 'graveyard') continue
    const leaving = events.find((l): l is Extract<GameEvent, { type: 'leaves' }> => l.type === 'leaves' && l.iid === e.iid && l.to === 'graveyard')
    let why = ''
    if (s.turnFlags?.[`gyExile:${c.owner}`]) why = 'exiled instead of going to the graveyard'
    else if (leaving?.lki.eot?.keywords.includes('exile if it would die')) why = 'exiled instead of dying'
    else {
      eachStatic(s, (self, me) => makeRead(s, cards, self, me), (st, x) => {
        if (!why && st.exileInsteadOfGraveyard?.(e.iid, x)) why = `exiled instead (${x.name(x.self)})`
      })
    }
    if (!why) continue
    moveCard(s, cards, e.iid, 'exile')
    log(s, `${instanceName(c, cards)} was ${why}`)
    if (leaving) leaving.to = 'exile'
  }
}

/** Hattori: an opponent's extra draw becomes your Treasure instead (the card goes back on top). */
function replaceDraws(s: GameState, events: GameEvent[], cards: Cards) {
  for (let i = 0; i < events.length; i++) {
    const e = events[i]!
    if (e.type !== 'draw') continue
    // Soul Contract with Big Mom: its controller skips their draw step.
    if (e.firstInDrawStep) {
      let skip: string | null = null
      eachStatic(s, (self, me) => makeRead(s, cards, self, me), (st, x) => {
        if (!skip && st.skipDrawStep && x.me === e.player) skip = x.self
      })
      if (skip) {
        const hand = s.players[e.player].zones.hand
        const card = hand[hand.length - 1]
        if (card) moveCard(s, cards, card, 'library', { position: 'top' })
        log(s, `${s.players[e.player].name} skips their draw step (${instanceName(s.cards[skip]!, cards)})`)
        events.splice(i, 1)
        i--
      }
      continue
    }
    let by: { iid: string; me: P } | null = null
    eachStatic(s, (self, me) => makeRead(s, cards, self, me), (st, x) => {
      if (!by && st.replaceOpponentDraw && x.me !== e.player) by = { iid: x.self, me: x.me }
    })
    if (!by) continue
    const { iid, me } = by as { iid: string; me: P }
    const hand = s.players[e.player].zones.hand
    const card = hand[hand.length - 1]
    if (!card) continue
    moveCard(s, cards, card, 'library', { position: 'top' })
    const x = new CtxImpl(s, cards, { num: s.cards[iid]?.num ?? '', ability: 'hattori', source: iid, controller: me }, [])
    log(s, `${s.players[e.player].name} would draw a card — ${instanceName(s.cards[iid]!, cards)} makes a Treasure instead`)
    x.treasure(me)
    events.splice(i, 1)
    i--
  }
}

/** Process events and run queued abilities until something needs a player's answer. */
function settle(s: GameState, cards: Cards): GameState {
  for (let guard = 0; guard < 500; guard++) {
    if (s.pending) return s
    const events = s.events ?? []
    s.events = []
    replaceGraveyardMoves(s, events, cards)
    replaceDraws(s, events, cards)
    for (const e of events) processEvent(s, e, cards)
    const queue = s.queue ?? []
    if (!queue.length) {
      if (s.events.length) continue
      return s
    }
    const run = queue[0] as AbilityRun
    s.queue = queue.slice(1)
    // A triggered ability whose card has left its zone does nothing (its card was exiled, etc.),
    // unless it is that card's own "leaves" trigger.
    const src = s.cards[run.source]
    const ab = abilityOf(s, run, cards)
    if (ab?.kind === 'triggered' && src && run.event) {
      const ownLeave = run.event.type === 'leaves' && run.event.iid === run.source
      if (!ownLeave && !(ab.zones ?? ['battlefield']).includes(src.zone)) continue
    }
    const r = execute(s, run, [], cards)
    if (r.done) {
      const next = r.state
      if (ab?.kind === 'triggered' || ab?.kind === 'delayed') next.feed = [...(next.feed ?? []), labelFor(s, run, cards)].slice(-6)
      s = next
      continue
    }
    const base = clone(s)
    const shown = r.state
    shown.pending = { ...run, answers: [], ask: r.ask, base, returnTo: s.holder, label: labelFor(s, run, cards) }
    handOff(shown, r.ask.decider, `${s.players[r.ask.decider].name} must choose: ${r.ask.prompt}`)
    return shown
  }
  log(s, 'Stopped: too many abilities in a row')
  return s
}

// ---------- Combat damage and deaths ----------

export interface Assignment {
  source: string
  /** A creature or planeswalker iid, or 'player:0' / 'player:1'. */
  target: string
  amount: number
  step: 1 | 2
}

/** Propose combat damage from current power and toughness. Players confirm or edit it. */
export function proposeCombatDamage(state: GameState, cards: Cards): Assignment[] {
  const out: Assignment[] = []
  const d = (iid: string) => derived(state, iid, cards)
  const dmg: Record<string, number> = {}
  const deadAfter1 = new Set<string>()
  const lethal = (target: string, sourceKw: string[]) => {
    const t = d(target)
    if (sourceKw.includes('deathtouch')) return 1
    return Math.max(0, t.toughness - (state.cards[target]?.damage ?? 0) - (dmg[target] ?? 0))
  }
  const deals = (kw: string[], step: 1 | 2) => {
    const fs = kw.includes('first strike') || kw.includes('double strike')
    return step === 1 ? fs : !fs || kw.includes('double strike')
  }
  const canHurt = (target: string, source: string) => !preventedBy(state, cards, source, target, true)
  for (const step of [1, 2] as const) {
    for (const a of state.combat.attacks) {
      const ac = state.cards[a.iid]
      if (!ac || ac.zone !== 'battlefield' || deadAfter1.has(a.iid)) continue
      const ad = d(a.iid)
      const blockers = state.combat.blocks.filter((b) => b.blocking === a.iid && state.cards[b.iid]?.zone === 'battlefield' && !deadAfter1.has(b.iid)).map((b) => b.iid)
      const wasBlocked = state.combat.blocks.some((b) => b.blocking === a.iid)
      if (deals(ad.keywords, step) && ad.power > 0) {
        let left = ad.power
        if (!wasBlocked) {
          out.push({ source: a.iid, target: a.target === 'player' ? `player:${other(ac.controller)}` : a.target, amount: left, step })
        } else {
          blockers.forEach((b, i) => {
            const last = i === blockers.length - 1 && !ad.keywords.includes('trample')
            const amt = last ? left : Math.min(left, lethal(b, ad.keywords))
            if (amt > 0) {
              out.push({ source: a.iid, target: b, amount: amt, step })
              if (canHurt(b, a.iid)) dmg[b] = (dmg[b] ?? 0) + amt
            }
            left -= amt
          })
          if (left > 0 && ad.keywords.includes('trample')) out.push({ source: a.iid, target: `player:${other(ac.controller)}`, amount: left, step })
        }
      }
      for (const b of blockers) {
        const bd = d(b)
        if (!deals(bd.keywords, step) || bd.power <= 0) continue
        out.push({ source: b, target: a.iid, amount: bd.power, step })
        if (canHurt(a.iid, b)) dmg[a.iid] = (dmg[a.iid] ?? 0) + bd.power
      }
    }
    if (step === 1) {
      for (const [iid, n] of Object.entries(dmg)) {
        const t = d(iid)
        const dt = out.some((o) => o.step === 1 && o.target === iid && d(o.source).keywords.includes('deathtouch'))
        if (!t.keywords.includes('indestructible') && (n >= t.toughness - (state.cards[iid]?.damage ?? 0) || dt)) deadAfter1.add(iid)
      }
    }
  }
  return out
}

/** Creatures that should die now: lethal damage, deathtouch damage or 0 toughness. */
export function lethalCreatures(state: GameState, cards: Cards): string[] {
  const out: string[] = []
  for (const p of [0, 1] as P[]) {
    for (const iid of state.players[p].zones.battlefield) {
      const c = state.cards[iid]
      if (!c) continue
      const d = derived(state, iid, cards)
      // A planeswalker with no loyalty left.
      if (c.memo?.loyaltySet && !c.counters.loyalty && /Planeswalker/.test(d.types)) {
        out.push(iid)
        continue
      }
      if (!d.isCreature) continue
      const dmg = c.damage ?? 0
      if (d.toughness <= 0 || (!d.keywords.includes('indestructible') && dmg > 0 && (dmg >= d.toughness || c.deathtouched))) out.push(iid)
    }
  }
  return out
}

// ---------- The reducer ----------

const WHILE_PENDING = new Set(['game/answer', 'game/skipTrigger', 'game/ready', 'game/concede'])

/**
 * The table reducer with card abilities (wraps `gameReducer`), plus the automatic hand-offs of
 * Milestone 7: casting a spell opens a response window for the other player; their Pass resolves
 * the top of the stack and the window moves on until the stack is empty.
 */
export function playReducer(state: GameState, action: GameAction, cards: Cards): GameState {
  // Pass in a spell's response window: resolve the top of the stack, then carry on.
  if (action.type === 'game/responseDone' && state.response?.reason === 'spell') {
    if (state.pending || state.screen === 'pass') return state
    const back = state.response.returnTo ?? state.response.asker
    let s = clone(state)
    s.events = []
    s.response = null
    log(s, `${s.players[s.holder].name} passes`)
    s.chainReturn = back
    const top = stackOrder(s).at(-1)
    if (top) s = playCore(s, { type: 'game/resolve', iid: top }, cards)
    return afterAction(s, cards)
  }
  // Milestone 8: a spell or ability with a mana cost is paid from the pool first (or the action is refused).
  let pre = state
  const due = manaEnforced(state) && !state.pending && state.screen !== 'pass' ? manaDue(state, action, cards) : null
  if (due && !due.later) {
    const paid = clone(state)
    if (!payFromPool(paid, due.player, due.cost, due.what, due.x)) {
      if (!due.autoTap || !autoTap(paid, due.player, due.cost, cards, due.x) || !payFromPool(paid, due.player, due.cost, due.what, due.x)) return state
    }
    pre = paid
  }
  const next = playCore(pre, action, cards)
  if (next === pre) return state
  if (due?.later) {
    next.payLater = { player: due.player, iid: due.iid, cost: due.cost, x: due.x, autoTap: due.autoTap, what: due.what, revert: state }
    if (next.pending) next.pending.base.payLater = next.payLater
  }
  // The X chosen when casting goes with the spell (and an X ability with its source), for the script to read.
  if ((action.type === 'game/cast' || action.type === 'game/activate') && action.x !== undefined) {
    for (const g of [next, next.pending?.base]) {
      const c = g?.cards[action.iid]
      if (c) c.memo = { ...(c.memo ?? {}), x: action.x }
    }
  }
  if (action.type === 'game/cast' && action.quick) {
    next.quickResolve = action.iid
    if (next.pending) next.pending.base.quickResolve = action.iid
  }
  // A spell just went on the stack (cast from the menu, a drag or a cast option): open a window.
  if ((action.type === 'game/cast' || action.type === 'game/activate') && state.cards[action.iid]?.zone !== 'stack' && next.cards[action.iid]?.zone === 'stack') {
    next.windowFor = state.holder
    // Its target questions replay from the saved base state: the window opens after them.
    if (next.pending) next.pending.base.windowFor = state.holder
  }
  if (action.type === 'game/combatDamage') next.combatStep = 'done'
  return afterAction(next, cards)
}

/** What an action costs in mana, and who pays: a cast, a cast option or an activated ability. */
function manaDue(state: GameState, action: GameAction, cards: Cards): { player: P; iid: string; cost: Cost; x: number; autoTap: boolean; what: string; later: boolean } | null {
  if (action.type !== 'game/cast' && action.type !== 'game/activate') return null
  const c = state.cards[action.iid]
  if (!c) return null
  const player = state.holder
  const x = action.x ?? 0
  const name = instanceName(c, cards)
  if (action.type === 'game/cast') {
    if (c.zone === 'stack' || c.zone === 'battlefield' || c.basic) return null
    const cost = castCost(state, action.iid, cards, undefined, player)
    return needsMana(cost) ? { player, iid: action.iid, cost, x, autoTap: !!action.autoTap, what: name, later: false } : null
  }
  const ab = usableAbilities(state, action.iid, cards).find((a) => a.id === action.ability)
  if (!ab) return null
  if (ab.kind === 'castOption') {
    const cost = castCost(state, action.iid, cards, ab, player)
    const later = ab.id === 'delve' || ab.id === 'convoke'
    return needsMana(cost) ? { player, iid: action.iid, cost, x, autoTap: !!action.autoTap, what: `${name} (${ab.label.replace(/^Cast /, '').replace(/^with /, '')})`, later } : null
  }
  if (ab.kind !== 'activated') return null
  const cost = abilityCost(state, action.iid, ab, cards)
  return needsMana(cost) ? { player, iid: action.iid, cost, x, autoTap: !!action.autoTap, what: `${name}: ${ab.label}`, later: false } : null
}

/** Delve and convoke: the cards exiled and creatures tapped pay part of the cost. */
function lowerForChoices(s: GameState, cost: Cost, c: CardInstance | undefined, cards: Cards): Cost {
  if (!c) return cost
  let out: Cost = { ...cost, pips: [...cost.pips] }
  const delved = typeof c.memo?.delved === 'number' ? c.memo.delved : 0
  if (delved) out = adjustGeneric(out, -delved)
  const convoked = typeof c.memo?.convoked === 'string' && c.memo.convoked ? c.memo.convoked.split(',') : []
  for (const iid of convoked) {
    const ci = s.cards[iid]
    const colors = ci?.num ? (cards[ci.num]?.color ?? '') : (ci?.spec?.color ?? '')
    const k = out.pips.findIndex((p) => colors.includes(p))
    if (k >= 0) out.pips.splice(k, 1)
    else if (out.generic > 0) out = adjustGeneric(out, -1)
  }
  return out
}

/** After an action settles (no question waiting): open a response window or continue the stack. */
function afterAction(s: GameState, cards: Cards): GameState {
  if (s.pending) return s
  if (s.payLater) {
    const due = s.payLater
    s.payLater = null
    const c = s.cards[due.iid]
    const cost = lowerForChoices(s, due.cost, c, cards)
    if (!payFromPool(s, due.player, cost, due.what, due.x) && !(due.autoTap && autoTap(s, due.player, cost, cards, due.x) && payFromPool(s, due.player, cost, due.what, due.x))) {
      const back = clone(due.revert)
      log(back, `${back.players[due.player].name} couldn't pay ${formatCost(cost, due.x)} for ${due.what}: the cast was undone`)
      return back
    }
  }
  if (s.quickResolve) {
    const iid = s.quickResolve
    s.quickResolve = null
    const c = s.cards[iid]
    // Nobody is asked to respond: a permanent spell resolves at once (it lands where it was dropped).
    if (c?.zone === 'stack' && !handoffsOn(s) && stackOrder(s).at(-1) === iid && isPermanent({ type: cardType(c, cards) })) {
      s.windowFor = null
      return afterAction(playCore(s, { type: 'game/resolve', iid }, cards), cards)
    }
  }
  if (s.windowFor != null) {
    const caster = s.windowFor
    s.windowFor = null
    const top = stackOrder(s).at(-1)
    if (!handoffsOn(s) || !top) return s
    const back = s.response?.returnTo ?? s.chainReturn ?? caster
    s.chainReturn = null
    s.response = { asker: caster, reason: 'spell', returnTo: back }
    setHolder(s, other(caster), `${s.players[caster].name} cast a spell — respond?`)
    return s
  }
  if (s.chainReturn != null) {
    const back = s.chainReturn
    s.chainReturn = null
    const top = stackOrder(s).at(-1)
    if (top && handoffsOn(s)) {
      const owner = s.cards[top]!.controller
      s.response = { asker: owner, reason: 'spell', returnTo: back }
      setHolder(s, other(owner), 'A spell is still on the stack — respond?')
    } else if (!s.solo) setHolder(s, back, `Back to ${s.players[back].name}`)
  }
  return s
}


function playCore(state: GameState, action: GameAction, cards: Cards): GameState {
  if (state.pending && !WHILE_PENDING.has(action.type)) return state
  switch (action.type) {
    case 'game/answer': {
      const p = state.pending
      if (!p || state.screen === 'pass' || state.holder !== p.ask.decider && !state.solo) return state
      const answers = [...p.answers, action.value]
      const r = execute(p.base, p, answers, cards)
      if (!r.done) {
        const s = r.state
        s.pending = { ...p, answers, ask: r.ask }
        // Keep whoever has the computer now; hand off only if the next question is someone else's.
        s.holder = state.holder
        s.screen = state.screen
        handOff(s, r.ask.decider, `${s.players[r.ask.decider].name} must choose: ${r.ask.prompt}`)
        return s
      }
      const s = r.state
      s.pending = null
      const ab = abilityOf(p.base, p, cards)
      if (ab?.kind === 'triggered' || ab?.kind === 'delayed') s.feed = [...(s.feed ?? []), p.label].slice(-6)
      // The computer goes back to whoever had it before the choice.
      if (!s.solo && state.holder !== p.returnTo) {
        s.holder = p.returnTo
        s.screen = 'pass'
        s.passReason = `Back to ${s.players[p.returnTo].name}`
      }
      return settle(s, cards)
    }
    case 'game/skipTrigger': {
      const p = state.pending
      if (!p) return state
      const s = clone(p.base)
      s.pending = null
      log(s, `Skipped: ${p.label}`)
      if (!s.solo && state.holder !== p.returnTo) {
        s.holder = p.returnTo
        s.screen = 'pass'
        s.passReason = `Back to ${s.players[p.returnTo].name}`
      }
      return settle(s, cards)
    }
    case 'game/activate': {
      if (state.screen === 'pass') return state
      const c = state.cards[action.iid]
      const ab = usableAbilities(state, action.iid, cards).find((a) => a.id === action.ability)
      if (!c || !ab) return state
      const s = clone(state)
      s.events = []
      if (ab.kind === 'activated') {
        if (ab.oncePerTurn) (s.turnFlags ??= {})[`once:${c.iid}:${ab.id}`] = 1
        if (ab.loyalty !== undefined) (s.turnFlags ??= {})[`loyalty:${c.iid}`] = 1
        log(s, `${s.players[s.holder].name} activated ${instanceName(c, cards)}: ${ab.label}`)
        return startRun(s, { num: c.num ?? '', ability: ab.id, source: c.iid, controller: s.holder }, cards)
      }
      // A cast option: pay, put on the stack, then choose targets.
      return startRun(s, { num: c.num ?? '', ability: ab.id, source: c.iid, controller: s.holder, castTargets: true }, cards)
    }
    case 'game/cast': {
      if (state.screen === 'pass') return state
      const c = state.cards[action.iid]
      if (!c || c.zone === 'stack' || c.zone === 'battlefield') return state
      let s = gameReducer(state, { type: 'game/move', iid: action.iid, to: 'stack' }, cards)
      if (s === state) return state
      const sp = spellAbility(s.cards[action.iid], cards)
      if (sp?.targets) {
        s.events = s.events ?? []
        s = startRun(s, { num: c.num ?? '', ability: sp.id, source: c.iid, controller: s.holder, castTargets: true }, cards)
        return s
      }
      return settle(s, cards)
    }
    case 'game/resolve': {
      const c = state.cards[action.iid]
      const sp = spellAbility(c, cards)
      // Permanent spells (creatures, Auras…) resolve onto the battlefield as usual; their targets go with them.
      if (!c || c.zone !== 'stack' || !sp || state.screen === 'pass' || c.basic || isPermanent({ type: cardType(c, cards) })) break
      const s = clone(state)
      s.events = []
      return startRun(s, { num: c.num ?? '', ability: sp.id, source: c.iid, controller: c.controller }, cards)
    }
    case 'game/combatDamage': {
      if (state.screen === 'pass' || !action.assignments.length) return state
      const s = clone(state)
      s.events = []
      for (const a of [...action.assignments].sort((x, y) => x.step - y.step)) {
        const src = s.cards[a.source]
        if (!src || a.amount <= 0) continue
        const x = new CtxImpl(s, cards, { num: src.num ?? '', ability: 'combat', source: a.source, controller: src.controller }, [])
        x.damage(a.target, a.amount, a.source, true)
        const player = a.target.startsWith('player:') ? (Number(a.target.slice(7)) as P) : undefined
        ;(s.events ??= []).push({ type: 'combatDamage', iid: a.source, controller: src.controller, target: player !== undefined ? 'player' : a.target, player, amount: a.amount })
      }
      log(s, 'Combat damage dealt')
      return settle(s, cards)
    }
    case 'game/applyDeaths': {
      if (state.screen === 'pass' || !action.iids.length) return state
      const s = clone(state)
      s.events = []
      for (const iid of action.iids) {
        const c = s.cards[iid]
        if (!c || c.zone !== 'battlefield') continue
        const n = instanceName(c, cards)
        moveCard(s, cards, iid, 'graveyard')
        log(s, `${n} died`)
      }
      return settle(s, cards)
    }
  }
  const next = gameReducer(state, action, cards)
  if (next === state) return state
  return settle(next, cards)
}

export type { Zone }

/** Summoning sick: it came under its controller's control this turn and has no haste. */
export function summoningSick(state: GameState, iid: string, cards: Cards): boolean {
  const c = state.cards[iid]
  if (!c || c.zone !== 'battlefield') return false
  return c.sinceTurn === state.turn && !derived(state, iid, cards).keywords.includes('haste')
}

/** May attack now: an untapped creature of the active player, not summoning sick, without defender or "can't attack". */
export function canAttack(state: GameState, iid: string, cards: Cards): boolean {
  const c = state.cards[iid]
  if (!c || c.zone !== 'battlefield' || c.tapped || c.controller !== state.active) return false
  const d = derived(state, iid, cards)
  if (!d.isCreature || d.keywords.some((k) => k === 'defender' || k.startsWith("can't attack"))) return false
  return !summoningSick(state, iid, cards)
}

/** May block: an untapped creature of the defending player without "can't block". (Flying/reach are hints, not enforced.) */
export function canBlock(state: GameState, iid: string, cards: Cards): boolean {
  const c = state.cards[iid]
  if (!c || c.zone !== 'battlefield' || c.tapped || c.controller === state.active) return false
  const d = derived(state, iid, cards)
  return d.isCreature && !d.keywords.some((k) => k === "can't block")
}

/**
 * Cards in `p`'s hand they could cast right now at instant speed (instants and flash) with
 * their untapped mana sources — a hint on the response screen, shown only to them.
 */
/**
 * How much mana a source whose output varies would make right now (Egghead Laboratory, Nami, Mink Shaman):
 * its mana ability is tried on a copy of the table. Null for fixed sources (their text says it).
 */
export function manaPreview(state: GameState, iid: string, cards: Cards): number | null {
  const c = state.cards[iid]
  if (!c || c.zone !== 'battlefield' || c.tapped || c.basic) return null
  const ab = abilitiesFor(c, cards, state).find((a): a is Extract<Ability, { kind: 'activated' }> => a.kind === 'activated' && !!a.mana && !parseAdd(a.mana))
  if (!ab) return null
  let s: GameState = { ...state, enforceMana: false, holder: c.controller, screen: 'table', pending: null }
  const before = poolSize(state.players[c.controller].pool)
  s = playReducer(s, { type: 'game/activate', iid, ability: ab.id }, cards)
  for (let k = 0; k < 4 && s.pending; k++) {
    const ask = s.pending.ask
    s = playReducer(s, { type: 'game/answer', value: ask.kind === 'number' ? ask.max : ask.kind === 'color' ? ask.options[0] : ask.kind === 'yesNo' ? true : null }, cards)
  }
  return poolSize(s.players[c.controller].pool) - before
}

/** The note a card in hand shows (storm copies, El Thor's X): from its script's `preview`. */
export function previewFor(state: GameState, iid: string, cards: Cards): string | null {
  const c = state.cards[iid]
  const fn = c ? scriptFor(c)?.preview : undefined
  return fn ? fn(makeRead(state, cards, iid, c!.owner)) : null
}

export function castableNow(state: GameState, p: P, cards: Cards): string[] {
  // Milestone 8: what they could pay for now, with floating mana and their untapped sources, at its real cost.
  return state.players[p].zones.hand.filter((i) => {
    const c = state.cards[i]
    const card = c?.num ? cards[c.num] : undefined
    if (!card) return false
    const instant = /\bInstant\b/.test(card.type) || /(^|\.\s|,\s)Flash\b/.test(card.text)
    return instant && affordable(state, p, castCost(state, i, cards, undefined, p), cards) !== 'no'
  })
}
