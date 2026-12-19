import { parseNativeExploreApproval, type ExploreVersion } from '../../api/managed-explore.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import { restoreExploreIntent } from './useExploreAdmission.ts'

export function nativeApprovalAt(
  {
    account,
    projectId,
    actorId,
    sessionId,
  }: { account: string; projectId: string; actorId: string; sessionId: string },
  version: Pick<ExploreVersion, 'id' | 'manifestSha256' | 'entrySha256'>,
): HeldAt {
  return {
    account,
    part: 'managed-explore',
    project: projectId,
    path: ['native-approval', actorId, sessionId, version.id, version.manifestSha256, version.entrySha256],
  }
}

export function restoreNativeApproval(at: HeldAt, version: Pick<ExploreVersion, 'id' | 'manifestSha256'>) {
  return restoreExploreIntent(at, (value) => {
    const body = parseNativeExploreApproval(value)
    if (body.prototypeVersionId !== version.id || body.expectedManifestDigest !== version.manifestSha256) {
      throw new Error('Approval is for a different prototype')
    }
    return body
  })
}
