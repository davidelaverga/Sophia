// What the board's own program made (prototypes/board, `runs/last.json`), as records of a service (results.mjs): designs, prototypes, reports and packages, as soon as they are
// there. A page and a picture get an address by what they are, so the same one always has the same, and another one never has it.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, unwatchFile, watchFile } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { filesOf, FOLDER, listsOf } from '../fixtures/live-board-pack.ts'

const sha = (is) => createHash('sha256').update(is).digest('hex')
const RUNS =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox allow-scripts"
const TYPES = { html: 'text/html; charset=utf-8', jpg: 'image/jpeg', zip: 'application/zip' }
const SIZE = { width: 1280, height: 800 }
/** As much of it as a line of a record may have. */
const short = (is, most) => (is.length > most ? `${is.slice(0, most - 1).trimEnd()}…` : is)
const refOf = (id, revision, candidateSha = null) => ({
  id: `board/${id}`,
  revision: String(revision),
  selection: null,
  sourceSha: null,
  candidateSha,
})

/** Its pages and pictures, by what they are. */
export class Pages {
  all = new Map()
  /** `from`: where they are served, without a stroke at its end. */
  constructor(from) {
    this.from = from
  }
  /** `name`: what it is called where one takes it along. */
  puts(bytes, type, name = null) {
    const id = sha(bytes)
    this.all.set(`${id}.${type}`, { bytes, type, name })
    return { url: `${this.from}/${id}.${type}`, sha256: id }
  }
  handles(name, res) {
    const one = this.all.get(name)
    if (!one) return false
    res
      .writeHead(200, {
        'content-type': TYPES[one.type],
        'content-security-policy': RUNS,
        'cache-control': 'max-age=3600',
        'x-content-type-options': 'nosniff',
        ...(one.name && { 'content-disposition': `attachment; filename="${one.name}.${one.type}"` }),
      })
      .end(one.bytes)
    return true
  }
}

/** How a piece's page is put together, by the board's own kit. */
export async function builderOf(board) {
  const from = (name) => import(pathToFileURL(join(board, name)).href)
  const [kit, { LOOK: look }] = [await from('kit.mjs'), await from('public/look.mjs')]
  const fonts = JSON.parse(readFileSync(join(board, 'fonts/list.json'), 'utf8'))
  const at = (file) => `data:font/woff2;base64,${readFileSync(join(board, 'fonts', file)).toString('base64')}`
  return ({ body, places, cuts }, title) => {
    const parts3d = kit.is3d(body) ? readFileSync(join(board, 'public/kit3d.js'), 'utf8') : ''
    return kit.frame({ look, body, fonts, at, title, places, cuts, parts3d })
  }
}

const kept = (piece, kind, versions) => ({
  schema: 1,
  kind,
  id: `board-${piece.id}`,
  name: short(piece.title, 600),
  versions,
  rests: null,
})
function checkOf({ fresh, unchecked, ways }) {
  const names = (ok) => (ways ?? []).filter((one) => one.ok === ok).map(({ name }) => name)
  const [tried, left] = [names(true), names(false)]
  if (fresh) return { state: 'running', tried, left }
  if (unchecked) return { state: 'partial', tried, left: [unchecked] }
  if (left.length > 0) return { state: 'failed', tried, left }
  return tried.length > 0 ? { state: 'passed', tried, left } : null
}
/** How each state of the version it was made from looked, as it was tried. */
function statesOf({ pack, belongs }, all, pages) {
  const version = all.find(({ id }) => id === belongs)?.versions?.[(pack.version ?? 0) - 1]
  return (version?.states ?? []).map(({ id, name, shot }) => ({
    id: String(id),
    name: short(name, 120),
    says: null,
    url: pages.puts(Buffer.from(shot, 'base64'), 'jpg').url,
  }))
}
const KINDS = {
  page: (piece, at, { pages }) => {
    const ways = piece.directions.map(({ name, idea, picture64, error }, i) => ({
      id: String(i),
      name: short(name, 120),
      says: short(idea, 600),
      picture: picture64 ? pages.puts(Buffer.from(picture64, 'base64'), 'jpg') : null,
      failed: error ? 'It couldn’t be painted. Ask for it once more.' : null,
    }))
    const taken = piece.picked === null || piece.picked === undefined ? null : String(piece.picked)
    const is = { ways, taken: ways.find(({ id }) => id === taken)?.picture ? taken : null }
    const what = ways.length === 1 ? 'One design' : `${String(ways.length)} to choose from`
    return kept(piece, 'ways', [
      { by: 'sophia', what, at, is, check: null, ref: refOf(piece.id, 1, sha(JSON.stringify(ways))) },
    ])
  },
  proto: (piece, _at, { pages, builds }) =>
    kept(
      piece,
      'works',
      piece.versions.map((one, i) => {
        const page = pages.puts(builds(one, piece.title), 'html')
        const shot = one.shot ? pages.puts(Buffer.from(one.shot, 'base64'), 'jpg').url : null
        return {
          by: 'sophia',
          what: short(one.said || 'Made it', 600),
          at: new Date(one.at).toISOString(),
          is: { page: { ...page, size: SIZE }, shot },
          check: checkOf(one),
          ref: refOf(piece.id, i + 1, page.sha256),
        }
      }),
    ),
  report: (piece, at) => {
    const sources = (piece.read ?? [])
      .slice(0, 24)
      .map(({ title, url }) => ({ id: null, name: short(title, 600), url: url ?? null, at: null }))
    const is = { asked: short(piece.title || piece.words, 600), text: piece.text, sources, file: null }
    const what = `${String(sources.length)} pages, and what they say`
    return kept(piece, 'report', [
      { by: 'sophia', what, at, is, check: null, ref: refOf(piece.id, 1, sha(piece.text)) },
    ])
  },
  package: (piece, at, { pages, zips, all }) => {
    const { pack } = piece
    const zip = zips(pack.name)
    const is = {
      title: short(pack.title || piece.title, 600),
      goal: pack.goal ?? null,
      pictures: statesOf(piece, all, pages),
      lists: listsOf(pack),
      folder: { name: FOLDER, files: filesOf(pack.files ?? []), url: zip && pages.puts(zip, 'zip', pack.name).url },
    }
    const what = 'Everything to go on from'
    return kept(piece, 'ready', [{ by: 'sophia', what, at, is, check: null, ref: refOf(piece.id, 1, sha(pack.name)) }])
  },
}
const isThere = (piece) =>
  (piece.kind === 'package' && piece.state === 'ready' && piece.pack) ||
  (piece.kind === 'page' && piece.directions?.length > 0) ||
  (piece.kind === 'proto' &&
    piece.versions?.length > 0 &&
    piece.versions.every(({ body }) => typeof body === 'string')) ||
  (piece.kind === 'report' && piece.state === 'ready' && piece.text)

/** Every piece that is there as a record; what is only under way isn't one yet. */
export const recordsOf = (last, by) =>
  last.pieces
    .filter(isThere)
    .map((piece) => KINDS[piece.kind](piece, new Date(last.at).toISOString(), { ...by, all: last.pieces }))

/** What one took, or went back to, stays for as long as the board has made nothing else of it: only whether it was checked may be another by then. */
export function goesOnFrom(next, was) {
  const all = new Map(next.versions.map((one) => [JSON.stringify(one.ref), one.check]))
  const has = new Set(was?.kind === next.kind ? was.versions.map((one) => JSON.stringify(one.ref)) : [])
  if ([...all.keys()].some((ref) => !has.has(ref))) return next
  return {
    ...was,
    versions: was.versions.map((one) => ({ ...one, check: all.get(JSON.stringify(one.ref)) ?? one.check })),
  }
}

/** Looks at what the board keeps, and gives the service what is another. */
export async function followsBoard(board, service, pages) {
  const file = join(board, 'runs/last.json')
  const zips = (name) => {
    const at = join(board, 'packages', `${name}.zip`)
    return /^[a-z0-9-]{1,60}$/u.test(name) && existsSync(at) ? readFileSync(at) : null
  }
  const by = { pages, zips, builds: await builderOf(board) }
  const looks = () => {
    if (!existsSync(file)) return
    const all = recordsOf(JSON.parse(readFileSync(file, 'utf8')), by)
    const isThere = (record) => all.some(({ id, kind }) => id === record.id && kind === record.kind)
    // Another board counts its pieces from the first again: what was one thing isn't another one now.
    for (const { record } of [...service.all.values()])
      if (record.id.startsWith('board-') && !isThere(record)) service.throws(record.id)
    for (const next of all) {
      try {
        service.puts(goesOnFrom(next, service.of(next.id)))
      } catch (e) {
        console.error(`Left out: ${e.message}`)
      }
    }
  }
  /** Just then it may be written, or be from another board that keeps it in another way: it is looked at again at its next change. */
  const looksAgain = () => {
    try {
      looks()
    } catch (e) {
      console.error(`What the board made couldn’t be read: ${e.message}`)
    }
  }
  looksAgain()
  watchFile(file, { interval: 1000 }, looksAgain)
  return () => unwatchFile(file, looksAgain)
}
