// Card scripts: what each card's abilities do. Scripts are plain TypeScript that read and change
// the game through the `Ctx` API. They must be deterministic: a script may be run again from the
// start with the same answers (that's how a pause for a player's choice works), so it must not
// keep state outside the context.

import type { Card } from '../cards'
import type { Color } from '../mana'
import type { CardInstance, GameEvent, GameState, P, Phase, TokenSpec, Zone } from '../game'

export type Target = string // a card iid, or 'player:0' / 'player:1'

export interface Derived {
  power: number
  toughness: number
  keywords: string[]
  /** The full type line, with added types (Zombie, artifact creature…). */
  types: string
  isCreature: boolean
}

/** The context a script works through. All changes go through here so they are logged and evented. */
export interface Ctx {
  readonly state: GameState
  readonly cards: Record<string, Card>
  /** The card whose ability this is. */
  readonly self: string
  /** The ability's controller. */
  readonly me: P
  readonly opp: P
  /** The event that triggered this ability, if any. */
  readonly event?: GameEvent
  /** Targets chosen when the spell was cast. */
  readonly targets: string[]
  readonly data: Record<string, unknown>

  // ----- reading the table -----
  inst(iid: string): CardInstance | undefined
  card(iid: string): Card | undefined
  name(iid: string): string
  derived(iid: string): Derived
  is(iid: string, word: string): boolean
  zone(p: P, zone: Zone): string[]
  battlefield(p?: P): string[]
  creatures(p?: P): string[]
  life(p: P): number
  isPlayer(t: Target): boolean
  playerOf(t: Target): P
  attachedTo(iid: string): string | null
  equippedBy(iid: string): string[]
  turnFlag(key: string): number
  phase(): Phase
  activePlayer(): P

  // ----- choices (each may pause the script until the player answers) -----
  target(prompt: string, options: Target[], opts?: { decider?: P; optional?: boolean }): Target | null
  choose(prompt: string, options: string[], opts?: { min?: number; max?: number; decider?: P; reveal?: string[] }): string[]
  mode(prompt: string, labels: string[], decider?: P): number
  may(prompt: string, decider?: P): boolean
  number(prompt: string, min: number, max: number, decider?: P): number
  /** Pick one of these colours of mana (one option: no question). */
  chooseColor(prompt: string, options: Color[], decider?: P): Color
  divide(prompt: string, amount: number, targets: Target[], decider?: P): number[]
  piles(prompt: string, iids: string[], decider: P): [string[], string[]]
  arrange(prompt: string, iids: string[], dests: ('top' | 'bottom' | 'graveyard' | 'hand')[], decider?: P): { top: string[]; bottom: string[]; graveyard: string[]; hand: string[] }

  // ----- doing things -----
  log(text: string): void
  move(iid: string, to: Zone, opts?: { position?: 'top' | 'bottom' | number; faceDown?: boolean; controller?: P; tapped?: boolean }): void
  draw(p: P, n: number): void
  mill(p: P, n: number): string[]
  shuffle(p: P): void
  scry(p: P, n: number): void
  surveil(p: P, n: number): void
  search(p: P, prompt: string, filter: (iid: string) => boolean, opts: { to: 'hand' | 'battlefield' | 'graveyard' | 'top'; tapped?: boolean; reveal?: boolean; shuffle?: boolean }): string | null
  gainLife(p: P, n: number): void
  loseLife(p: P, n: number): void
  /** `combat`: combat damage (some prevention only stops combat damage). */
  damage(target: Target, n: number, source?: string, combat?: boolean): void
  destroy(iid: string): boolean
  sacrifice(iid: string): void
  /** `until`: it returns when that permanent leaves (to the battlefield, or to hand with `returnTo`). */
  exile(iid: string, opts?: { until?: string; faceDown?: boolean; returnTo?: 'hand' }): void
  bounce(iid: string): void
  /** Mana into a player's pool (Milestone 8). */
  addMana(p: P, mana: Color[]): void
  /** The X paid when this spell was cast, if any. */
  xPaid(iid?: string): number | undefined
  tap(iid: string): void
  untap(iid: string): void
  noUntap(iid: string): void
  counters(iid: string, kind: string, n: number): void
  pump(iid: string, power: number, toughness: number, keywords?: string[]): void
  setPT(iid: string, power: number, toughness: number): void
  addTypes(iid: string, types: string[], untilEndOfTurn?: boolean): void
  gainControl(iid: string, p: P): void
  attach(iid: string, to: string): void
  token(p: P, spec: TokenSpec, n?: number, opts?: { tapped?: boolean }): string[]
  treasure(p: P, n?: number): string[]
  food(p: P, n?: number): string[]
  discard(p: P, n: number): string[]
  counterSpell(iid: string): void
  extraTurn(p: P): void
  bumpTurnFlag(key: string): number
  memo(iid: string, key: string, value?: string | number | boolean): string | number | boolean | undefined
  /** A visible note on a card ("Playable by Claude — Big Mom"). */
  note(iid: string, text: string): void
  /** Run another ability of this card later ("at the beginning of the next end step"). */
  delay(when: 'nextEndStep' | 'yourNextEndStep' | 'endOfYourNextTurn' | 'yourNextUpkeep' | 'nextUpkeep' | 'yourNextMain1', ability: string, data?: Record<string, unknown>): void
  // ----- Milestone 6 -----
  /** This permanent becomes a copy of another card (until it leaves play). */
  becomeCopy(iid: string, of: string, except?: { types?: string[]; keywords?: string[] }): void
  /** Create a token that's a copy of a card. */
  tokenCopy(p: P, of: string, opts?: { types?: string[]; keywords?: string[]; tapped?: boolean }): string
  /** Copy a spell on the stack (the copy resolves like the spell, then disappears). */
  copySpell(iid: string, p?: P): string | null
  /** `p` gets this planeswalker's emblem (its script's `emblem`). */
  emblem(p: P): void
  /** Permanent keyword grant, for as long as it stays on the battlefield. */
  grant(iid: string, keywords: string[]): void
  /** Reveal cards to both players (logged by name). */
  reveal(iids: string[], who?: string): void
  /** Put a card from a graveyard (or exile) onto the battlefield or into a hand. */
  returnCard(iid: string, to: 'hand' | 'battlefield', opts?: { controller?: P; tapped?: boolean }): void
  /** Fight: each deals damage equal to its power to the other. */
  fight(a: string, b: string): void
  /** Show cards to a player (they confirm); nothing is chosen. */
  look(prompt: string, iids: string[], decider?: P): void
  /** Shuffle the Power Nine into a player's library (Professor Clover). */
  conjurePowerNine(p: P): void
  /** Pick `n` of `list` at random (seeded, so replays pick the same). */
  random(list: string[], n: number): string[]
  /** `p` wins the game. */
  win(p: P): void
  /** A per-turn flag for player-wide effects ("prevent all damage to you this turn"). */
  setTurnFlag(key: string, value?: number): void
}

/** Read-only context for trigger conditions and statics. */
export type ReadCtx = Pick<
  Ctx,
  | 'state'
  | 'cards'
  | 'self'
  | 'me'
  | 'opp'
  | 'inst'
  | 'card'
  | 'name'
  | 'derived'
  | 'is'
  | 'zone'
  | 'battlefield'
  | 'creatures'
  | 'life'
  | 'attachedTo'
  | 'equippedBy'
  | 'turnFlag'
  | 'phase'
  | 'activePlayer'
>

interface AbilityBase {
  id: string
  /** Shown on the button and in the log. */
  label: string
}

export interface SpellAbility extends AbilityBase {
  kind: 'spell'
  /** Choose targets when the spell is cast (stored on the stack). */
  targets?: (x: Ctx) => void
  effect: (x: Ctx) => void
}

export interface ActivatedAbility extends AbilityBase {
  kind: 'activated'
  /** A loyalty ability: +N / −N loyalty (paid by the button). One loyalty ability per planeswalker per turn. */
  loyalty?: number | 'X'
  /** Shown on the button, e.g. "{T}, Pay 1 life, Sacrifice this". Its mana symbols are paid from the pool (Milestone 8). */
  cost: string
  /** A mana ability: its "Add …" phrase. Double-clicking the card uses it; auto-tap reads it. */
  mana?: string
  /** Zone the card must be in (default battlefield). */
  zone?: Zone
  oncePerTurn?: boolean
  /** Only usable when this is true (Boast: "if it attacked this turn"). */
  condition?: (x: ReadCtx) => boolean
  /** Non-mana costs, paid by the button before the effect. */
  pay?: (x: Ctx) => void
  effect: (x: Ctx) => void
}

export interface TriggeredAbility extends AbilityBase {
  kind: 'triggered'
  /** Does this event trigger it? `x.self` is this card. */
  on: (e: GameEvent, x: ReadCtx) => boolean
  /** Zones the card works from (default battlefield). A card's own "leaves" triggers always work. */
  zones?: Zone[]
  /** "You may…": asks first. */
  optional?: boolean
  effect: (x: Ctx) => void
}

/** Runs only when scheduled by `x.delay`. */
export interface DelayedAbility extends AbilityBase {
  kind: 'delayed'
  effect: (x: Ctx) => void
}

/** Another way to cast the card (alternative cost, flashback, impending…). */
export interface CastOption extends AbilityBase {
  kind: 'castOption'
  cost: string
  zones: Zone[]
  /** Only usable when this is true. */
  condition?: (x: ReadCtx) => boolean
  pay?: (x: Ctx) => void
  /** After it's on the stack (e.g. remember it was cast this way). */
  after?: (x: Ctx) => void
}

export type Ability = SpellAbility | ActivatedAbility | TriggeredAbility | DelayedAbility | CastOption

/** An ongoing effect from this card (while it's on the battlefield unless `zones` says otherwise). */
export interface StaticAbility {
  /** Which permanents it affects. `x.self` is the source. */
  applies: (iid: string, x: ReadCtx) => boolean
  power?: number | ((iid: string, x: ReadCtx) => number)
  toughness?: number | ((iid: string, x: ReadCtx) => number)
  keywords?: string[]
  removeKeywords?: string[]
  types?: string[]
  /** Not a creature (Impending). */
  notCreature?: boolean
  /** Damage to the matched permanent (or player, as 'player:N') from `source` is prevented. */
  prevent?: (source: string, combat: boolean, x: ReadCtx) => boolean
  /** A card matched by this goes to exile instead of a graveyard (checked for every card, any zone). */
  exileInsteadOfGraveyard?: (iid: string, x: ReadCtx) => boolean
  /** Ids of abilities (from some script's `grants`) the matched permanents have. */
  grantAbilities?: string[]
  /** An opponent of this card's controller who would draw (except their first draw in their draw step) doesn't; this returns true to replace it (Hattori). */
  replaceOpponentDraw?: boolean
  /** Its controller skips their draw step (Soul Contract with Big Mom). */
  skipDrawStep?: boolean
  /** The matched permanents lose all abilities. */
  loseAbilities?: boolean
  /** Also applies to players: 'player:0' / 'player:1' are passed to `applies` for `prevent`. */
  players?: boolean
}

export interface Script {
  num: string
  /** The card's rules text when this script was written. A test flags scripts whose card text changed. */
  text: string
  /** Keywords printed on the card (otherwise read from the text). */
  keywords?: string[]
  abilities?: Ability[]
  statics?: StaticAbility[]
  /** Rules shown on the card but not enforced ("can't block", "can't be blocked by…"). */
  reminders?: string[]
  /** Anything the script leaves to the players. */
  manual?: string
  /** Abilities this card gives to other cards, by id (see `StaticAbility.grantAbilities` and `memo.grants`). */
  grants?: Record<string, Ability>
  /** While this is on the battlefield, spells cost more or less: +N / −N generic (Milestone 8). `x.me` is its controller. */
  costMod?: (spell: string, caster: P, x: ReadCtx) => number
  /** This card costs more or less to cast (Ame no Habakiri, Uranus). `x.self` is the card being cast. */
  selfCost?: (x: ReadCtx) => number
  /** While this is on the battlefield, abilities cost more or less (Tashigi: Equip −1). */
  abilityCostMod?: (source: string, ability: string, x: ReadCtx) => number
  /** A short note shown on the card in hand, e.g. "+3 copies" (storm) or "X = 4". `x.self` is the card. */
  preview?: (x: ReadCtx) => string | null
  /** A planeswalker's emblem: its text, ongoing effects and triggers (x.self is 'emblem:<id>'). */
  emblem?: { text: string; statics?: StaticAbility[]; abilities?: Ability[] }
}
