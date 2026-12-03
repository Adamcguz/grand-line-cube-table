import { ManaSymbol } from './ManaBar'
import { useMemo, useState } from 'react'
import { type Assignment, derived, lethalCreatures, proposeCombatDamage } from '../../engine/abilities/engine'
import { type Ask, type GameState, instanceName, visibleTo } from '../../engine/game'
import { useGameStore } from '../../store/useGameStore'
import { InstanceFace } from './CardView'
import { Sheet, sheetBtn, sheetPrimary } from './Sheet'

const useCards = () => useGameStore((s) => s.cards)

/** Name for a target: a card name or a player name. */
function targetName(game: GameState, t: string, cards: ReturnType<typeof useCards>): string {
  if (t.startsWith('player:')) return game.players[Number(t.slice(7)) as 0 | 1].name
  const c = game.cards[t]
  return c ? instanceName(c, cards) : t
}

function Pick({ game, iid, viewer, selected, onClick, label }: { game: GameState; iid: string; viewer: 0 | 1; selected?: boolean; onClick: () => void; label?: string }) {
  const c = game.cards[iid]
  if (!c) return null
  return (
    <button
      type="button"
      data-option={iid}
      aria-pressed={selected}
      aria-label={label ?? (visibleTo(game, viewer, iid) ? instanceName(c, useGameStore.getState().cards) : 'Hidden card')}
      onClick={onClick}
      className={`relative aspect-[488/683] w-full rounded-[5%] ${selected ? 'ring-4 ring-amber-400' : ''}`}
    >
      <InstanceFace c={c} visible={visibleTo(game, viewer, iid)} />
    </button>
  )
}

/** Answers the question a card script is waiting on. Shown to whoever must decide. */
export function DecisionPrompt({ game }: { game: GameState }) {
  const dispatch = useGameStore((s) => s.dispatch)
  const cards = useCards()
  const p = game.pending
  if (!p || game.screen !== 'table' || (game.holder !== p.ask.decider && !game.solo)) return null
  const answer = (value: unknown) => dispatch({ type: 'game/answer', value })
  return (
    <Sheet title={p.label} wide testId="decision">
      <p data-testid="decision-prompt" className="mb-2 text-sm text-amber-100">
        {p.ask.prompt}
      </p>
      <AskBody key={`${p.answers.length}-${p.ask.kind}`} game={game} ask={p.ask} answer={answer} cards={cards} />
      <button type="button" className={`${sheetBtn} mt-3 w-full`} onClick={() => dispatch({ type: 'game/skipTrigger' })}>
        Skip this ability
      </button>
    </Sheet>
  )
}

function AskBody({ game, ask, answer, cards }: { game: GameState; ask: Ask; answer: (v: unknown) => void; cards: ReturnType<typeof useCards> }) {
  const viewer = game.holder
  const [chosen, setChosen] = useState<string[]>([])
  const [n, setN] = useState(ask.kind === 'number' ? ask.min : 0)
  const [split, setSplit] = useState<number[]>(ask.kind === 'divide' ? ask.targets.map((_, i) => (i === 0 ? ask.amount : 0)) : [])
  const toggle = (iid: string, max: number) =>
    setChosen(chosen.includes(iid) ? chosen.filter((i) => i !== iid) : max === 1 ? [iid] : chosen.length < max ? [...chosen, iid] : chosen)

  switch (ask.kind) {
    case 'target': {
      const players = ask.options.filter((t) => t.startsWith('player:'))
      const cardsOpts = ask.options.filter((t) => !t.startsWith('player:'))
      return (
        <div data-testid="ask-target" className="flex flex-col gap-2">
          {players.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {players.map((t) => (
                <button key={t} type="button" data-option={t} className={sheetPrimary} onClick={() => answer(t)}>
                  {targetName(game, t, cards)}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(80px,1fr))] gap-2">
            {cardsOpts.map((t) => (
              <Pick key={t} game={game} iid={t} viewer={viewer} onClick={() => answer(t)} />
            ))}
          </div>
          {ask.optional && (
            <button type="button" className={sheetBtn} onClick={() => answer(null)}>
              No target
            </button>
          )}
        </div>
      )
    }
    case 'cards':
    case 'piles': {
      const max = ask.kind === 'cards' ? ask.max : ask.options.length
      const min = ask.kind === 'cards' ? ask.min : 0
      return (
        <div data-testid="ask-cards" className="flex flex-col gap-2">
          <div className="grid grid-cols-[repeat(auto-fill,minmax(80px,1fr))] gap-2">
            {ask.options.map((iid) => (
              <Pick key={iid} game={game} iid={iid} viewer={viewer} selected={chosen.includes(iid)} onClick={() => toggle(iid, max)} />
            ))}
          </div>
          <button type="button" data-testid="ask-confirm" disabled={chosen.length < min || chosen.length > max} className={sheetPrimary} onClick={() => answer(chosen)}>
            {ask.kind === 'piles'
              ? `Pile 1: ${chosen.length} card${chosen.length === 1 ? '' : 's'} · Pile 2: ${ask.options.length - chosen.length}`
              : min === 0 && chosen.length === 0
                ? 'Choose none'
                : `Choose ${chosen.length}`}
          </button>
        </div>
      )
    }
    case 'mode':
      return (
        <div data-testid="ask-mode" className="flex flex-col gap-1.5">
          {ask.labels.map((l, i) => (
            <button key={l} type="button" className={`${sheetPrimary} text-left`} onClick={() => answer(i)}>
              {l}
            </button>
          ))}
        </div>
      )
    case 'color':
      return (
        <div data-testid="ask-color" className="flex flex-wrap gap-2">
          {ask.options.map((c) => (
            <button key={c} type="button" data-option={c} aria-label={`Add ${c}`} className={`${sheetBtn} flex min-h-12 min-w-12 items-center justify-center`} onClick={() => answer(c)}>
              <ManaSymbol c={c} size="lg" />
            </button>
          ))}
        </div>
      )
    case 'yesNo':
      return (
        <div data-testid="ask-yesno" className="flex gap-2">
          <button type="button" className={`${sheetPrimary} flex-1`} onClick={() => answer(true)}>
            Yes
          </button>
          <button type="button" className={`${sheetBtn} flex-1`} onClick={() => answer(false)}>
            No
          </button>
        </div>
      )
    case 'number':
      return (
        <div className="flex items-center gap-2">
          <button type="button" className={sheetBtn} onClick={() => setN(Math.max(ask.min, n - 1))}>
            −
          </button>
          <span className="min-w-10 text-center text-xl font-bold text-amber-200">{n}</span>
          <button type="button" className={sheetBtn} onClick={() => setN(Math.min(ask.max, n + 1))}>
            +
          </button>
          <button type="button" className={sheetPrimary} onClick={() => answer(n)}>
            OK
          </button>
        </div>
      )
    case 'divide': {
      const total = split.reduce((a, b) => a + b, 0)
      return (
        <div data-testid="ask-divide" className="flex flex-col gap-1.5">
          {ask.targets.map((t, i) => (
            <div key={t} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-slate-200">{targetName(game, t, cards)}</span>
              <button type="button" className={sheetBtn} onClick={() => setSplit(split.map((v, j) => (j === i ? Math.max(0, v - 1) : v)))}>
                −
              </button>
              <span className="min-w-8 text-center font-bold text-amber-200">{split[i]}</span>
              <button type="button" className={sheetBtn} onClick={() => setSplit(split.map((v, j) => (j === i ? v + 1 : v)))}>
                +
              </button>
            </div>
          ))}
          <button type="button" disabled={total !== ask.amount} className={sheetPrimary} onClick={() => answer(split)}>
            {total === ask.amount ? 'Done' : `Divide exactly ${ask.amount} (now ${total})`}
          </button>
        </div>
      )
    }
    case 'arrange':
      return <ArrangeAsk game={game} ask={ask} answer={answer} />
  }
}

const DEST_LABEL = { top: 'Top', bottom: 'Bottom', graveyard: 'Graveyard', hand: 'Hand' } as const

function ArrangeAsk({ game, ask, answer }: { game: GameState; ask: Extract<Ask, { kind: 'arrange' }>; answer: (v: unknown) => void }) {
  const [dest, setDest] = useState<Record<string, keyof typeof DEST_LABEL>>(() => Object.fromEntries(ask.options.map((i) => [i, ask.dests[0] ?? 'top'])))
  const [order, setOrder] = useState(ask.options)
  const move = (iid: string, d: -1 | 1) => {
    const i = order.indexOf(iid)
    const j = i + d
    if (j < 0 || j >= order.length) return
    const next = [...order]
    next[i] = next[j]!
    next[j] = iid
    setOrder(next)
  }
  const pick = (d: keyof typeof DEST_LABEL) => order.filter((i) => dest[i] === d)
  return (
    <div data-testid="ask-arrange" className="flex flex-col gap-2">
      {order.map((iid, i) => (
        <div key={iid} data-arrange-iid={iid} className="flex items-center gap-2 rounded-lg bg-slate-950/60 p-1.5">
          <div className="w-14 shrink-0">
            <Pick game={game} iid={iid} viewer={game.holder} onClick={() => {}} />
          </div>
          <span className="min-w-0 flex-1 truncate text-sm text-slate-200">{i + 1}. {instanceName(game.cards[iid]!, useGameStore.getState().cards)}</span>
          <div className="flex flex-wrap justify-end gap-1">
            {ask.dests.map((d) => (
              <button key={d} type="button" aria-pressed={dest[iid] === d} onClick={() => setDest({ ...dest, [iid]: d })} className={dest[iid] === d ? sheetPrimary : sheetBtn}>
                {DEST_LABEL[d]}
              </button>
            ))}
            <button type="button" aria-label="Move up" className={sheetBtn} onClick={() => move(iid, -1)}>
              ↑
            </button>
            <button type="button" aria-label="Move down" className={sheetBtn} onClick={() => move(iid, 1)}>
              ↓
            </button>
          </div>
        </div>
      ))}
      <button type="button" data-testid="ask-confirm" className={sheetPrimary} onClick={() => answer({ top: pick('top'), bottom: pick('bottom'), graveyard: pick('graveyard'), hand: pick('hand') })}>
        Done
      </button>
    </div>
  )
}

/** "Waiting for Claude to choose…" for the player who doesn't hold the decision (solo never sees this). */
export function PendingBanner({ game }: { game: GameState }) {
  const p = game.pending
  if (!p || game.holder === p.ask.decider || game.solo) return null
  return (
    <div className="absolute inset-x-0 top-12 z-30 mx-auto w-fit rounded-xl bg-sky-900/95 px-4 py-2 text-slate-100 shadow-xl">
      Waiting for {game.players[p.ask.decider].name}: {p.label}
    </div>
  )
}

/** Recent abilities that resolved on their own. */
export function TriggerFeed({ game }: { game: GameState }) {
  const feed = game.feed ?? []
  if (!feed.length) return null
  return (
    <div data-testid="trigger-feed" className="pointer-events-none absolute left-2 top-1/2 z-20 flex max-w-[45vw] -translate-y-1/2 flex-col gap-0.5">
      {feed.slice(-3).map((f, i) => (
        <span key={`${i}-${f}`} className="truncate rounded bg-emerald-900/85 px-2 py-0.5 text-xs text-emerald-50 shadow">
          ✓ {f}
        </span>
      ))}
    </div>
  )
}

/** The proposed combat damage, editable, then confirmed. */
export function CombatDamageSheet({ game, onClose }: { game: GameState; onClose: () => void }) {
  const dispatch = useGameStore((s) => s.dispatch)
  const cards = useCards()
  const proposal = useMemo(() => proposeCombatDamage(game, cards), [game, cards])
  const [plan, setPlan] = useState<Assignment[]>(proposal)
  const set = (i: number, amount: number) => setPlan(plan.map((a, j) => (j === i ? { ...a, amount: Math.max(0, amount) } : a)))
  return (
    <Sheet title="Combat damage" onClose={onClose} testId="combat-damage">
      {plan.length === 0 && <p className="text-sm text-slate-400">No combat damage to deal.</p>}
      <ol className="flex flex-col gap-1">
        {plan.map((a, i) => {
          const kw = derived(game, a.source, cards).keywords
          return (
            <li key={`${a.source}-${a.target}-${a.step}`} data-assignment={`${a.source}>${a.target}`} className="flex items-center gap-2 text-sm text-slate-200">
              <span className="w-16 shrink-0 text-xs text-slate-400">{a.step === 1 ? 'First strike' : 'Regular'}</span>
              <span className="min-w-0 flex-1 truncate">
                {targetName(game, a.source, cards)} → {targetName(game, a.target, cards)}
                {kw.includes('lifelink') && <span className="ml-1 text-emerald-300">(lifelink)</span>}
                {kw.includes('deathtouch') && <span className="ml-1 text-fuchsia-300">(deathtouch)</span>}
              </span>
              <button type="button" className={sheetBtn} onClick={() => set(i, a.amount - 1)} aria-label="Less">
                −
              </button>
              <span className="min-w-6 text-center font-bold text-amber-200">{a.amount}</span>
              <button type="button" className={sheetBtn} onClick={() => set(i, a.amount + 1)} aria-label="More">
                +
              </button>
            </li>
          )
        })}
      </ol>
      <button
        type="button"
        data-testid="deal-damage"
        disabled={!plan.some((a) => a.amount > 0)}
        className={`${sheetPrimary} mt-3 w-full`}
        onClick={() => {
          dispatch({ type: 'game/combatDamage', assignments: plan })
          onClose()
        }}
      >
        Deal damage
      </button>
    </Sheet>
  )
}

/** Offers to put creatures with lethal damage or 0 toughness into the graveyard. */
export function DeathsBanner({ game }: { game: GameState }) {
  const dispatch = useGameStore((s) => s.dispatch)
  const cards = useCards()
  const lethal = useMemo(() => (game.pending ? [] : lethalCreatures(game, cards)), [game, cards])
  const [dismissed, setDismissed] = useState('')
  const key = lethal.join(',')
  if (!lethal.length || dismissed === key || game.screen !== 'table') return null
  return (
    <div data-testid="deaths-banner" className="absolute inset-x-0 bottom-1/3 z-30 mx-auto flex w-fit max-w-[95vw] flex-wrap items-center gap-2 rounded-xl bg-red-900/95 px-4 py-2 text-slate-100 shadow-xl">
      <span>
        {lethal.map((i) => instanceName(game.cards[i]!, cards)).join(', ')} {lethal.length === 1 ? 'has' : 'have'} lethal damage.
      </span>
      <button type="button" className="min-h-11 rounded-lg bg-amber-400 px-3 font-semibold text-slate-950" onClick={() => dispatch({ type: 'game/applyDeaths', iids: lethal })}>
        Put into graveyard
      </button>
      <button type="button" className="min-h-11 rounded-lg bg-slate-800 px-3 text-slate-200" onClick={() => setDismissed(key)}>
        Not now
      </button>
    </div>
  )
}
