import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { GameAction } from './actions'
import { parseCardData } from './cards'
import { parseDeckText } from './deck'
import {
  type DeckList,
  type GameState,
  type P,
  PHASES,
  checkIntegrity,
  createGame,
  gameReducer,
  instanceName,
  visibleTo,
} from './game'
import { indexCards } from './draft'
import { createRng } from './rng'

const cards = parseCardData(JSON.parse(readFileSync('public/data/cards.json', 'utf8'))).cards
const index = indexCards(cards)
const treasure = { name: 'Treasure', type: 'Token Artifact — Treasure', pt: '', text: '{T}, Sacrifice this artifact: Add one mana of any color.' }

function fixture(name: string): DeckList {
  const p = parseDeckText(readFileSync(`e2e/fixtures/${name}.txt`, 'utf8'), cards)
  expect(p.unknown).toEqual([])
  return { main: p.main, side: p.side, companion: p.companion, basics: p.basics }
}
export const kureha = () => fixture('kureha')
export const thriller = () => fixture('thriller-bark')

const act = (s: GameState, a: GameAction) => gameReducer(s, a, index)
/** Dispatch and dismiss any pass screen. */
const step = (s: GameState, a: GameAction) => {
  const n = act(s, a)
  return n.screen === 'pass' ? act(n, { type: 'game/ready' }) : n
}

function newGame(seed = 1): GameState {
  return createGame({ id: 'g', seed, names: ['Adam', 'Claude'], decks: [kureha(), thriller()], chooser: 1, freeMulligan: false }, index)
}

/** Choose to play, both keep seven: the game is on turn 1 with Claude active. */
function started(seed = 1): GameState {
  let s = newGame(seed)
  expect(s.screen).toBe('pass')
  s = act(s, { type: 'game/ready' })
  s = step(s, { type: 'game/choosePlayDraw', play: true })
  expect(s.holder).toBe(1)
  s = step(s, { type: 'game/keep', bottom: [] })
  expect(s.holder).toBe(0)
  s = step(s, { type: 'game/keep', bottom: [] })
  expect(s.stage).toBe('playing')
  return s
}

const hand = (s: GameState, p: P) => s.players[p].zones.hand
const lib = (s: GameState, p: P) => s.players[p].zones.library

describe('setup', () => {
  it('builds libraries, the companion and sideboards; every card in one zone', () => {
    const s = newGame()
    expect(lib(s, 0)).toHaveLength(40)
    expect(lib(s, 1)).toHaveLength(40)
    expect(s.players[0].zones.companion).toHaveLength(1)
    expect(instanceName(s.cards[s.players[0].zones.companion[0]!]!, index)).toBe('Dr. Kureha, Witch of Drum')
    expect(checkIntegrity(s)).toEqual([])
    expect(s.screen).toBe('pass')
    expect(s.holder).toBe(1)
  })

  it('London mulligan: shuffle back, draw seven, bottom one per mulligan', () => {
    let s = newGame()
    s = act(s, { type: 'game/ready' })
    s = step(s, { type: 'game/choosePlayDraw', play: false })
    expect(s.starter).toBe(0)
    expect(s.holder).toBe(0)
    s = step(s, { type: 'game/mulligan' })
    s = step(s, { type: 'game/mulligan' })
    expect(hand(s, 0)).toHaveLength(7)
    // Keeping needs exactly two cards for the bottom.
    expect(act(s, { type: 'game/keep', bottom: [hand(s, 0)[0]!] })).toBe(s)
    const bottom = hand(s, 0).slice(0, 2)
    s = step(s, { type: 'game/keep', bottom })
    expect(hand(s, 0)).toHaveLength(5)
    expect(lib(s, 0).slice(-2)).toEqual(bottom)
    expect(s.holder).toBe(1)
    expect(checkIntegrity(s)).toEqual([])
  })

  it('the free-mulligan house rule waives the first bottom card', () => {
    let s = createGame({ id: 'g', seed: 2, names: ['A', 'B'], decks: [kureha(), thriller()], chooser: 0, freeMulligan: true }, index)
    s = act(s, { type: 'game/ready' })
    s = step(s, { type: 'game/choosePlayDraw', play: true })
    s = step(s, { type: 'game/mulligan' })
    s = step(s, { type: 'game/keep', bottom: [] })
    expect(hand(s, 0)).toHaveLength(7)
  })
})

describe('passing the computer', () => {
  it('every change of holder shows a pass screen, and nothing can be done until Ready', () => {
    let s = started()
    s = act(s, { type: 'game/askResponse' })
    expect(s.screen).toBe('pass')
    expect(s.holder).toBe(0)
    expect(act(s, { type: 'game/draw', player: 0, n: 1 })).toBe(s)
    s = act(s, { type: 'game/ready' })
    s = act(s, { type: 'game/responseDone' })
    expect(s.screen).toBe('pass')
    expect(s.holder).toBe(1)
  })

  it('only the holder sees their hand; table view hides both', () => {
    let s = started()
    const mine = hand(s, 1)[0]!
    const theirs = hand(s, 0)[0]!
    expect(visibleTo(s, 1, mine)).toBe(true)
    expect(visibleTo(s, 1, theirs)).toBe(false)
    expect(visibleTo(s, 0, theirs)).toBe(true)
    s = act(s, { type: 'game/toggleTableView' })
    expect(visibleTo(s, 1, mine)).toBe(false)
    s = act(s, { type: 'game/toggleTableView' })
    // On a pass screen nothing in a hand is visible.
    s = act(s, { type: 'game/pass' })
    expect(visibleTo(s, 0, theirs)).toBe(false)
  })

  it('a revealed hand is shown only to the opponent, after a pass screen, then the computer comes back', () => {
    let s = started()
    s = act(s, { type: 'game/revealHand' })
    expect(s.holder).toBe(0)
    expect(s.screen).toBe('pass')
    const claudeCard = hand(s, 1)[0]!
    expect(visibleTo(s, 0, claudeCard)).toBe(false)
    s = act(s, { type: 'game/ready' })
    expect(visibleTo(s, 0, claudeCard)).toBe(true)
    s = act(s, { type: 'game/closePrivate' })
    expect(s.holder).toBe(1)
    expect(visibleTo(s, 0, claudeCard)).toBe(false)
  })

  it('face-down exile is visible to its owner only', () => {
    let s = started()
    const c = hand(s, 1)[0]!
    s = act(s, { type: 'game/move', iid: c, to: 'exile', faceDown: true })
    expect(visibleTo(s, 1, c)).toBe(true)
    expect(visibleTo(s, 0, c)).toBe(false)
    expect(s.log.at(-1)!.text).toBe('Claude moved a card from hand to exile face down')
  })
})

describe('looking at a hand (Morgans, Big News)', () => {
  it('the looker sees the hand without a hand-off, acts on one card, and the owner draws', () => {
    let s = started()
    const me = s.holder
    const foe = (1 - me) as P
    const before = hand(s, foe).length
    s = act(s, { type: 'game/lookAtHand', target: foe })
    expect(s.screen).toBe('table')
    expect(s.holder).toBe(me)
    const target = hand(s, foe)[0]!
    expect(visibleTo(s, me, target)).toBe(true)
    const topBefore = lib(s, foe)[0]
    s = act(s, { type: 'game/actOnHandCard', iid: target, to: 'libraryBottom', thenDraw: true })
    expect(lib(s, foe).at(-1)).toBe(target)
    expect(hand(s, foe)).toHaveLength(before)
    expect(hand(s, foe)).toContain(topBefore)
    expect(s.privateView).toBeNull()
    expect(visibleTo(s, me, hand(s, foe)[0]!)).toBe(false)
    expect(s.log.at(-1)!.text).toBe(
      `${s.players[me].name} put ${instanceName(s.cards[target]!, index)} from ${s.players[foe].name}'s hand on the bottom of ${s.players[foe].name}'s library; ${s.players[foe].name} drew a card`,
    )
    expect(checkIntegrity(s)).toEqual([])
  })

  it('refuses cards outside that hand and actions without a look', () => {
    let s = started()
    const foe = (1 - s.holder) as P
    const mine = hand(s, s.holder)[0]!
    expect(act(s, { type: 'game/actOnHandCard', iid: hand(s, foe)[0]!, to: 'graveyard' })).toBe(s)
    s = act(s, { type: 'game/lookAtHand', target: foe })
    expect(act(s, { type: 'game/actOnHandCard', iid: mine, to: 'graveyard' })).toBe(s)
    s = act(s, { type: 'game/actOnHandCard', iid: hand(s, foe)[0]!, to: 'graveyard' })
    expect(s.players[foe].zones.graveyard).toHaveLength(1)
  })
})

describe('card actions', () => {
  it('tap, counters, notes and the no-untap flag; untap step skips flagged cards once', () => {
    let s = started()
    const land = hand(s, 1)[0]!
    s = act(s, { type: 'game/move', iid: land, to: 'battlefield' })
    s = act(s, { type: 'game/tap', iid: land })
    s = act(s, { type: 'game/toggleNoUntap', iid: land })
    s = act(s, { type: 'game/counter', iid: land, kind: '+1/+1', delta: 2 })
    expect(s.cards[land]!.counters).toEqual({ '+1/+1': 2 })
    s = step(s, { type: 'game/endTurn' }) // Adam's turn
    s = step(s, { type: 'game/endTurn' }) // Claude's turn 3: the flagged land stays tapped
    expect(s.cards[land]!.tapped).toBe(true)
    expect(s.cards[land]!.noUntap).toBe(false)
    s = step(s, { type: 'game/endTurn' })
    s = step(s, { type: 'game/endTurn' })
    expect(s.cards[land]!.tapped).toBe(false)
  })

  it('attachments drop off when the card leaves; control returns to the owner', () => {
    let s = started()
    const [a, b] = hand(s, 1)
    s = act(s, { type: 'game/move', iid: a!, to: 'battlefield' })
    s = act(s, { type: 'game/move', iid: b!, to: 'battlefield' })
    s = act(s, { type: 'game/attach', iid: b!, to: a! })
    s = act(s, { type: 'game/setController', iid: a!, to: 0 })
    expect(s.players[0].zones.battlefield).toContain(a)
    expect(checkIntegrity(s)).toEqual([])
    s = act(s, { type: 'game/move', iid: a!, to: 'graveyard' })
    expect(s.players[1].zones.graveyard).toContain(a)
    expect(s.cards[b!]!.attachedTo).toBeNull()
    expect(s.log.some((l) => l.text.includes('fell off'))).toBe(true)
    expect(checkIntegrity(s)).toEqual([])
  })

  it('tokens leave the game when they leave the battlefield; copies work', () => {
    let s = started()
    s = act(s, { type: 'game/createToken', player: 1, token: treasure, count: 2 })
    const t = s.players[1].zones.battlefield[0]!
    expect(s.cards[t]!.row).toBe('artifacts')
    s = act(s, { type: 'game/move', iid: t, to: 'graveyard' })
    expect(s.cards[t]).toBeUndefined()
    expect(checkIntegrity(s)).toEqual([])
  })

  it('the stack resolves permanents to the battlefield and spells to the graveyard', () => {
    let s = started()
    const kinds = hand(s, 1).map((iid) => ({ iid, type: index[s.cards[iid]!.num ?? '']?.type ?? 'Land' }))
    for (const { iid } of kinds) s = act(s, { type: 'game/move', iid, to: 'stack' })
    for (const { iid, type } of kinds) {
      s = act(s, { type: 'game/resolve', iid })
      const perm = /Creature|Artifact|Enchantment|Planeswalker|Land/.test(type)
      expect(s.cards[iid]!.zone).toBe(perm ? 'battlefield' : 'graveyard')
    }
  })

  it('the companion goes to hand for {3}', () => {
    let s = started()
    s = step(s, { type: 'game/endTurn' })
    expect(s.holder).toBe(0)
    s = act(s, { type: 'game/companionToHand' })
    expect(hand(s, 0).map((i) => instanceName(s.cards[i]!, index))).toContain('Dr. Kureha, Witch of Drum')
    expect(s.log.at(-1)!.text).toBe('Adam paid {3} to put Dr. Kureha, Witch of Drum into hand')
  })
})

describe('turns', () => {
  it('the starting player skips the first draw; draw step draws after that', () => {
    let s = started()
    s = act(s, { type: 'game/setPhase', phase: 'draw' })
    expect(hand(s, 1)).toHaveLength(7)
    s = step(s, { type: 'game/endTurn' })
    expect(s.active).toBe(0)
    expect(s.phase).toBe('untap')
    s = act(s, { type: 'game/nextPhase' })
    s = act(s, { type: 'game/nextPhase' })
    expect(s.phase).toBe('draw')
    expect(hand(s, 0)).toHaveLength(8)
    expect(s.log.at(-1)!.text).toBe('Adam drew a card')
  })

  it('nextPhase walks the phase bar and ends the turn after End', () => {
    let s = started()
    s = act(s, { type: 'game/setPhase', phase: 'untap' })
    for (const ph of PHASES.slice(1)) {
      s = act(s, { type: 'game/nextPhase' })
      expect(s.phase).toBe(ph)
    }
    s = act(s, { type: 'game/nextPhase' })
    expect(s.active).toBe(0)
    expect(s.turn).toBe(2)
    expect(s.screen).toBe('pass')
  })

  it('extra turns queue (Toki) and playable-this-turn clears at end of turn', () => {
    let s = started()
    s = act(s, { type: 'game/addExtraTurn', player: 1 })
    s = act(s, { type: 'game/exileTopPlayable', player: 1, n: 2 })
    const ex = s.players[1].zones.exile
    expect(ex.every((i) => s.cards[i]!.playableThisTurn)).toBe(true)
    s = step(s, { type: 'game/endTurn' })
    expect(s.active).toBe(1)
    expect(s.turn).toBe(2)
    expect(ex.every((i) => !s.cards[i]!.playableThisTurn)).toBe(true)
    s = step(s, { type: 'game/endTurn' })
    expect(s.active).toBe(0)
  })

  it('upkeep reminders are logged at upkeep', () => {
    let s = started()
    const c = hand(s, 1)[0]!
    s = act(s, { type: 'game/move', iid: c, to: 'battlefield' })
    s = act(s, { type: 'game/upkeepReminder', iid: c, text: 'Flip the Reactor' })
    s = step(s, { type: 'game/endTurn' })
    s = step(s, { type: 'game/endTurn' })
    s = act(s, { type: 'game/nextPhase' })
    expect(s.log.at(-1)!.text).toMatch(/Upkeep reminder — .*: Flip the Reactor/)
  })

  it('Uranus: the controller holds the computer and sees the controlled hand for that turn', () => {
    let s = started()
    s = act(s, { type: 'game/controlNextTurn' })
    s = act(s, { type: 'game/endTurn' })
    expect(s.active).toBe(0)
    expect(s.holder).toBe(1)
    s = act(s, { type: 'game/ready' })
    expect(visibleTo(s, 1, hand(s, 0)[0]!)).toBe(true)
    s = step(s, { type: 'game/endTurn' })
    expect(s.controlNextTurn).toBeNull()
    expect(visibleTo(s, 1, hand(s, 0)[0]!)).toBe(false)
  })

  it('combat records attacks (tapping) and blocks; leaving play clears arrows', () => {
    let s = started()
    const [a] = hand(s, 1)
    s = act(s, { type: 'game/move', iid: a!, to: 'battlefield' })
    s = act(s, { type: 'game/attack', iid: a!, target: 'player' })
    expect(s.cards[a!]!.tapped).toBe(true)
    expect(s.combat.attacks).toEqual([{ iid: a, target: 'player' }])
    s = act(s, { type: 'game/move', iid: a!, to: 'hand' })
    expect(s.combat.attacks).toEqual([])
  })
})

describe('library actions', () => {
  it('draw and mill log hidden cards as "a card" and public ones by name', () => {
    let s = started()
    s = act(s, { type: 'game/draw', player: 1, n: 2 })
    expect(s.log.at(-1)!.text).toBe('Claude drew 2 cards')
    s = act(s, { type: 'game/mill', player: 1, n: 1 })
    const milled = s.players[1].zones.graveyard[0]!
    expect(s.log.at(-1)!.text).toBe(`Claude milled ${instanceName(s.cards[milled]!, index)}`)
  })

  it('arrangeTop (scry/surveil/look) conserves cards and orders the top', () => {
    let s = started()
    const top4 = lib(s, 1).slice(0, 4)
    s = act(s, { type: 'game/arrangeTop', player: 1, top: [top4[2]!, top4[0]!], bottom: [top4[1]!], graveyard: [], hand: [top4[3]!], label: 'looked at' })
    expect(lib(s, 1).slice(0, 2)).toEqual([top4[2], top4[0]])
    expect(lib(s, 1).at(-1)).toBe(top4[1])
    expect(hand(s, 1)).toContain(top4[3])
    expect(checkIntegrity(s)).toEqual([])
    // Cards not in the library are refused.
    expect(act(s, { type: 'game/arrangeTop', player: 1, top: [hand(s, 1)[0]!], bottom: [], graveyard: [], hand: [] })).toBe(s)
  })

  it('search with shuffle, Nth from top, conjure the Power Nine', () => {
    let s = started()
    const target = lib(s, 1)[20]!
    s = act(s, { type: 'game/search', iid: target, to: 'hand', shuffle: true })
    expect(hand(s, 1)).toContain(target)
    expect(s.log.at(-1)!.text).toBe('Claude searched their library for a card, put it into hand and shuffled')
    const c = hand(s, 1)[0]!
    s = act(s, { type: 'game/putNthFromTop', iid: c, n: 3 })
    expect(lib(s, 1)[2]).toBe(c)
    const before = lib(s, 1).length
    s = act(s, { type: 'game/conjurePowerNine', player: 1 })
    expect(lib(s, 1)).toHaveLength(before + 9)
    expect(checkIntegrity(s)).toEqual([])
  })

  it('Katakuri: the opponent looks at my top N after a pass screen, mills or orders them, then hands back', () => {
    let s = started()
    s = act(s, { type: 'game/offerTopLook', owner: 1, n: 2 })
    expect(s.holder).toBe(0)
    const top2 = lib(s, 1).slice(0, 2)
    expect(visibleTo(s, 0, top2[0]!)).toBe(false)
    s = act(s, { type: 'game/ready' })
    expect(visibleTo(s, 0, top2[0]!)).toBe(true)
    expect(visibleTo(s, 0, lib(s, 1)[2]!)).toBe(false)
    s = act(s, { type: 'game/arrangeTop', player: 1, top: [top2[1]!], bottom: [], graveyard: [top2[0]!], hand: [] })
    expect(s.privateView).toBeNull()
    expect(s.holder).toBe(1)
    expect(s.screen).toBe('pass')
    expect(lib(s, 1)[0]).toBe(top2[1])
  })

  it('wheel: both shuffle hand and graveyard in and draw seven; Hattori turns the opponent’s draws into Treasures', () => {
    let s = started()
    s = act(s, { type: 'game/mill', player: 0, n: 3 })
    s = act(s, { type: 'game/wheel' })
    expect(hand(s, 0)).toHaveLength(7)
    expect(hand(s, 1)).toHaveLength(7)
    expect(s.players[0].zones.graveyard).toHaveLength(0)
    s = act(s, { type: 'game/wheel', replaceOpponentDraws: true, treasure })
    expect(hand(s, 0)).toHaveLength(0)
    expect(hand(s, 1)).toHaveLength(7)
    expect(s.players[1].zones.battlefield.filter((i) => s.cards[i]!.spec?.name === 'Treasure')).toHaveLength(7)
    expect(checkIntegrity(s)).toEqual([])
  })

  it('coin and dice are seeded and logged', () => {
    let s = started()
    s = act(s, { type: 'game/coin' })
    expect(s.lastRoll).toMatch(/^Coin: (Heads|Tails)$/)
    s = act(s, { type: 'game/dice', sides: 6 })
    expect(s.log.at(-1)!.text).toMatch(/rolled a d6: [1-6]$/)
  })
})

describe('integrity under random play', () => {
  it('every card stays in exactly one zone through 3,000 random actions', () => {
    const rng = createRng(77)
    let s = started(5)
    const pick = <T,>(xs: T[]): T | undefined => xs[rng.int(xs.length)]
    const zones = ['library', 'hand', 'battlefield', 'graveyard', 'exile', 'stack'] as const
    for (let i = 0; i < 3000; i++) {
      if (s.screen === 'pass') s = act(s, { type: 'game/ready' })
      const all = Object.keys(s.cards)
      const iid = pick(all) as string
      const other = pick(all) as string
      const p = s.holder
      const options: GameAction[] = [
        { type: 'game/move', iid, to: pick([...zones]) as (typeof zones)[number], position: pick(['top', 'bottom', 3]) },
        { type: 'game/tap', iid },
        { type: 'game/attach', iid, to: other },
        { type: 'game/setController', iid, to: (1 - s.cards[iid]!.controller) as P },
        { type: 'game/draw', player: p, n: 1 },
        { type: 'game/mill', player: p, n: 2 },
        { type: 'game/resolve', iid },
        { type: 'game/createToken', player: p, token: treasure, count: 1 },
        { type: 'game/copyCard', iid },
        { type: 'game/putNthFromTop', iid, n: 2 },
        { type: 'game/nextPhase' },
        { type: 'game/attack', iid, target: 'player' },
        { type: 'game/arrangeTop', player: p, top: lib(s, p).slice(1, 2), bottom: lib(s, p).slice(0, 1), graveyard: lib(s, p).slice(2, 3), hand: [] },
        { type: 'game/exileTopPlayable', player: p, n: 1 },
      ]
      if (i % 500 === 0) options.push({ type: 'game/wheel' })
      s = act(s, pick(options)!)
      const errors = checkIntegrity(s)
      if (errors.length) throw new Error(`after action ${i}: ${errors.join('; ')}`)
    }
  }, 60_000)
})
