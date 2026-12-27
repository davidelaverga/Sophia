// What had the focus goes as it is pressed: an answer given, a thing put away. Whoever goes by the keyboard, or hears the page, is left in
// what is said, from where the next is a key away, and not at the page's beginning.
import { useEffect, type RefObject } from 'react'

export function useKept(root: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = root.current
    if (!el) return undefined
    let had: Element | null = null
    const has = (e: FocusEvent) => {
      had = e.target instanceof Element ? e.target : null
    }
    const goes = new MutationObserver(() => {
      if (had === null || had.isConnected) return
      had = null
      if (document.activeElement !== document.body) return
      el.querySelector<HTMLElement>('.self-talked')?.focus({ preventScroll: true })
    })
    el.addEventListener('focusin', has)
    goes.observe(el, { childList: true, subtree: true })
    return () => {
      el.removeEventListener('focusin', has)
      goes.disconnect()
    }
  }, [root])
}
