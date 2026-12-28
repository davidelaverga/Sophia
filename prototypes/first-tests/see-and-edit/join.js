/** Cuts what really changed out of a redrawn picture, as a patch to lay over the original. The small overall colour
 * drift of a redraw is measured on pixels that did not really change and removed. Where nothing changed the patch is
 * see-through, so patches of several parts can lie on one picture, in any order, and each can be lifted off again.
 * `before` and `after` are ImageData of one size; `rect` is [x0, y0, x1, y1]. Returns the bytes of the rect. */
const SAME = 14
const CELL = 32
const FADE = 16

export function patch(before, after, rect) {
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
  const w = rx1 - rx0
  const out = new Uint8ClampedArray(w * (ry1 - ry0) * 4)
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      const i = y * W + x
      const cover = soft[i] * edge(x, rx0, rx1, W) * edge(y, ry0, ry1, H)
      if (cover <= 0) continue
      const o = ((y - ry0) * w + x - rx0) * 4
      for (let q = 0; q < 3; q++) out[o + q] = a[i * 4 + q] - drift(x, y, q)
      out[o + 3] = cover * 255
    }
  }
  return out
}

/** The area to take from a redrawn picture: the one asked for, made larger where the change runs on past its edge,
 * so that nothing is cut off. It never enters `taken`, the areas other changes are using, and stays as asked for when
 * the redraw changed so much that following it would replace most of the picture. All areas are [x0, y0, x1, y1]. */
const STEP = 8
export function reach(before, after, rect, taken = [], margin = 28) {
  const { width: W, height: H, data: b } = before
  const a = after.data
  const gw = Math.ceil(W / STEP)
  const gh = Math.ceil(H / STEP)
  const inside = (r, x, y) => (x + 1) * STEP > r[0] && x * STEP < r[2] && (y + 1) * STEP > r[1] && y * STEP < r[3]
  const isNew = (x, y) => {
    let n = 0
    let all = 0
    for (let v = y * STEP; v < Math.min(H, (y + 1) * STEP); v += 2) {
      for (let u = x * STEP; u < Math.min(W, (x + 1) * STEP); u += 2) {
        const p = (v * W + u) * 4
        all++
        if (Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]), Math.abs(a[p + 2] - b[p + 2])) > 2 * SAME) n++
      }
    }
    return n > all / 3
  }
  const known = new Uint8Array(gw * gh) // 1 once looked at
  const next = []
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (inside(rect, x, y)) { known[y * gw + x] = 1; if (isNew(x, y)) next.push([x, y]) }
  const out = [...rect]
  let more = 0
  while (next.length) {
    const [cx, cy] = next.pop()
    for (let y = Math.max(0, cy - 1); y <= Math.min(gh - 1, cy + 1); y++) {
      for (let x = Math.max(0, cx - 1); x <= Math.min(gw - 1, cx + 1); x++) {
        if (known[y * gw + x]) continue
        known[y * gw + x] = 1
        if (taken.some((r) => inside(r, x, y)) || !isNew(x, y)) continue
        next.push([x, y])
        more++
        out[0] = Math.min(out[0], x * STEP - margin)
        out[1] = Math.min(out[1], y * STEP - margin)
        out[2] = Math.max(out[2], (x + 1) * STEP + margin)
        out[3] = Math.max(out[3], (y + 1) * STEP + margin)
      }
    }
  }
  const asked = (rect[2] - rect[0]) * (rect[3] - rect[1])
  if (more * STEP * STEP > Math.max(asked, 0.12 * W * H)) return rect
  return [Math.max(0, out[0]), Math.max(0, out[1]), Math.min(W, out[2]), Math.min(H, out[3])]
}

/** Fades the last pixels of the area, except where the area ends with the picture. */
function edge(at, from, to, size) {
  const a = from === 0 ? 1 : (at - from) / FADE
  const b = to === size ? 1 : (to - 1 - at) / FADE
  return Math.min(1, a, b)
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
        // At the border only the pixels that exist count, so a change there is not faded out.
        if (k >= 0) to[o + k * step] = sum / (Math.min(len - 1, k + r) - Math.max(0, k - r) + 1)
      }
    }
    from = to
  }
  return from
}
