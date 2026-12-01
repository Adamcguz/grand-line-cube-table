// Every user action is a plain, typed object. Components dispatch these; pure reducers apply them.
import type { ColorLetter } from './cards'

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

export type Action = DraftAction | DeckAction
