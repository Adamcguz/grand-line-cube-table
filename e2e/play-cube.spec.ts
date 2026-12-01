import { expect, test, type Page } from '@playwright/test'
import { serveLocalCardImages } from './helpers'
import { assertHiddenHand, game, iidOf, importAndLock, ready, readyIfPass, tutor } from './play-helpers'

// Spot checks of Milestone 6 card scripts through the UI, one test per color batch. Both players use
// the same deck so whoever holds the computer can find any card with Search.

const card = (page: Page, iid: string) => page.locator(`[data-iid="${iid}"]`).first()
const menu = async (page: Page, iid: string, item: string | RegExp) => {
  await card(page, iid).click({ button: 'right' })
  await page.getByTestId('card-menu').getByRole('button', { name: item }).first().click()
}
const step = async (page: Page, fn: () => Promise<unknown>) => {
  await fn()
  await page.waitForTimeout(40)
  await assertHiddenHand(page)
}
const passOver = async (page: Page) => {
  await step(page, () => page.getByRole('button', { name: 'Pass', exact: true }).click())
  await step(page, () => ready(page))
}
const decision = (page: Page) => page.getByTestId('decision')

async function start(page: Page, deck: string[]) {
  const basics = 40 - deck.length
  const list = ['Deck', ...deck.map((n) => `1 ${n}`), `${Math.ceil(basics / 2)} Plains`, `${Math.floor(basics / 2)} Island`].join('\n')
  await importAndLock(page, 'Adam', 'Cube test', list)
  await importAndLock(page, 'Claude', 'Cube test', list)
  await page.goto('./#/play/new')
  await page.getByRole('button', { name: 'Start match' }).click()
  await ready(page)
  await page.getByRole('button', { name: 'Play first' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  const g = await game(page)
  return { me: g.holder, foe: (1 - g.holder) as 0 | 1 }
}
const play = async (page: Page, p: 0 | 1, name: string) => {
  await step(page, () => tutor(page, name))
  const iid = await iidOf(page, p, 'hand', name)
  await step(page, () => menu(page, iid, 'Play to battlefield'))
  return iid
}

test.beforeEach(async ({ page }) => {
  await serveLocalCardImages(page)
})
test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) {
    const g = await game(page).catch(() => null)
    console.log('LOG\n' + (g?.log.slice(-25).map((l) => `  ${l.text}`).join('\n') ?? 'no game'))
  }
})

test('white: a planeswalker, a color choice and a card that works from exile', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me, foe } = await start(page, ['Sengoku the Buddha', 'Coby, Marine Captain', 'Escort to Impel Down', 'Sandersonia, Boa Sister'])

  // Sengoku enters with 5 loyalty; +1 makes two Marines; one loyalty ability per turn.
  const sengoku = await play(page, me, 'Sengoku the Buddha')
  let g = await game(page)
  expect(g.cards[sengoku]!.counters).toMatchObject({ loyalty: 5 })
  await step(page, () => menu(page, sengoku, /^\+1: Create two/))
  g = await game(page)
  expect(g.cards[sengoku]!.counters).toMatchObject({ loyalty: 6 })
  expect(g.players[me].zones.battlefield.filter((i) => g.cards[i]!.spec?.name === 'Human Soldier Marine')).toHaveLength(2)
  await card(page, sengoku).click({ button: 'right' })
  await expect(page.getByTestId('card-menu').getByRole('button', { name: /^[+−]\d: / })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByTestId('card-menu').getByRole('button', { name: 'Close' }).click().catch(() => {})

  // Coby: choose a color as he enters — protection from it shows on the card.
  const coby = await play(page, me, 'Coby')
  await expect(decision(page).getByTestId('ask-mode')).toBeVisible()
  await step(page, () => decision(page).getByRole('button', { name: 'black', exact: true }).click())
  await expect(card(page, coby)).toContainText('protection from black')

  // The other player plays Sandersonia; Escort to Impel Down exiles her.
  await passOver(page)
  const sand = await play(page, foe, 'Sandersonia')
  await passOver(page)
  await step(page, () => tutor(page, 'Escort to Impel Down'))
  const escort = await iidOf(page, me, 'hand', 'Escort to Impel Down')
  await step(page, () => menu(page, escort, 'Cast (to the stack)'))
  await expect(decision(page).getByTestId('ask-target')).toBeVisible()
  await step(page, () => decision(page).locator(`[data-option="${sand}"]`).click())
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).first().click())
  g = await game(page)
  expect(g.cards[sand]!.zone).toBe('exile')

  // Its owner pays {4} from their exile to return it tapped.
  await passOver(page)
  await step(page, () => page.getByTestId(`exile-${foe}`).click())
  await step(page, () => page.getByTestId('zone-exile').getByRole('button', { name: 'Actions' }).first().click())
  await step(page, () => page.getByTestId('card-menu').getByRole('button', { name: /^Pay \{4\}: return it/ }).click())
  g = await game(page)
  expect(g.cards[sand]!.zone).toBe('battlefield')
  expect(g.cards[sand]!.tapped).toBe(true)
})
