import { expect, test, type Page } from '@playwright/test'
import { serveLocalCardImages } from './helpers'

test.beforeEach(async ({ page }) => {
  await serveLocalCardImages(page)
})

async function startDraft(page: Page, names: string[]) {
  await page.goto('./#/draft/new')
  for (const [i, n] of names.entries()) {
    if (i >= 2) await page.getByRole('button', { name: '+ Add drafter' }).click()
    await page.getByLabel(`Drafter ${i + 1} name`).fill(n)
  }
  if (names.length === 1) await page.getByRole('button', { name: 'Remove drafter 2' }).click()
  await page.getByRole('button', { name: 'Start draft' }).click()
}

/** Card numbers rendered face up anywhere on the page. */
const visibleNums = (page: Page) =>
  page.locator('img[data-num]').evaluateAll((imgs) => imgs.map((i) => (i as HTMLImageElement).dataset.num as string))

/** Double-click the first legal (not greyed) card in the pack and return its number. */
async function pickFirst(page: Page): Promise<string> {
  const grid = page.getByTestId('pack-grid')
  const card = grid.locator('div:not(.opacity-40) > button').first()
  const num = (await card.locator('img').getAttribute('data-num')) as string
  await card.dblclick()
  return num
}

test('two humans and six bots draft on one computer without seeing each other’s picks', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'The full draft runs on desktop and phone; tablet is covered by the layout test.')
  test.setTimeout(600_000)
  await startDraft(page, ['Adam', 'Bea'])

  const picks: Record<string, string[]> = { Adam: [], Bea: [] }
  for (let step = 0; step < 90; step++) {
    // The pass screen shows no card faces at all.
    const pass = page.getByTestId('pass-screen')
    await expect(pass).toBeVisible()
    expect(await page.locator('img').count()).toBe(0)
    const name = ((await pass.locator('h1').textContent()) ?? '').replace('’s pick', '')
    const other = name === 'Adam' ? 'Bea' : 'Adam'
    expect(name).toBe(step % 2 === 0 ? 'Adam' : 'Bea')

    await page.getByRole('button', { name: `I’m ${name} — show my pack` }).click()
    await expect(page.getByTestId('pick-screen')).toBeVisible()
    await expect(page.getByTestId('pick-label')).toHaveText(
      `Pack ${Math.floor(step / 30) + 1} · Pick ${(Math.floor(step / 2) % 15) + 1} of 15`,
    )
    // None of the other player's picks are on screen.
    const shown = await visibleNums(page)
    expect(shown.filter((n) => picks[other]!.includes(n))).toEqual([])

    picks[name]!.push(await pickFirst(page))
  }

  await expect(page.getByTestId('draft-done')).toBeVisible()
  expect(new Set([...picks.Adam!, ...picks.Bea!]).size).toBe(90)

  // Bot pools are open; a human pool needs its owner first.
  await page.getByRole('navigation', { name: 'Seats' }).getByRole('button', { name: /^Luffy/ }).click()
  await expect(page.getByText('Luffy’s pool (45)')).toBeVisible()
  await page.getByRole('navigation', { name: 'Seats' }).getByRole('button', { name: /^Adam/ }).click()
  await expect(page.getByTestId('pool-pass')).toBeVisible()
  expect(await visibleNums(page)).toEqual([])
  await page.getByRole('button', { name: 'I’m Adam — show my pool' }).click()
  await expect(page.getByText('Adam’s pool (45)')).toBeVisible()
  expect((await visibleNums(page)).sort()).toEqual([...picks.Adam!].sort())
})

test('closing and reopening the tab resumes the draft', async ({ page }) => {
  await startDraft(page, ['Adam', 'Bea'])
  const adam: string[] = []
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'I’m Adam — show my pack' }).click()
    adam.push(await pickFirst(page))
    await page.getByRole('button', { name: 'I’m Bea — show my pack' }).click()
    await pickFirst(page)
  }
  await page.getByRole('button', { name: 'I’m Adam — show my pack' }).click()
  await expect(page.getByTestId('pick-label')).toHaveText('Pack 1 · Pick 3 of 15')
  const pack = await page.getByTestId('pack-grid').locator('img').evaluateAll((l) => l.map((i) => (i as HTMLImageElement).dataset.num))
  await page.waitForTimeout(300)

  // A new page in the same browser profile is the same as closing and reopening the tab.
  const reopened = await page.context().newPage()
  await serveLocalCardImages(reopened)
  await page.close()
  await reopened.goto('./')
  await reopened.getByRole('link', { name: /Resume draft/ }).click()
  await expect(reopened.getByTestId('pick-label')).toHaveText('Pack 1 · Pick 3 of 15')
  const packAgain = await reopened.getByTestId('pack-grid').locator('img').evaluateAll((l) => l.map((i) => (i as HTMLImageElement).dataset.num))
  expect(packAgain).toEqual(pack)
  if (await reopened.getByRole('tab', { name: /My picks/ }).isVisible()) {
    await reopened.getByRole('tab', { name: /My picks/ }).click()
  }
  const pool = await reopened.getByTestId('pool').locator('img').evaluateAll((l) => l.map((i) => (i as HTMLImageElement).dataset.num))
  expect(pool.sort()).toEqual(adam.sort())
})

test('zoom then Pick, and undo before the next player is ready', async ({ page }) => {
  await startDraft(page, ['Adam', 'Bea'])
  await page.getByRole('button', { name: 'I’m Adam — show my pack' }).click()
  const first = page.getByTestId('pack-grid').locator('button').first()
  const num = await first.locator('img').getAttribute('data-num')
  await first.click()
  await expect(page.getByTestId('zoom-card')).toBeVisible()
  await page.getByTestId('zoom-action').click()
  await expect(page.getByTestId('pass-screen')).toContainText('Bea’s pick')
  await page.getByRole('button', { name: 'Undo Adam’s last pick' }).click()
  await expect(page.getByTestId('pick-screen')).toBeVisible()
  await expect(page.getByTestId('pack-grid').locator(`img[data-num="${num}"]`)).toHaveCount(1)
})

test('one human: no pass screen, and the pick screen fits without page scroll', async ({ page }) => {
  await startDraft(page, ['Solo'])
  await expect(page.getByTestId('pick-screen')).toBeVisible()
  await expect(page.getByTestId('pack-grid').locator('img')).toHaveCount(15)
  await pickFirst(page)
  await expect(page.getByTestId('pick-label')).toHaveText('Pack 1 · Pick 2 of 15')
  const overflow = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - window.innerWidth,
    y: document.documentElement.scrollHeight - window.innerHeight,
  }))
  expect(overflow.x).toBeLessThanOrEqual(0)
  expect(overflow.y).toBeLessThanOrEqual(0)
  // The whole 14-card pack is visible without scrolling the pack area.
  const grid = await page.getByTestId('pack-grid').boundingBox()
  const vp = page.viewportSize()!
  expect(grid!.y + grid!.height).toBeLessThanOrEqual(vp.height + 1)
})
