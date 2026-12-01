import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { serveLocalCardImages } from './helpers'

interface RawCard {
  num: string
  name: string
  type: string
  manaValue: number
  power: boolean
}
const cards: RawCard[] = JSON.parse(readFileSync('public/data/cards.json', 'utf8')).cards
const isLand = (c: RawCard) => /\bLand\b/.test(c.type)
const isPerm = (c: RawCard) => /\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(c.type)
const kureha = cards.find((c) => c.name.startsWith('Dr. Kureha'))!
const cheap = cards.filter((c) => isPerm(c) && !isLand(c) && !c.power && c.manaValue <= 2 && c !== kureha).slice(0, 22)
const threeDrop = cards.find((c) => /Creature/.test(c.type) && c.manaValue === 3 && c !== kureha && !/Companion/.test(c.name))!
const spare = cards.filter((c) => /\b(Instant|Sorcery)\b/.test(c.type)).slice(0, 3)

const kurehaList = [
  'Companion',
  `1 ${kureha.name}`,
  '',
  'Deck',
  ...cheap.map((c) => `1 ${c.name}`),
  `1 ${threeDrop.name}`,
  '9 Plains',
  '8 Swamp',
  '',
  'Sideboard',
  ...spare.map((c) => `1 ${c.name}`),
].join('\n')

test.beforeEach(async ({ page }) => {
  await serveLocalCardImages(page)
})

async function importDeck(page: Page, owner: string, name: string, text: string) {
  await page.goto('./#/decks')
  await page.getByRole('button', { name: 'Import deck' }).click()
  await page.getByLabel('Owner').fill(owner)
  await page.getByRole('dialog').getByLabel('Deck name').fill(name)
  await page.getByLabel('Deck list').fill(text)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByTestId('deck-builder')).toBeVisible()
}

async function exportText(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Export' }).click()
  const text = await page.getByTestId('export-text').inputValue()
  await page.getByRole('button', { name: 'Close' }).click()
  return text
}

/** Press + on a basic. On short screens the basics sit behind a "Basics" button. */
async function addBasic(page: Page, name: string) {
  const pop = page.getByRole('button', { name: /^Basics \d+/ })
  if (await pop.isVisible()) await pop.click()
  await page.getByRole('button', { name: `Add ${name}` }).click()
  const done = page.getByRole('button', { name: 'Done' })
  if (await done.isVisible()) await done.click()
}

const cardIn = (area: Locator, num: string) => area.locator(`img[data-num="${num}"]`)
/** The fully visible card on top of the first non-empty mana-value column. */
const topCard = (area: Locator) => area.locator('section').filter({ has: area.page().locator('img[data-num]') }).first().locator('img[data-num]').last()

/** Drag a card with a real touch hold (Chrome touch events), the way a phone does it. */
async function touchDrag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  const cdp = await page.context().newCDPSession(page)
  const point = (x: number, y: number) => [{ x, y, id: 1 }]
  const ax = a.x + a.width / 2
  const ay = a.y + 6
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(ax, ay) })
  await page.waitForTimeout(350)
  const bx = b.x + b.width / 2
  const by = b.y + b.height / 2
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(ax + ((bx - ax) * i) / 8, ay + ((by - ay) * i) / 8) })
    await page.waitForTimeout(16)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

async function mouseDrag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + 6)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(a.x + a.width / 2 + ((b.x + b.width / 2 - a.x - a.width / 2) * i) / 8, a.y + ((b.y + b.height / 2 - a.y) * i) / 8)
  }
  await page.mouse.up()
}

test('a Kureha deck with a 3-drop permanent cannot be locked', async ({ page }) => {
  await importDeck(page, 'Adam', 'Kureha White-Black', kurehaList)
  await expect(page.getByTestId('main-count')).toHaveText('40 / 40')
  const lock = page.getByTestId('lock-button')
  await expect(lock).toBeDisabled()
  await expect(page.getByTestId('deck-problems')).toContainText('Dr. Kureha: 1 permanent over mana value 2.')
  // The offending card is outlined in the deck.
  const offender = page.getByTestId('deck-area').locator('[data-offender]')
  await expect(offender).toHaveCount(1)
  await expect(offender.locator('img')).toHaveAttribute('data-num', threeDrop.num)

  // Move it to the sideboard through the zoom, add a Plains, and the deck locks.
  await offender.locator('button').click()
  await page.getByRole('button', { name: 'To sideboard' }).click()
  await expect(cardIn(page.getByTestId('side-area'), threeDrop.num)).toHaveCount(1)
  await addBasic(page, 'Plains')
  await expect(page.getByTestId('main-count')).toHaveText('40 / 40')
  await expect(lock).toBeEnabled()
  await lock.click()
  await expect(page.getByTestId('unlock-button')).toBeVisible()

  // On the Decks list a locked deck shows no card faces.
  await page.getByRole('link', { name: 'Decks' }).click()
  await expect(page.getByTestId('deck-list')).toContainText('🔒 Locked')
  expect(await page.locator('img').count()).toBe(0)
  await page.getByRole('button', { name: 'Open' }).click()
  await expect(page.getByTestId('deck-gate')).toContainText('Pass the computer to Adam')
  expect(await page.locator('img').count()).toBe(0)
})

test('exported text re-imports identically', async ({ page }) => {
  await importDeck(page, 'Adam', 'Original', kurehaList)
  const first = await exportText(page)
  expect(first.startsWith(`Companion\n1 ${kureha.name}\n\nDeck\n`)).toBe(true)
  await importDeck(page, 'Adam', 'Copy', first)
  expect(await exportText(page)).toBe(first)
})

test('draft → build decks → move cards by zoom and by drag, auto lands', async ({ page }, info) => {
  test.setTimeout(240_000)
  await page.goto('./#/draft/new')
  await page.getByLabel('Drafter 1 name').fill('Solo')
  await page.getByRole('button', { name: 'Remove drafter 2' }).click()
  await page.getByRole('button', { name: 'Start draft' }).click()
  for (let i = 0; i < 45; i++) {
    await page.getByTestId('pack-grid').locator('div:not(.opacity-40) > button').first().dblclick()
  }
  await page.getByRole('button', { name: 'Build decks' }).click()
  await expect(page.getByTestId('deck-list')).toContainText('Solo')
  await page.getByRole('button', { name: 'Open' }).click()
  await page.getByRole('button', { name: 'I’m Solo — open my deck' }).click()

  const deckArea = page.getByTestId('deck-area')
  const sideArea = page.getByTestId('side-area')
  await expect(sideArea.locator('img[data-num]')).toHaveCount(45)

  // By zoom.
  const first = topCard(sideArea)
  const n1 = (await first.getAttribute('data-num'))!
  await first.click()
  await page.getByRole('button', { name: 'To deck' }).click()
  await expect(cardIn(deckArea, n1)).toHaveCount(1)

  // By drag: touch hold on phones and tablets, mouse on desktop.
  // Grab a card by its visible top strip (cards in a column overlap). Earlier clicks may have
  // auto-scrolled the sideboard, so scroll it back to the top first.
  const scrollTop = () => sideArea.evaluate((el) => el.querySelectorAll('.overflow-auto').forEach((x) => (x.scrollTop = 0)))
  await scrollTop()
  const card = sideArea.locator('img[data-num]').nth(1)
  const n2 = (await card.getAttribute('data-num'))!
  if (info.project.name === 'desktop') await mouseDrag(page, card, deckArea)
  else await touchDrag(page, card, deckArea.locator('h2'))
  await expect(cardIn(deckArea, n2)).toHaveCount(1)
  await expect(sideArea.locator('img[data-num]')).toHaveCount(43)

  // Drag into the companion slot.
  await scrollTop()
  const third = sideArea.locator('img[data-num]').first()
  const n3 = (await third.getAttribute('data-num'))!
  if (info.project.name === 'desktop') await mouseDrag(page, third, page.getByTestId('companion-slot'))
  else await touchDrag(page, third, page.getByTestId('companion-slot'))
  await expect(cardIn(page.getByTestId('companion-slot'), n3)).toHaveCount(1)

  // Basics count toward the deck; it's still too small to lock. Undo takes the basic back.
  // dnd-kit swallows the click that ends a drag; a person never clicks this fast, a test does.
  await page.waitForTimeout(300)
  await addBasic(page, 'Island')
  await expect(page.getByTestId('main-count')).toHaveText('3 / 40')
  await expect(page.getByTestId('lock-button')).toBeDisabled()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('main-count')).toHaveText('2 / 40')

  // Everything persists after a reload.
  await page.waitForTimeout(300)
  await page.reload()
  await expect(cardIn(deckArea, n1)).toHaveCount(1)
  await expect(cardIn(deckArea, n2)).toHaveCount(1)

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})
