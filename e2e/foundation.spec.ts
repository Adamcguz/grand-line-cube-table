import { expect, test } from '@playwright/test'
import { serveLocalCardImages } from './helpers'

test.beforeEach(async ({ page }) => {
  await serveLocalCardImages(page)
})

test('home links to the card browser', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Grand Line Cube Table' })).toBeVisible()
  await page.getByRole('link', { name: /Card Browser/ }).click()
  await expect(page.getByTestId('result-count')).toHaveText('540')
})

test('all 540 cards display with the right art', async ({ page }) => {
  test.setTimeout(180_000)
  await page.goto('./#/cards')
  const imgs = page.getByTestId('card-grid').locator('img')
  await expect(imgs).toHaveCount(540)

  // Scroll through the grid so every lazy image loads.
  const main = page.locator('main')
  await main.evaluate(async (el) => {
    for (let y = 0; y <= el.scrollHeight; y += el.clientHeight * 0.8) {
      el.scrollTo(0, y)
      await new Promise((r) => setTimeout(r, 60))
    }
  })
  await expect
    .poll(
      () =>
        imgs.evaluateAll((list) =>
          (list as HTMLImageElement[]).filter((i) => !(i.complete && i.naturalWidth > 0)).length,
        ),
      { timeout: 120_000 },
    )
    .toBe(0)

  // Each image's file is the card's own number.
  const mismatches = await imgs.evaluateAll((list) =>
    (list as HTMLImageElement[])
      .filter((i) => !i.src.includes(`/cards/${i.dataset.num}.jpg`))
      .map((i) => i.dataset.num),
  )
  expect(mismatches).toEqual([])
})

test('zoom shows the whole card inside the viewport', async ({ page }) => {
  await page.goto('./#/cards')
  await page.getByRole('button', { name: "Roger's Treasure" }).click()
  const zoom = page.getByTestId('zoom-card')
  await expect(zoom).toBeVisible()
  await expect.poll(() => zoom.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true)
  const box = await zoom.boundingBox()
  const vp = page.viewportSize()
  expect(box && vp).toBeTruthy()
  if (!box || !vp) return
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 0.5)
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 0.5)
  // Real card proportions, so nothing is cropped or squashed.
  expect(box.width / box.height).toBeCloseTo(488 / 683, 1)
  await page.keyboard.press('Escape')
  await expect(zoom).toBeHidden()
})

test('filters narrow the list and are remembered after reload', async ({ page }) => {
  await page.goto('./#/cards')
  await page.getByRole('button', { name: 'Power Nine' }).click()
  await expect(page.getByTestId('result-count')).toHaveText('9')
  await page.waitForTimeout(300)
  await page.reload()
  await expect(page.getByTestId('result-count')).toHaveText('9')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await expect(page.getByTestId('result-count')).toHaveText('540')
})

test('no horizontal page scroll', async ({ page }) => {
  await page.goto('./#/cards')
  await expect(page.getByTestId('result-count')).toHaveText('540')
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
