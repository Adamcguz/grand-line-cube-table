import { useMemo, useState } from 'react'
import { canAttack, canBlock, castableNow, derived } from '../../engine/abilities/engine'
import { type GameState, type P, handoffsOn, other, turnHolder } from '../../engine/game'
import { useGameStore } from '../../store/useGameStore'
import type { Highlight } from './CardView'

const btn = 'min-h-11 rounded-lg px-3 text-sm font-semibold'

export type AttackPlan = Record<string, 'player' | string>
export type BlockPlan = Record<string, string>

/**
 * Tap-to-declare combat (Milestone 7). The table keeps the plan while the player taps cards;
 * nothing reaches the game until they confirm.
 */
export function useCombat(game: GameState, viewer: P) {
  const cards = useGameStore((s) => s.cards)
  const [attacks, setAttacks] = useState<AttackPlan>({})
  const [blocks, setBlocks] = useState<BlockPlan>({})
  const [selected, setSelected] = useState<string | null>(null)

  const playing = game.stage === 'playing' && !game.pending && game.screen === 'table'
  const mode: 'attack' | 'block' | null =
    playing && game.phase === 'combat' && !game.combatStep && !game.combat.attacks.length && viewer === turnHolder(game)
      ? 'attack'
      : playing && game.combatStep === 'blocks' && (game.solo || !handoffsOn(game) || viewer === other(game.active))
        ? 'block'
        : null

  // Reset the plan whenever the mode changes.
  const modeKey = `${mode}:${game.turn}`
  const [lastKey, setLastKey] = useState(modeKey)
  if (lastKey !== modeKey) {
    setLastKey(modeKey)
    setAttacks({})
    setBlocks({})
    setSelected(null)
  }

  const defender = other(game.active)
  const walkers = useMemo(
    () => game.players[defender].zones.battlefield.filter((i) => /Planeswalker/.test(derived(game, i, cards).types)),
    [game, defender, cards],
  )
  const hints = useMemo(() => {
    const window = (game.response && game.response.reason === 'spell' && game.holder !== game.response.asker) || mode === 'block'
    return new Set(window && game.screen === 'table' ? castableNow(game, viewer, cards) : [])
  }, [game, viewer, cards, mode])

  /** A card was tapped: true if combat used the tap (otherwise the card zooms). */
  const tap = (iid: string): boolean => {
    if (mode === 'attack') {
      if (canAttack(game, iid, cards) || attacks[iid]) {
        if (attacks[iid] && selected === iid) {
          const { [iid]: _gone, ...rest } = attacks
          void _gone
          setAttacks(rest)
          setSelected(null)
        } else {
          setAttacks({ ...attacks, [iid]: attacks[iid] ?? 'player' })
          setSelected(iid)
        }
        return true
      }
      if (selected && walkers.includes(iid)) {
        setAttacks({ ...attacks, [selected]: iid })
        return true
      }
      return false
    }
    if (mode === 'block') {
      const mine = game.cards[iid]?.controller === viewer || game.solo
      if (mine && (canBlock(game, iid, cards) || blocks[iid])) {
        if (blocks[iid] && selected === iid) {
          const { [iid]: _gone, ...rest } = blocks
          void _gone
          setBlocks(rest)
          setSelected(null)
        } else setSelected(iid)
        return true
      }
      if (selected && game.combat.attacks.some((a) => a.iid === iid)) {
        setBlocks({ ...blocks, [selected]: iid })
        setSelected(null)
        return true
      }
      return false
    }
    return false
  }

  /** The other player's name chip was tapped: the selected attacker goes at the player. */
  const tapPlayer = () => {
    if (mode === 'attack' && selected) setAttacks({ ...attacks, [selected]: 'player' })
  }

  const highlight = (iid: string): Highlight => {
    if (hints.has(iid)) return 'hint'
    if (mode === 'attack') {
      if (attacks[iid]) return 'chosen'
      if (selected && walkers.includes(iid)) return 'target'
      if (canAttack(game, iid, cards)) return 'can'
    }
    if (mode === 'block') {
      if (blocks[iid] || selected === iid) return 'chosen'
      if (selected && game.combat.attacks.some((a) => a.iid === iid)) return 'target'
      if ((game.cards[iid]?.controller === viewer || game.solo) && canBlock(game, iid, cards)) return 'can'
    }
    return undefined
  }

  /** Arrows for the plan (drawn before it's confirmed). */
  const planned = {
    attacks: Object.entries(attacks).map(([iid, target]) => ({ iid, target })),
    blocks: Object.entries(blocks).map(([iid, blocking]) => ({ iid, blocking })),
  }

  return { mode, attacks, blocks, selected, setAttacks, setBlocks, setSelected, tap, tapPlayer, highlight, planned, walkers, hints }
}

export function CombatBar({ game, combat, short }: { game: GameState; combat: ReturnType<typeof useCombat>; short: boolean }) {
  const { dispatch } = useGameStore()
  const cards = useGameStore((s) => s.cards)
  const { mode, attacks, blocks, setAttacks, setBlocks, setSelected } = combat
  if (!mode) return null
  const opp = game.players[other(game.active)].name
  const nA = Object.keys(attacks).length
  const nB = Object.keys(blocks).length
  const eligible = game.players[game.active].zones.battlefield.filter((i) => canAttack(game, i, cards))

  const confirmAttacks = (list: AttackPlan) =>
    dispatch({
      type: 'game/declareAttackers',
      attacks: Object.entries(list).map(([iid, target]) => ({ iid, target, noTap: derived(game, iid, cards).keywords.includes('vigilance') })),
    })

  return (
    <div
      data-testid={mode === 'attack' ? 'attack-bar' : 'block-bar'}
      // In the layout, between your battlefield and your bar, so it never covers your life or library (Milestone 8).
      className={`z-30 mx-2 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-xl bg-slate-900/95 px-3 ${short ? 'py-0.5' : 'py-1.5'} text-sm text-slate-100 shadow-2xl ring-1 ring-amber-400/60`}
    >
      {mode === 'attack' ? (
        <>
          <span className="min-w-0 flex-1">
            <b className="text-amber-300">Declare attackers.</b>{' '}
            {eligible.length || nA
              ? combat.walkers.length
                ? `Tap creatures to attack ${opp}; tap a planeswalker to send the selected one there.`
                : `Tap creatures to attack ${opp}.`
              : 'No creature can attack.'}
          </span>
          {eligible.length > 0 && (
            <button type="button" className={`${btn} bg-slate-700`} onClick={() => setAttacks(Object.fromEntries(eligible.map((i) => [i, attacks[i] ?? 'player'])))}>
              All attack
            </button>
          )}
          {nA > 0 && (
            <button type="button" className={`${btn} bg-slate-800`} onClick={() => { setAttacks({}); setSelected(null) }}>
              Clear
            </button>
          )}
          <button type="button" className={`${btn} bg-slate-800`} onClick={() => confirmAttacks({})}>
            No attacks
          </button>
          <button type="button" disabled={!nA} className={`${btn} bg-red-600 text-white disabled:opacity-40`} onClick={() => confirmAttacks(attacks)}>
            Attack{nA ? ` (${nA})` : ''}
          </button>
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1">
            <b className="text-sky-300">Declare blockers.</b> {short ? 'Tap a blocker, then its attacker.' : 'Tap one of your creatures, then the attacker it blocks. You can cast instants first.'}
          </span>
          <button type="button" className={`${btn} bg-slate-800`} onClick={() => dispatch({ type: 'game/declareBlockers', blocks: [] })}>
            No blocks
          </button>
          <button
            type="button"
            disabled={!nB}
            className={`${btn} bg-sky-600 text-white disabled:opacity-40`}
            onClick={() => {
              dispatch({ type: 'game/declareBlockers', blocks: Object.entries(blocks).map(([iid, blocking]) => ({ iid, blocking })) })
              setBlocks({})
            }}
          >
            Block{nB ? ` (${nB})` : ''}
          </button>
        </>
      )}
    </div>
  )
}
