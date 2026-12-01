import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CARD_TYPES,
  RARITIES,
  filterCards,
  sortCards,
  type Card,
  type CardSort,
  type CardTypeFilter,
  type ColorFilter,
  type Rarity,
} from '../engine/cards'
import { useCardStore } from '../store/useCardStore'
import { CardImage } from '../components/CardImage'
import { CardZoom } from '../components/CardZoom'
import { SCRIPTS } from '../engine/abilities/registry'
import { genericAbilities } from '../engine/abilities/generic'

type ScriptFilter = 'scripted' | 'partial' | 'manual'
/** Whether a card works as written in play: its own script, abilities read from its text, or manual. */
export function cardScriptStatus(card: Card): ScriptFilter {
  if (SCRIPTS.has(card.num)) return 'scripted'
  return genericAbilities(card.text).length ? 'partial' : 'manual'
}
const SCRIPT_LABEL: Record<ScriptFilter, string> = { scripted: 'Scripted', partial: 'Partly scripted', manual: 'Manual' }

const COLOR_CHIPS: { id: ColorFilter; label: string; cls: string }[] = [
  { id: 'W', label: 'W', cls: 'bg-amber-100 text-slate-900' },
  { id: 'U', label: 'U', cls: 'bg-sky-500 text-white' },
  { id: 'B', label: 'B', cls: 'bg-slate-700 text-white' },
  { id: 'R', label: 'R', cls: 'bg-red-600 text-white' },
  { id: 'G', label: 'G', cls: 'bg-green-600 text-white' },
  { id: 'C', label: 'C', cls: 'bg-stone-400 text-slate-900' },
  { id: 'M', label: 'Multi', cls: 'bg-amber-500 text-slate-900' },
]
const MANA_VALUES = [0, 1, 2, 3, 4, 5, 6, 7]

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

function Chip({ on, onClick, children, className = '' }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`min-h-11 min-w-11 shrink-0 rounded-lg px-2.5 text-sm font-medium transition ${
        on ? `${className || 'bg-amber-400 text-slate-900'} ring-2 ring-amber-300` : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
      }`}
    >
      {children}
    </button>
  )
}

export function CardBrowser() {
  const { data, query, sort, setQuery, setSort, resetQuery } = useCardStore()
  const [zoom, setZoom] = useState<Card | null>(null)
  const [scripts, setScripts] = useState<ScriptFilter[]>([])
  const counts = useMemo(() => {
    const out: Record<ScriptFilter, number> = { scripted: 0, partial: 0, manual: 0 }
    for (const c of data?.cards ?? []) out[cardScriptStatus(c)]++
    return out
  }, [data])

  const shown = useMemo(
    () => (data ? sortCards(filterCards(data.cards, query), sort).filter((c) => !scripts.length || scripts.includes(cardScriptStatus(c))) : []),
    [data, query, sort, scripts],
  )

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex shrink-0 flex-col gap-2 border-b border-slate-800 bg-slate-950/95 px-3 py-2">
        <div className="flex items-center gap-2">
          <Link to="/" className="flex min-h-11 items-center rounded-lg px-2 text-amber-300 hover:bg-slate-800" aria-label="Home">
            ←
          </Link>
          <input
            type="search"
            value={query.text}
            onChange={(e) => setQuery({ text: e.target.value })}
            placeholder="Search name, type or rules text"
            aria-label="Search cards"
            className="min-h-11 min-w-0 flex-1 rounded-lg bg-slate-800 px-3 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-400"
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as CardSort)}
            aria-label="Sort"
            className="min-h-11 rounded-lg bg-slate-800 px-2 text-sm text-slate-100"
          >
            <option value="number">Number</option>
            <option value="name">Name</option>
            <option value="manaValue">Mana value</option>
            <option value="rating">Rating</option>
          </select>
          <span data-testid="result-count" className="shrink-0 text-sm tabular-nums text-slate-400">
            {shown.length}
          </span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Filters">
          {COLOR_CHIPS.map((c) => (
            <Chip key={c.id} on={query.colors.includes(c.id)} className={c.cls} onClick={() => setQuery({ colors: toggle(query.colors, c.id) })}>
              {c.label}
            </Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-slate-700" />
          {MANA_VALUES.map((mv) => (
            <Chip key={mv} on={query.manaValues.includes(mv)} onClick={() => setQuery({ manaValues: toggle(query.manaValues, mv) })}>
              {mv === 7 ? '7+' : mv}
            </Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-slate-700" />
          {CARD_TYPES.map((t: CardTypeFilter) => (
            <Chip key={t} on={query.types.includes(t)} onClick={() => setQuery({ types: toggle(query.types, t) })}>
              {t}
            </Chip>
          ))}
          <span className="mx-1 w-px shrink-0 bg-slate-700" />
          {RARITIES.map((r: Rarity) => (
            <Chip key={r} on={query.rarities.includes(r)} onClick={() => setQuery({ rarities: toggle(query.rarities, r) })}>
              {r}
            </Chip>
          ))}
          <Chip on={query.powerOnly} onClick={() => setQuery({ powerOnly: !query.powerOnly })}>
            Power Nine
          </Chip>
          <span className="mx-1 w-px shrink-0 bg-slate-700" />
          {(['scripted', 'partial', 'manual'] as const).map((k) => (
            <Chip key={k} on={scripts.includes(k)} onClick={() => setScripts(toggle(scripts, k))}>
              {SCRIPT_LABEL[k]} <span data-testid={`script-count-${k}`} className="tabular-nums opacity-70">{counts[k]}</span>
            </Chip>
          ))}
          <button type="button" onClick={() => { resetQuery(); setScripts([]) }} className="min-h-11 shrink-0 rounded-lg px-3 text-sm text-slate-400 hover:text-slate-100">
            Reset
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-3">
        {shown.length === 0 ? (
          <p className="p-8 text-center text-slate-400">No cards match these filters.</p>
        ) : (
          <ul data-testid="card-grid" className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]">
            {shown.map((card) => (
              <li key={card.num}>
                <CardImage card={card} onClick={() => setZoom(card)} className="w-full" />
              </li>
            ))}
          </ul>
        )}
      </main>

      <CardZoom card={zoom} onClose={() => setZoom(null)} />
    </div>
  )
}
