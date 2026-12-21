// Everything Home's ready state shows, worked out from the read: the view, the handlers, what "let it go" has kept, and
// the adaptive part (GUARANTEES.md): the corrections, the one decision asked on opening, and the feedback log.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { byAction } from '../surface/perform.ts'
import type { ActionHandlers } from '../surface/perform.ts'
import { specsFor } from './build-spec.ts'
import type { Candidate } from './candidates.ts'
import { toolsFor } from './card-tools.ts'
import type { CardTool, ToolAct } from './card-tools.ts'
import { bringBack, moveTo, pin, setAside, step, trimmed, undoAside, unpin } from './corrections.ts'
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

/** What "not this" just set aside, with the order and the pins as they were, so Undo puts it back as it was. */
interface Undo {
  id: string
  order: readonly string[]
  pinned: readonly string[]
}

/** The last correction: which card, and whether the press it was made with has gone, so the focus must be put on it. */
export interface Landed {
  id: string
  focus: boolean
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

/** True once for each thing set aside: whoever asks first takes the focus. */
function useClaim(undo: Undo | null): () => boolean {
  const claimed = useRef<Undo | null>(null)
  return useCallback(() => {
    if (undo === null || claimed.current === undo) return false
    claimed.current = undo
    return true
  }, [undo])
}

/** Keeps a correction, forgetting first what is no longer on Home. */
function useChange(view: HomeView | null, keep: AdaptiveState['change']): AdaptiveState['change'] {
  return useCallback(
    (next) => {
      const live = new Set(view ? listOf(view).map((c) => c.id) : [])
      keep((was) => trimmed(next(was), live))
    },
    [keep, view],
  )
}

/** The person's corrections as presses: each takes effect at once, is kept, and is noted. */
function useCorrects({ view, now, adaptive, note, restore }: Corrects) {
  const { corrections } = adaptive
  const [undo, setUndo] = useState<Undo | null>(null)
  const [landed, setLanded] = useState<Landed | null>(null)
  const change = useChange(view, adaptive.change)
  const tools = useMemo(
    () => (view ? toolsFor(view, corrections, now) : new Map<string, CardTool>()),
    [view, corrections, now],
  )
  const onAct = useCallback(
    (act: ToolAct, id: string) => {
      const group = tools.get(id)?.group ?? []
      note(WHAT[act], id)
      setUndo(act === 'aside' && view ? { id, order: view.order, pinned: corrections.pinned } : null)
      setLanded(act === 'aside' ? null : { id, focus: false })
      if (act === 'pin') change((c) => pin(c, id))
      else if (act === 'unpin') change((c) => unpin(c, id))
      else if (act === 'aside') change((c) => setAside(c, id))
      else change((c) => step(c, group, id, act === 'earlier' ? -1 : 1))
    },
    [tools, view, corrections, change, note],
  )
  const claimUndo = useClaim(undo)
  const onUndo = useCallback(() => {
    if (!undo) return
    restore(undo.order)
    change((c) => undoAside(c, undo.id, undo.pinned))
    note('back', undo.id)
    setUndo(null)
    setLanded({ id: undo.id, focus: true })
  }, [undo, restore, change, note])
  const onBringBack = useCallback(
    (id: string) => {
      setUndo(null)
      change((c) => bringBack(c, id))
      note('back', id)
      setLanded({ id, focus: true })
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
      setLanded({ id: dragged, focus: false })
      change((c) => moveTo(c, group, dragged, over))
    },
    [tools, change, note],
  )
  // Undo is offered while its card is still on Home: one that has resolved since has nothing to come back.
  const undoable = undo !== null && view !== null && listOf(view).some((c) => c.id === undo.id)
  return { tools, onAct, undo: undoable ? undo : null, landed, claimUndo, onUndo, onBringBack, canDrop, onMove }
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
  const { onLead } = props
  const lead = view ? (view.lead?.ref.projectId ?? null) : undefined
  // Before the paint, so what stands beside Home (the Room entrance) never shows another lead first.
  useLayoutEffect(() => {
    if (lead !== undefined) onLead?.(lead)
  }, [lead, onLead])
  return { view, handlers, letGo, onLetGo, front, specs, corrects }
}
