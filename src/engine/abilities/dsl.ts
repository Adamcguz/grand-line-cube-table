// Small helpers for writing card scripts. No imports from the engine, so scripts stay simple.

import type { GameEvent, P, TokenSpec } from '../game'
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
