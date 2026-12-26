// Has a card take the height of what is in it now softly, from the one it had: what changes in it never jumps.
import { useLayoutEffect, useRef, type RefObject } from 'react'

const TAKES = { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** `of` names what is in it: only another state of the same thing goes from one height to the other. */
export function useGrows(el: RefObject<HTMLElement | null>, of: string): void {
  const last = useRef<{ of: string; tall: number } | null>(null)
  useLayoutEffect(() => {
    const card = el.current
    if (!card) return
    const was = last.current
    const tall = card.offsetHeight
    last.current = { of, tall }
    if (!was || was.of !== of || was.tall === tall || calm()) return
    card.animate([{ height: `${String(was.tall)}px` }, { height: `${String(tall)}px` }], TAKES)
  })
}
