import { forgetExactTabDrafts, type HeldAt } from './held-in-tab.ts'

const part = 'managed-explore'
const kind = 'preview-feedback'
export const PREVIEW_FEEDBACK_LIMIT = 2000

interface SessionScope {
  account: string
  projectId: string
  actorId: string
  sessionId: string
}

export function previewFeedbackAt(
  { account, projectId, actorId, sessionId }: SessionScope,
  version: { id: string; manifestSha256: string; entrySha256: string },
): HeldAt {
  return {
    account,
    part,
    project: projectId,
    path: [kind, actorId, sessionId, version.id, version.manifestSha256, version.entrySha256],
  }
}

const inProject = (key: readonly unknown[], projectId: string) => key[0] === projectId && key[1] === kind

export function forgetSessionPreviewFeedback({ account, projectId, actorId, sessionId }: SessionScope): void {
  forgetExactTabDrafts(account, part, (key) => inProject(key, projectId) && key[2] === actorId && key[3] === sessionId)
}

export function forgetProjectPreviewFeedback(account: string, projectId: string): void {
  forgetExactTabDrafts(account, part, (key) => inProject(key, projectId))
}
