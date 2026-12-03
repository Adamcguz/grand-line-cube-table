import { expect, test, type Locator, type Page } from '@playwright/test'
import { serveLocalCardImages } from './helpers'
import { assertHiddenHand, game, iidOf, importAndLock, ready, readyIfPass, tutor } from './play-helpers'

// Milestone 7: tap-to-attack and tap-to-block, automatic hand-offs after spells and attacks, casting
// by double-click and drag, and test decks built from the whole cube. Automatic hand-offs stay on here.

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
const endTurn = async (page: Page) => {
  await step(page, () => page.getByRole('button', { name: 'End turn' }).click())
  await step(page, () => readyIfPass(page))
}
const decision = (page: Page) => page.getByTestId('decision')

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

const DECK = ['Mink Courier', 'Worst Generation Upstart', 'Sandersonia, Boa Sister', 'Diamante, Colosseum Gladiator', 'Gomu Gomu no Pistol', 'Jujika Cross Fire']

async function start(page: Page) {
  const list = ['Deck', ...DECK.map((n) => `1 ${n}`), '17 Mountain', '17 Forest'].join('\n')
  await importAndLock(page, 'Adam', 'Flow', list)
  await importAndLock(page, 'Claude', 'Flow', list)
  await page.goto('./#/play/new')
  await expect(page.getByTestId('setup-handoffs')).toBeChecked()
  await page.getByTestId('setup-enforce-mana').uncheck() // Milestone 7's flow; mana is tested in play-mana.spec.ts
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
  await step(page, () => menu(page, iid, 'Put onto battlefield'))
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

test('combat by tapping: attackers light up, the defender blocks by tapping, damage opens by itself', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me, foe } = await start(page)
  const courier = await play(page, me, 'Mink Courier')
  await endTurn(page)
  const blocker = await play(page, foe, 'Sandersonia')
  const walker = await play(page, foe, 'Diamante')
  await endTurn(page)
  const upstart = await play(page, me, 'Worst Generation Upstart') // haste
  const sick = await play(page, me, 'Sandersonia') // arrived this turn

  await step(page, () => page.getByRole('group', { name: 'Phases' }).getByRole('button').nth(4).click()) // Combat
  await expect(page.getByTestId('attack-bar')).toBeVisible()
  await expect(card(page, courier)).toHaveAttribute('data-highlight', 'can')
  await expect(card(page, upstart)).toHaveAttribute('data-highlight', 'can')
  await expect(card(page, sick)).not.toHaveAttribute('data-highlight')
  await expect(card(page, sick).getByTestId('sick')).toBeVisible()

  // Courier at the planeswalker, Upstart at the player.
  await step(page, () => card(page, courier).click())
  await expect(card(page, courier)).toHaveAttribute('data-highlight', 'chosen')
  await expect(card(page, walker)).toHaveAttribute('data-highlight', 'target')
  await step(page, () => card(page, walker).click())
  await expect(page.getByTestId('attack-bar')).toContainText('Attack (1)')
  await page.waitForTimeout(300) // a single tap lands after the double-click window
  await step(page, () => card(page, upstart).click())
  await expect(card(page, upstart)).toHaveAttribute('data-highlight', 'chosen')
  await step(page, () => page.getByTestId('attack-bar').getByRole('button', { name: 'Attack (2)' }).click())
  let g = await game(page)
  expect(g.combat.attacks.map((a) => [a.iid, (a as unknown as { target: string }).target])).toEqual([
    [courier, walker],
    [upstart, 'player'],
  ])
  expect(g.cards[courier]!.tapped).toBe(true)

  // The computer goes to the defender, who blocks the Upstart with Sandersonia.
  await expect(page.getByTestId('pass-screen')).toBeVisible()
  await step(page, () => ready(page))
  await expect(page.getByTestId('block-bar')).toBeVisible()
  await expect(card(page, blocker)).toHaveAttribute('data-highlight', 'can')
  await step(page, () => card(page, blocker).click())
  await expect(card(page, blocker)).toHaveAttribute('data-highlight', 'chosen')
  await step(page, () => card(page, upstart).click())
  await expect(page.getByTestId('block-bar')).toContainText('Block (1)')
  await step(page, () => page.getByTestId('block-bar').getByRole('button', { name: 'Block (1)' }).click())

  // Back to the attacker: the damage sheet opens by itself.
  await step(page, () => ready(page))
  await expect(page.getByTestId('combat-damage')).toBeVisible()
  await step(page, () => page.getByTestId('deal-damage').click())
  g = await game(page)
  expect(g.combat.blocks).toEqual([{ iid: blocker, blocking: upstart }])
  expect(g.cards[walker]!.counters.loyalty).toBe(2)
  expect(g.players[foe].life).toBe(20)
  await expect(page.getByTestId('attack-bar')).toHaveCount(0)
})

test('casting by double-click and drag; the other player may respond, and both spells resolve in order', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me, foe } = await start(page)
  await endTurn(page)
  // A Mountain from the opening hand (basics have no card number to look up by name).
  const red = (x: Awaited<ReturnType<typeof game>>) => x.players[foe].zones.hand!.find((i) => (x.cards[i] as unknown as { basic?: string }).basic === 'R')
  let g = await game(page)
  if (!red(g)) await step(page, () => tutor(page, 'Mountain'))
  g = await game(page)
  const mountain = g.players[foe].zones.hand!.find((i) => (g.cards[i] as unknown as { basic?: string }).basic === 'R')!
  await step(page, () => menu(page, mountain, 'Put onto battlefield'))
  await step(page, () => tutor(page, 'Gomu Gomu no Pistol'))
  const theirs = await iidOf(page, foe, 'hand', 'Gomu Gomu no Pistol')
  await endTurn(page)

  // Adam double-clicks the Pistol: target, then the computer goes to Claude.
  await step(page, () => tutor(page, 'Gomu Gomu no Pistol'))
  const mine = await iidOf(page, me, 'hand', 'Gomu Gomu no Pistol')
  await step(page, () => card(page, mine).dblclick())
  await step(page, () => decision(page).locator(`[data-option="player:${foe}"]`).click())
  await expect(page.getByTestId('pass-screen')).toBeVisible()
  await step(page, () => ready(page))
  await expect(page.getByTestId('respond-banner')).toContainText('Gomu Gomu no Pistol')
  await expect(card(page, theirs)).toHaveAttribute('data-highlight', 'hint') // an untapped Mountain pays for it

  // Claude responds with their own Pistol: back to Adam, who passes.
  await step(page, () => card(page, theirs).dblclick())
  await step(page, () => decision(page).locator(`[data-option="player:${me}"]`).click())
  await step(page, () => ready(page))
  await expect(page.getByTestId('respond-banner')).toBeVisible()
  await step(page, () => page.getByTestId('respond-pass').click())
  g = await game(page)
  expect(g.players[me].life).toBe(17)
  expect(g.cards[mine]!.zone).toBe('stack')
  // Claude gets one more chance to respond to Adam's Pistol, then it resolves and the computer comes back.
  await step(page, () => ready(page))
  await step(page, () => page.getByTestId('respond-pass').click())
  await step(page, () => ready(page))
  g = await game(page)
  expect(g.players[foe].life).toBe(17)
  expect(g.holder).toBe(me)
  expect(g.players[me].zones.stack ?? []).toEqual([])

  // Dragging a sorcery onto the battlefield casts it too.
  await step(page, () => tutor(page, 'Jujika Cross Fire'))
  const jujika = await iidOf(page, me, 'hand', 'Jujika Cross Fire')
  await step(page, () => dragTo(page, card(page, jujika), page.locator(`[data-drop^="${me}:battlefield"]`).first()))
  await step(page, () => decision(page).locator(`[data-option="player:${foe}"]`).click())
  await step(page, () => ready(page))
  await step(page, () => page.getByTestId('respond-pass').click())
  await step(page, () => ready(page))
  g = await game(page)
  expect(g.players[foe].life).toBe(14)
  expect(g.cards[jujika]!.zone).toBe('graveyard')
})

test('a test deck built from the whole cube plays in Practice', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(120_000)
  await page.goto('./#/decks')
  await page.getByTestId('new-test-deck').click()
  await page.getByRole('dialog').getByLabel('Owner').fill('Adam')
  await page.getByRole('dialog').getByLabel('Deck name').fill('Haki tests')
  await page.getByTestId('create-test-deck').click()
  await expect(page.getByTestId('deck-builder')).toBeVisible()
  await expect(page.getByTestId('cube-heading')).toContainText('540 cards, showing 120')

  // Search the cube and add cards by zoom.
  for (const name of ['Gomu Gomu no Pistol', 'Mink Courier', 'Sandersonia']) {
    await page.getByLabel('Search deck cards').fill(name)
    await expect(page.getByTestId('cube-heading')).toContainText('1 matching')
    await page.getByTestId('side-area').locator('[data-num]').first().click()
    await page.getByRole('button', { name: 'To deck' }).click()
    await page.keyboard.press('Escape')
  }
  await page.getByLabel('Search deck cards').fill('')
  const pop = page.getByRole('button', { name: /^Basics \d+/ }) // phones keep the basics in a popover
  if (await pop.isVisible()) await pop.click()
  await page.getByRole('button', { name: 'Auto lands' }).click()
  await expect(page.getByTestId('main-count')).toHaveText('20 / 40') // cube rules still want 40
  for (let i = 0; i < 20; i++) await page.getByRole('button', { name: 'Add Mountain' }).click()
  const done = page.getByRole('button', { name: 'Done' })
  if (await done.isVisible()) await done.click()
  await expect(page.getByTestId('main-count')).toHaveText('40 / 40')
  await page.getByTestId('lock-button').click()
  await expect(page.getByTestId('unlock-button')).toBeVisible()

  // Practice with it: a double-clicked instant goes to the stack with its target, and nobody is handed anything.
  await page.getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('button', { name: 'Start practice' }).click()
  await page.getByRole('button', { name: 'Play first' }).click()
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await tutor(page, 'Gomu Gomu no Pistol')
  const pistol = await iidOf(page, 0, 'hand', 'Gomu Gomu no Pistol')
  // Mana costs are enforced in Practice too: play a Mountain and tap it for {R} first.
  let g = await game(page)
  if (!g.players[0].zones.hand!.some((i) => (g.cards[i] as unknown as { basic?: string }).basic === 'R')) await tutor(page, 'Mountain')
  g = await game(page)
  const mountain = g.players[0].zones.hand!.find((i) => (g.cards[i] as unknown as { basic?: string }).basic === 'R')!
  await card(page, mountain).dblclick()
  await expect.poll(async () => (await game(page)).cards[mountain]!.zone).toBe('battlefield')
  await card(page, mountain).dblclick()
  await expect(page.getByTestId('pool-0')).toHaveAttribute('data-pool', 'R')
  await card(page, pistol).dblclick()
  await decision(page).locator('[data-option="player:0"]').click()
  await expect(page.getByTestId('pass-screen')).toHaveCount(0)
  expect((await game(page)).cards[pistol]!.zone).toBe('stack')
  await page.getByRole('button', { name: 'Resolve' }).last().click()
  expect((await game(page)).players[0].life).toBe(17)

  await page.goto('./#/decks')
  await expect(page.getByTestId('deck-list')).toContainText('Test deck')
})
