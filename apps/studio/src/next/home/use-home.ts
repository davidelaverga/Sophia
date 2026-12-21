// Everything Home's ready state shows, worked out from the read: the view, the handlers, what "let it go" has kept, and
// the adaptive part (GUARANTEES.md): the corrections, the one decision asked on opening, and the feedback log.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { byAction } from '../surface/perform.ts'
import type { ActionHandlers } from '../surface/perform.ts'
import { specsFor } from './build-spec.ts'
import type { Candidate } from './candidates.ts'
import { toolsFor } from './card-tools.ts'
import type { CardTool, ToolAct } from './card-tools.ts'
import { bringBack, moveTo, pin, setAside, step, unpin } from './corrections.ts'
import { keepLetGo, letGoKey, phase, readLetGo, storeIn } from './expired.ts'
import type { LetGoStore } from './expired.ts'
import type { FeedbackWhat } from './feedback.ts'
import { handlersFor } from './handlers.ts'
import { advance } from './home-track.ts'
import type { Track } from './home-track.ts'
import { listOf } from './home-view.ts'
import type { HomeView } from './home-view.ts'
import type { ReadState } from './needs-read.ts'
import type { NextHomeProps } from './NextHome.tsx'
import { toCandidates } from './to-candidates.ts'
import { useAdaptive, useDecision } from './use-adaptive.ts'
import type { AdaptiveState } from './use-adaptive.ts'

const browserStore = (account: string): LetGoStore =>
  storeIn(
    {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
    },
    letGoKey(account),
  )

export type Needs = Extract<ReadState, { kind: 'ready' }>['needs']

/** What "not this" just set aside, and the order it stood in, so Undo puts it back where it was. */
interface Undo {
  id: string
  order: readonly string[]
}

const WHAT: Readonly<Record<ToolAct, FeedbackWhat>> = {
  pin: 'pinned',
  unpin: 'unpinned',
  earlier: 'moved',
  later: 'moved',
  aside: 'aside',
}

/** Writes one line of the feedback log about a card: where it stood among those in front, and how the order came about. */
function useNote(view: HomeView | null, log: AdaptiveState['log']) {
  const latest = useRef(view)
  useEffect(() => {
    latest.current = view
  })
  return useCallback(
    (what: FeedbackWhat, id: string) => {
      const now = latest.current
      const all = now ? listOf(now) : []
      const candidate = all.find((c) => c.id === id)
      if (!now || !candidate) return
      const place = all.indexOf(candidate)
      const inFront = place <= now.beside.length && now.lead !== null
      log.record({ at: Date.now(), what, id, kind: candidate.kind, place: inFront ? place : null, order: now.source })
    },
    [log],
  )
}

/** The handlers with each press noted in the feedback log before it runs. */
function noted(handlers: ActionHandlers<Candidate>, note: (what: FeedbackWhat, id: string) => void) {
  const out: ActionHandlers<Candidate> = {}
  byAction((action) => {
    const handler = handlers[action]
    if (handler)
      out[action] = (input, candidate) => {
        note('acted', candidate.id)
        return handler(input, candidate)
      }
    return null
  })
  return out
}

interface Corrects {
  view: HomeView | null
  now: number
  adaptive: AdaptiveState
  note: (what: FeedbackWhat, id: string) => void
  restore: (order: readonly string[]) => void
}

/** The person's corrections as presses: each takes effect at once, is kept, and is noted. */
function useCorrects({ view, now, adaptive, note, restore }: Corrects) {
  const { corrections, change } = adaptive
  const [undo, setUndo] = useState<Undo | null>(null)
  const tools = useMemo(
    () => (view ? toolsFor(view, corrections, now) : new Map<string, CardTool>()),
    [view, corrections, now],
  )
  const onAct = useCallback(
    (act: ToolAct, id: string) => {
      const group = tools.get(id)?.group ?? []
      note(WHAT[act], id)
      setUndo(act === 'aside' && view ? { id, order: view.order } : null)
      if (act === 'pin') change((c) => pin(c, id))
      else if (act === 'unpin') change((c) => unpin(c, id))
      else if (act === 'aside') change((c) => setAside(c, id))
      else change((c) => step(c, group, id, act === 'earlier' ? -1 : 1))
    },
    [tools, view, change, note],
  )
  const onUndo = useCallback(() => {
    if (!undo) return
    restore(undo.order)
    change((c) => bringBack(c, undo.id))
    setUndo(null)
  }, [undo, restore, change])
  const onBringBack = useCallback(
    (id: string) => {
      setUndo(null)
      change((c) => bringBack(c, id))
      note('back', id)
    },
    [change, note],
  )
  const canDrop = useCallback(
    (dragged: string, over: string) => dragged !== over && (tools.get(dragged)?.group.includes(over) ?? false),
    [tools],
  )
  const onMove = useCallback(
    (dragged: string, over: string) => {
      const group = tools.get(dragged)?.group ?? []
      setUndo(null)
      note('moved', dragged)
      change((c) => moveTo(c, group, dragged, over))
    },
    [tools, change, note],
  )
  return { tools, onAct, undo: undo?.id ?? null, onUndo, onBringBack, canDrop, onMove }
}

/** The order Home shows: nothing until the decision asked on opening has settled, then the track from read to read. */
function useOrder(props: NextHomeProps, needs: Needs, now: number, shown: readonly Candidate[], dropped: number) {
  const store = useMemo(() => props.letGoStore ?? browserStore(props.account), [props.letGoStore, props.account])
  const [letGo, setLetGo] = useState<ReadonlySet<string>>(() => readLetGo(store))
  const adaptive = useAdaptive(props.account, props.decider !== undefined)
  const { corrections, lastVisit, keepVisit } = adaptive
  const inCall = props.inCall === true
  const decision = useDecision(props.decider, { candidates: shown, now, letGo, corrections, lastVisit, inCall })
  // What the last read left (the order, the arrivals): a new read places by it, anything else keeps it as it is.
  const [track, setTrack] = useState<Track | null>(null)
  const { projects } = props
  const advanced = useMemo(() => {
    if (!decision) return null
    const shaping = { corrections, proposal: decision.proposal, lastVisit }
    return advance(track, [needs, projects], { candidates: shown, dropped, now, letGo, adaptive: shaping })
  }, [decision, corrections, lastVisit, track, needs, projects, shown, dropped, now, letGo])
  if (advanced && advanced.track !== track) setTrack(advanced.track)
  const view = advanced?.view ?? null
  const order = view?.order
  useEffect(() => {
    if (order) keepVisit(order)
  }, [order, keepVisit])
  const onLetGo = useCallback((id: string) => setLetGo(keepLetGo(store, id)), [store])
  const restore = useCallback((to: readonly string[]) => setTrack((t) => (t ? { ...t, order: to } : t)), [])
  return { view, letGo, onLetGo, adaptive, restore }
}

/** Notes once what Home opened on: each card in front, and where it stood. */
function useShown(view: HomeView | null, note: (what: FeedbackWhat, id: string) => void) {
  const done = useRef(false)
  useEffect(() => {
    if (!view || done.current) return
    done.current = true
    for (const c of [...(view.lead ? [view.lead] : []), ...view.beside]) note('shown', c.id)
  }, [view, note])
}

export function useHome(props: NextHomeProps, needs: Needs, now: number) {
  const [left, setLeft] = useState<readonly string[]>([])
  const built = useMemo(
    () => toCandidates(needs, props.projects, now, props.source),
    [needs, props.projects, now, props.source],
  )
  const shown = useMemo(() => built.candidates.filter((c) => !left.includes(c.id)), [built, left])
  const { view, letGo, onLetGo, adaptive, restore } = useOrder(props, needs, now, shown, built.dropped)
  const note = useNote(view, adaptive.log)
  useShown(view, note)
  const { navigate, markSeen } = props
  const handlers = useMemo(
    () =>
      noted(
        handlersFor({
          needs: () => needs,
          navigate,
          markSeen,
          onSeen: (id) => setLeft((before) => [...before, id]),
        }),
        note,
      ),
    [needs, navigate, markSeen, note],
  )
  const front = useMemo(() => (view ? [...(view.lead ? [view.lead] : []), ...view.beside] : []), [view])
  const specs = useMemo(
    () => (view ? specsFor(front, view.lead?.id ?? null, phase(listOf(view), now, letGo).active) : []),
    [front, view, now, letGo],
  )
  const corrects = useCorrects({ view, now, adaptive, note, restore })
  return { view, handlers, letGo, onLetGo, front, specs, corrects }
}
