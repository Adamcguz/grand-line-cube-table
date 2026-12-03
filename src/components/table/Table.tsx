import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core'
import { type CardInstance, type GameState, type P, PHASES, PHASE_LABEL, type Row, type Zone, instanceName, instanceType, other, stackOrder, turnHolder, visibleTo } from '../../engine/game'
import type { GameAction } from '../../engine/actions'
import { costChange } from '../../engine/abilities/costs'
import { manaPreview, previewFor, usableAbilities } from '../../engine/abilities/engine'
import { formatCost, parseCost } from '../../engine/mana'
import { type PayAsk, PayBar, PoolChip, payOrAsk } from './ManaBar'
import { useGameStore } from '../../store/useGameStore'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { CardBack, type CardNote, CardView, type Highlight, InstanceFace } from './CardView'
import { CombatBar, useCombat } from './CombatBar'
import { CombatDamageSheet, DeathsBanner, DecisionPrompt, PendingBanner, TriggerFeed } from './AbilityUI'
import {
  type ArrangeMode,
  ArrangePanel,
  CardMenu,
  LibrarySheet,
  LogSheet,
  MoreSheet,
  RevealedHand,
  SearchPanel,
  TableZoom,
  TokenDialog,
  ZoneSheet,
} from './Panels'

const btn = 'min-h-11 rounded-lg px-2.5 text-sm font-medium'

const dropTarget: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  if (hits.length) {
    // The most specific (smallest) target under the pointer wins.
    return [...hits].sort((a, b) => {
      const ra = args.droppableRects.get(a.id)
      const rb = args.droppableRects.get(b.id)
      return (ra ? ra.width * ra.height : 0) - (rb ? rb.width * rb.height : 0)
    })
  }
  return rectIntersection(args)
}

type Overlay =
  | { kind: 'zone'; player: P; zone: Zone }
  | { kind: 'library' }
  | { kind: 'arrange'; mode: ArrangeMode; n: number }
  | { kind: 'search' }
  | { kind: 'token' }
  | { kind: 'more' }
  | { kind: 'log' }
  | { kind: 'damage' }
  | null

/** The play table, seen by whoever holds the computer (they sit at the bottom). */
export function Table({ game }: { game: GameState }) {
  const { dispatch, undo, canUndo } = useGameStore()
  const viewer = game.holder
  const opp = other(viewer)
  const short = useMediaQuery('(max-height: 640px)')
  const [zoom, setZoom] = useState<string | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [attaching, setAttaching] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)

  const cardIndex = useGameStore((s) => s.cards)
  const combat = useCombat(game, viewer)
  const isLand = (iid: string) => /\bLand\b/.test(game.cards[iid] ? instanceType(game.cards[iid]!, cardIndex) : '')
  // Milestone 8: casts and abilities are paid from the pool; if it falls short, the pay bar asks.
  const [payAsk, setPayAsk] = useState<PayAsk | null>(null)
  const request = (a: GameAction) => {
    const ask = payOrAsk(game, a, viewer, cardIndex, dispatch)
    if (ask) setPayAsk(ask)
  }
  /** Double-click in hand: lands are played; everything else is cast (a permanent resolves at once if no one is asked). */
  const playFromHand = (iid: string) => {
    if (game.cards[iid]?.zone !== 'hand') return
    if (isLand(iid)) dispatch({ type: 'game/move', iid, to: 'battlefield' })
    else request({ type: 'game/cast', iid, quick: true })
  }
  /** Double-click on the battlefield: an untapped mana source taps for mana; anything else taps or untaps. */
  const onBattleDouble = (iid: string) => {
    const c = game.cards[iid]
    if (!c || c.zone !== 'battlefield') return
    if (!c.tapped && c.controller === viewer) {
      const mana = usableAbilities(game, iid, cardIndex).filter((a) => a.kind === 'activated' && a.mana)
      if (mana.length === 1) return request({ type: 'game/activate', iid, ability: mana[0]!.id })
      if (mana.length > 1) return setMenu(iid) // Water 7, Baltigo: pick which
    }
    toggleTap(iid)
  }

  // The combat damage sheet opens by itself once blockers are declared.
  const damageKey = game.combatStep === 'damage' && viewer === turnHolder(game) && game.screen === 'table' && !game.pending ? `${game.turn}:${game.combat.attacks.length}` : ''
  const openedDamage = useRef('')
  useEffect(() => {
    if (damageKey && openedDamage.current !== damageKey) {
      openedDamage.current = damageKey
      setOverlay({ kind: 'damage' })
    }
  }, [damageKey])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
  )

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null)
    const iid = String(e.active.id)
    const moved = Math.hypot(e.delta.x, e.delta.y)
    // A touch hold released without moving is a long-press: open the card menu.
    if (moved < 10) {
      if (typeof TouchEvent !== 'undefined' && e.activatorEvent instanceof TouchEvent) setMenu(iid)
      return
    }
    const id = e.over ? String(e.over.id) : ''
    if (!id) return
    const [pStr, zone, extra] = id.split(':') as [string, string, string | undefined]
    const target = Number(pStr) as P
    const c = game.cards[iid]
    if (!c) return
    // From hand, the stack or the battlefield casts it (a land is just played). Dropped on the stack it
    // waits there; dropped on the battlefield a permanent resolves at once when no one is asked to respond.
    if (c.zone === 'hand' && (zone === 'stack' || (zone === 'battlefield' && !isLand(iid)))) return request({ type: 'game/cast', iid, quick: zone === 'battlefield' })
    if (zone === 'stack') return dispatch({ type: 'game/move', iid, to: 'stack' })
    if (zone === 'battlefield') {
      const row = extra === 'lands' || extra === 'main' || extra === 'artifacts' ? (extra as Row) : undefined
      if (c.zone === 'battlefield' && c.controller !== target) return dispatch({ type: 'game/setController', iid, to: target })
      if (c.zone === 'battlefield' && (row === undefined || c.row === row)) return
      return dispatch({ type: 'game/move', iid, to: 'battlefield', row })
    }
    if (zone === 'library') return dispatch({ type: 'game/move', iid, to: 'library', position: extra === 'bottom' ? 'bottom' : 'top' })
    if (zone === 'hand' || zone === 'graveyard' || zone === 'exile') {
      if (c.zone === zone) return
      return dispatch({ type: 'game/move', iid, to: zone as Zone })
    }
  }

  // Attach mode: the next card tapped becomes the host.
  const onCardZoom = (iid: string) => {
    if (!attaching && combat.tap(iid)) return
    if (attaching) {
      if (iid !== attaching) dispatch({ type: 'game/attach', iid: attaching, to: iid })
      setAttaching(null)
      return
    }
    setZoom(iid)
  }
  const toggleTap = (iid: string) => {
    const c = game.cards[iid]
    if (c?.zone === 'battlefield') dispatch({ type: c.tapped ? 'game/untap' : 'game/tap', iid })
  }

  const notes = useNotes(game, viewer)
  const cardProps: CardProps = { game, viewer, onZoom: onCardZoom, onMenu: setMenu, highlightOf: combat.highlight, noteOf: (iid) => notes.get(iid) }
  const top = stackOrder(game).at(-1)
  const pv = game.privateView
  const showTopLook = pv?.kind === 'topLook' && pv.viewer === viewer
  const showHandReveal = pv?.kind === 'hand' && pv.viewer === viewer
  const lowLife = game.stage === 'playing' && !game.solo ? ([0, 1] as P[]).find((p) => game.players[p].life <= 0) : undefined

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={dropTarget}
      onDragStart={(e) => setDragging(String(e.active.id))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(null)}
    >
      <main data-testid="table" data-holder={viewer} className="relative flex h-dvh flex-col overflow-hidden bg-slate-950 select-none">
        {/* Opponent */}
        {!game.solo && (
          <>
            <PlayerBar
              game={game}
              player={opp}
              viewer={viewer}
              onZone={(zone) => setOverlay({ kind: 'zone', player: opp, zone })}
              short={short}
              onName={combat.tapPlayer}
              target={combat.mode === 'attack' && !!combat.selected}
            />
            <section aria-label={`${game.players[opp].name}'s battlefield`} className={`flex min-h-0 ${short ? 'flex-[8_1_0%]' : 'flex-[10_1_0%]'} flex-col border-b border-slate-800/80`}>
              {short ? (
                <BattleRow game={game} player={opp} row="all" props={cardProps} onDouble={onBattleDouble} />
              ) : (
                <>
                  <BackRow game={game} player={opp} props={cardProps} onDouble={onBattleDouble} />
                  <BattleRow game={game} player={opp} row="main" props={cardProps} onDouble={onBattleDouble} />
                </>
              )}
            </section>
          </>
        )}

        {/* Centre bar */}
        <CenterBar
          game={game}
          short={short}
          canUndo={canUndo()}
          onUndo={undo}
          onMore={() => setOverlay({ kind: 'more' })}
          onLog={() => setOverlay({ kind: 'log' })}
          onDamage={() => setOverlay({ kind: 'damage' })}
          props={cardProps}
        />

        {/* Me */}
        <section aria-label="Your battlefield" className={`flex min-h-0 ${game.solo ? 'flex-[24_1_0%]' : short ? 'flex-[9_1_0%]' : 'flex-[12_1_0%]'} flex-col`}>
          {short && !game.solo ? (
            <BattleRow game={game} player={viewer} row="all" props={cardProps} onDouble={onBattleDouble} draggable />
          ) : (
            <>
              <BattleRow game={game} player={viewer} row="main" props={cardProps} onDouble={onBattleDouble} draggable />
              <BackRow game={game} player={viewer} props={cardProps} onDouble={onBattleDouble} draggable />
            </>
          )}
        </section>
        <CombatBar game={game} combat={combat} short={short} />
        <PlayerBar game={game} player={viewer} viewer={viewer} onZone={(zone) => setOverlay(zone === 'library' ? { kind: 'library' } : { kind: 'zone', player: viewer, zone })} short={short} mine />
        <HandStrip game={game} player={viewer} props={cardProps} short={short} onDouble={playFromHand} />

        {attaching && (
          <div className="absolute inset-x-0 top-1/2 z-30 mx-auto w-fit -translate-y-1/2 rounded-xl bg-amber-400 px-4 py-2 font-semibold text-slate-950 shadow-xl">
            Tap the card to attach to ·{' '}
            <button type="button" className="underline" onClick={() => setAttaching(null)}>
              cancel
            </button>
          </div>
        )}
        {lowLife !== undefined && (
          <div data-testid="life-zero" className="absolute inset-x-0 top-1/3 z-30 mx-auto flex w-fit flex-wrap items-center gap-2 rounded-xl bg-red-900/95 px-4 py-2 text-slate-100 shadow-xl">
            {game.players[lowLife].name} is at {game.players[lowLife].life} life.
            <button type="button" className={`${btn} bg-amber-400 text-slate-950`} onClick={() => dispatch({ type: 'game/declareWinner', player: other(lowLife) })}>
              {game.players[other(lowLife)].name} wins
            </button>
          </div>
        )}
        {game.response && game.holder !== game.response.asker && game.response.reason !== 'spell' && (
          <div data-testid="response-banner" className="absolute inset-x-0 top-12 z-30 mx-auto flex w-fit items-center gap-2 rounded-xl bg-sky-900/95 px-4 py-2 text-slate-100 shadow-xl">
            {game.players[game.response.asker].name} asked for a response.
            <button type="button" className={`${btn} bg-amber-400 text-slate-950`} onClick={() => dispatch({ type: 'game/responseDone' })}>
              Done — pass back
            </button>
          </div>
        )}
        {game.response?.reason === 'spell' && game.holder !== game.response.asker && !game.pending && top && (
          <div data-testid="respond-banner" className="absolute inset-x-2 top-12 z-30 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-xl bg-sky-900/95 px-4 py-2 text-slate-100 shadow-xl">
            <span className="min-w-0 flex-1">
              {game.players[game.response.asker].name} cast <b>{game.cards[top] ? instanceName(game.cards[top]!, cardIndex) : 'a spell'}</b>. Respond with an instant, or pass to let it resolve.
              {combat.hints.size > 0 && <span className="block text-xs text-emerald-300">Cards you could cast now are outlined in green.</span>}
            </span>
            <button type="button" data-testid="respond-pass" className={`${btn} bg-amber-400 text-slate-950`} onClick={() => dispatch({ type: 'game/responseDone' })}>
              Pass — let it resolve
            </button>
          </div>
        )}
        <CombatLayer game={game} planned={combat.mode ? combat.planned : null} />
        <TriggerFeed game={game} />
        <PendingBanner game={game} />
        <DeathsBanner game={game} />
      </main>

      <DragOverlay dropAnimation={null}>
        {dragging && game.cards[dragging] && (
          <div className="aspect-[488/683] h-[18vh] rotate-3 opacity-90 shadow-2xl">
            <InstanceFace c={game.cards[dragging]!} visible={visibleTo(game, viewer, dragging)} />
          </div>
        )}
      </DragOverlay>

      {overlay?.kind === 'zone' && (
        <ZoneSheet game={game} player={overlay.player} zone={overlay.zone} viewer={viewer} onZoom={setZoom} onMenu={(i) => { setOverlay(null); setMenu(i) }} onClose={() => setOverlay(null)} />
      )}
      {overlay?.kind === 'library' && (
        <LibrarySheet
          game={game}
          player={viewer}
          onClose={() => setOverlay(null)}
          onArrange={(mode, n) => setOverlay({ kind: 'arrange', mode, n })}
          onSearch={() => setOverlay({ kind: 'search' })}
        />
      )}
      {overlay?.kind === 'arrange' && (
        <ArrangePanel game={game} player={viewer} iids={game.players[viewer].zones.library.slice(0, overlay.n)} mode={overlay.mode} onDone={() => setOverlay(null)} />
      )}
      {overlay?.kind === 'search' && <SearchPanel game={game} player={viewer} onClose={() => setOverlay(null)} />}
      {overlay?.kind === 'token' && <TokenDialog player={viewer} onClose={() => setOverlay(null)} />}
      {overlay?.kind === 'more' && <MoreSheet game={game} onClose={() => setOverlay(null)} onToken={() => setOverlay({ kind: 'token' })} />}
      {overlay?.kind === 'log' && <LogSheet game={game} onClose={() => setOverlay(null)} />}
      {overlay?.kind === 'damage' && <CombatDamageSheet game={game} onClose={() => setOverlay(null)} />}
      <DecisionPrompt game={game} />
      {showTopLook && pv?.kind === 'topLook' && <ArrangePanel game={game} player={pv.owner} iids={pv.iids} mode="katakuri" onDone={() => {}} />}
      {showHandReveal && <RevealedHand game={game} onDone={() => dispatch({ type: 'game/closePrivate' })} />}
      {/* Zoom and the card menu draw above any open sheet. */}
      <TableZoom game={game} iid={zoom} viewer={viewer} onClose={() => setZoom(null)} onMenu={setMenu} />
      {menu && <CardMenu game={game} iid={menu} viewer={viewer} onClose={() => setMenu(null)} onAttachMode={setAttaching} request={request} />}
      {payAsk && game.screen === 'table' && <PayBar game={game} ask={payAsk} viewer={viewer} onDone={() => setPayAsk(null)} />}
    </DndContext>
  )
}

interface CardProps {
  game: GameState
  viewer: P
  onZoom: (iid: string) => void
  onMenu: (iid: string) => void
  highlightOf?: (iid: string) => Highlight
  noteOf?: (iid: string) => CardNote | undefined
}

/**
 * Notes on cards (Milestone 8): the real cost of a card in your hand when something changes it, storm
 * and X previews, X spells, and how much a variable mana source would make now.
 */
function useNotes(game: GameState, viewer: P): Map<string, CardNote> {
  const cards = useGameStore((s) => s.cards)
  return useMemo(() => {
    const out = new Map<string, CardNote>()
    if (game.stage !== 'playing' || game.screen !== 'table') return out
    for (const iid of game.players[viewer].zones.hand) {
      const c = game.cards[iid]
      if (!c || c.basic) continue
      const change = costChange(game, iid, cards)
      const preview = previewFor(game, iid, cards)
      const printed = c.num ? (cards[c.num]?.cost ?? '') : ''
      if (change) out.set(iid, { cost: formatCost(change.cost), tone: change.delta < 0 ? 'cheaper' : 'dearer', text: preview ?? undefined })
      else if (preview) out.set(iid, { text: preview, tone: 'info' })
      else if (parseCost(printed).x) out.set(iid, { text: 'X', tone: 'info' })
    }
    for (const p of [0, 1] as P[]) {
      for (const iid of game.players[p].zones.battlefield) {
        const n = manaPreview(game, iid, cards)
        if (n !== null) out.set(iid, { text: `+${n} mana`, tone: 'mana' })
      }
    }
    return out
  }, [game, viewer, cards])
}

function Drop({ id, className, children, label }: { id: string; className: string; children: ReactNode; label?: string }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <div ref={setNodeRef} data-drop={id} aria-label={label} className={`${className} ${isOver ? 'bg-amber-400/10 outline outline-2 -outline-offset-2 outline-amber-400/60' : ''}`}>
      {children}
    </div>
  )
}

/** The back row: lands on the left, noncreature artifacts on the right (Milestone 8). */
function BackRow(p: { game: GameState; player: P; props: CardProps; onDouble: (iid: string) => void; draggable?: boolean }) {
  return (
    <div className="flex min-h-0 flex-1">
      <BattleRow {...p} row="lands" className="flex-[3_1_0%]" />
      <BattleRow {...p} row="artifacts" className="flex-[2_1_0%] border-l border-dashed border-slate-800" />
    </div>
  )
}

function BattleRow({
  game,
  player,
  row,
  props,
  onDouble,
  draggable,
  className = 'flex-1',
}: {
  game: GameState
  player: P
  row: Row | 'all'
  props: CardProps
  onDouble: (iid: string) => void
  draggable?: boolean
  className?: string
}) {
  const all = game.players[player].zones.battlefield.map((i) => game.cards[i]!).filter(Boolean)
  const free = all.filter((c) => !(c.attachedTo && game.cards[c.attachedTo]?.zone === 'battlefield'))
  // One combined row on short screens: lands on the left, then creatures, then artifacts.
  const rowOf = (c: CardInstance): Row => (c.row === 'lands' || c.row === 'artifacts' ? c.row : 'main')
  const hosts =
    row === 'all'
      ? (['lands', 'main', 'artifacts'] as const).flatMap((r) => free.filter((c) => rowOf(c) === r))
      : free.filter((c) => rowOf(c) === row)
  const divider = (i: number) => row === 'all' && i > 0 && rowOf(hosts[i]!) !== rowOf(hosts[i - 1]!)
  const dropId = `${player}:battlefield:${row === 'all' ? 'auto' : row}`
  const label = row === 'lands' ? 'Lands' : row === 'artifacts' ? 'Artifacts' : row === 'main' ? 'Creatures & other permanents' : 'Battlefield'
  return (
    <Drop id={dropId} label={`${game.players[player].name} ${label.toLowerCase()}`} className={`flex min-h-0 min-w-0 ${className} items-stretch gap-1 overflow-x-auto overflow-y-hidden px-2 py-1`}>
      {hosts.length === 0 && <span className="self-center text-xs text-slate-700">{label}</span>}
      {hosts.map((c, i) => {
        const attachments = all.filter((a) => a.attachedTo === c.iid)
        return (
          <div key={c.iid} data-row={rowOf(c)} className={`flex h-full shrink-0 ${divider(i) ? 'ml-2 border-l-2 border-slate-700 pl-2' : ''}`}>
            <CardView {...props} iid={c.iid} highlight={props.highlightOf?.(c.iid)} note={props.noteOf?.(c.iid)} draggable={draggable || c.controller === props.viewer} onDoubleClick={onDouble} className="z-10 h-full" />
            {attachments.map((a) => (
              <CardView key={a.iid} {...props} iid={a.iid} draggable={draggable || a.controller === props.viewer} onDoubleClick={onDouble} className="-ml-[12%] h-[82%] self-end opacity-95" />
            ))}
          </div>
        )
      })}
    </Drop>
  )
}

function HandStrip({ game, player, props, short, onDouble }: { game: GameState; player: P; props: CardProps; short: boolean; onDouble: (iid: string) => void }) {
  const hand = game.players[player].zones.hand
  return (
    <Drop id={`${player}:hand`} label="Your hand" className={`flex min-h-0 ${short ? 'flex-[8_1_0%]' : 'flex-[7_1_0%]'} items-stretch gap-1 overflow-x-auto overflow-y-hidden border-t border-slate-800 bg-slate-900/70 px-2 py-1`}>
      <div data-testid="my-hand" className="contents">
        {hand.map((iid) => (
          <CardView key={iid} {...props} iid={iid} highlight={props.highlightOf?.(iid)} note={props.noteOf?.(iid)} onDoubleClick={onDouble} draggable className="h-full" />
        ))}
      </div>
      {hand.length === 0 && <span className="self-center text-xs text-slate-600">Your hand is empty</span>}
    </Drop>
  )
}

function ZoneButton({ id, label, count, onClick, testId }: { id: string; label: string; count: number; onClick: () => void; testId: string }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  return (
    <button ref={setNodeRef} type="button" data-testid={testId} data-drop={id} onClick={onClick} className={`${btn} shrink-0 bg-slate-800 text-slate-200 ${isOver ? 'ring-2 ring-amber-400' : ''}`}>
      {label} <span className="tabular-nums text-amber-300">{count}</span>
    </button>
  )
}

function PlayerBar({
  game,
  player,
  viewer,
  onZone,
  short,
  mine,
  onName,
  target,
}: {
  game: GameState
  player: P
  viewer: P
  onZone: (z: Zone) => void
  short: boolean
  mine?: boolean
  onName?: () => void
  target?: boolean
}) {
  const { dispatch } = useGameStore()
  const pl = game.players[player]
  const z = pl.zones
  const active = game.active === player && game.stage === 'playing'
  const lifeBtn = 'min-h-11 min-w-9 rounded-md bg-slate-800 px-1 text-xs text-slate-200'
  const ab = (shortLabel: string, longLabel: string) => (short ? shortLabel : longLabel)
  return (
    <div data-testid={mine ? 'my-bar' : 'opp-bar'} className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-slate-800 bg-slate-900 px-2 py-0.5">
      <button
        type="button"
        data-player-target={player}
        data-target={target || undefined}
        onClick={onName}
        className={`min-h-11 shrink-0 rounded-lg px-2 py-1 font-semibold ${active ? 'bg-amber-400 text-slate-950' : 'text-amber-200'} ${target ? 'ring-4 ring-violet-400' : ''}`}
      >
        {active ? '▶ ' : ''}
        {pl.name}
      </button>
      <div className="flex shrink-0 items-center gap-0.5" aria-label={`${pl.name} life`}>
        <button type="button" className={lifeBtn} onClick={() => dispatch({ type: 'game/life', player, delta: -5 })}>
          −5
        </button>
        <button type="button" className={lifeBtn} aria-label={`${pl.name} lose 1 life`} onClick={() => dispatch({ type: 'game/life', player, delta: -1 })}>
          −1
        </button>
        <span data-testid={`life-${player}`} className="min-w-10 text-center text-xl font-bold tabular-nums text-slate-50">
          {pl.life}
        </span>
        <button type="button" className={lifeBtn} aria-label={`${pl.name} gain 1 life`} onClick={() => dispatch({ type: 'game/life', player, delta: 1 })}>
          +1
        </button>
        <button type="button" className={lifeBtn} onClick={() => dispatch({ type: 'game/life', player, delta: 5 })}>
          +5
        </button>
      </div>
      <PoolChip game={game} player={player} mine={mine} />
      {!mine && (
        <span data-testid="opp-hand" className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-slate-800 px-2 text-sm text-slate-300" title="Cards in hand">
          <span className="flex h-7">
            {z.hand.slice(0, 8).map((iid, i) => (
              <span key={iid} data-iid={iid} className="aspect-[488/683] h-full" style={{ marginLeft: i ? -12 : 0 }}>
                {visibleTo(game, viewer, iid) ? <InstanceFace c={game.cards[iid]!} visible /> : <CardBack />}
              </span>
            ))}
          </span>
          <span className="tabular-nums text-amber-300">{z.hand.length}</span>
        </span>
      )}
      <ZoneButton id={`${player}:library:top`} testId={`library-${player}`} label={ab('Lib', 'Library')} count={z.library.length} onClick={() => mine && onZone('library')} />
      {mine && <ZoneButton id={`${player}:library:bottom`} testId={`library-bottom-${player}`} label={ab('Bot', 'Lib bottom')} count={0} onClick={() => onZone('library')} />}
      <ZoneButton id={`${player}:graveyard`} testId={`graveyard-${player}`} label={ab('GY', 'Graveyard')} count={z.graveyard.length} onClick={() => onZone('graveyard')} />
      <ZoneButton id={`${player}:exile`} testId={`exile-${player}`} label={ab('Ex', 'Exile')} count={z.exile.length} onClick={() => onZone('exile')} />
      {z.companion.length > 0 && <ZoneButton id={`${player}:companion`} testId={`companion-${player}`} label={ab('Comp', 'Companion')} count={z.companion.length} onClick={() => onZone('companion')} />}
      {mine && z.sideboard.length > 0 && !game.tableView && <ZoneButton id={`${player}:sideboard`} testId={`sideboard-${player}`} label={ab('SB', 'Sideboard')} count={z.sideboard.length} onClick={() => onZone('sideboard')} />}
      {visibleTo(game, viewer, z.hand[0] ?? '') && !mine && <span className="text-xs text-fuchsia-300">hand visible to you</span>}
      <Emblems game={game} player={player} />
    </div>
  )
}

/** A player's emblems: a chip that opens the list of their texts. */
function Emblems({ game, player }: { game: GameState; player: P }) {
  const [open, setOpen] = useState(false)
  const list = (game.emblems ?? []).filter((e) => e.owner === player)
  if (!list.length) return null
  return (
    <span className="relative shrink-0">
      <button type="button" data-testid={`emblems-${player}`} onClick={() => setOpen((o) => !o)} className="min-h-11 rounded-md bg-violet-800 px-2 text-xs text-violet-50">
        ✦ {list.length === 1 ? 'Emblem' : `${list.length} emblems`}
      </button>
      {open && (
        <span role="dialog" aria-label="Emblems" className="fixed inset-x-4 top-12 z-40 mx-auto block max-w-md rounded-xl bg-slate-900 p-3 text-sm text-slate-100 shadow-xl ring-1 ring-violet-500">
          {list.map((e) => (
            <span key={e.id} className="mb-2 block">
              ✦ {e.text}
            </span>
          ))}
          <button type="button" onClick={() => setOpen(false)} className="min-h-11 w-full rounded-md bg-slate-800">
            Close
          </button>
        </span>
      )}
    </span>
  )
}

function CenterBar({
  game,
  short,
  canUndo,
  onUndo,
  onMore,
  onLog,
  onDamage,
  props,
}: {
  game: GameState
  short: boolean
  canUndo: boolean
  onUndo: () => void
  onMore: () => void
  onLog: () => void
  onDamage: () => void
  props: CardProps
}) {
  const { dispatch } = useGameStore()
  const stack = stackOrder(game)
  const extra = game.extraTurns.map((p) => game.players[p].name).join(', ')
  return (
    <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-y border-slate-800 bg-slate-900/90 px-2 py-0.5">
      <span className="shrink-0 text-xs text-slate-400">
        T{game.turn}
        {extra && <span title="Extra turns queued"> +{extra}</span>}
      </span>
      <div role="group" aria-label="Phases" className="flex shrink-0 gap-0.5">
        {PHASES.map((ph) => (
          <button
            key={ph}
            type="button"
            aria-pressed={game.phase === ph}
            onClick={() => dispatch({ type: 'game/setPhase', phase: ph })}
            className={`min-h-11 rounded-md px-1.5 text-xs ${game.phase === ph ? 'bg-amber-400 font-semibold text-slate-950' : 'bg-slate-800 text-slate-300'}`}
          >
            {short ? PHASE_LABEL[ph].replace('Main ', 'M').slice(0, 4) : PHASE_LABEL[ph]}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => dispatch({ type: 'game/nextPhase' })} className={`${btn} shrink-0 bg-slate-700 text-slate-100`}>
        Next ▸
      </button>
      {(game.turnFlags?.['cast:all'] ?? 0) > 0 && (
        <span
          data-testid="storm-count"
          className="flex min-h-11 shrink-0 items-center rounded-lg bg-violet-900/80 px-2 text-xs font-semibold text-violet-100"
          title={`Spells cast this turn: ${game.players[0].name} ${game.turnFlags?.['cast:0'] ?? 0}, ${game.players[1].name} ${game.turnFlags?.['cast:1'] ?? 0}`}
        >
          ⚡ Storm {game.turnFlags?.['cast:all']}
          {!short && !game.solo && (
            <span className="ml-1 font-normal text-violet-300">
              ({game.players[0].name} {game.turnFlags?.['cast:0'] ?? 0} · {game.players[1].name} {game.turnFlags?.['cast:1'] ?? 0})
            </span>
          )}
        </span>
      )}
      <button type="button" onClick={() => dispatch({ type: 'game/endTurn' })} className={`${btn} shrink-0 bg-amber-400 font-semibold text-slate-950`}>
        End turn
      </button>
      {stack.length > 0 && (
        <Drop id="0:stack" label="Stack" className="flex h-12 shrink-0 items-center gap-1 rounded-lg bg-slate-800/80 px-1">
          {stack.map((iid) => (
            <div key={iid} className="flex h-full items-center gap-0.5">
              <CardView {...props} iid={iid} draggable className="h-full" />
              <button type="button" onClick={() => dispatch({ type: 'game/resolve', iid })} className="min-h-11 rounded-md bg-emerald-600 px-2 text-xs font-semibold text-white">
                Resolve
              </button>
            </div>
          ))}
        </Drop>
      )}
      {stack.length === 0 && (
        <Drop id="0:stack" label="Stack" className="flex min-h-11 shrink-0 items-center rounded-lg border border-dashed border-slate-700 px-2 text-xs text-slate-500">
          Stack
        </Drop>
      )}
      {game.combat.attacks.length > 0 && (
        <button type="button" onClick={onDamage} className={`${btn} shrink-0 font-semibold ${game.combatStep === 'done' ? 'bg-slate-800 text-slate-300' : 'bg-red-700 text-white'}`}>
          {short ? 'Damage' : 'Combat damage'}
        </button>
      )}
      <span className="flex-1" />
      {game.lastRoll && <span className="shrink-0 rounded bg-slate-800 px-2 py-1 text-xs text-amber-200">{game.lastRoll}</span>}
      {!game.solo && !game.response && (
        <button type="button" onClick={() => dispatch({ type: 'game/askResponse' })} className={`${btn} shrink-0 bg-sky-800 text-slate-100`}>
          {short ? 'Respond?' : 'Ask for a response'}
        </button>
      )}
      {!game.solo && (
        <button type="button" onClick={() => dispatch({ type: 'game/pass' })} className={`${btn} shrink-0 bg-slate-800 text-slate-200`}>
          Pass
        </button>
      )}
      <button type="button" disabled={!canUndo} onClick={onUndo} className={`${btn} shrink-0 bg-slate-800 text-slate-200 disabled:opacity-40`}>
        Undo
      </button>
      <button type="button" onClick={onLog} className={`${btn} shrink-0 bg-slate-800 text-slate-200`}>
        Log
      </button>
      <button type="button" onClick={onMore} className={`${btn} shrink-0 bg-slate-800 text-slate-200`}>
        ☰ More
      </button>
    </div>
  )
}

/** Attack and block arrows, measured from the cards on screen. */
function CombatLayer({ game, planned }: { game: GameState; planned: { attacks: { iid: string; target: string }[]; blocks: { iid: string; blocking: string }[] } | null }) {
  const [lines, setLines] = useState<{ x1: number; y1: number; x2: number; y2: number; block: boolean }[]>([])
  const attacks = planned?.attacks.length ? planned.attacks : game.combat.attacks
  const blocks = planned?.blocks.length ? planned.blocks : game.combat.blocks
  const key = JSON.stringify({ attacks, blocks }) + game.holder
  useLayoutEffect(() => {
    if (!attacks.length && !blocks.length) {
      setLines([])
      return
    }
    const center = (el: Element | null) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }
    const measure = () => {
      const out: typeof lines = []
      for (const a of attacks) {
        const from = center(document.querySelector(`[data-iid="${a.iid}"]`))
        const owner = game.cards[a.iid]?.controller ?? 0
        const to = center(a.target === 'player' ? document.querySelector(`[data-player-target="${other(owner)}"]`) : document.querySelector(`[data-iid="${a.target}"]`))
        if (from && to) out.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, block: false })
      }
      for (const b of blocks) {
        const from = center(document.querySelector(`[data-iid="${b.iid}"]`))
        const to = center(document.querySelector(`[data-iid="${b.blocking}"]`))
        if (from && to) out.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, block: true })
      }
      setLines(out)
    }
    measure()
    window.addEventListener('resize', measure)
    const id = window.setInterval(measure, 500)
    return () => {
      window.removeEventListener('resize', measure)
      window.clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => undefined, [])
  if (!lines.length) return null
  return (
    <svg data-testid="combat-arrows" className="pointer-events-none fixed inset-0 z-20 h-full w-full">
      <defs>
        <marker id="arrow-a" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" fill="#f87171" />
        </marker>
        <marker id="arrow-b" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
          <path d="M0,0 L8,4 L0,8 z" fill="#60a5fa" />
        </marker>
      </defs>
      {lines.map((l, i) => (
        <line
          key={i}
          data-arrow={l.block ? 'block' : 'attack'}
          x1={l.x1}
          y1={l.y1}
          x2={l.x2}
          y2={l.y2}
          stroke={l.block ? '#60a5fa' : '#f87171'}
          strokeWidth={4}
          strokeLinecap="round"
          markerEnd={`url(#${l.block ? 'arrow-b' : 'arrow-a'})`}
          opacity={0.85}
        />
      ))}
    </svg>
  )
}
