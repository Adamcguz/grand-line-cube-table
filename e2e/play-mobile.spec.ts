import { expect, test, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { serveLocalCardImages } from './helpers'
import { assertHiddenHand, game, ready, readyIfPass, startMatch } from './play-helpers'

const TYPES: Record<string, string> = Object.fromEntries(
  (JSON.parse(readFileSync('public/data/cards.json', 'utf8')).cards as { num: string; type: string }[]).map((c) => [c.num, c.type]),
)

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === 'desktop', 'Touch layout spec: phone and tablet only.')
  await serveLocalCardImages(page)
})

/** Chrome touch events through CDP: hold, optionally move, release. */
async function touch(page: Page, from: Locator, to?: Locator, holdMs = 450) {
  const a = (await from.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const pt = (x: number, y: number) => [{ x, y, id: 1 }]
  const ax = a.x + a.width / 2
  const ay = a.y + a.height / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(ax, ay) })
  await page.waitForTimeout(holdMs)
  if (to) {
    const b = (await to.boundingBox())!
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(ax + ((b.x + 40 - ax) * i) / 10, ay + ((b.y + b.height / 2 - ay) * i) / 10) })
      await page.waitForTimeout(16)
    }
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(350)
}

async function toTable(page: Page) {
  await startMatch(page)
  await ready(page)
  await page.getByRole('button', { name: 'Play first' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  await expect(page.getByTestId('table')).toBeVisible()
}

test('the table fits a landscape phone or tablet, with both battlefields and the hand on screen', async ({ page }) => {
  await toTable(page)
  const vp = page.viewportSize()!
  const overflow = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight }))
  expect(overflow.x).toBeLessThanOrEqual(0)
  expect(overflow.y).toBeLessThanOrEqual(0)
  for (const id of ['opp-bar', 'my-bar', 'my-hand']) {
    const box = await page.getByTestId(id).locator('xpath=..').boundingBox()
    expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height + 1)
  }
  // Hand cards are big enough to tap and see (sized by screen height).
  const handCard = page.getByTestId('my-hand').locator('[data-iid]').first()
  const hb = (await handCard.boundingBox())!
  expect(hb.height).toBeGreaterThanOrEqual(vp.height * 0.15)
  // Touch targets ≥ 44 px in the centre bar.
  const nextBox = (await page.getByRole('button', { name: 'Next ▸' }).boundingBox())!
  expect(nextBox.height).toBeGreaterThanOrEqual(44)
  // The opponent's hand shows real card backs (they load from the image repo root).
  await expect
    .poll(() => page.getByTestId('opp-hand').locator('img').evaluateAll((l) => l.length > 0 && l.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)))
    .toBe(true)
  await assertHiddenHand(page)
})

test('counters open as sheets; long-press opens the card menu; touch drag plays a card', async ({ page }) => {
  await toTable(page)
  const g = await game(page)
  const me = g.holder

  // Graveyard counter opens a sheet.
  await page.getByTestId(`graveyard-${me}`).click()
  await expect(page.getByTestId('zone-graveyard')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  // Library counter opens the library actions.
  await page.getByTestId(`library-${me}`).click()
  await expect(page.getByTestId('library-sheet')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  // Log sheet.
  await page.getByRole('button', { name: 'Log', exact: true }).click()
  await expect(page.getByTestId('log-sheet')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()

  // Long-press a hand card: the card menu opens.
  const first = g.players[me].zones.hand[0]!
  await touch(page, page.locator(`[data-iid="${first}"]`))
  await expect(page.getByTestId('card-menu')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()

  // Tap opens the full-card zoom.
  await page.locator(`[data-iid="${first}"] button`).tap()
  await expect(page.getByTestId('zoom-card')).toBeVisible()
  // On a touch screen you close the zoom by tapping it.
  await page.getByTestId('zoom-card').tap()
  await expect(page.getByTestId('zoom-card')).toBeHidden()

  // Touch-hold and drag from the hand onto my battlefield.
  const target = page.locator(`[data-drop^="${me}:battlefield"]`).first()
  await touch(page, page.locator(`[data-iid="${first}"]`), target, 300)
  // A permanent enters; an instant or sorcery dropped on the battlefield is cast instead (Milestone 7).
  const num = (g.cards[first] as unknown as { num?: string }).num
  const spell = !!num && /\b(Instant|Sorcery)\b/.test(TYPES[num] ?? '')
  await expect.poll(async () => (await game(page)).cards[first]!.zone).toBe(spell ? 'stack' : 'battlefield')
  await assertHiddenHand(page)
})
