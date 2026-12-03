import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'

export const kurehaList = readFileSync('e2e/fixtures/kureha.txt', 'utf8')
export const thrillerList = readFileSync('e2e/fixtures/thriller-bark.txt', 'utf8')

interface Inst {
  iid: string
  num?: string
  basic?: string
  spec?: { name: string }
  zone: string
  owner: 0 | 1
  controller: 0 | 1
  tapped: boolean
  row: string
  attachedTo: string | null
  isToken: boolean
  counters: Record<string, number>
}
interface PlayerState {
  name: string
  life: number
  zones: Record<string, string[]>
}
export interface Game {
  holder: 0 | 1
  screen: 'pass' | 'table'
  stage: string
  active: 0 | 1
  turn: number
  phase: string
  players: [PlayerState, PlayerState]
  cards: Record<string, Inst>
  combat: { attacks: { iid: string }[]; blocks: { iid: string; blocking: string }[] }
  privateView: unknown
  controlNextTurn: { controller: 0 | 1; controlled: 0 | 1; active: boolean } | null
  pending?: { label: string; ask: { kind: string; decider: 0 | 1; options?: string[]; reveal?: string[]; min?: number; optional?: boolean } } | null
  feed?: string[]
  winner: 0 | 1 | null
  log: { text: string }[]
}
export interface MatchLite {
  stage: string
  games: { winner: number }[]
  game: Game
}

/** Read-only state, exposed for tests (hidden info is kept by the pass screen and honor, per the PRD). */
export const match = (page: Page) => page.evaluate(() => (window as unknown as { __glct: { match: () => unknown } }).__glct.match()) as Promise<MatchLite>
export const game = async (page: Page) => (await match(page)).game

export async function importAndLock(page: Page, owner: string, name: string, text: string) {
  await page.goto('./#/decks')
  await page.getByRole('button', { name: 'Import deck' }).click()
  await page.getByLabel('Owner').fill(owner)
  await page.getByRole('dialog').getByLabel('Deck name').fill(name)
  await page.getByLabel('Deck list').fill(text)
  await page.getByRole('button', { name: 'Import', exact: true }).click()
  await expect(page.getByTestId('deck-builder')).toBeVisible()
  await page.getByTestId('lock-button').click()
  await expect(page.getByTestId('unlock-button')).toBeVisible()
}

/** Import both playtest decks and start a best-of-three match. Ends on the first pass screen. */
export async function startMatch(page: Page) {
  await importAndLock(page, 'Adam', 'Kureha', kurehaList)
  await importAndLock(page, 'Claude', 'Thriller Bark', thrillerList)
  await page.goto('./#/play/new')
  await page.getByRole('group', { name: 'Player 1' }).getByRole('button', { name: /^Adam — Kureha/ }).click()
  await page.getByRole('group', { name: 'Player 2' }).getByRole('button', { name: /^Claude — Thriller Bark/ }).click()
  await page.getByTestId('setup-handoffs').uncheck() // these specs drive the stack and combat by hand
  await page.getByTestId('setup-enforce-mana').uncheck() // and play cards without paying for them
  await page.getByRole('button', { name: 'Start match' }).click()
  await expect(page.getByTestId('pass-screen')).toBeVisible()
}

export async function ready(page: Page) {
  await page.getByRole('button', { name: /— ready$/ }).click()
}

/** Click Ready if a pass screen is showing (a hand-off to the same person shows none). */
export async function readyIfPass(page: Page) {
  await page.waitForTimeout(50)
  if (await page.getByTestId('pass-screen').isVisible()) await ready(page)
}

/** Cards rendered face up (cube cards, basics and tokens all carry data-face-iid). */
export const faceUp = (page: Page) =>
  page.locator('[data-face-iid]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.faceIid as string))

/** The PRD check: no card in the non-holder's hand is face up on screen. Returns how many were checked. */
export async function assertHiddenHand(page: Page): Promise<number> {
  const g = await game(page)
  const shown = new Set(await faceUp(page))
  if (g.screen === 'pass') expect(await page.locator('img, [data-face-iid]').count()).toBe(0)
  const holder = g.holder
  const nonHolder = (1 - holder) as 0 | 1
  const hidden = g.players[nonHolder].zones.hand
  // Exceptions the PRD allows on purpose: a revealed hand, or controlling their turn (Uranus).
  const pv = g.privateView as { kind?: string; viewer?: number } | null
  const cnt = g.controlNextTurn
  // A card ability showing the holder some of the other player's hand while they choose (Morgans).
  const revealed = new Set(g.pending && g.pending.ask.decider === holder ? (g.pending.ask.reveal ?? []) : [])
  if (revealed.size) {
    expect(hidden.filter((i) => shown.has(i) && !revealed.has(i))).toEqual([])
    return hidden.length
  }
  const allowed =
    (pv?.kind === 'hand' && pv.viewer === holder) ||
    // Uranus: the controller sees the controlled player's hand during that turn (PRD).
    (!!cnt?.active && cnt.controller === holder && cnt.controlled === nonHolder)
  if (!allowed) expect(hidden.filter((i) => shown.has(i))).toEqual([])
  return hidden.length
}

/** "Ask for a response" (shortened to "Respond?" on phones). */
export const askResponse = (page: Page) => page.getByRole('button', { name: /^(Ask for a response|Respond\?)$/ })

/**
 * Answer any card prompt with a simple default (first option, the minimum number of cards,
 * the first mode, "No", keep scry/surveil cards on top). Handles pass screens in between.
 */
export async function answerPrompts(page: Page, max = 10) {
  let answered = false
  for (let i = 0; i < max; i++) {
    await page.waitForTimeout(40)
    // While a choice is pending, a pass screen is the hand-off to whoever decides (or back between answers).
    if ((await page.getByTestId('pass-screen').isVisible()) && (await game(page)).pending) {
      await ready(page)
      continue
    }
    const d = page.getByTestId('decision')
    if (!(await d.isVisible())) {
      // The computer may need to come back to the player who started the ability.
      if (answered && (await page.getByTestId('pass-screen').isVisible())) await ready(page)
      return
    }
    answered = true
    if (await d.getByTestId('ask-target').isVisible()) await d.locator('[data-option]').first().click()
    else if (await d.getByTestId('ask-yesno').isVisible()) await d.getByRole('button', { name: 'No', exact: true }).click()
    else if (await d.getByTestId('ask-mode').isVisible()) await d.getByTestId('ask-mode').getByRole('button').first().click()
    else if (await d.getByTestId('ask-arrange').isVisible()) await d.getByTestId('ask-confirm').click()
    else if (await d.getByTestId('ask-divide').isVisible()) await d.getByRole('button', { name: 'Done' }).click()
    else if (await d.getByTestId('ask-cards').isVisible()) {
      const g = await game(page)
      const need = g.pending?.ask.min ?? 0
      for (let k = 0; k < need; k++) await d.locator('[data-option]').nth(k).click()
      await d.getByTestId('ask-confirm').click()
    } else await d.getByRole('button', { name: 'Skip this ability' }).click()
  }
}

/** Find a card in the holder's library with Search and put it into hand. */
export async function tutor(page: Page, name: string) {
  const g = await game(page)
  // Already drawn: nothing to search for.
  if (await iidOf(page, g.holder, 'hand', name).catch(() => null)) return
  await page.getByTestId(`library-${g.holder}`).click()
  await page.getByRole('button', { name: 'Search…' }).click()
  const panel = page.getByTestId('search-panel')
  await panel.getByLabel('Search library').fill(name)
  await panel.getByTestId('search-results').locator('button[aria-label]').first().click()
  await panel.getByRole('button', { name: 'To hand' }).click()
  await expect(panel).toHaveCount(0)
}

/** The iid of a card by name in a zone (from state). */
export async function iidOf(page: Page, player: 0 | 1, zone: string, name: string): Promise<string> {
  const names = await page.evaluate(
    ({ player, zone }) => {
      const m = (window as unknown as { __glct: { match: () => { game: { players: { zones: Record<string, string[]> }[]; cards: Record<string, { num?: string; spec?: { name: string }; basic?: string }> } } } }).__glct.match()
      return m.game.players[player]!.zones[zone]!.map((i) => ({ iid: i, num: m.game.cards[i]!.num ?? '', spec: m.game.cards[i]!.spec?.name ?? '' }))
    },
    { player, zone },
  )
  const hit = names.find((n) => n.spec === name || (n.num && CARD_NAMES[n.num]?.startsWith(name)))
  if (!hit) throw new Error(`${name} not in ${zone}`)
  return hit.iid
}

const CARD_NAMES: Record<string, string> = Object.fromEntries(
  (JSON.parse(readFileSync('public/data/cards.json', 'utf8')).cards as { num: string; name: string }[]).map((c) => [c.num, c.name]),
)
