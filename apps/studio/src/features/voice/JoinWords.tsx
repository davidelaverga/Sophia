// What Join says (dock-words.ts): what one joins and with whom; and by how many where the foot has no room for their names, so that
// the microphone and the camera beside it keep their words (Ledge.tsx, `whom`). A phone's section has them in the room itself, and here only what is pressed.
import { DOCK } from './dock-words.ts'
import './join-words.css'

export function JoinWords({ who }: { who: readonly string[] | null }) {
  const short = DOCK.joinShort(who)
  if (short === null) return DOCK.join(who)
  return (
    <>
      <span className="join-whom">{DOCK.join(who)}</span>
      <span className="join-many">{short}</span>
      <span className="join-call">{DOCK.join(null)}</span>
    </>
  )
}
