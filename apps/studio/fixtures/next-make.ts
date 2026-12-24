// Something Sophia makes, on the pilot's page (docs/plans/made-on-the-board.md), with `fx=make`: a page that was asked for and is ready to be made.
// SIMULATED: the routes are proposed and served by no API yet (BACKEND_REQUESTS.md, request 14), and nothing is generated. It goes
// through its steps by the clock from when it is begun. `make=fails`: the first time it runs out of time. `make=refused`: and
// trying again needs the owner. `make=unknown`: no answer comes for a while. `make=ready`: it is ready as the page opens.
import { PROJECT } from './data.ts'
import { personId } from './fake-people.ts'
import {
  changed,
  COLOURS,
  DAY,
  inMonth,
  isPicked,
  LINES,
  NAMES,
  NONE,
  PAGE,
  PARTS,
  WEEKS,
  wordsOf,
  type Mask,
} from './next-make-data.ts'

const BASE = `/api/v1/projects/${PROJECT}/makings`
const ONE = '00000000-0000-4000-8000-0000000014a1'
/** When each thing is heard of it, in milliseconds from when it was begun; a change is made sooner. */
const FIRST = { begins: 900, parts: 2600, looks: 7800, checks: 10_500, ready: 14_500, fails: 7000, answers: 9000 }
const AGAIN = { begins: 500, parts: 500, looks: 500, checks: 6200, ready: 9000, fails: 1e9, answers: 1e9 }

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const fieldOf = (init: RequestInit | undefined, name: string): string => {
  const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  return typeof body === 'object' && body !== null ? String(Reflect.get(body, name) ?? '') : ''
}

type Draw = (on: CanvasRenderingContext2D, says: ReturnType<typeof wordsOf>) => void
const font = (on: CanvasRenderingContext2D, weight: number, size: number, colour: string) => {
  on.font = `${String(weight)} ${String(size)}px system-ui, sans-serif`
  on.fillStyle = colour
}
type Card = readonly [x: number, y: number, w: number, h: number, r: number]
function card(on: CanvasRenderingContext2D, [x, y, w, h, r]: Card, fill: string, edge = true) {
  on.beginPath()
  on.roundRect(x, y, w, h, r)
  on.fillStyle = fill
  on.fill()
  if (!edge) return
  on.strokeStyle = COLOURS.line
  on.lineWidth = 1.5
  on.stroke()
}
const DRAWS: Record<string, Draw> = {
  title: (on, says) => {
    font(on, 650, 46, COLOURS.ink)
    on.fillText(says.title, 0, 44)
    font(on, 400, 20, COLOURS.soft)
    on.fillText(says.under, 0, 85)
  },
  dates: (on, says) => {
    card(on, [0, 0, 560, 480, 22], '#fff')
    font(on, 600, 20, COLOURS.ink)
    on.fillText(says.dates, 28, 46)
    on.textAlign = 'center'
    NAMES.forEach((name, d) => {
      font(on, 400, 15, COLOURS.soft)
      on.fillText(name, DAY.left + d * DAY.w + 32, 98)
    })
    WEEKS.forEach((week, w) =>
      week.filter(inMonth).forEach((day) => {
        const [x, y] = [DAY.left + week.indexOf(day) * DAY.w, DAY.top + w * DAY.h]
        if (isPicked(day)) card(on, [x, y, 64, 56, 16], COLOURS.accent, false)
        font(on, isPicked(day) ? 600 : 400, 19, isPicked(day) ? '#fff' : COLOURS.ink)
        on.fillText(String(day), x + 32, y + 35)
      }),
    )
    on.textAlign = 'left'
  },
  note: (on, says) => {
    card(on, [0, 0, 488, 236, 22], '#fff')
    font(on, 600, 20, COLOURS.ink)
    on.fillText(says.note, 28, 46)
    card(on, [28, 66, 432, 132, 14], COLOURS.ground)
    font(on, 400, 19, '#8a8598')
    on.fillText(says.hint, 46, 102)
  },
  days: (on, says) => {
    card(on, [0, 0, 488, 88, 22], '#fff')
    font(on, 650, 27, COLOURS.ink)
    on.fillText(says.days, 28, 54)
    const x = 28 + on.measureText(says.days).width + 20
    font(on, 400, 20, COLOURS.soft)
    on.fillText(says.left, x, 52)
  },
  send: (on, says) => {
    card(on, [0, 0, 488, 84, 42], COLOURS.ink, false)
    font(on, 600, 24, '#fff')
    on.textAlign = 'center'
    on.fillText(says.send, 244, 50)
    on.textAlign = 'left'
  },
}

/** What the page looks like, as a picture of it would be; kept for each way it can be. */
const looks = new Map<Mask, Promise<string>>()
function pictureOf(mask: Mask): Promise<string> {
  const known = looks.get(mask)
  if (known) return known
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width: PAGE.width, height: PAGE.height })
  const on = canvas.getContext('2d')
  if (on) {
    on.fillStyle = COLOURS.ground
    on.fillRect(0, 0, PAGE.width, PAGE.height)
    for (const { id, box } of PARTS) {
      on.save()
      on.translate(box[0], box[1])
      DRAWS[id]?.(on, wordsOf(mask))
      on.restore()
    }
  }
  const made = new Promise<string>((done) => {
    canvas.toBlob((blob) => done(blob ? URL.createObjectURL(blob) : ''))
  })
  looks.set(mask, made)
  return made
}

interface Note {
  id: string
  place: string
  text: string
  who: string
  on: number
  done: number | null
}
interface World {
  begun: number | null
  stopped: number | null
  tries: number
  version: number
  mask: Mask
  before: Mask | null
  notes: Note[]
  /** When this version was ready, for who comes to look at it then. */
  shown: number | null
  lasted: number | null
  /** What is asked, a line each; and the version that is kept. */
  lines: { id: string; text: string }[]
  kept: number | null
}

const iso = (at: number | null) => (at === null ? null : new Date(at).toISOString())
/** What nobody has asked for has no line; what is added here goes to these, one after another. */
const FREE = ['days', 'title']
const placesOf = ({ lines }: World) => {
  const added = lines.filter((l) => !LINES.some((own) => own.id === l.id))
  const lineOf = (id: string, own: string | null) =>
    own === null ? (added[FREE.indexOf(id)]?.id ?? null) : lines.some((l) => l.id === own) ? own : null
  return PARTS.map(({ id, label, line, box: [x, y, w, h] }) => ({
    id,
    label,
    line: lineOf(id, line),
    x: x / PAGE.width,
    y: y / PAGE.height,
    w: w / PAGE.width,
    h: h / PAGE.height,
  }))
}

/** Lucía comes to look at it, and asks for something; Tomás looks at the dates. Each is one of the room's own people. */
const COMES = [
  { n: 1, name: 'Lucía', place: 'send', from: 2600, to: 15_000 },
  { n: 2, name: 'Tomás', place: 'dates', from: 5200, to: 17_000 },
]
const handsAt = (since: number) =>
  COMES.filter((c) => since > c.from && since < c.to).map(({ n, name, place }) => ({ actor: personId(n), name, place }))

/** How the first try ends, where the page was asked to have it end so. */
function endsFirst(world: World, since: number, fx: ReadonlySet<string>) {
  if (world.tries !== 1 || world.version > 0 || since < FIRST.fails) return null
  if (fx.has('make=unknown') && since < FIRST.fails + FIRST.answers) return 'unknown'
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
const timesOf = (world: World) => (world.version > 0 && world.shown === null ? AGAIN : FIRST)

/** Ready, it is a version, and what was asked of the last one is in it. */
function settle(world: World, now: number) {
  if (world.begun === null || world.shown !== null) return
  world.version += 1
  world.shown = now
  world.lasted = now - world.begun
  for (const note of world.notes) note.done ??= world.version
}

const REASONS: Record<string, string> = { failed: 'It ran out of time', stopped: 'You stopped it' }

/** What there is to see of it: its parts once she has them, a picture once there is one, and the version before. */
async function seen(world: World, is: string, since: number) {
  const [at, again, ready] = [timesOf(world), world.version > 0, is === 'ready']
  // While a change is made the one that is there stays: what is new is shown once it is ready.
  const shown = ready ? world.mask : (world.before ?? world.mask)
  const looksLike = again || (since > at.looks && is !== 'failed')
  return {
    places: again || (since > at.parts && is !== 'waiting') ? placesOf(world) : null,
    picture: looksLike ? await pictureOf(shown) : null,
    before: ready && world.before !== null ? await pictureOf(world.before) : null,
    opens: ready ? `http://localhost:${window.location.port}/v1/previews/make${world.mask}/index.html` : null,
  }
}

/** When it began and ended, and how long the last one took. */
function timed(world: World, is: string, now: number) {
  const ended = is === 'ready' ? world.shown : is === 'failed' ? (world.begun ?? 0) + FIRST.fails : world.stopped
  return { beganAt: iso(world.begun), endedAt: iso(ended), heardAt: iso(now), lastMs: world.lasted }
}

async function told(world: World, fx: ReadonlySet<string>) {
  const now = Date.now()
  const is = standing(world, now, fx)
  if (is.standing === 'ready') settle(world, now)
  const since = world.begun === null ? 0 : (world.stopped ?? now) - world.begun
  const looks3 = world.version === 1 && world.shown !== null && is.standing === 'ready'
  return {
    id: ONE,
    kind: 'page',
    title: 'Time-off page',
    by: 'Mara',
    simulated: true,
    lines: world.lines,
    ...is,
    ...timed(world, is.standing, now),
    ...(await seen(world, is.standing, since)),
    reason: REASONS[is.standing] ?? null,
    again: fx.has('make=refused') ? { is: 'needs', what: 'a new spend approval', who: 'Ana' } : { is: 'free' },
    version: world.version || null,
    notes: world.notes,
    kept: keptOf(world),
    hands: looks3 ? handsAt(now - (world.shown ?? now)) : [],
  }
}

/** The version that is there, where that is the one that was kept. */
const keptOf = ({ kept, version }: World) => (kept !== null && kept === version ? KEPT : null)
const KEPT = '00000000-0000-4000-8000-0000000014b1'
let keeps = false
/** What was kept, as the project's own reports have it. */
export const keptReports = () =>
  keeps
    ? [
        {
          id: '00000000-0000-4000-8000-0000000014b2',
          artifactId: KEPT,
          projectId: PROJECT,
          parentId: null,
          sourceId: '00000000-0000-4000-8000-0000000014b3',
          sourceHash: '0'.repeat(64),
          state: 'stable',
          previewId: null,
          format: 'markdown',
          exportEditability: 'source_editable',
          title: 'Time-off page',
          versionNumber: 1,
          createdAt: new Date().toISOString(),
          renditions: [],
          limitations: [],
          changeFacts: { cited: 0, added: [], dropped: [] },
        },
      ]
    : []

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
  if (!PARTS.some((p) => p.id === place) || text === '') return json({ code: 'invalid_request' }, 400)
  world.notes.push({ id: crypto.randomUUID(), place, text, who: 'Mara', on: world.version, done: null })
  world.before = world.mask
  world.mask = changed(world.mask, place)
  begin(world)
  return json({}, 202)
}

/** The answer to what this asks for, or null for any other request. */
export function startMake(fx: ReadonlySet<string>) {
  const world: World = {
    begun: null,
    stopped: null,
    tries: 0,
    version: 0,
    mask: NONE,
    before: null,
    notes: [],
    shown: null,
    lasted: null,
    lines: [...LINES],
    kept: null,
  }
  if (fx.has('make=ready')) Object.assign(world, { begun: Date.now() - FIRST.ready, tries: 1 })
  return (pathname: string, method: string, init?: RequestInit): Promise<Response> | null => {
    if (!fx.has('make') || !pathname.startsWith(BASE)) return null
    if (pathname === BASE && method === 'GET') return told(world, fx).then((one) => json({ makings: [one] }))
    if (method !== 'POST') return null
    if (pathname.endsWith('/start')) begin(world)
    else if (pathname.endsWith('/stop')) world.stopped = Date.now()
    else if (pathname.endsWith('/notes')) return Promise.resolve(asks(world, init))
    else if (pathname.endsWith('/lines')) return Promise.resolve(writes(world, init))
    else if (pathname.endsWith('/keep')) [world.kept, keeps] = [world.version, true]
    return Promise.resolve(json({}, 202))
  }
}
