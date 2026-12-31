// The first piece with nothing waiting (at-rest.ts): it still says what comes next, and has one thing to press for it.
import type { ReactNode } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import type { Day, Mine } from '../map/day.ts'
import type { Given } from './given.ts'
import { calmOf, continues, meetsNext, NOTHING } from './at-rest.ts'

interface Props {
  day: Day
  projects: readonly ProjectSummary[]
  empty: ProjectSummary | undefined
  start: ReactNode
  after: ReactNode
  undo: Given['undo']
  begun: boolean
  onTask: (task: Mine) => void
  onEnter: (projectId: string, from: HTMLElement) => void
  onAsk: () => void
  writes: Given['writes']
}

interface SaysProps {
  where: string
  /** That nothing waits: whoever has just begun has no need to hear it. */
  begun: boolean
  words: string
  act: string
  onAct: (from: HTMLElement) => void
  /** What else there is to press. */
  children?: ReactNode
}
const Says = ({ where, begun, words, act, onAct, children }: SaysProps) => (
  <>
    <p className="hb-where">
      {where}
      {!begun && <span>{NOTHING}</span>}
    </p>
    <h2>{words}</h2>
    <div className="hb-acts">
      <button type="button" className="hb-act" data-primary onClick={(e) => onAct(e.currentTarget)}>
        {act}
      </button>
      {children}
    </div>
  </>
)

export function Calm({ day, projects, empty, start, after, undo, begun, onTask, onEnter, onAsk, writes }: Props) {
  // Whoever is beginning goes on from where they are, before anything else.
  if (start) return start
  // And whoever has just met, from that.
  if (after) return after
  const is = calmOf(day, projects, empty)
  if (is.kind === 'task')
    return (
      <Says
        begun={begun}
        where={is.task.given?.by ? `${is.project}, added by ${is.task.given.by}` : is.project}
        words={continues(is.task)}
        act="Open this task"
        onAct={() => onTask(is.task)}
      />
    )
  if (is.kind === 'meets')
    return (
      <Says
        begun={begun}
        where={is.meets.project}
        words={meetsNext(is.meets, is.today)}
        act="Open the meeting room"
        onAct={(from) => onEnter(is.meets.projectId, from.closest<HTMLElement>('.hb-lead') ?? from)}
      >
        {undo?.id === is.meets.id && undo.act}
      </Says>
    )
  if (is.kind === 'fresh') return writes(is.project)
  return (
    <>
      <p className="hb-where">You’re up to date</p>
      <h2>{NOTHING}</h2>
      <p className="hb-teach">When someone needs you to decide or approve something, it appears here.</p>
      <div className="hb-acts">
        <button type="button" className="hb-act" data-primary onClick={onAsk}>
          Ask Sophia something
        </button>
      </div>
    </>
  )
}
