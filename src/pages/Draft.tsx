import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import type { Card } from '../engine/cards'
import { type DraftState, PACK_SIZE, isPowerBlocked, passDirection, passesFrom } from '../engine/draft'
import { CardImage } from '../components/CardImage'
import { CardZoom } from '../components/CardZoom'
import { ColorCount, PoolView } from '../components/PoolView'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useDraftStore } from '../store/useDraftStore'
import { DraftDone } from './DraftDone'

const btn = 'min-h-11 rounded-lg px-3 font-medium'

export function Draft() {
  const draft = useDraftStore((s) => s.draft)
  if (!draft) return <Navigate to="/draft/new" replace />
  if (draft.screen === 'done') return <DraftDone draft={draft} />
  if (draft.screen === 'pass') return <PassScreen draft={draft} />
  return <PickScreen draft={draft} key={`${draft.round}-${draft.pick}-${draft.holder}`} />
}

function packLabel(d: DraftState) {
  return `Pack ${d.round + 1} · Pick ${d.pick + 1} of ${PACK_SIZE}`
}

/** Shown whenever the computer changes hands. Renders no card images at all. */
function PassScreen({ draft }: { draft: DraftState }) {
  const { dispatch, undo, undoSnapshot } = useDraftStore()
  const seat = draft.holder as number
  const name = draft.seats[seat]?.name
  const lastPicker = undoSnapshot ? undoSnapshot.seats[undoSnapshot.holder as number]?.name : null
  return (
    <main data-testid="pass-screen" className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm uppercase tracking-widest text-slate-500">{packLabel(draft)}</p>
      <h1 className="text-3xl font-bold text-amber-300">{name}’s pick</h1>
      <p className="text-lg text-slate-300">Pass the computer to {name}.</p>
      <button
        type="button"
        onClick={() => dispatch({ type: 'draft/ready', seat })}
        className="min-h-12 rounded-xl bg-amber-400 px-8 text-lg font-semibold text-slate-950 hover:bg-amber-300"
      >
        I’m {name} — show my pack
      </button>
      <div className="flex gap-2">
        {lastPicker && (
          <button type="button" onClick={undo} className={`${btn} bg-slate-800 text-slate-200 hover:bg-slate-700`}>
            Undo {lastPicker}’s last pick
          </button>
        )}
        <Link to="/" className={`${btn} flex items-center bg-slate-800 text-slate-200 hover:bg-slate-700`}>
          Home
        </Link>
      </div>
    </main>
  )
}

function useTimer(seconds: number, onExpire: () => void) {
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    if (!seconds) return
    const started = Date.now()
    const id = window.setInterval(() => {
      const remaining = Math.max(0, seconds - Math.floor((Date.now() - started) / 1000))
      setLeft(remaining)
      if (remaining === 0) {
        window.clearInterval(id)
        onExpire()
      }
    }, 250)
    return () => window.clearInterval(id)
    // onExpire is stable for the life of this pick screen (it is keyed by pick).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds])
  return left
}

function PickScreen({ draft }: { draft: DraftState }) {
  const { dispatch, cards, undo, undoSnapshot } = useDraftStore()
  const seat = draft.holder as number
  const me = draft.seats[seat]
  const pack = useMemo(() => (draft.holding[seat] ?? []).map((n) => cards[n]).filter((c): c is Card => !!c), [draft, seat, cards])
  const picks = useMemo(() => (me?.picks ?? []).map((n) => cards[n]).filter((c): c is Card => !!c), [me, cards])
  const [zoom, setZoom] = useState<Card | null>(null)
  const [tab, setTab] = useState<'pack' | 'picks'>('pack')
  const short = useMediaQuery('(max-height: 640px)')
  const solo = draft.seats.filter((s) => s.kind === 'human').length === 1
  const left = useTimer(draft.settings.timerSeconds, () => dispatch({ type: 'draft/autoPick', seat }))

  const blocked = (c: Card) => isPowerBlocked(draft, seat, c.num, cards)
  const pick = (c: Card) => !blocked(c) && dispatch({ type: 'draft/pick', seat, num: c.num })
  // A single click zooms after a short wait, so a double-click can pick instead.
  const clickTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(clickTimer.current), [])
  const onCardClick = (c: Card) => {
    window.clearTimeout(clickTimer.current)
    clickTimer.current = window.setTimeout(() => setZoom(c), 220)
  }
  const onCardDoubleClick = (c: Card) => {
    window.clearTimeout(clickTimer.current)
    pick(c)
  }
  const from = draft.seats[passesFrom(draft, seat)]?.name
  const arrow = passDirection(draft.round) === 1 ? '←' : '→'
  const showPack = !short || tab === 'pack'
  const showPicks = !short || tab === 'picks'

  return (
    <main data-testid="pick-screen" className="flex h-dvh flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-800 px-3 py-1">
        <h1 className="font-semibold text-amber-300">{me?.name}</h1>
        <span data-testid="pick-label" className="text-sm text-slate-300">
          {packLabel(draft)}
        </span>
        <span className="text-xs text-slate-500">
          {arrow} from {from}
        </span>
        {draft.settings.timerSeconds > 0 && (
          <span data-testid="timer" className={`text-sm tabular-nums ${left <= 10 ? 'text-red-400' : 'text-slate-300'}`}>
            ⏱ {left}s
          </span>
        )}
        <span className="flex-1" />
        {short && (
          <div role="tablist" className="flex gap-1">
            <button
              role="tab"
              aria-selected={tab === 'pack'}
              type="button"
              onClick={() => setTab('pack')}
              className={`${btn} ${tab === 'pack' ? 'bg-slate-700 text-slate-50' : 'bg-slate-900 text-slate-400'}`}
            >
              Pack
            </button>
            <button
              role="tab"
              aria-selected={tab === 'picks'}
              type="button"
              onClick={() => setTab('picks')}
              className={`${btn} ${tab === 'picks' ? 'bg-slate-700 text-slate-50' : 'bg-slate-900 text-slate-400'}`}
            >
              My picks ({picks.length})
            </button>
          </div>
        )}
        {solo && undoSnapshot && (
          <button type="button" onClick={undo} className={`${btn} bg-slate-800 text-slate-200 hover:bg-slate-700`}>
            Undo
          </button>
        )}
        <Link to="/" className={`${btn} flex items-center bg-slate-800 text-slate-200 hover:bg-slate-700`}>
          Home
        </Link>
      </header>

      {showPack && (
        <section aria-label="Pack" className="min-h-0 flex-1 overflow-y-auto p-2">
          <p className="mb-1 text-xs text-slate-500">Tap a card to see it whole, then Pick. Double-click picks straight away.</p>
          <div data-testid="pack-grid" className="mx-auto grid max-w-[1400px] grid-cols-5 gap-1.5 sm:grid-cols-8">
            {pack.map((c) => (
              <div key={c.num} className={`relative ${blocked(c) ? 'opacity-40' : ''}`}>
                <CardImage card={c} eager onClick={() => onCardClick(c)} onDoubleClick={() => onCardDoubleClick(c)} />
                {blocked(c) && (
                  <span className="pointer-events-none absolute inset-x-0 bottom-2 mx-auto w-fit rounded bg-slate-950/90 px-1.5 text-[11px] text-amber-300">
                    Power limit
                  </span>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {showPicks && (
        <section
          aria-label="My picks"
          className={`flex min-h-0 flex-col border-t border-slate-800 ${short ? 'flex-1' : 'h-[38vh] shrink-0'}`}
        >
          <div className="flex shrink-0 items-center gap-3 px-3 pt-1">
            <h2 className="text-sm font-semibold text-slate-200">My picks ({picks.length})</h2>
            <ColorCount cards={picks} />
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <PoolView cards={picks} onZoom={setZoom} cardWidth={short ? 84 : 110} />
          </div>
        </section>
      )}

      <CardZoom
        card={zoom}
        onClose={() => setZoom(null)}
        action={
          zoom && pack.some((c) => c.num === zoom.num)
            ? {
                label: 'Pick',
                onClick: () => pick(zoom),
                disabled: blocked(zoom),
                disabledLabel: 'Power limit this round',
              }
            : undefined
        }
      />
    </main>
  )
}
