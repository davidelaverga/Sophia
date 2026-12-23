// In the Studio, the same press the other sections have (ProjectMap.tsx): the room round what one looks at, or open and
// clear. Without it whoever had it clear could not have the room again from here.
import { useMedia } from '../../../app/useMedia.ts'
import { turnRoom, useClear } from '../room-view.ts'
import { useWorld } from '../world/world.ts'
import './view-turn.css'

const PHONE = '(max-width: 760px)'

export function ViewTurn() {
  const [clear, phone, world] = [useClear(), useMedia(PHONE), useWorld()]
  if (phone || !world || world === 'none') return null
  return (
    <button type="button" className="pill stage-view" onClick={turnRoom}>
      {clear ? 'Room view' : 'Clear view'}
    </button>
  )
}
