import type { CreativeFlowPilotScope, WorkspaceActionReadinessV1 } from '@sophia/contracts'
import type { MessageAsk } from '../../api/conversations.ts'

export function plainFinchAsk(ask: MessageAsk): boolean {
  return (
    ask.askSophia &&
    ask.addressingVersion === undefined &&
    ask.replyToMessageId === undefined &&
    ask.artifactVersionId === undefined &&
    ask.mentions === undefined &&
    ask.knowledgePassage === undefined &&
    ask.simulationSelection === undefined &&
    ask.liveSelection === undefined
  )
}

export function sameFinchWork(scope: CreativeFlowPilotScope | undefined, target: CreativeFlowPilotScope): boolean {
  return (
    scope?.actorId === target.actorId &&
    scope.projectId === target.projectId &&
    scope.conversationId === target.conversationId
  )
}

export const FINCH_WORK_REPLY_READY = 'finch_work_reply_ready'
export const FINCH_WORK_REPLY_ONLY = 'finch_work_reply_only'

export function isFinchReplyScope(reason: string | null | undefined): boolean {
  return reason === FINCH_WORK_REPLY_READY || reason === FINCH_WORK_REPLY_ONLY
}

export function workReplyReadiness(
  incumbent: WorkspaceActionReadinessV1,
  scope: boolean,
  currentWork: boolean,
): WorkspaceActionReadinessV1 {
  if (!scope) return incumbent
  return currentWork ? { state: 'available' } : { state: 'unavailable', reason: FINCH_WORK_REPLY_ONLY }
}

export function finchReplyTeamOnly(readiness: WorkspaceActionReadinessV1): boolean {
  return readiness.state === 'unavailable' && readiness.reason === FINCH_WORK_REPLY_ONLY
}

// A signed scope read can discover a retained review even when the reply service is off.
// It must never give a held reply access to recovery outside the ordinary Finch reply scope.
export function finchDiscovery(input: {
  reason: string | null | undefined
  recovering: boolean
  active: boolean
  reviewEnabled: boolean
  adminWriter: boolean
  selected: boolean
}) {
  const finchScope = isFinchReplyScope(input.reason)
  const recover = finchScope && input.recovering
  const review = input.reviewEnabled && input.adminWriter && input.selected
  const checking = input.active && (review || recover || input.reason === FINCH_WORK_REPLY_READY)
  return { finchScope, recover, review, checking }
}
