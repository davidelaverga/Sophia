// What Sophia says as one comes into a project's room with something from their own space (elsewhere.ts): she says it there, to that person alone, and then
// their own talk is over. Whoever else is in the room neither hears it nor sees it. It comes out of the room's foot, as all that is said there does
// (features/voice/Ledge.tsx), and goes back into it.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { leavesRoom, useInRoom } from './elsewhere.ts'
import { Words } from './Said.tsx'
import { useSelf } from './store.ts'
import './in-room.css'

const READS = 4200
/** And so long it takes to go. */
const GOES = 420
export function InRoom() {
  const from = useInRoom()
  const { live, talks } = useSelf()
  const [goes, setGoes] = useState(false)
  const hers = from === null ? undefined : live.slice(from).findLast(({ who }) => who === 'sophia')
  const over = hers !== undefined && hers.shown >= hers.words.length && !talks
  // Read, it goes; and as one goes on from the room she says no more there.
  useEffect(() => {
    if (!over) return undefined
    const read = setTimeout(() => setGoes(true), READS)
    const gone = setTimeout(leavesRoom, READS + GOES)
    return () => {
      clearTimeout(read)
      clearTimeout(gone)
      setGoes(false)
    }
  }, [over])
  const gone = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => {
    clearTimeout(gone.current)
    return () => {
      // Not where React only takes it up again.
      gone.current = setTimeout(leavesRoom)
    }
  }, [])
  if (from === null) return null
  const stage = document.querySelector('.room-stage')
  // One thing is said at a time: whatever else would be, as how the keys are found, waits (app/KeysTip.tsx).
  if (!hers || !stage) return <span data-guide="held" hidden />
  return createPortal(
    <>
      <span data-guide="held" hidden />
      {!goes && (
        <aside className="in-room" aria-label="Sophia, to you">
          <Words live={hers} />
          <small>This is only for you.</small>
        </aside>
      )}
    </>,
    stage,
  )
}
