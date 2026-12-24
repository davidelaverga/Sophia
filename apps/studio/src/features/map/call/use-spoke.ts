// When each was heard last, in turns: each change in who speaks is one, and those who go on speaking have the last.
import { useState } from 'react'
import type { RoomParticipant } from '../../voice/room-view.ts'

export function useSpoke(people: readonly RoomParticipant[]): ReadonlyMap<string, number> {
  const now = people
    .filter((p) => p.speaking)
    .map((p) => p.identity)
    .join(' ')
  const [spoke, setSpoke] = useState(() => ({ now: '', turn: 0, at: new Map<string, number>() }))
  if (spoke.now === now) return spoke.at
  const [turn, at] = [spoke.turn + 1, new Map(spoke.at)]
  for (const id of now.split(' ').filter(Boolean)) at.set(id, turn)
  setSpoke({ now, turn, at })
  return at
}
