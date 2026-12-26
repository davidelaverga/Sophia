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
  const bytes = Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0))
  const [points = 0, building = 0, table = 0, chairs = 0, all = 0] = new Uint32Array(bytes.buffer, 0, 5)
  const from = 20
  return {
    points: new Uint16Array(bytes.buffer, from, points * 6),
    faces: new Uint16Array(bytes.buffer, from + points * 12, all),
    ends: [building, table, chairs, all],
  }
}
