// Where Sophia is on Home as she speaks of what it has, in the simulation (self-home.ts, self-home-does.ts).
import { hers, rest } from '../src/next/self/acts.ts'
import { looksAt, type Looks } from '../src/next/self/elsewhere.ts'
import { now } from '../src/next/self/store.ts'

export const HOME = '.vh-home .hb'
export const isHome = (): boolean => document.querySelector(HOME) !== null
/** She is by it, or by that line of it; and it comes first. */
export const at = (piece: Looks['piece'], item: string | null = null): void => looksAt({ piece, item, by: true })
/** She said it: it stays first, and she is back with whoever asked. */
export const stays = (piece: Looks['piece']): void => looksAt({ piece, item: null, by: false })
export const goesOn = (): void => (now().talks ? hers('listen', 'is listening') : rest())
