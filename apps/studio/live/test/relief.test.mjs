import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { test } from 'node:test'
import { decoded, GRID, highIn, lineIn, onEarth, pieceOf, reliefer, tilesOf } from '../relief.mjs'

/** A tile as the archive gives it, each row foretold in another of the five ways. */
function tile(highOf, side = 256) {
  const raw = []
  const row = (y) => Array.from({ length: side }, (_, x) => rgbOf(highOf(x, y))).flat()
  for (let y = 0; y < side; y += 1) {
    const [is, before, how] = [row(y), y === 0 ? Array(side * 3).fill(0) : row(y - 1), y % 5]
    raw.push(how)
    for (const [i, v] of is.entries()) {
      const [a, b, c] = [is[i - 3] ?? 0, before[i], i < 3 ? 0 : before[i - 3]]
      const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)]
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      raw.push((v - [0, a, b, (a + b) >> 1, paeth][how] + 256) % 256)
    }
  }
  const chunk = (kind, body) => {
    const out = Buffer.alloc(body.length + 12)
    out.writeUInt32BE(body.length)
    out.write(kind, 4, 'latin1')
    body.copy(out, 8)
    return out
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(side)
  head.writeUInt32BE(side, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.alloc(8),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.from(raw))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
const rgbOf = (high) => [Math.floor((high + 32_768) / 256), (high + 32_768) % 256, 0]

test('a tile is read as it was written, whichever way its rows were foretold', () => {
  const highOf = (x, y) => x * 7 - y * 3 - 40
  const { wide, tall, rgb } = decoded(tile(highOf, 32))
  assert.deepEqual([wide, tall], [32, 32])
  for (const [x, y] of [
    [0, 0],
    [31, 1],
    [5, 2],
    [17, 3],
    [30, 4],
    [31, 31],
  ])
    assert.equal(highIn(rgb, (y * 32 + x) * 3), highOf(x, y), `${String(x)}, ${String(y)}`)
})

test('the way lies whole in its piece of the earth, with room around it', () => {
  const points = [
    { lat: 44.41, lng: 8.93 },
    { lat: 44.7, lng: 11 },
    { lat: 43.6, lng: 13.5 },
  ]
  const piece = pieceOf(points)
  assert.ok(Math.abs(piece.wide / piece.tall - 1.7) < 1e-9)
  for (const [x, y] of lineIn(piece, points)) assert.ok(x > 0.09 && x < 0.91 && y > 0.09 && y < 0.91)
  const tiles = tilesOf(piece)
  assert.ok(tiles.length <= 9)
  const n = 2 ** tiles[0].z
  for (const at of points.map(onEarth))
    assert.ok(tiles.some((one) => one.x === Math.floor(at.x * n) && one.y === Math.floor(at.y * n)))
})

test('a way through one street still has some ground around it, and no tile is finer than there is', () => {
  const piece = pieceOf([
    { lat: 44.41, lng: 8.93 },
    { lat: 44.411, lng: 8.931 },
  ])
  assert.ok(piece.wide * 360 >= 0.0599)
  assert.ok(tilesOf(piece).every(({ z }) => z <= 11))
})

test('the ground comes with the way on it; where it doesn’t come, nothing is made up', async () => {
  const line = 'ku~nGgmpu@owv@_seKf}rE_rsNfnuG'
  const asked = []
  const file = tile(() => 120)
  const is = await reliefer({
    get: async (url) => {
      asked.push(url)
      return { ok: true, arrayBuffer: async () => file }
    },
  })(line)
  assert.ok(asked.length > 0 && asked.length <= 9)
  assert.ok(asked.every((url) => /\/terrarium\/\d+\/\d+\/\d+\.png$/u.test(url)))
  assert.equal(is.high.length, GRID.wide * GRID.tall)
  assert.ok(is.high.every((high) => high === 120))
  // Its places are the ends of the way, unless others are told.
  assert.deepEqual(is.marks, [is.line[0], is.line.at(-1)])
  assert.equal(await reliefer()(''), null)
  const gone = reliefer({ get: async () => ({ ok: false, status: 503 }) })
  assert.equal(await gone('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), null)
})
