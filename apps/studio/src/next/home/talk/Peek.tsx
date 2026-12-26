// What Sophia made while the person was on Home, where the piece that says so isn't in sight (features/home/Space.tsx): it comes up from behind
// the field, as what is put away does in their own space, and pressed it is opened there.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMaking, type Making } from '../../../features/personal/face/making.ts'
import { useElsewhere } from '../../self/elsewhere.ts'

const PIECE = '.hb-space[data-made="ready"]'
/** Whether the piece is seen: it is on the page, and in the window. */
function useInSight(on: boolean): boolean {
  const [seen, setSeen] = useState(true)
  useEffect(() => {
    const piece = on ? document.querySelector(PIECE) : null
    if (!piece) return undefined
    const looks = new IntersectionObserver(([one]) => setSeen(one?.isIntersecting === true), {
      threshold: 0.2,
      // What is behind the field isn't seen.
      rootMargin: '0px 0px -14% 0px',
    })
    looks.observe(piece)
    return () => looks.disconnect()
  }, [on])
  return seen
}

function Paper({ picture }: Required<Pick<Making, 'picture'>>) {
  const box = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const [el, made] = [box.current, picture()]
    if (!el || !made) return undefined
    made.el.style.width = `${String(made.wide)}px`
    made.el.style.scale = String(el.clientWidth / made.wide)
    el.append(made.el)
    return () => made.el.remove()
  }, [picture])
  return <span ref={box} aria-hidden />
}

export function Peek({ onOpen }: { onOpen: () => void }) {
  const making = useMaking()
  const ready = making?.is === 'ready'
  const talks = useElsewhere() !== null
  const seen = useInSight(ready && !talks)
  // In a talk with her it is she who says so.
  if (!ready || seen || talks) return null
  return (
    <button type="button" className="ht-peek" onClick={onOpen}>
      <strong>{making.name}</strong> {making.says}
      {making.picture && <Paper picture={making.picture} />}
    </button>
  )
}
