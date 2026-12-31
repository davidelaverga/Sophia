// The foot of Home, or of a project, while one talks there: it grows and shrinks as what is said does, and the page has as much room under what is on it. And the focus
// stays in it as one begins to talk, or hangs up: what was pressed isn't there any more.
import { useEffect, useLayoutEffect, useRef } from 'react'

const PAGE = '.vh-home, .map, .room-stage'
const ROOM = '--ht-foot'

export function useFoot(talks: boolean) {
  const foot = useRef<HTMLElement>(null)
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const [all, box, is] = [foot.current, outer.current, inner.current]
    const page = all?.closest<HTMLElement>(PAGE)
    if (!all || !box || !is || !page) return undefined
    const sizes = new ResizeObserver(() => {
      box.style.height = `${String(is.offsetHeight)}px`
      page.style.setProperty(ROOM, `${String(all.offsetHeight)}px`)
    })
    sizes.observe(is)
    sizes.observe(all)
    return () => {
      sizes.disconnect()
      page.style.removeProperty(ROOM)
    }
  }, [])
  const was = useRef(talks)
  useEffect(() => {
    if (was.current === talks) return
    was.current = talks
    if (document.activeElement === document.body) foot.current?.focus({ preventScroll: true })
  }, [talks])
  return { foot, outer, inner }
}
