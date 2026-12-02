import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { type Deck, isTestDeck, mainCount, parseDeckText } from '../engine/deck'
import { useDeckStore } from '../store/useDeckStore'

const btn = 'min-h-11 rounded-lg px-3 font-medium'

/** Saved decks. No card faces here: each deck opens through a "pass to its owner" gate. */
export function Decks() {
  const entries = useDeckStore((s) => s.entries)
  const remove = useDeckStore((s) => s.remove)
  const navigate = useNavigate()
  const [gate, setGate] = useState<Deck | null>(null)
  const [importing, setImporting] = useState(false)
  const [testing, setTesting] = useState(false)

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-3 px-4 py-3">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold text-amber-300">Decks</h1>
        <span className="flex-1" />
        <button type="button" data-testid="new-test-deck" onClick={() => setTesting(true)} className={`${btn} bg-slate-800 text-slate-200 hover:bg-slate-700`}>
          New test deck
        </button>
        <button type="button" onClick={() => setImporting(true)} className={`${btn} bg-slate-800 text-slate-200 hover:bg-slate-700`}>
          Import deck
        </button>
        <Link to="/" className={`${btn} flex items-center bg-slate-800 text-slate-200 hover:bg-slate-700`}>
          Home
        </Link>
      </header>

      {entries.length === 0 ? (
        <p className="text-slate-400">
          No decks yet. Finish a <Link to="/draft/new" className="text-amber-300 underline">draft</Link> and press Build decks, or import a list.
        </p>
      ) : (
        <ul data-testid="deck-list" className="flex flex-col gap-2">
          {entries.map(({ deck }) => (
            <li key={deck.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-100">
                  {deck.name}
                  {isTestDeck(deck) && <span className="ml-2 rounded bg-violet-500/25 px-1.5 py-0.5 text-xs font-medium text-violet-200">Test deck</span>}
                </p>
                <p className="text-sm text-slate-400">
                  {deck.owner} · {deck.locked ? `🔒 Locked · ${mainCount(deck)} cards` : `Building · ${mainCount(deck)} / 40`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGate(deck)}
                className={`${btn} bg-amber-400 text-slate-950 hover:bg-amber-300`}
              >
                Open
              </button>
              <button
                type="button"
                aria-label={`Delete ${deck.name}`}
                onClick={() => window.confirm(`Delete ${deck.name}? This can't be undone.`) && remove(deck.id)}
                className={`${btn} bg-slate-800 text-slate-300 hover:bg-slate-700`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      {gate && (
        <div role="dialog" aria-modal="true" data-testid="deck-gate" className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-slate-950 p-6 text-center">
          <p className="text-sm uppercase tracking-widest text-slate-500">{gate.name}</p>
          <h2 className="text-3xl font-bold text-amber-300">Pass the computer to {gate.owner}</h2>
          <button
            type="button"
            onClick={() => navigate(`/decks/${gate.id}`)}
            className="min-h-12 rounded-xl bg-amber-400 px-8 text-lg font-semibold text-slate-950 hover:bg-amber-300"
          >
            I’m {gate.owner} — open my deck
          </button>
          <button type="button" onClick={() => setGate(null)} className={`${btn} bg-slate-800 text-slate-200`}>
            Cancel
          </button>
        </div>
      )}

      {testing && <TestDeckDialog onClose={() => setTesting(false)} onDone={(id) => navigate(`/decks/${id}`)} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={(id) => navigate(`/decks/${id}`)} />}
    </main>
  )
}

function ImportDialog({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const { importDeck, cardList } = useDeckStore()
  const [owner, setOwner] = useState('')
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const preview = useMemo(() => (text.trim() ? parseDeckText(text, cardList) : null), [text, cardList])
  const found = preview ? preview.main.length + preview.side.length + (preview.companion ? 1 : 0) : 0

  return (
    <div role="dialog" aria-modal="true" aria-label="Import deck" className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3">
      <div className="flex max-h-full w-full max-w-2xl flex-col gap-2 overflow-y-auto rounded-xl bg-slate-900 p-4">
        <h2 className="text-lg font-semibold text-slate-100">Import deck</h2>
        <div className="flex flex-wrap gap-2">
          <input aria-label="Owner" placeholder="Owner (e.g. Adam)" value={owner} onChange={(e) => setOwner(e.target.value)} className="min-h-11 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 text-slate-100" />
          <input aria-label="Deck name" placeholder="Deck name" value={name} onChange={(e) => setName(e.target.value)} className="min-h-11 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 text-slate-100" />
        </div>
        <textarea
          aria-label="Deck list"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'Deck\n1 Card Name\n8 Island\n\nSideboard\n1 Card Name'}
          rows={8}
          className="min-h-32 rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-sm text-slate-100"
        />
        <p className="text-xs text-slate-400">Takes this app’s export or a Draftmancer / MTG Arena export.</p>
        {preview && (
          <p data-testid="import-preview" className="text-sm text-slate-300">
            {found} cards found{preview.companion ? ' (with a companion)' : ''}.
            {preview.unknown.length > 0 && (
              <span className="block text-amber-300">
                Not in the cube, will be skipped: {preview.unknown.join('; ')}
              </span>
            )}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!found}
            onClick={() => {
              const { id } = importDeck(text, owner, name)
              if (id) onDone(id)
            }}
            className={`${btn} bg-amber-400 text-slate-950 disabled:opacity-40`}
          >
            Import
          </button>
          <button type="button" onClick={onClose} className={`${btn} bg-slate-800 text-slate-200`}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}

/** A deck built from the whole cube, to try out cards (Milestone 7). */
function TestDeckDialog({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const createTest = useDeckStore((s) => s.createTest)
  const [owner, setOwner] = useState('')
  const [name, setName] = useState('')
  return (
    <div role="dialog" aria-modal="true" aria-label="New test deck" className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3">
      <div className="flex max-h-full w-full max-w-lg flex-col gap-2 overflow-y-auto rounded-xl bg-slate-900 p-4">
        <h2 className="text-lg font-semibold text-slate-100">New test deck</h2>
        <p className="text-sm text-slate-400">Pick any cards from the whole cube (one of each, 40 cards or more) to try out mechanics. It plays like any other deck, in Practice too.</p>
        <div className="flex flex-wrap gap-2">
          <input aria-label="Owner" placeholder="Owner (e.g. Adam)" value={owner} onChange={(e) => setOwner(e.target.value)} className="min-h-11 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 text-slate-100" />
          <input aria-label="Deck name" placeholder="Deck name" value={name} onChange={(e) => setName(e.target.value)} className="min-h-11 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 text-slate-100" />
        </div>
        <div className="flex gap-2">
          <button type="button" data-testid="create-test-deck" onClick={() => onDone(createTest(owner, name))} className={`${btn} bg-amber-400 text-slate-950`}>
            Create
          </button>
          <button type="button" onClick={onClose} className={`${btn} bg-slate-800 text-slate-200`}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
