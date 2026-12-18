// The frame's page is fixed (1280 × 800, as a prototype's manifest says); the box it is shown in is not. This gives the
// box the scale that fits the page to it, as a number the sheet multiplies by.
import { useLayoutEffect, useRef } from 'react'

export const PAGE = { width: 1280, height: 800 } as const

export function useFit<T extends HTMLElement>() {
  const box = useRef<T>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return undefined
    const fit = () => el.style.setProperty('--vt-scale', String(el.clientWidth / PAGE.width))
    fit()
    const seen = new ResizeObserver(fit)
    seen.observe(el)
    return () => seen.disconnect()
  }, [])
  return box
}
