// Lands (Milestone 6, batch 8). Most lands need nothing beyond what is read from their text
// (mana, Enters tapped, surveil, fetching, Cycling); they are listed so they count as scripted.

import { makeMana, manaOf, tapAbility } from '../dsl'
import type { Ctx, Script } from '../types'
import { cardType, loot, pname, tok } from './common'

const sacSelf = (x: Ctx) => x.sacrifice(x.self)
const isBasic = (x: Ctx, i: string) => !!x.inst(i)?.basic || /\bBasic\b/.test(x.card(i)?.type ?? '')


export const landScripts: Script[] = [
  { num: '495', text: "({T}: Add {R} or {W}.)" }, // Alabasta
  { num: '496', text: "Enters tapped. {T}: Add {W}, {B}, or {G}. Cycling {3}." }, // All Blue
  { num: '497', text: "({T}: Add {G} or {W}.) Enters tapped. When this enters, surveil 1." }, // Amazon Lily
  { num: '499', text: "({T}: Add {U} or {R}.) Enters tapped. When this enters, surveil 1." }, // Baratie
  { num: '501', text: "{T}, Pay 1 life, Sacrifice this: Search your library for a Mountain or Forest card, put it onto the battlefield, then shuffle." }, // Drum Island
  { num: '502', text: "Enters tapped. {T}: Add {W}, {R}, or {G}. Cycling {3}." }, // East Blue
  { num: '504', text: "({T}: Add {W} or {B}.)" }, // Enies Lobby
  { num: '505', text: "({T}: Add {G} or {U}.)" }, // Fishman Island
  { num: '509', text: "({T}: Add {B} or {R}.)" }, // Hachinosu
  { num: '510', text: "({T}: Add {U} or {B}.) Enters tapped. When this enters, surveil 1." }, // Impel Down
  { num: '511', text: "{T}, Pay 1 life, Sacrifice this: Search your library for a Mountain or Plains card, put it onto the battlefield, then shuffle." }, // Jaya
  { num: '514', text: "{T}, Pay 1 life, Sacrifice this: Search your library for a Forest or Plains card, put it onto the battlefield, then shuffle." }, // Little Garden
  { num: '516', text: "{T}, Pay 1 life, Sacrifice this: Search your library for a Swamp or Forest card, put it onto the battlefield, then shuffle." }, // Long Ring Long Land
  { num: '518', text: "({T}: Add {R} or {W}.) Enters tapped. When this enters, surveil 1." }, // Marineford
  { num: '519', text: "({T}: Add {U} or {B}.)" }, // Mary Geoise
  { num: '521', text: "Enters tapped. {T}: Add {U}, {B}, or {R}. Cycling {3}." }, // North Blue
  { num: '522', text: "({T}: Add {W} or {U}.) Enters tapped. When this enters, surveil 1." }, // Ohara
  { num: '524', text: "({T}: Add {U} or {R}.)" }, // Punk Hazard
  { num: '525', text: "{T}, Pay 1 life, Sacrifice this: Search your library for a Plains or Island card, put it onto the battlefield, then shuffle." }, // Reverse Mountain
  { num: '526', text: "({T}: Add {R} or {G}.) Enters tapped. When this enters, surveil 1." }, // Rusukaina
  { num: '527', text: "{T}, Pay 1 life, Sacrifice this: Search your library for a Forest or Island card, put it onto the battlefield, then shuffle." }, // Sabaody Archipelago
  { num: '529', text: "({T}: Add {W} or {U}.)" }, // Skypiea Cloud Sea
  { num: '530', text: "Enters tapped. {T}: Add {U}, {R}, or {G}. Cycling {3}." }, // South Blue
  { num: '531', text: "{T}, Pay 1 life, Sacrifice this: Search your library for an Island or Mountain card, put it onto the battlefield, then shuffle." }, // The Calm Belt
  { num: '532', text: "{T}, Pay 1 life, Sacrifice this: Search your library for an Island or Swamp card, put it onto the battlefield, then shuffle." }, // The Red Line
  { num: '535', text: "({T}: Add {R} or {G}.)" }, // Wano Country
  { num: '538', text: "({T}: Add {G} or {U}.) Enters tapped. When this enters, surveil 1." }, // Weatheria
  { num: '539', text: "Enters tapped. {T}: Add {W}, {U}, or {R}. Cycling {3}." }, // West Blue
  { num: '540', text: "({T}: Add {G} or {W}.)" }, // Zou
  {
    num: '498', // Baltigo, Revolutionary Base
    text: "{T}: Add {C}. {T}: Add one mana of any color. Spend this mana only to cast legendary spells. {2}, {T}: Put a loyalty counter on target planeswalker you control. Activate only as a sorcery.",
    reminders: ['Spend the colored mana only to cast legendary spells'],
    abilities: [
      tapAbility('loyalty', 'Put a loyalty counter on a planeswalker you control', '{2}, {T} (sorcery speed)', (x) => {
        const t = x.target('Put a loyalty counter on target planeswalker you control', x.battlefield(x.me).filter((i) => cardType(x, i, 'Planeswalker')))
        if (t) x.counters(t, 'loyalty', 1)
      }),
    ],
  },
  {
    num: '503', // Egghead Laboratory
    text: "{T}: Add {U} for each artifact you control.",
    abilities: [
      tapAbility('mana', 'Tap: add {U} for each artifact you control', '{T}', (x) => {
        const n = x.battlefield(x.me).filter((i) => cardType(x, i, 'Artifact')).length
        if (n) x.addMana(x.me, manaOf('U', n))
        else x.log(`${pname(x, x.me)} tapped Egghead Laboratory: no artifacts, no mana`)
      }, { mana: 'Add {U} for each artifact you control' }),
    ],
  },
  { num: '507', text: "{T}: Add {C}{C}{C}. Spend this mana only on artifact spells.", reminders: ['Spend this mana only on artifact spells'] }, // Franky House
  {
    num: '508', // God Valley
    text: "{T}: Add {C}. {T}, Sacrifice God Valley: Destroy target land.",
    abilities: [
      tapAbility('destroy', 'Destroy target land', '{T}, Sacrifice', (x) => {
        const t = x.target('Destroy target land', x.battlefield().filter((i) => i !== x.self && x.is(i, 'Land')))
        if (t) x.destroy(t)
      }, { pay: sacSelf }),
    ],
  },
  {
    num: '512', // Karakuri Island
    text: "{T}: Add {C}. {1}, {T}: Create a 1/1 colorless Construct artifact creature token. Activate only as a sorcery.",
    abilities: [tapAbility('construct', 'Create a 1/1 Construct (sorcery speed)', '{1}, {T}', (x) => void x.token(x.me, tok('Construct', 'Artifact Creature — Construct', '1/1')))],
  },
  {
    num: '513', // Laugh Tale
    text: "{T}: Add {C}. {T}: Draw a card. Activate only if you have exactly seven cards in hand.",
    abilities: [tapAbility('draw', 'Draw a card (exactly seven cards in hand)', '{T}', (x) => x.draw(x.me, 1), { condition: (x) => x.zone(x.me, 'hand').length === 7 })],
  },
  {
    num: '517', // Lulusia's Crater
    text: "{T}: Add {C}. {T}, Sacrifice Lulusia's Crater: Destroy target nonbasic land.",
    abilities: [
      tapAbility('destroy', 'Destroy target nonbasic land', '{T}, Sacrifice', (x) => {
        const t = x.target('Destroy target nonbasic land', x.battlefield().filter((i) => i !== x.self && x.is(i, 'Land') && !isBasic(x, i)))
        if (t) x.destroy(t)
      }, { pay: sacSelf }),
    ],
  },
  {
    num: '520', // Mock Town
    text: "{T}: Add {C}. {1}, {T}: Draw a card, then discard a card.",
    abilities: [tapAbility('loot', 'Draw a card, then discard a card', '{1}, {T}', (x) => loot(x, 1, 1))],
  },
  {
    num: '534', // Treasure Tree Adam
    text: "{T}: Add {G} for each creature you control.",
    abilities: [
      tapAbility('mana', 'Tap: add {G} for each creature you control', '{T}', (x) => {
        const n = x.creatures(x.me).length
        if (n) x.addMana(x.me, manaOf('G', n))
        else x.log(`${pname(x, x.me)} tapped Treasure Tree Adam: no creatures, no mana`)
      }, { mana: 'Add {G} for each creature you control' }),
    ],
  },
  {
    num: '536', // Wano's Flower Capital
    text: "{T}: Add {C}{C}. Wano's Flower Capital deals 2 damage to you.",
    abilities: [
      tapAbility('mana', 'Tap: add {C}{C}; it deals 2 damage to you', '{T}', (x) => {
        x.addMana(x.me, ['C', 'C'])
        x.damage(`player:${x.me}`, 2)
      }, { mana: 'Add {C}{C}' }),
    ],
  },
  {
    num: '537', // Water 7
    text: "{T}: Add {C}. {T}: Add one mana of any color. Water 7 deals 1 damage to you.",
    abilities: [
      tapAbility('mana1', 'Tap: add one mana of any color; it deals 1 damage to you', '{T}', (x) => {
        makeMana(x, 'Add one mana of any color')
        x.damage(`player:${x.me}`, 1)
      }, { mana: 'Add one mana of any color' }),
    ],
  },
]

