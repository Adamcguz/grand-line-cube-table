import { useState } from 'react'
import { cardBackUrl, imageUrl, type Card } from '../engine/cards'
import { useCardStore } from '../store/useCardStore'

/** Image URL for a card (or the card back), with jsDelivr first and raw GitHub as a fallback. */
export function useCardSrc(card: Card | undefined, faceDown = false) {
  const data = useCardStore((s) => s.data)
  const [useFallback, setUseFallback] = useState(false)
  const [failed, setFailed] = useState(false)
  const base = useFallback ? data?.imageFallbackBase : data?.imageBase
  const src = !data || !base ? undefined : faceDown || !card ? cardBackUrl(base, data.cardBack) : imageUrl(card, base)
  const onError = () => (useFallback ? setFailed(true) : setUseFallback(true))
  return { src, failed, onError }
}

interface Props {
  card?: Card
  /** Show the card back instead of the face (hidden information). */
  faceDown?: boolean
  className?: string
  onClick?: () => void
  onDoubleClick?: () => void
  eager?: boolean
}

/** A card at the real 488:683 ratio. */
export function CardImage({ card, faceDown, className = '', onClick, onDoubleClick, eager }: Props) {
  const { src, failed, onError } = useCardSrc(card, faceDown)
  const label = faceDown || !card ? 'Face-down card' : card.name

  const inner = failed ? (
    <div className="flex h-full w-full items-center justify-center rounded-[4.5%] bg-slate-800 p-2 text-center text-xs text-slate-200">
      {label}
    </div>
  ) : (
    <img
      src={src}
      alt={label}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
      data-num={faceDown ? undefined : card?.num}
      onError={onError}
      className="h-full w-full rounded-[4.5%] object-contain select-none"
    />
  )

  const box = `relative aspect-[488/683] ${className}`
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      aria-label={label}
      className={`${box} block cursor-zoom-in rounded-[4.5%] focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400`}
    >
      {inner}
    </button>
  ) : (
    <div className={box}>{inner}</div>
  )
}
