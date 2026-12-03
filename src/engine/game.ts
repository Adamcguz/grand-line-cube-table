// The play table: a tabletop simulator, not a rules engine. Players move cards and track state;
// the reducer keeps every card in exactly one zone, logs every action, and decides who holds the
// computer. Pure: no React, DOM, storage or Math.random (the seeded RNG state lives in GameState).

import { type Color, type Cost, type Pool, emptyPool, poolSize } from './mana'
import type { GameAction } from './actions'
import { type Card, type ColorLetter, COLORS, isLand } from './cards'
import { BASIC_NAMES, type BasicCounts, isPermanent } from './deck'
import { createRng, shuffle } from './rng'

export type P = 0 | 1
export const other = (p: P): P => (p === 0 ? 1 : 0)

export type Zone = 'library' | 'hand' | 'battlefield' | 'graveyard' | 'exile' | 'stack' | 'companion' | 'sideboard'
export const ZONES: Zone[] = ['library', 'hand', 'battlefield', 'graveyard', 'exile', 'stack', 'companion', 'sideboard']
const PUBLIC_ZONES: Zone[] = ['battlefield', 'graveyard', 'exile', 'stack', 'companion']

export const PHASES = ['untap', 'upkeep', 'draw', 'main1', 'combat', 'main2', 'end'] as const
export type Phase = (typeof PHASES)[number]
export const PHASE_LABEL: Record<Phase, string> = {
  untap: 'Untap',
  upkeep: 'Upkeep',
  draw: 'Draw',
  main1: 'Main 1',
  combat: 'Combat',
  main2: 'Main 2',
  end: 'End',
}

export interface TokenSpec {
  name: string
  type: string
  pt: string
  text: string
  color?: string
}

/** Battlefield rows: lands (left), creatures and the rest (front), noncreature artifacts (right). */
export type Row = 'lands' | 'main' | 'artifacts'

export interface CardInstance {
  iid: string
  /** A cube card (also set on copies of cube cards). */
  num?: string
  /** A basic land (they aren't in cards.json). */
  basic?: ColorLetter
  /** A custom or preset token. */
  spec?: TokenSpec
  isToken: boolean
  owner: P
  controller: P
  zone: Zone
  row: Row
  tapped: boolean
  counters: Record<string, number>
  attachedTo: string | null
  faceDown: boolean
  /** "Doesn't untap during your next untap step." Consumed when skipped. */
  noUntap: boolean
  /** Exiled with "you may play it this turn" (Captain's Spoils). Cleared at end of turn. */
  playableThisTurn: boolean
  note: string
  upkeepReminder: string
  // ----- Card scripts (Milestone 5). All optional so older saves still load. -----
  /** Damage marked this turn. */
  damage?: number
  /** Dealt damage by a deathtouch source this turn. */
  deathtouched?: boolean
  /** Until-end-of-turn changes: pumps, granted keywords, "becomes 6/6", added types. */
  eot?: { power: number; toughness: number; keywords: string[]; setPT?: [number, number] | null; types?: string[] }
  /** Permanent type additions ("It's a Zombie in addition to its other types"). */
  extraTypes?: string[]
  /** Exiled until this permanent leaves (Impel Down Jailer). */
  exiledBy?: string
  /** Where a spell was cast from (flashback, Kureha). */
  castFrom?: Zone
  /** Targets chosen when the spell was cast. */
  targets?: string[]
  /** Per-card script memory (chosen color, Impending, "first time each turn"…). */
  memo?: Record<string, string | number | boolean>
  // ----- Milestone 6 -----
  /** This permanent is a copy of another card; what it was before (restored when it leaves play). */
  copyOf?: { num?: string; spec?: TokenSpec; basic?: ColorLetter }
  /** Keywords gained for as long as it stays on the battlefield ("except it has haste"). */
  extraKeywords?: string[]
  // ----- Milestone 7 -----
  /** The turn it came under its controller's control (summoning sickness). */
  sinceTurn?: number
  /** Order on the stack (higher = later = resolves first). */
  stackSeq?: number
}

/** An emblem: a player's lasting effect from a planeswalker (its script's `emblem`). */
export interface Emblem {
  id: string
  owner: P
  /** The planeswalker card whose script defines the emblem. */
  num: string
  text: string
}

export interface DeckList {
  main: string[]
  side: string[]
  companion: string | null
  basics: BasicCounts
}

export interface PlayerState {
  name: string
  life: number
  zones: Record<Zone, string[]>
  mulligans: number
  kept: boolean
  /** Floating mana (Milestone 8). Empties when the phase changes. */
  pool?: Pool
}

export type Stage = 'choosePlayDraw' | 'mulligan' | 'playing' | 'over'

export type PrivateView =
  | { kind: 'topLook'; viewer: P; owner: P; iids: string[] }
  | { kind: 'hand'; viewer: P; owner: P; /** The viewer may act on one card (Morgans, Big News). */ act?: boolean }

/** Something that happened, for triggered abilities. */
export type GameEvent =
  | { type: 'enters'; iid: string; from: Zone; controller: P }
  | { type: 'leaves'; iid: string; to: Zone; lki: CardInstance; /** Cards that were attached to it. */ attached: string[] }
  | { type: 'cast'; iid: string; from: Zone; controller: P }
  | { type: 'attacks'; iid: string; controller: P; target: 'player' | string }
  | { type: 'combatDamage'; iid: string; controller: P; target: 'player' | string; player?: P; amount: number }
  | { type: 'phase'; phase: Phase; active: P }
  | { type: 'draw'; player: P; firstInDrawStep: boolean }
  | { type: 'lifeLoss'; player: P; amount: number }
  | { type: 'lifeGain'; player: P; amount: number }
  /** A card is about to be put into a graveyard from anywhere (replacement effects can redirect it). */
  | { type: 'toGraveyard'; iid: string; from: Zone }
  | { type: 'blocks'; iid: string; blocking: string; controller: P }
  /** A permanent was sacrificed (by a card script). */
  | { type: 'sacrificed'; iid: string; controller: P; lki: CardInstance }
  /** A permanent was dealt damage (by a card script or combat). */
  | { type: 'damaged'; iid: string; amount: number; source: string; combat: boolean }
  /** A player had to draw from an empty library. */
  | { type: 'drawEmpty'; player: P }
  /** A permanent became the target of a scripted spell or ability. */
  | { type: 'targeted'; iid: string; by: string; controller: P }

/** A question a script is waiting on. */
export type Ask =
  | { kind: 'target'; prompt: string; decider: P; options: string[]; optional?: boolean }
  | { kind: 'cards'; prompt: string; decider: P; options: string[]; min: number; max: number; reveal: string[] }
  | { kind: 'mode'; prompt: string; decider: P; labels: string[] }
  | { kind: 'yesNo'; prompt: string; decider: P }
  /** Pick a colour of mana (Milestone 8). */
  | { kind: 'color'; prompt: string; decider: P; options: Color[] }
  | { kind: 'number'; prompt: string; decider: P; min: number; max: number }
  | { kind: 'divide'; prompt: string; decider: P; amount: number; targets: string[] }
  | { kind: 'piles'; prompt: string; decider: P; options: string[]; reveal: string[] }
  | { kind: 'arrange'; prompt: string; decider: P; options: string[]; dests: ('top' | 'bottom' | 'graveyard' | 'hand')[]; reveal: string[] }

/** A script run: an ability of a card, with the answers given so far. */
export interface AbilityRun {
  /** Card number of the script and the ability's id. */
  num: string
  ability: string
  source: string
  controller: P
  event?: GameEvent
  data?: Record<string, unknown>
  /** "Cast with targets" run: store the answers as the spell's targets. */
  castTargets?: boolean
}

export interface Pending extends AbilityRun {
  answers: unknown[]
  ask: Ask
  /** The state when this run began; answers are replayed against it. */
  base: GameState
  /** Who held the computer before the decision moved it. */
  returnTo: P
  label: string
}

/** "At the beginning of the next end step…" */
export interface Delayed {
  when: 'nextEndStep' | 'yourNextEndStep' | 'endOfYourNextTurn' | 'yourNextUpkeep' | 'nextUpkeep' | 'yourNextMain1'
  turnSet: number
  run: AbilityRun
}

export interface Combat {
  attacks: { iid: string; target: 'player' | string }[]
  blocks: { iid: string; blocking: string }[]
}

export interface GameState {
  id: string
  /** Practice: one player, no opponent and no pass screens. */
  solo: boolean
  freeMulligan: boolean
  players: [PlayerState, PlayerState]
  cards: Record<string, CardInstance>
  nextIid: number
  stage: Stage
  /** Who chooses play or draw (the loser of the last game). */
  chooser: P
  starter: P
  turn: number
  active: P
  phase: Phase
  extraTurns: P[]
  /** Who holds the computer. Only their hidden cards may render face up. */
  holder: P
  screen: 'pass' | 'table'
  passReason: string
  /**
   * A response window: the computer is with the other player so they may respond.
   * `reason` 'spell': a spell was cast (Pass resolves the top of the stack); 'ask': "Ask for a response".
   * `returnTo`: who gets the computer back when the stack is empty.
   */
  response: { asker: P; reason?: 'spell' | 'ask'; returnTo?: P } | null
  privateView: PrivateView | null
  /** Who gets the computer back when a private view closes. */
  returnTo: P | null
  tableView: boolean
  /** Uranus: `controller` controls `controlled`'s next turn. */
  controlNextTurn: { controller: P; controlled: P; active: boolean } | null
  combat: Combat
  lastRoll: string | null
  winner: P | null
  rngState: number
  log: { turn: number; text: string }[]
  // ----- Card scripts (Milestone 5). Optional so older saves still load. -----
  events?: GameEvent[]
  /** Triggered abilities waiting to run, in order. */
  queue?: AbilityRun[]
  /** A script waiting for someone's answer. */
  pending?: Pending | null
  delayed?: Delayed[]
  /** Per-turn memory ("a creature you controlled died this turn", once-per-turn abilities). */
  turnFlags?: Record<string, number>
  /** Recent auto-resolved triggers, for the trigger feed. */
  feed?: string[]
  // ----- Milestone 6 -----
  emblems?: Emblem[]
  // ----- Milestone 7 -----
  /** Combat steps: the defender declares blockers, then the attacker deals damage. */
  combatStep?: 'blocks' | 'damage' | 'done' | null
  /** Hand the computer over automatically for responses and blocks (on unless false). */
  autoHandoffs?: boolean
  /** Spells and abilities must be paid from floating mana (Milestone 8). Default on. */
  enforceMana?: boolean
  /** Counter for `stackSeq`. */
  stackCounter?: number
  /** After the current action settles, open a response window for this caster's spell. */
  windowFor?: P | null
  /** After the current action settles, continue the stack (resolve chain) and then return here. */
  chainReturn?: P | null
  /** A permanent spell cast by a drag or double-click resolves once it settles, if nobody gets a window (Milestone 8). */
  quickResolve?: string | null
  /** Delve and convoke: the spell is paid once the cards or creatures are chosen; short of mana, the cast is undone. */
  payLater?: { player: P; iid: string; cost: Cost; x: number; autoTap: boolean; what: string; revert: GameState } | null
}

export type CardIndex = Record<string, Card>

const emptyZones = (): Record<Zone, string[]> =>
  Object.fromEntries(ZONES.map((z) => [z, []])) as unknown as Record<Zone, string[]>

// ---------- Card helpers ----------

export function instanceName(c: CardInstance, cards: CardIndex): string {
  if (c.spec) return c.spec.name
  if (c.basic) return BASIC_NAMES[c.basic]
  return (c.num && cards[c.num]?.name) || 'a card'
}

export function instanceType(c: CardInstance, cards: CardIndex): string {
  if (c.spec) return c.spec.type
  if (c.basic) return `Basic Land — ${BASIC_NAMES[c.basic]}`
  return (c.num && cards[c.num]?.type) || ''
}

function defaultRow(c: CardInstance, cards: CardIndex): Row {
  if (c.basic) return 'lands'
  const type = instanceType(c, cards)
  if (isLand({ type })) return 'lands'
  const text = c.spec?.text ?? (c.num ? cards[c.num]?.text : '') ?? ''
  void text
  // Noncreature artifacts (mana rocks, Vehicles, Equipment, Treasure) sit on the right.
  if (/\bArtifact\b/.test(type) && !/\bCreature\b/.test(type)) return 'artifacts'
  return 'main'
}

/** Brings a game saved by an older version up to date (in place): noncreature artifacts move to their own row. */
export function upgradeGame(g: GameState, cards: CardIndex): void {
  for (const c of Object.values(g.cards)) if (c.zone === 'battlefield' && c.row === 'lands' && !c.basic && !isLand({ type: instanceType(c, cards) })) c.row = defaultRow(c, cards)
}

/** The player whose zone array holds this card: the controller on the battlefield, otherwise the owner. */
export function zoneHolder(c: CardInstance): P {
  return c.zone === 'battlefield' ? c.controller : c.owner
}

export function isPublic(c: CardInstance): boolean {
  return PUBLIC_ZONES.includes(c.zone) && !c.faceDown
}

/**
 * The single visibility rule the view uses. `viewer` is who holds the computer.
 * Hidden cards render as card backs.
 */
export function visibleTo(state: GameState, viewer: P, iid: string): boolean {
  const c = state.cards[iid]
  if (!c) return false
  if (PUBLIC_ZONES.includes(c.zone)) return !c.faceDown || viewer === c.owner || viewer === c.controller
  const ask = state.pending?.ask
  if (ask && 'reveal' in ask && ask.decider === viewer && state.screen === 'table' && ask.reveal.includes(iid)) return true
  if (c.zone === 'hand') {
    if (state.screen === 'pass') return false
    const pv = state.privateView
    if (pv?.kind === 'hand' && pv.viewer === viewer && pv.owner === c.owner) return true
    if (state.tableView) return false
    const cnt = state.controlNextTurn
    if (cnt?.active && cnt.controller === viewer && cnt.controlled === c.owner) return true
    return viewer === c.owner
  }
  if (c.zone === 'library') {
    const pv = state.privateView
    return state.screen === 'table' && pv?.kind === 'topLook' && pv.viewer === viewer && pv.iids.includes(iid)
  }
  if (c.zone === 'sideboard') return viewer === c.owner && state.screen === 'table' && !state.tableView
  return false
}

// ---------- Creation ----------

function makeInstance(state: GameState, base: Partial<CardInstance> & { owner: P; zone: Zone }, cards: CardIndex): CardInstance {
  const c: CardInstance = {
    iid: `c${state.nextIid++}`,
    isToken: false,
    controller: base.owner,
    row: 'main',
    tapped: false,
    counters: {},
    attachedTo: null,
    faceDown: false,
    noUntap: false,
    playableThisTurn: false,
    note: '',
    upkeepReminder: '',
    sinceTurn: state.turn,
    ...base,
  }
  c.row = base.row ?? defaultRow(c, cards)
  if (c.zone === 'stack') c.stackSeq = state.stackCounter = (state.stackCounter ?? 0) + 1
  return c
}

export interface GameSetup {
  id: string
  seed: number
  names: [string, string]
  decks: [DeckList, DeckList | null]
  chooser: P
  freeMulligan: boolean
}

export function createGame(setup: GameSetup, cards: CardIndex): GameState {
  const solo = setup.decks[1] === null
  const state: GameState = {
    id: setup.id,
    solo,
    freeMulligan: setup.freeMulligan,
    players: [0, 1].map((p) => ({
      name: setup.names[p] ?? `Player ${p + 1}`,
      life: 20,
      zones: emptyZones(),
      mulligans: 0,
      kept: false,
    })) as [PlayerState, PlayerState],
    cards: {},
    nextIid: 1,
    stage: 'choosePlayDraw',
    chooser: solo ? 0 : setup.chooser,
    starter: 0,
    turn: 0,
    active: 0,
    phase: 'main1',
    extraTurns: [],
    holder: solo ? 0 : setup.chooser,
    screen: solo ? 'table' : 'pass',
    passReason: 'Choose play or draw',
    response: null,
    privateView: null,
    returnTo: null,
    tableView: false,
    controlNextTurn: null,
    combat: { attacks: [], blocks: [] },
    lastRoll: null,
    winner: null,
    rngState: setup.seed >>> 0,
    log: [],
  }
  const rng = createRng(state.rngState)
  ;([0, 1] as P[]).forEach((p) => {
    const deck = setup.decks[p]
    if (!deck) return
    const add = (base: Partial<CardInstance>, zone: Zone) => {
      const c = makeInstance(state, { ...base, owner: p, zone }, cards)
      state.cards[c.iid] = c
      state.players[p].zones[zone].push(c.iid)
    }
    for (const num of deck.main) add({ num }, 'library')
    for (const col of COLORS) for (let i = 0; i < deck.basics[col]; i++) add({ basic: col }, 'library')
    if (deck.companion) add({ num: deck.companion }, 'companion')
    for (const num of deck.side) add({ num }, 'sideboard')
    state.players[p].zones.library = shuffle(state.players[p].zones.library, rng)
  })
  state.rngState = rng.state()
  const who = state.players[state.chooser].name
  state.log.push({ turn: 0, text: solo ? `Practice game for ${who}` : `New game: ${state.players[0].name} vs ${state.players[1].name}. ${who} chooses play or draw.` })
  return state
}

// ---------- Internal mutable helpers (each reducer call works on a deep copy) ----------

type Draft = GameState

function clone(state: GameState): Draft {
  return structuredClone(state)
}

function log(s: Draft, text: string) {
  s.log.push({ turn: s.turn, text })
}

function pname(s: Draft, p: P) {
  return s.players[p].name
}

/** Everything on the stack, oldest first (the last one resolves first). */
export function stackOrder(s: GameState): string[] {
  return [...s.players[0].zones.stack, ...s.players[1].zones.stack].sort((a, b) => (s.cards[a]?.stackSeq ?? 0) - (s.cards[b]?.stackSeq ?? 0))
}

/** Who holds the computer during the current turn (Uranus: the controlling player). */
export function turnHolder(s: GameState): P {
  const cnt = s.controlNextTurn
  return cnt?.active && cnt.controlled === s.active ? cnt.controller : s.active
}

/** Automatic hand-offs for responses and blocks are on (never in Practice). */
export const handoffsOn = (s: GameState) => !s.solo && s.autoHandoffs !== false
export const manaEnforced = (s: GameState) => s.enforceMana !== false

function setHolder(s: Draft, p: P, reason: string) {
  if (s.solo) {
    s.holder = 0
    s.screen = 'table'
    return
  }
  if (s.holder !== p) {
    s.holder = p
    s.screen = 'pass'
    s.passReason = reason
  }
}

function removeFromZone(s: Draft, c: CardInstance) {
  const arr = s.players[zoneHolder(c)].zones[c.zone]
  const i = arr.indexOf(c.iid)
  if (i >= 0) arr.splice(i, 1)
}

export type Position = 'top' | 'bottom' | number

/** Move a card. Returns a log phrase for the card ("Roger's Treasure" or "a card"). */
function moveCard(
  s: Draft,
  cards: CardIndex,
  iid: string,
  to: Zone,
  opts: { position?: Position; faceDown?: boolean; row?: Row; controller?: P } = {},
): string {
  const c = s.cards[iid]
  if (!c) return 'a card'
  const wasPublic = isPublic(c)
  const from = c.zone
  const lki = from === 'battlefield' && to !== 'battlefield' ? structuredClone(c) : null
  const attached: string[] = []
  removeFromZone(s, c)

  if (from === 'battlefield' && to !== 'battlefield') {
    // Leaving play: lose all table state, attachments drop off, control returns to the owner.
    for (const other of Object.values(s.cards)) {
      if (other.attachedTo === iid) {
        attached.push(other.iid)
        other.attachedTo = null
        log(s, `${instanceName(other, cards)} fell off ${instanceName(c, cards)}`)
      }
    }
    c.tapped = false
    c.counters = {}
    c.attachedTo = null
    c.noUntap = false
    c.controller = c.owner
    c.damage = 0
    c.deathtouched = false
    c.eot = undefined
    c.extraTypes = undefined
    c.extraKeywords = undefined
    c.memo = undefined
    // A copy stops being a copy when it leaves play.
    if (c.copyOf) {
      c.num = c.copyOf.num
      c.spec = c.copyOf.spec
      c.basic = c.copyOf.basic
      c.copyOf = undefined
    }
    s.combat.attacks = s.combat.attacks.filter((a) => a.iid !== iid && a.target !== iid)
    s.combat.blocks = s.combat.blocks.filter((b) => b.iid !== iid && b.blocking !== iid)
  }
  if (from !== to) c.playableThisTurn = false
  c.zone = to
  c.faceDown = !!opts.faceDown
  if (to === 'battlefield') {
    if (opts.controller !== undefined && opts.controller !== c.controller) c.sinceTurn = s.turn
    if (opts.controller !== undefined) c.controller = opts.controller
    if (from !== 'battlefield') c.sinceTurn = s.turn
    c.row = opts.row ?? (from === 'battlefield' ? c.row : defaultRow(c, cards))
  }
  // A permanent spell's targets stay with it on the battlefield (an Aura's enchanted card).
  if (from === 'stack' && to === 'battlefield' && c.targets?.length) c.memo = { ...(c.memo ?? {}), targets: c.targets.join(',') }
  if (to !== 'stack') c.targets = undefined
  if (from === 'stack' && to !== 'stack' && to !== 'battlefield') c.castFrom = undefined
  s.events ??= []
  if (lki) s.events.push({ type: 'leaves', iid, to, lki, attached })
  if (to === 'battlefield' && from !== 'battlefield') s.events.push({ type: 'enters', iid, from, controller: c.controller })
  if (to === 'graveyard' && from !== 'graveyard') s.events.push({ type: 'toGraveyard', iid, from })
  if (to === 'stack' && from !== 'stack') {
    c.stackSeq = s.stackCounter = (s.stackCounter ?? 0) + 1
    c.castFrom = from
    s.events.push({ type: 'cast', iid, from, controller: c.controller })
  }
  const name = wasPublic || isPublic(c) ? instanceName(c, cards) : 'a card'

  // Tokens cease to exist outside the battlefield (they still pass through the stack as copies).
  if (c.isToken && to !== 'battlefield' && to !== 'stack') {
    delete s.cards[iid]
    return name
  }
  const arr = s.players[zoneHolder(c)].zones[to]
  const pos = opts.position ?? (to === 'library' ? 'top' : 'bottom')
  if (pos === 'top') {
    if (to === 'library') arr.unshift(iid)
    else arr.push(iid)
  } else if (pos === 'bottom') {
    if (to === 'library') arr.push(iid)
    else arr.push(iid)
  } else {
    arr.splice(Math.max(0, Math.min(arr.length, pos - 1)), 0, iid)
  }
  return name
}

function drawCards(s: Draft, cards: CardIndex, p: P, n: number, firstInDrawStep = false): number {
  let drawn = 0
  for (let i = 0; i < n; i++) {
    const top = s.players[p].zones.library[0]
    if (!top) {
      log(s, `${pname(s, p)} tried to draw from an empty library`)
      ;(s.events ??= []).push({ type: 'drawEmpty', player: p })
      break
    }
    moveCard(s, cards, top, 'hand')
    ;(s.events ??= []).push({ type: 'draw', player: p, firstInDrawStep: firstInDrawStep && i === 0 })
    drawn++
  }
  return drawn
}

function shuffleLibrary(s: Draft, p: P) {
  const rng = createRng(s.rngState)
  s.players[p].zones.library = shuffle(s.players[p].zones.library, rng)
  s.rngState = rng.state()
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

function untapStep(s: Draft, cards: CardIndex) {
  const p = s.active
  const skipped: string[] = []
  for (const iid of s.players[p].zones.battlefield) {
    const c = s.cards[iid]
    if (!c) continue
    if (c.noUntap) {
      if (c.tapped) skipped.push(instanceName(c, cards))
      c.noUntap = false
      continue
    }
    // "Doesn't untap for as long as Denjiro remains on the battlefield" (card scripts).
    const lock = typeof c.memo?.lockedBy === 'string' ? s.cards[c.memo.lockedBy] : undefined
    if (lock?.zone === 'battlefield' && (c.memo?.lockedController === undefined || lock.controller === c.memo.lockedController)) {
      if (c.tapped) skipped.push(instanceName(c, cards))
      continue
    }
    c.tapped = false
  }
  log(s, `${pname(s, p)} untapped${skipped.length ? ` (${skipped.join(', ')} stayed tapped)` : ''}`)
}

function emptyPools(s: Draft) {
  for (const pl of s.players) if (pl.pool && poolSize(pl.pool)) pl.pool = emptyPool()
}

function enterPhase(s: Draft, cards: CardIndex, phase: Phase) {
  if (s.phase !== phase) emptyPools(s)
  s.phase = phase
  ;(s.events ??= []).push({ type: 'phase', phase, active: s.active })
  if (phase === 'untap') untapStep(s, cards)
  if (phase === 'upkeep') {
    for (const iid of s.players[s.active].zones.battlefield) {
      const c = s.cards[iid]
      if (c?.upkeepReminder) log(s, `Upkeep reminder — ${instanceName(c, cards)}: ${c.upkeepReminder}`)
    }
  }
  if (phase === 'draw') {
    if (s.turn === 1 && s.active === s.starter) log(s, `${pname(s, s.active)} skips the first draw (on the play)`)
    else if (drawCards(s, cards, s.active, 1, true)) log(s, `${pname(s, s.active)} drew a card`)
  }
  if (phase !== 'combat' && phase !== 'main2' && phase !== 'end') s.combat = { attacks: [], blocks: [] }
  s.combatStep = null
}

function startTurn(s: Draft, cards: CardIndex, p: P) {
  s.turn++
  s.active = p
  s.combat = { attacks: [], blocks: [] }
  const cnt = s.controlNextTurn
  let holder: P = p
  if (cnt && !cnt.active && cnt.controlled === p) {
    cnt.active = true
    holder = cnt.controller
    log(s, `Turn ${s.turn}: ${pname(s, cnt.controller)} controls ${pname(s, p)}'s turn`)
  } else {
    log(s, `Turn ${s.turn}: ${pname(s, p)}`)
  }
  setHolder(s, holder, `${pname(s, p)}'s turn`)
  enterPhase(s, cards, 'untap')
}

function endTurn(s: Draft, cards: CardIndex) {
  // Cleanup: damage wears off and "until end of turn" effects end.
  for (const c of Object.values(s.cards)) {
    c.playableThisTurn = false
    if (c.damage) c.damage = 0
    if (c.deathtouched) c.deathtouched = false
    if (c.eot) c.eot = undefined
  }
  s.turnFlags = {}
  if (s.controlNextTurn?.active) s.controlNextTurn = null
  s.response = null
  const next = s.extraTurns.length ? (s.extraTurns.shift() as P) : s.solo ? 0 : other(s.active)
  startTurn(s, cards, next)
}

function startPlaying(s: Draft, cards: CardIndex) {
  s.stage = 'playing'
  s.turn = 0
  s.extraTurns = []
  s.turn = 1
  s.active = s.starter
  s.phase = 'main1'
  log(s, `Turn 1: ${pname(s, s.starter)}`)
  setHolder(s, s.starter, `${pname(s, s.starter)} starts`)
  if (s.holder === s.starter && !s.solo) {
    s.screen = 'pass'
    s.passReason = `${pname(s, s.starter)} starts`
  }
  void cards
}

function requiredBottom(s: Draft, p: P): number {
  return Math.max(0, s.players[p].mulligans - (s.freeMulligan ? 1 : 0))
}

export function bottomCount(state: GameState, p: P): number {
  return requiredBottom(state, p)
}

// ---------- The reducer ----------

/** Who may dispatch game actions: the holder, on the table screen. Enforced by the UI, checked here too. */
export function gameReducer(state: GameState, action: GameAction, cards: CardIndex): GameState {
  if (state.stage === 'over' && action.type !== 'game/ready') return state
  if (action.type === 'game/ready') {
    if (state.screen !== 'pass') return state
    const s = clone(state)
    s.screen = 'table'
    return s
  }
  if (state.screen === 'pass') return state
  const s = clone(state)
  s.events = []
  const me = s.holder
  const name = (iid: string) => {
    const c = s.cards[iid]
    return c ? (isPublic(c) ? instanceName(c, cards) : 'a card') : 'a card'
  }

  switch (action.type) {
    // ----- setup -----
    case 'game/choosePlayDraw': {
      if (s.stage !== 'choosePlayDraw') return state
      s.starter = action.play ? s.chooser : other(s.chooser)
      log(s, `${pname(s, s.chooser)} chose to ${action.play ? 'play' : 'draw'}`)
      s.stage = 'mulligan'
      for (const p of s.solo ? ([0] as P[]) : ([0, 1] as P[])) drawCards(s, cards, p, 7)
      setHolder(s, s.starter, `${pname(s, s.starter)}'s opening hand`)
      return s
    }
    case 'game/mulligan': {
      if (s.stage !== 'mulligan' || s.players[me].kept) return state
      for (const iid of [...s.players[me].zones.hand]) moveCard(s, cards, iid, 'library')
      shuffleLibrary(s, me)
      drawCards(s, cards, me, 7)
      s.players[me].mulligans++
      const n = requiredBottom(s, me)
      log(s, `${pname(s, me)} mulliganed (${n ? `will put ${plural(n, 'card')} on the bottom` : 'free'})`)
      return s
    }
    case 'game/keep': {
      if (s.stage !== 'mulligan' || s.players[me].kept) return state
      const need = requiredBottom(s, me)
      const hand = s.players[me].zones.hand
      if (action.bottom.length !== need || !action.bottom.every((i) => hand.includes(i))) return state
      for (const iid of action.bottom) moveCard(s, cards, iid, 'library', { position: 'bottom' })
      s.players[me].kept = true
      log(s, `${pname(s, me)} kept ${plural(hand.length, 'card')}`)
      const waiting = s.solo ? undefined : ([0, 1] as P[]).find((p) => !s.players[p].kept)
      if (waiting !== undefined) setHolder(s, waiting, `${pname(s, waiting)}'s opening hand`)
      else startPlaying(s, cards)
      return s
    }

    // ----- hand-off -----
    case 'game/pass': {
      if (s.solo) return state
      setHolder(s, other(me), `${pname(s, me)} passed the computer`)
      log(s, `${pname(s, me)} passed the computer to ${pname(s, other(me))}`)
      return s
    }
    case 'game/askResponse': {
      if (s.solo || s.response) return state
      s.response = { asker: me }
      log(s, `${pname(s, me)} asked ${pname(s, other(me))} for a response`)
      setHolder(s, other(me), `Response window — ${pname(s, me)} is waiting`)
      return s
    }
    case 'game/responseDone': {
      if (!s.response) return state
      const asker = s.response.asker
      s.response = null
      log(s, `${pname(s, me)} is done responding`)
      setHolder(s, asker, `Back to ${pname(s, asker)}`)
      return s
    }
    case 'game/toggleEnforceMana': {
      s.enforceMana = s.enforceMana === false
      log(s, s.enforceMana ? 'Mana costs are enforced' : 'Mana costs are not enforced')
      return s
    }
    case 'game/addMana': {
      const pl = s.players[action.player]
      pl.pool = { ...(pl.pool ?? emptyPool()) }
      for (const c of action.mana) pl.pool[c] += 1
      log(s, `${pl.name} added ${action.mana.map((c) => `{${c}}`).join('')}${action.source ? ` (${instanceName(s.cards[action.source]!, cards)})` : ''}`)
      return s
    }
    case 'game/adjustPool': {
      const pl = s.players[action.player]
      pl.pool = { ...(pl.pool ?? emptyPool()) }
      if (pl.pool[action.color] + action.by < 0) return state
      pl.pool[action.color] += action.by
      log(s, `${pl.name} ${action.by > 0 ? 'added' : 'removed'} {${action.color}} ${action.by > 0 ? 'to' : 'from'} their mana pool by hand`)
      return s
    }
    case 'game/clearPool': {
      const pl = s.players[action.player]
      if (!poolSize(pl.pool)) return state
      pl.pool = emptyPool()
      log(s, `${pl.name} emptied their mana pool`)
      return s
    }
    case 'game/toggleAutoHandoffs': {
      s.autoHandoffs = s.autoHandoffs === false
      log(s, s.autoHandoffs ? 'Automatic hand-offs on' : 'Automatic hand-offs off')
      return s
    }
    case 'game/declareAttackers': {
      const attackers = action.attacks.filter((a) => s.cards[a.iid]?.zone === 'battlefield')
      if (!attackers.length) {
        log(s, `${pname(s, s.active)} doesn't attack`)
        s.combatStep = 'done'
        return s
      }
      s.combat.blocks = []
      s.combat.attacks = []
      const names: string[] = []
      for (const a of attackers) {
        const c = s.cards[a.iid]!
        s.combat.attacks.push({ iid: c.iid, target: a.target })
        if (!a.noTap) c.tapped = true
        names.push(`${instanceName(c, cards)}${a.target === 'player' ? '' : ` → ${name(a.target)}`}`)
        ;(s.events ??= []).push({ type: 'attacks', iid: c.iid, controller: c.controller, target: a.target })
      }
      log(s, `${pname(s, s.active)} attacks with ${names.join(', ')}`)
      s.combatStep = 'blocks'
      if (handoffsOn(s)) setHolder(s, other(s.active), `${pname(s, s.active)} attacks — declare blockers`)
      return s
    }
    case 'game/declareBlockers': {
      s.combat.blocks = []
      for (const b of action.blocks) {
        const c = s.cards[b.iid]
        const a = s.cards[b.blocking]
        if (!c || !a || c.zone !== 'battlefield') continue
        s.combat.blocks.push({ iid: c.iid, blocking: a.iid })
        log(s, `${instanceName(c, cards)} blocks ${instanceName(a, cards)}`)
        ;(s.events ??= []).push({ type: 'blocks', iid: c.iid, blocking: a.iid, controller: c.controller })
      }
      if (!s.combat.blocks.length) log(s, `${pname(s, other(s.active))} doesn't block`)
      s.combatStep = 'damage'
      if (handoffsOn(s)) setHolder(s, turnHolder(s), `Blockers declared — combat damage`)
      return s
    }
    case 'game/toggleTableView': {
      s.tableView = !s.tableView
      log(s, s.tableView ? 'Table view on (both hands hidden)' : 'Table view off')
      return s
    }

    // ----- card actions -----
    case 'game/move': {
      const c = s.cards[action.iid]
      if (!c) return state
      const from = c.zone
      const fromName = name(action.iid)
      const shown = moveCard(s, cards, action.iid, action.to, {
        position: action.position,
        faceDown: action.faceDown,
        row: action.row,
      })
      const label = fromName !== 'a card' ? fromName : shown
      if (from === action.to && action.to === 'battlefield') return s
      const where =
        action.to === 'library'
          ? action.position === 'bottom'
            ? 'the bottom of the library'
            : typeof action.position === 'number'
              ? `${ordinal(action.position)} from the top of the library`
              : 'the top of the library'
          : action.to === 'battlefield'
            ? 'the battlefield'
            : action.to === 'stack'
              ? 'the stack'
              : `${action.to === 'hand' ? 'hand' : action.to}${action.faceDown ? ' face down' : ''}`
      log(s, `${pname(s, me)} moved ${label} from ${from} to ${where}`)
      return s
    }
    case 'game/resolve': {
      const c = s.cards[action.iid]
      if (!c || c.zone !== 'stack') return state
      const perm = c.basic || isPermanent({ type: instanceType(c, cards) })
      const n = instanceName(c, cards)
      moveCard(s, cards, action.iid, perm ? 'battlefield' : 'graveyard')
      log(s, `${n} resolved${perm ? '' : ' (to the graveyard)'}`)
      return s
    }
    case 'game/tap':
    case 'game/untap': {
      const c = s.cards[action.iid]
      if (!c || c.zone !== 'battlefield') return state
      c.tapped = action.type === 'game/tap'
      log(s, `${pname(s, me)} ${c.tapped ? 'tapped' : 'untapped'} ${instanceName(c, cards)}`)
      return s
    }
    case 'game/toggleNoUntap': {
      const c = s.cards[action.iid]
      if (!c || c.zone !== 'battlefield') return state
      c.noUntap = !c.noUntap
      log(s, `${instanceName(c, cards)} ${c.noUntap ? "won't untap next untap step" : 'will untap normally'}`)
      return s
    }
    case 'game/counter': {
      const c = s.cards[action.iid]
      if (!c) return state
      const kind = action.kind.trim() || 'counter'
      const v = Math.max(0, (c.counters[kind] ?? 0) + action.delta)
      if (v === (c.counters[kind] ?? 0)) return state
      if (v === 0) delete c.counters[kind]
      else c.counters[kind] = v
      log(s, `${instanceName(c, cards)}: ${action.delta > 0 ? '+' : ''}${action.delta} ${kind} (now ${v})`)
      return s
    }
    case 'game/attach': {
      const c = s.cards[action.iid]
      const t = s.cards[action.to]
      if (!c || !t || c.zone !== 'battlefield' || t.zone !== 'battlefield' || c.iid === t.iid) return state
      c.attachedTo = t.iid
      log(s, `${pname(s, me)} attached ${instanceName(c, cards)} to ${instanceName(t, cards)}`)
      return s
    }
    case 'game/detach': {
      const c = s.cards[action.iid]
      if (!c?.attachedTo) return state
      c.attachedTo = null
      log(s, `${instanceName(c, cards)} unattached`)
      return s
    }
    case 'game/dropAttachments': {
      const t = s.cards[action.iid]
      if (!t) return state
      const dropped = Object.values(s.cards).filter((c) => c.attachedTo === t.iid)
      if (!dropped.length) return state
      for (const c of dropped) c.attachedTo = null
      log(s, `${dropped.map((c) => instanceName(c, cards)).join(', ')} fell off ${instanceName(t, cards)}`)
      return s
    }
    case 'game/setController': {
      const c = s.cards[action.iid]
      if (!c || c.zone !== 'battlefield' || c.controller === action.to) return state
      removeFromZone(s, c)
      c.controller = action.to
      c.sinceTurn = s.turn
      s.players[action.to].zones.battlefield.push(c.iid)
      log(s, `${pname(s, action.to)} gained control of ${instanceName(c, cards)}`)
      return s
    }
    case 'game/note': {
      const c = s.cards[action.iid]
      if (!c) return state
      c.note = action.text.trim()
      log(s, c.note ? `Note on ${name(c.iid)}: ${c.note}` : `Note removed from ${name(c.iid)}`)
      return s
    }
    case 'game/upkeepReminder': {
      const c = s.cards[action.iid]
      if (!c) return state
      c.upkeepReminder = action.text.trim()
      log(s, c.upkeepReminder ? `Upkeep reminder on ${name(c.iid)}: ${c.upkeepReminder}` : `Upkeep reminder removed from ${name(c.iid)}`)
      return s
    }
    case 'game/createToken': {
      const count = Math.max(1, Math.min(20, action.count))
      for (let i = 0; i < count; i++) {
        const t = makeInstance(s, { owner: action.player, zone: 'battlefield', spec: action.token, isToken: true, tapped: !!action.tapped }, cards)
        s.cards[t.iid] = t
        s.players[action.player].zones.battlefield.push(t.iid)
      }
      log(s, `${pname(s, action.player)} created ${count > 1 ? `${count} ` : 'a '}${action.token.name} token${count > 1 ? 's' : ''}`)
      return s
    }
    case 'game/copyCard': {
      const src = s.cards[action.iid]
      if (!src || !isPublic(src)) return state
      const t = makeInstance(
        s,
        { owner: me, zone: 'battlefield', num: src.num, basic: src.basic, spec: src.spec, isToken: true },
        cards,
      )
      s.cards[t.iid] = t
      s.players[me].zones.battlefield.push(t.iid)
      log(s, `${pname(s, me)} created a token copy of ${instanceName(src, cards)}`)
      return s
    }
    case 'game/flipFaceDown': {
      const c = s.cards[action.iid]
      if (!c || !PUBLIC_ZONES.includes(c.zone)) return state
      const before = name(c.iid)
      c.faceDown = !c.faceDown
      log(s, c.faceDown ? `${before} was turned face down` : `${instanceName(c, cards)} was turned face up`)
      return s
    }
    case 'game/companionToHand': {
      const iid = s.players[me].zones.companion[0]
      if (!iid) return state
      moveCard(s, cards, iid, 'hand')
      log(s, `${pname(s, me)} paid {3} to put ${instanceName(s.cards[iid] as CardInstance, cards)} into hand`)
      return s
    }

    // ----- library -----
    case 'game/draw': {
      const n = drawCards(s, cards, action.player, Math.max(1, action.n))
      if (n) log(s, `${pname(s, action.player)} drew ${n === 1 ? 'a card' : `${n} cards`}`)
      return s
    }
    case 'game/mill': {
      const names: string[] = []
      for (let i = 0; i < action.n; i++) {
        const top = s.players[action.player].zones.library[0]
        if (!top) break
        names.push(moveCard(s, cards, top, 'graveyard'))
      }
      if (!names.length) return state
      log(s, `${pname(s, action.player)} milled ${names.join(', ')}`)
      return s
    }
    case 'game/shuffle': {
      shuffleLibrary(s, action.player)
      log(s, `${pname(s, action.player)} shuffled their library`)
      return s
    }
    case 'game/revealTop': {
      const top = s.players[action.player].zones.library[0]
      if (!top) return state
      log(s, `${pname(s, action.player)} revealed the top card: ${instanceName(s.cards[top] as CardInstance, cards)}`)
      return s
    }
    case 'game/arrangeTop': {
      const p = action.player
      const lib = s.players[p].zones.library
      const all = [...action.top, ...action.bottom, ...action.graveyard, ...action.hand, ...(action.exile ?? [])]
      if (new Set(all).size !== all.length || !all.every((i) => lib.includes(i))) return state
      // Pull them all out, then put them back where chosen.
      s.players[p].zones.library = lib.filter((i) => !all.includes(i))
      for (const iid of [...action.top].reverse()) s.players[p].zones.library.unshift(iid)
      for (const iid of action.bottom) s.players[p].zones.library.push(iid)
      const gy = action.graveyard.map((iid) => {
        s.players[p].zones.library.unshift(iid)
        return moveCard(s, cards, iid, 'graveyard')
      })
      for (const iid of action.hand) {
        s.players[p].zones.library.unshift(iid)
        moveCard(s, cards, iid, 'hand')
      }
      for (const iid of action.exile ?? []) {
        s.players[p].zones.library.unshift(iid)
        moveCard(s, cards, iid, 'exile')
      }
      const parts = [
        action.top.length ? `${plural(action.top.length, 'card')} on top` : '',
        action.bottom.length ? `${plural(action.bottom.length, 'card')} on the bottom` : '',
        gy.length ? `${gy.join(', ')} to the graveyard` : '',
        action.hand.length ? `${plural(action.hand.length, 'card')} to hand` : '',
        action.exile?.length ? `${plural(action.exile.length, 'card')} exiled` : '',
      ].filter(Boolean)
      const pv = s.privateView
      const by = pv?.kind === 'topLook' && pv.owner === p ? pname(s, pv.viewer) : pname(s, me)
      log(s, `${by} ${action.label ?? 'arranged'} ${pname(s, p)}'s top cards: ${parts.join('; ') || 'no change'}`)
      if (pv?.kind === 'topLook' && pv.owner === p) closePrivate(s)
      return s
    }
    case 'game/search': {
      const c = s.cards[action.iid]
      if (!c || c.zone !== 'library' || c.owner !== me) return state
      const n = instanceName(c, cards)
      const to = action.to
      moveCard(s, cards, action.iid, to === 'top' ? 'library' : to, to === 'top' ? { position: 'top' } : {})
      if (action.shuffle) shuffleLibrary(s, me)
      if (to === 'top') {
        // Shuffle first, then put it on top.
        const lib = s.players[me].zones.library
        s.players[me].zones.library = [action.iid, ...lib.filter((i) => i !== action.iid)]
      }
      const shown = to === 'battlefield' || to === 'graveyard' || action.reveal ? n : 'a card'
      log(s, `${pname(s, me)} searched their library for ${shown}, put it ${to === 'top' ? 'on top' : `into ${to === 'hand' ? 'hand' : to}`}${action.shuffle ? ' and shuffled' : ''}`)
      return s
    }
    case 'game/putNthFromTop': {
      const c = s.cards[action.iid]
      if (!c) return state
      const n = name(action.iid)
      moveCard(s, cards, action.iid, 'library', { position: Math.max(1, action.n) })
      log(s, `${pname(s, me)} put ${n} ${ordinal(action.n)} from the top of ${pname(s, c.owner)}'s library`)
      return s
    }
    case 'game/exileTopPlayable': {
      const names: string[] = []
      for (let i = 0; i < action.n; i++) {
        const top = s.players[action.player].zones.library[0]
        if (!top) break
        names.push(moveCard(s, cards, top, 'exile'))
        const c = s.cards[top]
        if (c) c.playableThisTurn = true
      }
      if (!names.length) return state
      log(s, `${pname(s, action.player)} exiled ${names.join(', ')} (playable this turn)`)
      return s
    }
    case 'game/conjurePowerNine': {
      const power = Object.values(cards).filter((c) => c.power)
      for (const card of power) {
        const c = makeInstance(s, { owner: action.player, zone: 'library', num: card.num }, cards)
        s.cards[c.iid] = c
        s.players[action.player].zones.library.push(c.iid)
      }
      shuffleLibrary(s, action.player)
      log(s, `${pname(s, action.player)} shuffled the Power Nine into their library`)
      return s
    }

    // ----- secret reveals -----
    case 'game/offerTopLook': {
      if (s.solo) return state
      const iids = s.players[action.owner].zones.library.slice(0, Math.max(1, action.n))
      if (!iids.length) return state
      const viewer = other(action.owner)
      s.privateView = { kind: 'topLook', viewer, owner: action.owner, iids }
      s.returnTo = me
      log(s, `${pname(s, viewer)} looks at the top ${plural(iids.length, 'card')} of ${pname(s, action.owner)}'s library`)
      setHolder(s, viewer, `${pname(s, viewer)} looks at ${pname(s, action.owner)}'s top ${plural(iids.length, 'card')}`)
      return s
    }
    case 'game/revealHand': {
      if (s.solo) return state
      const viewer = other(me)
      s.privateView = { kind: 'hand', viewer, owner: me }
      s.returnTo = me
      log(s, `${pname(s, me)} revealed their hand to ${pname(s, viewer)}`)
      setHolder(s, viewer, `${pname(s, me)} reveals their hand to ${pname(s, viewer)}`)
      return s
    }
    case 'game/lookAtHand': {
      if (s.solo || s.privateView) return state
      const owner = action.target
      if (owner === me) return state
      s.privateView = { kind: 'hand', viewer: me, owner, act: true }
      s.returnTo = null
      log(s, `${pname(s, me)} looked at ${pname(s, owner)}'s hand`)
      return s
    }
    case 'game/actOnHandCard': {
      const pv = s.privateView
      if (pv?.kind !== 'hand' || !pv.act || pv.viewer !== me) return state
      const c = s.cards[action.iid]
      if (!c || c.zone !== 'hand' || c.owner !== pv.owner) return state
      const n = instanceName(c, cards)
      const owner = pv.owner
      if (action.to === 'libraryBottom') moveCard(s, cards, action.iid, 'library', { position: 'bottom' })
      else moveCard(s, cards, action.iid, action.to)
      const where = action.to === 'libraryBottom' ? `on the bottom of ${pname(s, owner)}'s library` : action.to === 'graveyard' ? `into ${pname(s, owner)}'s graveyard` : 'into exile'
      let text = `${pname(s, me)} put ${n} from ${pname(s, owner)}'s hand ${where}`
      if (action.thenDraw && drawCards(s, cards, owner, 1)) text += `; ${pname(s, owner)} drew a card`
      log(s, text)
      closePrivate(s)
      return s
    }
    case 'game/closePrivate': {
      if (!s.privateView) return state
      closePrivate(s)
      return s
    }

    // ----- shared -----
    case 'game/wheel': {
      const players: P[] = s.solo ? [0] : [0, 1]
      for (const p of players) {
        for (const z of ['hand', 'graveyard'] as Zone[]) {
          for (const iid of [...s.players[p].zones[z]]) moveCard(s, cards, iid, 'library')
        }
        shuffleLibrary(s, p)
      }
      const caster = me
      for (const p of players) {
        if (action.replaceOpponentDraws && p !== caster && action.treasure) {
          for (let i = 0; i < 7; i++) {
            const t = makeInstance(s, { owner: caster, zone: 'battlefield', spec: action.treasure, isToken: true }, cards)
            s.cards[t.iid] = t
            s.players[caster].zones.battlefield.push(t.iid)
          }
          log(s, `${pname(s, p)}'s 7 draws were replaced: ${pname(s, caster)} created 7 Treasures`)
        } else drawCards(s, cards, p, 7)
      }
      log(s, `${pname(s, caster)} wheeled: hands and graveyards shuffled in, each player drew seven`)
      return s
    }
    case 'game/coin': {
      const rng = createRng(s.rngState)
      const r = rng.next() < 0.5 ? 'Heads' : 'Tails'
      s.rngState = rng.state()
      s.lastRoll = `Coin: ${r}`
      log(s, `${pname(s, me)} flipped a coin: ${r}`)
      return s
    }
    case 'game/dice': {
      const rng = createRng(s.rngState)
      const sides = Math.max(2, Math.min(100, action.sides))
      const r = rng.int(sides) + 1
      s.rngState = rng.state()
      s.lastRoll = `d${sides}: ${r}`
      log(s, `${pname(s, me)} rolled a d${sides}: ${r}`)
      return s
    }
    case 'game/controlNextTurn': {
      if (s.solo) return state
      s.controlNextTurn = { controller: me, controlled: other(me), active: false }
      log(s, `${pname(s, me)} will control ${pname(s, other(me))}'s next turn`)
      return s
    }

    // ----- turns -----
    case 'game/nextPhase': {
      if (s.stage !== 'playing') return state
      const i = PHASES.indexOf(s.phase)
      if (i === PHASES.length - 1) endTurn(s, cards)
      else enterPhase(s, cards, PHASES[i + 1] as Phase)
      return s
    }
    case 'game/setPhase': {
      if (s.stage !== 'playing' || s.phase === action.phase) return state
      enterPhase(s, cards, action.phase)
      log(s, `Phase: ${PHASE_LABEL[action.phase]}`)
      return s
    }
    case 'game/endTurn': {
      if (s.stage !== 'playing') return state
      endTurn(s, cards)
      return s
    }
    case 'game/addExtraTurn': {
      s.extraTurns.push(action.player)
      log(s, `${pname(s, action.player)} will take an extra turn`)
      return s
    }

    // ----- combat -----
    case 'game/attack': {
      const c = s.cards[action.iid]
      if (!c || c.zone !== 'battlefield') return state
      s.combat.attacks = s.combat.attacks.filter((a) => a.iid !== c.iid)
      s.combat.attacks.push({ iid: c.iid, target: action.target })
      if (!action.noTap) c.tapped = true
      const tgt = action.target === 'player' ? pname(s, other(c.controller)) : name(action.target)
      log(s, `${instanceName(c, cards)} attacks ${tgt}`)
      ;(s.events ??= []).push({ type: 'attacks', iid: c.iid, controller: c.controller, target: action.target })
      return s
    }
    case 'game/block': {
      const c = s.cards[action.iid]
      const a = s.cards[action.blocking]
      if (!c || !a) return state
      s.combat.blocks = s.combat.blocks.filter((b) => b.iid !== c.iid)
      s.combat.blocks.push({ iid: c.iid, blocking: a.iid })
      log(s, `${instanceName(c, cards)} blocks ${instanceName(a, cards)}`)
      ;(s.events ??= []).push({ type: 'blocks', iid: c.iid, blocking: a.iid, controller: c.controller })
      return s
    }
    case 'game/clearCombat': {
      s.combat = { attacks: [], blocks: [] }
      log(s, 'Combat arrows cleared')
      return s
    }

    // ----- game flow -----
    case 'game/life': {
      const pl = s.players[action.player]
      pl.life += action.delta
      log(s, `${pl.name}: ${action.delta > 0 ? '+' : ''}${action.delta} life (now ${pl.life})`)
      if (action.delta) (s.events ??= []).push({ type: action.delta < 0 ? 'lifeLoss' : 'lifeGain', player: action.player, amount: Math.abs(action.delta) })
      return s
    }
    case 'game/concede': {
      if (s.solo) {
        s.stage = 'over'
        log(s, 'Practice ended')
        return s
      }
      s.winner = other(action.player)
      s.stage = 'over'
      log(s, `${pname(s, action.player)} conceded. ${pname(s, s.winner)} wins.`)
      return s
    }
    case 'game/declareWinner': {
      if (s.solo) return state
      s.winner = action.player
      s.stage = 'over'
      log(s, `${pname(s, action.player)} wins the game`)
      return s
    }
  }
  return state
}

function closePrivate(s: Draft) {
  s.privateView = null
  const back = s.returnTo
  s.returnTo = null
  if (back !== null) setHolder(s, back, `Back to ${s.players[back].name}`)
}

function ordinal(n: number): string {
  const sfx = n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'
  return `${n}${sfx}`
}

/** Every card is in exactly one zone array, matching its own `zone`. Used by tests. */
export function checkIntegrity(state: GameState): string[] {
  const errors: string[] = []
  const seen = new Map<string, string>()
  ;([0, 1] as P[]).forEach((p) => {
    for (const z of ZONES) {
      for (const iid of state.players[p].zones[z]) {
        if (seen.has(iid)) errors.push(`${iid} in ${seen.get(iid)} and ${p}:${z}`)
        seen.set(iid, `${p}:${z}`)
        const c = state.cards[iid]
        if (!c) errors.push(`${iid} in ${p}:${z} has no card`)
        else if (c.zone !== z || zoneHolder(c) !== p) errors.push(`${iid} listed in ${p}:${z} but says ${zoneHolder(c)}:${c.zone}`)
      }
    }
  })
  for (const iid of Object.keys(state.cards)) if (!seen.has(iid)) errors.push(`${iid} is in no zone`)
  return errors
}

/**
 * Internal helpers for the card-script engine (src/engine/abilities). They mutate a draft state
 * that the caller has already cloned. Not for components.
 */
export const internals = {
  clone,
  log,
  pname,
  setHolder,
  moveCard,
  drawCards,
  shuffleLibrary,
  makeInstance,
  enterPhase,
  closePrivate,
  removeFromZone,
}
