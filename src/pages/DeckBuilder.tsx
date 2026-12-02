import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { type Card, type CardQuery, CARD_TYPES, COLORS, EMPTY_QUERY, matchesQuery } from '../engine/cards'
import type { DeckZone } from '../engine/actions'
import {
  BASIC_NAMES,
  MIN_DECK,
  type Deck,
  deckProblems,
  deckStats,
  deckWarnings,
  exportDeck,
  isTestDeck,
  mainCount,
  sideboard,
} from '../engine/deck'
import { CardImage } from '../components/CardImage'
import { CardZoom, type ZoomAction } from '../components/CardZoom'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useDeckStore } from '../store/useDeckStore'

const btn = 'min-h-11 rounded-lg px-3 font-medium'

/** Drop where the finger or pointer is; the small companion slot wins over the Deck area around it. */
const dropTarget: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  if (hits.length) return [...hits].sort((a, b) => Number(b.id === 'companion') - Number(a.id === 'companion'))
  return rectIntersection(args)
}
const PIP: Record<string, string> = {
  W: 'bg-amber-100 text-slate-900',
  U: 'bg-sky-500 text-white',
  B: 'bg-zinc-600 text-white',
  R: 'bg-red-500 text-white',
  G: 'bg-green-600 text-white',
}

export function DeckBuilder() {
  const { id = '' } = useParams()
  const deck = useDeckStore((s) => s.entries.find((e) => e.deck.id === id)?.deck)
  if (!deck) return <Navigate to="/decks" replace />
  return <Builder deck={deck} />
}

const CUBE_CAP = 120

function Builder({ deck }: { deck: Deck }) {
  const { cards, dispatch, undo, history } = useDeckStore()
  const short = useMediaQuery('(max-height: 640px)')
  const [zoom, setZoom] = useState<Card | null>(null)
  const [dragging, setDragging] = useState<Card | null>(null)
  const testDeck = isTestDeck(deck)
  const [showFilters, setShowFilters] = useState(testDeck)
  const [showExport, setShowExport] = useState(false)
  const [query, setQuery] = useState<CardQuery>(EMPTY_QUERY)
  const justDragged = useRef(0)

  const toCards = (nums: string[]) => nums.map((n) => cards[n]).filter((c): c is Card => !!c)
  const main = useMemo(() => toCards(deck.main), [deck.main, cards]) // eslint-disable-line react-hooks/exhaustive-deps
  const side = useMemo(() => toCards(sideboard(deck)), [deck, cards]) // eslint-disable-line react-hooks/exhaustive-deps
  const companion = deck.companion ? cards[deck.companion] : undefined
  const problems = deckProblems(deck, cards)
  const warnings = deckWarnings(deck, cards)
  const offenders = new Set(problems.flatMap((p) => p.cards))
  const stats = deckStats(deck, cards)
  const count = mainCount(deck)
  const filtering = query !== EMPTY_QUERY
  // Test decks (Milestone 7): the "sideboard" is the rest of the cube, so show only what matches the search.
  const cubeMatches = useMemo(
    () => (testDeck ? side.filter((c) => !filtering || matchesQuery(c, query)).sort((a, b) => a.manaValue - b.manaValue || a.name.localeCompare(b.name)) : []),
    [testDeck, side, filtering, query],
  )
  const cubeShown = cubeMatches.slice(0, CUBE_CAP)
  const canUndo = (history[deck.id]?.length ?? 0) > 0
  const move = (num: string, to: DeckZone) => dispatch(deck.id, { type: 'deck/move', num, to })

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  )
  const onDragStart = (e: DragStartEvent) => setDragging(cards[String(e.active.id)] ?? null)
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null)
    justDragged.current = Date.now()
    const to = e.over?.id
    if (to === 'main' || to === 'side' || to === 'companion') move(String(e.active.id), to)
  }
  const onCardClick = (c: Card) => {
    if (Date.now() - justDragged.current < 250) return
    setZoom(c)
  }

  const zoomActions = (c: Card): ZoomAction[] => {
    if (deck.locked) return []
    if (deck.main.includes(c.num)) return [{ label: 'To sideboard', onClick: () => move(c.num, 'side') }]
    if (deck.companion === c.num) return [{ label: 'To sideboard', onClick: () => move(c.num, 'side') }]
    if (deck.pool.includes(c.num))
      return [
        { label: 'To deck', onClick: () => move(c.num, 'main') },
        { label: 'Make companion', onClick: () => move(c.num, 'companion') },
      ]
    return []
  }

  const cardWidth = short ? 72 : 108
  const hb = short ? 'min-h-11 rounded-lg px-2 text-sm font-medium' : btn

  return (
    <DndContext sensors={sensors} collisionDetection={dropTarget} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <main data-testid="deck-builder" className="flex h-dvh flex-col overflow-hidden">
        {/* Header */}
        <header className={`flex shrink-0 items-center border-b ${short ? 'gap-x-2 overflow-x-auto' : 'flex-wrap gap-x-3 gap-y-1'} border-slate-800 px-3 py-1`}>
          <input
            aria-label="Deck name"
            defaultValue={deck.name}
            key={deck.name}
            disabled={deck.locked}
            onBlur={(e) => dispatch(deck.id, { type: 'deck/rename', name: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className={`min-h-11 ${short ? 'w-32 text-sm' : 'w-44'} rounded-lg border border-transparent bg-transparent px-2 font-semibold text-amber-300 hover:border-slate-700 focus:border-slate-600 disabled:hover:border-transparent`}
          />
          <span data-testid="main-count" className={`text-sm font-semibold tabular-nums ${count < MIN_DECK ? 'text-red-400' : 'text-slate-200'}`}>
            {count} / {MIN_DECK}
          </span>
          <span className="text-xs text-slate-400" title={`${stats.creatures} creatures · ${stats.spells} spells · ${stats.lands} lands`}>
            {short ? `${stats.creatures}c · ${stats.spells}s · ${stats.lands}L` : `${stats.creatures} creatures · ${stats.spells} spells · ${stats.lands} lands`}
          </span>
          <Pips pips={stats.pips} />
          <Curve curve={stats.curve} />
          <span className="flex-1" />
          {!deck.locked && (
            <button type="button" onClick={() => setShowFilters(!showFilters)} aria-pressed={showFilters} className={`${hb} ${filtering ? 'bg-amber-400/20 text-amber-200' : 'bg-slate-800 text-slate-200'}`}>
              Filters
            </button>
          )}
          {!deck.locked && (
            <button type="button" disabled={!canUndo} onClick={() => undo(deck.id)} className={`${hb} bg-slate-800 text-slate-200 disabled:opacity-40`}>
              Undo
            </button>
          )}
          <button type="button" onClick={() => setShowExport(true)} className={`${hb} bg-slate-800 text-slate-200`}>
            Export
          </button>
          {deck.locked ? (
            <button type="button" data-testid="unlock-button" onClick={() => dispatch(deck.id, { type: 'deck/unlock' })} className={`${hb} bg-slate-700 text-slate-100`}>
              {short ? '🔒 Unlock' : '🔒 Locked — Unlock'}
            </button>
          ) : (
            <button
              type="button"
              data-testid="lock-button"
              disabled={problems.length > 0}
              title={problems.map((p) => p.message).join('\n')}
              onClick={() => dispatch(deck.id, { type: 'deck/lock' })}
              className={`${hb} bg-amber-400 font-semibold text-slate-950 disabled:bg-slate-700 disabled:text-slate-400`}
            >
              Lock deck
            </button>
          )}
          <Link to={`/play/new?practice=${deck.id}`} className={`${hb} flex items-center bg-slate-800 text-slate-200`}>
            Practice
          </Link>
          <Link to="/decks" className={`${hb} flex items-center bg-slate-800 text-slate-200`}>
            Decks
          </Link>
        </header>

        {(problems.length > 0 || warnings.length > 0) && (
          <div data-testid="deck-problems" className="shrink-0 px-3 py-0.5 text-xs">
            {problems.map((p) => (
              <span key={p.message} className="mr-3 text-red-300">
                ⛔ {p.message}
              </span>
            ))}
            {warnings.map((w) => (
              <span key={w} className="mr-3 text-amber-300">
                ⚠ {w}
              </span>
            ))}
          </div>
        )}

        {showFilters && !deck.locked && <FilterBar query={query} setQuery={setQuery} />}

        {/* Deck */}
        <Area id="main" testId="deck-area" className="flex-[11_1_0%]">
          <div className="flex shrink-0 flex-wrap items-center gap-2 px-2 pt-1">
            <h2 className="text-sm font-semibold text-slate-200">
              Deck ({deck.main.length} + {count - deck.main.length} basics)
            </h2>
            <CompanionSlot card={companion} bad={problems.some((p) => p.cards.length > 0)} locked={deck.locked} onZoom={onCardClick} width={short ? 28 : 56} short={short} />
            {short ? <BasicsPopover deck={deck} /> : <Basics deck={deck} />}
          </div>
          <Columns
            list={main}
            width={cardWidth}
            onZoom={onCardClick}
            locked={deck.locked}
            dim={(c) => filtering && !matchesQuery(c, query)}
            bad={(c) => offenders.has(c.num)}
          />
        </Area>

        {/* Sideboard */}
        {testDeck ? (
          <Area id="side" testId="side-area" className="flex-[9_1_0%] border-t border-slate-800">
            <h2 data-testid="cube-heading" className="shrink-0 px-2 pt-1 text-sm font-semibold text-slate-200">
              Cube ({cubeMatches.length} {filtering ? 'matching' : 'cards'}
              {cubeMatches.length > CUBE_CAP ? `, showing ${CUBE_CAP}: refine your search` : ''})
            </h2>
            <Columns list={cubeShown} width={cardWidth} onZoom={onCardClick} locked={deck.locked} dim={() => false} bad={() => false} />
          </Area>
        ) : (
          <Area id="side" testId="side-area" className="flex-[9_1_0%] border-t border-slate-800">
            <h2 className="shrink-0 px-2 pt-1 text-sm font-semibold text-slate-200">Sideboard ({side.length})</h2>
            <Columns list={side} width={cardWidth} onZoom={onCardClick} locked={deck.locked} dim={(c) => filtering && !matchesQuery(c, query)} bad={() => false} />
          </Area>
        )}
      </main>

      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div style={{ width: cardWidth }} className="rotate-2 opacity-90 shadow-2xl">
            <CardImage card={dragging} eager />
          </div>
        )}
      </DragOverlay>

      <CardZoom card={zoom} onClose={() => setZoom(null)} action={zoom ? zoomActions(zoom) : undefined} />
      {showExport && <ExportDialog text={exportDeck(deck, cards)} name={deck.name} onClose={() => setShowExport(false)} />}
    </DndContext>
  )
}

function Area({ id, testId, className, children }: { id: DeckZone; testId: string; className: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <section
      ref={setNodeRef}
      data-testid={testId}
      aria-label={id === 'main' ? 'Deck' : 'Sideboard'}
      className={`flex min-h-0 flex-col ${className} ${isOver ? 'bg-amber-400/5 outline outline-2 -outline-offset-2 outline-amber-400/50' : ''}`}
    >
      {children}
    </section>
  )
}

function CompanionSlot({ card, bad, locked, onZoom, width, short }: { card?: Card; bad: boolean; locked: boolean; onZoom: (c: Card) => void; width: number; short: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'companion' })
  return (
    <div
      ref={setNodeRef}
      data-testid="companion-slot"
      className={`flex items-center gap-1.5 rounded-lg border px-1.5 py-0.5 text-xs ${bad ? 'border-red-500 text-red-300' : isOver ? 'border-amber-400 text-amber-200' : 'border-dashed border-slate-600 text-slate-400'}`}
    >
      {card ? (
        <>
          <div style={{ width }}>
            <DraggableCard card={card} onZoom={onZoom} locked={locked} />
          </div>
          {!short && <span className="max-w-28 truncate">{card.name.split(',')[0]}</span>}
        </>
      ) : (
        <span className={short ? 'px-1 py-0.5' : 'px-1 py-2'}>Companion</span>
      )}
    </div>
  )
}

/** Short screens: basics live behind one button so the deck keeps its height. */
function BasicsPopover({ deck }: { deck: Deck }) {
  const [open, setOpen] = useState(false)
  const total = COLORS.reduce((t, c) => t + deck.basics[c], 0)
  if (deck.locked) return <Basics deck={deck} />
  return (
    <div className="relative">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 rounded-lg bg-slate-800 px-2 text-sm font-medium text-slate-200">
        Basics {total} ▾
      </button>
      {open && (
        <div className="absolute left-0 top-12 z-30 w-[min(92vw,640px)] rounded-xl border border-slate-700 bg-slate-950 p-2 shadow-2xl">
          <Basics deck={deck} />
          <button type="button" onClick={() => setOpen(false)} className="mt-1 min-h-11 rounded-lg bg-slate-800 px-3 text-sm text-slate-200">
            Done
          </button>
        </div>
      )}
    </div>
  )
}

function Basics({ deck }: { deck: Deck }) {
  const dispatch = useDeckStore((s) => s.dispatch)
  if (deck.locked) {
    const list = COLORS.filter((c) => deck.basics[c]).map((c) => `${deck.basics[c]} ${BASIC_NAMES[c]}`)
    return <span className="text-xs text-slate-400">{list.join(' · ') || 'No basics'}</span>
  }
  return (
    <div data-testid="basics" className="flex flex-wrap items-center gap-1">
      {COLORS.map((c) => (
        <div key={c} className="flex items-center rounded-lg bg-slate-900">
          <button
            type="button"
            aria-label={`Remove ${BASIC_NAMES[c]}`}
            onClick={() => dispatch(deck.id, { type: 'deck/setBasic', color: c, count: deck.basics[c] - 1 })}
            className="size-11 text-slate-300 hover:text-white"
          >
            −
          </button>
          <span title={BASIC_NAMES[c]} data-testid={`basic-${c}`} className={`min-w-7 rounded px-1 text-center text-xs font-semibold tabular-nums ${PIP[c]}`}>
            {deck.basics[c]}
          </span>
          <button
            type="button"
            aria-label={`Add ${BASIC_NAMES[c]}`}
            onClick={() => dispatch(deck.id, { type: 'deck/setBasic', color: c, count: deck.basics[c] + 1 })}
            className="size-11 text-slate-300 hover:text-white"
          >
            +
          </button>
        </div>
      ))}
      <button type="button" onClick={() => dispatch(deck.id, { type: 'deck/autoLands' })} className={`${btn} bg-slate-800 text-sm text-slate-200`}>
        Auto lands
      </button>
    </div>
  )
}

function Columns({
  list,
  width,
  onZoom,
  locked,
  dim,
  bad,
}: {
  list: Card[]
  width: number
  onZoom: (c: Card) => void
  locked: boolean
  dim: (c: Card) => boolean
  bad: (c: Card) => boolean
}) {
  const height = width * (683 / 488)
  const peek = Math.round(height * 0.17)
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="flex gap-1.5 p-2">
        {Array.from({ length: 8 }, (_, mv) => {
          const col = list
            .filter((c) => Math.min(7, c.manaValue) === mv)
            .sort((a, b) => a.color.localeCompare(b.color) || a.name.localeCompare(b.name))
          return (
            <section key={mv} style={{ width }} className="shrink-0">
              <h3 className="mb-0.5 text-center text-[11px] text-slate-500">
                {mv === 7 ? '7+' : mv} · {col.length}
              </h3>
              {col.map((c, i) => (
                <div
                  key={c.num}
                  className={`relative ${dim(c) ? 'opacity-25' : ''} ${bad(c) ? 'z-10 rounded-[5%] outline outline-3 outline-red-500' : ''}`}
                  data-offender={bad(c) || undefined}
                  style={{ marginTop: i === 0 ? 0 : -(height - peek) }}
                >
                  <DraggableCard card={c} onZoom={onZoom} locked={locked} />
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}

function DraggableCard({ card, onZoom, locked }: { card: Card; onZoom: (c: Card) => void; locked: boolean }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: card.num, disabled: locked })
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} role={undefined} tabIndex={undefined} className={`touch-manipulation ${isDragging ? 'opacity-30' : ''}`}>
      <CardImage card={card} onClick={() => onZoom(card)} />
    </div>
  )
}

function Pips({ pips }: { pips: Record<string, number> }) {
  return (
    <span className="flex items-center gap-1" aria-label="Color pips">
      {COLORS.filter((c) => (pips[c] ?? 0) > 0).map((c) => (
        <span key={c} className={`rounded px-1 text-[11px] font-semibold tabular-nums ${PIP[c]}`}>
          {c} {Math.round((pips[c] ?? 0) * 10) / 10}
        </span>
      ))}
    </span>
  )
}

function Curve({ curve }: { curve: number[] }) {
  const max = Math.max(1, ...curve)
  return (
    <span className="flex h-7 items-end gap-0.5" aria-label={`Mana curve ${curve.join(', ')}`} title={`Curve: ${curve.join(' / ')}`}>
      {curve.map((n, i) => (
        <span key={i} className="flex w-3 flex-col items-center">
          <span className="w-2.5 rounded-sm bg-amber-400/80" style={{ height: Math.max(1, (n / max) * 18) }} />
          <span className="text-[8px] leading-none text-slate-500">{i === 7 ? '7' : i}</span>
        </span>
      ))}
    </span>
  )
}

function FilterBar({ query, setQuery }: { query: CardQuery; setQuery: (q: CardQuery) => void }) {
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const chip = (on: boolean) => `min-h-11 min-w-11 rounded-lg px-2 text-sm ${on ? 'bg-amber-400/25 text-amber-100' : 'bg-slate-900 text-slate-300'}`
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-800 px-2 py-1">
      <input
        aria-label="Search deck cards"
        placeholder="Search"
        value={query.text}
        onChange={(e) => setQuery({ ...query, text: e.target.value })}
        className="min-h-11 w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 text-sm text-slate-100"
      />
      {([...COLORS, 'C', 'M'] as const).map((c) => (
        <button key={c} type="button" className={chip(query.colors.includes(c))} onClick={() => setQuery({ ...query, colors: toggle(query.colors, c) })}>
          {c}
        </button>
      ))}
      {CARD_TYPES.map((t) => (
        <button key={t} type="button" className={chip(query.types.includes(t))} onClick={() => setQuery({ ...query, types: toggle(query.types, t) })}>
          {t}
        </button>
      ))}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((mv) => (
        <button key={mv} type="button" className={chip(query.manaValues.includes(mv))} onClick={() => setQuery({ ...query, manaValues: toggle(query.manaValues, mv) })}>
          {mv === 7 ? '7+' : mv}
        </button>
      ))}
      <button type="button" className={chip(false)} onClick={() => setQuery(EMPTY_QUERY)}>
        Clear
      </button>
    </div>
  )
}

function ExportDialog({ text, name, onClose }: { text: string; name: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${name.replace(/[^\w -]+/g, '').trim() || 'deck'}.txt`
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <div role="dialog" aria-modal="true" aria-label="Export deck" className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-3" onClick={onClose}>
      <div className="flex max-h-full w-full max-w-xl flex-col gap-2 rounded-xl bg-slate-900 p-4" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-slate-100">Export</h2>
        <textarea data-testid="export-text" readOnly value={text} rows={12} className="min-h-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 p-2 font-mono text-sm text-slate-100" />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => setCopied(true))
            }}
            className={`${btn} bg-amber-400 text-slate-950`}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" onClick={download} className={`${btn} bg-slate-800 text-slate-200`}>
            Download .txt
          </button>
          <button type="button" onClick={onClose} className={`${btn} bg-slate-800 text-slate-200`}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
