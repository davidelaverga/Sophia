// Asking for a new version from the pinned comments of the one on screen (VP-08). SIMULATED: no served route takes
// pinned comments, so the answer everywhere today is that it is unavailable, said in words on the button's result. Only
// a recording answers with a version, and that is called a replay. The version on screen stays for comparison.
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import type { Pin } from './pins.ts'
import { askNewVersion, type Asked, type LoopScope } from './source.ts'

interface Ask {
  version: ExploreVersion
  pins: readonly Pin[]
}

export function useRegenerate(scope: LoopScope, onReplayed: (versionId: string, from: ExploreVersion) => void) {
  const admission = useAdmission<Ask, Asked>((key, { version, pins }) => askNewVersion(scope, version, pins, key))
  const ask = async (asked: Ask) => {
    const answer = await admission.send(asked)
    if (answer?.kind === 'replayed') onReplayed(answer.versionId, asked.version)
  }
  const { state } = admission
  return {
    ask,
    asking: state.status === 'sending',
    unavailable: state.status === 'done' && state.result.kind === 'unavailable',
    failed: state.status === 'rejected' || state.status === 'unknown',
  }
}
