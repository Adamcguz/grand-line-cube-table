// Every card script, by card number. Token scripts are keyed "token:<name>".

import type { CardInstance } from '../game'
import type { Script } from './types'
import { kurehaScripts } from './scripts/kureha'
import { thrillerScripts } from './scripts/thrillerBark'
import { morgansScripts } from './scripts/morgans'
import { whiteScripts } from './scripts/white'
import { blueScripts } from './scripts/blue'
import { blackScripts } from './scripts/black'
import { redScripts } from './scripts/red'
import { greenScripts } from './scripts/green'
import { multiScripts } from './scripts/multi'
import { artifactScripts } from './scripts/artifacts'
import { landScripts } from './scripts/lands'

export const ALL_SCRIPTS: Script[] = [...kurehaScripts, ...thrillerScripts, ...morgansScripts, ...whiteScripts, ...blueScripts, ...blackScripts, ...redScripts, ...greenScripts, ...multiScripts, ...artifactScripts, ...landScripts]

export const SCRIPTS: Map<string, Script> = new Map(ALL_SCRIPTS.map((s) => [s.num, s]))

/** Abilities cards give to other cards ("Dogs you control have…"), by id. */
export const GRANTED: Map<string, import('./types').Ability> = new Map(ALL_SCRIPTS.flatMap((s) => Object.entries(s.grants ?? {})))

export function scriptFor(c: CardInstance | undefined): Script | undefined {
  if (!c) return undefined
  if (c.num) return SCRIPTS.get(c.num)
  if (c.spec) return SCRIPTS.get(`token:${c.spec.name}`)
  return undefined
}
