// Under her light, on the table as everyone's name is, whether Sophia hears anyone (docs/plans/room-says.md). It is the
// one thing nobody who was asked could tell: her light is lit all the same. Beside it, what stays of it (what-stays.md).
import { useHerNow } from '../light/her/now.ts'
import { DOCK, herState, REACHES_NOBODY } from './dock-words.ts'
import { PassedToMe } from './PassedToMe.tsx'
import type { FloorView } from './room-view.ts'
import type { SophiaView } from './sophia-view.ts'
import type { ProjectRoom } from './useProjectRoom.ts'
import { WhatStays } from './Stays.tsx'
import { useStaysHere } from './use-stays.ts'

interface Props {
  sophia: SophiaView
  floor: FloorView
  room: Pick<ProjectRoom, 'status' | 'setMicrophone'>
  /** She is at the table; with video on the stage she is named only to whoever is in the call. */
  atTable: boolean
}

export function HerName({ sophia, floor, room, atTable }: Props) {
  // With no connection she is out of reach here too, as in the person's own space.
  const away = useHerNow().near === 'far'
  const { says, hears } = away ? REACHES_NOBODY : herState(sophia)
  const stays = useStaysHere()
  const live = room.status === 'live' || room.status === 'reconnecting'
  if (!DOCK.said || !(atTable || live)) return null
  return (
    <div className="her-name" data-hears={hears || undefined}>
      <p role="status">
        {/* It is right under her: her name is only for who listens to the page. */}
        <strong className="sr-only">Sophia </strong>
        <span>{says.charAt(0).toUpperCase() + says.slice(1)}</span>
      </p>
      {stays && <WhatStays stays={stays} />}
      <PassedToMe
        {...{ floor, heard: hears }}
        open={live && sophia.exchange === 'open'}
        onMute={() => void room.setMicrophone(false)}
      />
    </div>
  )
}
