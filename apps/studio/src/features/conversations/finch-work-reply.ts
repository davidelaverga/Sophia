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
