// Pieces one over another (docs/plans/project-map.md): the first on top, where it is read, and the rest under it as a hand
// leaves them, so that there are more is seen. Pure.
import type { Spot } from './map-layout.ts'
import type { Piece } from './map-model.ts'

export interface Card {
  w: number
  h: number
  /** How tall each stands. */
  tall: number
}

/** How far each one under it shows, and how many do: more than that are only counted. */
const SHOWS = { x: 5, y: 7, most: 3 }

/** `says`: what is said of the one on top, or '' where nothing is; how many more there are goes before it. */
export function pileOf(
  pieces: readonly Piece[],
  at: { x: number; y: number },
  { w, h, tall }: Card,
  says?: string,
): Spot[] {
  const under = pieces.length - 1
  return pieces.map((piece, i): Spot => {
    const deep = Math.min(i, SHOWS.most)
    const foot = (Math.min(under, SHOWS.most) - deep) * (tall + 1)
    const on = { piece, x: at.x + deep * SHOWS.x, y: at.y + deep * SHOWS.y, w, h, foot, tall }
    if (i > 0) return { ...on, piled: true }
    const said = [under > 0 ? `${String(under)} more under it` : null, says].filter(Boolean).join(' · ')
    return { ...on, ...((said !== '' || says === '') && { says: said }) }
  })
}
