// The report viewer's state (plan §2.8.3–§2.8.4). ProjectShell owns it, so a report opens the same way from the
// Work page, Knowledge and the room. The open report lives in the address bar (report-link.ts): each intent (open,
// enlarge) adds one history entry, so Back steps down, and Esc does the same (full → side → closed). One pane at a
// time: opening a report closes the side panel, and opening the side panel closes the report.
import type { TaskPerson } from './PassageTask.tsx'
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Identity } from '../../app/dev-identity.ts'
import { ADDRESS_MOVED } from '../../app/route.ts'
import { ShortcutScope } from '../../app/shortcuts.ts'
import { DocumentPane } from './DocumentPane.tsx'
import type { ShowRender } from '../voice/ShowEveryone.tsx'
import type { Passage, SelectedWorkPassage } from './PassageBar.tsx'
import type { SectionAsk } from './useSectionArrival.ts'
import { openedLink, readReportLink, withReportLink, type ReportLink, type ViewerTab } from './report-link.ts'
import { ViewerContext, type OpenRequest, type ViewerApi, type ViewerOpener } from './viewer-context.ts'
import { keptFragment } from '../resources/useAddressed.ts'
import { ownHistory, stepBack, type ReportTraversal } from './own-history.ts'
import './artifacts.css'

export { useDocumentViewer, type OpenRequest } from './viewer-context.ts'

const here = () => readReportLink(window.location.search)

const urlWith = (link: ReportLink | null) =>
  `${window.location.pathname}${withReportLink(window.location.search, link)}${window.location.hash}`
const withFragment = (hash: string) => `${window.location.pathname}${window.location.search}${hash}`

function reportState() {
  const value: unknown = window.history.state
  const state = value !== null && typeof value === 'object' ? value : {}
  const depth: unknown = Reflect.get(state, 'sophiaReport')
  const entry: unknown = Reflect.get(state, 'reportEntry')
  const parents: unknown = Reflect.get(state, 'reportParents')
  return {
    state,
    depth: typeof depth === 'number' ? depth : 0,
    entry: typeof entry === 'string' ? entry : null,
    parents: Array.isArray(parents) ? parents.filter((parent): parent is string => typeof parent === 'string') : [],
  }
}

/** Mark the entry being left so a History API step can recognise its exact destination too. */
function pushReport(next: ReportLink | null) {
  const { state, depth, entry, parents } = reportState()
  const key = entry ?? globalThis.crypto.randomUUID()
  if (entry === null) window.history.replaceState({ ...state, reportEntry: key }, '')
  window.history.pushState({ sophiaReport: depth + 1, reportParents: [...parents, key] }, '', urlWith(next))
}

type AfterClose = () => void
type CloseReport = (after?: AfterClose) => void

interface PendingReportStep {
  landed: () => boolean
  clearFragment: () => void
  landing: { link: ReportLink | null } | null
  after: AfterClose | undefined
}

/** A traversal owns its deferred work until that entry is reached or another navigation takes over. */
function useReportTraversal(setLink: (link: ReportLink | null) => void) {
  const pending = useRef<PendingReportStep | null>(null)
  const cancel = useCallback(() => {
    pending.current?.clearFragment()
    pending.current = null
  }, [])

  useEffect(() => {
    const navigation = ownHistory()
    const onEntryChange = () => {
      if (pending.current && !pending.current.landed()) cancel()
    }
    const onPop = () => {
      const current = pending.current
      if (!current?.landed()) {
        cancel()
        setLink(here())
        return
      }
      const kept = keptFragment.take()
      cancel()
      if (current.landing) window.history.replaceState(null, '', urlWith(current.landing.link))
      if (kept !== null) window.history.replaceState(window.history.state, '', withFragment(kept))
      setLink(current.landing ? current.landing.link : here())
      current.after?.()
    }
    navigation?.addEventListener?.('currententrychange', onEntryChange)
    window.addEventListener('popstate', onPop)
    window.addEventListener(ADDRESS_MOVED, cancel)
    window.addEventListener('pagehide', cancel)
    return () => {
      navigation?.removeEventListener?.('currententrychange', onEntryChange)
      window.removeEventListener('popstate', onPop)
      window.removeEventListener(ADDRESS_MOVED, cancel)
      window.removeEventListener('pagehide', cancel)
      cancel()
    }
  }, [setLink, cancel])

  const begin = useCallback(
    (step: ReportTraversal, landing: PendingReportStep['landing'], after?: AfterClose) => {
      cancel()
      const current = {
        landed: step.landed,
        clearFragment: keptFragment.note(window.location.hash, step.landed),
        landing,
        after,
      }
      pending.current = current
      step.run(() => {
        if (pending.current === current) cancel()
      })
    },
    [cancel],
  )
  return { begin, cancel }
}

/** The open report as the address bar holds it, and the history entries the viewer added for it. */
function useReportHistory(projectId: string) {
  const [link, setLink] = useState<ReportLink | null>(here)
  const { begin, cancel } = useReportTraversal(setLink)
  // When a kept project comes back into sight, read the address for that view.
  const inSight = useContext(ShortcutScope)
  useEffect(() => {
    if (inSight) setLink(here())
  }, [projectId, inSight])

  const write = useCallback(
    (next: ReportLink | null, push: boolean) => {
      cancel()
      if (push) pushReport(next)
      else window.history.replaceState(next ? window.history.state : null, '', urlWith(next))
      setLink(next)
    },
    [cancel],
  )
  const back = useCallback(
    (steps: number, otherwise: ReportLink | null, after?: AfterClose) => {
      const { depth, parents } = reportState()
      const n = Math.min(steps, depth)
      const target = parents.at(-n)
      const step = n === 0 ? null : stepBack(n, target ? () => reportState().entry === target : null)
      if (step) begin(step, n < steps ? { link: otherwise } : null, after)
      else {
        write(otherwise, false)
        after?.()
      }
    },
    [begin, write],
  )
  const leave = useCallback(
    (push: boolean) => {
      cancel()
      if (push) window.history.pushState(null, '', urlWith(null))
      else window.history.replaceState(null, '', urlWith(null))
      setLink(null)
    },
    [cancel],
  )
  return { link, write, back, leave }
}

/** Offer a context fallback only after a plain Close or final Escape actually lands here. */
function useCloseReport(link: ReportLink | null, back: ReturnType<typeof useReportHistory>['back']) {
  const closedHere = useRef<ReportLink | null>(null)
  const close = useCallback<CloseReport>(
    (after) => {
      const { pathname } = window.location
      back(
        link?.size === 'full' ? 2 : 1,
        null,
        after ??
          (() => {
            if (window.location.pathname === pathname && !here()) closedHere.current = link
          }),
      )
    },
    [back, link],
  )
  return { close, closedHere }
}

/** In a covering pane, wait for the viewer's intended close before opening something underneath it. */
function useLeaveFor(link: ReportLink | null, close: CloseReport) {
  return useCallback(
    (after: AfterClose) => {
      const covers = link?.size === 'full' || window.matchMedia('(width <= 760px)').matches
      if (link && covers) close(after)
      else after()
    },
    [link, close],
  )
}

/** What the viewer gives the page (viewer-context.ts). */
function useViewerApi(
  open: ViewerApi['open'],
  link: ReportLink | null,
  close: CloseReport,
  leave: ViewerApi['leave'],
): ViewerApi {
  const leaveFor = useLeaveFor(link, close)
  const shown = link?.artifactId ?? null
  return useMemo(() => ({ open, shown, leaveFor, leave }), [open, shown, leaveFor, leave])
}

interface Props {
  projectId: string
  identity: Identity
  /** Whether the side panel (chat or brief) is open: it and the report never show together. */
  panelOpen: boolean
  /** Closes the side panel, when a report opens. */
  closePanel: () => void
  /** In the room: swaps the report for the chat (the pane covers the room's own toggles). */
  openChat?: (() => void) | undefined
  /** Something new in the chat since it was last in view (the pane's Chat says so). */
  chatUnread?: boolean
  /** The call's switches and its note, for the pane's head where it covers the dock or the mini dock. */
  call?: ReactNode
  note?: string | null
  /** «Show everyone» for the report on screen, where it is offered (showRenderOf); shown, the pane closes. */
  show?: ShowRender | undefined
  /** Where the project's feed is: the open report's versions are read again when it moves. */
  cursor?: string | undefined
  /** In the room: a passage of the report, asked about in the chat (PassageBar). */
  askAbout?: ((passage: Passage) => void) | undefined
  askInWork?: ((passage: SelectedWorkPassage) => void) | undefined
  /** In a call: the members in it, whom a task may be for (PassageTask). */
  people?: readonly TaskPerson[] | undefined
  children: ReactNode
}

/**
 * What opened the report, read before the side panel closes and takes it out of sight: the focus returns there. And how
 * many times one was asked for: the report on screen asked for again keeps its pane, which reads again where the focus
 * goes back to if that opener leaves the page (Codex P2 on #448).
 */
function useOpener() {
  const opener = useRef<ViewerOpener | null>(null)
  const [asked, setAsked] = useState(0)
  const noteOpener = useCallback((returnFocus?: ViewerOpener) => {
    const active = document.activeElement
    opener.current = returnFocus ?? (active instanceof HTMLElement ? active : null)
    setAsked((n) => n + 1)
  }, [])
  return { opener, asked, noteOpener }
}

export function DocumentViewerProvider(props: Props) {
  const { projectId, identity, panelOpen, closePanel, openChat, chatUnread, call, note, askAbout, children } = props
  const { link, write, back, leave } = useReportHistory(projectId)
  const [tab, setTab] = useState<ViewerTab>('document')
  // The section asked for with the report on screen: none once the report closes or opens without one.
  const [section, setSection] = useState<SectionAsk | null>(null)
  const asks = useRef(0)
  if (!link && section) setSection(null)
  const { noteOpener, ...openedBy } = useOpener()
  const open = useCallback(
    (r: OpenRequest, returnFocus?: ViewerOpener) => {
      noteOpener(returnFocus)
      closePanel()
      setTab(r.tab ?? 'document')
      // A first open is an intent of its own (Back closes it); another report replaces the one on screen. A section is
      // placed in the Markdown, so it opens there; each ask is the pane's to place once (useSectionArrival).
      write(openedLink(link, r.section ? { ...r, format: 'markdown' } : r), link === null)
      setSection(r.section ? { anchor: r.section, versionId: r.versionId ?? null, n: (asks.current += 1) } : null)
    },
    [closePanel, link, noteOpener, write],
  )
  const { close, closedHere } = useCloseReport(link, back)
  const api = useViewerApi(open, link, close, leave)
  // One pane at a time, by what changed: the side panel opened over the report, so the report gives way; a report came
  // (Back or Forward) while the panel was open, so the panel gives way.
  const panelWas = useRef(panelOpen)
  useEffect(() => {
    const opened = panelOpen && !panelWas.current
    panelWas.current = panelOpen
    if (!panelOpen || !link) return
    if (opened) write(null, false)
    else closePanel()
  }, [panelOpen, link, write, closePanel])
  return (
    <ViewerContext.Provider value={api}>
      {children}
      {link && (
        <DocumentPane
          key={link.artifactId}
          {...{ projectId, identity, link }}
          {...openedBy}
          closedHere={closedHere}
          tab={tab}
          onTab={setTab}
          onVersion={(versionId) => write({ ...link, versionId }, false)}
          onFormat={(format) => write({ ...link, format }, false)}
          onEnlarge={() => write({ ...link, size: 'full' }, true)}
          onStepDown={() => (link.size === 'full' ? back(1, { ...link, size: 'side' }) : close())}
          onClose={() => close()}
          onChat={openChat}
          chatUnread={chatUnread ?? false}
          call={call}
          note={note ?? null}
          onAsk={askAbout}
          onAskInWork={props.askInWork}
          people={props.people}
          cursor={props.cursor}
          show={props.show}
          section={section}
        />
      )}
    </ViewerContext.Provider>
  )
}
