import { useMemo, useState } from 'react'
import type { GameAction } from '../../engine/actions'
import { BASIC_NAMES } from '../../engine/deck'
import {
  type CardInstance,
  type GameState,
  type P,
  type TokenSpec,
  type Zone,
  instanceName,
  instanceType,
  other,
  visibleTo,
} from '../../engine/game'
import { useGameStore } from '../../store/useGameStore'
import { derived, scriptStatus, usableAbilities } from '../../engine/abilities/engine'
import { scriptFor } from '../../engine/abilities/registry'
import { CardZoom } from '../CardZoom'
import { InstanceFace } from './CardView'
import { Sheet, sheetBtn, sheetPrimary } from './Sheet'

const useDispatch = () => useGameStore((s) => s.dispatch)
const useCards = () => useGameStore((s) => s.cards)

function Thumb({ c, visible = true, onClick, className = 'w-20' }: { c: CardInstance; visible?: boolean; onClick?: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`relative aspect-[488/683] shrink-0 ${className}`} aria-label={visible ? 'card' : 'Hidden card'}>
      <InstanceFace c={c} visible={visible} />
    </button>
  )
}

// ---------- Zoom ----------

export function TableZoom({ game, iid, viewer, onClose, onMenu }: { game: GameState; iid: string | null; viewer: P; onClose: () => void; onMenu?: (iid: string) => void }) {
  const cards = useCards()
  const c = iid ? game.cards[iid] : undefined
  if (!c || !iid || !(visibleTo(game, viewer, iid) || c.zone === 'library')) return null
  const actions = onMenu ? [{ label: 'Actions…', onClick: () => setTimeout(() => onMenu(iid), 0) }] : undefined
  if (c.num && cards[c.num]) return <CardZoom card={cards[c.num]!} onClose={onClose} action={actions} />
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center gap-4 bg-black/85 p-4" onClick={onClose}>
      <div data-testid="zoom-card" className="aspect-[488/683] h-[90vh] max-w-[70vw]">
        <InstanceFace c={c} visible />
      </div>
      {onMenu && (
        <button type="button" className={sheetPrimary} onClick={(e) => { e.stopPropagation(); onClose(); onMenu(iid) }}>
          Actions…
        </button>
      )}
    </div>
  )
}

// ---------- Card menu ----------

type Prompt =
  | { kind: 'counter' }
  | { kind: 'text'; field: 'note' | 'upkeepReminder' }
  | { kind: 'nth' }
  | { kind: 'attack' }
  | { kind: 'block' }

const COUNTER_KINDS = ['+1/+1', '-1/-1', 'loyalty', 'charge', 'time', 'bounty']

export function CardMenu({
  game,
  iid,
  viewer,
  onClose,
  onAttachMode,
  request,
}: {
  game: GameState
  iid: string
  viewer: P
  onClose: () => void
  onAttachMode: (iid: string) => void
  /** Casts and abilities go through here: they're paid from the pool, or the pay bar asks (Milestone 8). */
  request?: (a: GameAction) => void
}) {
  const dispatch = useDispatch()
  const cards = useCards()
  const [prompt, setPrompt] = useState<Prompt | null>(null)
  const [text, setText] = useState('')
  const [kind, setKind] = useState('+1/+1')
  const c = game.cards[iid]
  if (!c) return null
  const visible = visibleTo(game, viewer, iid)
  const title = visible ? instanceName(c, cards) : 'Hidden card'
  const run = (a: GameAction) => {
    if (request && (a.type === 'game/cast' || a.type === 'game/activate')) request(a)
    else dispatch(a)
    onClose()
  }
  const move = (to: Zone, extra: Partial<Extract<GameAction, { type: 'game/move' }>> = {}) => run({ type: 'game/move', iid, to, ...extra })
  const opp = other(c.controller)

  if (prompt?.kind === 'counter') {
    return (
      <Sheet title={`Counters — ${title}`} onClose={onClose}>
        <div className="flex flex-wrap gap-1.5">
          {COUNTER_KINDS.map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={kind === k ? sheetPrimary : sheetBtn}>
              {k}
            </button>
          ))}
          <input aria-label="Custom counter" placeholder="custom…" value={COUNTER_KINDS.includes(kind) ? '' : kind} onChange={(e) => setKind(e.target.value)} className="min-h-11 w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100" />
        </div>
        <div className="mt-3 flex items-center gap-3">
          <button type="button" className={sheetBtn} onClick={() => dispatch({ type: 'game/counter', iid, kind, delta: -1 })}>
            − Remove
          </button>
          <span className="min-w-16 text-center text-lg font-semibold text-amber-300">{game.cards[iid]?.counters[kind] ?? 0}</span>
          <button type="button" className={sheetPrimary} onClick={() => dispatch({ type: 'game/counter', iid, kind, delta: 1 })}>
            + Add
          </button>
        </div>
      </Sheet>
    )
  }
  if (prompt?.kind === 'text') {
    const label = prompt.field === 'note' ? 'Note' : 'Upkeep reminder'
    return (
      <Sheet title={`${label} — ${title}`} onClose={onClose}>
        <input
          autoFocus
          aria-label={label}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={prompt.field === 'note' ? 'e.g. marked by Gunko' : "e.g. lose 1 life (Enma)"}
          className="min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100"
        />
        <div className="mt-2 flex gap-2">
          <button type="button" className={sheetPrimary} onClick={() => run({ type: prompt.field === 'note' ? 'game/note' : 'game/upkeepReminder', iid, text })}>
            Save
          </button>
          <button type="button" className={sheetBtn} onClick={() => run({ type: prompt.field === 'note' ? 'game/note' : 'game/upkeepReminder', iid, text: '' })}>
            Clear
          </button>
        </div>
      </Sheet>
    )
  }
  if (prompt?.kind === 'nth') {
    return (
      <Sheet title={`Put ${title} Nth from the top`} onClose={onClose}>
        <input autoFocus aria-label="Position from the top" type="number" min={1} value={text} onChange={(e) => setText(e.target.value)} className="min-h-11 w-28 rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100" />
        <button type="button" className={`${sheetPrimary} ml-2`} onClick={() => run({ type: 'game/putNthFromTop', iid, n: Math.max(1, Number(text) || 1) })}>
          Put it there
        </button>
      </Sheet>
    )
  }
  const vigilant = c.zone === 'battlefield' && derived(game, iid, cards).keywords.includes('vigilance')
  if (prompt?.kind === 'attack') {
    const walkers = game.players[opp].zones.battlefield.filter((i) => /Planeswalker/.test(instanceType(game.cards[i]!, cards)))
    return (
      <Sheet title={`${title} attacks…`} onClose={onClose}>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={sheetPrimary} onClick={() => run({ type: 'game/attack', iid, target: 'player', noTap: vigilant })}>
            {game.players[opp].name}
          </button>
          {walkers.map((w) => (
            <button key={w} type="button" className={sheetBtn} onClick={() => run({ type: 'game/attack', iid, target: w, noTap: vigilant })}>
              {instanceName(game.cards[w]!, cards)}
            </button>
          ))}
        </div>
      </Sheet>
    )
  }
  if (prompt?.kind === 'block') {
    return (
      <Sheet title={`${title} blocks…`} onClose={onClose}>
        <div className="flex flex-wrap gap-2">
          {game.combat.attacks.map((a) => (
            <button key={a.iid} type="button" className={sheetBtn} onClick={() => run({ type: 'game/block', iid, blocking: a.iid })}>
              {instanceName(game.cards[a.iid]!, cards)}
            </button>
          ))}
          {!game.combat.attacks.length && <p className="text-sm text-slate-400">No attackers yet.</p>}
        </div>
      </Sheet>
    )
  }

  const items: { label: string; on: () => void; show?: boolean }[] = []
  const add = (label: string, on: () => void, show = true) => items.push({ label, on, show })
  const z = c.zone
  if (z === 'battlefield') {
    add(c.tapped ? 'Untap' : 'Tap', () => run({ type: c.tapped ? 'game/untap' : 'game/tap', iid }))
    add('Attack…', () => setPrompt({ kind: 'attack' }))
    add('Block…', () => setPrompt({ kind: 'block' }), game.combat.attacks.length > 0)
    add('Counters…', () => setPrompt({ kind: 'counter' }))
    add('Attach to…', () => {
      onClose()
      onAttachMode(iid)
    })
    add('Unattach', () => run({ type: 'game/detach', iid }), !!c.attachedTo)
    add('Drop attachments', () => run({ type: 'game/dropAttachments', iid }), Object.values(game.cards).some((x) => x.attachedTo === iid))
    add(c.noUntap ? 'Will untap normally' : "Doesn't untap next untap", () => run({ type: 'game/toggleNoUntap', iid }))
    add(`Give control to ${game.players[opp].name}`, () => run({ type: 'game/setController', iid, to: opp }), !game.solo)
    add('Move to the lands row', () => move('battlefield', { row: 'lands' }), c.row !== 'lands')
    add('Move to the creatures row', () => move('battlefield', { row: 'main' }), c.row === 'lands' || c.row === 'artifacts')
    add('Move to the artifacts row', () => move('battlefield', { row: 'artifacts' }), c.row !== 'artifacts')
    add('Copy (token)', () => run({ type: 'game/copyCard', iid }))
    add(c.faceDown ? 'Turn face up' : 'Turn face down', () => run({ type: 'game/flipFaceDown', iid }))
    add('Upkeep reminder…', () => {
      setText(c.upkeepReminder)
      setPrompt({ kind: 'text', field: 'upkeepReminder' })
    })
  }
  if (z === 'hand') {
    add('Cast (to the stack)', () => run({ type: 'game/cast', iid }))
    add('Put onto battlefield (not cast)', () => move('battlefield'))
  }
  if (z === 'stack') {
    add('Resolve', () => run({ type: 'game/resolve', iid }))
    add('Counter (to graveyard)', () => move('graveyard'))
  }
  if (z === 'graveyard' || z === 'exile') {
    add('Cast (to the stack)', () => run({ type: 'game/cast', iid }))
    add('Put onto battlefield', () => move('battlefield'))
  }
  if (z === 'exile') add(c.faceDown ? 'Turn face up' : 'Turn face down', () => run({ type: 'game/flipFaceDown', iid }))
  if (z === 'companion') add('Pay {3}: put into hand', () => run({ type: 'game/companionToHand' }), c.owner === viewer)
  if (z !== 'hand') add('To hand', () => move('hand'))
  if (z !== 'graveyard') add('To graveyard', () => move('graveyard'))
  if (z !== 'exile') add('Exile', () => move('exile'))
  add('Exile face down', () => move('exile', { faceDown: true }), z !== 'exile')
  add('Library: top', () => move('library', { position: 'top' }))
  add('Library: bottom', () => move('library', { position: 'bottom' }))
  add('Library: Nth from top…', () => setPrompt({ kind: 'nth' }))
  add('Note…', () => {
    setText(c.note)
    setPrompt({ kind: 'text', field: 'note' })
  })

  // Scripted abilities usable from this zone, by whoever controls the card (or owns it, off the battlefield).
  const mine = z === 'battlefield' ? c.controller === viewer : c.owner === viewer
  const abilities = visible && mine ? usableAbilities(game, iid, cards) : []
  const status = scriptStatus(c, cards)
  const d = z === 'battlefield' ? derived(game, iid, cards) : null
  const script = scriptFor(c)
  return (
    <Sheet title={title} onClose={onClose} testId="card-menu">
      {visible && (
        <div data-testid="card-info" className="mb-2 flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`rounded px-1.5 py-0.5 font-semibold ${status === 'scripted' ? 'bg-emerald-700 text-white' : status === 'partial' ? 'bg-sky-800 text-white' : 'bg-slate-700 text-slate-200'}`}>
            {status === 'scripted' ? 'Scripted' : status === 'partial' ? 'Partly scripted' : 'Manual'}
          </span>
          {d?.isCreature && (
            <span className="rounded bg-slate-950 px-1.5 py-0.5 font-bold text-amber-200">
              {d.power}/{d.toughness}
              {c.damage ? ` (${c.damage} damage)` : ''}
            </span>
          )}
          {d?.keywords.map((k) => (
            <span key={k} className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
              {k}
            </span>
          ))}
          {script?.reminders?.map((r) => (
            <span key={r} className="rounded bg-amber-900/70 px-1.5 py-0.5 text-amber-100">
              {r}
            </span>
          ))}
        </div>
      )}
      {abilities.length > 0 && (
        <div data-testid="card-abilities" className="mb-2 flex flex-col gap-1.5">
          {abilities.map((a) => (
            <button key={a.id} type="button" onClick={() => run({ type: 'game/activate', iid, ability: a.id })} className={`${sheetPrimary} text-left`}>
              {a.kind === 'activated' && a.loyalty !== undefined ? (
                `${a.cost}: ${a.label}`
              ) : (
                <>
                  {a.label}
                  {'cost' in a && a.cost ? <span className="ml-2 font-normal text-slate-800">({a.cost})</span> : null}
                </>
              )}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {items
          .filter((i) => i.show !== false)
          .map((i) => (
            <button key={i.label} type="button" onClick={i.on} className={`${sheetBtn} text-left`}>
              {i.label}
            </button>
          ))}
      </div>
    </Sheet>
  )
}

// ---------- Zone lists ----------

export function ZoneSheet({
  game,
  player,
  zone,
  viewer,
  onZoom,
  onMenu,
  onClose,
}: {
  game: GameState
  player: P
  zone: Zone
  viewer: P
  onZoom: (iid: string) => void
  onMenu: (iid: string) => void
  onClose: () => void
}) {
  const list = [...game.players[player].zones[zone]]
  if (zone === 'graveyard') list.reverse() // newest on top
  const label = zone === 'graveyard' ? 'Graveyard' : zone === 'exile' ? 'Exile' : zone === 'companion' ? 'Companion' : zone === 'sideboard' ? 'Sideboard' : zone
  return (
    <Sheet title={`${game.players[player].name} — ${label} (${list.length})`} onClose={onClose} wide testId={`zone-${zone}`}>
      {list.length === 0 && <p className="text-sm text-slate-400">Empty.</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2">
        {list.map((iid) => {
          const c = game.cards[iid]!
          const vis = visibleTo(game, viewer, iid)
          return (
            <div key={iid} className="flex flex-col gap-1">
              <Thumb c={c} visible={vis} className="w-full" onClick={() => vis && onZoom(iid)} />
              <button type="button" className={`${sheetBtn} text-xs`} onClick={() => onMenu(iid)}>
                Actions
              </button>
            </div>
          )
        })}
      </div>
    </Sheet>
  )
}

// ---------- Library ----------

export type ArrangeMode = 'scry' | 'surveil' | 'look' | 'katakuri'

export function LibrarySheet({
  game,
  player,
  onClose,
  onArrange,
  onSearch,
}: {
  game: GameState
  player: P
  onClose: () => void
  onArrange: (mode: ArrangeMode, n: number) => void
  onSearch: () => void
}) {
  const dispatch = useDispatch()
  const [n, setN] = useState(1)
  const count = game.players[player].zones.library.length
  const run = (a: GameAction) => {
    dispatch(a)
    onClose()
  }
  return (
    <Sheet title={`Your library (${count})`} onClose={onClose} testId="library-sheet">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-sm text-slate-300">N =</span>
        <button type="button" className={sheetBtn} onClick={() => setN(Math.max(1, n - 1))} aria-label="Fewer">
          −
        </button>
        <span data-testid="library-n" className="min-w-8 text-center text-lg font-semibold text-amber-300">
          {n}
        </span>
        <button type="button" className={sheetBtn} onClick={() => setN(n + 1)} aria-label="More">
          +
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        <button type="button" className={sheetPrimary} onClick={() => run({ type: 'game/draw', player, n })}>
          Draw {n}
        </button>
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/mill', player, n })}>
          Mill {n}
        </button>
        <button type="button" className={sheetBtn} onClick={() => { onClose(); onArrange('scry', n) }}>
          Scry {n}
        </button>
        <button type="button" className={sheetBtn} onClick={() => { onClose(); onArrange('surveil', n) }}>
          Surveil {n}
        </button>
        <button type="button" className={sheetBtn} onClick={() => { onClose(); onArrange('look', n) }}>
          Look at top {n}
        </button>
        <button type="button" className={sheetBtn} onClick={() => { onClose(); onSearch() }}>
          Search…
        </button>
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/shuffle', player })}>
          Shuffle
        </button>
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/revealTop', player })}>
          Reveal top card
        </button>
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/exileTopPlayable', player, n })}>
          Exile top {n} (playable this turn)
        </button>
        {!game.solo && (
          <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/offerTopLook', owner: player, n })}>
            Opponent looks at top {n}
          </button>
        )}
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/conjurePowerNine', player })}>
          Shuffle in the Power Nine
        </button>
      </div>
    </Sheet>
  )
}

type Dest = 'top' | 'bottom' | 'graveyard' | 'hand'
const MODE: Record<ArrangeMode, { title: string; dests: Dest[]; label: string }> = {
  scry: { title: 'Scry', dests: ['top', 'bottom'], label: 'scried' },
  surveil: { title: 'Surveil', dests: ['top', 'graveyard'], label: 'surveilled' },
  look: { title: 'Look at the top', dests: ['hand', 'top', 'bottom', 'graveyard'], label: 'looked at' },
  katakuri: { title: 'Order or mill', dests: ['top', 'graveyard'], label: 'ordered' },
}
const DEST_LABEL: Record<Dest, string> = { top: 'Top', bottom: 'Bottom', graveyard: 'Graveyard', hand: 'Hand' }

/** Scry, surveil, look at top N, and the Katakuri view of an opponent's top cards. */
export function ArrangePanel({
  game,
  player,
  iids,
  mode,
  onDone,
}: {
  game: GameState
  player: P
  iids: string[]
  mode: ArrangeMode
  onDone: () => void
}) {
  const dispatch = useDispatch()
  const cards = useCards()
  const m = MODE[mode]
  const [dest, setDest] = useState<Record<string, Dest>>(() => Object.fromEntries(iids.map((i) => [i, 'top'])))
  const [order, setOrder] = useState<string[]>(iids)
  const [zoom, setZoom] = useState<string | null>(null)
  const moveUp = (iid: string, d: -1 | 1) => {
    const i = order.indexOf(iid)
    const j = i + d
    if (j < 0 || j >= order.length) return
    const next = [...order]
    next[i] = next[j]!
    next[j] = iid
    setOrder(next)
  }
  const confirm = () => {
    const pick = (d: Dest) => order.filter((i) => dest[i] === d)
    dispatch({ type: 'game/arrangeTop', player, top: pick('top'), bottom: pick('bottom'), graveyard: pick('graveyard'), hand: pick('hand'), label: m.label })
    onDone()
  }
  const whose = game.holder === player ? 'your' : `${game.players[player].name}'s`
  return (
    <Sheet title={`${m.title} — ${whose} top ${iids.length}`} wide testId="arrange-panel">
      <p className="mb-2 text-xs text-slate-400">Order is top to bottom. Use ↑ ↓ to reorder the cards you keep on top.</p>
      <div className="flex flex-col gap-2">
        {order.map((iid, i) => {
          const c = game.cards[iid]!
          return (
            <div key={iid} data-arrange-iid={iid} className="flex items-center gap-2 rounded-lg bg-slate-950/60 p-1.5">
              <Thumb c={c} className="w-14" onClick={() => setZoom(iid)} />
              <span className="min-w-0 flex-1 truncate text-sm text-slate-200">
                {i + 1}. {instanceName(c, cards)}
              </span>
              <div className="flex flex-wrap justify-end gap-1">
                {m.dests.map((d) => (
                  <button key={d} type="button" aria-pressed={dest[iid] === d} onClick={() => setDest({ ...dest, [iid]: d })} className={dest[iid] === d ? sheetPrimary : sheetBtn}>
                    {DEST_LABEL[d]}
                  </button>
                ))}
                <button type="button" aria-label="Move up" className={sheetBtn} onClick={() => moveUp(iid, -1)}>
                  ↑
                </button>
                <button type="button" aria-label="Move down" className={sheetBtn} onClick={() => moveUp(iid, 1)}>
                  ↓
                </button>
              </div>
            </div>
          )
        })}
      </div>
      <button type="button" className={`${sheetPrimary} mt-3 w-full`} onClick={confirm}>
        Done
      </button>
      <TableZoom game={game} iid={zoom} viewer={game.holder} onClose={() => setZoom(null)} />
    </Sheet>
  )
}

const LAND_TYPES = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest']
const SEARCH_CHIPS = ['Land', 'Basic', ...LAND_TYPES, 'Creature', 'Artifact', 'Equipment']

export function SearchPanel({ game, player, onClose }: { game: GameState; player: P; onClose: () => void }) {
  const dispatch = useDispatch()
  const cards = useCards()
  const [q, setQ] = useState('')
  const [chosen, setChosen] = useState<string | null>(null)
  const [shuffleAfter, setShuffleAfter] = useState(true)
  const [chips, setChips] = useState<string[]>([])
  const list = useMemo(() => {
    const lib = game.players[player].zones.library.map((i) => game.cards[i]!)
    const term = q.trim().toLowerCase()
    // Chips in the same group are "or" (Swamp or Mountain); groups combine with the text box.
    const types = chips.filter((c) => !LAND_TYPES.includes(c))
    const lands = chips.filter((c) => LAND_TYPES.includes(c))
    const has = (type: string, word: string) => new RegExp(`\\b${word}\\b`).test(type)
    return lib
      .filter((c) => !term || `${instanceName(c, cards)} ${instanceType(c, cards)}`.toLowerCase().includes(term))
      .filter((c) => !types.length || types.some((t) => has(instanceType(c, cards), t)))
      .filter((c) => !lands.length || lands.some((t) => has(instanceType(c, cards), t)))
      .sort((a, b) => instanceName(a, cards).localeCompare(instanceName(b, cards)))
  }, [game, player, q, cards, chips])
  const go = (to: 'hand' | 'battlefield' | 'graveyard' | 'top') => {
    if (!chosen) return
    dispatch({ type: 'game/search', iid: chosen, to, shuffle: shuffleAfter })
    onClose()
  }
  return (
    <Sheet title="Search your library" onClose={onClose} wide testId="search-panel">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input autoFocus aria-label="Search library" placeholder="Name or type" value={q} onChange={(e) => setQ(e.target.value)} className="min-h-11 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100" />
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={shuffleAfter} onChange={(e) => setShuffleAfter(e.target.checked)} className="size-5" />
          Shuffle after
        </label>
      </div>
      <div role="group" aria-label="Quick filters" className="mb-2 flex flex-wrap gap-1">
        {SEARCH_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            aria-pressed={chips.includes(chip)}
            onClick={() => setChips(chips.includes(chip) ? chips.filter((x) => x !== chip) : [...chips, chip])}
            className={chips.includes(chip) ? sheetPrimary : sheetBtn}
          >
            {chip === 'Land' ? 'Lands' : chip === 'Basic' ? 'Basics' : chip}
          </button>
        ))}
        <span data-testid="search-count" className="min-h-11 content-center px-2 text-sm text-slate-400">
          {list.length} card{list.length === 1 ? '' : 's'}
        </span>
      </div>
      <div data-testid="search-results" className="grid grid-cols-[repeat(auto-fill,minmax(80px,1fr))] gap-2">
        {list.map((c) => (
          <button
            key={c.iid}
            type="button"
            aria-label={instanceName(c, cards)}
            onClick={() => setChosen(c.iid)}
            className={`relative aspect-[488/683] rounded-[5%] ${chosen === c.iid ? 'ring-4 ring-amber-400' : ''}`}
          >
            <InstanceFace c={c} visible />
          </button>
        ))}
      </div>
      <div className="sticky bottom-0 mt-2 flex flex-wrap gap-1.5 bg-slate-900 pt-2">
        <span className="min-h-11 flex-1 content-center text-sm text-slate-300">{chosen ? instanceName(game.cards[chosen]!, cards) : 'Choose a card'}</span>
        {(['hand', 'battlefield', 'graveyard', 'top'] as const).map((d) => (
          <button key={d} type="button" disabled={!chosen} className={d === 'hand' ? sheetPrimary : sheetBtn} onClick={() => go(d)}>
            {d === 'top' ? 'On top' : `To ${d}`}
          </button>
        ))}
      </div>
    </Sheet>
  )
}

// ---------- Tokens ----------

export function TokenDialog({ player, onClose }: { player: P; onClose: () => void }) {
  const dispatch = useDispatch()
  const { tokens } = useGameStore()
  const [spec, setSpec] = useState<TokenSpec>({ name: '', type: 'Token Creature', pt: '1/1', text: '' })
  const [count, setCount] = useState(1)
  const [filter, setFilter] = useState('')
  const make = (t: TokenSpec, n = count) => {
    dispatch({ type: 'game/createToken', player, token: t, count: n })
    onClose()
  }
  const fromSentence = (sentence: string): TokenSpec => {
    const pt = /(\d+\/\d+)/.exec(sentence)?.[1] ?? ''
    const named = /create (?:a|an|two|three|X|\w+) (?:tapped )?(?:\d+\/\d+ )?(?:legendary )?(?:[a-z ]+? )?([A-Z][\w' -]+?) (?:artifact |creature |enchantment )*tokens?/.exec(sentence)
    return { name: named?.[1]?.trim() || 'Token', type: pt ? 'Token Creature' : 'Token', pt, text: sentence }
  }
  const sources = tokens.tokenSources.filter((s) => !filter || `${s.source} ${s.sentence}`.toLowerCase().includes(filter.toLowerCase()))
  return (
    <Sheet title="Create token" onClose={onClose} wide testId="token-dialog">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {tokens.common.map((t) => (
          <button key={t.id} type="button" className={sheetPrimary} onClick={() => make(t)}>
            {t.name}
          </button>
        ))}
        <span className="text-sm text-slate-400">×</span>
        <input aria-label="How many" type="number" min={1} max={20} value={count} onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))} className="min-h-11 w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100" />
      </div>
      <fieldset className="mb-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        <legend className="mb-1 text-sm text-slate-400">Custom token</legend>
        <input aria-label="Token name" placeholder="Name" value={spec.name} onChange={(e) => setSpec({ ...spec, name: e.target.value })} className="min-h-11 rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100" />
        <input aria-label="Token type" placeholder="Type" value={spec.type} onChange={(e) => setSpec({ ...spec, type: e.target.value })} className="min-h-11 rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100" />
        <input aria-label="Token P/T" placeholder="P/T" value={spec.pt} onChange={(e) => setSpec({ ...spec, pt: e.target.value })} className="min-h-11 rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100" />
        <button type="button" className={sheetPrimary} disabled={!spec.name.trim()} onClick={() => make(spec)}>
          Create
        </button>
        <input aria-label="Token text" placeholder="Rules text" value={spec.text} onChange={(e) => setSpec({ ...spec, text: e.target.value })} className="col-span-2 min-h-11 rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100 sm:col-span-4" />
      </fieldset>
      <input aria-label="Filter token presets" placeholder="Filter the cube's token cards…" value={filter} onChange={(e) => setFilter(e.target.value)} className="mb-2 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-slate-100" />
      <ul className="flex flex-col gap-1">
        {sources.slice(0, 81).map((s) => (
          <li key={`${s.num}-${s.sentence}`}>
            <button type="button" onClick={() => setSpec(fromSentence(s.sentence))} className="w-full rounded-lg bg-slate-800/70 p-2 text-left text-sm text-slate-200 hover:bg-slate-700">
              <span className="font-semibold text-amber-200">{s.source}:</span> {s.sentence}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

// ---------- More, log, private views ----------

export function MoreSheet({ game, onClose, onToken }: { game: GameState; onClose: () => void; onToken: () => void }) {
  const dispatch = useDispatch()
  const { tokens } = useGameStore()
  const me = game.holder
  const [hattori, setHattori] = useState(false)
  const run = (a: GameAction) => {
    dispatch(a)
    onClose()
  }
  const treasure = tokens.common.find((t) => t.id === 'treasure') ?? { name: 'Treasure', type: 'Token Artifact — Treasure', pt: '', text: '{T}, Sacrifice this artifact: Add one mana of any color.' }
  return (
    <Sheet title="Table actions" onClose={onClose} testId="more-sheet">
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        <button type="button" className={sheetBtn} onClick={() => { onClose(); onToken() }}>
          Create token…
        </button>
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/coin' })}>
          Flip a coin
        </button>
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/dice', sides: 6 })}>
          Roll d6
        </button>
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/dice', sides: 20 })}>
          Roll d20
        </button>
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/addExtraTurn', player: me })}>
          Extra turn for me
        </button>
        <button type="button" data-testid="toggle-enforce-mana" className={sheetBtn} onClick={() => run({ type: 'game/toggleEnforceMana' })}>
          Enforce mana costs: {game.enforceMana === false ? 'off' : 'on'}
        </button>
        {!game.solo && (
          <>
            <button type="button" data-testid="toggle-handoffs" className={sheetBtn} onClick={() => run({ type: 'game/toggleAutoHandoffs' })}>
              Automatic hand-offs: {game.autoHandoffs === false ? 'off' : 'on'}
            </button>
            <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/revealHand' })}>
              Reveal my hand to {game.players[other(me)].name}
            </button>
            <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/lookAtHand', target: other(me) })}>
              Look at {game.players[other(me)].name}’s hand…
            </button>
            <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/controlNextTurn' })}>
              Control {game.players[other(me)].name}’s next turn
            </button>
            <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/toggleTableView' })}>
              {game.tableView ? 'Table view off' : 'Table view (hide both hands)'}
            </button>
          </>
        )}
        <button type="button" className={sheetBtn} onClick={() => run({ type: 'game/clearCombat' })}>
          Clear combat arrows
        </button>
      </div>
      <div className="mt-3 rounded-lg bg-slate-950/60 p-2">
        <p className="mb-1 text-sm font-semibold text-slate-200">Wheel (Void Century Reset, Echo)</p>
        {!game.solo && (
          <label className="mb-1 flex min-h-11 items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" checked={hattori} onChange={(e) => setHattori(e.target.checked)} className="size-5" />
            I have Hattori: {game.players[other(me)].name}’s draws become my Treasures
          </label>
        )}
        <button type="button" className={sheetPrimary} onClick={() => run({ type: 'game/wheel', replaceOpponentDraws: hattori, treasure })}>
          Both players wheel
        </button>
      </div>
      <button type="button" className={`${sheetBtn} mt-3 w-full bg-red-900 hover:bg-red-800`} onClick={() => window.confirm('Concede this game?') && run({ type: 'game/concede', player: me })}>
        {game.solo ? 'End practice' : 'Concede'}
      </button>
    </Sheet>
  )
}

export function LogSheet({ game, onClose }: { game: GameState; onClose: () => void }) {
  return (
    <Sheet title="Game log" onClose={onClose} testId="log-sheet">
      <ol className="flex flex-col-reverse gap-0.5 text-sm text-slate-300">
        {game.log.map((l, i) => (
          <li key={i}>
            <span className="mr-2 text-xs text-slate-500">T{l.turn}</span>
            {l.text}
          </li>
        ))}
      </ol>
    </Sheet>
  )
}

/** A hand revealed to the opponent (Brook), after a pass screen. */
export function RevealedHand({ game, onDone }: { game: GameState; onDone: () => void }) {
  const dispatch = useDispatch()
  const cards = useCards()
  const pv = game.privateView
  const [zoom, setZoom] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  if (!pv || pv.kind !== 'hand') return null
  const owner = game.players[pv.owner].name
  const handIids = game.players[pv.owner].zones.hand
  const act = (to: 'libraryBottom' | 'graveyard' | 'exile', thenDraw = false) =>
    chosen && dispatch({ type: 'game/actOnHandCard', iid: chosen, to, thenDraw })
  return (
    <Sheet title={`${owner}’s hand`} wide testId="revealed-hand">
      {pv.act && <p className="mb-2 text-sm text-slate-300">Tap a card to choose it, or just look and press Done.</p>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(90px,1fr))] gap-2">
        {handIids.map((iid) => (
          <div key={iid} className={`rounded-[5%] ${chosen === iid ? 'ring-4 ring-amber-400' : ''}`}>
            <Thumb c={game.cards[iid]!} visible={visibleTo(game, pv.viewer, iid)} className="w-full" onClick={() => (pv.act ? setChosen(chosen === iid ? null : iid) : setZoom(iid))} />
          </div>
        ))}
        {!handIids.length && <p className="text-slate-400">Their hand is empty.</p>}
      </div>
      {pv.act && (
        <div data-testid="hand-actions" className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="min-h-11 flex-1 content-center text-sm text-slate-300">{chosen ? instanceName(game.cards[chosen]!, cards) : 'No card chosen'}</span>
          <button type="button" disabled={!chosen} className={sheetPrimary} onClick={() => act('libraryBottom', true)}>
            Bottom of library, {owner} draws
          </button>
          <button type="button" disabled={!chosen} className={sheetBtn} onClick={() => act('libraryBottom')}>
            Bottom of library
          </button>
          <button type="button" disabled={!chosen} className={sheetBtn} onClick={() => act('graveyard')}>
            Discard
          </button>
          <button type="button" disabled={!chosen} className={sheetBtn} onClick={() => act('exile')}>
            Exile
          </button>
          <button type="button" disabled={!chosen} className={sheetBtn} onClick={() => setZoom(chosen)}>
            Zoom
          </button>
        </div>
      )}
      <button type="button" className={`${sheetPrimary} mt-3 w-full`} onClick={onDone}>
        {pv.act ? 'Done' : `Done — pass back to ${owner}`}
      </button>
      <TableZoom game={game} iid={zoom} viewer={pv.viewer} onClose={() => setZoom(null)} />
    </Sheet>
  )
}

export function basicLabel(c: CardInstance): string {
  return c.basic ? BASIC_NAMES[c.basic] : ''
}
