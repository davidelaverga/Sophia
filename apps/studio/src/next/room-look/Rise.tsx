// What is said for a moment comes out of the foot of the page (rise.ts). Here is only what melts it into that.
import { useEffect, useId } from 'react'
import { rises } from './rise.ts'

export function Rise() {
  const melts = useId()
  useEffect(() => rises(`url(#${CSS.escape(melts)})`), [melts])
  return (
    <svg className="rise-melts" width="0" height="0" aria-hidden>
      <filter id={melts} x="-2%" width="104%" y="-20%" height="140%" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation="8" />
        <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -11" />
      </filter>
    </svg>
  )
}
