import { expect, test, type Page } from '@playwright/test'
import { serveLocalCardImages } from './helpers'
import { answerPrompts, assertHiddenHand, game, iidOf, importAndLock, ready, readyIfPass, tutor } from './play-helpers'

// Both players use the same test deck, so whoever holds the computer can find any card.
const DECK = [
  'Deck',
  '1 Florian Triangle',
  '1 Thatch, Fourth Division Commander',
  '1 Kaku, CP0 Giraffe',
  '1 Brook, Yomi Yomi Soul',
  '1 Morgans, Big News',
  "1 Morgans' Exclusive Scoop",
  '1 Haki Initiate',
  '1 Fukurou, Zipper Mouth',
  '1 Captain Kuro, Hundred Plans',
  '16 Swamp',
  '8 Island',
  '7 Forest',
].join('\n')

const card = (page: Page, iid: string) => page.locator(`[data-iid="${iid}"]`).first()
const menu = async (page: Page, iid: string, item: string | RegExp) => {
  await card(page, iid).click({ button: 'right' })
  await page.getByTestId('card-menu').getByRole('button', { name: item }).first().click()
}
/** Run a step, then check that the non-holder's hand isn't face up. */
const step = async (page: Page, fn: () => Promise<unknown>) => {
  await fn()
  await page.waitForTimeout(40)
  await assertHiddenHand(page)
}
const holderName = async (page: Page) => {
  const g = await game(page)
  return g.players[g.holder].name
}
/** Hand the computer to the other player (Pass → Ready). */
const passOver = async (page: Page) => {
  await step(page, () => page.getByRole('button', { name: 'Pass', exact: true }).click())
  await step(page, () => ready(page))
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

test('scripted cards work as written at the table', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(300_000)
  await importAndLock(page, 'Adam', 'Script test', DECK)
  await importAndLock(page, 'Claude', 'Script test', DECK)
  await page.goto('./#/play/new')
  await page.getByTestId('setup-handoffs').uncheck() // these specs drive the stack and combat by hand
  await page.getByTestId('setup-enforce-mana').uncheck() // and play cards without paying for them
  await page.getByRole('button', { name: 'Start match' }).click()
  await ready(page)
  await page.getByRole('button', { name: 'Play first' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await readyIfPass(page)
  let g = await game(page)
  const me = g.holder
  const foe = (1 - me) as 0 | 1

  // --- Florian Triangle: its ability pays 1 life, sacrifices it and fetches a Swamp. ---
  await step(page, () => tutor(page, 'Florian Triangle'))
  const triangle = await iidOf(page, me, 'hand', 'Florian Triangle')
  await step(page, () => menu(page, triangle, 'Put onto battlefield'))
  await step(page, () => menu(page, triangle, /^Search for a Swamp or Mountain card/))
  const decision = page.getByTestId('decision')
  await expect(decision.getByTestId('decision-prompt')).toHaveText('Search for a Swamp or Mountain card')
  // Only Swamps are offered (no Islands or Forests).
  const offered = await decision.locator('[data-option]').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')))
  expect(new Set(offered)).toEqual(new Set(['Swamp']))
  await step(page, () => decision.locator('[data-option]').first().click())
  await step(page, () => decision.getByTestId('ask-confirm').click())
  g = await game(page)
  expect(g.players[me].life).toBe(19)
  expect(g.cards[triangle]!.zone).toBe('graveyard')
  expect(g.players[me].zones.battlefield.some((i) => g.cards[i]!.basic === 'B')).toBe(true)

  // Keep Morgans, Big News in hand for later (so the Scoop can't bury it).
  await step(page, () => tutor(page, 'Morgans, Big News'))

  // --- The other player sets up three creatures (Thatch makes a Food on its own) and keeps Kuro in hand. ---
  await passOver(page)
  for (const name of ['Haki Initiate', 'Fukurou', 'Thatch']) {
    await step(page, () => tutor(page, name))
    const iid = await iidOf(page, foe, 'hand', name)
    await step(page, () => menu(page, iid, 'Put onto battlefield'))
  }
  await step(page, () => tutor(page, 'Captain Kuro'))
  g = await game(page)
  expect(g.players[foe].zones.battlefield.filter((i) => g.cards[i]!.spec?.name === 'Food')).toHaveLength(1)
  await expect(page.getByTestId('trigger-feed')).toContainText('Create a Food')
  await passOver(page)

  // --- Kaku: choose which creature to destroy (a target prompt); lose 2 life. ---
  await step(page, () => tutor(page, 'Kaku'))
  const kaku = await iidOf(page, me, 'hand', 'Kaku')
  await step(page, () => menu(page, kaku, 'Put onto battlefield'))
  await expect(decision.getByTestId('ask-target')).toBeVisible()
  const thatch = await iidOf(page, foe, 'battlefield', 'Thatch')
  await step(page, () => decision.locator(`[data-option="${thatch}"]`).click())
  g = await game(page)
  expect(g.cards[thatch]!.zone).toBe('graveyard')
  expect(g.players[me].life).toBe(17)
  // Thatch's death made two Food tokens for its controller.
  expect(g.players[foe].zones.battlefield.filter((i) => g.cards[i]!.spec?.name === 'Food')).toHaveLength(3)

  // --- Brook: the other player must sacrifice a creature — the computer goes to them and comes back. ---
  await step(page, () => tutor(page, 'Brook'))
  const brook = await iidOf(page, me, 'hand', 'Brook')
  await step(page, () => menu(page, brook, 'Put onto battlefield'))
  await expect(page.getByTestId('pass-screen')).toBeVisible()
  expect(await holderName(page)).toBe(g.players[foe].name)
  await step(page, () => ready(page))
  await expect(decision.getByTestId('decision-prompt')).toHaveText('Sacrifice a nontoken creature (Brook)')
  await step(page, () => decision.locator('[data-option]').first().click())
  await step(page, () => decision.getByTestId('ask-confirm').click())
  await expect(page.getByTestId('pass-screen')).toBeVisible()
  await step(page, () => ready(page))
  g = await game(page)
  expect(g.holder).toBe(me)
  const foeCreatures = g.players[foe].zones.battlefield.filter((i) => !g.cards[i]!.spec)
  expect(foeCreatures).toHaveLength(1)

  // --- Morgans' Exclusive Scoop: cast, resolve; the opponent separates piles; I take one. ---
  await step(page, () => tutor(page, "Morgans' Exclusive Scoop"))
  const scoop = await iidOf(page, me, 'hand', "Morgans' Exclusive Scoop")
  await step(page, () => menu(page, scoop, 'Cast (to the stack)'))
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).first().click())
  await step(page, () => ready(page)) // to the opponent
  await expect(decision.getByTestId('ask-cards')).toBeVisible()
  await step(page, () => decision.locator('[data-option]').first().click())
  await step(page, () => decision.getByTestId('ask-confirm').click())
  await step(page, () => ready(page)) // back to me
  await expect(decision.getByTestId('ask-mode')).toBeVisible()
  const handBefore = (await game(page)).players[me].zones.hand.length
  await step(page, () => decision.getByTestId('ask-mode').getByRole('button', { name: /^Pile 2/ }).click())
  g = await game(page)
  expect(g.players[me].zones.hand.length).toBe(handBefore + 3)

  // --- Morgans, Big News: look at the opponent's hand (only I see it), bottom a card, they draw. ---
  const morgans = await iidOf(page, me, 'hand', 'Morgans, Big News')
  await step(page, () => menu(page, morgans, 'Put onto battlefield'))
  await step(page, () => decision.getByRole('button', { name: g.players[foe].name }).click())
  await expect(decision.getByTestId('ask-cards')).toBeVisible()
  const foeHand = (await game(page)).players[foe].zones.hand
  const faces = await decision.locator('[data-face-iid]').evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.faceIid))
  expect(faces.length).toBeGreaterThan(0)
  expect(faces.every((f) => foeHand.includes(f!))).toBe(true)
  await step(page, () => decision.getByTestId('ask-confirm').click()) // choose none ("you may")
  await expect(decision).toHaveCount(0)

  // --- Combat: Kaku (deathtouch) attacks; the opponent blocks; proposed damage; the blocker dies. ---
  await step(page, () => page.getByRole('group', { name: 'Phases' }).getByRole('button', { name: /^(Combat|Comb)$/ }).click())
  await step(page, () => menu(page, kaku, 'Attack…'))
  await step(page, () => page.getByRole('dialog').getByRole('button', { name: g.players[foe].name }).click())
  await passOver(page)
  const blocker = (await game(page)).players[foe].zones.battlefield.find((i) => !(g.cards[i]?.spec))!
  await step(page, () => menu(page, blocker, 'Block…'))
  await step(page, () => page.getByRole('dialog').getByRole('button').filter({ hasNotText: 'Close' }).first().click())
  await passOver(page)
  await step(page, () => page.getByRole('button', { name: /^(Combat damage|Damage)$/ }).click())
  const sheet = page.getByTestId('combat-damage')
  await expect(sheet).toContainText('(deathtouch)')
  await step(page, () => sheet.getByTestId('deal-damage').click())
  await expect(page.getByTestId('deaths-banner')).toBeVisible()
  await step(page, () => page.getByTestId('deaths-banner').getByRole('button', { name: 'Put into graveyard' }).click())
  g = await game(page)
  expect(g.cards[blocker]!.zone).toBe('graveyard')
  await answerPrompts(page)
})
