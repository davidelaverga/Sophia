// The ground a way goes over, for a map that needs no key: how high it really is, from the open terrain tiles anyone may read (Mapzen's, on
// AWS Open Data), with the way of OpenStreetMap laid over it. Only the piece of the earth the way is on is asked for. The page cuts it out of
// wood (fixtures/land/relief.ts).
import { inflateSync } from 'node:zlib'
import { pointsOf } from './see.mjs'

const TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium'
const SIDE = 256
/** As wide as it is high, and in so many points across: enough to see a valley, and few enough to be cut at once. */
const RATIO = 1.7
export const GRID = { wide: 136, tall: 80 }
/** Never finer than a town needs, and no more than a handful of tiles. */
const [FAR, NEAR, MOST] = [5, 11, 9]
/** Around the way, so much of it more. */
const MARGIN = 0.16
/** At least so many degrees across: a way through a town still has some ground around it. */
const LEAST = 0.06

/** Where a place is on the whole map, 0…1 each way. */
export const onEarth = ({ lat, lng }) => {
  const s = Math.sin((lat * Math.PI) / 180)
  return { x: (lng + 180) / 360, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) }
}
/** The piece of the map a way is on, with room around it, in the shape it is shown in. */
export function pieceOf(points) {
  const all = points.map(onEarth)
  const [xs, ys] = [all.map(({ x }) => x), all.map(({ y }) => y)]
  const [left, right, top, low] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const [across, down] = [(right - left) * (1 + 2 * MARGIN), (low - top) * (1 + 2 * MARGIN)]
  const wide = Math.max(across, down * RATIO, LEAST / 360)
  const tall = wide / RATIO
  return { x: (left + right) / 2 - wide / 2, y: (top + low) / 2 - tall / 2, wide, tall }
}
/** Which tiles that piece is on, as fine as a handful of them allows. */
export function tilesOf({ x, y, wide, tall }) {
  for (let z = NEAR; ; z -= 1) {
    const n = 2 ** z
    const [x0, x1] = [Math.floor(x * n), Math.floor((x + wide) * n)]
    const [y0, y1] = [Math.max(0, Math.floor(y * n)), Math.min(n - 1, Math.floor((y + tall) * n))]
    const many = (x1 - x0 + 1) * (y1 - y0 + 1)
    if (many > MOST && z > FAR) continue
    const all = []
    for (let ty = y0; ty <= y1; ty += 1) for (let tx = x0; tx <= x1; tx += 1) all.push({ z, x: tx, y: ty })
    return all
  }
}

/** A picture as those tiles are: eight bits each of red, green and blue, one row after another. */
export function decoded(file) {
  const parts = []
  let [wide, tall] = [0, 0]
  for (let at = 8; at < file.length;) {
    const [long, kind] = [file.readUInt32BE(at), file.toString('latin1', at + 4, at + 8)]
    const body = file.subarray(at + 8, at + 8 + long)
    if (kind === 'IHDR') {
      ;[wide, tall] = [body.readUInt32BE(0), body.readUInt32BE(4)]
      if (body[8] !== 8 || body[9] !== 2 || body[12] !== 0) throw new Error('The terrain came in another form')
    }
    if (kind === 'IDAT') parts.push(body)
    at += long + 12
  }
  const [raw, row] = [inflateSync(Buffer.concat(parts)), wide * 3]
  const out = Buffer.alloc(row * tall)
  for (let y = 0; y < tall; y += 1) {
    const how = raw[y * (row + 1)]
    for (let i = 0; i < row; i += 1) {
      const left = i < 3 ? 0 : out[y * row + i - 3]
      const above = y === 0 ? 0 : out[(y - 1) * row + i]
      const corner = i < 3 || y === 0 ? 0 : out[(y - 1) * row + i - 3]
      out[y * row + i] = raw[y * (row + 1) + 1 + i] + foretold(how, left, above, corner)
    }
  }
  return { wide, tall, rgb: out }
}
function foretold(how, left, above, corner) {
  if (how === 1) return left
  if (how === 2) return above
  if (how === 3) return (left + above) >> 1
  if (how !== 4) return 0
  const [a, b, c] = [Math.abs(above - corner), Math.abs(left - corner), Math.abs(left + above - 2 * corner)]
  if (a <= b && a <= c) return left
  return b <= c ? above : corner
}
/** How high it is there, in metres, as such a tile writes it. */
export const highIn = (rgb, i) => rgb[i] * 256 + rgb[i + 1] + rgb[i + 2] / 256 - 32_768

/** How high each point of the piece is: what is around it counts as well, so that no single peak stands out of nothing. */
export function gridOf(piece, tiles) {
  const [{ z }] = tiles
  const n = 2 ** z * SIDE
  const by = new Map(tiles.map((one) => [`${String(one.x)}/${String(one.y)}`, one.rgb]))
  const at = (px, py) => {
    const rgb = by.get(`${String(Math.floor(px / SIDE))}/${String(Math.floor(py / SIDE))}`)
    return rgb ? highIn(rgb, ((Math.floor(py) % SIDE) * SIDE + (Math.floor(px) % SIDE)) * 3) : null
  }
  const [dx, dy] = [(piece.wide * n) / GRID.wide, (piece.tall * n) / GRID.tall]
  const around = [-0.75, -0.25, 0.25, 0.75]
  return Array.from({ length: GRID.wide * GRID.tall }, (_, i) => {
    const [x, y] = [(i % GRID.wide) + 0.5, Math.floor(i / GRID.wide) + 0.5]
    const all = around.flatMap((ox) =>
      around.flatMap((oy) => at(piece.x * n + (x + ox) * dx, piece.y * n + (y + oy) * dy) ?? []),
    )
    return Math.round(all.reduce((sum, one) => sum + one, 0) / (all.length || 1))
  })
}
/** The way as it lies in that piece, 0…1 each way, from the top left; with no more points than are seen. */
export function lineIn(piece, points, most = 160) {
  const each = Math.max(1, (points.length - 1) / (most - 1))
  const many = Math.min(points.length, most)
  return Array.from({ length: many }, (_, i) => {
    const { x, y } = onEarth(points[Math.min(points.length - 1, Math.round(i * each))])
    return [(x - piece.x) / piece.wide, (y - piece.y) / piece.tall].map((v) => Number(v.toFixed(4)))
  })
}

/** Kept for as long as the program runs: the ground doesn't change, and the archive is everyone's. */
const kept = new Map()
export const reliefer = ({ get = fetch, note = () => {} } = {}) => {
  async function tile(is, signal) {
    const key = `${String(is.z)}/${String(is.x)}/${String(is.y)}`
    if (!kept.has(key)) {
      const until = signal ? AbortSignal.any([signal, AbortSignal.timeout(9000)]) : AbortSignal.timeout(9000)
      const r = await get(`${TILES}/${key}.png`, { signal: until })
      if (!r.ok) throw new Error(`terrain ${String(r.status)}`)
      kept.set(key, decoded(Buffer.from(await r.arrayBuffer())).rgb)
    }
    return { ...is, rgb: kept.get(key) }
  }
  /** The ground a way is on, with the places of that day; those are its two ends where none are told. Nothing where there is nowhere to show, or the
   * ground did not come: the way can still be told. */
  return async (line, signal, marks = []) => {
    const points = pointsOf(line)
    const all = [...points, ...marks]
    if (all.length < 2) return null
    const piece = pieceOf(all)
    try {
      const tiles = await Promise.all(tilesOf(piece).map((one) => tile(one, signal)))
      return {
        ...GRID,
        high: gridOf(piece, tiles),
        line: lineIn(piece, points),
        marks: lineIn(piece, marks.length > 0 ? marks : [points[0], points.at(-1)]),
      }
    } catch (error) {
      if (signal?.aborted) throw error
      note(`The ground did not come: ${error.message}`)
      return null
    }
  }
}
