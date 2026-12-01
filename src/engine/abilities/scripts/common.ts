// Helpers shared by the Milestone 6 card scripts.

import type { P, TokenSpec } from '../../game'
import type { Ctx, DelayedAbility, ReadCtx } from '../types'

export const tok = (name: string, type: string, pt: string, text = '', color = ''): TokenSpec => ({ name, type: `Token ${type}`, pt, text, color })
export const COLORS = ['white', 'blue', 'black', 'red', 'green']

export const typeOf = (x: ReadCtx, iid: string) => x.card(iid)?.type ?? x.inst(iid)?.spec?.type ?? ''
export const cardType = (x: ReadCtx, iid: string, t: string) => new RegExp(`\\b${t}\\b`).test(typeOf(x, iid))
export const isCreatureCard = (x: ReadCtx, iid: string) => cardType(x, iid, 'Creature')
export const isInstantOrSorcery = (x: ReadCtx, iid: string) => /\b(Instant|Sorcery)\b/.test(typeOf(x, iid))
export const nonlandPerm = (x: ReadCtx, p?: P) => x.battlefield(p).filter((i) => !x.is(i, 'Land'))
export const stackSpells = (x: ReadCtx) => [...x.zone(0, 'stack'), ...x.zone(1, 'stack')].filter((i) => i !== x.self)
export const attacking = (x: ReadCtx) => x.state.combat.attacks.map((a) => a.iid).filter((i) => x.inst(i)?.zone === 'battlefield')
export const pname = (x: ReadCtx, p: P) => x.state.players[p].name
export const ctl = (x: ReadCtx, iid: string): P => x.inst(iid)?.controller ?? x.me

/** Counter a spell chosen as this spell's target (if it's still on the stack). */
export const counterIt = (x: Ctx, t: string | null | undefined) => {
  if (t && x.inst(t)?.zone === 'stack') {
    x.counterSpell(t)
    return true
  }
  return false
}
/** "Counter target spell unless its controller pays {N}." */
export const counterUnless = (x: Ctx, t: string | null | undefined, n: number) => {
  if (!t || x.inst(t)?.zone !== 'stack') return
  const who = ctl(x, t)
  if (x.may(`Pay {${n}} so ${x.name(t)} isn't countered?`, who)) x.log(`${pname(x, who)} paid {${n}}`)
  else x.counterSpell(t)
}

/** Tap a creature; it doesn't untap while this card stays on the battlefield. */
export const lockDown = (x: Ctx, t: string, controller?: P) => {
  x.tap(t)
  x.memo(t, 'lockedBy', x.self)
  if (controller !== undefined) x.memo(t, 'lockedController', controller)
}
/** Tap it; it doesn't untap during its controller's next untap step. */
export const freeze = (x: Ctx, t: string) => {
  x.tap(t)
  x.noUntap(t)
}

/** Look at the top N, may put one matching card into hand (revealed), the rest on the bottom. */
export const lookTopPick = (x: Ctx, n: number, prompt: string, ok: (iid: string) => boolean, rest: 'bottom' | 'graveyard' = 'bottom', mustPick = false) => {
  const top = x.zone(x.me, 'library').slice(0, n)
  const [pick] = x.choose(prompt, top.filter(ok), { min: mustPick ? 1 : 0, max: 1, reveal: top })
  if (pick) {
    if (!mustPick) x.reveal([pick])
    x.move(pick, 'hand')
  }
  const others = top.filter((i) => i !== pick)
  for (const i of others) x.move(i, rest === 'bottom' ? 'library' : 'graveyard', rest === 'bottom' ? { position: 'bottom' } : {})
  if (others.length) x.log(`${pname(x, x.me)} put ${others.length} card${others.length === 1 ? '' : 's'} ${rest === 'bottom' ? 'on the bottom' : 'into the graveyard'}`)
}

/** Exile it; return it under its owner's control at the beginning of the next end step. */
export const exileReturnAtEnd = (x: Ctx, t: string) => {
  x.exile(t)
  x.delay('nextEndStep', 'returnExiled', { iid: t })
}
export const returnExiled: DelayedAbility = {
  id: 'returnExiled',
  kind: 'delayed',
  label: 'Return the exiled card',
  effect: (x) => {
    const iid = x.data.iid as string
    if (x.inst(iid)?.zone === 'exile') x.returnCard(iid, 'battlefield', { controller: x.inst(iid)!.owner })
  },
}
/** "Sacrifice it at the beginning of the next end step." */
export const sacrificeAtEnd = (x: Ctx, t: string) => x.delay('nextEndStep', 'sacrificeLater', { iid: t })
export const sacrificeLater: DelayedAbility = {
  id: 'sacrificeLater',
  kind: 'delayed',
  label: 'Sacrifice the token',
  effect: (x) => {
    const iid = x.data.iid as string
    if (x.inst(iid)?.zone === 'battlefield') x.sacrifice(iid)
  },
}
/** "Exile it at the beginning of the next end step." */
export const exileLater: DelayedAbility = {
  id: 'exileLater',
  kind: 'delayed',
  label: 'Exile the token',
  effect: (x) => {
    const iid = x.data.iid as string
    if (x.inst(iid)?.zone === 'battlefield') x.exile(iid)
  },
}

/** Each player shuffles their hand and graveyard into their library, then draws `n` (Void Century). */
export const wheel = (x: Ctx, n: (p: P) => number = () => 7) => {
  for (const p of [x.me, x.opp] as P[]) {
    for (const i of [...x.zone(p, 'hand'), ...x.zone(p, 'graveyard')]) x.move(i, 'library')
    x.shuffle(p)
  }
  x.log('Each player shuffled their hand and graveyard into their library')
  for (const p of [x.me, x.opp] as P[]) x.draw(p, n(p))
}

/** Draw N, then put M cards from hand on top of the library in the order chosen. */
export const brainstorm = (x: Ctx, draw: number, back: number) => {
  x.draw(x.me, draw)
  const hand = x.zone(x.me, 'hand')
  const chosen = x.choose(`Put ${back} cards from your hand on top of your library (first chosen ends up on top)`, hand, { min: Math.min(back, hand.length), max: back })
  for (const i of [...chosen].reverse()) x.move(i, 'library', { position: 'top' })
  x.log(`${pname(x, x.me)} put ${chosen.length} cards on top of their library`)
}

/** "Draw N, then discard M" */
export const loot = (x: Ctx, draw: number, discard: number) => {
  x.draw(x.me, draw)
  x.discard(x.me, discard)
}

/** Choose a card from your hand to put onto the battlefield. */
export const putFromHand = (x: Ctx, p: P, prompt: string, ok: (iid: string) => boolean, opts: { tapped?: boolean } = {}) => {
  const options = x.zone(p, 'hand').filter(ok)
  const [c] = x.choose(prompt, options, { min: 0, max: 1, decider: p, reveal: options })
  if (c) {
    x.move(c, 'battlefield', { controller: p, tapped: opts.tapped })
    x.log(`${pname(x, p)} put ${x.name(c)} onto the battlefield`)
  }
  return c ?? null
}
