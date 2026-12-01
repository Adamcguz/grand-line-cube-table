// Every card script, by card number. Token scripts are keyed "token:<name>".

import type { CardInstance } from '../game'
import type { Script } from './types'
import { kurehaScripts } from './scripts/kureha'
import { thrillerScripts } from './scripts/thrillerBark'
import { morgansScripts } from './scripts/morgans'

export const ALL_SCRIPTS: Script[] = [...kurehaScripts, ...thrillerScripts, ...morgansScripts]

export const SCRIPTS: Map<string, Script> = new Map(ALL_SCRIPTS.map((s) => [s.num, s]))

export function scriptFor(c: CardInstance | undefined): Script | undefined {
  if (!c) return undefined
  if (c.num) return SCRIPTS.get(c.num)
  if (c.spec) return SCRIPTS.get(`token:${c.spec.name}`)
  return undefined
}
