// The room for a guest let into one call: the same table everyone else is at, with nothing of the project on it, for a guest has none of its
// records (features/access/GuestRoom.tsx).
import { useEffect } from 'react'
import { chartOf } from './map-layout.ts'
import { Lamp, RoomStage } from './room-stage.tsx'
import { inMeeting } from './room-view.ts'

const BARE = chartOf([])
const nothing = () => undefined

export function GuestStage({ inCall }: { inCall: boolean }) {
  useEffect(() => {
    inMeeting(inCall)
    return () => inMeeting(false)
  }, [inCall])
  return (
    <div className="ws" data-section="studio" aria-hidden>
      <Lamp section="studio" />
      <RoomStage section="studio" chart={BARE} open={nothing} />
    </div>
  )
}
