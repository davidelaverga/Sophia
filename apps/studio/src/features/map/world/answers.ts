// Sophia takes part in whatever is asked, in every section (docs/plans/always-known.md): her light breathes faster while something is on its way,
// a ring of it goes out over the room as it gets there, and there is less of her for a moment where it was lost.
import { onGoing, type Told } from '../../../api/going.ts'
import { roomNow } from './world.ts'

/** What answers at once isn't waited for: she would only flicker. */
const AFTER = 180

/** Her light in a section: a finger on it is answered with a ring over the room. */
const HERS = '.ws-lamp, .map-lamp'
function touched({ button, clientX, clientY, target }: PointerEvent): void {
  const box = document.querySelector(HERS)?.getBoundingClientRect()
  if (button !== 0 || !box || box.width === 0 || (target instanceof Element && target.closest('button, a, input')))
    return
  const far = Math.hypot(clientX - box.x - box.width / 2, clientY - box.y - box.height / 2)
  const scene = roomNow()?.scene
  if (far > box.width / 2 || !scene) return
  scene.answers('done')
  scene.rings()
}

/** Before the section keeps the press for itself. */
const HEARD = { capture: true, passive: true } as const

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
  const quiet = onGoing(heard)
  window.addEventListener('pointerdown', touched, HEARD)
  return () => {
    quiet()
    window.removeEventListener('pointerdown', touched, HEARD)
  }
}
