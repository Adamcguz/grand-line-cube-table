// Cards left to the players, with the reason. They still work on the table by hand; their
// simple parts (Equip, mana, Cycling…) are read from their text.

export const MANUAL: { num: string; reason: string }[] = []

export const MANUAL_REASON: Map<string, string> = new Map(MANUAL.map((m) => [m.num, m.reason]))
