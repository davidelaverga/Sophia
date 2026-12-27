// Who sits at the table when there are more in the call than seats (docs/plans/call-thread.md): whoever has one keeps it; who is heard takes the one of
// who has been quiet for longest, and never this person's own.
import { useState } from 'react'
import type { RoomParticipant } from '../../voice/room-view.ts'
import { arrivalOrder } from '../../voice/tile-view.ts'
import { facesNow } from './now.ts'
import { useSpoke } from './use-spoke.ts'

/** As many as there are chairs round it in sight (figure/gather.ts). */
export const SEATS = 8

export function useSeated(people: readonly RoomParticipant[], table: boolean) {
  const spokeAt = useSpoke(people)
  const [kept, setKept] = useState<readonly string[]>([])
  const me = people.filter((p) => p.local).map((p) => p.identity)
  const ids = facesNow(kept, [...me, ...arrivalOrder(people.filter((p) => !p.local))], spokeAt, SEATS, me)
  // Said in the render that sees them, as the tiles' order is (voice/VideoStage.tsx).
  if (ids.join(' ') !== kept.join(' ')) setKept(ids)
  const all = !table || people.length <= SEATS
  return {
    here: all ? people : people.filter((p) => ids.includes(p.identity)),
    more: all ? [] : people.filter((p) => !ids.includes(p.identity)),
  }
}
