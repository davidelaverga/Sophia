// What Sophia is observed to do in this room (sophia-view.ts), read from the room and the project: for the room itself, and for whoever
// is in its call from another place of the project.
import type { Snapshot } from '@sophia/contracts'
import { showsOf } from './dock-words.ts'
import { floorView, runningWork, shortName, type FloorView } from './room-view.ts'
import { sophiaView, type SophiaView } from './sophia-view.ts'
import type { ProjectRoom } from './useProjectRoom.ts'

/** Sophia as observed (sophia-view.ts): the light's mode and her line come from this, never from `live`. */
export function observedSophia(
  room: ProjectRoom,
  snapshot: Snapshot | undefined,
  floor: FloorView,
  working: boolean,
): SophiaView {
  const me = room.participants.find((p) => p.local)
  const names = new Map(room.participants.map((p) => [p.identity, p.local ? 'you' : shortName(p.name)]))
  return sophiaView(snapshot?.room.sophia, room.sophia, {
    inCall: room.status === 'live' || room.status === 'reconnecting',
    reconnecting: room.status === 'reconnecting',
    audioBlocked: room.audioBlocked,
    holderName: floor.holder ? shortName(floor.holder.name) : null,
    holderIsMe: floor.mine,
    myMicOn: !!me?.micOn,
    working,
    nameOf: (identity) => names.get(identity) ?? 'someone',
    shows: showsOf(room.participants),
  })
}

/** The same from another place of the project. */
export const sophiaFrom = (room: ProjectRoom, snapshot: Snapshot | undefined): SophiaView =>
  observedSophia(
    room,
    snapshot,
    floorView(snapshot?.room.inputActorId ?? null, room.participants),
    runningWork(snapshot) > 0,
  )
