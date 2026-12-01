import { describe, expect, it } from 'vitest'
import { createRng, shuffle } from './rng'

describe('rng', () => {
  it('is deterministic for a seed', () => {
    const a = createRng(42)
    const b = createRng(42)
    const seqA = Array.from({ length: 5 }, () => a.next())
    const seqB = Array.from({ length: 5 }, () => b.next())
    expect(seqA).toEqual(seqB)
    expect(seqA.every((x) => x >= 0 && x < 1)).toBe(true)
  })

  it('differs between seeds', () => {
    expect(createRng(1).next()).not.toBe(createRng(2).next())
  })

  it('shuffles without losing or duplicating items', () => {
    const items = Array.from({ length: 540 }, (_, i) => i)
    const out = shuffle(items, createRng(7))
    expect(out).not.toEqual(items)
    expect([...out].sort((x, y) => x - y)).toEqual(items)
    expect(shuffle(items, createRng(7))).toEqual(out)
  })
})
