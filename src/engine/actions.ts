// Every user action is a plain, typed object. Components dispatch these; pure reducers apply them.

export type DraftAction =
  /** A human takes a card from the pack in front of them. */
  | { type: 'draft/pick'; seat: number; num: string }
  /** The pass screen is dismissed by the player now holding the computer. */
  | { type: 'draft/ready'; seat: number }
  /** The pick timer ran out: take the best legal card for that seat. */
  | { type: 'draft/autoPick'; seat: number }

export type Action = DraftAction
