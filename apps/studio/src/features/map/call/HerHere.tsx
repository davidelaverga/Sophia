// Whether Sophia hears anyone, for whoever is in the call from another section of the project (docs/plans/call-thread.md): beside her light at the
// head of it, in the words that are under it in the room (voice/HerName.tsx).
import { createPortal } from 'react-dom'
import type { Snapshot } from '@sophia/contracts'
import { herState } from '../../voice/dock-words.ts'
import { sophiaFrom } from '../../voice/observed-sophia.ts'
import type { ProjectRoom } from '../../voice/useProjectRoom.ts'
import { useHead } from '../foot.ts'

export function HerHere({ room, snapshot }: { room: ProjectRoom; snapshot: Snapshot | undefined }) {
  const head = useHead()
  if (!head) return null
  const { says, hears } = herState(sophiaFrom(room, snapshot))
  return createPortal(
    <p className="her-here" role="status" data-hears={hears || undefined}>
      Sophia<span>{`\u00a0· ${says}`}</span>
    </p>,
    head,
  )
}
