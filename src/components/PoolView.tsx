import { type Card, type ColorLetter, COLORS, cardColors, isLand } from '../engine/cards'
import { CardImage } from './CardImage'

export type PoolGroup = ColorLetter | 'M' | 'C'
export const GROUP_LABEL: Record<PoolGroup, string> = {
  W: 'White',
  U: 'Blue',
  B: 'Black',
  R: 'Red',
  G: 'Green',
  M: 'Multicolor',
  C: 'Colorless & lands',
}
const GROUP_DOT: Record<PoolGroup, string> = {
  W: 'bg-amber-100',
  U: 'bg-sky-500',
  B: 'bg-zinc-500',
  R: 'bg-red-500',
  G: 'bg-green-600',
  M: 'bg-amber-400',
  C: 'bg-slate-400',
}

export function groupOf(card: Card): PoolGroup {
  const cs = cardColors(card)
  if (cs.length === 0 || isLand(card)) return 'C'
  if (cs.length > 1) return 'M'
  return cs[0] as ColorLetter
}

/** Count of cards per color (a multicolor card counts for each of its colors). */
export function colorCounts(cards: Card[]): Record<ColorLetter | 'C', number> {
  const out = { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }
  for (const c of cards) {
    const cs = cardColors(c)
    if (cs.length === 0) out.C++
    for (const col of cs) out[col]++
  }
  return out
}

export function ColorCount({ cards }: { cards: Card[] }) {
  const counts = colorCounts(cards)
  return (
    <span data-testid="color-count" className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-300">
      {([...COLORS, 'C'] as const).map((c) => (
        <span key={c} className="flex items-center gap-1">
          <span className={`inline-block size-2.5 rounded-full ${GROUP_DOT[c]}`} aria-hidden />
          {c} {counts[c]}
        </span>
      ))}
    </span>
  )
}

interface Props {
  cards: Card[]
  onZoom: (card: Card) => void
  /** Width of each card column in px. */
  cardWidth?: number
}

/** A pool laid out in columns by color, each column sorted by mana value, cards overlapping like a stack. */
export function PoolView({ cards, onZoom, cardWidth = 110 }: Props) {
  const groups = (['W', 'U', 'B', 'R', 'G', 'M', 'C'] as const)
    .map((g) => ({
      g,
      list: cards.filter((c) => groupOf(c) === g).sort((a, b) => a.manaValue - b.manaValue || a.name.localeCompare(b.name)),
    }))
    .filter((x) => x.list.length > 0)
  if (cards.length === 0) return <p className="p-3 text-sm text-slate-500">No picks yet.</p>
  const peek = Math.round(cardWidth * (683 / 488) * 0.17)
  return (
    <div data-testid="pool" className="flex gap-2 p-2">
      {groups.map(({ g, list }) => (
        <section key={g} style={{ width: cardWidth }} className="shrink-0">
          <h3 className="mb-1 flex items-center gap-1 text-xs text-slate-400">
            <span className={`inline-block size-2.5 rounded-full ${GROUP_DOT[g]}`} aria-hidden />
            {GROUP_LABEL[g]} ({list.length})
          </h3>
          <div>
            {list.map((c, i) => (
              <div
                key={c.num}
                className="relative hover:z-10"
                style={{ marginTop: i === 0 ? 0 : -(cardWidth * (683 / 488) - peek) }}
              >
                <CardImage card={c} onClick={() => onZoom(c)} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
