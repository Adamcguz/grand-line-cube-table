import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { type Card, COLORS } from '../engine/cards'
import { BASIC_NAMES, mainCount, sideboard } from '../engine/deck'
import { type GameState, bottomCount } from '../engine/game'
import { type Match, score, sideboardChanges, winsNeeded } from '../engine/match'
import { CardImage } from '../components/CardImage'
import { CardZoom } from '../components/CardZoom'
import { InstanceFace } from '../components/table/CardView'
import { Table } from '../components/table/Table'
import { useGameStore } from '../store/useGameStore'

const btn = 'min-h-11 rounded-lg px-3 font-medium'
const primary = 'min-h-12 rounded-xl bg-amber-400 px-6 text-lg font-semibold text-slate-950 hover:bg-amber-300 disabled:opacity-40'

export function Play() {
  const match = useGameStore((s) => s.match)
  if (!match) return <Navigate to="/play/new" replace />
  if (match.stage === 'sideboarding') return <Sideboarding match={match} />
  if (match.stage === 'done') return <MatchDone match={match} />
  const g = match.game
  if (g.screen === 'pass') return <PassScreen match={match} />
  if (g.stage === 'choosePlayDraw') return <ChoosePlayDraw match={match} />
  if (g.stage === 'mulligan') return <Mulligan game={g} />
  return <Table game={g} />
}

function ScoreLine({ match }: { match: Match }) {
  if (match.practice) return null
  const [a, b] = score(match)
  return (
    <p data-testid="match-score" className="text-sm text-slate-400">
      {match.players[0]!.name} {a} – {b} {match.players[1]!.name} · best of {match.bestOf}
    </p>
  )
}

/** Shown whenever the computer changes hands. Renders no card images at all. */
function PassScreen({ match }: { match: Match }) {
  const { dispatch } = useGameStore()
  const g = match.game
  const name = g.players[g.holder].name
  return (
    <main data-testid="pass-screen" className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm uppercase tracking-widest text-slate-500">{g.passReason}</p>
      <h1 className="text-3xl font-bold text-amber-300">Pass the computer to {name}</h1>
      <ScoreLine match={match} />
      <button type="button" onClick={() => dispatch({ type: 'game/ready' })} className={primary}>
        I’m {name} — ready
      </button>
      <Link to="/" className={`${btn} flex items-center bg-slate-800 text-slate-200`}>
        Home
      </Link>
    </main>
  )
}

function ChoosePlayDraw({ match }: { match: Match }) {
  const { dispatch } = useGameStore()
  const g = match.game
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-sm uppercase tracking-widest text-slate-500">Game {match.games.length + 1}</p>
      <h1 className="text-2xl font-bold text-amber-300">{g.players[g.chooser].name}, play or draw?</h1>
      <ScoreLine match={match} />
      <div className="flex gap-3">
        <button type="button" className={primary} onClick={() => dispatch({ type: 'game/choosePlayDraw', play: true })}>
          Play first
        </button>
        <button type="button" className={`${primary} bg-slate-200`} onClick={() => dispatch({ type: 'game/choosePlayDraw', play: false })}>
          Draw first
        </button>
      </div>
    </main>
  )
}

/** London mulligan helper for the player holding the computer. */
function Mulligan({ game }: { game: GameState }) {
  const { dispatch } = useGameStore()
  const me = game.holder
  const hand = game.players[me].zones.hand
  const need = bottomCount(game, me)
  const [bottom, setBottom] = useState<string[]>([])
  const toggle = (iid: string) => setBottom(bottom.includes(iid) ? bottom.filter((i) => i !== iid) : bottom.length < need ? [...bottom, iid] : bottom)
  const mulls = game.players[me].mulligans
  return (
    <main data-testid="mulligan" className="flex h-dvh flex-col gap-2 overflow-hidden p-3">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-amber-300">{game.players[me].name}’s opening hand</h1>
        <span className="text-sm text-slate-400">
          {game.starter === me ? 'You’re on the play' : 'You’re on the draw'} · {mulls ? `${mulls} mulligan${mulls > 1 ? 's' : ''}` : 'no mulligans'}
          {game.freeMulligan && ' · first mulligan is free'}
        </span>
      </header>
      {need > 0 && (
        <p className="text-sm text-amber-200">
          Tap {need} card{need > 1 ? 's' : ''} to put on the bottom ({bottom.length}/{need}).
        </p>
      )}
      <div className="flex min-h-0 flex-1 items-center justify-center gap-2 overflow-x-auto">
        {hand.map((iid) => (
          <button
            key={iid}
            type="button"
            onClick={() => need && toggle(iid)}
            aria-pressed={bottom.includes(iid)}
            style={{ width: 'min(calc((100vw - 5rem) / 7), calc(min(60vh, 100%) * 0.7145))' }}
            className={`aspect-[488/683] shrink-0 rounded-[5%] ${bottom.includes(iid) ? 'opacity-40 ring-4 ring-red-500' : ''}`}
          >
            <InstanceFace c={game.cards[iid]!} visible />
          </button>
        ))}
      </div>
      <div className="flex justify-center gap-3">
        <button type="button" className={primary} disabled={bottom.length !== need} onClick={() => dispatch({ type: 'game/keep', bottom })}>
          Keep {hand.length - need}
        </button>
        <button type="button" className={`${primary} bg-slate-200`} onClick={() => { setBottom([]); dispatch({ type: 'game/mulligan' }) }}>
          Mulligan
        </button>
      </div>
    </main>
  )
}

function Sideboarding({ match }: { match: Match }) {
  const { dispatch, cards } = useGameStore()
  const [zoom, setZoom] = useState<Card | null>(null)
  const last = match.games.at(-1)
  const p = match.sideboarder
  const pl = match.players[p]!
  if (!match.sideboardGate) {
    return (
      <main data-testid="sideboard-gate" className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        {last && last.winner !== null && <p className="text-lg text-slate-200">Game {match.games.length}: {match.players[last.winner]!.name} wins.</p>}
        <ScoreLine match={match} />
        <h1 className="text-3xl font-bold text-amber-300">Sideboarding — pass the computer to {pl.name}</h1>
        <button type="button" className={primary} onClick={() => dispatch({ type: 'match/sideboardReady' })}>
          I’m {pl.name} — show my deck
        </button>
      </main>
    )
  }
  const d = pl.current
  const toCards = (nums: string[]) => nums.map((n) => cards[n]).filter((c): c is Card => !!c).sort((a, b) => a.manaValue - b.manaValue || a.name.localeCompare(b.name))
  const changes = sideboardChanges(pl, cards)
  const move = (num: string, to: 'main' | 'side') => dispatch({ type: 'match/sideboard', player: p, action: { type: 'deck/move', num, to } })
  const grid = (list: Card[], to: 'main' | 'side', testId: string) => (
    <div data-testid={testId} className="grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5">
      {list.map((c) => (
        <div key={c.num} className="flex flex-col gap-0.5">
          <CardImage card={c} onClick={() => setZoom(c)} />
          <button type="button" className="min-h-11 rounded-md bg-slate-800 text-xs text-slate-200" onClick={() => move(c.num, to)}>
            {to === 'side' ? 'To sideboard' : 'To deck'}
          </button>
        </div>
      ))}
    </div>
  )
  return (
    <main data-testid="sideboarding" className="flex h-dvh flex-col gap-2 overflow-hidden p-3">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-amber-300">{pl.name}: sideboarding</h1>
        <span className="text-sm text-slate-300">{mainCount(d)} cards</span>
        <ScoreLine match={match} />
        <span className="flex-1" />
        <button type="button" className={`${btn} bg-amber-400 font-semibold text-slate-950`} onClick={() => dispatch({ type: 'match/sideboardDone', player: p })}>
          {p === 0 && match.players.length > 1 ? 'Done — next player' : `Start game ${match.games.length + 1}`}
        </button>
      </header>
      <p data-testid="sideboard-changes" className="text-sm text-slate-300">
        Changes: {changes.length ? changes.join(', ') : 'none'}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {COLORS.map((c) => (
          <span key={c} className="flex items-center gap-0.5 rounded-lg bg-slate-900 px-1 text-sm text-slate-200">
            <button type="button" aria-label={`Remove ${BASIC_NAMES[c]}`} className="size-11" onClick={() => dispatch({ type: 'match/sideboard', player: p, action: { type: 'deck/setBasic', color: c, count: d.basics[c] - 1 } })}>
              −
            </button>
            {d.basics[c]} {BASIC_NAMES[c]}
            <button type="button" aria-label={`Add ${BASIC_NAMES[c]}`} className="size-11" onClick={() => dispatch({ type: 'match/sideboard', player: p, action: { type: 'deck/setBasic', color: c, count: d.basics[c] + 1 } })}>
              +
            </button>
          </span>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        <section className="min-h-0 overflow-y-auto">
          <h2 className="mb-1 text-sm font-semibold text-slate-200">Deck ({d.main.length})</h2>
          {grid(toCards(d.main), 'side', 'sb-main')}
        </section>
        <section className="min-h-0 overflow-y-auto">
          <h2 className="mb-1 text-sm font-semibold text-slate-200">Sideboard ({sideboard(d).length})</h2>
          {grid(toCards(sideboard(d)), 'main', 'sb-side')}
        </section>
      </div>
      <CardZoom card={zoom} onClose={() => setZoom(null)} />
    </main>
  )
}

function MatchDone({ match }: { match: Match }) {
  const { leave } = useGameStore()
  const navigate = useNavigate()
  const [a, b] = score(match)
  const winner = a >= winsNeeded(match) ? match.players[0] : b >= winsNeeded(match) ? match.players[1] : undefined
  return (
    <main data-testid="match-done" className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-3xl font-bold text-amber-300">{match.practice ? 'Practice over' : `${winner?.name ?? 'Nobody'} wins the match`}</h1>
      <ScoreLine match={match} />
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" className={primary} onClick={() => { leave(); navigate('/play/new') }}>
          New match
        </button>
        <button type="button" className={`${btn} bg-slate-800 text-slate-200`} onClick={() => { leave(); navigate('/') }}>
          Home
        </button>
      </div>
      <details className="max-h-[50vh] w-full max-w-xl overflow-y-auto text-left text-sm text-slate-400">
        <summary className="cursor-pointer text-slate-300">Last game’s log</summary>
        <ol className="mt-1 flex flex-col gap-0.5">
          {match.game.log.map((l, i) => (
            <li key={i}>{l.text}</li>
          ))}
        </ol>
      </details>
    </main>
  )
}
