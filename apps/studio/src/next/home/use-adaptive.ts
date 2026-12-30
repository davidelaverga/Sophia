// The adaptive Home's state in the browser (GUARANTEES.md 9, 11, 13): the person's corrections, kept for the account;
// the order the last visit ended on; the one question asked of a decider as Home opens; and the feedback log. The rules
// are in decide/guarantees.ts and corrections.ts; this only holds their state and keeps it.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { askOrder } from '../decide/ask-order.ts'
import { movableOf } from '../decide/guarantees.ts'
import type { Corrections } from '../decide/guarantees.ts'
import type { DecidePort } from '../decide/port.ts'
import type { Visit } from '../decide/signals.ts'
import type { Candidate } from './candidates.ts'
import { correctionsIn, correctionsKey, keptIn, parseVisit, visitKey } from './corrections.ts'
import { feedbackKey, storedLog } from './feedback.ts'
import type { FeedbackLog } from './feedback.ts'
import { frontOf } from './home-view.ts'

/** What answers the one ordering question, and how real it is, in a word shown beside what it did ("Simulated"). */
export interface Decider {
  port: DecidePort
  /** It runs on this device, so it may be told of private items (guarantee 15). A cloud model says false. */
  onDevice: boolean
  label: string
}

const browser: Pick<Storage, 'getItem' | 'setItem'> = {
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
}

export interface AdaptiveState {
  corrections: Corrections
  /** Applies a correction at once and keeps it for the account. */
  change: (next: (was: Corrections) => Corrections) => void
  /** The order the last visit ended on; read only where a decider is in use (the bound on change is about it). */
  lastVisit: readonly string[] | null
  /** Keeps the order shown, for the next visit. */
  keepVisit: (order: readonly string[]) => void
  log: FeedbackLog
}

export function useAdaptive(account: string, steady: boolean): AdaptiveState {
  const kept = useMemo(() => keptIn(browser), [])
  const own = useMemo(() => correctionsIn(kept, correctionsKey(account)), [kept, account])
  const [corrections, setCorrections] = useState(own.now)
  const [lastVisit] = useState(() => (steady ? parseVisit(kept.read(visitKey(account))) : null))
  const change = useCallback((next: (was: Corrections) => Corrections) => setCorrections(own.change(next)), [own])
  const keepVisit = useCallback(
    (order: readonly string[]) => void kept.write(visitKey(account), JSON.stringify(order)),
    [kept, account],
  )
  const log = useMemo(() => storedLog(browser, feedbackKey(account)), [account])
  return { corrections, change, lastVisit, keepVisit, log }
}

const DESK = '(min-width: 761px)'

/** The visit as a decision may know it: structured values about where and when, nothing anyone wrote. */
export const visitNow = (now: number, inCall: boolean): Visit => ({
  device: typeof window !== 'undefined' && window.matchMedia(DESK).matches ? 'desk' : 'phone',
  place: 'home',
  hour: new Date(now).getHours(),
  inCall,
  quota: 'unknown',
})

export interface DecisionInput {
  candidates: readonly Candidate[]
  now: number
  letGo: ReadonlySet<string>
  corrections: Corrections
  lastVisit: readonly string[] | null
  inCall: boolean
}

/** What a decider proposed for the opening order: null in `proposal` when nothing came in time or nothing stands. */
export interface Settled {
  proposal: readonly string[] | null
}

const NONE: Settled = { proposal: null }

/**
 * Asks the decider once, as Home opens. Until it settles (the port's deadline at the latest) this is null and Home
 * draws no card, so no card moves under the pointer afterwards. Without a decider it is settled from the start.
 */
export function useDecision(decider: Decider | undefined, input: DecisionInput): Settled | null {
  const [settled, setSettled] = useState<Settled | null>(decider ? null : NONE)
  const latest = useRef(input)
  useEffect(() => {
    latest.current = input
  })
  const port = decider?.port
  const onDevice = decider?.onDevice === true
  useEffect(() => {
    if (!port) return undefined
    const { candidates, now, letGo, corrections, lastVisit, inCall } = latest.current
    const { front } = frontOf(candidates, now, letGo, corrections)
    const { movable, places } = movableOf(front, now, lastVisit)
    const stop = new AbortController()
    void askOrder({ port, onDevice, movable, places, visit: visitNow(now, inCall), now, signal: stop.signal }).then(
      (proposal) => {
        if (!stop.signal.aborted) setSettled({ proposal })
      },
    )
    return () => stop.abort()
  }, [port, onDevice])
  return settled
}
