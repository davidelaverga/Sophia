// What is said under a screen among the faces: who shares it and whether Sophia sees it, as the board of the room says it.
import type { VideoFeed } from '../../voice/livekit-room.ts'
import type { RoomParticipant } from '../../voice/room-view.ts'
import { presents } from './CallNow.tsx'
import { SEES, SEES_NOT } from './shown.ts'
import { seesIt, type Shares } from './use-shown.ts'

interface Props extends Pick<Shares, 'people' | 'looking'> {
  feed: VideoFeed
}

export function ScreenSays({ feed, people, looking }: Props) {
  const person: RoomParticipant | undefined = people.find((p) => p.identity === feed.identity)
  return (
    <>
      {presents(person)}
      <em>{seesIt(looking, feed) ? SEES : SEES_NOT}</em>
    </>
  )
}
