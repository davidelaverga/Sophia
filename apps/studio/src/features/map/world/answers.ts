// Sophia takes part in whatever is asked, in every section (docs/plans/always-known.md): her light breathes faster while something is on its way,
// a ring of it goes out over the room as it gets there, and there is less of her for a moment where it was lost.
import { onGoing, type Told } from '../../../api/going.ts'
import { roomNow } from './world.ts'

/** What answers at once isn't waited for: she would only flicker. */
const AFTER = 180

export function answersInRoom(): () => void {
  let on = 0
  let comes: ReturnType<typeof setTimeout> | undefined
  const heard = ({ by, is }: Told) => {
    if (is === 'slow' || is === 'waits') return
    clearTimeout(comes)
    if (is === 'works') {
      on += 1
      comes = setTimeout(() => on > 0 && roomNow()?.scene.answers('works'), AFTER)
      return
    }
    on = Math.max(0, on - 1)
    const scene = roomNow()?.scene
    if (on > 0 || !scene) return
    // What nobody pressed, as that something was seen, is none of the room's.
    scene.answers(by && is !== 'refused' ? is : null)
    if (by && is === 'done') scene.rings()
  }
  return onGoing(heard)
}
