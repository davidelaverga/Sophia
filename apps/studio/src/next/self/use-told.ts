// What goes on with the talk that is served, as the person's own space says it by her name (features/personal/face/told.ts): the words are
// there, and here is what each way on is called and does, and the clock that makes a wait long.
import { triesAgain } from '../../features/light/her/now.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MINUTE, useNow } from '../../app/use-now.ts'
import type { SelfSpaceProps } from '../../features/personal/face/self-props.ts'
import { askToBeTold, stopBeingTold, useTells } from '../../features/personal/face/tells.ts'
import { told, type Told, type Way } from '../../features/personal/face/told.ts'
import { nowOf } from '../../features/personal/face/now.ts'
import { useOnline } from '../../features/personal/online.ts'
import { directorNow } from './director.ts'
import { now as selfNow, set, type Act, type HerIs, type Mode } from './store.ts'

const SAID = 2600
/** Only that something was copied, and never what: once in, the field says it goes there (Foot.tsx). */
const COPIED = 'sophia.personal.copied'
const willPaste = () => {
  try {
    sessionStorage.setItem(COPIED, '1')
  } catch {
    // Nothing is kept here: the field asks as it always does.
  }
}
export function wasCopied(): boolean {
  try {
    const was = sessionStorage.getItem(COPIED) === '1'
    sessionStorage.removeItem(COPIED)
    return was
  } catch {
    return false
  }
}
/** Signing in takes what is in the box from this device: it goes along, copied; and where it can't be, one stays. */
function useSignIn(copy: () => Promise<void>): Act {
  const [said, setSaid] = useState<string | null>(null)
  useEffect(() => {
    if (!said) return undefined
    const done = setTimeout(() => setSaid(null), SAID)
    return () => clearTimeout(done)
  }, [said])
  const run = () => {
    copy().then(
      () => {
        willPaste()
        window.location.reload()
      },
      () => setSaid('Couldn’t copy: select your words below'),
    )
  }
  return { label: said ?? 'Copy my words and sign in', run }
}

function useWays(props: SelfSpaceProps, reads: () => void): Readonly<Record<Way, Act>> {
  const { waits, onSend, onStop, onLater } = props
  const signIn = useSignIn(props.onCopy)
  return {
    signIn,
    send: { label: 'Send it again', run: onSend },
    stop: { label: 'Stop sending', run: onStop, quiet: true },
    open: {
      label: 'Try again',
      run: tried(() => {
        triesAgain()
        reads()
      }),
    },
    check: { label: 'Check again', run: reads },
    ask: { label: 'Reconnect now', run: tried(waits.ask) },
    // One and the same button, on or off.
    tell: { ...NOTIFY, run: () => void askToBeTold(), on: false },
    untell: { ...NOTIFY, run: stopBeingTold, on: true },
    promise: { label: 'Send it when I’m back', run: () => onLater(true) },
    unpromise: { label: 'Don’t send it', run: () => onLater(false), quiet: true },
  }
}
const NOTIFY = { label: 'Notify me when she answers', quiet: true, icon: 'bell' } as const
/** That she is tried to be reached is seen in her light: it comes nearer then, and only then. */
const tried = (run: () => void) => () => {
  set({ tried: selfNow().tried + 1 })
  run()
}

const AGAIN = 10_000
const SOON = 5000
/** Tried again by itself, so often, for as long as it isn't reached. */
function useTries(on: boolean, run: () => void, every: number) {
  const latest = useRef(run)
  latest.current = run
  useEffect(() => {
    if (!on) return undefined
    const tries = setInterval(() => tried(latest.current)(), every)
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
  yours: 'yours',
}
/** What is said of a talk that isn't on. */
interface Been {
  /** Something was said already, or done; and there was a talk aloud, that is over. */
  begun: boolean
  talked: boolean
  /** She answered since one turned back. */
  answered: boolean
}
/** With a voice to talk with, how that begins; and, read back, that she answered below. */
function wordsOf(
  { name, words, short, is }: Told,
  { begun, talked, answered }: Been,
): Pick<HerIs, 'name' | 'says' | 'short'> {
  if (is !== 'rest') return { name, says: words, short }
  if (answered) return { name, says: 'has answered', short }
  if (words !== 'is here' || !directorNow()) return { name, says: words, short }
  if (talked) return { name, says: words, short: 'Your microphone is off.' }
  return begun ? { name, says: words, short } : { name: 'Press Talk', says: 'and Sophia listens', short }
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
    away: props.away !== null,
    written: props.written,
    promised: props.later,
    read: { state: reading.is, since: reading.since },
    sending: sending?.getTime() ?? null,
    unreached: waits.unreached,
  })
  if (!is) return null
  const { why, near } = is
  return {
    is: MODE[is.is],
    ...wordsOf(is, been),
    why,
    near,
    at: null,
    allows: false,
    acts: is.ways.map((way) => ways[way]),
  }
}
