// Changes in a painting or a picture. Only the part that was meant is painted again and laid into the old picture, so that
// everything else stays as it was, pixel by pixel. Several parts are worked on at the same time.
import { patch, reach } from '/join.js'
import { ask, jpeg } from '/ui.js'

const PAD = 24
const load = async (b64) => {
  const i = new Image()
  i.src = jpeg(b64)
  await i.decode()
  const c = Object.assign(document.createElement('canvas'), { width: i.naturalWidth, height: i.naturalHeight })
  c.getContext('2d', { willReadFrequently: true }).drawImage(i, 0, 0)
  return c
}
const pixels = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height)
const out = (c, quality = 0.94) => c.toDataURL('image/jpeg', quality).split(',')[1]
const small = (c) => { const s = Object.assign(document.createElement('canvas'), { width: 960, height: Math.round((960 * c.height) / c.width) }); s.getContext('2d').drawImage(c, 0, 0, s.width, s.height); return s.toDataURL('image/jpeg', 0.88) }

/** `d` holds a picture (`picture64`). `at` hears where work goes on. Returns what really stands there afterwards. */
export async function changeParts(d, words, { mark = null, plain = false, product = '', page = '', conversation = '', signal, at = () => {} }) {
  const base = await load(d.picture64)
  const [W, H] = [base.width, base.height]
  const { whole, changes } = await ask('place', { picture: small(base), words, mark, conversation }, { signal })
  const paint = (more) => ask('paint', { painting: { page }, like: out(base), product, plain, ...more }, { signal })
  if (whole) {
    at([{ part: 'the whole picture', x0: 0, y0: 0, x1: 1, y1: 1 }])
    d.picture64 = (await paint({ change: changes.map((c) => c.change).join(' ') })).picture
  } else {
    const spots = changes.map((c) => ({ ...c, x0: Math.max(0, Math.min(c.x0, c.x1)), y0: Math.max(0, Math.min(c.y0, c.y1)), x1: Math.min(1, Math.max(c.x0, c.x1)), y1: Math.min(1, Math.max(c.y0, c.y1)) }))
    at(spots)
    const rects = spots.map((s) => [s.x0 * W - PAD, s.y0 * H - PAD, s.x1 * W + PAD, s.y1 * H + PAD].map((v, i) => Math.round(Math.min(i % 2 ? H : W, Math.max(0, v)))))
    const was = pixels(base)
    let left = spots
    const done = await Promise.allSettled(spots.map(async (s, i) => {
      const now = await load((await paint({ change: s.change, only: s })).picture)
      const fit = Object.assign(document.createElement('canvas'), { width: W, height: H })
      fit.getContext('2d', { willReadFrequently: true }).drawImage(now, 0, 0, W, H)
      const is = pixels(fit)
      const r = reach(was, is, rects[i], rects.filter((_, k) => k !== i), PAD)
      const piece = Object.assign(document.createElement('canvas'), { width: r[2] - r[0], height: r[3] - r[1] })
      piece.getContext('2d').putImageData(new ImageData(patch(was, is, r), piece.width, piece.height), 0, 0)
      // It is laid over what stands there now: another part may have been finished meanwhile.
      await (d.laying = (d.laying ?? Promise.resolve()).then(async () => { const all = await load(d.picture64); all.getContext('2d').drawImage(piece, r[0], r[1]); d.picture64 = out(all) }))
      left = left.filter((x) => x !== s)
      at(left)
    }))
    const wrong = done.find((x) => x.status === 'rejected')
    if (wrong && done.every((x) => x.status === 'rejected')) throw wrong.reason
  }
  at([])
  const s = await ask('seen', { picture: small(await load(d.picture64)), words: changes.map((c) => `${c.part}: ${c.change}`).join(' ') }, { signal }).catch(() => null)
  return { parts: changes.map((c) => c.part), seen: s?.seen ?? '', ok: s?.ok ?? null, problem: s?.problem ?? null }
}
