// A thumb that slides to the active option of a segmented control or a navigation. The container gets
// --thumb-x, --thumb-y, --thumb-w and --thumb-h (the active child's offsets and size: a box whose options wrap onto
// a second row has a thumb on that row, under that option) and data-thumb-ready once placed, so the first placement
// is instant and later ones glide. The container must be `position: relative`. The thumb follows the active option
// when it changes size too (the web font arriving), not only the container.
import { useLayoutEffect, useRef } from 'react'

export function useSlidingThumb<T extends HTMLElement>(active: string) {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return undefined
    const place = () => {
      const el = box.querySelector<HTMLElement>(`[data-thumb="${CSS.escape(active)}"]`)
      // All four are read before the first is written: each read after a write has the page worked out again.
      const at = { x: el?.offsetLeft, y: el?.offsetTop, w: el?.offsetWidth, h: el?.offsetHeight }
      for (const [name, px] of Object.entries(at)) box.style.setProperty(`--thumb-${name}`, `${px ?? 0}px`)
    }
    place()
    const ready = requestAnimationFrame(() => box.setAttribute('data-thumb-ready', ''))
    // Placed again when the box or an option changes size: the web font arriving reshapes every option
    // without always widening the box (a box of a fixed width, one that wraps), which left the thumb 2–3 px short.
    const observer = new ResizeObserver(place)
    observer.observe(box)
    // And when one before it does (a number comes beside its name), which moves the active one and leaves its size as it was.
    for (const option of box.querySelectorAll<HTMLElement>('[data-thumb]')) observer.observe(option)
    void document.fonts.ready.then(place)
    return () => {
      cancelAnimationFrame(ready)
      observer.disconnect()
    }
  }, [active])
  return ref
}
