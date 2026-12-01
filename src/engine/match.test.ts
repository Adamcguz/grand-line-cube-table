import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type Card, isLand, parseCardData } from './cards'
import { type Deck, deckFromParsed, deckReducer, parseDeckText } from './deck'
import { indexCards } from './draft'
import { type GameState, type P, checkIntegrity, instanceName, instanceType } from './game'
import { type Match, type MatchAction, createMatch, matchReducer, score, sideboardChanges } from './match'

const cards = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8'))).cards
const index = indexCards(cards)

function deck(file: string, owner: string): Deck {
  const p = parseDeckText(readFileSync(`e2e/fixtures/${file}.txt`, 'utf8'), cards)
  let d = deckFromParsed(p, { id: file, name: file, owner })
  d = deckReducer(d, { type: 'deck/lock' }, index)
  expect(d.locked).toBe(true)
  return d
}

const act = (m: Match, a: MatchAction) => matchReducer(m, a, index)
/** A simple default answer to whatever a card asks (first option, keep everything on top…). */
function defaultAnswer(ask: NonNullable<Match['game']['pending']>['ask']): unknown {
  switch (ask.kind) {
    case 'target':
      return ask.optional ? null : ask.options[0]
    case 'cards':
      return ask.options.slice(0, ask.min)
    case 'mode':
      return 0
    case 'yesNo':
      return false
    case 'number':
      return ask.min
    case 'divide':
      return [ask.amount, ...ask.targets.slice(1).map(() => 0)]
    case 'piles':
      return ask.options.slice(0, 1)
    case 'arrange':
      return { top: ask.options, bottom: [], graveyard: [], hand: [] }
  }
}

const go = (m: Match, a: MatchAction) => {
  let n = act(m, a)
  for (let i = 0; i < 50; i++) {
    if (n.stage === 'game' && n.game.screen === 'pass') n = act(n, { type: 'game/ready' })
    else if (n.stage === 'game' && n.game.pending) n = act(n, { type: 'game/answer', value: defaultAnswer(n.game.pending.ask) })
    else break
  }
  return n
}

function setup(bestOf: 1 | 3 = 3): Match {
  return createMatch({ id: 'm', seed: 11, decks: [deck('kureha', 'Adam'), deck('thriller-bark', 'Claude')], bestOf, freeMulligan: false }, index)
}

function toPlaying(m: Match, play = true): Match {
  m = go(m, { type: 'game/ready' })
  m = go(m, { type: 'game/choosePlayDraw', play })
  m = go(m, { type: 'game/keep', bottom: [] })
  m = go(m, { type: 'game/keep', bottom: [] })
  expect(m.game.stage).toBe('playing')
  return m
}

const cardOf = (g: GameState, iid: string): Card | undefined => (g.cards[iid]?.num ? index[g.cards[iid]!.num!] : undefined)

/**
 * A simple but complete game, played only with reducer actions the UI exposes:
 * each turn the active player plays a land and casts what they can afford (via the stack),
 * attacks with everything untapped, and the defender takes the damage by hand.
 */
function playOut(m: Match, maxTurns = 40): Match {
  for (let t = 0; t < maxTurns && m.stage === 'game'; t++) {
    const g = m.game
    const me = g.active
    const foe = (1 - me) as P
    m = go(m, { type: 'game/setPhase', phase: 'draw' })
    m = go(m, { type: 'game/setPhase', phase: 'main1' })
    // Land drop.
    const land = m.game.players[me].zones.hand.find((i) => {
      const c = m.game.cards[i]!
      return c.basic || isLand({ type: instanceType(c, index) })
    })
    if (land) m = go(m, { type: 'game/move', iid: land, to: 'battlefield' })
    // Cast spells with mana value ≤ untapped lands.
    let mana = m.game.players[me].zones.battlefield.filter((i) => m.game.cards[i]!.row === 'lands' && !m.game.cards[i]!.tapped).length
    for (const iid of [...m.game.players[me].zones.hand]) {
      const c = cardOf(m.game, iid)
      if (!c || isLand(c) || c.manaValue > mana) continue
      mana -= c.manaValue
      m = go(m, { type: 'game/move', iid, to: 'stack' })
      m = go(m, { type: 'game/askResponse' })
      m = go(m, { type: 'game/responseDone' })
      m = go(m, { type: 'game/resolve', iid })
    }
    // Attack with creatures that were already there.
    m = go(m, { type: 'game/setPhase', phase: 'combat' })
    let dmg = 0
    for (const iid of g.players[me].zones.battlefield) {
      const c = m.game.cards[iid]
      const card = c && cardOf(m.game, iid)
      if (!c || c.tapped || c.zone !== 'battlefield' || !card || !/Creature/.test(card.type)) continue
      m = go(m, { type: 'game/attack', iid, target: 'player' })
      dmg += Number(card.pt.split('/')[0]) || 0
    }
    if (dmg) m = go(m, { type: 'game/life', player: foe, delta: -dmg })
    if (m.game.players[foe].life <= 0) {
      m = go(m, { type: 'game/declareWinner', player: me })
      break
    }
    m = go(m, { type: 'game/endTurn' })
    expect(checkIntegrity(m.game)).toEqual([])
  }
  return m
}

describe('a match', () => {
  it('replays a Kureha vs Thriller Bark game to a winner, then sideboards and starts game 2', () => {
    let m = setup()
    expect(m.game.players[0].name).toBe('Adam')
    expect(m.game.players[0].zones.companion).toHaveLength(1)
    m = toPlaying(m)
    m = playOut(m)
    expect(m.stage).toBe('sideboarding')
    const [a, b] = score(m)
    expect(a + b).toBe(1)
    const winner = m.games[0]!.winner as P
    expect(m.game.log.at(-1)!.text).toBe(`${m.players[winner]!.name} wins the game`)

    // Sideboarding: each player behind a gate; actions before the gate are refused.
    const swapOut = m.players[0]!.current.main[0]!
    expect(act(m, { type: 'match/sideboard', player: 0, action: { type: 'deck/move', num: swapOut, to: 'side' } })).toBe(m)
    m = act(m, { type: 'match/sideboardReady' })
    m = act(m, { type: 'match/sideboard', player: 0, action: { type: 'deck/move', num: swapOut, to: 'side' } })
    m = act(m, { type: 'match/sideboard', player: 0, action: { type: 'deck/setBasic', color: 'W', count: 7 } })
    expect(sideboardChanges(m.players[0]!, index)).toEqual([`− ${index[swapOut]!.name}`, '+ 1 Plains'])
    m = act(m, { type: 'match/sideboardDone', player: 0 })
    expect(m.sideboarder).toBe(1)
    m = act(m, { type: 'match/sideboardReady' })
    m = act(m, { type: 'match/sideboardDone', player: 1 })

    // Game 2: the loser chooses, and the new deck is used.
    expect(m.stage).toBe('game')
    expect(m.game.chooser).toBe(1 - winner)
    const all = Object.values(m.game.cards).filter((c) => c.owner === 0)
    expect(all.some((c) => c.num === swapOut && c.zone === 'library')).toBe(false)
    expect(all.filter((c) => c.basic === 'W')).toHaveLength(7)
    expect(all.map((c) => instanceName(c, index))).toContain(index[swapOut]!.name) // in the sideboard
  })

  it('best of three ends at two wins; best of one at one', () => {
    let m = setup(1)
    m = toPlaying(m)
    m = go(m, { type: 'game/concede', player: 0 })
    expect(m.stage).toBe('done')
    expect(score(m)).toEqual([0, 1])

    let m3 = setup(3)
    for (let g = 0; g < 2; g++) {
      m3 = toPlaying(m3)
      m3 = go(m3, { type: 'game/concede', player: 1 })
      if (m3.stage === 'sideboarding') {
        m3 = act(m3, { type: 'match/sideboardReady' })
        m3 = act(m3, { type: 'match/sideboardDone', player: 0 })
        m3 = act(m3, { type: 'match/sideboardReady' })
        m3 = act(m3, { type: 'match/sideboardDone', player: 1 })
      }
    }
    expect(m3.stage).toBe('done')
    expect(score(m3)).toEqual([2, 0])
  })

  it('practice: one player, no pass screens, no opponent', () => {
    let m = createMatch({ id: 'p', seed: 3, decks: [deck('kureha', 'Adam')], bestOf: 3, freeMulligan: false }, index)
    expect(m.practice).toBe(true)
    expect(m.game.screen).toBe('table')
    m = act(m, { type: 'game/choosePlayDraw', play: true })
    m = act(m, { type: 'game/keep', bottom: [] })
    expect(m.game.stage).toBe('playing')
    expect(m.game.screen).toBe('table')
    m = act(m, { type: 'game/endTurn' })
    expect(m.game.active).toBe(0)
    expect(m.game.screen).toBe('table')
    expect(m.game.players[1].zones.library).toHaveLength(0)
  })
})
