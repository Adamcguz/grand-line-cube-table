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

test('blue: a counterspell, looking at a hand, and a creature that enters as a copy', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me, foe } = await start(page, ['Sandersonia, Boa Sister', 'Sea Prism Barrier', 'Wiretap Den Den', 'Charlotte Brûlée, Mirror Mistress', 'Mink Courier'])

  // Sea Prism Barrier counters a creature spell on the stack, then scry 1.
  await step(page, () => tutor(page, 'Sandersonia'))
  const sand = await iidOf(page, me, 'hand', 'Sandersonia')
  await step(page, () => menu(page, sand, 'Cast (to the stack)'))
  await step(page, () => tutor(page, 'Sea Prism Barrier'))
  const barrier = await iidOf(page, me, 'hand', 'Sea Prism Barrier')
  await step(page, () => menu(page, barrier, 'Cast (to the stack)'))
  // The newest spell on the stack is drawn last.
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).last().click())
  await expect(decision(page).getByTestId('ask-arrange')).toBeVisible()
  await step(page, () => decision(page).getByTestId('ask-confirm').click())
  let g = await game(page)
  expect(g.cards[sand]!.zone).toBe('graveyard')
  expect(g.cards[barrier]!.zone).toBe('graveyard')

  // Wiretap Den Den: look at the other player's hand (only the caster sees it), then draw.
  await passOver(page)
  await step(page, () => tutor(page, 'Mink Courier'))
  await passOver(page)
  await step(page, () => tutor(page, 'Wiretap Den Den'))
  const wire = await iidOf(page, me, 'hand', 'Wiretap Den Den')
  await step(page, () => menu(page, wire, 'Cast (to the stack)'))
  await step(page, () => decision(page).locator(`[data-option="player:${foe}"]`).click())
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).first().click())
  await expect(decision(page).getByTestId('ask-cards')).toBeVisible()
  const handBefore = (await game(page)).players[me].zones.hand.length
  await step(page, () => decision(page).getByTestId('ask-confirm').click())
  g = await game(page)
  expect(g.players[me].zones.hand.length).toBe(handBefore + 1)

  // Charlotte Brûlée enters as a copy of Mink Courier.
  await play(page, me, 'Mink Courier')
  const brulee = await play(page, me, 'Charlotte Brûlée')
  await expect(decision(page).getByTestId('ask-yesno')).toBeVisible()
  await step(page, () => decision(page).getByRole('button', { name: 'Yes', exact: true }).click())
  g = await game(page)
  expect(g.cards[brulee]!.num).toBe(g.cards[g.players[me].zones.battlefield.find((i) => i !== brulee && g.cards[i]!.num && !g.cards[i]!.basic)!]!.num)
})

test('black: a hand attack, a planeswalker and a sacrifice cost', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me, foe } = await start(page, ["Agent's Report", 'Perona, Ghost Princess', 'Kurozumi Curse', 'Mink Courier', 'Sandersonia, Boa Sister'])

  // The other player keeps Mink Courier in hand.
  await passOver(page)
  await step(page, () => tutor(page, 'Mink Courier'))
  await passOver(page)

  // Agent's Report: their hand is revealed to the caster only; the chosen card is discarded.
  const courier = await iidOf(page, foe, 'hand', 'Mink Courier')
  await step(page, () => tutor(page, "Agent's Report"))
  const report = await iidOf(page, me, 'hand', "Agent's Report")
  await step(page, () => menu(page, report, 'Cast (to the stack)'))
  await step(page, () => decision(page).locator(`[data-option="player:${foe}"]`).click())
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).last().click())
  // With more than one nonland card in their hand, the caster chooses (seeing their hand).
  if (await decision(page).getByTestId('ask-cards').isVisible()) {
    await step(page, () => decision(page).locator(`[data-option="${courier}"]`).click())
    await step(page, () => decision(page).getByTestId('ask-confirm').click())
  }
  let g = await game(page)
  expect(g.cards[courier]!.zone).toBe('graveyard')

  // Perona: +1 makes a flying Spirit.
  const perona = await play(page, me, 'Perona')
  await step(page, () => menu(page, perona, /^\+1: Create a 1\/1 flying Spirit/))
  g = await game(page)
  expect(g.players[me].zones.battlefield.some((i) => g.cards[i]!.spec?.name === 'Spirit')).toBe(true)

  // Kurozumi Curse: sacrifice a creature to draw; the other player sacrifices one too.
  await passOver(page)
  const sand = await play(page, foe, 'Sandersonia')
  await passOver(page)
  const curse = await play(page, me, 'Kurozumi Curse')
  const hand = (await game(page)).players[me].zones.hand.length
  // Each side has one creature, so both sacrifices happen without a question.
  await step(page, () => menu(page, curse, /^Draw a card/))
  g = await game(page)
  expect(g.cards[sand]!.zone).toBe('graveyard')
  expect(g.players[me].zones.hand.length).toBe(hand + 1)
})

test('red: divided damage, a sacrifice-cost ability and burn to a player', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me, foe } = await start(page, ['Volcanic Dragon of Onigashima', 'Sanji, Black Leg', 'Gomu Gomu no Pistol', 'Sandersonia, Boa Sister'])

  await passOver(page)
  const sand = await play(page, foe, 'Sandersonia')
  await passOver(page)

  // Volcanic Dragon: 3 damage divided between Sandersonia and the other player.
  await play(page, me, 'Volcanic Dragon')
  await step(page, () => decision(page).locator(`[data-option="${sand}"]`).click())
  await step(page, () => decision(page).locator(`[data-option="player:${foe}"]`).click())
  await expect(decision(page).getByTestId('ask-target')).toBeVisible() // a third target is optional
  await step(page, () => decision(page).getByRole('button', { name: 'No target' }).click())
  await expect(decision(page).getByTestId('ask-divide')).toBeVisible()
  const rows = decision(page).getByTestId('ask-divide').locator('div')
  await step(page, () => rows.nth(0).getByRole('button', { name: '−' }).click())
  await step(page, () => rows.nth(1).getByRole('button', { name: '+' }).click())
  await step(page, () => decision(page).getByRole('button', { name: 'Done' }).click())
  let g = await game(page)
  expect((g.cards[sand] as unknown as { damage?: number }).damage).toBe(2)
  expect(g.players[foe].life).toBe(19)

  // Sanji makes a Food; Diable Jambe sacrifices it to finish Sandersonia.
  const sanji = await play(page, me, 'Sanji')
  await step(page, () => menu(page, sanji, /^Diable Jambe/))
  await step(page, () => decision(page).locator(`[data-option="${sand}"]`).click())
  g = await game(page)
  expect(g.players[me].zones.battlefield.some((i) => g.cards[i]!.spec?.name === 'Food')).toBe(false)
  expect((g.cards[sand] as unknown as { damage?: number }).damage).toBe(4)

  // Gomu Gomu no Pistol: 3 damage to the other player.
  await step(page, () => tutor(page, 'Gomu Gomu no Pistol'))
  const pistol = await iidOf(page, me, 'hand', 'Gomu Gomu no Pistol')
  await step(page, () => menu(page, pistol, 'Cast (to the stack)'))
  await step(page, () => decision(page).locator(`[data-option="player:${foe}"]`).click())
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).last().click())
  g = await game(page)
  expect(g.players[foe].life).toBe(16)
})

test('green: a land becomes a creature, a two-step land search and an Aura cast with bestow', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me } = await start(page, ['Mont Blanc Cricket, Jaya Explorer', 'Elbaph Harvest', 'Spirit of Zou', 'Sandersonia, Boa Sister'])

  // Elbaph Harvest: pick two basics, then which one goes onto the battlefield tapped.
  await step(page, () => tutor(page, 'Elbaph Harvest'))
  const harvest = await iidOf(page, me, 'hand', 'Elbaph Harvest')
  await step(page, () => menu(page, harvest, 'Cast (to the stack)'))
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).last().click())
  await expect(decision(page).getByTestId('ask-cards')).toBeVisible()
  await step(page, () => decision(page).locator('[data-option]').nth(0).click())
  await step(page, () => decision(page).locator('[data-option]').nth(1).click())
  await step(page, () => decision(page).getByTestId('ask-confirm').click())
  await expect(decision(page).getByTestId('ask-cards')).toBeVisible()
  await step(page, () => decision(page).locator('[data-option]').first().click())
  await step(page, () => decision(page).getByTestId('ask-confirm').click())
  let g = await game(page)
  const land = g.players[me].zones.battlefield.find((i) => g.cards[i]!.basic)!
  expect(g.cards[land]!.tapped).toBe(true)

  // Mont Blanc Cricket +1: the land untaps and becomes a 4/4 creature.
  const cricket = await play(page, me, 'Mont Blanc Cricket')
  await step(page, () => menu(page, cricket, /^\+1: Untap a land/))
  g = await game(page)
  expect(g.cards[land]!.tapped).toBe(false)
  await expect(card(page, land).locator('[data-pt]')).toHaveAttribute('data-pt', '4/4')

  // Spirit of Zou, cast with bestow onto Sandersonia.
  const sand = await play(page, me, 'Sandersonia')
  await step(page, () => tutor(page, 'Spirit of Zou'))
  const zou = await iidOf(page, me, 'hand', 'Spirit of Zou')
  await step(page, () => menu(page, zou, /^Cast with bestow/))
  await step(page, () => decision(page).locator(`[data-option="${sand}"]`).click().catch(() => {}))
  await step(page, () => page.getByRole('button', { name: 'Resolve' }).last().click())
  g = await game(page)
  expect(g.cards[zou]!.attachedTo).toBe(sand)
  await expect(card(page, sand).locator('[data-pt]')).toHaveAttribute('data-pt', '4/5')
})

test('multicolor: an emblem, ninjutsu during combat and a stolen creature', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me, foe } = await start(page, ['Kozuki Oden, Daimyo of Wano', 'Raizo, Mist Ninja', 'Mink Courier', 'Donquixote Doflamingo, Heavenly Demon', 'Sandersonia, Boa Sister'])

  // Kozuki Oden −2: two Samurai.
  const oden = await play(page, me, 'Kozuki Oden')
  await step(page, () => menu(page, oden, /^−2: Two hasty 2\/2 Samurai/))
  let g = await game(page)
  expect(g.players[me].zones.battlefield.filter((i) => g.cards[i]!.spec?.name === 'Samurai')).toHaveLength(2)

  // Raizo: Mink Courier attacks unblocked; ninjutsu swaps Raizo in from hand.
  const courier = await play(page, me, 'Mink Courier')
  await step(page, () => page.getByRole('group', { name: 'Phases' }).getByRole('button', { name: /^(Combat|Comb)$/ }).click())
  await step(page, () => menu(page, courier, 'Attack…'))
  await step(page, () => page.getByRole('dialog').getByRole('button', { name: g.players[foe].name }).click())
  await step(page, () => tutor(page, 'Raizo'))
  const raizo = await iidOf(page, me, 'hand', 'Raizo')
  await step(page, () => menu(page, raizo, /^Ninjutsu/))
  g = await game(page)
  expect(g.cards[courier]!.zone).toBe('hand')
  expect(g.cards[raizo]!.zone).toBe('battlefield')
  expect(g.combat.attacks.map((a) => a.iid)).toContain(raizo)

  // Doflamingo steals Sandersonia.
  await passOver(page)
  const sand = await play(page, foe, 'Sandersonia')
  await passOver(page)
  await play(page, me, 'Donquixote Doflamingo')
  await step(page, () => decision(page).locator(`[data-option="${sand}"]`).click())
  g = await game(page)
  expect(g.cards[sand]!.controller).toBe(me)
})

test('artifacts: a living weapon, a sacrifice for damage and a Vivre Card', async ({ page }, info) => {
  test.skip(info.project.name === 'tablet-landscape', 'Runs on desktop and phone; tablet shares the desktop layout.')
  test.setTimeout(180_000)
  const { me, foe } = await start(page, ['Wado Ichimonji, Sword of Kuina', 'Flame Dial', 'Vivre Card of Shanks', 'Shanks, Red-Haired Emperor'])

  // Wado Ichimonji makes a Germ and equips it: 4/4.
  await play(page, me, 'Wado Ichimonji')
  let g = await game(page)
  const germ = g.players[me].zones.battlefield.find((i) => g.cards[i]!.spec?.name === 'Phyrexian Germ')!
  await expect(card(page, germ).locator('[data-pt]')).toHaveAttribute('data-pt', '4/4')

  // Flame Dial: sacrifice it for 2 damage to the other player.
  const dial = await play(page, me, 'Flame Dial')
  await step(page, () => menu(page, dial, /^2 damage to any target/))
  await step(page, () => decision(page).locator(`[data-option="player:${foe}"]`).click())
  g = await game(page)
  expect(g.players[foe].life).toBe(18)
  expect(g.cards[dial]!.zone).toBe('graveyard')

  // Vivre Card of Shanks draws when Shanks enters.
  await play(page, me, 'Vivre Card of Shanks')
  await play(page, me, 'Shanks')
  g = await game(page)
  expect(g.log.at(-1)!.text).toBe(`${g.players[me].name} drew a card`)
  await expect(page.getByTestId('trigger-feed')).toContainText('Draw a card')
})
