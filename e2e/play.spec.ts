import { readFileSync } from 'node:fs'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { serveLocalCardImages } from './helpers'
import { type Game, answerPrompts, askResponse, assertHiddenHand, game, importAndLock, kurehaList, match, ready, readyIfPass, startMatch } from './play-helpers'

interface RawCard {
  num: string
  name: string
  type: string
  manaValue: number
  pt: string
}
const cube: Record<string, RawCard> = Object.fromEntries(
  (JSON.parse(readFileSync('public/data/cards.json', 'utf8')).cards as RawCard[]).map((c) => [c.num, c]),
)
const isLandInst = (g: Game, iid: string) => {
  const c = g.cards[iid]!
  return !!c.basic || /\bLand\b/.test(cube[c.num ?? '']?.type ?? '')
}
const card = (page: Page, iid: string) => page.locator(`[data-iid="${iid}"]`).first()

test.beforeEach(async ({ page }) => {
  await serveLocalCardImages(page)
})

test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) {
    const g = await game(page).catch(() => null)
    console.log('LOG\n' + (g?.log.slice(-20).map((l) => `  ${l.text}`).join('\n') ?? 'no game') + `\nPENDING ${JSON.stringify(g?.pending?.ask ?? null)} screen=${g?.screen} holder=${g?.holder}`)
    const dialogs = await page.getByRole('dialog').evaluateAll((l) => l.map((d) => d.getAttribute('aria-label') ?? d.textContent?.slice(0, 80)))
    console.log('DIALOGS', JSON.stringify(dialogs))
  }
})

/** Run a UI step, then check the PRD rule: the non-holder's hand never renders face up. */
let checks = 0
async function step(page: Page, fn: () => Promise<unknown>) {
  await fn()
  await page.waitForTimeout(30)
  await assertHiddenHand(page)
  // Card scripts may ask something (a surveil land, a target): answer with defaults.
  await answerPrompts(page)
  await assertHiddenHand(page)
  checks++
}

async function menu(page: Page, iid: string, item: string | RegExp) {
  await card(page, iid).click({ button: 'right' })
  await page.getByTestId('card-menu').getByRole('button', { name: item }).click()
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
  // Let the drop target register before letting go, as a hand would.
  await page.waitForTimeout(80)
  await page.mouse.up()
  await page.waitForTimeout(320) // dnd-kit swallows the click that ends a drag
}

async function toTable(page: Page) {
  await readyIfPass(page)
  await expect(page.getByTestId('table')).toBeVisible()
}

/** Start the match, choose play, one mulligan for the starter, both keep. */
async function openingHands(page: Page) {
  await startMatch(page)
  await step(page, () => ready(page))
  await step(page, () => page.getByRole('button', { name: 'Play first' }).click())
  await step(page, () => readyIfPass(page))
  // The starter mulligans once (London: draw 7, bottom 1).
  await expect(page.getByTestId('mulligan')).toBeVisible()
  await step(page, () => page.getByRole('button', { name: 'Mulligan' }).click())
  await expect(page.getByText('Tap 1 card to put on the bottom')).toBeVisible()
  await step(page, () => page.getByTestId('mulligan').locator('button[aria-pressed]').first().click())
  await step(page, () => page.getByRole('button', { name: 'Keep 6' }).click())
  await step(page, () => readyIfPass(page))
  await step(page, () => page.getByRole('button', { name: 'Keep 7' }).click())
  await step(page, () => readyIfPass(page))
  const g = await game(page)
  expect(g.stage).toBe('playing')
  expect(g.players[g.active].zones.hand).toHaveLength(6)
}

test('the non-holder’s hand never renders face up (mulligans, draws, responses, reveals, table view, Uranus)', async ({ page }) => {
  test.setTimeout(180_000)
  checks = 0
  await openingHands(page)
  let g = await game(page)
  const first = g.active
  // Draw, ask for a response, respond, hand back.
  await step(page, () => page.getByTestId(`library-${first}`).click())
  await step(page, () => page.getByRole('button', { name: 'Draw 1' }).click())
  await step(page, () => askResponse(page).click())
  await expect(page.getByTestId('pass-screen')).toBeVisible()
  await step(page, () => ready(page))
  await expect(page.getByTestId('response-banner')).toBeVisible()
  await step(page, () => page.getByRole('button', { name: 'Done — pass back' }).click())
  await step(page, () => ready(page))
  // Reveal my hand to the opponent: they see it only after their pass screen; then it comes back.
  await step(page, () => page.getByRole('button', { name: '☰ More' }).click())
  await step(page, () => page.getByRole('button', { name: /^Reveal my hand/ }).click())
  await expect(page.getByTestId('pass-screen')).toBeVisible()
  await step(page, () => ready(page))
  await expect(page.getByTestId('revealed-hand')).toBeVisible()
  g = await game(page)
  expect(await page.getByTestId('revealed-hand').locator('[data-face-iid]').count()).toBe(g.players[first].zones.hand.length)
  await step(page, () => page.getByRole('button', { name: /^Done — pass back/ }).click())
  await step(page, () => ready(page))
  // Katakuri: the opponent looks at my top 2 and mills one.
  await step(page, () => page.getByTestId(`library-${first}`).click())
  await step(page, () => page.getByRole('button', { name: 'More', exact: true }).click())
  await step(page, () => page.getByRole('button', { name: 'Opponent looks at top 2' }).click())
  await step(page, () => ready(page))
  await expect(page.getByTestId('arrange-panel')).toBeVisible()
  await step(page, () => page.getByTestId('arrange-panel').getByRole('button', { name: 'Graveyard' }).first().click())
  await step(page, () => page.getByTestId('arrange-panel').getByRole('button', { name: 'Done' }).click())
  await step(page, () => ready(page))
  expect((await game(page)).players[first].zones.graveyard).toHaveLength(1)
  // Table view hides both hands.
  await step(page, () => page.getByRole('button', { name: '☰ More' }).click())
  await step(page, () => page.getByRole('button', { name: /^Table view \(hide/ }).click())
  expect(await page.getByTestId('my-hand').locator('[data-face-iid]').count()).toBe(0)
  await step(page, () => page.getByRole('button', { name: '☰ More' }).click())
  await step(page, () => page.getByRole('button', { name: 'Table view off' }).click())
  // Uranus: I control the opponent's next turn — I keep the computer and may see their hand that turn.
  await step(page, () => page.getByRole('button', { name: '☰ More' }).click())
  await step(page, () => page.getByRole('button', { name: /^Control .* next turn/ }).click())
  await step(page, () => page.getByRole('button', { name: 'End turn' }).click())
  await step(page, () => readyIfPass(page))
  g = await game(page)
  expect(g.holder).toBe(first)
  expect(g.active).toBe(1 - first)
  // Several ordinary turns: end turn → pass screen → ready, with draws.
  for (let i = 0; i < 4; i++) {
    await step(page, () => page.getByRole('button', { name: 'End turn' }).click())
    // Ending the controlled (Uranus) turn returns to the controller, who already holds the computer.
    if (i > 0) await expect(page.getByTestId('pass-screen')).toBeVisible()
    await step(page, () => readyIfPass(page))
    for (let k = 0; k < 2; k++) await step(page, () => page.getByRole('button', { name: 'Next ▸' }).click())
  }
  expect(checks).toBeGreaterThan(50)
})

test('a full Kureha vs Thriller Bark game, start to finish, then sideboarding and game 2', async ({ page }, info) => {
  test.skip(info.project.name === 'phone-landscape', 'The full game runs on desktop and tablet; phone layout has its own spec.')
  test.setTimeout(600_000)
  checks = 0
  await openingHands(page)
  const mouse = info.project.name === 'desktop'
  const did = { companion: false, scry: false, search: false, token: false, equip: false, block: false }

  for (let turn = 0; turn < 40; turn++) {
    let g = await game(page)
    if (g.stage !== 'playing') break
    const me = g.holder
    const foe = (1 - me) as 0 | 1
    console.log(`turn ${g.turn} ${g.players[me].name} life ${g.players[0].life}-${g.players[1].life} phase ${g.phase} checks ${checks}`)
    // Untap / upkeep / draw to main 1.
    while (g.phase !== 'main1' && g.players[me].life > 0) {
      await step(page, () => page.getByRole('button', { name: 'Next ▸' }).click())
      g = await game(page)
    }
    // Scripted upkeep triggers (Kuro, Enma) can drop a player to 0 before they act: the other player wins.
    if (g.players[me].life <= 0) {
      await expect(page.getByTestId('life-zero')).toBeVisible()
      await step(page, () => page.getByTestId('life-zero').getByRole('button', { name: `${g.players[foe].name} wins` }).click())
      break
    }
    const startBattlefield = new Set(g.players[me].zones.battlefield)

    // Land drop: drag on desktop, menu on touch.
    const land = g.players[me].zones.hand.find((i) => isLandInst(g, i))
    if (land) {
      if (mouse) await step(page, () => dragTo(page, card(page, land), page.locator(`[data-drop="${me}:battlefield:lands"]`)))
      else await step(page, () => menu(page, land, 'Put onto battlefield'))
      g = await game(page)
      expect(g.cards[land]!.zone).toBe('battlefield')
    }

    // Kureha's companion: pay {3} to put her into hand once Adam has 3 lands.
    const lands = () => g.players[me].zones.battlefield.filter((i) => isLandInst(g, i) && !g.cards[i]!.tapped)
    if (!did.companion && g.players[me].zones.companion.length && lands().length >= 3) {
      await step(page, () => page.getByTestId(`companion-${me}`).click())
      await step(page, () => page.getByTestId('zone-companion').getByRole('button', { name: 'Actions' }).click())
      await step(page, () => page.getByTestId('card-menu').getByRole('button', { name: 'Pay {3}: put into hand' }).click())
      g = await game(page)
      for (const l of lands().slice(0, 3)) await step(page, () => card(page, l).dblclick())
      did.companion = true
      g = await game(page)
    }

    // Library actions once each: scry 1, then search (Florian Triangle style).
    if (!did.scry) {
      await step(page, () => page.getByTestId(`library-${me}`).click())
      await step(page, () => page.getByRole('button', { name: 'Scry 1' }).click())
      await step(page, () => page.getByTestId('arrange-panel').getByRole('button', { name: 'Bottom' }).click())
      await step(page, () => page.getByTestId('arrange-panel').getByRole('button', { name: 'Done' }).click())
      did.scry = true
    } else if (!did.search && turn >= 3) {
      await step(page, () => page.getByTestId(`library-${me}`).click())
      await step(page, () => page.getByRole('button', { name: 'Search…' }).click())
      await step(page, () => page.getByTestId('search-panel').locator('button[aria-label]').first().click())
      await step(page, () => page.getByTestId('search-panel').getByRole('button', { name: 'To hand' }).click())
      expect((await game(page)).log.at(-1)!.text).toMatch(/searched their library for a card, put it into hand and shuffled/)
      did.search = true
    }
    if (!did.token && turn >= 2) {
      await step(page, () => page.getByRole('button', { name: '☰ More' }).click())
      await step(page, () => page.getByRole('button', { name: 'Create token…' }).click())
      await step(page, () => page.getByTestId('token-dialog').getByRole('button', { name: 'Treasure', exact: true }).click())
      did.token = true
    }

    // Cast what we can afford: hand → stack (menu or drag), ask for a response, resolve.
    g = await game(page)
    let mana = lands().length
    for (const iid of [...g.players[me].zones.hand]) {
      const c = cube[g.cards[iid]?.num ?? '']
      if (!c || isLandInst(g, iid) || c.manaValue > mana) continue
      const tapLands = lands().slice(0, c.manaValue)
      for (const l of tapLands) await step(page, () => card(page, l).dblclick())
      mana -= c.manaValue
      if (mouse && turn % 2 === 0) await step(page, () => dragTo(page, card(page, iid), page.locator('[data-drop="0:stack"]')))
      else await step(page, () => menu(page, iid, 'Cast (to the stack)'))
      expect((await game(page)).cards[iid]!.zone).toBe('stack')
      await step(page, () => askResponse(page).click())
      await step(page, () => ready(page))
      await step(page, () => page.getByRole('button', { name: 'Done — pass back' }).click())
      await step(page, () => ready(page))
      await step(page, () => page.getByRole('button', { name: 'Resolve' }).first().click())
      g = await game(page)
    }

    // Equip once: attach an equipment we control to a creature.
    g = await game(page)
    const mine = g.players[me].zones.battlefield
    const isType = (iid: string, t: RegExp) => t.test(cube[g.cards[iid]?.num ?? '']?.type ?? '')
    const equipment = mine.find((i) => isType(i, /Equipment/))
    const creatures = mine.filter((i) => isType(i, /Creature/))
    if (!did.equip && equipment && creatures.length) {
      await step(page, () => menu(page, equipment, 'Attach to…'))
      await step(page, () => card(page, creatures[0]!).click())
      await expect.poll(async () => (await game(page)).cards[equipment]!.attachedTo).toBe(creatures[0])
      did.equip = true
    }

    // Combat: creatures that started the turn here attack the opponent.
    await step(page, () => page.getByRole('group', { name: 'Phases' }).getByRole('button', { name: /^(Combat|Comb)$/ }).click())
    g = await game(page)
    const attackers = g.players[me].zones.battlefield.filter((i) => startBattlefield.has(i) && isType(i, /Creature/) && !g.cards[i]!.tapped && !g.cards[i]!.isToken)
    let damage = 0
    for (const a of attackers) {
      await step(page, () => menu(page, a, 'Attack…'))
      await step(page, () => page.getByRole('dialog').getByRole('button', { name: g.players[foe].name }).click())
      damage += Number(cube[g.cards[a]!.num!]!.pt.split('/')[0]) || 0
    }
    if (attackers.length) await expect(page.getByTestId('combat-arrows').locator('[data-arrow="attack"]')).toHaveCount(attackers.length)

    // Once: the defender blocks with an untapped creature (pass the computer over and back).
    g = await game(page)
    const blocker = g.players[foe].zones.battlefield.find((i) => isType(i, /Creature/) && !g.cards[i]!.tapped)
    if (!did.block && attackers.length && blocker) {
      await step(page, () => page.getByRole('button', { name: 'Pass', exact: true }).click())
      await step(page, () => ready(page))
      await step(page, () => menu(page, blocker, 'Block…'))
      await step(page, () => page.getByRole('dialog').getByRole('button').filter({ hasNotText: 'Close' }).first().click())
      await expect(page.getByTestId('combat-arrows').locator('[data-arrow="block"]')).toHaveCount(1)
      await step(page, () => page.getByRole('button', { name: 'Pass', exact: true }).click())
      await step(page, () => ready(page))
      const blocked = (await game(page)).combat.blocks[0]!.blocking
      damage -= Number(cube[g.cards[blocked]!.num!]!.pt.split('/')[0]) || 0
      did.block = true
    }

    // Damage by hand, with the life buttons. Late in the game, add burn so the test finishes.
    if (turn >= 18) damage += 5
    const oppBar = page.getByTestId('opp-bar')
    while (damage >= 5) {
      await step(page, () => oppBar.getByRole('button', { name: '−5' }).click())
      damage -= 5
    }
    for (let i = 0; i < damage; i++) await step(page, () => oppBar.getByRole('button', { name: /lose 1 life/ }).click())

    g = await game(page)
    if (g.players[foe].life <= 0) {
      await expect(page.getByTestId('life-zero')).toBeVisible()
      await step(page, () => page.getByTestId('life-zero').getByRole('button', { name: `${g.players[me].name} wins` }).click())
      break
    }
    await step(page, () => page.getByRole('button', { name: 'End turn' }).click())
    await step(page, () => ready(page))
  }

  // The game is over: the winner is recorded and sideboarding starts.
  const m = await match(page)
  expect(m.stage).toBe('sideboarding')
  expect(m.games).toHaveLength(1)
  const winner = m.games[0]!.winner
  expect(did.scry && did.search && did.token).toBe(true)
  await expect(page.getByTestId('match-score')).toContainText(winner === 0 ? 'Adam 1 – 0 Claude' : 'Adam 0 – 1 Claude')

  // Adam swaps one card out; the change list shows it. Claude makes no changes.
  await page.getByRole('button', { name: 'I’m Adam — show my deck' }).click()
  const out = page.getByTestId('sb-main').getByRole('button', { name: 'To sideboard' }).first()
  await out.click()
  await expect(page.getByTestId('sideboard-changes')).toContainText('−')
  await page.getByRole('button', { name: 'Done — next player' }).click()
  await page.getByRole('button', { name: 'I’m Claude — show my deck' }).click()
  await expect(page.getByTestId('sideboard-changes')).toContainText('none')
  await page.getByRole('button', { name: 'Start game 2' }).click()

  // Game 2: the loser chooses play or draw.
  const loser = (await match(page)).game.players[1 - winner]!.name
  await readyIfPass(page)
  await expect(page.getByRole('heading', { name: `${loser}, play or draw?` })).toBeVisible()
  expect(checks).toBeGreaterThan(100)
})

test('practice table: one deck, no opponent, no pass screens', async ({ page }) => {
  await importAndLock(page, 'Adam', 'Kureha', kurehaList)
  await page.getByRole('link', { name: 'Practice' }).click()
  await page.getByRole('button', { name: 'Start practice' }).click()
  await page.getByRole('button', { name: 'Play first' }).click()
  await page.getByRole('button', { name: 'Keep 7' }).click()
  await expect(page.getByTestId('table')).toBeVisible()
  await expect(page.getByTestId('opp-bar')).toHaveCount(0)
  await page.getByRole('button', { name: 'End turn' }).click()
  await expect(page.getByTestId('pass-screen')).toHaveCount(0)
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next ▸' }).click()
  const g = await game(page)
  expect(g.turn).toBe(2)
  expect(g.players[0].zones.hand).toHaveLength(8)
})
