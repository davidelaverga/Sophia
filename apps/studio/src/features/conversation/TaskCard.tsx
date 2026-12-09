// A native task (A05) as the team sees it: its observed phase, and once captured, the drafted brief with the model
// that produced it. The brief is a candidate for review; Hold and Stop live on its goal (WorkControls). A research
// task (A11) is its own card (features/artifacts/WorkCard): progress, spend and the report's outputs; so is an HTML
// page design (SDD-01, features/artifacts/DesignCard).
import { TaskRefused } from '../artifacts/TaskRefused.tsx'
import { nativeTaskDetailKey, useOwnedTaskDetail } from '../artifacts/task-detail.ts'
import { useEffect, useRef, useState } from 'react'
import type { NativeTask, NativeTaskDetail } from '@sophia/contracts'
import { ReadNote, Tag } from '@sophia/ui'
import type { Identity } from '../../app/dev-identity.ts'
import { DesignCard } from '../artifacts/DesignCard.tsx'
import { useNamedCard, WorkCard } from '../artifacts/WorkCard.tsx'
import { visibleBriefBlocks, taskPhase, TASK_KIND } from './conversation-view.ts'

interface Props {
  task: NativeTask
  projectId: string
  identity: Identity
  readEpoch?: number | undefined
  /** Editors and admins act on a task's report (Try PDF again); viewers read. */
  canAct?: boolean
}

export function TaskCard(props: Props) {
  // Named in the address, whatever its kind: it takes the focus and comes into view (Codex on #239).
  useNamedCard(props.task.id)
  if (props.task.kind === 'research') return <WorkCard {...props} />
  return props.task.kind === 'design' ? <DesignCard {...props} /> : <BriefCard {...props} />
}

function BriefCard({ task, projectId, identity, readEpoch }: Props) {
  const [open, setOpen] = useState(false)
  const phase = taskPhase(task)
  return (
    <li className="task" data-phase={task.phase} data-task={task.id} tabIndex={-1}>
      <div className="goal-meta">
        <Tag tone={phase.tone}>{phase.label}</Tag>
        <span className="muted">{TASK_KIND[task.kind]}</span>
      </div>
      <p className="goal-outcome">{task.reason ?? phase.note}</p>
      {task.kind === 'draft_brief' && task.resultSourceId && (
        <button type="button" className="text-button" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide the brief' : 'Read the brief'}
        </button>
      )}
      {open && <BriefDetail {...{ task, projectId, identity, readEpoch }} />}
    </li>
  )
}

function BriefDetail({ task, projectId, identity, readEpoch }: Props) {
  const taskId = task.id
  const { query: detail, refused } = useOwnedTaskDetail({
    // The result source id is part of the key: a new result is a new read.
    queryKey: nativeTaskDetailKey(projectId, task, identity.name, readEpoch),
    projectId,
    taskId,
    identity,
  })
  // The task refused to this person (task-detail-read.ts): no brief, and a way to read it again.
  if (refused) return <TaskRefused projectId={projectId} taskId={taskId} identity={identity} />
  if (detail.isPending) return <ReadNote>Loading the brief…</ReadNote>
  if (detail.isError || !detail.data?.result) return <p className="muted">The brief couldn’t be loaded.</p>
  return <BriefView result={detail.data.result} />
}

/**
 * In the room a brief opens inside the conversation's short scrolling window, below the discussion: bring its start
 * to the top of that window, scrolling nothing else (CX-0061). In the Tasks view there is no such window.
 */
function revealInConversation(el: HTMLElement | null): void {
  const scroller = el?.closest<HTMLElement>('.conversation')
  if (!el || !scroller) return
  scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top
}

function BriefView({ result }: { result: NonNullable<NativeTaskDetail['result']> }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => revealInConversation(ref.current), [])
  return (
    <article ref={ref} className="brief" aria-label="Drafted brief">
      <p className="brief-note">
        <Tag tone="lav">Candidate</Tag> For the team to review; not an accepted plan.
      </p>
      {visibleBriefBlocks(result.markdown).map((block, i) => {
        if (block.kind === 'heading') return <h4 key={i}>{block.text}</h4>
        if (block.kind === 'item')
          return (
            <p key={i} className="brief-item">
              • {block.text}
            </p>
          )
        return <p key={i}>{block.text}</p>
      })}
    </article>
  )
}
