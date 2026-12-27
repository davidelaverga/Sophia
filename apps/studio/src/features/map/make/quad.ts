// A page laid over a place of the room (docs/plans/made-on-the-board.md): the four corners it has there, seen by an eye that looks a little
// down, make it narrower at one end, and the page's own transform is what does the same to it. Pure.
interface Point {
  x: number
  y: number
}
export type Quad = readonly [Point, Point, Point, Point]

/** What takes a page of `w` by `h` to these corners, from its upper left round by its upper right: the nine numbers of it. */
export function onto([a, b, c, d]: Quad, w: number, h: number): readonly number[] {
  const [dx1, dx2, sx] = [b.x - c.x, d.x - c.x, a.x - b.x + c.x - d.x]
  const [dy1, dy2, sy] = [b.y - c.y, d.y - c.y, a.y - b.y + c.y - d.y]
  const by = dx1 * dy2 - dx2 * dy1
  const [g, k] = [(sx * dy2 - dx2 * sy) / by, (dx1 * sy - sx * dy1) / by]
  return [
    (b.x - a.x + g * b.x) / w,
    (d.x - a.x + k * d.x) / h,
    a.x,
    (b.y - a.y + g * b.y) / w,
    (d.y - a.y + k * d.y) / h,
    a.y,
    g / w,
    k / h,
    1,
  ]
}
/** Where a place of the page comes to by it. */
export function at(
  [a = 1, b = 0, c = 0, d = 0, e = 1, f = 0, g = 0, h = 0, i = 1]: readonly number[],
  { x, y }: Point,
): Point {
  const by = g * x + h * y + i
  return { x: (a * x + b * y + c) / by, y: (d * x + e * y + f) / by }
}
/** As the page's sheet writes it. */
export function matrixOf([a = 1, b = 0, c = 0, d = 0, e = 1, f = 0, g = 0, h = 0, i = 1]: readonly number[]): string {
  return `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, i].map((n) => String(Number(n.toFixed(8)))).join(',')})`
}
