// Finds a picture for one slot: several photos from Wikipedia and Commons, someone looks at them, and only a scene that no photo shows is drawn.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const AGENT = 'explain-test/1.0 (small local test page)'
// Whole words only: a harbor seal, a maple and a silicon wafer are photos like any other.
const SKIP = /\.(svg|tiff?|pdf)\b|(?<![a-z])((icon|logo|map|flag|signature|diagram)s?|seal of|coat of arms)(?![a-z])/i
export const skipped = (title) => SKIP.test(title.replaceAll('_', ' '))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const plain = (html) => String(html ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim().slice(0, 80)

/** Wikimedia is asked one thing at a time, and again a little later when it is busy. */
let line = Promise.resolve()
function gently(url) {
  const mine = line.then(async () => {
    for (const pause of [0, 1500, 4000]) {
      await wait(pause)
      const r = await globalThis.fetch(url, { headers: { 'user-agent': AGENT }, signal: AbortSignal.timeout(8000) }).catch(() => null)
      if (r?.ok) return r
      if (r && r.status !== 429 && r.status < 500) return null
    }
    throw new Error('Wikimedia is too busy')
  })
  line = mine.catch(() => {})
  return mine
}
async function query(host, params) {
  const r = await gently(`https://${host}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params })}`)
  const j = r ? await r.json() : {}
  return (j.query?.pages ?? []).sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
}
const INFO = { prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName|ImageDescription', iiurlwidth: '500' }
const asFound = (p) => {
  const i = p.imageinfo?.[0]
  if (!i?.mime?.startsWith('image/') || skipped(p.title)) return []
  const m = i.extmetadata ?? {}
  return [{ title: `${p.title.replace(/^File:/, '')}. ${plain(m.ImageDescription?.value)}`, thumb: i.thumburl ?? i.url, page: i.descriptionurl, credit: [plain(m.Artist?.value), plain(m.LicenseShortName?.value)].filter(Boolean).join(', ') }]
}
/** Up to eight photos: the pictures of the best articles, then Commons. One side failing does not lose the other. */
async function search(words) {
  const [articles, commons] = await Promise.all([
    query('en.wikipedia.org', { generator: 'search', gsrsearch: words, gsrlimit: '4', prop: 'pageimages', piprop: 'name' }).then((pages) => {
      const names = pages.flatMap((p) => (p.pageimage && !skipped(p.pageimage) ? [`File:${p.pageimage}`] : []))
      return names.length ? query('commons.wikimedia.org', { titles: names.join('|'), ...INFO }) : []
    }).catch((e) => e),
    query('commons.wikimedia.org', { generator: 'search', gsrsearch: `${words} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '8', ...INFO }).catch((e) => e),
  ])
  if (articles instanceof Error && commons instanceof Error) throw articles
  const all = [articles, commons].filter(Array.isArray).flatMap((l) => l.flatMap(asFound))
  return all.filter((f, i) => all.findIndex((g) => g.page === f.page) === i).slice(0, 8)
}
async function withPictures(found) {
  const got = await Promise.all(found.map(async (f) => {
    // One that does not arrive is left out; the others are still worth a look.
    try {
      const r = await gently(f.thumb)
      return r ? { ...f, bytes: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') ?? 'image/jpeg' } : null
    } catch { return null }
  }))
  return got.filter(Boolean).map((f) => ({ ...f, data: `data:${f.type};base64,${f.bytes.toString('base64')}` }))
}

/** A picture address from a search result is only followed to a public web host, and only a picture of normal size is kept. */
async function fromWeb(found) {
  const got = await Promise.all(found.slice(0, 6).map(async (f) => {
    try {
      const u = new URL(f.thumb)
      if (u.protocol !== 'https:' || u.port || !/\.[a-z]{2,}$/i.test(u.hostname) || /\.(local|internal|lan|home|localhost)$/i.test(u.hostname)) return null
      const r = await globalThis.fetch(u, { headers: { 'user-agent': AGENT }, redirect: 'error', signal: AbortSignal.timeout(8000) })
      const type = r.headers.get('content-type')?.split(';')[0] ?? ''
      if (!r.ok || !/^image\/(jpeg|png|webp)$/.test(type) || Number(r.headers.get('content-length')) > 6e6) return null
      const bytes = Buffer.from(await r.arrayBuffer())
      return bytes.length > 2000 && bytes.length < 6e6 ? { ...f, bytes, type } : null
    } catch { return null }
  }))
  return got.filter(Boolean).map((f) => ({ ...f, data: `data:${f.type};base64,${f.bytes.toString('base64')}` }))
}

export function photos({ core, dir, find = async (words) => withPictures(await search(words)), web = async (words) => fromWeb(await core.images(words)) }) {
  mkdirSync(dir, { recursive: true })
  const usedIn = new Map() // question -> pages of the photos it already shows, so none appears twice
  const running = new Map()
  const name = (o) => createHash('sha256').update(JSON.stringify([o.query, o.line])).digest('hex').slice(0, 16)
  async function get(o) {
    const id = name(o)
    const kept = join(dir, `${id}.json`)
    if (!usedIn.has(o.question)) usedIn.set(o.question, new Set())
    const used = usedIn.get(o.question)
    if (existsSync(kept)) {
      const was = JSON.parse(readFileSync(kept, 'utf8'))
      if (was.page) used.add(was.page)
      return { ...was, kept: true }
    }
    const s = performance.now()
    const save = (bytes, about) => {
      writeFileSync(join(dir, `${id}.jpg`), bytes)
      const out = { src: `/pictures/${id}.jpg`, ...about, ms: Math.round(performance.now() - s) }
      writeFileSync(kept, JSON.stringify(out))
      return { ...out, notes }
    }
    const notes = []
    const note = (what, ms) => { notes.push({ what, ms }); console.log(what) }
    let words = o.query
    let last = null
    let busy = false
    for (const round of [1, 2]) {
      // The second search goes to the open web: products and new things are rarely on Wikimedia.
      const found = await (round === 1 ? find : web)(words).catch((e) => { note(`${o.query}: ${e.message}`); busy = true; return [] })
      for (;;) {
        const fresh = found.filter((f) => !used.has(f.page))
        last = await core.choose({ ...o, found: fresh })
        const f = last.choice ? fresh[last.choice - 1] : null
        note(`${o.query}: ${f ? `chose ${f.title.slice(0, 60)}` : 'none fits'} of ${fresh.length}. ${last.seen}`, last.ms)
        if (!f) break
        // Another place on the page may have taken it meanwhile; then one of the others is chosen.
        if (used.has(f.page)) continue
        used.add(f.page)
        return save(f.bytes, { made: false, credit: f.credit, page: f.page })
      }
      // A scene is drawn right away; only for a real thing is a second search worth the wait.
      if (last.kind === 'scene' ) break
      words = last.again || words
    }
    if (last.kind !== 'scene' || !last.draw) return { none: true, busy, notes, ms: Math.round(performance.now() - s) }
    let wish = last.draw
    for (const round of [1, 2]) {
      const bytes = await core.draw(wish)
      const r = await core.right({ words: last.draw, line: o.line, picture: `data:image/jpeg;base64,${bytes.toString('base64')}` })
      note(`${o.query}: drew a scene, ${r.ok ? 'it is right' : `not right: ${r.problem}`}`)
      if (r.ok) return save(bytes, { made: true })
      if (round === 1) wish = `${last.draw} Avoid this: ${r.problem}`
    }
    return { none: true, notes, ms: Math.round(performance.now() - s) }
  }
  /** One answer per slot, however often the page asks. */
  return (o) => {
    const id = name(o)
    if (!running.has(id)) running.set(id, get(o).finally(() => setTimeout(() => running.delete(id), 1000)))
    return running.get(id)
  }
}
