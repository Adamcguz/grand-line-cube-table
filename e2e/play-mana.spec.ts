import { expect, test, type Locator, type Page } from '@playwright/test'
import { serveLocalCardImages } from './helpers'
import { assertHiddenHand, game, iidOf, importAndLock, ready, readyIfPass, tutor } from './play-helpers'

// Milestone 8: floating mana (pool chip, colour picker, paying, "Tap lands for it"), real costs on cards in
// hand, the storm count, casting from hand counting as a cast (Nami), and lands left / artifacts right.
// Mana costs are enforced here; automatic hand-offs are off so one player can drive the whole test.

const card = (page: Page, iid: string) => page.locator(`[data-iid="${iid}"]`).first()
const menu = async (page: Page, iid: string, item: string | RegExp) => {
  await card(page, iid).click({ button: 'right' })
  await page.getByTestId('card-menu').getByRole('button', { name: item }).first().click()
}
const step = async (page: Page, fn: () => Promise<unknown>) => {
  await fn()
  await page.waitForTimeout(60)
  await assertHiddenHand(page)
}
const pool = (page: Page, p: 0 | 1) => page.getByTestId(`pool-${p}`)
const basicInHand = async (page: Page, p: 0 | 1, color: string) => {
  const g = await game(page)
  return g.players[p].zones.hand!.find((i) => (g.cards[i] as unknown as { basic?: string }).basic === color)
}

async function dragTo(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!
  const b = (await to.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(a.x + a.width / 2 + ((b.x + 30 - a.x - a.width / 2) * i) / 8, a.y + a.height / 2 + ((b.y + b.height / 2 - a.y - a.height / 2) * i) / 8)
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(80)
  await page.mouse.up()
  await page.waitForTimeout(320)
}

const DECK = ['Gomu Gomu no Pistol', 'Thunder Tempo', 'Alabasta', 'Franky Shogun', 'Milky Dial', 'Nami, Weather Witch', 'El Thor', 'Egghead Laboratory']

async function start(page: Page) {
  const list = ['Deck', ...DECK.map((n) => `1 ${n}`), '16 Mountain', '16 Island'].join('\n')
  await importAndLock(page, 'Adam', 'Mana', list)
  await importAndLock(page, 'Claude', 'Mana', list)
  await page.goto('./#/play/new')
  await expect(page.getByTestId('setup-enforce-mana')).toBeChecked()
  await page.getByTestId('setup-handoffs').uncheck()
  await page.getByRole('button', { name: 'Start match' }).click()
  await ready(page)
  await page.getByRole('button', { name: 'Play first' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  return (await game(page)).holder as 0 | 1
}
/** A basic from the hand (or the library) onto the battlefield, by double-click. */
async function playBasic(page: Page, me: 0 | 1, color: 'R' | 'U') {
  if (!(await basicInHand(page, me, color))) await step(page, () => tutor(page, color === 'R' ? 'Mountain' : 'Island'))
  const iid = (await basicInHand(page, me, color))!
  await step(page, () => card(page, iid).dblclick())
  await expect.poll(async () => (await game(page)).cards[iid]!.zone).toBe('battlefield')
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

test('tapping lands floats mana; casting pays from it, or offers to tap lands; the pool empties between phases', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const me = await start(page)

  // A Mountain taps for {R}; the next phase empties the pool.
  const m1 = await playBasic(page, me, 'R')
  await expect(pool(page, me)).toHaveAttribute('data-pool', '')
  await step(page, () => card(page, m1).dblclick())
  await expect(pool(page, me)).toHaveAttribute('data-pool', 'R')
  await step(page, () => page.getByRole('button', { name: 'Next ▸' }).click())
  await expect(pool(page, me)).toHaveAttribute('data-pool', '')

  // A dual land asks which colour.
  await step(page, () => tutor(page, 'Alabasta'))
  const alabasta = await iidOf(page, me, 'hand', 'Alabasta')
  await step(page, () => card(page, alabasta).dblclick())
  await step(page, () => card(page, alabasta).dblclick())
  await expect(page.getByTestId('ask-color')).toBeVisible()
  await step(page, () => page.getByTestId('ask-color').locator('[data-option="W"]').click())
  await expect(pool(page, me)).toHaveAttribute('data-pool', 'W')

  // Thunder Tempo ({2}{R}) with {W} floating and no untapped land: not enough mana.
  await step(page, () => tutor(page, 'Thunder Tempo'))
  const tempo = await iidOf(page, me, 'hand', 'Thunder Tempo')
  await step(page, () => card(page, tempo).dblclick())
  await expect(page.getByTestId('pay-bar')).toContainText('Not enough mana')
  await step(page, () => page.getByTestId('pay-bar').getByRole('button', { name: 'Cancel' }).click())
  expect((await game(page)).cards[tempo]!.zone).toBe('hand')

  // Two more Mountains: "Tap lands for it" taps them and pays; Thunder Tempo then adds {R}{R}{R}{R}{R}.
  const m2 = await playBasic(page, me, 'R')
  const m3 = await playBasic(page, me, 'R')
  await step(page, () => card(page, tempo).dblclick())
  await step(page, () => page.getByTestId('tap-and-cast').click())
  let g = await game(page)
  expect(g.cards[tempo]!.zone).toBe('stack')
  expect([g.cards[m2]!.tapped, g.cards[m3]!.tapped]).toEqual([true, true])
  await expect(pool(page, me)).toHaveAttribute('data-pool', '')
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).last().click())
  await expect(pool(page, me)).toHaveAttribute('data-pool', 'RRRRR')

  // The storm count, and El Thor's X in hand.
  await expect(page.getByTestId('storm-count')).toContainText('Storm 1')
  await step(page, () => tutor(page, 'El Thor'))
  const thor = await iidOf(page, me, 'hand', 'El Thor')
  await expect(card(page, thor).getByTestId('card-note')).toHaveAttribute('data-note', 'X = 2')

  // A Pistol paid from the pool: {R} spent, four left.
  await step(page, () => tutor(page, 'Gomu Gomu no Pistol'))
  const pistol = await iidOf(page, me, 'hand', 'Gomu Gomu no Pistol')
  await step(page, () => card(page, pistol).dblclick())
  await step(page, () => page.getByTestId('decision').locator(`[data-option="player:${1 - me}"]`).click())
  g = await game(page)
  expect(g.cards[pistol]!.zone).toBe('stack')
  await expect(pool(page, me)).toHaveAttribute('data-pool', 'RRRR')
  await expect(page.getByTestId('storm-count')).toContainText('Storm 2')
})

test('a 0-mana artifact dragged from hand is cast (Nami grows), sits with the artifacts, and lowers Franky Shogun', async ({ page }, info) => {
  test.setTimeout(180_000)
  const me = await start(page)
  const land = await playBasic(page, me, 'R')

  await step(page, () => tutor(page, 'Nami, Weather Witch'))
  const nami = await iidOf(page, me, 'hand', 'Nami, Weather Witch')
  await step(page, () => menu(page, nami, 'Put onto battlefield'))
  await step(page, () => tutor(page, 'Franky Shogun'))
  const shogun = await iidOf(page, me, 'hand', 'Franky Shogun')
  await expect(card(page, shogun).getByTestId('card-note')).toHaveCount(0)

  await step(page, () => tutor(page, 'Milky Dial'))
  const dial = await iidOf(page, me, 'hand', 'Milky Dial')
  await step(page, () => dragTo(page, card(page, dial), page.locator(`[data-drop^="${me}:battlefield"]`).first()))
  await expect.poll(async () => (await game(page)).cards[dial]!.zone).toBe('battlefield')
  const g = await game(page)
  expect(g.cards[nami]!.counters['+1/+1']).toBe(1)
  expect(g.players[1 - me]!.life).toBe(19)
  expect(g.cards[dial]!.row).toBe('artifacts')
  await expect(card(page, shogun).getByTestId('card-note')).toHaveAttribute('data-note', '{7}')

  // Lands on the left, artifacts on the right.
  const lx = (await card(page, land).boundingBox())!.x
  const ax = (await card(page, dial).boundingBox())!.x
  expect(ax).toBeGreaterThan(lx)
  await expect(page.locator(`[data-iid="${land}"]`).first().locator('xpath=..')).toHaveAttribute('data-row', 'lands')
  await expect(page.locator(`[data-iid="${dial}"]`).first().locator('xpath=..')).toHaveAttribute('data-row', 'artifacts')

  // Egghead Laboratory shows what it would make: {U} for each artifact (Milky Dial).
  await step(page, () => tutor(page, 'Egghead Laboratory'))
  const lab = await iidOf(page, me, 'hand', 'Egghead Laboratory')
  await step(page, () => card(page, lab).dblclick())
  await expect(card(page, lab).getByTestId('card-note')).toHaveAttribute('data-note', '+1 mana')
  if (info.project.name !== 'phone-landscape') await expect(page.locator(`[data-drop="${me}:battlefield:artifacts"]`)).toBeVisible()
})
