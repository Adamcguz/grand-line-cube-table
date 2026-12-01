// Milestone 6 coverage: every card in a finished batch is scripted or listed as manual with a
// reason, and every scripted card has a golden test that names it (#num or its name).
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SCRIPTS } from './registry'
import { MANUAL } from './scripts/MANUAL'
import { type Group, groupOf, list } from './goldens'

/** Batches finished so far (Milestone 6 adds one at a time). */
const DONE: Group[] = ['W', 'U', 'B', 'R', 'G', 'Multi', 'Artifact', 'Land']

const testSource = readdirSync('src/engine/abilities')
  .filter((f) => f.endsWith('.test.ts') && f !== 'smoke.test.ts' && f !== 'coverage.test.ts')
  .map((f) => readFileSync(`src/engine/abilities/${f}`, 'utf8'))
  .join('\n')

describe('card script coverage', () => {
  it('every card in a finished batch is scripted or manual with a reason', () => {
    const missing = list.filter((c) => DONE.includes(groupOf(c)) && !SCRIPTS.has(c.num) && !MANUAL.some((m) => m.num === c.num))
    expect(missing.map((c) => `${c.num} ${c.name}`)).toEqual([])
    for (const m of MANUAL) expect(m.reason.length, m.num).toBeGreaterThan(10)
  })

  it('no card is both scripted and manual', () => {
    expect(MANUAL.filter((m) => SCRIPTS.has(m.num)).map((m) => m.num)).toEqual([])
  })

  it('every scripted card has a golden test', () => {
    const untested = list.filter((c) => {
      if (!SCRIPTS.has(c.num)) return false
      const short = c.name.split(',')[0]!
      return !testSource.includes(`#${c.num}`) && !testSource.includes(`'${short}'`) && !testSource.includes(`"${short}"`) && !testSource.includes(`'${c.name}'`) && !testSource.includes(`"${c.name}"`)
    })
    expect(untested.map((c) => `${c.num} ${c.name}`)).toEqual([])
  })
})
