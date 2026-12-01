// The two Morgans cards, which prompted card scripts.

import { bothPlayers, entersSelf } from '../dsl'
import type { Script } from '../types'

export const morgansScripts: Script[] = [
  {
    num: '110', // Morgans, Big News
    text: "Flash, flying. When Morgans enters, look at target player's hand. You may choose a nonland card from it. If you do, that player puts it on the bottom of their library, then draws a card.",
    abilities: [
      {
        id: 'etb',
        kind: 'triggered',
        label: "Look at a player's hand",
        on: entersSelf,
        effect: (x) => {
          const t = x.target("Look at target player's hand", bothPlayers)
          if (!t) return
          const p = x.playerOf(t)
          const hand = x.zone(p, 'hand')
          x.log(`${x.state.players[x.me].name} looked at ${x.state.players[p].name}'s hand`)
          const [c] = x.choose(`You may choose a nonland card from ${x.state.players[p].name}'s hand`, hand.filter((i) => !x.is(i, 'Land')), {
            min: 0,
            max: 1,
            reveal: hand,
          })
          if (!c) return
          const n = x.name(c)
          x.move(c, 'library', { position: 'bottom' })
          x.log(`${n} went to the bottom of ${x.state.players[p].name}'s library`)
          x.draw(p, 1)
        },
      },
    ],
  },
  {
    num: '109', // Morgans' Exclusive Scoop
    text: "Reveal the top four cards of your library. An opponent separates them into two piles. Put one pile into your hand and the other into your graveyard.",
    abilities: [
      {
        id: 'spell',
        kind: 'spell',
        label: "Morgans' Exclusive Scoop",
        effect: (x) => {
          const top = x.zone(x.me, 'library').slice(0, 4)
          if (!top.length) return
          x.log(`${x.state.players[x.me].name} revealed ${top.map((i) => x.name(i)).join(', ')}`)
          const [a, b] = x.piles('Separate these cards into two piles (tap the cards for pile 1)', top, x.opp)
          const names = (l: string[]) => (l.length ? l.map((i) => x.name(i)).join(', ') : 'nothing')
          const pick = x.mode('Put which pile into your hand? (the other goes to your graveyard)', [`Pile 1: ${names(a)}`, `Pile 2: ${names(b)}`])
          const [toHand, toGrave] = pick === 0 ? [a, b] : [b, a]
          for (const i of toHand) x.move(i, 'hand')
          for (const i of toGrave) x.move(i, 'graveyard')
          x.log(`${x.state.players[x.me].name} took ${names(toHand)}; ${names(toGrave)} went to the graveyard`)
        },
      },
    ],
  },
]
