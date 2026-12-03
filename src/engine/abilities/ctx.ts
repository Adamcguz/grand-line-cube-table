// The Ctx implementation. A script run works on a draft copy of the state. When the script needs a
// player's answer that it doesn't have yet, it throws `Pause`; the engine stores the question and,
// once answered, runs the script again from the start with all answers so far (pure replay).

import type { Card } from '../cards'
import { isLand } from '../cards'
import { type Color, emptyPool } from '../mana'
import {
  type AbilityRun,
  type Ask,
  type CardInstance,
  type GameState,
  type P,
  type TokenSpec,
  type Zone,
  instanceName,
  internals,
  other,
} from '../game'
import { baseTypes, derivedStats, eachStatic, hasWord } from './derived'
import { SCRIPTS } from './registry'
import { createRng } from '../rng'
import { FOOD, TREASURE } from './dsl'
import type { Ctx, Derived, ReadCtx, Target } from './types'

const { log, moveCard, drawCards, shuffleLibrary, makeInstance, removeFromZone } = internals

export class Pause {
  constructor(public ask: Ask) {}
}

/** Read-only helpers shared by trigger conditions, statics and scripts. */
export function makeRead(state: GameState, cards: Record<string, Card>, self: string, me: P): ReadCtx {
  const read: ReadCtx = {
    state,
    cards,
    self,
    me,
    opp: other(me),
    inst: (iid) => state.cards[iid],
    card: (iid) => {
      const n = state.cards[iid]?.num
      return n ? cards[n] : undefined
    },
    name: (iid) => {
      const c = state.cards[iid]
      return c ? instanceName(c, cards) : 'a card'
    },
    derived: (iid) => derivedStats(state, iid, cards, (s2, m2) => makeRead(state, cards, s2, m2)),
    is: (iid, word) => {
      const c = state.cards[iid]
      if (!c) return false
      if (word === 'Haki' || word === 'Straw-Hat' || word === 'token') {
        if (word === 'token') return c.isToken
        return hasWord(baseTypes(c, cards), word) || (word === 'Haki' && /\bHaki\b/.test(c.num ? (cards[c.num]?.type ?? '') : ''))
      }
      if (word === 'Land') return !!c.basic || isLand({ type: baseTypes(c, cards) })
      if (word === 'Creature' && c.zone === 'battlefield') return read.derived(iid).isCreature
      return hasWord(baseTypes(c, cards), word)
    },
    zone: (p, zone) => state.players[p].zones[zone],
    battlefield: (p) => (p === undefined ? [...state.players[0].zones.battlefield, ...state.players[1].zones.battlefield] : state.players[p].zones.battlefield),
    creatures: (p) => read.battlefield(p).filter((i) => read.derived(i).isCreature),
    life: (p) => state.players[p].life,
    attachedTo: (iid) => state.cards[iid]?.attachedTo ?? null,
    equippedBy: (iid) => Object.values(state.cards).filter((c) => c.attachedTo === iid && c.zone === 'battlefield').map((c) => c.iid),
    turnFlag: (key) => state.turnFlags?.[key] ?? 0,
    phase: () => state.phase,
    activePlayer: () => state.active,
  }
  return read
}

/**
 * Why damage from `source` to `target` is prevented, or null. Intangible (unless the source has
 * Haki), "prevent all (combat) damage" effects and prevention statics; "can't be prevented" wins.
 */
export function preventedBy(state: GameState, cards: Record<string, Card>, source: string, target: string, combat: boolean): string | null {
  const read = makeRead(state, cards, source, state.cards[source]?.controller ?? 0)
  const src = state.cards[source] ? read.derived(source) : undefined
  if (src?.keywords.includes("damage can't be prevented")) return null
  const haki = !!src?.keywords.includes('haki') || read.is(source, 'Haki')
  if (state.turnFlags?.[`prevent:${target}`]) return 'damage prevented this turn'
  if (!target.startsWith('player:')) {
    const c = state.cards[target]
    if (!c) return null
    const d = read.derived(target)
    if (d.keywords.includes('intangible') && !haki) return 'Intangible'
    if (d.keywords.includes('prevent all damage')) return 'damage prevented'
    if (combat && d.keywords.includes('prevent combat damage')) return 'combat damage prevented'
    if (state.turnFlags?.[`prevent:player:${c.controller}:permanents`] && !state.turnFlags?.[`prevent:except:${c.iid}`]) return 'damage prevented this turn'
  }
  let why: string | null = null
  eachStatic(state, (self, me) => makeRead(state, cards, self, me), (st, x) => {
    if (why || !st.prevent) return
    if (target.startsWith('player:') && !st.players) return
    if (st.applies(target, x) && st.prevent(source, combat, x)) why = `prevented (${x.name(x.self)})`
  })
  return why
}

export class CtxImpl implements Ctx {
  readonly self: string
  readonly me: P
  readonly opp: P
  readonly event
  readonly targets: string[]
  readonly data: Record<string, unknown>
  /** Targets chosen during a "cast with targets" run. */
  picked: string[] = []
  private i = 0
  private r: ReadCtx

  constructor(
    readonly state: GameState,
    readonly cards: Record<string, Card>,
    run: AbilityRun,
    private answers: unknown[],
  ) {
    this.self = run.source
    this.me = run.controller
    this.opp = other(run.controller)
    this.event = run.event
    this.targets = state.cards[run.source]?.targets ?? []
    this.data = run.data ?? {}
    this.r = makeRead(state, cards, this.self, this.me)
  }

  // ----- reading -----
  inst = (iid: string) => this.r.inst(iid)
  card = (iid: string) => this.r.card(iid)
  name = (iid: string) => this.r.name(iid)
  derived = (iid: string): Derived => this.r.derived(iid)
  is = (iid: string, word: string) => this.r.is(iid, word)
  zone = (p: P, z: Zone) => this.r.zone(p, z)
  battlefield = (p?: P) => this.r.battlefield(p)
  creatures = (p?: P) => this.r.creatures(p)
  life = (p: P) => this.r.life(p)
  attachedTo = (iid: string) => this.r.attachedTo(iid)
  equippedBy = (iid: string) => this.r.equippedBy(iid)
  turnFlag = (key: string) => this.r.turnFlag(key)
  phase = () => this.r.phase()
  activePlayer = () => this.r.activePlayer()
  isPlayer = (t: Target) => t.startsWith('player:')
  playerOf = (t: Target): P => (t.startsWith('player:') ? (Number(t.slice(7)) as P) : (this.state.cards[t]?.controller ?? this.me))
  private pn = (p: P) => this.state.players[p].name

  // ----- choices -----
  private answer<T>(ask: Ask): T {
    if (this.i < this.answers.length) return this.answers[this.i++] as T
    throw new Pause(ask)
  }

  target(prompt: string, options: Target[], opts: { decider?: P; optional?: boolean } = {}): Target | null {
    // Hexproof: the other player's hexproof permanents can't be chosen.
    const decider = opts.decider ?? this.me
    options = options.filter((o) => {
      const c = this.state.cards[o]
      return !c || c.zone !== 'battlefield' || c.controller === decider || !this.derived(o).keywords.includes('hexproof')
    })
    if (!options.length) {
      this.log(`${prompt}: no legal target`)
      return null
    }
    // One legal target and no choice to skip: no need to ask.
    const t = options.length === 1 && !opts.optional ? options[0]! : this.answer<Target | null>({ kind: 'target', prompt, decider: opts.decider ?? this.me, options, optional: opts.optional })
    if (t !== null && !options.includes(t)) return null
    if (t !== null) {
      this.picked.push(t)
      const c = this.state.cards[t]
      if (c && c.zone === 'battlefield') (this.state.events ??= []).push({ type: 'targeted', iid: t, by: this.self, controller: this.me })
    }
    return t
  }

  choose(prompt: string, options: string[], opts: { min?: number; max?: number; decider?: P; reveal?: string[] } = {}): string[] {
    const min = Math.min(opts.min ?? 1, options.length)
    const max = Math.min(opts.max ?? 1, options.length)
    if (!options.length || max === 0) return []
    if (min === options.length && max === options.length) return [...options]
    const a = this.answer<string[]>({ kind: 'cards', prompt, decider: opts.decider ?? this.me, options, min, max, reveal: opts.reveal ?? options })
    const chosen = (a ?? []).filter((i) => options.includes(i))
    return chosen.slice(0, max)
  }

  mode(prompt: string, labels: string[], decider?: P): number {
    if (labels.length === 1) return 0
    return this.answer<number>({ kind: 'mode', prompt, decider: decider ?? this.me, labels })
  }

  may(prompt: string, decider?: P): boolean {
    return this.answer<boolean>({ kind: 'yesNo', prompt, decider: decider ?? this.me })
  }

  number(prompt: string, min: number, max: number, decider?: P): number {
    if (min === max) return min
    const n = this.answer<number>({ kind: 'number', prompt, decider: decider ?? this.me, min, max })
    return Math.max(min, Math.min(max, Math.floor(n)))
  }

  chooseColor(prompt: string, options: Color[], decider?: P): Color {
    if (options.length === 1) return options[0]!
    const c = this.answer<Color>({ kind: 'color', prompt, decider: decider ?? this.me, options })
    return options.includes(c) ? c : options[0]!
  }

  divide(prompt: string, amount: number, targets: Target[], decider?: P): number[] {
    if (targets.length === 1) return [amount]
    return this.answer<number[]>({ kind: 'divide', prompt, decider: decider ?? this.me, amount, targets })
  }

  piles(prompt: string, iids: string[], decider: P): [string[], string[]] {
    const first = this.answer<string[]>({ kind: 'piles', prompt, decider, options: iids, reveal: iids }).filter((i) => iids.includes(i))
    return [first, iids.filter((i) => !first.includes(i))]
  }

  arrange(prompt: string, iids: string[], dests: ('top' | 'bottom' | 'graveyard' | 'hand')[], decider?: P) {
    const empty = { top: [] as string[], bottom: [] as string[], graveyard: [] as string[], hand: [] as string[] }
    if (!iids.length) return empty
    const a = this.answer<typeof empty>({ kind: 'arrange', prompt, decider: decider ?? this.me, options: iids, dests, reveal: iids })
    const ok = (l: string[] | undefined) => (l ?? []).filter((i) => iids.includes(i))
    return { top: ok(a.top), bottom: ok(a.bottom), graveyard: ok(a.graveyard), hand: ok(a.hand) }
  }

  // ----- doing things -----
  log = (text: string) => log(this.state, text)

  move(iid: string, to: Zone, opts: { position?: 'top' | 'bottom' | number; faceDown?: boolean; controller?: P; tapped?: boolean } = {}) {
    const c = this.state.cards[iid]
    if (!c) return
    moveCard(this.state, this.cards, iid, to, { position: opts.position, faceDown: opts.faceDown, controller: opts.controller })
    const after = this.state.cards[iid]
    if (after && opts.tapped && to === 'battlefield') after.tapped = true
  }

  draw(p: P, n: number) {
    const d = drawCards(this.state, this.cards, p, n)
    if (d) this.log(`${this.pn(p)} drew ${d === 1 ? 'a card' : `${d} cards`}`)
  }

  mill(p: P, n: number): string[] {
    const out: string[] = []
    for (let k = 0; k < n; k++) {
      const top = this.state.players[p].zones.library[0]
      if (!top) break
      moveCard(this.state, this.cards, top, 'graveyard')
      out.push(top)
    }
    if (out.length) this.log(`${this.pn(p)} milled ${out.map((i) => this.name(i)).join(', ')}`)
    return out
  }

  shuffle(p: P) {
    shuffleLibrary(this.state, p)
  }

  private putArranged(p: P, a: { top: string[]; bottom: string[]; graveyard: string[]; hand: string[] }) {
    const lib = this.state.players[p].zones
    const all = [...a.top, ...a.bottom, ...a.graveyard, ...a.hand]
    lib.library = lib.library.filter((i) => !all.includes(i))
    lib.library.unshift(...a.top)
    lib.library.push(...a.bottom)
    for (const iid of [...a.graveyard, ...a.hand]) {
      lib.library.unshift(iid)
      moveCard(this.state, this.cards, iid, a.graveyard.includes(iid) ? 'graveyard' : 'hand')
    }
  }

  scry(p: P, n: number) {
    const top = this.state.players[p].zones.library.slice(0, n)
    const a = this.arrange(`Scry ${n}`, top, ['top', 'bottom'], p)
    this.putArranged(p, a)
    this.log(`${this.pn(p)} scried ${n}: ${a.top.length} on top, ${a.bottom.length} on the bottom`)
  }

  surveil(p: P, n: number) {
    const top = this.state.players[p].zones.library.slice(0, n)
    const a = this.arrange(`Surveil ${n}`, top, ['top', 'graveyard'], p)
    this.putArranged(p, a)
    this.log(`${this.pn(p)} surveilled ${n}${a.graveyard.length ? `: ${a.graveyard.map((i) => this.name(i)).join(', ')} to the graveyard` : ': kept on top'}`)
  }

  search(p: P, prompt: string, filter: (iid: string) => boolean, opts: { to: 'hand' | 'battlefield' | 'graveyard' | 'top'; tapped?: boolean; reveal?: boolean; shuffle?: boolean }): string | null {
    const lib = this.state.players[p].zones.library
    const options = lib.filter(filter)
    // "Fail to find" is always allowed: min 0.
    const [chosen] = options.length ? this.choose(prompt, options, { min: 0, max: 1, decider: p, reveal: options }) : []
    if (chosen) {
      if (opts.to === 'top') {
        if (opts.shuffle !== false) this.shuffle(p)
        const l = this.state.players[p].zones.library
        this.state.players[p].zones.library = [chosen, ...l.filter((i) => i !== chosen)]
      } else {
        this.move(chosen, opts.to, { tapped: opts.tapped })
        if (opts.shuffle !== false) this.shuffle(p)
      }
    } else if (opts.shuffle !== false) this.shuffle(p)
    const shown = chosen && (opts.reveal || opts.to === 'battlefield' || opts.to === 'graveyard') ? this.name(chosen) : chosen ? 'a card' : 'nothing'
    this.log(`${this.pn(p)} searched their library for ${shown}${opts.shuffle !== false ? ' and shuffled' : ''}`)
    return chosen ?? null
  }

  gainLife(p: P, n: number) {
    if (n <= 0) return
    this.state.players[p].life += n
    ;(this.state.events ??= []).push({ type: 'lifeGain', player: p, amount: n })
    this.log(`${this.pn(p)} gained ${n} life (now ${this.state.players[p].life})`)
  }

  loseLife(p: P, n: number) {
    if (n <= 0) return
    this.state.players[p].life -= n
    ;(this.state.events ??= []).push({ type: 'lifeLoss', player: p, amount: n })
    this.log(`${this.pn(p)} lost ${n} life (now ${this.state.players[p].life})`)
  }

  damage(target: Target, n: number, source = this.self, combat = false) {
    if (n <= 0) return
    const src = source && this.state.cards[source] ? this.derived(source) : undefined
    const why = preventedBy(this.state, this.cards, source, target, combat)
    const tname = this.isPlayer(target) ? this.pn(this.playerOf(target)) : this.name(target)
    if (why) {
      this.log(why === 'Intangible' ? `${tname} is Intangible: ${n} damage from ${this.name(source)} prevented` : `${n} damage from ${this.name(source)} to ${tname}: ${why}`)
      return
    }
    if (this.isPlayer(target)) {
      this.loseLife(this.playerOf(target), n)
    } else {
      const c = this.state.cards[target]
      if (!c || c.zone !== 'battlefield') return
      const d = this.derived(target)
      if (/Planeswalker/.test(d.types) && !d.isCreature) {
        c.counters.loyalty = Math.max(0, (c.counters.loyalty ?? 0) - n)
      } else {
        c.damage = (c.damage ?? 0) + n
        if (src?.keywords.includes('deathtouch')) c.deathtouched = true
      }
      ;(this.state.events ??= []).push({ type: 'damaged', iid: target, amount: n, source, combat })
      this.log(`${this.name(source)} dealt ${n} damage to ${this.name(target)}`)
    }
    if (src?.keywords.includes('lifelink')) {
      const ctl = this.state.cards[source]?.controller ?? this.me
      this.gainLife(ctl, n)
    }
  }

  destroy(iid: string): boolean {
    const c = this.state.cards[iid]
    if (!c || c.zone !== 'battlefield') return false
    if (this.derived(iid).keywords.includes('indestructible')) {
      this.log(`${this.name(iid)} is indestructible`)
      return false
    }
    const n = this.name(iid)
    moveCard(this.state, this.cards, iid, 'graveyard')
    this.log(`${n} was destroyed`)
    return true
  }

  sacrifice(iid: string) {
    const c = this.state.cards[iid]
    if (!c || c.zone !== 'battlefield') return
    const n = this.name(iid)
    ;(this.state.events ??= []).push({ type: 'sacrificed', iid, controller: c.controller, lki: structuredClone(c) })
    moveCard(this.state, this.cards, iid, 'graveyard')
    this.log(`${this.pn(c.controller)} sacrificed ${n}`)
  }

  exile(iid: string, opts: { until?: string; faceDown?: boolean; returnTo?: 'hand' } = {}) {
    const c = this.state.cards[iid]
    if (!c) return
    const n = this.name(iid)
    moveCard(this.state, this.cards, iid, 'exile', { faceDown: opts.faceDown })
    const after = this.state.cards[iid]
    if (after && opts.until) after.exiledBy = opts.until
    if (after && opts.returnTo) after.memo = { ...(after.memo ?? {}), returnTo: opts.returnTo }
    this.log(`${n} was exiled${opts.until ? ` until ${this.name(opts.until)} leaves the battlefield` : ''}`)
  }

  bounce(iid: string) {
    const n = this.name(iid)
    const owner = this.state.cards[iid]?.owner
    moveCard(this.state, this.cards, iid, 'hand')
    if (owner !== undefined) this.log(`${n} returned to ${this.pn(owner)}'s hand`)
  }

  /** Mana into a player's pool (Milestone 8). */
  addMana(p: P, mana: Color[]) {
    if (!mana.length) return
    const pl = this.state.players[p]
    pl.pool = { ...(pl.pool ?? emptyPool()) }
    for (const c of mana) pl.pool[c] += 1
    this.log(`${this.pn(p)} added ${mana.map((c) => `{${c}}`).join('')}${this.self && this.state.cards[this.self] ? ` (${this.name(this.self)})` : ''}`)
  }

  /** The X paid when this spell was cast, if any. */
  xPaid(iid?: string): number | undefined {
    const v = this.state.cards[iid ?? this.self]?.memo?.x
    return typeof v === 'number' ? v : undefined
  }

  tap(iid: string) {
    const c = this.state.cards[iid]
    if (c?.zone === 'battlefield') c.tapped = true
  }

  untap(iid: string) {
    const c = this.state.cards[iid]
    if (c?.zone === 'battlefield') c.tapped = false
  }

  noUntap(iid: string) {
    const c = this.state.cards[iid]
    if (c?.zone === 'battlefield') c.noUntap = true
  }

  counters(iid: string, kind: string, n: number) {
    const c = this.state.cards[iid]
    if (!c || !n) return
    const v = Math.max(0, (c.counters[kind] ?? 0) + n)
    if (v) c.counters[kind] = v
    else delete c.counters[kind]
    this.log(`${this.name(iid)}: ${n > 0 ? '+' : ''}${n} ${kind} counter${Math.abs(n) === 1 ? '' : 's'}`)
  }

  private eot(iid: string) {
    const c = this.state.cards[iid]
    if (!c) return undefined
    c.eot ??= { power: 0, toughness: 0, keywords: [], setPT: null, types: [] }
    return c.eot
  }

  pump(iid: string, power: number, toughness: number, keywords: string[] = []) {
    const e = this.eot(iid)
    if (!e) return
    e.power += power
    e.toughness += toughness
    e.keywords.push(...keywords)
    const kw = keywords.length ? ` and ${keywords.map((k) => (k.startsWith('-') ? `loses ${k.slice(1)}` : k)).join(', ')}` : ''
    const pt = power || toughness ? ` ${power >= 0 ? '+' : ''}${power}/${toughness >= 0 ? '+' : ''}${toughness}` : ''
    this.log(`${this.name(iid)} gets${pt}${kw} until end of turn`)
  }

  setPT(iid: string, power: number, toughness: number) {
    const e = this.eot(iid)
    if (!e) return
    e.setPT = [power, toughness]
    this.log(`${this.name(iid)} becomes ${power}/${toughness} until end of turn`)
  }

  addTypes(iid: string, types: string[], untilEndOfTurn = false) {
    const c = this.state.cards[iid]
    if (!c) return
    if (untilEndOfTurn) {
      const e = this.eot(iid)
      e?.types?.push(...types)
    } else c.extraTypes = [...(c.extraTypes ?? []), ...types]
  }

  gainControl(iid: string, p: P) {
    const c = this.state.cards[iid]
    if (!c || c.zone !== 'battlefield' || c.controller === p) return
    removeFromZone(this.state, c)
    c.controller = p
    c.sinceTurn = this.state.turn
    this.state.players[p].zones.battlefield.push(iid)
    this.log(`${this.pn(p)} gained control of ${this.name(iid)}`)
  }

  attach(iid: string, to: string) {
    const c = this.state.cards[iid]
    if (!c || c.zone !== 'battlefield' || this.state.cards[to]?.zone !== 'battlefield') return
    c.attachedTo = to
    this.log(`${this.name(iid)} attached to ${this.name(to)}`)
  }

  token(p: P, spec: TokenSpec, n = 1, opts: { tapped?: boolean } = {}): string[] {
    const out: string[] = []
    for (let k = 0; k < n; k++) {
      const t = makeInstance(this.state, { owner: p, zone: 'battlefield', spec, isToken: true, tapped: !!opts.tapped }, this.cards)
      this.state.cards[t.iid] = t
      this.state.players[p].zones.battlefield.push(t.iid)
      ;(this.state.events ??= []).push({ type: 'enters', iid: t.iid, from: 'exile', controller: p })
      out.push(t.iid)
    }
    this.log(`${this.pn(p)} created ${n > 1 ? `${n} ${spec.name} tokens` : `a ${spec.name} token`}`)
    return out
  }

  treasure = (p: P, n = 1) => this.token(p, TREASURE, n)
  food = (p: P, n = 1) => this.token(p, FOOD, n)

  discard(p: P, n: number): string[] {
    const hand = this.state.players[p].zones.hand
    const chosen = this.choose(`Discard ${n === 1 ? 'a card' : `${n} cards`}`, hand, { min: Math.min(n, hand.length), max: n, decider: p, reveal: hand })
    for (const iid of chosen) moveCard(this.state, this.cards, iid, 'graveyard')
    if (chosen.length) this.log(`${this.pn(p)} discarded ${chosen.map((i) => this.name(i)).join(', ')}`)
    return chosen
  }

  counterSpell(iid: string) {
    const c = this.state.cards[iid]
    if (!c || c.zone !== 'stack') return
    const n = this.name(iid)
    moveCard(this.state, this.cards, iid, 'graveyard')
    this.log(`${n} was countered`)
  }

  extraTurn(p: P) {
    this.state.extraTurns.push(p)
    this.log(`${this.pn(p)} will take an extra turn`)
  }

  bumpTurnFlag(key: string): number {
    this.state.turnFlags ??= {}
    this.state.turnFlags[key] = (this.state.turnFlags[key] ?? 0) + 1
    return this.state.turnFlags[key]
  }

  memo(iid: string, key: string, value?: string | number | boolean) {
    const c = this.state.cards[iid]
    if (!c) return undefined
    if (value !== undefined) c.memo = { ...(c.memo ?? {}), [key]: value }
    return c.memo?.[key]
  }

  note(iid: string, text: string) {
    const c = this.state.cards[iid]
    if (c) c.note = text
  }

  delay(when: 'nextEndStep' | 'yourNextEndStep' | 'endOfYourNextTurn' | 'yourNextUpkeep' | 'nextUpkeep' | 'yourNextMain1', ability: string, data: Record<string, unknown> = {}) {
    const src = this.state.cards[this.self]
    const num = src?.num ?? (src?.spec ? `token:${src.spec.name}` : '')
    ;(this.state.delayed ??= []).push({ when, turnSet: this.state.turn, run: { num, ability, source: this.self, controller: this.me, data } })
  }

  // ----- Milestone 6 -----
  becomeCopy(iid: string, of: string, except: { types?: string[]; keywords?: string[] } = {}) {
    const c = this.state.cards[iid]
    const src = this.state.cards[of]
    if (!c || !src) return
    const before = this.name(iid)
    c.copyOf ??= { num: c.num, spec: c.spec, basic: c.basic }
    c.num = src.num
    c.spec = src.spec
    c.basic = src.basic
    if (except.types?.length) c.extraTypes = [...(c.extraTypes ?? []), ...except.types]
    if (except.keywords?.length) c.extraKeywords = [...(c.extraKeywords ?? []), ...except.keywords]
    this.log(`${before} became a copy of ${this.name(of)}`)
  }

  tokenCopy(p: P, of: string, opts: { types?: string[]; keywords?: string[]; tapped?: boolean } = {}): string {
    const src = this.state.cards[of]
    const t = makeInstance(this.state, { owner: p, zone: 'battlefield', num: src?.num, spec: src?.spec, basic: src?.basic, isToken: true, tapped: !!opts.tapped }, this.cards)
    if (opts.types?.length) t.extraTypes = [...opts.types]
    if (opts.keywords?.length) t.extraKeywords = [...opts.keywords]
    this.state.cards[t.iid] = t
    this.state.players[p].zones.battlefield.push(t.iid)
    ;(this.state.events ??= []).push({ type: 'enters', iid: t.iid, from: 'exile', controller: p })
    this.log(`${this.pn(p)} created a token copy of ${src ? instanceName(src, this.cards) : 'a card'}`)
    return t.iid
  }

  copySpell(iid: string, p: P = this.me): string | null {
    const src = this.state.cards[iid]
    if (!src || src.zone !== 'stack') return null
    const t = makeInstance(this.state, { owner: p, zone: 'stack', num: src.num, spec: src.spec, isToken: true }, this.cards)
    t.targets = src.targets ? [...src.targets] : undefined
    t.memo = src.memo ? { ...src.memo, copy: true } : { copy: true }
    this.state.cards[t.iid] = t
    this.state.players[p].zones.stack.push(t.iid)
    this.log(`${this.pn(p)} copied ${this.name(iid)}`)
    return t.iid
  }

  emblem(p: P) {
    const src = this.state.cards[this.self]
    const num = src?.num
    const em = num ? SCRIPTS.get(num)?.emblem : undefined
    if (!num || !em) return
    const id = `${num}-${(this.state.emblems ?? []).length + 1}`
    this.state.emblems = [...(this.state.emblems ?? []), { id, owner: p, num, text: em.text }]
    this.log(`${this.pn(p)} got an emblem: ${em.text}`)
  }

  grant(iid: string, keywords: string[]) {
    const c = this.state.cards[iid]
    if (!c || c.zone !== 'battlefield') return
    c.extraKeywords = [...(c.extraKeywords ?? []), ...keywords]
    this.log(`${this.name(iid)} gains ${keywords.join(', ')}`)
  }

  reveal(iids: string[], who = this.pn(this.me)) {
    if (iids.length) this.log(`${who} revealed ${iids.map((i) => this.name(i)).join(', ')}`)
  }

  returnCard(iid: string, to: 'hand' | 'battlefield', opts: { controller?: P; tapped?: boolean } = {}) {
    const c = this.state.cards[iid]
    if (!c) return
    const n = this.name(iid)
    const from = c.zone
    this.move(iid, to, opts)
    this.log(`${n} returned from the ${from} to ${to === 'hand' ? `${this.pn(c.owner)}'s hand` : 'the battlefield'}`)
  }

  fight(a: string, b: string) {
    const pa = this.derived(a).power
    const pb = this.derived(b).power
    this.log(`${this.name(a)} fights ${this.name(b)}`)
    this.damage(b, pa, a)
    this.damage(a, pb, b)
  }

  look(prompt: string, iids: string[], decider: P = this.me) {
    if (!iids.length) return
    this.answer<string[]>({ kind: 'cards', prompt, decider, options: iids, min: 0, max: 0, reveal: iids })
  }

  conjurePowerNine(p: P) {
    for (const card of Object.values(this.cards).filter((c) => c.power)) {
      const c = makeInstance(this.state, { owner: p, zone: 'library', num: card.num }, this.cards)
      this.state.cards[c.iid] = c
      this.state.players[p].zones.library.push(c.iid)
    }
    shuffleLibrary(this.state, p)
    this.log(`${this.pn(p)} shuffled the Power Nine into their library`)
  }

  random(list: string[], n: number): string[] {
    const rng = createRng(this.state.rngState)
    const pool = [...list]
    const out: string[] = []
    while (out.length < n && pool.length) out.push(pool.splice(rng.int(pool.length), 1)[0]!)
    this.state.rngState = rng.state()
    return out
  }

  win(p: P) {
    if (this.state.solo) return
    this.state.winner = p
    this.state.stage = 'over'
    this.log(`${this.pn(p)} wins the game`)
  }

  setTurnFlag(key: string, value = 1) {
    ;(this.state.turnFlags ??= {})[key] = value
  }
}

export type { CardInstance }
