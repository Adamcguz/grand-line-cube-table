import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { Card } from '../engine/cards'
import { type DraftState, topColors } from '../engine/draft'
import { CardZoom } from '../components/CardZoom'
import { ColorCount, PoolView } from '../components/PoolView'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useDraftStore } from '../store/useDraftStore'
import { useDeckStore } from '../store/useDeckStore'

const btn = 'min-h-11 rounded-lg px-3 font-medium'

/**
 * After the draft: bot pools are open to everyone. A human's pool sits behind its own
 * "pass to …" step, the same as during the draft, so players don't see each other's picks.
 */
export function DraftDone({ draft }: { draft: DraftState }) {
  const cards = useDraftStore((s) => s.cards)
  const createFromDraft = useDeckStore((s) => s.createFromDraft)
  const navigate = useNavigate()
  const [seat, setSeat] = useState<number | null>(null)
  const [revealed, setRevealed] = useState<number | null>(null)
  const [zoom, setZoom] = useState<Card | null>(null)
  const short = useMediaQuery('(max-height: 640px)')

  const chosen = seat === null ? null : (draft.seats[seat] ?? null)
  const pool = (chosen?.picks ?? []).map((n) => cards[n]).filter((c): c is Card => !!c)
  const hidden = chosen?.kind === 'human' && revealed !== seat

  const choose = (i: number) => {
    setSeat(i)
    setRevealed(null)
  }

  return (
    <main data-testid="draft-done" className="flex h-dvh flex-col overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 px-3 py-1">
        <h1 className="font-semibold text-amber-300">Draft complete</h1>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => {
            createFromDraft(draft)
            navigate('/decks')
          }}
          className={`${btn} bg-amber-400 font-semibold text-slate-950 hover:bg-amber-300`}
        >
          Build decks
        </button>
        <Link to="/draft/new" className={`${btn} flex items-center bg-slate-800 text-slate-200 hover:bg-slate-700`}>
          New draft
        </Link>
        <Link to="/" className={`${btn} flex items-center bg-slate-800 text-slate-200 hover:bg-slate-700`}>
          Home
        </Link>
      </header>
      <nav aria-label="Seats" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-800 px-2 py-1">
        {draft.seats.map((s, i) => (
          <button
            key={i}
            type="button"
            onClick={() => choose(i)}
            className={`${btn} shrink-0 ${seat === i ? 'bg-slate-700 text-slate-50' : 'bg-slate-900 text-slate-300'}`}
          >
            {s.name}
            <span className="ml-1 text-xs text-slate-400">
              {s.kind === 'bot' ? `bot · ${topColors(s.picks, cards).join('')}` : `${s.picks.length} cards`}
            </span>
          </button>
        ))}
      </nav>

      <section className="min-h-0 flex-1 overflow-auto">
        {chosen === null ? (
          <p className="p-4 text-slate-400">Pick a seat to see its pool. Human pools ask for their owner first.</p>
        ) : hidden ? (
          <div data-testid="pool-pass" className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
            <p className="text-lg text-slate-200">Pass the computer to {chosen.name}.</p>
            <button
              type="button"
              onClick={() => setRevealed(seat)}
              className="min-h-12 rounded-xl bg-amber-400 px-6 font-semibold text-slate-950 hover:bg-amber-300"
            >
              I’m {chosen.name} — show my pool
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 px-3 pt-2">
              <h2 className="text-sm font-semibold text-slate-200">
                {chosen.name}’s pool ({pool.length})
              </h2>
              <ColorCount cards={pool} />
            </div>
            <PoolView cards={pool} onZoom={setZoom} cardWidth={short ? 84 : 120} />
          </>
        )}
      </section>
      <CardZoom card={zoom} onClose={() => setZoom(null)} />
    </main>
  )
}
