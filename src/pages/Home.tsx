import { Link } from 'react-router-dom'
import { useDraftStore } from '../store/useDraftStore'
import { useGameStore } from '../store/useGameStore'

export function Home() {
  const draft = useDraftStore((s) => s.draft)
  const match = useGameStore((s) => s.match)
  const matchOn = match && match.stage !== 'done'
  const inProgress = draft && draft.screen !== 'done'
  const tiles = [
    { to: '/cards', title: 'Card Browser', blurb: 'Search all 540 cards', ready: true },
    inProgress
      ? {
          to: '/draft',
          title: 'Resume draft',
          blurb: `Pack ${draft.round + 1}, pick ${draft.pick + 1}`,
          ready: true,
        }
      : { to: '/draft/new', title: 'Draft', blurb: 'Booster draft vs. bots', ready: true },
    { to: '/decks', title: 'Decks', blurb: 'Build from your pool', ready: true },
    matchOn
      ? { to: '/play', title: 'Resume match', blurb: match.practice ? 'Practice table' : `Game ${match.games.length + 1}`, ready: true }
      : { to: '/play/new', title: 'Play', blurb: 'Pass-and-play table', ready: true },
  ]
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-center gap-6 px-6 py-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-amber-300">Grand Line Cube Table</h1>
        <p className="mt-1 text-slate-400">Draft, build and play the One Piece cube on one device.</p>
      </header>
      <nav className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t) =>
          t.ready ? (
            <Link
              key={t.to}
              to={t.to}
              className="flex min-h-24 flex-col justify-between rounded-xl border border-amber-400/40 bg-slate-900 p-4 hover:bg-slate-800"
            >
              <span className="text-lg font-semibold text-slate-100">{t.title}</span>
              <span className="text-sm text-slate-400">{t.blurb}</span>
            </Link>
          ) : (
            <div
              key={t.to}
              aria-disabled="true"
              className="flex min-h-24 flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/50 p-4 opacity-60"
            >
              <span className="text-lg font-semibold text-slate-300">{t.title}</span>
              <span className="text-sm text-slate-500">Coming soon</span>
            </div>
          ),
        )}
      </nav>
      {draft?.screen === 'done' && (
        <Link to="/draft" className="self-start text-sm text-amber-300 underline underline-offset-4">
          See the last draft’s pools
        </Link>
      )}
    </main>
  )
}
