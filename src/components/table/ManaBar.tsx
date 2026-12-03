// Milestone 8: floating mana on the table — the pool chip, mana symbols, and the bar that asks
// for X or offers to tap lands when a spell or ability can't be paid from the pool yet.
import { useState } from 'react'
import type { GameAction } from '../../engine/actions'
import { abilityCost, affordable, castCost, maxAffordableX, needsMana } from '../../engine/abilities/costs'
import { usableAbilities } from '../../engine/abilities/engine'
import { type GameState, type P, instanceName, manaEnforced } from '../../engine/game'
import { COLORS, type Color, type Cost, emptyPool, formatCost, parseCost, poolSize, shortfall } from '../../engine/mana'
import { useGameStore } from '../../store/useGameStore'
import { Sheet, sheetBtn, sheetPrimary } from './Sheet'

const SYMBOL: Record<Color, string> = {
  W: 'bg-amber-50 text-slate-900',
  U: 'bg-sky-500 text-white',
  B: 'bg-slate-700 text-white ring-1 ring-slate-400',
  R: 'bg-red-500 text-white',
  G: 'bg-emerald-600 text-white',
  C: 'bg-slate-400 text-slate-900',
}
const NAME: Record<Color, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colorless' }

export function ManaSymbol({ c, size = 'sm' }: { c: Color | string; size?: 'sm' | 'lg' }) {
  const cls = SYMBOL[c as Color] ?? 'bg-slate-300 text-slate-900'
  return (
    <span className={`inline-flex ${size === 'lg' ? 'size-9 text-base' : 'size-5 text-[11px]'} shrink-0 items-center justify-center rounded-full font-bold ${cls}`} aria-label={NAME[c as Color] ?? c}>
      {c}
    </span>
  )
}

/** "{2}{R}" as symbols: generic in a grey circle, colours as their own. */
export function CostSymbols({ cost, x }: { cost: string; x?: number }) {
  const parts = [...cost.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!)
  if (x !== undefined) {
    // Replace each {X} with the chosen number.
    for (let i = 0; i < parts.length; i++) if (parts[i] === 'X') parts[i] = String(x)
  }
  return (
    <span className="inline-flex items-center gap-0.5 align-middle">
      {parts.map((p, i) => (
        <ManaSymbol key={i} c={p} />
      ))}
    </span>
  )
}

/** A player's floating mana, in their bar. Tap your own to adjust it by hand. */
export function PoolChip({ game, player, mine }: { game: GameState; player: P; mine?: boolean }) {
  const { dispatch } = useGameStore()
  const [open, setOpen] = useState(false)
  const pool = game.players[player].pool ?? emptyPool()
  const n = poolSize(pool)
  if (!n && !mine) return null
  return (
    <>
      <button
        type="button"
        data-testid={`pool-${player}`}
        data-pool={COLORS.flatMap((c) => Array(pool[c]).fill(c)).join('')}
        onClick={() => mine && setOpen(true)}
        className={`flex min-h-11 shrink-0 items-center gap-0.5 rounded-lg px-2 ${n ? 'bg-indigo-900/70 ring-1 ring-indigo-400/60' : 'bg-slate-800 text-slate-500'}`}
        title="Floating mana (empties when the phase changes)"
      >
        {n ? COLORS.flatMap((c) => Array(pool[c]).fill(c)).slice(0, 8).map((c, i) => <ManaSymbol key={i} c={c} />) : <span className="text-xs">Mana 0</span>}
        {n > 8 && <span className="text-xs text-indigo-200">+{n - 8}</span>}
      </button>
      {open && (
        <Sheet title={`${game.players[player].name} — floating mana`} onClose={() => setOpen(false)} testId="pool-sheet">
          <p className="mb-2 text-sm text-slate-400">Tapping lands and rocks adds mana here, and casting spends it. It empties when the phase changes. Adjust it by hand if something made mana the table missed.</p>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {COLORS.map((c) => (
              <div key={c} className="flex flex-col items-center gap-1 rounded-lg bg-slate-800 p-1.5">
                <ManaSymbol c={c} size="lg" />
                <span className="text-lg font-semibold tabular-nums text-slate-100">{pool[c]}</span>
                <div className="flex gap-1">
                  <button type="button" aria-label={`Remove ${NAME[c]}`} className={`${sheetBtn} min-w-11 px-2`} onClick={() => dispatch({ type: 'game/adjustPool', player, color: c, by: -1 })}>
                    −
                  </button>
                  <button type="button" aria-label={`Add ${NAME[c]}`} className={`${sheetBtn} min-w-11 px-2`} onClick={() => dispatch({ type: 'game/adjustPool', player, color: c, by: 1 })}>
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
          <button type="button" className={`${sheetBtn} mt-2`} onClick={() => dispatch({ type: 'game/clearPool', player })}>
            Empty the pool
          </button>
        </Sheet>
      )}
    </>
  )
}

export interface PayAsk {
  action: Extract<GameAction, { type: 'game/cast' | 'game/activate' }>
  cost: Cost
  what: string
}

/** What a cast or an ability costs in mana for this player, or null when nothing is due. */
export function manaDueFor(game: GameState, action: GameAction, viewer: P, cards: ReturnType<typeof useGameStore.getState>['cards']): PayAsk | null {
  if (!manaEnforced(game) || (action.type !== 'game/cast' && action.type !== 'game/activate')) return null
  const c = game.cards[action.iid]
  if (!c) return null
  const name = instanceName(c, cards)
  let cost: Cost
  if (action.type === 'game/cast') {
    if (c.zone === 'stack' || c.zone === 'battlefield' || c.basic) return null
    cost = castCost(game, action.iid, cards, undefined, viewer)
  } else {
    const ab = usableAbilities(game, action.iid, cards).find((a) => a.id === action.ability)
    if (!ab) return null
    if (ab.kind === 'castOption') cost = castCost(game, action.iid, cards, ab, viewer)
    else if (ab.kind === 'activated') cost = abilityCost(game, action.iid, ab, cards)
    else return null
  }
  return needsMana(cost) ? { action, cost, what: name } : null
}

/**
 * Sends a cast or ability, paying for it: straight away when the pool covers it; otherwise it
 * returns the question to show (choose X, tap lands, or not enough mana).
 */
export function payOrAsk(game: GameState, action: GameAction, viewer: P, cards: ReturnType<typeof useGameStore.getState>['cards'], dispatch: (a: GameAction) => void): PayAsk | null {
  const due = manaDueFor(game, action, viewer, cards)
  if (!due) {
    dispatch(action)
    return null
  }
  // Delve and convoke lower the cost while you choose: let the cast run and tap lands for any rest.
  if (action.type === 'game/activate' && (action.ability === 'delve' || action.ability === 'convoke')) {
    dispatch({ ...action, autoTap: true })
    return null
  }
  if (!due.cost.x && affordable(game, viewer, due.cost, cards) === 'pool') {
    dispatch(action)
    return null
  }
  return due
}

/** The bar shown when a spell needs X, or more mana than is floating. */
export function PayBar({ game, ask, viewer, onDone }: { game: GameState; ask: PayAsk; viewer: P; onDone: () => void }) {
  const { dispatch } = useGameStore()
  const cards = useGameStore((s) => s.cards)
  const max = ask.cost.x ? maxAffordableX(game, viewer, ask.cost, cards) : 0
  const [x, setX] = useState(max)
  const status = affordable(game, viewer, ask.cost, cards, x)
  const pool = game.players[viewer].pool ?? emptyPool()
  const missing = shortfall(pool, ask.cost, x)
  const go = (autoTap: boolean) => {
    dispatch({ ...ask.action, autoTap, ...(ask.cost.x ? { x } : {}) })
    onDone()
  }
  return (
    <div data-testid="pay-bar" className="absolute inset-x-2 top-1/2 z-40 mx-auto flex max-w-3xl -translate-y-1/2 flex-wrap items-center gap-2 rounded-xl bg-slate-900/95 px-3 py-2 text-sm text-slate-100 shadow-2xl ring-1 ring-indigo-400/70">
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        <b>{ask.what}</b> costs <CostSymbols cost={formatCost(ask.cost)} x={ask.cost.x ? x : undefined} />.
        {status === 'no' ? (
          <span className="text-red-300">
            Not enough mana{needsMana(missing) ? <> — need <CostSymbols cost={formatCost(missing)} /> more</> : ''}.
          </span>
        ) : status === 'tap' ? (
          <span className="text-slate-300">Not all of it is floating.</span>
        ) : null}
      </span>
      {ask.cost.x > 0 && (
        <label className="flex items-center gap-1">
          X
          <button type="button" aria-label="Less X" className={`${sheetBtn} min-w-11 px-2`} onClick={() => setX(Math.max(0, x - 1))}>
            −
          </button>
          <span data-testid="x-value" className="min-w-6 text-center text-lg font-bold tabular-nums">
            {x}
          </span>
          <button type="button" aria-label="More X" className={`${sheetBtn} min-w-11 px-2`} onClick={() => setX(Math.min(Math.max(max, 0), x + 1))}>
            +
          </button>
        </label>
      )}
      {status === 'pool' && (
        <button type="button" className={sheetPrimary} onClick={() => go(false)}>
          Cast
        </button>
      )}
      {status === 'tap' && (
        <button type="button" data-testid="tap-and-cast" className={sheetPrimary} onClick={() => go(true)}>
          Tap lands for it
        </button>
      )}
      <button type="button" className={sheetBtn} onClick={onDone}>
        Cancel
      </button>
    </div>
  )
}

export { parseCost }
