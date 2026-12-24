// The first piece with nothing waiting (at-rest.ts): it still says what comes next, and has one thing to press for it.
import type { ReactNode } from 'react'
import type { ProjectSummary } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import type { Day } from '../map/day.ts'
import { shortName } from '../voice/room-view.ts'
import { calmOf, continues, meetsNext, NOTHING } from './at-rest.ts'

interface Props {
  day: Day
  identity: Identity
  projects: readonly ProjectSummary[]
  start: ReactNode
  onTask: (projectId: string, taskId: string) => void
  onEnter: (projectId: string, from: HTMLElement) => void
  onAsk: () => void
}

interface SaysProps {
  where: string
  words: string
  act: string
  onAct: (from: HTMLElement) => void
}
const Says = ({ where, words, act, onAct }: SaysProps) => (
  <>
    <p className="hb-where">
      {where}
      <span>{NOTHING}</span>
    </p>
    <h2>{words}</h2>
    <div className="hb-acts">
      <button type="button" className="hb-act" data-primary onClick={(e) => onAct(e.currentTarget)}>
        {act}
      </button>
    </div>
  </>
)

export function Calm({ day, identity, projects, start, onTask, onEnter, onAsk }: Props) {
  const is = calmOf(day, projects)
  if (is.kind === 'first')
    return (
      <>
        <p className="hb-where">{`Welcome, ${shortName(identity.name)}`}</p>
        <h2>Create your first project</h2>
        <p className="hb-teach">
          A project is a room where your team and Sophia work together. You can invite people later.
        </p>
        {start}
      </>
    )
  if (is.kind === 'task')
    return (
      <Says
        where={is.project}
        words={continues(is.task)}
        act="Open this task"
        onAct={() => onTask(is.task.of, is.task.id)}
      />
    )
  if (is.kind === 'meets')
    return (
      <Says
        where={is.meets.project}
        words={meetsNext(is.meets, is.today)}
        act="Open the meeting room"
        onAct={(from) => onEnter(is.meets.projectId, from.closest<HTMLElement>('.hb-lead') ?? from)}
      />
    )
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
