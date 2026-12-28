/** Joins a changed picture to the original. Outside the area every pixel stays the original's. Inside, the small
 * overall colour drift of a redraw is measured on pixels that did not really change, removed, and only what changed
 * is taken over. `before` and `after` are ImageData of one size; `rect` is [x0, y0, x1, y1]. */
const SAME = 14
const CELL = 32

export function join(before, after, rect) {
  const { width: W, height: H, data: b } = before
  const a = after.data
  const [rx0, ry0, rx1, ry1] = rect
  const diff = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) {
    const p = i * 4
    diff[i] = Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]), Math.abs(a[p + 2] - b[p + 2]))
  }
  const drift = driftOf(a, b, diff, W, H)
  const seen = new Float32Array(W * H)
  for (let y = Math.max(1, ry0); y < Math.min(H - 1, ry1); y++) {
    for (let x = Math.max(1, rx0); x < Math.min(W - 1, rx1); x++) {
      const i = y * W + x
      if (diff[i] <= SAME) continue
      let near = 0
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if (diff[i + v * W + u] > SAME) near++
      if (near >= 5) seen[i] = 1
    }
  }
  const soft = blur(blur(seen, 10, W, H).map((v) => (v > 1e-4 ? 1 : 0)), 7, W, H)
  const out = new Uint8ClampedArray(b)
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      const i = y * W + x
      const w = soft[i]
      if (w <= 0) continue
      for (let q = 0; q < 3; q++) out[i * 4 + q] = b[i * 4 + q] * (1 - w) + (a[i * 4 + q] - drift(x, y, q)) * w
    }
  }
  return out
}

function driftOf(a, b, diff, W, H) {
  const gw = Math.ceil(W / CELL)
  const gh = Math.ceil(H / CELL)
  const n = new Float64Array(gw * gh)
  const s = new Float64Array(gw * gh * 3)
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = y * W + x
      if (diff[i] > SAME) continue
      const c = Math.floor(y / CELL) * gw + Math.floor(x / CELL)
      n[c]++
      for (let q = 0; q < 3; q++) s[c * 3 + q] += a[i * 4 + q] - b[i * 4 + q]
    }
  }
  const d = new Float64Array(gw * gh * 3)
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let w = 1e-9
      const t = [0, 0, 0]
      for (let v = 0; v < gh; v++) {
        for (let u = 0; u < gw; u++) {
          const k = Math.exp(-((u - x) ** 2 + (v - y) ** 2) / 12.5)
          w += k * n[v * gw + u]
          for (let q = 0; q < 3; q++) t[q] += k * s[(v * gw + u) * 3 + q]
        }
      }
      for (let q = 0; q < 3; q++) d[(y * gw + x) * 3 + q] = t[q] / w
    }
  }
  return (x, y, q) => {
    const fx = Math.min(gw - 1, Math.max(0, x / CELL - 0.5))
    const fy = Math.min(gh - 1, Math.max(0, y / CELL - 0.5))
    const x0 = Math.floor(fx)
    const y0 = Math.floor(fy)
    const x1 = Math.min(gw - 1, x0 + 1)
    const y1 = Math.min(gh - 1, y0 + 1)
    const at = (X, Y) => d[(Y * gw + X) * 3 + q]
    const top = at(x0, y0) * (1 - fx + x0) + at(x1, y0) * (fx - x0)
    const low = at(x0, y1) * (1 - fx + x0) + at(x1, y1) * (fx - x0)
    return top * (1 - fy + y0) + low * (fy - y0)
  }
}

/** Box blur, once along each direction. */
function blur(src, r, W, H) {
  let from = src
  for (const [step, len, lines, next] of [[1, W, H, W], [W, H, W, 1]]) {
    const to = new Float32Array(W * H)
    for (let l = 0; l < lines; l++) {
      const o = l * next
      let sum = 0
      for (let k = -r; k < len; k++) {
        if (k + r < len) sum += from[o + (k + r) * step]
        if (k - r - 1 >= 0) sum -= from[o + (k - r - 1) * step]
        if (k >= 0) to[o + k * step] = sum / (2 * r + 1)
      }
    }
    from = to
  }
  return from
}
