// Someone by their face, small: their figure's, or their initial; lit while they are heard, and up while they ask for a turn.
import { InPlace } from '../../voice/figures.tsx'
import { shortName, type RoomParticipant } from '../../voice/room-view.ts'
import './call-now.css'

export function FaceOf({ person, heard }: { person: RoomParticipant; heard: boolean }) {
  return (
    <span
      className="now-face"
      data-actor={person.identity}
      data-speaking={person.speaking || undefined}
      data-heard={heard || undefined}
      data-hand={person.handRaised || undefined}
    >
      <InPlace person={person} still>
        <span aria-hidden>{shortName(person.name).charAt(0)}</span>
      </InPlace>
    </span>
  )
}
