// The first piece of Home's board before what waits is known (docs/plans/one-moment.md), pure: what is being read right now, what
// was found already, what is late and what can be done meanwhile. Only what is so: no share of it is said to be done. New words,
// to be approved.
import { refusedNotice } from './home-view.ts'
import type { ReadState } from './needs-read.ts'

export interface Says {
  /** What is known already. */
  where: string | null
  words: string
  more: string | null
  act: { does: 'again' | 'signin'; words: string } | null
}

/** What the way in ends with (next/way-in/words.ts): for this long it is all there is to say. */
export const OPENS: Says = { where: null, words: 'Opening your Home', more: null, act: null }
export const SAID_ONCE = 1800

const AGAIN = { does: 'again', words: 'Try again' } as const

export const foundWords = (projects: number): string =>
  projects === 1 ? '1 project found' : `${String(projects)} projects found`

const LATE = 'It’s taking longer than usual.'
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

/** What didn't load, and that the rest is there. */
const failed = (where: string | null, listed: boolean): Says => ({
  where,
  words: listed ? 'Couldn’t read what waits on you' : 'Couldn’t read your projects',
  more: listed
    ? 'Your projects are here all the same. We try again every few seconds.'
    : 'We try again every few seconds.',
  act: AGAIN,
})

/** What is being read, and what can be done once it is late. */
function reading(where: string | null, listed: boolean, late: boolean): Says {
  const reads = listed ? 'checking what waits on you' : 'finding your projects'
  if (!late) return { where, words: capital(reads), more: null, act: null }
  const meanwhile = where === null ? 'You can keep waiting or try again.' : 'Meanwhile, you can open your projects.'
  return { where, words: `Still ${reads}`, more: `${LATE} ${meanwhile}`, act: AGAIN }
}

/** `found`: how many projects the person has, once they are read; null until then. */
export function openingSays(state: Exclude<ReadState, { kind: 'ready' }>, found: number | null, online: boolean): Says {
  const where = found !== null && found > 0 ? foundWords(found) : null
  if (state.kind === 'refused') {
    const { title, body, actionLabel } = refusedNotice(state.status)
    return { where: null, words: title, more: body, act: { does: 'signin', words: actionLabel ?? 'Sign in again' } }
  }
  const more = 'Connect to the internet and your Home opens by itself.'
  if (!online) return { where, words: 'You’re offline', more, act: AGAIN }
  if (state.kind === 'failed' || state.kind === 'stopped') return failed(where, found !== null)
  return reading(where, found !== null, state.kind === 'slow')
}

export const offlineWords = (at: string): string =>
  `You’re offline. This is what was here at ${at}; it updates by itself once you’re back.`
