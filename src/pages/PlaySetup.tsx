import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { isTestDeck, mainCount } from '../engine/deck'
import { useDeckStore } from '../store/useDeckStore'
import { useGameStore } from '../store/useGameStore'

const btn = 'min-h-11 rounded-lg px-3 font-medium'
const chip = (on: boolean) => `${btn} border text-left ${on ? 'border-amber-400 bg-amber-400/15 text-amber-100' : 'border-slate-700 bg-slate-900 text-slate-300'}`

/** Choose two locked decks for a match, or one deck for a Practice table. */
export function PlaySetup() {
  const entries = useDeckStore((s) => s.entries)
  const decks = useMemo(() => entries.map((e) => e.deck), [entries])
  const { newMatch, match } = useGameStore()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const practiceId = params.get('practice')
  const locked = decks.filter((d) => d.locked)
  const [a, setA] = useState<string | null>(locked[0]?.id ?? null)
  const [b, setB] = useState<string | null>(locked[1]?.id ?? null)
  const [bestOf, setBestOf] = useState<1 | 3>(3)
  const [free, setFree] = useState(false)
  const [handoffs, setHandoffs] = useState(true)
  const [enforce, setEnforce] = useState(true)
  const inProgress = match && match.stage !== 'done'

  const start = (ids: string[]) => {
    if (inProgress && !window.confirm('Start a new match? The match in progress will be replaced.')) return
    const chosen = ids.map((id) => decks.find((d) => d.id === id)).filter((d) => !!d)
    if (!chosen.length) return
    newMatch(chosen, bestOf, free, handoffs, enforce)
    navigate('/play')
  }

  if (practiceId) {
    const d = decks.find((x) => x.id === practiceId)
    return (
      <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-2xl font-bold text-amber-300">Practice with {d?.name ?? 'this deck'}</h1>
        <p className="text-slate-400">A one-player table to test draws, mulligans and lines. No opponent and no pass screens.</p>
        <button type="button" disabled={!d} className="min-h-12 rounded-xl bg-amber-400 px-6 text-lg font-semibold text-slate-950" onClick={() => d && start([d.id])}>
          Start practice
        </button>
        <Link to="/decks" className={`${btn} flex items-center bg-slate-800 text-slate-200`}>
          Back to decks
        </Link>
      </main>
    )
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-3 px-4 py-3">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold text-amber-300">New match</h1>
        <span className="flex-1" />
        {inProgress && (
          <Link to="/play" className={`${btn} flex items-center bg-amber-400 text-slate-950`}>
            Resume match
          </Link>
        )}
        <Link to="/" className={`${btn} flex items-center bg-slate-800 text-slate-200`}>
          Home
        </Link>
      </header>
      {locked.length < 2 ? (
        <p className="text-slate-300">
          A match needs two locked decks. You have {locked.length}. Lock decks in <Link to="/decks" className="text-amber-300 underline">Decks</Link>, or use Practice from a deck.
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {([['Player 1', a, setA], ['Player 2', b, setB]] as const).map(([label, value, setValue]) => (
              <fieldset key={label} className="flex flex-col gap-1.5">
                <legend className="mb-1 text-sm text-slate-400">{label}</legend>
                {locked.map((d) => (
                  <button key={d.id} type="button" aria-pressed={value === d.id} onClick={() => setValue(d.id)} className={chip(value === d.id)}>
                    {d.owner} — {d.name} <span className="text-xs text-slate-400">({mainCount(d)}){isTestDeck(d) ? ' · Test deck' : ''}</span>
                  </button>
                ))}
              </fieldset>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-slate-400">Match:</span>
            <button type="button" className={chip(bestOf === 1)} onClick={() => setBestOf(1)}>
              Best of 1
            </button>
            <button type="button" className={chip(bestOf === 3)} onClick={() => setBestOf(3)}>
              Best of 3
            </button>
            <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} className="size-5" />
              Free first mulligan (house rule)
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300" title="After a spell or an attack, the computer goes to the other player so they can respond or block.">
              <input type="checkbox" data-testid="setup-handoffs" checked={handoffs} onChange={(e) => setHandoffs(e.target.checked)} className="size-5" />
              Automatic hand-offs
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300" title="Spells and abilities are paid from your floating mana; without enough, they can't be cast.">
              <input type="checkbox" data-testid="setup-enforce-mana" checked={enforce} onChange={(e) => setEnforce(e.target.checked)} className="size-5" />
              Enforce mana costs
            </label>
          </div>
          <button
            type="button"
            disabled={!a || !b || a === b}
            onClick={() => a && b && start([a, b])}
            className="min-h-12 rounded-xl bg-amber-400 px-6 text-lg font-semibold text-slate-950 disabled:opacity-40 sm:self-start"
          >
            Start match
          </button>
          {a === b && <p className="text-sm text-red-300">Choose two different decks.</p>}
        </>
      )}
    </main>
  )
}
