// The room's shape as a build carries it (tools/room-set/pack.py). Pure.

/** A point is so far from the middle of the room at the most, in metres, either way. */
export const REACH = 7

export interface Shape {
  /** Where each point is and where in the pictures: six numbers of two bytes, the last of them unused. */
  points: Uint16Array<ArrayBuffer>
  faces: Uint16Array<ArrayBuffer>
  /** How many of the faces' corners there are before its ceiling's, which isn't seen from over it. */
  open: number
}

/** Its shape, from the text a build carries it in: how many points and faces' corners, then the ones and the others. */
export function shapeOf(text: string): Shape {
  const bytes = Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0))
  const [points = 0, corners = 0, open = corners] = new Uint32Array(bytes.buffer, 0, 3)
  const from = 12
  return {
    points: new Uint16Array(bytes.buffer, from, points * 6),
    faces: new Uint16Array(bytes.buffer, from + points * 12, corners),
    open,
  }
}
