// Tells what changed (docs/plans/project-map.md). A person comes back to the model as they left it; then Sophia's light goes
// from one change to the next, each happens under it and says what it is, and at the end it all stands as it is now. Any
// press ends it there. What changes while they look on is told the same way, one thing at a time. With reduced motion, or
// away from the whole map, it stands as it is at once and only the line at the top says how much changed.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { changesOf, chartBefore, recall, remember, stoodOf, type Change, type Stood } from './map-changes.ts'
import type { Chart } from './map-layout.ts'

/** The model is up and the camera has settled; her light gets there; what happened is read. */
const TIMES = { opens: 2300, goes: 780, reads: 1350 }
/** More than these are too many to be led through: the rest happen together, with the last. */
const MOST = 7

type Telling =
  /** The map isn't whole yet: it stands as it did. */
  | { stage: 'opening' }
  | { stage: 'telling'; list: readonly Change[]; at: number; shown: boolean; to: Stood; back: readonly Change[] }
  /** \`back\`: what had changed when they came back, to be told again. */
  | { stage: 'over'; seen: Stood; back: readonly Change[] }

export interface Changes {
  /** The map as it stands while it is told. */
  drawn: Chart
  /** What her light is going to, or is over. */
  now: { change: Change; shown: boolean } | null
  /** What had changed when they came back. Where it isn't shown it is known too, and stays new until it is. */
  list: readonly Change[]
  /** How many that is, and which of them is being told. */
  back: { count: number; at: number | null }
  again: () => void
  end: () => void
  /** They have seen it: there is nothing to tell again. */
  seen: () => void
}

interface Asked {
  chart: Chart
  account: string
  projectId: string
  /** Whether the tasks are on the map: without them nothing can be said of what changed. */
  tasks: 'here' | 'reading' | 'failed'
  /** All of the map is in sight, and nothing else goes on. */
  free: boolean
  /** The section shows what changed: elsewhere it is kept for when one that does is open. */
  shows: boolean
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const began = (list: readonly Change[], to: Stood, back: readonly Change[]): Telling => ({
  stage: 'telling',
  list,
  to,
  back,
  at: 0,
  shown: false,
})

/** The step after this one. */
function next(t: Telling & { stage: 'telling' }): Telling {
  if (!t.shown) return { ...t, shown: true }
  const last = Math.min(t.list.length, MOST) - 1
  return t.at < last ? { ...t, at: t.at + 1, shown: false } : { stage: 'over', seen: t.to, back: t.back }
}

/** What has not happened yet on the map as it is told. */
function heldOf(t: Telling, before: Stood | null, chart: Chart): readonly Change[] {
  if (t.stage === 'opening') return before ? changesOf(before, chart) : []
  if (t.stage === 'over') return []
  const last = t.shown && t.at === Math.min(t.list.length, MOST) - 1
  return last ? [] : t.list.slice(t.shown ? t.at + 1 : t.at)
}

/** Whatever it is telling, it all stands as it is now. */
const ended = (t: Telling): Telling => (t.stage === 'telling' ? { stage: 'over', seen: t.to, back: t.back } : t)

const saidNow = (t: Telling): Changes['now'] => {
  const change = t.stage === 'telling' ? t.list[t.at] : undefined
  return t.stage === 'telling' && change ? { change, shown: t.shown } : null
}

const NO_CHANGES: readonly Change[] = []
const listOf = (t: Telling) => (t.stage === 'opening' ? NO_CHANGES : t.back)

const saidBack = (t: Telling): Changes['back'] => {
  const back = listOf(t)
  return { count: back.length, at: t.stage === 'telling' && t.list === back ? t.at : null }
}

export function useChanges({ chart, account, projectId, tasks, free, shows }: Asked): Changes {
  const [before] = useState(() => recall(account, projectId))
  const [telling, setTelling] = useState<Telling>({ stage: 'opening' })
  const open = free && !calm()
  useTelling(telling, setTelling)

  // What changes while they look on is held back from the first frame it would be drawn in.
  if (telling.stage === 'over') {
    const fresh = changesOf(telling.seen, chart, true)
    if (fresh.length > 0) {
      const to = stoodOf(chart)
      setTelling(open ? began(fresh, to, telling.back) : { ...telling, seen: to })
    }
  }
  if (telling.stage === 'telling' && !open) setTelling(ended)

  useEffect(() => {
    if (telling.stage !== 'opening' || tasks !== 'here' || !shows) return undefined
    const list = before ? changesOf(before, chart) : []
    const to = stoodOf(chart)
    const start = () =>
      setTelling(open && list.length > 0 ? began(list, to, list) : { stage: 'over', seen: to, back: list })
    const timer = setTimeout(start, open && list.length > 0 ? TIMES.opens : 0)
    return () => clearTimeout(timer)
  }, [telling, tasks, open, before, chart, shows])
  useEffect(() => {
    if (telling.stage === 'over') remember(account, projectId, telling.seen)
  }, [telling, account, projectId])

  const holds = telling.stage !== 'opening' || (open && tasks !== 'failed')
  const drawn = useMemo(
    () => (holds ? chartBefore(chart, heldOf(telling, before, chart)) : chart),
    [holds, chart, telling, before],
  )
  const again = useCallback(
    () => setTelling((t) => (t.stage === 'over' && t.back.length > 0 ? began(t.back, t.seen, t.back) : t)),
    [],
  )
  const end = useCallback(() => setTelling(ended), [])
  const seen = useCallback(() => setTelling((t) => (t.stage === 'opening' ? t : { ...ended(t), back: NO_CHANGES })), [])
  const unseen = useMemo(
    () => (telling.stage === 'opening' && before && tasks === 'here' ? changesOf(before, chart) : null),
    [telling.stage, before, tasks, chart],
  )
  return { drawn, now: saidNow(telling), list: unseen ?? listOf(telling), back: saidBack(telling), again, end, seen }
}

/** One change after another, each for as long as it takes to read. */
function useTelling(telling: Telling, set: (t: Telling) => void) {
  useEffect(() => {
    if (telling.stage !== 'telling') return undefined
    const timer = setTimeout(() => set(next(telling)), telling.shown ? TIMES.reads : TIMES.goes)
    return () => clearTimeout(timer)
  }, [telling, set])
}
