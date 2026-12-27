// What of the room is a place of its own (docs/plans/studio-room.md): the board is Tasks', the table Goals', the shelves
// Knowledge's and the windows are where what is new is left. Which of them is before a way from the eye. Pure.
import { LEDGE } from './lie.ts'
import { BOARD, TABLE, type Place3 } from './place.ts'

export type PlaceIn = 'board' | 'table' | 'shelf' | 'window'
/** As the shader numbers them (scene/hall-shader.ts). */
export const PLACES: readonly PlaceIn[] = ['board', 'table', 'shelf', 'window']

/** The face of the shelves with what stands on them, and the windows with the ledge under them, in metres. */
export const SHELVES = { x: -4.86, y: 0.2, wide: 2.2, from: 0.5, to: 3.36 }
export const WINDOWS = { r: 5.5, round: LEDGE.round, wide: (17 * Math.PI) / 180, from: 0.7, to: 4.2 }

/** Where the name of each is: on its edge, clear of what is written or lies on it. */
export const NAMED: Record<PlaceIn, Place3> = {
  board: { x: 0, y: BOARD.y, z: BOARD.z + BOARD.h * 0.49 },
  table: { x: 0, y: -TABLE.r * 0.9, z: TABLE.z },
  shelf: { x: SHELVES.x, y: SHELVES.y, z: 3.2 },
  window: { x: Math.cos(LEDGE.round) * WINDOWS.r, y: Math.sin(LEDGE.round) * WINDOWS.r, z: 2.75 },
}

/** From over the room, of the shelves: their far end, which is in sight however narrow the window is. */
export const FROM_OVER: Place3 = { x: SHELVES.x, y: SHELVES.y + 1.5, z: 2.5 }

type Way = readonly [number, number, number]
export interface Ray {
  from: Way
  way: Way
}

const far = Number.POSITIVE_INFINITY
/** How far along it a flat face is reached, and whether that is on it. */
const onFace = (at: number, to: number, by: number) => (Math.abs(by) < 1e-6 ? far : (to - at) / by)

function offOf(place: PlaceIn, { from: [x, y, z], way: [a, b, c] }: Ray): number {
  const at = (t: number) => ({ x: x + a * t, y: y + b * t, z: z + c * t })
  const ahead = (t: number, on: (p: Place3) => boolean) => (t > 0.05 && t < far && on(at(t)) ? t : far)
  if (place === 'board')
    return ahead(onFace(y, BOARD.y, b), (p) => Math.abs(p.x) < BOARD.w / 2 && Math.abs(p.z - BOARD.z) < BOARD.h / 2)
  if (place === 'table') return ahead(onFace(z, TABLE.z, c), (p) => Math.hypot(p.x, p.y) < TABLE.r)
  if (place === 'shelf')
    return ahead(
      onFace(x, SHELVES.x, a),
      (p) => Math.abs(p.y - SHELVES.y) < SHELVES.wide && p.z > SHELVES.from && p.z < SHELVES.to,
    )
  // The wall goes round: where the way comes to it from within.
  const [aa, bb] = [a * a + b * b, x * a + y * b]
  const cc = x * x + y * y - WINDOWS.r ** 2
  const under = bb * bb - aa * cc
  if (aa < 1e-9 || under < 0) return far
  return ahead((-bb + Math.sqrt(under)) / aa, (p) => {
    const round = Math.atan2(p.y, p.x) - WINDOWS.round
    const turned = Math.atan2(Math.sin(round), Math.cos(round))
    return Math.abs(turned) < WINDOWS.wide && p.z > WINDOWS.from && p.z < WINDOWS.to
  })
}

/** The nearest of them that way; null where there is none. */
export function placeAt(ray: Ray): PlaceIn | null {
  const all = PLACES.map((place) => ({ place, off: offOf(place, ray) })).filter(({ off }) => off < far)
  return all.toSorted((a, b) => a.off - b.off)[0]?.place ?? null
}
