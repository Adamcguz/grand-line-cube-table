import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DEFAULT_SETTINGS, type PowerRule } from '../engine/draft'
import { useDraftStore } from '../store/useDraftStore'

const btn = 'min-h-11 rounded-lg px-3 font-medium'
const chip = (on: boolean) =>
  `${btn} border ${on ? 'border-amber-400 bg-amber-400/15 text-amber-200' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'}`

export function DraftSetup() {
  const navigate = useNavigate()
  const { newDraft, draft } = useDraftStore()
  const [names, setNames] = useState<string[]>(['', ''])
  const [seats, setSeats] = useState(DEFAULT_SETTINGS.seats)
  const [powerRule, setPowerRule] = useState<PowerRule>(DEFAULT_SETTINGS.powerRule)
  const [timer, setTimer] = useState(0)

  const humans = names.map((n, i) => n.trim() || `Player ${i + 1}`)
  const minSeats = Math.max(2, humans.length)
  const inProgress = draft && draft.screen !== 'done'

  const start = () => {
    if (inProgress && !window.confirm('Start a new draft? The draft in progress will be replaced.')) return
    newDraft({ ...DEFAULT_SETTINGS, humans, seats: Math.max(seats, minSeats), powerRule, timerSeconds: timer })
    navigate('/draft')
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 px-4 py-4">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-amber-300">New draft</h1>
        <Link to="/" className={`${btn} flex items-center bg-slate-800 text-slate-200 hover:bg-slate-700`}>
          Home
        </Link>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm text-slate-400">Human drafters (1–4)</legend>
          {names.map((n, i) => (
            <div key={i} className="flex gap-2">
              <input
                aria-label={`Drafter ${i + 1} name`}
                value={n}
                placeholder={`Player ${i + 1}`}
                onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))}
                className="min-h-11 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 text-slate-100"
              />
              {names.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove drafter ${i + 1}`}
                  onClick={() => setNames(names.filter((_, j) => j !== i))}
                  className={`${btn} min-w-11 bg-slate-800 text-slate-300 hover:bg-slate-700`}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          {names.length < 4 && (
            <button
              type="button"
              onClick={() => setNames([...names, ''])}
              className={`${btn} self-start bg-slate-800 text-slate-200 hover:bg-slate-700`}
            >
              + Add drafter
            </button>
          )}
        </fieldset>

        <div className="flex flex-col gap-4">
          <fieldset>
            <legend className="mb-1 text-sm text-slate-400">Seats (bots fill the rest)</legend>
            <div className="flex flex-wrap gap-1.5">
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  disabled={n < minSeats}
                  onClick={() => setSeats(n)}
                  className={`${chip(Math.max(seats, minSeats) === n)} min-w-11 disabled:opacity-30`}
                >
                  {n}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1 text-sm text-slate-400">Power rule</legend>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={chip(powerRule === 'maxOnePerRound')} onClick={() => setPowerRule('maxOnePerRound')}>
                Max 1 Power per round
              </button>
              <button type="button" className={chip(powerRule === 'unlimited')} onClick={() => setPowerRule('unlimited')}>
                Unlimited
              </button>
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1 text-sm text-slate-400">Pick timer</legend>
            <div className="flex flex-wrap gap-1.5">
              {[0, 30, 60, 90].map((t) => (
                <button key={t} type="button" className={chip(timer === t)} onClick={() => setTimer(t)}>
                  {t === 0 ? 'Off' : `${t}s`}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </section>

      <p className="text-sm text-slate-400">
        {humans.length} {humans.length === 1 ? 'human' : 'humans'} + {Math.max(seats, minSeats) - humans.length} bots ·
        3 packs of 15 · passing left, right, left.
        {humans.length > 1 && ' A pass screen hides each player’s pack and picks from the others.'}
      </p>
      <button
        type="button"
        onClick={start}
        className="min-h-12 rounded-xl bg-amber-400 px-6 text-lg font-semibold text-slate-950 hover:bg-amber-300 sm:self-start"
      >
        Start draft
      </button>
    </main>
  )
}
