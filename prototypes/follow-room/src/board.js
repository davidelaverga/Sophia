// The board: pictures, the changes laid over them, and the work going on. Knows nothing about buttons or the voice.
import { patch, reach } from './join.js'

export const W = 1536
export const H = 1024
const PAD = 28
export const WHOLE = 'the whole picture' // the name of a change to all of it

export const board = {
  pictures: new Map(), // letter -> picture
  chosen: null, // the letter of the picture they decided for
  large: null, // the letter shown large, or null for all side by side
  selected: [], // parts of the large picture
  pointer: null, // { x, y } on the large picture
  trail: [], // parts the pointer rested on: { name, at }
}
const seen = new Set()
/** Calls back after anything on the board changed. */
export const onChange = (f) => seen.add(f)
export const changed = () => seen.forEach((f) => f())

export const canvas = (w = W, h = H) => Object.assign(document.createElement('canvas'), { width: w, height: h })
const area = (b) => Math.max(0, b.x1 - b.x0) * Math.max(0, b.y1 - b.y0)
const shared = (a, b) => area({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) })
/** The smallest thing under a point. */
export const under = (p, at) => p.parts.filter((b) => at.x >= b.x0 && at.x <= b.x1 && at.y >= b.y0 && at.y <= b.y1).sort((a, b) => area(a) - area(b))[0]
const jpeg = (c, quality = 0.95) => c.toDataURL('image/jpeg', quality).split(',')[1]
export const small = (c) => {
  const s = canvas(768, 512)
  s.getContext('2d').drawImage(c, 0, 0, 768, 512)
  return s.toDataURL('image/jpeg', 0.9)
}

export async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({ error: 'No answer from the local server.' }))
  if (!r.ok) throw new Error(j.error)
  return j
}
async function load(b64) {
  const img = new Image()
  img.src = `data:image/jpeg;base64,${b64}`
  await img.decode()
  const c = canvas()
  c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, W, H)
  return c
}
/** A picture from the server: early looks first, then the finished one. */
async function make(body, look) {
  const r = await fetch('/api/drawing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!r.ok) throw new Error((await r.json()).error)
  let buf = ''
  let done = null
  const dec = new TextDecoder()
  const take = async (l) => {
    const e = JSON.parse(l)
    if (e.error) throw new Error(e.error)
    if (e.look) look(await load(e.look), e.ms)
    if (e.done) done = { picture: await load(e.done), ms: e.ms }
  }
  for await (const c of r.body) {
    buf += dec.decode(c, { stream: true })
    const all = buf.split('\n')
    buf = all.pop()
    for (const l of all) if (l) await take(l)
  }
  if (!done) throw new Error('No finished picture came back.')
  return done
}

function lay(c, p, without = null) {
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(p.base, 0, 0)
  for (const l of p.layers) if (l !== without) g.drawImage(l.patch, l.rect[0], l.rect[1])
}
function compose(p) {
  lay(p.now, p)
  changed()
}
async function findParts(p, note) {
  const of = p.base
  try {
    const r = await post('/api/parts', { picture: small(p.now) })
    if (p.base !== of) return
    p.parts = r.parts
    note(`Found ${r.parts.length} parts in ${p.letter}`, { ms: r.ms })
    changed()
  } catch (e) {
    note(`Could not find the parts of ${p.letter}: ${e.message}`)
  }
}

const given = new Set()
/** The picture is still on the board, and not another one with its letter. */
export const on = (p) => board.pictures.get(p.letter) === p
/** Takes a picture off the board. What is being made for it is given up. */
export function remove(p) {
  board.pictures.delete(p.letter)
  for (const j of p.jobs) j.stopped = true
  p.jobs = []
}

/** Draws one new picture, or a variation of one on the board. */
export async function draw({ title, description, like }, note) {
  // A letter that was taken off is only given again when no other is left: they may still talk about the old one.
  const free = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter((l) => !board.pictures.has(l))
  const letter = free.find((l) => !given.has(l)) ?? free[0]
  if (!letter) throw new Error('The board is full.')
  given.add(letter)
  const p = { letter, title, status: 'being drawn', base: null, now: canvas(), layers: [], jobs: [], parts: [], earlier: [] }
  const source = board.pictures.get(like)
  board.pictures.set(letter, p)
  changed()
  let ended
  p.ended = new Promise((f) => { ended = f })
  try {
    if (source && !source.base) await source.ended
    if (source && !source.base) throw new Error(`the picture ${like} that it builds on is not there`)
    if (!on(p)) return p
    const x = await make({ words: description, from: source?.base ? jpeg(source.now) : null }, (look, ms) => {
      p.now.getContext('2d').drawImage(look, 0, 0)
      p.status = 'first look'
      note(`First look at ${letter}`, { ms })
      changed()
    })
    p.base = x.picture
    p.first = x.picture
    p.status = 'ready'
    compose(p)
    note(`Picture ${letter} finished (${title})`, { ms: x.ms })
    if (on(p)) findParts(p, note)
  } catch (e) {
    p.status = 'failed'
    changed()
    throw e
  } finally { ended() }
  return p
}

function roomier(b) {
  const w = Math.max(0.05, 0.25 * (b.x1 - b.x0))
  const h = Math.max(0.05, 0.25 * (b.y1 - b.y0))
  return { ...b, x0: Math.max(0, b.x0 - w), y0: Math.max(0, b.y0 - h), x1: Math.min(1, b.x1 + w), y1: Math.min(1, b.y1 + h) }
}

/** Looks at a finished picture and says whether it shows what was asked for: { ok, problem }. */
export async function check(p, asked, part, note) {
  const at = p.parts.find((q) => q.name === part)
  const r = await post('/api/check', { picture: small(p.now), asked, at: at ?? null })
  note(r.ok ? `Looked at ${p.letter}: it shows what was asked` : `Looked at ${p.letter}: not right. ${r.problem}`, { ms: r.ms })
  return r
}

/** Changes one part. Parts far apart run together; a change that would touch the same spot waits for the first.
 * `instead` is a finished change that went wrong: this one starts from the picture without it and takes its place. */
export async function changePart(p, { change, ...asked }, note, instead = null) {
  // A second try at the same part gets more room: the first area may have been the reason it went wrong.
  const part = p.layers.some((l) => l.part === asked.part) ? roomier(asked) : asked
  for (const j of p.jobs) if (j.part === part.part) j.stopped = true // a correction replaces the running change
  p.jobs = p.jobs.filter((j) => !j.stopped)
  const ahead = p.jobs.filter((j) => shared(j, part) > 0.25 * Math.min(area(j), area(part)))
  const start = [part.x0 * W - PAD, part.y0 * H - PAD, part.x1 * W + PAD, part.y1 * H + PAD].map((v, i) => Math.round(Math.min(i % 2 ? H : W, Math.max(0, v))))
  const job = { ...part, change, instead, rect: start, look: null, stopped: false, waiting: ahead.length > 0 }
  return work(p, job, ahead, async () => {
    const before = canvas()
    lay(before, p, instead)
    const x = await make({ from: jpeg(before), part, words: change }, (look, ms) => {
      if (job.stopped) return
      job.look = look
      note(`First look at ${part.part}`, { ms })
      changed()
    })
    if (job.stopped) return
    const all = (c) => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H)
    const was = all(before)
    const is = all(x.picture)
    const taken = p.jobs.filter((j) => j !== job && !ahead.includes(j)).map((j) => j.rect)
    const rect = reach(was, is, start, taken, PAD)
    const [x0, y0, x1, y1] = rect
    if (rect.some((v, i) => v !== start[i])) note(`Gave ${part.part} more room, so nothing is cut off`)
    const bytes = patch(was, is, rect)
    const c = canvas(x1 - x0, y1 - y0)
    c.getContext('2d').putImageData(new ImageData(bytes, x1 - x0, y1 - y0), 0, 0)
    const layer = { part: part.part, change, rect, patch: c }
    p.layers = [...p.layers.filter((l) => l !== instead), layer]
    job.there = () => [p, ...p.earlier].some((x) => x.layers.includes(layer))
    // The next change to this part starts from the room it takes now, not from the room it had before.
    const box = { x0: Math.min(part.x0, (x0 + PAD) / W), y0: Math.min(part.y0, (y0 + PAD) / H), x1: Math.max(part.x1, (x1 - PAD) / W), y1: Math.max(part.y1, (y1 - PAD) / H) }
    p.parts = [...p.parts.filter((q) => q.name !== part.part), { name: part.part, ...box }]
    note(`Changed ${part.part} in ${p.letter}`, { ms: x.ms, change })
  })
}

/** Redraws the whole picture in place, after the changes that are still running. */
export function changeWhole(p, change, note) {
  const job = { part: WHOLE, change, x0: 0, y0: 0, x1: 1, y1: 1, rect: [0, 0, W, H], look: null, stopped: false, waiting: p.jobs.length > 0 }
  return work(p, job, [...p.jobs], async () => {
    const x = await make({ from: jpeg(p.now), whole: true, words: change }, (look, ms) => {
      if (job.stopped) return
      job.look = look
      note(`First look at all of ${p.letter}`, { ms })
      changed()
    })
    if (job.stopped) return
    p.earlier.push({ base: p.base, layers: p.layers, parts: p.parts, change: p.whole })
    Object.assign(p, { base: x.picture, layers: [], whole: change })
    job.there = () => [p, ...p.earlier].some((y) => y.base === x.picture)
    note(`Changed all of ${p.letter}`, { ms: x.ms, change })
    findParts(p, note)
  })
}

/** Runs a change. Returns false if it was stopped, or else `there()`, which says whether it is still in the picture. */
async function work(p, job, ahead, go) {
  p.jobs.push(job)
  changed()
  job.ended = (async () => {
    await Promise.all(ahead.map((j) => j.ended.catch(() => {})))
    job.waiting = false
    if (!job.stopped) await go()
  })()
  try {
    await job.ended
  } finally {
    p.jobs = p.jobs.filter((j) => j !== job)
    compose(p)
  }
  return job.stopped ? false : { there: job.there }
}

/** Undoes one finished change. A second try at it that is running is given up too. */
export function undoLayer(p, layer) {
  for (const j of p.jobs) if (j.instead === layer) j.stopped = true
  p.jobs = p.jobs.filter((j) => !j.stopped)
  p.layers = p.layers.filter((l) => l !== layer)
  compose(p)
  return [layer.part]
}
/** Undoes finished changes and stops running ones. No names: the latest. Returns the names it took back. */
export function takeBack(p, names) {
  const latest = p.jobs.at(-1) ?? p.layers.at(-1)
  const wanted = names.length ? names : latest ? [latest.part] : [WHOLE]
  const done = []
  for (const name of wanted) {
    const job = p.jobs.find((j) => j.part === name)
    const layer = p.layers.findLast((l) => l.part === name)
    if (job) {
      job.stopped = true
      if (job.instead) p.layers = p.layers.filter((l) => l !== job.instead) // the first try goes with the second
    }
    else if (layer) p.layers = p.layers.filter((l) => l !== layer)
    else if (name === WHOLE && p.earlier.length) {
      // What was changed in a part after that was drawn on the new picture, so it goes too, and is named.
      done.push(name, ...p.layers.map((l) => l.part))
      for (const j of p.jobs) { j.stopped = true; done.push(j.part) }
      const { base, layers, parts, change } = p.earlier.pop()
      Object.assign(p, { base, layers, parts, whole: change })
      continue
    } else continue
    done.push(name)
  }
  p.jobs = p.jobs.filter((j) => !j.stopped)
  if (p.base) compose(p)
  return [...new Set(done)]
}

/** What the deciding step gets to know, in words. */
export function describe(handled) {
  const now = performance.now()
  return {
    shownLarge: board.large,
    chosen: board.chosen,
    pictures: [...board.pictures.values()].map((p) => ({
      letter: p.letter, title: p.title, status: p.status,
      parts: p.parts.map((q) => ({ name: q.name, box: [q.x0, q.y0, q.x1, q.y1].map((v) => +v.toFixed(3)) })),
      beingChanged: p.jobs.map((j) => `${j.part}: ${j.change}`),
      changesMade: [...p.earlier.slice(1).map((e) => e.change), ...(p.earlier.length ? [p.whole] : [])].map((c) => `${WHOLE}: ${c}`).concat(p.layers.map((l) => `${l.part}: ${l.change}`)),
    })),
    selected: board.selected.map((q) => ({ name: q.name, box: [q.x0, q.y0, q.x1, q.y1].map((v) => +v.toFixed(3)) })),
    pointedAt: board.trail.filter((t) => now - t.at < 12000).map((t) => t.name),
    pointer: board.pointer && { x: +board.pointer.x.toFixed(2), y: +board.pointer.y.toFixed(2) },
    alreadyHandled: handled.slice(-8),
  }
}
/** The pictures as they are, for the notes of a session. */
export const keep = () => [...board.pictures.values()].filter((p) => p.base).flatMap((p) => [{ name: `${p.letter}-first`, jpeg: jpeg(p.first, 0.85) }, { name: `${p.letter}-now`, jpeg: jpeg(p.now, 0.85) }])
