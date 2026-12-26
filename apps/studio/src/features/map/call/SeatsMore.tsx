// Whoever is in the call and has no seat at the table: how many, by the edge of it, and a press sees everyone as faces.
import type { RoomParticipant } from '../../voice/room-view.ts'
import { seeFaces } from '../../voice/table.ts'
import { FaceOf } from './FaceOf.tsx'

const FACES = 3

export function SeatsMore({ more }: { more: readonly RoomParticipant[] }) {
  if (more.length === 0) return null
  return (
    <button type="button" className="seats-more" onClick={() => seeFaces(true)}>
      <span className="now-faces">
        {more.slice(0, FACES).map((p) => (
          <FaceOf key={p.identity} person={p} heard={false} />
        ))}
      </span>
      {`${String(more.length)} more in the call`}
      <b>See everyone</b>
    </button>
  )
}
