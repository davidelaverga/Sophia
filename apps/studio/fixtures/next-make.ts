// Something Sophia makes, on the pilot's page (docs/plans/made-on-the-board.md), with `fx=make`: a page that was asked for and is ready to be made;
// and with `make=many` a report and a prototype too. SIMULATED: the routes are proposed and served by no API yet
// (BACKEND_REQUESTS.md, request 14), and nothing is generated. Each goes through its steps by the clock from when it is begun.
// `make=fails`: the first time it runs out of time. `make=refused`: and trying again needs the owner. `make=unknown`: no answer
// comes for a while. `make=ready`: all are ready as the page opens. `make=theirs`: Ana approves them, and not this person.
import { PROJECT } from './data.ts'
import { personId } from './fake-people.ts'
import { FLOW } from './next-make-flow.ts'
import { PAGE_THING } from './next-make-page.ts'
import { REPORT } from './next-make-report.ts'
import { broughtHere, isBroughtHere } from './next-make-brought.ts'
import { brought, isToyThere, TOY } from './next-make-toy.ts'
import { changed, type Mask, type Thing, type Times } from './next-make-thing.ts'

const BASE = `/api/v1/projects/${PROJECT}/makings`
/** A change is made sooner than the thing was. */
const AGAIN: Times = { begins: 500, parts: 0, looks: 0, each: 0, checks: 6200, ready: 9000, fails: 1e9, answers: 1e9 }
/** What she reads is told from here on, each so much after the one before. */
const READS = { from: 1700, each: 900 }

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const fieldOf = (init: RequestInit | undefined, name: string): string => {
  const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  return typeof body === 'object' && body !== null ? String(Reflect.get(body, name) ?? '') : ''
}

interface Note {
  id: string
  kind: 'change' | 'comment'
  place: string
  text: string
  who: string
  on: number
  done: number | null
}
interface World {
  of: Thing
  begun: number | null
  stopped: number | null
  tries: number
  version: number
  mask: Mask
  /** How each version before was. */
  past: Mask[]
  notes: Note[]
  /** When this version was ready, for who comes to look at it then. */
  shown: number | null
  lasted: number | null
  /** What is asked, a line each; and the version that was approved. */
  lines: { id: string; text: string }[]
  approved: number | null
}

const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString())
const within = ([x, y, w, h]: readonly [number, number, number, number], { w: wide, h: tall }: Thing['size']) => ({
  x: x / wide,
  y: y / tall,
  w: w / wide,
  h: h / tall,
})
/** What nobody has asked for has no line; what is added here goes to the parts that are free, one after another. */
const placesOf = ({ lines, of }: World) => {
  const added = lines.filter((l) => !of.lines.some((own) => own.id === l.id))
  const lineOf = (id: string, own: string | null) =>
    own === null ? (added[of.free.indexOf(id)]?.id ?? null) : lines.some((l) => l.id === own) ? own : null
  return of.parts.map(({ id, leaf, label, line, box }) => ({
    id,
    leaf,
    label,
    line: lineOf(id, line),
    ...within(box, of.size),
  }))
}
const waysOf = ({ ways, size }: Thing) =>
  ways.map(({ id, from, to, label, box }) => ({ id, from, to, label, ...within(box, size) }))

/** Lucía comes to look at it, and Tomás after her. Each is one of the room's own people. */
const handsAt = ({ comes }: Thing, since: number) =>
  comes.filter((c) => since > c.from && since < c.to).map(({ n, name, place }) => ({ actor: personId(n), name, place }))

/** How the first try ends, where the page was asked to have it end so. */
function endsFirst(world: World, since: number, fx: ReadonlySet<string>) {
  const { fails, answers } = world.of.first
  if (world.tries !== 1 || world.version > 0 || since < fails) return null
  if (fx.has('make=unknown') && since < fails + answers) return 'unknown'
  return fx.has('make=fails') || fx.has('make=refused') ? 'failed' : null
}
/** Where it is now, by the clock. */
function standing(world: World, now: number, fx: ReadonlySet<string>) {
  if (world.begun === null) return { standing: 'asked', step: 'brief' }
  const at = timesOf(world)
  const since = (world.stopped ?? now) - world.begun
  const step = since > at.checks ? 'check' : 'design'
  if (world.stopped !== null) return { standing: 'stopped', step }
  const ends = endsFirst(world, since, fx)
  if (ends) return { standing: ends, step: 'design' }
  if (world.shown !== null || since > at.ready) return { standing: 'ready', step: 'ready' }
  return since < at.begins ? { standing: 'waiting', step: 'design' } : { standing: 'making', step }
}
const timesOf = (world: World) => (world.version > 0 && world.shown === null ? AGAIN : world.of.first)

/** Ready, it is a version, and what was asked of the last one is in it. */
function settle(world: World, now: number) {
  if (world.begun === null || world.shown !== null) return
  world.version += 1
  world.shown = now
  world.lasted = now - world.begun
  for (const note of world.notes) if (note.kind === 'change') note.done ??= world.version
}

const REASONS: Record<string, string> = { failed: 'It ran out of time', stopped: 'You stopped it' }

const addressOf = (name: string | null) =>
  name === null ? null : `http://localhost:${window.location.port}/v1/previews/${name}/index.html`
/** Its leaves as that version had them, as far as each is there to be seen. */
const leavesOf = (of: Thing, mask: Mask, is: { seen: (nth: number) => boolean; ready: boolean }) =>
  Promise.all(
    of.leaves.map(async ({ id, label }, nth) => ({
      id,
      label,
      picture: is.seen(nth) ? await of.picture(id, mask) : null,
      text: is.ready ? of.text(id, mask) : null,
      opens: is.ready ? addressOf(of.opens(id, mask)) : null,
    })),
  )

/** What there is to see of it: its parts once she has them, a picture once there is one, and the versions before. */
async function seen(world: World, is: string, since: number) {
  const { of, version, mask, past } = world
  const [at, again, ready] = [timesOf(world), version > 0, is === 'ready']
  // While a change is made the one that is there stays: what is new is shown once it is ready.
  const [before, shown] = [ready ? past : past.slice(0, -1), ready ? mask : (past.at(-1) ?? mask)]
  const known = again || (since > at.parts && is !== 'waiting')
  const looks = (nth: number) => again || (since > at.looks + nth * at.each && is !== 'failed')
  const read = again || is === 'waiting' ? 0 : Math.max(0, Math.floor((since - READS.from) / READS.each) + 1)
  return {
    size: of.size,
    leaves: known ? await leavesOf(of, shown, { seen: looks, ready }) : null,
    places: known ? placesOf(world) : null,
    ways: known ? waysOf(of) : [],
    reads: of.reads
      .slice(0, read)
      .map(({ name, leaf }, i) => ({ id: `read-${String(i)}`, name, leaf: looks(0) ? leaf : null })),
    past: await Promise.all(
      before.map(async (was, i) => ({
        version: i + 1,
        leaves: await leavesOf(of, was, { seen: () => true, ready: false }),
      })),
    ),
  }
}

/** Someone who looked at it says something of it, once, and it is there from then on. */
function hears(world: World, now: number) {
  const { name, place, text, at } = world.of.says
  if (world.version !== 1 || world.shown === null || now - world.shown < at) return
  if (world.notes.some((n) => n.who === name)) return
  world.notes.push({ id: crypto.randomUUID(), kind: 'comment', place, text, who: name, on: 1, done: null })
}

/** When it began and ended, and how long the last one took. */
function timed(world: World, is: string, now: number) {
  // What was brought was made somewhere else: how long that took isn't said here.
  if ((world.of === TOY || isBroughtHere(world.of)) && world.version < 2)
    return { beganAt: null, endedAt: iso(world.shown), heardAt: iso(now), lastMs: null }
  const fails = (world.begun ?? 0) + world.of.first.fails
  const ended = is === 'ready' ? world.shown : is === 'failed' ? fails : world.stopped
  return { beganAt: iso(world.begun), endedAt: iso(ended), heardAt: iso(now), lastMs: world.lasted }
}

async function told(world: World, fx: ReadonlySet<string>) {
  const now = Date.now()
  const is = standing(world, now, fx)
  if (is.standing === 'ready') settle(world, now)
  hears(world, now)
  const since = world.begun === null ? 0 : (world.stopped ?? now) - world.begun
  const looked = world.version === 1 && world.shown !== null && is.standing === 'ready'
  const { of } = world
  return {
    id: of.id,
    kind: of.kind,
    title: of.title,
    by: of.by,
    simulated: true,
    lines: world.lines,
    ...is,
    ...timed(world, is.standing, now),
    ...(await seen(world, is.standing, since)),
    reason: REASONS[is.standing] ?? null,
    again: fx.has('make=refused') ? { is: 'needs', what: 'a new spend approval', who: 'Ana' } : { is: 'free' },
    version: world.version || null,
    notes: world.notes,
    ...approvalOf(world, fx),
    hands: looked ? handsAt(of, now - (world.shown ?? now)) : [],
  }
}

/** Which version was approved, and who may. */
const approvalOf = (world: World, fx: ReadonlySet<string>) => ({
  approved: world.approved === null ? null : { version: world.approved, by: 'Mara' },
  may: fx.has('make=theirs') ? { approve: false, who: 'Ana' } : { approve: true },
  kept: keptOf(world),
})
/** The version that is there, where that is the one that was approved. */
const keptOf = ({ approved, version, of }: World) =>
  approved !== null && approved === version ? keptId(of, 'b') : null
const keptId = ({ id }: Thing, part: string) => id.replace(/14a(\d)$/u, `14${part}$1`)
const keeps = new Set<Thing>()
/** What was kept, as the project's own reports have it. */
export const keptReports = () =>
  [...keeps].map((of) => ({
    id: keptId(of, 'c'),
    artifactId: keptId(of, 'b'),
    projectId: PROJECT,
    parentId: null,
    sourceId: keptId(of, 'd'),
    sourceHash: '0'.repeat(64),
    state: 'stable',
    previewId: null,
    format: 'markdown',
    exportEditability: 'source_editable',
    title: of.title,
    versionNumber: 1,
    createdAt: new Date().toISOString(),
    renditions: [],
    limitations: [],
    changeFacts: { cited: 0, added: [], dropped: [] },
  }))

function writes(world: World, init: RequestInit | undefined): Response {
  const [line, text] = [fieldOf(init, 'line'), fieldOf(init, 'text').trim()]
  if (line === '') world.lines.push({ id: `more-${String(world.lines.length)}`, text })
  else world.lines = world.lines.flatMap((l) => (l.id === line ? (text === '' ? [] : [{ id: line, text }]) : [l]))
  return json({}, 202)
}

function begin(world: World) {
  world.begun = Date.now()
  world.stopped = null
  world.shown = null
  world.tries += 1
}

function asks(world: World, init: RequestInit | undefined): Response {
  const [place, text] = [fieldOf(init, 'place'), fieldOf(init, 'text').trim()]
  if (!world.of.parts.some((p) => p.id === place) || text === '') return json({ code: 'invalid_request' }, 400)
  const kind = fieldOf(init, 'kind') === 'comment' ? 'comment' : 'change'
  world.notes.push({ id: crypto.randomUUID(), kind, place, text, who: 'Mara', on: world.version, done: null })
  if (kind === 'comment') return json({}, 202)
  world.past.push(world.mask)
  world.mask = changed(world.of.parts, world.mask, place)
  begin(world)
  return json({}, 202)
}

const worldOf = (of: Thing, fx: ReadonlySet<string>): World => ({
  of,
  begun: fx.has('make=ready') ? Date.now() - of.first.ready : null,
  stopped: null,
  tries: fx.has('make=ready') ? 1 : 0,
  version: 0,
  mask: '0'.repeat(of.parts.length),
  past: [],
  notes: [],
  shown: null,
  lasted: null,
  lines: [...of.lines],
  approved: null,
})

/** What is pressed of one of them. */
function pressed(world: World, does: string, init: RequestInit | undefined): Response {
  if (does === 'notes') return asks(world, init)
  if (does === 'lines') return writes(world, init)
  if (does === 'start') begin(world)
  if (does === 'stop') world.stopped = Date.now()
  if (does === 'approve') {
    // Only the version one was looking at: another may have come meanwhile.
    if (fieldOf(init, 'version') !== String(world.version)) return json({ code: 'version_conflict' }, 409)
    world.approved = world.version
    keeps.add(world.of)
  }
  return json({}, 202)
}

/** Whatever was brought from somebody's own space, as it was last brought (next-make-brought.ts). */
function addsBrought(all: World[], fx: ReadonlySet<string>): void {
  for (const { of, when } of broughtHere) {
    const at = all.findIndex((one) => one.of.id === of.id)
    if (at >= 0 && all[at]?.of === of) continue
    if (at >= 0) all.splice(at, 1)
    all.unshift({ ...worldOf(of, fx), begun: when, tries: 1 })
  }
}

/** The answer to what this asks for, or null for any other request. */
export function startMake(fx: ReadonlySet<string>) {
  const all = !fx.has('make')
    ? []
    : (fx.has('make=many') ? [PAGE_THING, REPORT, FLOW] : [PAGE_THING]).map((of) => worldOf(of, fx))
  return (pathname: string, method: string, init?: RequestInit): Promise<Response> | null => {
    // What was brought from the evening at the table is there from then on (table-room.ts), as it was then.
    if (isToyThere() && all.every(({ of }) => of !== TOY))
      all.unshift({ ...worldOf(TOY, fx), begun: brought.when, tries: 1 })
    addsBrought(all, fx)
    if (all.length === 0 || !pathname.startsWith(BASE)) return null
    if (pathname === BASE && method === 'GET')
      return Promise.all(all.map((one) => told(one, fx))).then((makings) => json({ makings }))
    const [id, does = ''] = pathname.slice(BASE.length + 1).split('/')
    const world = all.find((one) => one.of.id === id)
    return method === 'POST' && world ? Promise.resolve(pressed(world, does, init)) : null
  }
}
