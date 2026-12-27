// The room link as a QR code: dark modules on a light card with the standard quiet border, the one form
// every phone camera reads. Its inks are fixed, not the theme's: on paper as in the room, it is there to be scanned.
import { useId, type CSSProperties } from 'react'
import { encode } from 'uqr'
import { qrPath } from './access-view.ts'

const BORDER = 4
/** An eye of the code, in cells, and how much of its side is Sophia's: well under what the code can lose (a quarter, at Q). */
const [EYE, HERS] = [7, 0.2]
/** In so many rings round her. */
const RINGS = 12
const nthOf = (nth: number): CSSProperties & Record<'--nth', number> => ({ '--nth': nth })

export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, data } = encode(value, { ecc: 'M', border: 0 })
  const side = size + BORDER * 2
  return (
    <figure className="qr">
      <svg viewBox={`0 0 ${side} ${side}`} role="img" aria-label={label} shapeRendering="crispEdges">
        <rect width={side} height={side} rx={2} fill="#f4f0ff" />
        <path d={qrPath(data, BORDER)} fill="#050408" />
      </svg>
    </figure>
  )
}

/** The same code in a panel, with Sophia in the middle of it. It is read the same: what she covers, the code makes up for. */
export function QrWithHer({ value, label }: { value: string; label: string }) {
  const light = useId()
  const { size, data } = encode(value, { ecc: 'Q', border: 0 })
  const [mid, hers] = [size / 2, size * HERS]
  const eye = (x: number, y: number) => (x < EYE || x >= size - EYE) && (y < EYE || (y >= size - EYE && x < EYE))
  const under = (x: number, y: number) => Math.hypot(x + 0.5 - mid, y + 0.5 - mid) < hers / 2 + 0.9
  // It comes out of her light, ring after ring of it.
  const ring = (x: number, y: number) =>
    Math.min(RINGS - 1, Math.floor((Math.hypot(x + 0.5 - mid, y + 0.5 - mid) / (mid * 1.42)) * RINGS))
  const rings = Array.from({ length: RINGS }, (_, nth) =>
    data.map((row, y) => row.map((dark, x) => dark && !eye(x, y) && !under(x, y) && ring(x, y) === nth)),
  )
  const eyes = [
    [0, 0],
    [size - EYE, 0],
    [0, size - EYE],
  ] as const
  return (
    <figure className="panel-qr">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
        <radialGradient id={light} cx=".36" cy=".3">
          <stop offset="0" stopColor="#e9e2ff" />
          <stop offset=".45" stopColor="#8f7bf0" />
          <stop offset="1" stopColor="#5a45c9" />
        </radialGradient>
        {rings.map((cells, nth) => (
          <path key={nth} className="qr-ring" style={nthOf(nth)} d={qrPath(cells, 0)} fill="currentColor" />
        ))}
        {eyes.map(([x, y]) => (
          <g key={`${x} ${y}`} className="qr-ring" style={nthOf(RINGS)}>
            <rect x={x + 0.5} y={y + 0.5} width="6" height="6" rx="1.7" fill="none" stroke="currentColor" />
            <rect x={x + 2} y={y + 2} width="3" height="3" rx="0.9" fill="currentColor" />
          </g>
        ))}
        <circle className="qr-her" cx={mid} cy={mid} r={hers / 2} fill={`url(#${light})`} />
      </svg>
    </figure>
  )
}
