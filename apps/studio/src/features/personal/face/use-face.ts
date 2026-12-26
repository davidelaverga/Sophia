// Whether the person's own space is seen face to face (docs/plans/personal-face-to-face.md): only on the pilot, and it is read by itself.
// Until it is, nothing of the talk is shown; and where it can't be read, the talk is seen as it is everywhere else.
import { useEffect, useSyncExternalStore, type ComponentType } from 'react'
import { NEXT } from '../../../app/next.ts'
import type { SelfSpaceProps } from './self-props.ts'

type Face = ComponentType<SelfSpaceProps>
/** The build's own constant first, so without it there is none in what is built. */
const reads =
  import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT
    ? () => import('../../../next/self/SelfSpace.tsx').then((m) => m.SelfSpace)
    : null

/** Null where there is none, or it couldn't be read. */
let face: Face | 'reading' | null = reads ? 'reading' : null
let begun = false
const told = new Set<() => void>()
function begins(): void {
  if (!reads || begun) return
  begun = true
  const has = (is: Face | null) => {
    face = is
    for (const tell of told) tell()
  }
  reads().then(has, () => has(null))
}
/** From Home one is there at once: it was read while nothing else was asked for. */
if (reads) setTimeout(begins, 1500)

function listen(tell: () => void) {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
const now = () => face
/** `wanted`: it is about to be seen, and isn't waited for any longer. */
export function useFace(wanted: boolean): Face | 'reading' | null {
  const is = useSyncExternalStore(listen, now, now)
  useEffect(() => {
    if (wanted) begins()
  }, [wanted])
  return is
}
