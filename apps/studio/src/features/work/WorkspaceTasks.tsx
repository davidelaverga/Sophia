import { inPilot } from '../../app/yours.ts'
import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import type { Membership, Snapshot, WorkspaceTaskFilterV1 } from '@sophia/contracts'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { EmptyState, Icon, Skeleton } from '@sophia/ui'
import type { Identity } from '../../app/dev-identity.ts'
import { TASKS } from '../../app/tasks.ts'
import {
  PROJECT_DRAFT_FENCE,
  projectDraftReadRefused,
  projectDraftRefusal,
  projectSnapshotNeedsFreshRead,
} from '../../app/revision-retention.ts'
import { membershipKey } from '../access/useAccess.ts'
import { snapshotKey } from '../studio/useProjectFeed.ts'
import { ProjectNewTask } from '../artifacts/PassageTask.tsx'
import { TaskRefused } from '../artifacts/TaskRefused.tsx'
import { useNearScreen } from '../explore/useNearScreen.ts'
import { linkedId, showInAddress } from '../resources/link.ts'
import { useAddressed } from '../resources/useAddressed.ts'
import type { ServedTaskBoard, ServedWork } from './planning/ServedWork.tsx'
import { WorkspaceVerdict } from './planning/WorkspaceVerdict.tsx'
import {
  FILTERS,
  canonicalRows,
  humanRow,
  interactiveRow,
  interactiveVisibleToViewer,
  proposedGoalFor,
  rowKey,
  taskCollection,
  type WorkspaceRow,
} from './planning/workspace-rows.ts'
import { TaskSearch } from './TaskSearch.tsx'
import {
  PREFIX,
  WorkspaceGoalDetail,
  WorkspaceNativeRefusal,
  WorkspaceTaskDetail,
  type NativeResultHref,
  type OpenNativeResult,
} from './WorkspaceTaskDetail.tsx'
import { useWorkspaceHumanTasks } from './workspace-human-tasks.ts'
import { useWorkspaceNativeTasks } from './workspace-native-tasks.ts'
import './workspace-tasks.css'

interface Props {
  identity: Identity
  projectId: string
  membership: Membership | undefined
  snapshot: Snapshot | undefined
  board: ServedTaskBoard
  boardReading: boolean
  boardFailed: boolean
  retryBoard?: (() => void) | undefined
  entry?: ServedWork['entry']
  onOpenStudio: () => void
  nativeResultHref?: NativeResultHref | undefined
  onOpenNativeResult?: OpenNativeResult | undefined
}

type Selection = { kind: keyof typeof PREFIX; id: string }
const FILTER_NAMES = ['all', 'for_you', 'waiting', 'complete'] as const

function selectionOf(id: string | null): Selection | null {
  if (!id) return null
  if (id.startsWith('task-')) return { kind: 'work', id: id.slice(5) }
  if (id.startsWith('todo-')) return { kind: 'human', id: id.slice(5) }
  if (id.startsWith('decision-')) return { kind: 'decision', id: id.slice(9) }
  if (id.startsWith('goal-')) return { kind: 'goal', id: id.slice(5) }
  return null
}

function useSelection() {
  const named = useAddressed('#')
  const [picked, setPicked] = useState<{ target: Selection | null; seq: number } | null>(null)
  const current = picked?.seq === named.seq ? picked.target : selectionOf(named.id)
  const select = (target: Selection | null) => {
    setPicked({ target, seq: named.seq })
    if (target) showInAddress(target.id, PREFIX[target.kind])
    else if (current && linkedId(window.location.hash, PREFIX[current.kind]) === current.id) showInAddress(null)
  }
  return { current, select }
}

function TaskCard({
  row,
  title,
  onSelect,
  projectId,
  identity,
  viewerId,
  live,
}: Pick<Props, 'projectId' | 'identity'> & {
  row: WorkspaceRow
  title: string | undefined
  onSelect: (selection: Selection) => void
  viewerId: string | null
  live: boolean
}) {
  const [nearRef, near] = useNearScreen()
  return (
    <li ref={nearRef}>
      <button
        type="button"
        className="workspace-task-card"
        data-kind={row.kind}
        data-task={row.id}
        onClick={() => onSelect(row)}
        aria-haspopup="dialog"
      >
        <span className="workspace-task-top">
          <span className="workspace-task-title">{row.title}</span>
          <Icon name="forward" size={16} />
        </span>
        <span className="workspace-task-meta">
          <span
            className="workspace-task-state"
            data-complete={row.complete || undefined}
            data-waiting={row.waiting || undefined}
          >
            {row.status}
          </span>
          <span>{row.owner}</span>
        </span>
        {row.detail && <span className="workspace-task-detail-line">{row.detail}</span>}
        {row.kind === 'work' && (
          <WorkspaceVerdict
            work={row}
            projectId={projectId}
            identity={identity}
            viewerId={viewerId}
            enabled={near && live}
          />
        )}
        {(title || row.result) && (
          <span className="workspace-task-links">
            {title && <span>{title}</span>}
            {row.result && <span>{row.result}</span>}
          </span>
        )}
      </button>
    </li>
  )
}

function groupsOf(rows: WorkspaceRow[], group: boolean) {
  const groups = new Map<string | null, WorkspaceRow[]>()
  for (const row of rows) {
    const key = group ? row.goal : null
    const bucket = groups.get(key)
    if (bucket) bucket.push(row)
    else groups.set(key, [row])
  }
  return [...groups]
}

function TaskResults({
  rows,
  grouped,
  goals,
  ...card
}: Pick<Props, 'projectId' | 'identity'> & {
  rows: WorkspaceRow[]
  grouped: boolean
  goals: ReadonlyMap<string, string>
  onSelect: (selection: Selection) => void
  viewerId: string | null
  live: boolean
}) {
  return groupsOf(rows, grouped).map(([goal, items]) => {
    const title = goal ? goals.get(goal) : undefined
    return (
      <div key={goal ?? ''} className="workspace-task-group">
        {grouped && <h3>{title ?? 'Other project tasks'}</h3>}
        <ul className="workspace-task-list" aria-label={title ?? 'Matching tasks'}>
          {items.map((row) => (
            <TaskCard key={rowKey(row)} row={row} title={grouped ? undefined : goals.get(row.goal ?? '')} {...card} />
          ))}
        </ul>
      </div>
    )
  })
}

function UnavailableTasks({
  ids,
  projectId,
  identity,
  filter,
  query,
}: Pick<Props, 'projectId' | 'identity'> & { ids: string[]; filter: WorkspaceTaskFilterV1; query: string }) {
  if (ids.length === 0 || filter !== 'all' || query.trim()) return null
  return (
    <ul className="workspace-task-list" aria-label="Unavailable tasks">
      {ids.map((taskId) => (
        <li key={taskId} className="workspace-task-unavailable">
          <TaskRefused {...{ taskId, projectId, identity }} />
        </li>
      ))}
    </ul>
  )
}

function NoMatches({
  filter,
  query,
  partial,
  onAll,
  onOpenStudio,
}: {
  filter: WorkspaceTaskFilterV1
  query: string
  partial: boolean
  onAll: () => void
  onOpenStudio: () => void
}) {
  if (partial && filter === 'all' && !query.trim()) return null
  const all = filter === 'all' && !query.trim()
  const words = all
    ? 'No tasks yet.'
    : partial
      ? 'No matching tasks in the records loaded so far.'
      : query.trim()
        ? 'No tasks match your search.'
        : {
            all: 'No tasks yet.',
            for_you: inPilot('Nothing waits on you right now.', 'Nothing for you right now.'),
            waiting: 'No tasks are waiting.',
            complete: 'No completed tasks yet.',
          }[filter]
  return (
    <EmptyState
      actions={
        all ? (
          <button className="pill" type="button" onClick={onOpenStudio}>
            Open the Studio
          </button>
        ) : (
          <button className="pill" type="button" onClick={onAll}>
            Show all tasks
          </button>
        )
      }
    >
      {words}
    </EmptyState>
  )
}

type HumanRead = ReturnType<typeof useWorkspaceHumanTasks>

function TaskPager({ human }: { human: HumanRead }) {
  if (!human.more) return null
  const { isFetchNextPageError: failed, isFetchingNextPage: pending, fetchNextPage } = human.read
  return (
    <div className="workspace-task-more">
      {failed && <p role="alert">More assigned tasks couldn’t be read.</p>}
      <button
        className="ghost"
        type="button"
        aria-disabled={pending || undefined}
        onClick={() => {
          if (!pending) void fetchNextPage()
        }}
      >
        {pending ? 'Loading more tasks…' : failed ? 'Try again' : 'Load more tasks'}
      </button>
    </div>
  )
}

function WorkspaceNotices({
  board,
  boardPartial,
  retryBoard,
  human,
}: Pick<Props, 'board' | 'retryBoard'> & {
  boardPartial: boolean
  human: HumanRead
}) {
  return (
    <>
      {boardPartial && (
        <p className="workspace-task-note" role="status">
          {board.coverage === 'partial'
            ? 'Some project work couldn’t be read.'
            : board.rows.length > 0
              ? 'Some task activity may be out of date.'
              : 'Project work can’t be read right now.'}{' '}
          <button type="button" className="text-button" onClick={retryBoard}>
            Try again
          </button>
        </p>
      )}
      {human.failed && (
        <p className="workspace-task-note" role="status">
          Assigned tasks couldn’t be read.{' '}
          <button type="button" className="text-button" onClick={human.retryList}>
            Try again
          </button>
        </p>
      )}
    </>
  )
}

function WorkspaceHeading({
  snapshot,
  membership,
  identity,
  projectId,
  onSelect,
  human,
}: Pick<Props, 'snapshot' | 'membership' | 'identity' | 'projectId'> & {
  onSelect: (selection: Selection) => void
  human: HumanRead
}) {
  const goals = snapshot?.goals ?? []
  const one = goals.length === 1 ? goals[0] : undefined
  const openGoal = (id: string) => onSelect({ kind: 'goal', id })
  return (
    <header className="workspace-tasks-heading">
      <h2 id="workspace-tasks-title">Tasks</h2>
      <div className="workspace-task-tools">
        {TASKS && membership && <ProjectNewTask projectId={projectId} identity={identity} onAdded={human.onStale} />}
        {one && (
          <button className="ghost" type="button" aria-haspopup="dialog" onClick={() => openGoal(one.id)}>
            Goal details
          </button>
        )}
        {goals.length > 1 && (
          <select
            aria-label="Open goal details"
            value=""
            onChange={(e) => {
              if (e.target.value) openGoal(e.target.value)
            }}
          >
            <option value="">Goal details…</option>
            {goals.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        )}
      </div>
    </header>
  )
}

function WorkspaceToolbar({
  filters,
  filter,
  setFilter,
  counts,
  query,
  setQuery,
  group,
}: {
  filters: React.RefObject<HTMLDivElement | null>
  filter: WorkspaceTaskFilterV1
  setFilter: (filter: WorkspaceTaskFilterV1) => void
  counts: ReturnType<typeof taskCollection> | null
  query: string
  setQuery: (query: string) => void
  group?: { grouped: boolean; setGrouped: (grouped: boolean) => void } | undefined
}) {
  return (
    <div className="workspace-task-toolbar">
      <div ref={filters} className="workspace-task-filters" role="group" aria-label="Task filters">
        {FILTER_NAMES.map((name) => (
          <button
            key={name}
            type="button"
            className="pill"
            aria-pressed={name === filter}
            onClick={() => setFilter(name)}
          >
            {FILTERS[name]}
            {counts && <span>{counts[name].length}</span>}
          </button>
        ))}
      </div>
      <div className="workspace-task-search">
        <TaskSearch query={query} onChange={setQuery} tasksOnly />
        {group && (
          <label>
            <span className="sr-only">Task grouping</span>
            <select
              value={group.grouped ? 'goal' : 'none'}
              onChange={(e) => group.setGrouped(e.target.value === 'goal')}
            >
              <option value="none">No grouping</option>
              <option value="goal">Group by goal</option>
            </select>
          </label>
        )}
      </div>
    </div>
  )
}

function detailOf(
  rows: readonly WorkspaceRow[],
  named: Selection | null,
  membership: Membership | undefined,
  human: HumanRead,
) {
  if (!named || named.kind === 'goal') return undefined
  if (named.kind === 'human') {
    return membership && human.selected ? humanRow(human.selected, membership.actorId) : undefined
  }
  return rows.find(
    (r) =>
      r.id === named.id &&
      (r.kind === named.kind || (named.kind === 'work' && (r.kind === 'native' || r.kind === 'interactive'))),
  )
}

const incompleteBoard = (board: ServedTaskBoard, failed: boolean) =>
  failed || board.coverage === 'partial' || board.coverage === 'unavailable'

function currentViewerProgress(membership: string, snapshot: string, refusal: ReturnType<typeof projectDraftRefusal>) {
  return membership === 'success' && snapshot === 'success' && refusal !== 'denied' ? 'progress' : 'hidden'
}

function interactiveAccess(client: QueryClient, projectId: string, viewer: string, actorId: string | undefined) {
  const member = client.getQueryState<Membership>(membershipKey(projectId, viewer))
  const snapshot = client.getQueryState<Snapshot>(snapshotKey(projectId, viewer))
  const snapshotDenied =
    projectDraftReadRefused('snapshot', snapshot) || projectSnapshotNeedsFreshRead(client, projectId, viewer)
  if (!member?.data || member.data.actorId !== actorId) return 'hidden'
  if (snapshot?.data?.projectId !== projectId || snapshotDenied) return 'hidden'

  // Only a signed viewer read can lift a definitive membership denial for the member's progress.
  const membershipFence = projectDraftRefusal(client, projectId, viewer, 'membership')
  if (member.data.role === 'viewer') return currentViewerProgress(member.status, snapshot.status, membershipFence)
  return membershipFence || projectDraftReadRefused('membership', member) ? 'hidden' : 'results'
}

function useInteractiveRows({ membership, identity: { name: viewer }, projectId }: Props) {
  const client = useQueryClient()
  const actorId = membership?.actorId
  const subscribe = useCallback(
    (onChange: () => void) =>
      client.getQueryCache().subscribe(({ query, type }) => {
        if (type !== 'updated' && type !== 'removed') return
        const key: unknown = query.queryKey
        if (!Array.isArray(key) || key[1] !== projectId || key[2] !== viewer) return
        if (key[0] === 'snapshot' || key[0] === 'membership' || key[0] === PROJECT_DRAFT_FENCE) onChange()
      }),
    [client, projectId, viewer],
  )
  const access = useSyncExternalStore(subscribe, () => interactiveAccess(client, projectId, viewer, actorId))
  // Use the successful cache update that lifted the fence, before the shell's observer delivers its snapshot prop.
  const snapshot = useSyncExternalStore(subscribe, () => client.getQueryData<Snapshot>(snapshotKey(projectId, viewer)))
  if (access === 'hidden') return []
  const runs = snapshot?.nativeInteractiveRuns ?? []
  return (access === 'progress' ? runs.filter(interactiveVisibleToViewer) : runs).map(interactiveRow)
}

function useProjection(props: Props, current: Selection | null, query: string) {
  const { projectId, identity, snapshot, membership, board, boardReading, boardFailed } = props
  const human = useWorkspaceHumanTasks(
    projectId,
    identity,
    snapshot?.cursor,
    current?.kind === 'human' ? current.id : null,
  )
  const goals = new Map(snapshot?.goals.map((goal) => [goal.id, goal.title]))
  const humanRows = membership ? human.tasks.map((t) => humanRow(t, membership.actorId)) : []
  const { native, unavailable, nativeRows } = useWorkspaceNativeTasks(
    projectId,
    identity,
    board.viewerId !== null,
    snapshot?.work,
  )
  const rows = canonicalRows([...board.rows, ...humanRows, ...nativeRows, ...useInteractiveRows(props)])
  const collection = taskCollection(rows, query, goals)
  const loading = boardReading || human.loading || !snapshot
  const boardPartial = incompleteBoard(board, boardFailed)
  return {
    human,
    native,
    unavailable,
    goals,
    rows,
    collection,
    loading,
    boardPartial,
    partial: boardPartial || human.failed || human.more || unavailable.length > 0,
  }
}

function contextOf(current: Selection, detail: WorkspaceRow | undefined, board: ServedTaskBoard) {
  if (current.kind === 'goal') return { goalId: current.id }
  if (detail) return { goalId: detail.goal }
  if (current.kind === 'work') return { goalId: proposedGoalFor(board.goals, current.id), proposedTaskId: current.id }
  return {}
}

const nativeAddress = (current: Selection) => current.kind === 'native' || current.kind === 'work'

function OpenedItemUnavailable({
  problem,
  retry,
}: {
  problem: HumanRead['selectedProblem']
  retry?: HumanRead['retrySelected']
}) {
  const [checking, setChecking] = useState(false)
  const check = () => {
    if (checking || !retry) return
    const request = retry({ cancelRefetch: false })
    if (!request) return
    setChecking(true)
    void request.finally(() => setChecking(false))
  }
  if (!problem && !checking) return null
  const canRetry = retry && (problem === 'retryable' || problem === 'missing')
  const message = checking
    ? 'Reading the task you opened…'
    : problem === 'retryable'
      ? 'The task you opened couldn’t be read.'
      : 'The item you opened isn’t available.'
  return (
    <p className="workspace-task-note" role="status">
      <span>{message}</span>{' '}
      {(canRetry || checking) && (
        <button type="button" className="text-button" aria-disabled={checking || undefined} onClick={check}>
          Try again
        </button>
      )}
    </p>
  )
}

function SelectedDetail({
  current,
  model,
  ...props
}: Props & {
  current: Selection | null
  model: ReturnType<typeof useProjection>
  onSelect: (target: Selection | null) => void
  returnTo: () => HTMLElement | null
}) {
  if (!current) return null
  const { snapshot, membership, onSelect, entry } = props
  const { rows, human, native, loading, boardPartial } = model
  const onClose = () => onSelect(null)
  if (nativeAddress(current) && native.refused(current.id)) {
    const artifactId = snapshot?.work.find((task) => task.id === current.id)?.artifactId
    return <WorkspaceNativeRefusal {...props} taskId={current.id} onClose={onClose} artifactId={artifactId} />
  }
  const detail = detailOf(rows, current, membership, human)
  const { goalId, proposedTaskId } = contextOf(current, detail, props.board)
  const goal = snapshot?.goals.find((g) => g.id === goalId)
  const shared = { ...props, goal, onClose }
  if (detail)
    return (
      <WorkspaceTaskDetail
        key={rowKey(detail)}
        {...shared}
        row={detail}
        refreshHuman={human.onStale}
        readEpoch={native.epoch(detail.id)}
      />
    )
  if (goal)
    return <WorkspaceGoalDetail key={goal.id} {...shared} goal={goal} entry={entry} proposedTaskId={proposedTaskId} />
  if (current.kind === 'human')
    return (
      <OpenedItemUnavailable
        key={`${props.projectId}/${current.id}`}
        problem={human.selectedProblem}
        retry={human.retrySelected}
      />
    )
  if (loading || boardPartial) return null
  return <OpenedItemUnavailable problem="unavailable" />
}

export function WorkspaceTasks(props: Props) {
  const { identity, projectId, snapshot, board, retryBoard } = props
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<WorkspaceTaskFilterV1>('all')
  const [grouped, setGrouped] = useState(false)
  const { current, select } = useSelection()
  const filters = useRef<HTMLDivElement>(null)
  const returnTo = () => filters.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? null
  const showAll = () => {
    setQuery('')
    setFilter('all')
    filters.current?.querySelector('button')?.focus()
  }
  const model = useProjection(props, current, query)
  const { human, unavailable, goals, rows, collection, loading, boardPartial, partial } = model
  const visible = collection[filter]
  return (
    <section className="workspace-tasks" aria-labelledby="workspace-tasks-title">
      <WorkspaceHeading {...props} onSelect={select} human={human} />
      <SelectedDetail {...props} {...{ current, model, onSelect: select, returnTo }} />
      <WorkspaceToolbar
        {...{ filters, filter, setFilter, query, setQuery }}
        counts={!loading || rows.length > 0 ? collection : null}
        group={goals.size > 1 ? { grouped, setGrouped } : undefined}
      />
      <WorkspaceNotices {...{ board, boardPartial, retryBoard, human }} />
      {loading && <Skeleton label="Reading tasks…" />}
      {!loading && partial && visible.length > 0 && (
        <p className="workspace-task-note">Counts reflect the tasks loaded so far.</p>
      )}
      {visible.length > 0 && (
        <TaskResults
          rows={visible}
          goals={goals}
          grouped={grouped}
          onSelect={select}
          projectId={projectId}
          identity={identity}
          viewerId={board.viewerId}
          live={board.coverage !== 'unavailable'}
        />
      )}
      <UnavailableTasks ids={unavailable} {...{ projectId, identity, filter, query }} />
      {!loading && visible.length === 0 && (
        <NoMatches {...{ filter, query, partial, onAll: showAll, onOpenStudio: props.onOpenStudio }} />
      )}
      <TaskPager human={human} />
      {snapshot?.goals.map(board.recoverProposal)}
    </section>
  )
}
