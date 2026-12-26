// What goes on with the talk that is served, as the person's own space says it by her name (features/personal/face/told.ts): the words are
// there, and here is what each way on is called and does, and the clock that makes a wait long.
import { useEffect, useMemo, useRef, useState } from 'react'
import { MINUTE, useNow } from '../../app/use-now.ts'
import type { SelfSpaceProps } from '../../features/personal/face/self-props.ts'
import { askToBeTold, stopBeingTold, useTells } from '../../features/personal/face/tells.ts'
import { told, type Told, type Way } from '../../features/personal/face/told.ts'
import { nowOf } from '../../features/personal/face/now.ts'
import { useOnline } from '../../features/personal/online.ts'
import { directorNow } from './director.ts'
import type { Act, HerIs, Mode } from './store.ts'

const SAID = 2600
/** What was copied, or wasn't, said on the button for a moment. */
function useCopied(copy: () => Promise<void>): Act {
  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => {
    if (!said) return undefined
    const done = setTimeout(() => setSaid(null), SAID)
    return () => clearTimeout(done)
  }, [said])
  const run = () => {
    copy().then(
      () => setSaid('Copied'),
      () => setSaid('Couldn’t copy: select them in the field'),
    )
  }
  return { label: said ?? 'Copy my words', run }
}

function useWays(props: SelfSpaceProps, reads: () => void): Readonly<Record<Way, Act>> {
  const { waits, onSend, onStop } = props
  const copy = useCopied(props.onCopy)
  return {
    copy,
    send: { label: 'Send it again', run: onSend },
    stop: { label: 'Stop waiting', run: onStop, quiet: true },
    open: { label: 'Try again', run: reads },
    check: { label: 'Check again', run: reads },
    ask: { label: 'Try now', run: waits.ask },
    tell: { label: 'Tell me when she answers', run: () => void askToBeTold(), quiet: true },
    untell: { label: 'Don’t tell me', run: stopBeingTold, quiet: true },
    reload: { label: 'Sign in again', run: () => window.location.reload(), quiet: true },
  }
}

const AGAIN = 10_000
const SOON = 5000
/** Tried again by itself, so often, for as long as it isn't reached. */
function useTries(on: boolean, run: () => void, every: number) {
  const latest = useRef(run)
  latest.current = run
  useEffect(() => {
    if (!on) return undefined
    const tries = setInterval(() => latest.current(), every)
    return () => clearInterval(tries)
  }, [on, every])
}
/**
 * How the talk itself is read, and since when. One that failed is tried again by itself, and goes on being said to have failed until it
 * is read: only a press is seen to try.
 */
function useReading({ state, retry }: SelfSpaceProps['read']) {
  const since = useRef(Date.now())
  const failed = useRef(false)
  if (state === 'failed') failed.current = true
  if (state === 'ready') failed.current = false
  const is = failed.current && state === 'loading' ? 'failed' : state === 'idle' ? 'ready' : state
  useTries(is === 'failed', retry, AGAIN)
  const press = () => {
    failed.current = false
    since.current = Date.now()
    retry()
  }
  return { is, since: since.current, press }
}

const MODE: Readonly<Record<Told['is'], Mode>> = {
  rest: 'rest',
  listen: 'listen',
  think: 'think',
  stuck: 'stuck',
  offline: 'offline',
}
interface Been {
  /** Something was said already, or done. */
  begun: boolean
  /** She answered since one turned back. */
  answered: boolean
}
/** With a voice to talk with, how that begins; and, read back, that she answered below. */
function wordsOf({ words, is }: Told, { begun, answered }: Been): string {
  if (is !== 'rest') return words
  if (answered) return 'has answered'
  if (words !== 'is here' || !directorNow()) return words
  return begun ? 'is here, not listening' : 'is here. She listens once you press Talk'
}

const SECOND = 1000
/** Null where what is under her name says it. */
export function useTold(props: SelfSpaceProps, been: Been): HerIs | null {
  const { rows, sending, unsent, listening, can, waits } = props
  const reading = useReading(props.read)
  useTries(waits.unreached, waits.ask, SOON)
  const [online, tells, ways] = [useOnline(), useTells(), useWays(props, reading.press)]
  const now = useMemo(() => nowOf(rows), [rows])
  // The clock goes only while something is waited for.
  const waiting = sending !== null || reading.is === 'loading' || now.some((row) => row.kind === 'typing')
  const at = useNow(waiting ? SECOND : MINUTE)
  const is = told({
    now,
    online,
    listening,
    can,
    unsent,
    tells,
    at,
    away: props.away,
    read: { state: reading.is, since: reading.since },
    sending: sending?.getTime() ?? null,
    unreached: waits.unreached,
  })
  if (!is) return null
  return {
    is: MODE[is.is],
    name: 'Sophia',
    says: wordsOf(is, been),
    why: is.why,
    at: null,
    acts: is.ways.map((way) => ways[way]),
    // The page's own clock, as all she does here is told by (HerCard.tsx).
    since: is.since === null ? null : performance.now() - (Date.now() - is.since),
  }
}
