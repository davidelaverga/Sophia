// One way across a project's views (docs/plans/knowledge-origins.md): a view is shown with something in it open, a
// conversation in Conversations, a meeting's recap in Updates, the brief in the Studio view, a task in Tasks (named
// in the address, as a link followed: the board that holds it opens it). The shell shows the view and keeps what to
// open; the view takes it once, so Back or a later visit opens nothing by itself.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { SelectedWorkPassage } from '../artifacts/PassageBar.tsx'
import type { SourcedB1Research } from '../explore/sourced-b1-input.ts'
import type { View } from '../../app/route.ts'
import { CONVERSATIONS } from '../../app/vision.ts'
import { ADDRESS_NAMED } from '../resources/useAddressed.ts'
import { GOAL, PIECE, showInAddress, TASK, TODO } from '../resources/link.ts'

export type Arrival =
  | { view: 'conversations'; conversationId: string; passage?: SelectedWorkPassage }
  /** A new conversation, its question these words and Sophia asked (docs/plans/ask-instead.md). */
  | { view: 'conversations'; ask: string }
  | { view: 'updates'; meetingId: string }
  | { view: 'studio'; brief: true; research?: SourcedB1Research }
  /** `todoId`: one that people gave each other (A39), named by its own address. */
  | { view: 'work'; taskId?: string | undefined; todoId?: string | undefined }
  /** A goal's sheet in Goals, named in the address (report-origin.md). */
  | { view: 'goals'; goalId: string }
  /** A report on the shelves, by the piece it is there (map/use-where.ts). */
  | { view: 'knowledge'; key: string }

interface Go {
  go: (to: Arrival) => void
  goHome: () => void
  arrival: Arrival | null
  arrived: () => void
  research: SourcedB1Research | null
  clearResearch: () => void
  researchProjectId: string | undefined
}

const ProjectGo = createContext<Go | null>(null)

/** Goes to a view with something open in it; null outside a project's shell. */
export const useProjectGo = (): ((to: Arrival) => void) | null => useContext(ProjectGo)?.go ?? null
/** Out of the project, to the person's Home; null outside its shell. */
export const useGoHome = (): (() => void) | null => useContext(ProjectGo)?.goHome ?? null
export const useProjectResearchHandoff = () => useContext(ProjectGo)

/**
 * Asks Sophia in a new conversation, its question the words given (docs/plans/ask-instead.md): only inside a project's
 * shell with Conversations among its views (saved conversations served, or the vision flag; ask-sophia-served.md); null
 * elsewhere, so nothing is offered that leads nowhere.
 */
export function useAskSophia(): ((question: string) => void) | null {
  const go = useProjectGo()
  if (!go || !CONVERSATIONS) return null
  return (question) => go({ view: 'conversations', ask: question })
}

/** What of it is named in the address after the view's own push (which carries no fragment): the board, Goals or the shelves
 * open it (useOpenTask, useOpenGoal), as a link followed does. None where the view takes what arrives by itself. */
function namesOf(to: Arrival): readonly (readonly [string, string])[] | null {
  if (to.view === 'goals') return [[to.goalId, GOAL]]
  if (to.view === 'knowledge') return [[to.key, PIECE]]
  if (to.view !== 'work') return null
  return [[to.taskId, TASK] as const, [to.todoId, TODO] as const].flatMap(([id, prefix]) =>
    id === undefined ? [] : [[id, prefix] as const],
  )
}

export function ProjectGoProvider({
  onShow,
  onHome,
  researchProjectId,
  children,
}: {
  onShow: (view: View) => void
  onHome: () => void
  researchProjectId?: string | undefined
  children: ReactNode
}) {
  const [arrival, setArrival] = useState<Arrival | null>(null)
  const [research, setResearch] = useState<SourcedB1Research | null>(null)
  const go = useCallback(
    (to: Arrival) => {
      if (to.view === 'studio' && to.research) {
        if (to.research.projectId !== researchProjectId) return
        setResearch(to.research)
      }
      const names = namesOf(to)
      if (!names) setArrival(to)
      onShow(to.view)
      for (const [id, prefix] of names ?? []) showInAddress(id, prefix)
      if (to.view === 'goals' || to.view === 'knowledge') window.dispatchEvent(new Event(ADDRESS_NAMED))
    },
    [onShow, researchProjectId],
  )
  const arrived = useCallback(() => setArrival(null), [])
  const clearResearch = useCallback(() => setResearch(null), [])
  const value = useMemo(
    () => ({ go, goHome: onHome, arrival, arrived, research, clearResearch, researchProjectId }),
    [go, onHome, arrival, arrived, research, clearResearch, researchProjectId],
  )
  return <ProjectGo.Provider value={value}>{children}</ProjectGo.Provider>
}

/**
 * What this view was asked to open, given to `open` once and then forgotten. `open` answering `false` keeps it for a
 * later render (what it needs is still being read).
 */
export function useArrival<V extends Arrival['view']>(view: V, open: (to: Extract<Arrival, { view: V }>) => unknown) {
  const shell = useContext(ProjectGo)
  const to = shell?.arrival
  useEffect(() => {
    if (!shell || !to || to.view !== view) return
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- narrowed by its view just above
    if (open(to as Extract<Arrival, { view: V }>) === false) return
    shell.arrived()
  }, [shell, to, view, open])
}
