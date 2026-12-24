// What stays of what one says to Sophia, for the pilot's page (docs/plans/what-stays.md), with `fx=stays`: the project's notes are
// on and the viewer hasn't said whether she may take any; asked in once they have, she writes two of what they said, two and four
// seconds in, and each can be forgotten. `stays=off`: the project has notes off. `stays=refuse`: the first choice isn't recorded.
// Every word is synthetic.
import type { MissionEntry, MissionNotePolicy } from '@sophia/contracts'
import { noteWithdrawn, withdrawalPreview, type Notes } from './brief-data.ts'
import { EXCHANGE, PROJECT } from './data.ts'

const BASE = `/api/v1/projects/${PROJECT}/mission`
/** Who the pilot's page is signed in as (next-app.tsx). */
const MARA = '00000000-0000-4000-8000-00000000a0a1'
const SAID = ['The checklist goes to every new admin by itself', 'Ana wants the two contracts before Friday']

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })

const noted = (text: string, n: number): MissionEntry => ({
  id: `00000000-0000-4000-8000-0000000057${String(n).padStart(2, '0')}`,
  kind: 'observation',
  epistemic: 'reported',
  state: 'current',
  text,
  textKind: 'sophia_paraphrase',
  authoredBy: 'sophia',
  actorId: MARA,
  origin: 'voice',
  exchangeId: EXCHANGE,
  inputEpoch: 1,
  relatedEntryId: null,
  supersedesEntryId: null,
  supersededById: null,
  goalId: null,
  decisionId: null,
  sourceId: '00000000-0000-4000-8000-0000000000ae',
  sha256: null,
  ledgerRevision: 1,
  observedAt: new Date().toISOString(),
  recordedAt: new Date().toISOString(),
  changedAt: null,
})

const moved = () => dispatchEvent(new Event('fixture.publish'))
const isObject = (is: unknown): is is object => typeof is === 'object' && is !== null

interface World {
  notes: Notes
  consent: MissionNotePolicy['consent']
  capture: MissionNotePolicy['capture']
  refuses: boolean
}

/** She writes them while she hears the viewer, if they let her. */
const writes = (world: World) => (e: Event) => {
  if (!(e instanceof CustomEvent) || e.detail !== 'start') return
  const write = (text: string) => {
    if (world.consent !== 'accepted') return
    world.notes.written += 1
    world.notes.kept.push(noted(text, world.notes.written))
    moved()
  }
  SAID.forEach((text, i) => setTimeout(() => write(text), 2000 + i * 2000))
}

const policyOf = (like: unknown, { capture, consent }: World) => {
  const was: unknown = isObject(like) ? Reflect.get(like, 'notePolicy') : null
  return { ...(isObject(was) ? was : {}), capture, consent, automaticNotes: consent === 'accepted' }
}

/** The choice, as the API records it. */
function chosen(world: World, like: unknown, init?: RequestInit): Response {
  if (world.refuses) {
    world.refuses = false
    return json(
      { code: 'dependency_unavailable', message: 'Not now', requestId: 'x', retry: 'same_admission_key' },
      503,
    )
  }
  const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  world.consent = isObject(body) && Reflect.get(body, 'state') === 'accepted' ? 'accepted' : 'declined'
  return json(policyOf(like, world))
}

function forgets({ notes }: World, entryId: string, method: string, init?: RequestInit): Response {
  if (method === 'GET') return json(withdrawalPreview(notes, entryId))
  const gone = noteWithdrawn(notes, entryId, init?.body, 1)
  moved()
  return json(gone, gone ? 200 : 409)
}

/** The answer to what this asks for, or null for any other request. */
export function startStays(fx: ReadonlySet<string>, read: (path: string) => Promise<Response>) {
  const world: World = {
    notes: { kept: [], written: 0, receipts: new Map(), loseReply: false, builtOn: false, refused: false },
    consent: 'unset',
    capture: fx.has('stays=off') ? 'off' : 'automatic',
    refuses: fx.has('stays=refuse'),
  }
  if (fx.has('stays')) addEventListener('fixture.exchange', writes(world))
  const like = async (): Promise<unknown> => (await read(`${BASE}?names=1&roomOrigins=1&plain=1`)).json()
  const brief = (is: unknown) =>
    json({ ...(isObject(is) ? is : {}), entries: world.notes.kept, notePolicy: policyOf(is, world) })
  return (pathname: string, search: string, method: string, init?: RequestInit): Promise<Response> | null => {
    if (!fx.has('stays') || !pathname.startsWith(BASE) || search.includes('plain=1')) return null
    if (pathname === BASE && method === 'GET') return like().then(brief)
    if (pathname === `${BASE}/note-consent`) return like().then((is) => chosen(world, is, init))
    const entryId = /\/entries\/([0-9a-f-]{36})\/withdrawal$/u.exec(pathname)?.[1]
    return entryId ? Promise.resolve(forgets(world, entryId, method, init)) : null
  }
}
