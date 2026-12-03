// Floating mana and costs (Milestone 8). Pure functions: no React, no randomness.

export const COLORS = ['W', 'U', 'B', 'R', 'G', 'C'] as const
export type Color = (typeof COLORS)[number]
export type Pool = Record<Color, number>

export const emptyPool = (): Pool => ({ W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 })
export const poolSize = (p: Pool | undefined): number => (p ? COLORS.reduce((n, c) => n + p[c], 0) : 0)

export interface Cost {
  generic: number
  /** Coloured (and {C}) pips. */
  pips: Color[]
  /** Hybrid pips such as {B/G}: either colour pays. */
  hybrid: Color[][]
  /** Phyrexian pips such as {U/P}: the colour, or 2 life. */
  phyrexian: Color[]
  /** How many {X} the cost has. */
  x: number
}

export const zeroCost = (): Cost => ({ generic: 0, pips: [], hybrid: [], phyrexian: [], x: 0 })

const isColor = (s: string): s is Color => (COLORS as readonly string[]).includes(s)

/** Reads every mana symbol in a cost string ("{2}{R}", "{2}, {T}", "{B/G}{U/P}"). Ignores {T}, {Q} and words. */
export function parseCost(text: string | undefined): Cost {
  const out = zeroCost()
  for (const m of (text ?? '').matchAll(/\{([^}]+)\}/g)) {
    const sym = m[1]!
    if (/^\d+$/.test(sym)) out.generic += Number(sym)
    else if (sym === 'X') out.x += 1
    else if (isColor(sym)) out.pips.push(sym)
    else if (/^[WUBRG]\/P$/.test(sym)) out.phyrexian.push(sym[0] as Color)
    else if (/^[WUBRG]\/[WUBRG]$/.test(sym)) out.hybrid.push([sym[0] as Color, sym[2] as Color])
    else if (/^2\/[WUBRG]$/.test(sym)) out.hybrid.push([sym[2] as Color]) // rare: treat as the colour
  }
  return out
}

export const costValue = (c: Cost, x = 0): number => c.generic + c.pips.length + c.hybrid.length + c.phyrexian.length + c.x * x

export const isFree = (c: Cost): boolean => costValue(c) === 0 && c.x === 0

/** Adds (or, with a negative n, removes) generic mana; never below zero. */
export function adjustGeneric(c: Cost, n: number): Cost {
  return { ...c, generic: Math.max(0, c.generic + n) }
}

export function addCosts(a: Cost, b: Cost): Cost {
  return { generic: a.generic + b.generic, pips: [...a.pips, ...b.pips], hybrid: [...a.hybrid, ...b.hybrid], phyrexian: [...a.phyrexian, ...b.phyrexian], x: a.x + b.x }
}

/** "{3}{U}{U}" — how a cost is written back in the log and on badges. */
export function formatCost(c: Cost, x?: number): string {
  let s = ''
  if (c.x) s += x === undefined ? '{X}'.repeat(c.x) : ''
  const generic = c.generic + (x !== undefined ? c.x * x : 0)
  if (generic || (!c.pips.length && !c.hybrid.length && !c.phyrexian.length && !c.x)) s += `{${generic}}`
  for (const h of c.hybrid) s += `{${h.join('/')}}`
  for (const p of c.phyrexian) s += `{${p}/P}`
  const order = 'WUBRGC'
  s += [...c.pips].sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((p) => `{${p}}`).join('')
  return s
}

export function formatPool(p: Pool | undefined): string {
  if (!p || !poolSize(p)) return 'nothing'
  return COLORS.flatMap((c) => Array(p[c]).fill(`{${c}}`)).join('')
}

export interface Payment {
  pool: Pool
  /** Life paid for Phyrexian pips the pool couldn't cover. */
  life: number
  /** What was spent, for the log. */
  spent: Pool
}

/**
 * Pays a cost from a pool: coloured pips first, then hybrid, Phyrexian, and generic last (colourless
 * first, then whichever colour is most plentiful). Returns null when the pool can't cover it.
 */
export function pay(pool: Pool, cost: Cost, x = 0, opts: { lifeOk?: boolean } = {}): Payment | null {
  const p = { ...pool }
  const spent = emptyPool()
  const take = (c: Color) => {
    p[c] -= 1
    spent[c] += 1
  }
  for (const pip of cost.pips) {
    if (p[pip] <= 0) return null
    take(pip)
  }
  for (const h of cost.hybrid) {
    const c = [...h].sort((a, b) => p[b] - p[a])[0]!
    if (p[c] <= 0) return null
    take(c)
  }
  let life = 0
  for (const ph of cost.phyrexian) {
    if (p[ph] > 0) take(ph)
    else if (opts.lifeOk !== false) life += 2
    else return null
  }
  let generic = cost.generic + cost.x * x
  while (generic > 0) {
    const c: Color | undefined = p.C > 0 ? 'C' : (['W', 'U', 'B', 'R', 'G'] as const).filter((k) => p[k] > 0).sort((a, b) => p[b] - p[a])[0]
    if (!c) return null
    take(c)
    generic -= 1
  }
  return { pool: p, life, spent }
}

/** The largest X the pool can pay for. */
export function maxX(pool: Pool, cost: Cost): number {
  if (!cost.x) return 0
  if (!pay(pool, cost, 0)) return -1
  let x = 0
  while (x < 99 && pay(pool, cost, x + 1)) x++
  return x
}

/** What a cost still needs beyond the pool, for "Not enough mana: need …". */
export function shortfall(pool: Pool, cost: Cost, x = 0): Cost {
  const p = { ...pool }
  const out = zeroCost()
  for (const pip of cost.pips) {
    if (p[pip] > 0) p[pip] -= 1
    else out.pips.push(pip)
  }
  for (const h of cost.hybrid) {
    const c = h.find((k) => p[k] > 0)
    if (c) p[c] -= 1
    else out.hybrid.push(h)
  }
  for (const ph of cost.phyrexian) if (p[ph] > 0) p[ph] -= 1
  const left = poolSize(p)
  out.generic = Math.max(0, cost.generic + cost.x * x - left)
  return out
}

/** A mana source on the battlefield that auto-tap may use: one tap, one mana of one of these colours. */
export interface Source {
  iid: string
  colors: Color[]
  /** How many mana one tap makes (Ohara Reactor's {C}{C}). */
  amount: number
}

/**
 * Chooses sources to tap so the pool plus their mana pays the cost. Single-colour sources go first,
 * each colour need is met by the most constrained source, generic from what is left. Returns the
 * mana each chosen source should add, or null when even every source isn't enough.
 */
export function planAutoTap(pool: Pool, cost: Cost, sources: Source[], x = 0): { iid: string; mana: Color[] }[] | null {
  const need = shortfall(pool, cost, x)
  if (!need.pips.length && !need.hybrid.length && !need.generic) return []
  const left = [...sources].sort((a, b) => a.colors.length - b.colors.length)
  const plan: { iid: string; mana: Color[] }[] = []
  const takeFor = (ok: (s: Source) => Color | undefined): boolean => {
    for (let i = 0; i < left.length; i++) {
      const c = ok(left[i]!)
      if (c) {
        const s = left.splice(i, 1)[0]!
        plan.push({ iid: s.iid, mana: Array(s.amount).fill(c) })
        return true
      }
    }
    return false
  }
  // Extra mana from a multi-mana source covers later needs: track what it has left over.
  let spare = emptyPool()
  const useSpare = (c: Color) => {
    if (spare[c] > 0) {
      spare[c] -= 1
      return true
    }
    return false
  }
  for (const pip of need.pips) {
    if (useSpare(pip)) continue
    if (!takeFor((s) => (s.colors.includes(pip) ? pip : undefined))) return null
    const last = plan.at(-1)!
    for (const extra of last.mana.slice(1)) spare[extra] += 1
  }
  for (const h of need.hybrid) {
    if (h.some((c) => useSpare(c))) continue
    if (!takeFor((s) => s.colors.find((c) => h.includes(c)))) return null
    const last = plan.at(-1)!
    for (const extra of last.mana.slice(1)) spare[extra] += 1
  }
  let generic = need.generic - poolSize(spare)
  spare = emptyPool()
  while (generic > 0) {
    // Prefer colourless, then a colour that the rest of the hand is least likely to want: the source's first.
    if (!takeFor((s) => (s.colors.includes('C') ? 'C' : s.colors[0]))) return null
    generic -= plan.at(-1)!.mana.length
  }
  return plan
}
