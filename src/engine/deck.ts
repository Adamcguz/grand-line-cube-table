// Deck building: deck/sideboard/companion moves, basics, checks, stats, text import and export.
// Pure: no React, DOM or storage.

import type { DeckAction } from './actions'
import { type Card, type ColorLetter, COLORS, isLand } from './cards'

export type BasicCounts = Record<ColorLetter, number>
export const BASIC_NAMES: Record<ColorLetter, string> = {
  W: 'Plains',
  U: 'Island',
  B: 'Swamp',
  R: 'Mountain',
  G: 'Forest',
}
export const MIN_DECK = 40
export const AUTO_LAND_COUNT = 17

export interface Deck {
  id: string
  name: string
  owner: string
  source: { draftId: string; seat: number } | 'import' | 'cube'
  /** Every non-basic card available to this deck (the drafted pool). */
  pool: string[]
  main: string[]
  companion: string | null
  basics: BasicCounts
  locked: boolean
  log: string[]
}

export type CardIndex = Record<string, Card>

export const NO_BASICS: BasicCounts = { W: 0, U: 0, B: 0, R: 0, G: 0 }

export function createDeck(args: {
  id: string
  name: string
  owner: string
  source: Deck['source']
  pool: string[]
  main?: string[]
  companion?: string | null
  basics?: BasicCounts
}): Deck {
  return {
    id: args.id,
    name: args.name,
    owner: args.owner,
    source: args.source,
    pool: [...args.pool],
    main: [...(args.main ?? [])],
    companion: args.companion ?? null,
    basics: { ...NO_BASICS, ...args.basics },
    locked: false,
    log: [`Deck created for ${args.owner}`],
  }
}

/** Sideboard = pool minus main minus companion. Derived, never stored. */
/** A test deck (Milestone 7): built from the whole cube, one copy of each card. */
export function createTestDeck(args: { id: string; name: string; owner: string; cards: string[] }): Deck {
  return createDeck({ id: args.id, name: args.name, owner: args.owner, source: 'cube', pool: args.cards })
}

export const isTestDeck = (deck: Deck): boolean => deck.source === 'cube'

export function sideboard(deck: Deck): string[] {
  const used = new Set([...deck.main, ...(deck.companion ? [deck.companion] : [])])
  return deck.pool.filter((n) => !used.has(n))
}

export function basicTotal(deck: Deck): number {
  return COLORS.reduce((t, c) => t + deck.basics[c], 0)
}

export function mainCount(deck: Deck): number {
  return deck.main.length + basicTotal(deck)
}

const PERMANENT = /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/

export function isPermanent(card: Pick<Card, 'type'>): boolean {
  return PERMANENT.test(card.type)
}

export type CompanionRule =
  | { kind: 'maxPermanentMV'; max: number }
  | { kind: 'uniqueNonlandNames' }
  | { kind: 'unknown'; text: string }
  | null

/** Read a companion's deckbuilding condition from its own rules text. Null if the card isn't a companion. */
export function companionRule(card: Pick<Card, 'text'>): CompanionRule {
  const m = /Companion\s*[:—-]\s*([^.]*)\./i.exec(card.text)
  if (!m) return null
  const cond = m[1] ?? ''
  const mv = /permanent card in your starting deck has mana value (\d+) or less/i.exec(cond)
  if (mv) return { kind: 'maxPermanentMV', max: Number(mv[1]) }
  if (/nonland card in your starting deck has a different name/i.test(cond)) return { kind: 'uniqueNonlandNames' }
  return { kind: 'unknown', text: cond.trim() }
}

export interface DeckProblem {
  message: string
  /** Main-deck cards responsible, for highlighting. */
  cards: string[]
}

/** Problems that stop a deck being locked. */
export function deckProblems(deck: Deck, cards: CardIndex): DeckProblem[] {
  const out: DeckProblem[] = []
  const count = mainCount(deck)
  if (count < MIN_DECK) out.push({ message: `Main deck has ${count} cards; it needs at least ${MIN_DECK}.`, cards: [] })
  const comp = deck.companion ? cards[deck.companion] : undefined
  const rule = comp ? companionRule(comp) : null
  if (comp && rule?.kind === 'maxPermanentMV') {
    const bad = deck.main.filter((n) => {
      const c = cards[n]
      return !!c && isPermanent(c) && c.manaValue > rule.max
    })
    if (bad.length) {
      out.push({
        message: `${shortName(comp)}: ${bad.length} permanent${bad.length > 1 ? 's' : ''} over mana value ${rule.max}.`,
        cards: bad,
      })
    }
  }
  if (comp && rule?.kind === 'uniqueNonlandNames') {
    const seen = new Map<string, string>()
    const bad: string[] = []
    for (const n of deck.main) {
      const c = cards[n]
      if (!c || isLand(c)) continue
      const prior = seen.get(c.name)
      if (prior) bad.push(prior, n)
      else seen.set(c.name, n)
    }
    if (bad.length) out.push({ message: `${shortName(comp)}: some nonland cards share a name.`, cards: [...new Set(bad)] })
  }
  return out
}

/** Things worth knowing that don't stop locking. */
export function deckWarnings(deck: Deck, cards: CardIndex): string[] {
  const out: string[] = []
  const count = mainCount(deck)
  if (count > MIN_DECK) out.push(`Main deck has ${count} cards (more than ${MIN_DECK}).`)
  const comp = deck.companion ? cards[deck.companion] : undefined
  if (comp) {
    const rule = companionRule(comp)
    if (rule === null) out.push(`${shortName(comp)} has no companion condition.`)
    else if (rule.kind === 'unknown') out.push(`The app can't check ${shortName(comp)}'s condition: "${rule.text}".`)
  }
  return out
}

function shortName(card: Card): string {
  return card.name.split(',')[0] ?? card.name
}

/** Colored pips in a cost. Hybrid {B/G} counts ½ to each; Phyrexian {U/P} counts 1 to U. */
export function costPips(cost: string): BasicCounts {
  const out = { ...NO_BASICS }
  for (const [, sym] of cost.matchAll(/\{([^}]+)\}/g)) {
    const parts = (sym ?? '').split('/').filter((p): p is ColorLetter => (COLORS as string[]).includes(p))
    for (const p of parts) out[p] += 1 / parts.length
  }
  return out
}

export interface DeckStats {
  creatures: number
  spells: number
  lands: number
  pips: BasicCounts
  /** Nonland cards by mana value 0..7 (7 = 7+). */
  curve: number[]
}

export function deckStats(deck: Deck, cards: CardIndex): DeckStats {
  const stats: DeckStats = { creatures: 0, spells: 0, lands: basicTotal(deck), pips: { ...NO_BASICS }, curve: Array(8).fill(0) }
  for (const n of deck.main) {
    const c = cards[n]
    if (!c) continue
    if (isLand(c)) {
      stats.lands++
      continue
    }
    if (/\bCreature\b/.test(c.type)) stats.creatures++
    else stats.spells++
    stats.curve[Math.min(7, c.manaValue)] = (stats.curve[Math.min(7, c.manaValue)] ?? 0) + 1
    const p = costPips(c.cost)
    for (const col of COLORS) stats.pips[col] += p[col]
  }
  return stats
}

/** 17 lands minus nonbasic lands in the main deck, split by colored pips (largest remainder). */
export function suggestBasics(deck: Deck, cards: CardIndex): BasicCounts {
  const nonbasicLands = deck.main.filter((n) => cards[n] && isLand(cards[n] as Card)).length
  const total = Math.max(0, AUTO_LAND_COUNT - nonbasicLands)
  const { pips } = deckStats(deck, cards)
  const sum = COLORS.reduce((t, c) => t + pips[c], 0)
  if (sum === 0 || total === 0) return { ...NO_BASICS }
  const exact = COLORS.map((c) => ({ c, v: (pips[c] / sum) * total }))
  const out = { ...NO_BASICS }
  for (const { c, v } of exact) out[c] = Math.floor(v)
  let left = total - COLORS.reduce((t, c) => t + out[c], 0)
  for (const { c } of [...exact].sort((a, b) => (b.v % 1) - (a.v % 1) || COLORS.indexOf(a.c) - COLORS.indexOf(b.c))) {
    if (left <= 0) break
    out[c]++
    left--
  }
  return out
}

export function deckReducer(deck: Deck, action: DeckAction, cards: CardIndex): Deck {
  const log = (entry: string, next: Partial<Deck>): Deck => ({ ...deck, ...next, log: [...deck.log, entry] })
  const name = (n: string) => cards[n]?.name ?? n
  switch (action.type) {
    case 'deck/lock': {
      if (deck.locked || deckProblems(deck, cards).length) return deck
      return log('Deck locked', { locked: true })
    }
    case 'deck/unlock':
      return deck.locked ? log('Deck unlocked', { locked: false }) : deck
    case 'deck/rename': {
      const next = action.name.trim()
      if (!next || next === deck.name) return deck
      return log(`Renamed to ${next}`, { name: next })
    }
  }
  if (deck.locked) return deck
  switch (action.type) {
    case 'deck/move': {
      const { num, to } = action
      if (!deck.pool.includes(num)) return deck
      const where = deck.main.includes(num) ? 'main' : deck.companion === num ? 'companion' : 'side'
      if (where === to) return deck
      // The companion slot takes a card from the sideboard only (PRD).
      if (to === 'companion' && where !== 'side') return deck
      const main = deck.main.filter((n) => n !== num)
      let companion = deck.companion === num ? null : deck.companion
      if (to === 'main') main.push(num)
      if (to === 'companion') companion = num
      const label = to === 'main' ? 'deck' : to === 'side' ? 'sideboard' : 'companion slot'
      return log(`Moved ${name(num)} to the ${label}`, { main, companion })
    }
    case 'deck/setBasic': {
      const count = Math.max(0, Math.min(60, Math.floor(action.count)))
      if (deck.basics[action.color] === count) return deck
      return log(`${BASIC_NAMES[action.color]}: ${count}`, { basics: { ...deck.basics, [action.color]: count } })
    }
    case 'deck/autoLands': {
      const basics = suggestBasics(deck, cards)
      const desc = COLORS.filter((c) => basics[c]).map((c) => `${basics[c]} ${BASIC_NAMES[c]}`).join(', ') || 'no basics'
      return log(`Auto lands: ${desc}`, { basics })
    }
  }
  return deck
}

// ---------- Text import and export ----------

export function exportDeck(deck: Deck, cards: CardIndex): string {
  const line = (n: string) => `1 ${cards[n]?.name ?? n}`
  const sortKey = (n: string) => {
    const c = cards[n]
    return c ? `${String(c.manaValue).padStart(2, '0')} ${c.name}` : n
  }
  const sorted = (list: string[]) => [...list].sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
  const parts: string[] = []
  if (deck.companion) parts.push(['Companion', line(deck.companion)].join('\n'))
  const basics = COLORS.filter((c) => deck.basics[c] > 0).map((c) => `${deck.basics[c]} ${BASIC_NAMES[c]}`)
  parts.push(['Deck', ...sorted(deck.main).map(line), ...basics].join('\n'))
  const side = deck.source === 'cube' ? [] : sideboard(deck) // a test deck's "sideboard" is the rest of the cube
  if (side.length) parts.push(['Sideboard', ...sorted(side).map(line)].join('\n'))
  return parts.join('\n\n') + '\n'
}

/** Lower-case, strip accents and curly quotes so "Senor Pink" matches "Señor Pink". */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export interface ParsedDeck {
  main: string[]
  side: string[]
  companion: string | null
  basics: BasicCounts
  /** Lines whose card name isn't in the cube. */
  unknown: string[]
}

export function parseDeckText(text: string, cardList: Card[]): ParsedDeck {
  const byName = new Map(cardList.map((c) => [normalizeName(c.name), c.num]))
  const basicByName = new Map(COLORS.map((c) => [normalizeName(BASIC_NAMES[c]), c]))
  const out: ParsedDeck = { main: [], side: [], companion: null, basics: { ...NO_BASICS }, unknown: [] }
  const seen = new Set<string>()
  let section: 'main' | 'side' | 'companion' = 'main'
  for (const raw of text.split(/\r?\n/)) {
    const lineText = raw.trim()
    if (!lineText || lineText.startsWith('//') || lineText.startsWith('#')) continue
    const header = normalizeName(lineText.replace(/:$/, ''))
    if (header === 'deck' || header === 'main' || header === 'maindeck' || header === 'main deck') {
      section = 'main'
      continue
    }
    if (header === 'sideboard' || header === 'side') {
      section = 'side'
      continue
    }
    if (header === 'companion') {
      section = 'companion'
      continue
    }
    if (header === 'commander' || header === 'about' || header.startsWith('name ')) continue
    // "1 Name", "1x Name", "1 Name (SET) 123", or a bare name.
    const m = /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+\([A-Za-z0-9]+\)(?:\s+\S+)?)?$/.exec(lineText)
    if (!m) continue
    const qty = m[1] ? Number(m[1]) : 1
    const nm = normalizeName(m[2] ?? '')
    const basic = basicByName.get(nm)
    if (basic) {
      if (section === 'main') out.basics[basic] += qty
      continue
    }
    const num = byName.get(nm)
    if (!num) {
      out.unknown.push(lineText)
      continue
    }
    // Singleton cube: each card once. A repeat is ignored.
    if (seen.has(num)) continue
    seen.add(num)
    if (section === 'companion' && !out.companion) out.companion = num
    else if (section === 'side' || section === 'companion') out.side.push(num)
    else out.main.push(num)
  }
  return out
}

export function deckFromParsed(parsed: ParsedDeck, meta: { id: string; name: string; owner: string }): Deck {
  return createDeck({
    ...meta,
    source: 'import',
    pool: [...parsed.main, ...parsed.side, ...(parsed.companion ? [parsed.companion] : [])],
    main: parsed.main,
    companion: parsed.companion,
    basics: parsed.basics,
  })
}
