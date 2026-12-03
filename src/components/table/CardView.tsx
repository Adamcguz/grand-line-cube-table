import { CostSymbols } from './ManaBar'
import { useRef, type CSSProperties } from 'react'
import { useDraggable } from '@dnd-kit/core'
import type { ColorLetter } from '../../engine/cards'
import { BASIC_NAMES } from '../../engine/deck'
import { type CardInstance, type GameState, type P, type TokenSpec, visibleTo } from '../../engine/game'
import { useCardSrc } from '../CardImage'
import { useGameStore } from '../../store/useGameStore'
import { derived, summoningSick } from '../../engine/abilities/engine'

const BASIC_STYLE: Record<ColorLetter, { band: string; pip: string; sym: string }> = {
  W: { band: 'from-amber-50 to-amber-200', pip: 'bg-amber-100 text-amber-900', sym: '☀' },
  U: { band: 'from-sky-300 to-sky-600', pip: 'bg-sky-500 text-white', sym: '💧' },
  B: { band: 'from-zinc-500 to-zinc-800', pip: 'bg-zinc-700 text-white', sym: '💀' },
  R: { band: 'from-red-400 to-red-700', pip: 'bg-red-600 text-white', sym: '🔥' },
  G: { band: 'from-green-400 to-green-700', pip: 'bg-green-700 text-white', sym: '🌲' },
}

/** A basic land drawn by the app (basics aren't in cards.json). */
export function BasicFace({ color, iid }: { color: ColorLetter; iid?: string }) {
  const st = BASIC_STYLE[color]
  return (
    <div
      data-face-iid={iid}
      data-basic={color}
      className={`flex h-full w-full flex-col items-center justify-between rounded-[5%] border-[3px] border-slate-950 bg-gradient-to-b ${st.band} p-[6%] text-center select-none`}
    >
      <span className="w-full truncate rounded bg-white/80 px-1 text-[clamp(7px,1.6vh,13px)] font-semibold text-slate-900">{BASIC_NAMES[color]}</span>
      <span className={`flex aspect-square w-[45%] items-center justify-center rounded-full text-[clamp(10px,3vh,28px)] ${st.pip}`}>{st.sym}</span>
      <span className="text-[clamp(6px,1.2vh,10px)] text-slate-900/80">Basic Land</span>
    </div>
  )
}

/** A token drawn by the app: name, type, text and P/T. */
export function TokenFace({ spec, iid }: { spec: TokenSpec; iid?: string }) {
  return (
    <div
      data-face-iid={iid}
      className="flex h-full w-full flex-col rounded-[5%] border-[3px] border-slate-950 bg-gradient-to-b from-stone-200 to-stone-400 p-[5%] text-slate-900 select-none"
    >
      <span className="truncate text-[clamp(7px,1.6vh,13px)] font-bold">{spec.name}</span>
      <span className="truncate text-[clamp(5px,1.1vh,9px)] text-slate-700">{spec.type}</span>
      <span className="mt-[4%] line-clamp-4 flex-1 text-[clamp(5px,1.1vh,9px)] leading-tight">{spec.text}</span>
      {spec.pt && <span className="self-end rounded bg-white/80 px-1 text-[clamp(7px,1.5vh,12px)] font-bold">{spec.pt}</span>}
    </div>
  )
}

function CubeFace({ num, iid, faceDown }: { num: string; iid: string; faceDown: boolean }) {
  const card = useGameStore((s) => s.cards[num])
  const { src, failed, onError } = useCardSrc(card, faceDown)
  if (failed) return <div className="flex h-full w-full items-center justify-center rounded-[5%] bg-slate-700 p-1 text-center text-[10px]">{faceDown ? '' : card?.name}</div>
  return (
    <img
      src={src}
      alt={faceDown ? 'Face-down card' : (card?.name ?? '')}
      draggable={false}
      data-face-iid={faceDown ? undefined : iid}
      data-num={faceDown ? undefined : num}
      onError={onError}
      className="h-full w-full rounded-[5%] object-contain select-none"
    />
  )
}

export function CardBack() {
  const { src } = useCardSrc(undefined, true)
  return <img src={src} alt="Card back" draggable={false} className="h-full w-full rounded-[5%] object-contain select-none" />
}

/** The face of an instance as `viewer` may see it. */
export function InstanceFace({ c, visible }: { c: CardInstance; visible: boolean }) {
  if (!visible) return <CardBack />
  if (c.basic) return <BasicFace color={c.basic} iid={c.iid} />
  if (c.spec) return <TokenFace spec={c.spec} iid={c.iid} />
  if (c.num) return <CubeFace num={c.num} iid={c.iid} faceDown={false} />
  return <CardBack />
}

interface Props {
  game: GameState
  iid: string
  viewer: P
  /** Draggable by the viewer (their own cards, or public cards on the table). */
  draggable?: boolean
  onZoom?: (iid: string) => void
  onMenu?: (iid: string) => void
  onDoubleClick?: (iid: string) => void
  className?: string
  style?: CSSProperties
  /** A ring: 'can' may act (attack/block), 'chosen' picked, 'target' can be pointed at, 'hint' castable now. */
  highlight?: Highlight
  /** A note on the card: its real cost in hand, a storm/X preview, or the mana a source makes (Milestone 8). */
  note?: CardNote
}

export interface CardNote {
  /** The cost as "{3}{U}", shown as mana symbols. */
  cost?: string
  text?: string
  tone: 'cheaper' | 'dearer' | 'info' | 'mana'
}
const NOTE_TONE: Record<CardNote['tone'], string> = {
  cheaper: 'bg-emerald-600 text-white',
  dearer: 'bg-red-700 text-white',
  info: 'bg-violet-700 text-white',
  mana: 'bg-indigo-700 text-white',
}

export type Highlight = boolean | 'can' | 'chosen' | 'target' | 'hint' | undefined
const RING: Record<string, string> = {
  true: 'ring-2 ring-amber-400',
  can: 'ring-4 ring-amber-400',
  chosen: 'ring-4 ring-red-500',
  target: 'ring-4 ring-violet-400',
  hint: 'ring-4 ring-emerald-400',
}

/** A card on the table. Tap: zoom. Right-click or long-press: menu. Drag: move between zones. */
export function CardView({ game, iid, viewer, draggable, onZoom, onMenu, onDoubleClick, className = '', style, highlight, note }: Props) {
  const c = game.cards[iid]
  const visible = !!c && visibleTo(game, viewer, iid)
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: iid, disabled: !draggable })
  const clickTimer = useRef<number | undefined>(undefined)
  if (!c) return null
  const counters = Object.entries(c.counters)
  const onBattlefield = c.zone === 'battlefield'
  const d = onBattlefield && visible ? derived(game, iid, useGameStore.getState().cards) : null
  const flags = d?.keywords.filter((k) => k.startsWith("can't") || k.startsWith('protection')) ?? []
  const attached = Object.values(game.cards).filter((x) => x.attachedTo === iid).length
  const sick = !!d?.isCreature && summoningSick(game, iid, useGameStore.getState().cards)

  const click = () => {
    if (!onDoubleClick) return onZoom?.(iid)
    window.clearTimeout(clickTimer.current)
    clickTimer.current = window.setTimeout(() => onZoom?.(iid), 220)
  }
  const dbl = () => {
    window.clearTimeout(clickTimer.current)
    onDoubleClick?.(iid)
  }

  const tapped = onBattlefield && c.tapped
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role={undefined}
      tabIndex={undefined}
      data-iid={iid}
      data-zone={c.zone}
      data-tapped={tapped || undefined}
      data-highlight={highlight ? String(highlight) : undefined}
      onContextMenu={(e) => {
        e.preventDefault()
        onMenu?.(iid)
      }}
      style={style}
      className={`relative shrink-0 touch-manipulation ${tapped ? 'aspect-[683/488]' : 'aspect-[488/683]'} ${isDragging ? 'opacity-30' : ''} ${className}`}
    >
      <button
        type="button"
        aria-label={visible ? (c.basic ? BASIC_NAMES[c.basic] : c.spec?.name ?? useGameStore.getState().cards[c.num ?? '']?.name ?? 'card') : 'Hidden card'}
        onClick={click}
        onDoubleClick={dbl}
        className={`absolute top-1/2 left-1/2 block -translate-x-1/2 -translate-y-1/2 transition-transform ${
          tapped ? 'aspect-[488/683] h-[140%] rotate-90' : 'h-full w-full'
        } rounded-[5%] ${highlight ? RING[String(highlight)] : ''}`}
      >
        <InstanceFace c={c} visible={visible} />
      </button>
      {visible && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap gap-0.5 p-0.5">
          {counters.map(([k, v]) => (
            <span key={k} className="rounded bg-slate-950/90 px-1 text-[10px] font-bold text-amber-300" title={k}>
              {k === '+1/+1' || k === '-1/-1' ? `${k.startsWith('+') ? '+' : '−'}${v}` : `${v} ${k}`}
            </span>
          ))}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap justify-end gap-0.5 p-0.5 text-[10px]">
        {sick && <span data-testid="sick" className="rounded bg-slate-950/90 px-1" title="Summoning sick: can't attack or use {T} abilities this turn">💤</span>}
        {c.isToken && <span className="rounded bg-slate-950/90 px-1 text-slate-200">token</span>}
        {c.controller !== c.owner && onBattlefield && <span className="rounded bg-fuchsia-700 px-1 text-white" title="Controlled by the other player">⇄</span>}
        {c.noUntap && <span className="rounded bg-slate-950/90 px-1" title="Doesn't untap next untap step">⏸</span>}
        {c.playableThisTurn && <span className="rounded bg-emerald-700 px-1 text-white">play this turn</span>}
        {c.upkeepReminder && <span className="rounded bg-sky-800 px-1 text-white" title={c.upkeepReminder}>⏰</span>}
        {c.note && visible && <span className="rounded bg-amber-500 px-1 text-slate-950" title={c.note}>✎</span>}
        {attached > 0 && <span className="rounded bg-slate-950/90 px-1 text-slate-200" title="Attachments">📎{attached}</span>}
        {c.faceDown && visible && <span className="rounded bg-slate-950/90 px-1 text-slate-200">face down</span>}
      </div>
      {d?.isCreature && (
        <span
          data-pt={`${d.power}/${d.toughness}`}
          className={`pointer-events-none absolute bottom-0.5 left-0.5 rounded px-1 text-[11px] font-bold tabular-nums ${c.damage ? 'bg-red-700 text-white' : 'bg-slate-950/90 text-amber-200'}`}
          title={d.keywords.join(', ')}
        >
          {d.power}/{d.toughness}
          {c.damage ? ` −${c.damage}` : ''}
        </span>
      )}
      {note && visible && (
        <span
          data-testid="card-note"
          data-note={`${note.cost ?? ''}${note.cost && note.text ? ' ' : ''}${note.text ?? ''}`}
          className={`pointer-events-none absolute top-[14%] right-0.5 flex max-w-[95%] items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-bold shadow ${NOTE_TONE[note.tone]}`}
          title={note.tone === 'cheaper' ? 'Costs less right now' : note.tone === 'dearer' ? 'Costs more right now' : note.tone === 'mana' ? 'Mana it would make now' : undefined}
        >
          {note.cost && <CostSymbols cost={note.cost} />}
          {note.text && <span className="truncate">{note.text}</span>}
        </span>
      )}
      {flags.length > 0 && (
        <span className="pointer-events-none absolute inset-x-0 top-1/2 mx-auto w-fit max-w-full -translate-y-1/2 truncate rounded bg-amber-900/90 px-1 text-[10px] text-amber-100">
          {flags.join(' · ')}
        </span>
      )}
    </div>
  )
}
