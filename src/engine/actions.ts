// Every user action is a plain, typed object. Components dispatch these; pure reducers apply them.
import type { ColorLetter } from './cards'
import type { Color } from './mana'
import type { P, Phase, Position, Row, TokenSpec, Zone } from './game'

export type DraftAction =
  /** A human takes a card from the pack in front of them. */
  | { type: 'draft/pick'; seat: number; num: string }
  /** The pass screen is dismissed by the player now holding the computer. */
  | { type: 'draft/ready'; seat: number }
  /** The pick timer ran out: take the best legal card for that seat. */
  | { type: 'draft/autoPick'; seat: number }

export type DeckZone = 'main' | 'side' | 'companion'

export type DeckAction =
  | { type: 'deck/move'; num: string; to: DeckZone }
  | { type: 'deck/setBasic'; color: ColorLetter; count: number }
  | { type: 'deck/autoLands' }
  | { type: 'deck/lock' }
  | { type: 'deck/unlock' }
  | { type: 'deck/rename'; name: string }

export type GameAction =
  // setup
  | { type: 'game/choosePlayDraw'; play: boolean }
  | { type: 'game/mulligan' }
  | { type: 'game/keep'; bottom: string[] }
  // hand-off
  | { type: 'game/ready' }
  | { type: 'game/pass' }
  | { type: 'game/askResponse' }
  /** Declare all attackers at once (Milestone 7); then the defender gets the computer to block. */
  | { type: 'game/declareAttackers'; attacks: { iid: string; target: 'player' | string; noTap?: boolean }[] }
  /** Declare all blockers at once; then the attacker gets the computer for damage. */
  | { type: 'game/declareBlockers'; blocks: { iid: string; blocking: string }[] }
  | { type: 'game/toggleAutoHandoffs' }
  | { type: 'game/toggleEnforceMana' }
  | { type: 'game/addMana'; player: P; mana: Color[]; source?: string }
  | { type: 'game/adjustPool'; player: P; color: Color; by: 1 | -1 }
  | { type: 'game/clearPool'; player: P }
  | { type: 'game/responseDone' }
  | { type: 'game/toggleTableView' }
  // cards
  | { type: 'game/move'; iid: string; to: Zone; position?: Position; faceDown?: boolean; row?: Row }
  | { type: 'game/resolve'; iid: string }
  | { type: 'game/tap'; iid: string }
  | { type: 'game/untap'; iid: string }
  | { type: 'game/toggleNoUntap'; iid: string }
  | { type: 'game/counter'; iid: string; kind: string; delta: number }
  | { type: 'game/attach'; iid: string; to: string }
  | { type: 'game/detach'; iid: string }
  | { type: 'game/dropAttachments'; iid: string }
  | { type: 'game/setController'; iid: string; to: P }
  | { type: 'game/note'; iid: string; text: string }
  | { type: 'game/upkeepReminder'; iid: string; text: string }
  | { type: 'game/createToken'; player: P; token: TokenSpec; count: number; tapped?: boolean }
  | { type: 'game/copyCard'; iid: string }
  | { type: 'game/flipFaceDown'; iid: string }
  | { type: 'game/companionToHand' }
  // library
  | { type: 'game/draw'; player: P; n: number }
  | { type: 'game/mill'; player: P; n: number }
  | { type: 'game/shuffle'; player: P }
  | { type: 'game/revealTop'; player: P }
  | {
      type: 'game/arrangeTop'
      player: P
      top: string[]
      bottom: string[]
      graveyard: string[]
      hand: string[]
      exile?: string[]
      /** "scried", "surveilled", "looked at"… for the log. */
      label?: string
    }
  | { type: 'game/search'; iid: string; to: 'hand' | 'battlefield' | 'graveyard' | 'top'; shuffle: boolean; reveal?: boolean }
  | { type: 'game/putNthFromTop'; iid: string; n: number }
  | { type: 'game/exileTopPlayable'; player: P; n: number }
  | { type: 'game/conjurePowerNine'; player: P }
  // secret reveals
  | { type: 'game/offerTopLook'; owner: P; n: number }
  | { type: 'game/revealHand' }
  | { type: 'game/closePrivate' }
  /** Look at another player's hand, privately, with the option to act on one card. */
  | { type: 'game/lookAtHand'; target: P }
  | { type: 'game/actOnHandCard'; iid: string; to: 'libraryBottom' | 'graveyard' | 'exile'; thenDraw?: boolean }
  // shared
  | { type: 'game/wheel'; replaceOpponentDraws?: boolean; treasure?: TokenSpec }
  | { type: 'game/coin' }
  | { type: 'game/dice'; sides: number }
  | { type: 'game/controlNextTurn' }
  // turns
  | { type: 'game/nextPhase' }
  | { type: 'game/setPhase'; phase: Phase }
  | { type: 'game/endTurn' }
  | { type: 'game/addExtraTurn'; player: P }
  // combat
  | { type: 'game/attack'; iid: string; target: 'player' | string; noTap?: boolean }
  | { type: 'game/block'; iid: string; blocking: string }
  | { type: 'game/clearCombat' }
  // game flow
  | { type: 'game/life'; player: P; delta: number }
  | { type: 'game/concede'; player: P }
  | { type: 'game/declareWinner'; player: P }
  // card scripts (Milestone 5)
  /** Use an activated ability or an alternative way to cast (Haki pitch, flashback…). */
  | { type: 'game/activate'; iid: string; ability: string; autoTap?: boolean; x?: number }
  /** Cast a spell: to the stack, choosing its targets if it has any. */
  | {
      type: 'game/cast'
      iid: string
      /** From a drag or double-click: a permanent spell resolves at once when no one is asked to respond. */
      quick?: boolean
      /** Tap untapped mana sources for whatever the pool is short (Milestone 8). */
      autoTap?: boolean
      /** The value chosen for {X}. */
      x?: number
    }
  /** Answer the question a card script is waiting on. */
  | { type: 'game/answer'; value: unknown }
  /** Skip the waiting ability (players are in charge). */
  | { type: 'game/skipTrigger' }
  | { type: 'game/combatDamage'; assignments: { source: string; target: string; amount: number; step: 1 | 2 }[] }
  | { type: 'game/applyDeaths'; iids: string[] }

export type Action = DraftAction | DeckAction | GameAction
