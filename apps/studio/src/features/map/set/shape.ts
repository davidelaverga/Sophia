// The room's shape as a build carries it (tools/room-set/pack.py). Pure.

/** A point is so far from the middle of the room at the most, in metres, either way. */
export const REACH = 7

export interface Shape {
  /** Where each point is and where in the pictures: six numbers of two bytes, the last of them unused. */
  points: Uint16Array<ArrayBuffer>
  faces: Uint16Array<ArrayBuffer>
  /** Where among the faces' corners each part of it ends: the building, its table, its chairs; and then its ceiling, which
   * isn't seen from over it. */
  ends: readonly [building: number, table: number, chairs: number, ceiling: number]
}

/** Its shape, from the text a build carries it in: how many points and where each part ends, then the points and the faces. */
export function shapeOf(text: string): Shape {
  // Letter by letter in a plain loop: `Uint8Array.from` with a function takes the page 20 to 50 ms for each of the rooms.
  const letters = atob(text.trim())
  const bytes = new Uint8Array(letters.length)
  for (let i = 0; i < letters.length; i += 1) bytes[i] = letters.charCodeAt(i)
  const [points = 0, building = 0, table = 0, chairs = 0, all = 0] = new Uint32Array(bytes.buffer, 0, 5)
  const from = 20
  return {
    points: new Uint16Array(bytes.buffer, from, points * 6),
    faces: new Uint16Array(bytes.buffer, from + points * 12, all),
    ends: [building, table, chairs, all],
  }
}
