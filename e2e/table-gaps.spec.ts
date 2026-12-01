import { expect, test } from '@playwright/test'
import { serveLocalCardImages } from './helpers'
import { assertHiddenHand, game, ready, readyIfPass, startMatch } from './play-helpers'

test.beforeEach(async ({ page }) => {
  await serveLocalCardImages(page)
  await startMatch(page)
  await ready(page)
  await page.getByRole('button', { name: 'Play first' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  await expect(page.getByTestId('table')).toBeVisible()
})

test('search has land filters for fetch lands (Swamp or Mountain)', async ({ page }) => {
  const g = await game(page)
  const me = g.holder
  await page.getByTestId(`library-${me}`).click()
  await page.getByRole('button', { name: 'Search…' }).click()
  const panel = page.getByTestId('search-panel')
  const chips = panel.getByRole('group', { name: 'Quick filters' })
  const results = panel.getByTestId('search-results')
  await chips.getByRole('button', { name: 'Swamp', exact: true }).click()
  await chips.getByRole('button', { name: 'Mountain', exact: true }).click()
  const shown = await results.locator('button[aria-label]').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')))
  // Every result is a Swamp or Mountain (basics and dual lands like Onigashima), and every basic one is there.
  const lib = g.players[me].zones.library.map((i) => g.cards[i]!)
  const basics = lib.filter((c) => c.basic === 'B' || c.basic === 'R').length
  expect(shown.filter((n) => n === 'Swamp' || n === 'Mountain')).toHaveLength(basics)
  expect(shown.every((n) => /Swamp|Mountain|Onigashima|Seducing Woods|Thriller Bark Swamps|Dressrosa/.test(n ?? ''))).toBe(true)
  // Lands chip alone shows every land; the count updates.
  await chips.getByRole('button', { name: 'Swamp', exact: true }).click()
  await chips.getByRole('button', { name: 'Mountain', exact: true }).click()
  await chips.getByRole('button', { name: 'Lands', exact: true }).click()
  await expect(panel.getByTestId('search-count')).not.toHaveText('0 cards')
  // Fetch one onto the battlefield and shuffle.
  await results.locator('button[aria-label]').first().click()
  await panel.getByRole('button', { name: 'To battlefield' }).click()
  const after = await game(page)
  expect(after.players[me].zones.battlefield).toHaveLength(1)
  expect(after.log.at(-1)!.text).toMatch(/searched their library for .+, put it into battlefield and shuffled/)
})

test('look at the opponent’s hand, put a card on the bottom, they draw (Morgans, Big News)', async ({ page }) => {
  let g = await game(page)
  const me = g.holder
  const foe = (1 - me) as 0 | 1
  const handBefore = [...g.players[foe].zones.hand]
  const topBefore = g.players[foe].zones.library[0]!
  await page.getByRole('button', { name: '☰ More' }).click()
  await page.getByRole('button', { name: /^Look at .+’s hand…$/ }).click()
  // No hand-off: the looker keeps the computer and sees the opponent's hand privately.
  await expect(page.getByTestId('pass-screen')).toHaveCount(0)
  const panel = page.getByTestId('revealed-hand')
  await expect(panel.locator('[data-face-iid]')).toHaveCount(handBefore.length)
  await assertHiddenHand(page)
  await panel.locator('[data-face-iid]').first().click()
  await panel.getByRole('button', { name: /^Bottom of library, .+ draws$/ }).click()
  await expect(panel).toHaveCount(0)
  g = await game(page)
  const taken = handBefore.find((i) => !g.players[foe].zones.hand.includes(i))!
  expect(g.players[foe].zones.library.at(-1)).toBe(taken)
  expect(g.players[foe].zones.hand).toContain(topBefore)
  expect(g.players[foe].zones.hand).toHaveLength(handBefore.length)
  // After the look, their hand is hidden again.
  await assertHiddenHand(page)
  expect(g.log.at(-1)!.text).toMatch(/from .+'s hand on the bottom of .+'s library; .+ drew a card$/)
})
