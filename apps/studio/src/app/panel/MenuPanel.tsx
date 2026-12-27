// The mark a menu holds where the pilot's look is on (usePanel.ts): with it, it is the first page of the panel its rows open.
import { useRef, type RefObject } from 'react'
import { useMenuPanel } from './usePanel.ts'

export function MenuPanel({ opener }: { opener: RefObject<HTMLElement | null> }) {
  const mark = useRef<HTMLSpanElement>(null)
  useMenuPanel(mark, opener)
  return <span ref={mark} hidden />
}
