import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { NativeTaskDetail } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { useOwnedTaskDetail, type OwnedTaskDetailRead } from '../artifacts/task-detail.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { taskAuthority, taskFenced } from '../artifacts/task-detail-read.ts'
import { nativeDesignOutcome } from './native-design-outcome.ts'

interface ProgressProps {
  projectId: string
  actorId: string
  identity: Identity
  visible: boolean
  at: HeldAt
  receipt: { taskId: string }
}

type TaskRead = ReturnType<typeof useOwnedTaskDetail>

function ownedResearch(root: TaskRead, taskId: string, actorId: string) {
  const task = root.detail?.task
  if (root.query.isSuccess && task?.id === taskId && task.kind === 'research' && task.actorId === actorId)
    return root.detail
  return undefined
}

function linkedDesign(child: TaskRead, taskId: string | undefined, rootId: string) {
  const task = child.detail?.task
  const design = child.detail?.design
  if (child.query.isSuccess && task?.id === taskId && task?.kind === 'design' && design?.researchTaskId === rootId)
    return design
  return undefined
}

function currentDetail(client: QueryClient, read: OwnedTaskDetailRead, item: NativeTaskDetail | undefined): boolean {
  if (!read.taskId) return true
  const scope = { client, account: accountOf(read.identity), projectId: read.projectId, taskId: read.taskId }
  const current = client.getQueryState<NativeTaskDetail>(read.queryKey)
  return (
    !taskFenced(taskAuthority(scope)) &&
    current?.status === 'success' &&
    current.fetchStatus === 'idle' &&
    current.data === item
  )
}

export function useDesignTasks(props: ProgressProps) {
  const { identity, projectId, receipt, visible, actorId } = props
  const client = useQueryClient()
  const read = (taskId: string | undefined) => ({
    projectId,
    identity,
    taskId,
    queryKey: ['native-task', projectId, taskId, 'native-static-design', props.at.account, actorId],
    enabled: visible,
    retry: 0,
    refetchInterval: visible ? 15_000 : (false as const),
  })
  const rootRead = read(receipt.taskId)
  const root = useOwnedTaskDetail(rootRead)
  const research = ownedResearch(root, receipt.taskId, actorId)
  const childId = research?.research?.html?.designTaskId
  const childRead = read(childId)
  const child = useOwnedTaskDetail(childRead)
  const design = linkedDesign(child, childId, receipt.taskId)
  const artifactId = design?.artifactId === research?.task.artifactId ? design?.artifactId : undefined
  const current = () =>
    visible && currentDetail(client, rootRead, root.detail) && currentDetail(client, childRead, child.detail)
  return { root, child, research, design, artifactId, current }
}

export function statusOf(run: ReturnType<typeof useDesignTasks>) {
  const { research, design, root, child } = run
  if (root.refused || child.refused) return { message: 'This design’s task status is unavailable.', clear: false }
  if (root.query.isError || child.query.isError) return { message: 'Task status couldn’t be checked.', clear: false }
  return nativeDesignOutcome(research?.task.state, research?.research?.html, design?.state)
}
