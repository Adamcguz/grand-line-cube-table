import { useEffect } from 'react'
import type { Card } from '../engine/cards'
import { useCardSrc } from './CardImage'

interface Props {
  card: Card | null
  onClose: () => void
}

/** Full-card zoom: the whole card is always visible (object-fit: contain, never cropped). */
export function CardZoom({ card, onClose }: Props) {
  useEffect(() => {
    if (!card) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, onClose])

  if (!card) return null
  return <ZoomBody card={card} onClose={onClose} />
}

function ZoomBody({ card, onClose }: { card: Card; onClose: () => void }) {
  const { src, failed, onError } = useCardSrc(card)
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={card.name}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center gap-6 bg-black/85 p-[2vmin] backdrop-blur-sm"
    >
      {failed ? (
        <div className="rounded-xl bg-slate-800 p-6 text-slate-100">{card.name}</div>
      ) : (
        <img
          data-testid="zoom-card"
          src={src}
          alt={card.name}
          onError={onError}
          className="max-h-[94vh] max-w-[94vw] rounded-[3%] object-contain shadow-2xl lg:max-w-[60vw]"
          style={{ aspectRatio: '488 / 683' }}
        />
      )}
      <aside
        onClick={(e) => e.stopPropagation()}
        className="hidden max-h-[92vh] w-80 shrink-0 overflow-y-auto rounded-xl bg-slate-900/95 p-4 text-sm text-slate-100 shadow-xl lg:block"
      >
        <h2 className="text-base font-semibold">{card.name}</h2>
        <p className="mt-1 text-slate-300">
          {card.cost || 'No cost'} · {card.type}
          {card.pt && ` · ${card.pt}`}
        </p>
        <p className="mt-3 whitespace-pre-line leading-relaxed">{card.text}</p>
        {card.flavor && <p className="mt-3 italic text-slate-400">{card.flavor}</p>}
        <dl className="mt-4 grid grid-cols-2 gap-1 text-xs text-slate-400">
          <dt>Number</dt>
          <dd>#{card.num}</dd>
          <dt>Rarity</dt>
          <dd>{card.rarity}</dd>
          <dt>Bot rating</dt>
          <dd>{card.rating} / 10</dd>
          {card.power && (
            <>
              <dt>Draft</dt>
              <dd className="text-amber-300">Power Nine</dd>
            </>
          )}
        </dl>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 min-h-11 w-full rounded-lg bg-slate-700 px-3 font-medium hover:bg-slate-600"
        >
          Close
        </button>
      </aside>
    </div>
  )
}
