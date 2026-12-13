import { forgetExactHeld, forgetExactTabDrafts, type HeldAt } from './held-in-tab.ts'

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

function forgetManagedFeedback(account: string, matches: (key: readonly unknown[]) => boolean): void {
  forgetExactTabDrafts(account, part, matches)
  forgetExactHeld(account, part, matches)
}

export function forgetSessionPreviewFeedback({ account, projectId, actorId, sessionId }: SessionScope): void {
  forgetManagedFeedback(account, (key) => inProject(key, projectId) && key[2] === actorId && key[3] === sessionId)
}

export function forgetProjectPreviewFeedback(account: string, projectId: string): void {
  forgetManagedFeedback(account, (key) => inProject(key, projectId))
}

export function forgetVersionPreviewFeedback(at: HeldAt): void {
  forgetManagedFeedback(
    at.account,
    (key) =>
      key[0] === at.project && at.path !== undefined && at.path.every((segment, index) => key[index + 1] === segment),
  )
}
