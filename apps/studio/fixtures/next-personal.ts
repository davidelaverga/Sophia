// The person's own space on the pilot's fixture page with the map (`fx=map`, next-app.tsx), as it is read: a morning's
// words with Sophia and two notes kept from them, and no invitation waiting. What is said here is taken by the page's own
// composer route; the one write it answers is «Delete everything», after which nothing of it is read again. With `fx=self` she
// answers what is said (next-self.ts). Simulated.
import type { PersonalNote, PersonalReceipt, PersonalSpace, PersonalTurn } from '@sophia/contracts'
import { SelfServer } from './next-self.ts'

const MINUTE = 60_000
const id = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`

const SAID: readonly { author: PersonalTurn['author']; text: string; ago: number }[] = [
  { author: 'person', text: 'I have ten minutes before the pilot call. What should I walk in knowing?', ago: 52 },
  {
    author: 'sophia',
    text: 'Two things wait on you, and one runs out first: whether the checklist goes to a new admin by itself. Everyone else can go on without you until noon.',
    ago: 51,
  },
  { author: 'person', text: 'I keep changing my mind about that one.', ago: 48 },
  {
    author: 'sophia',
    text: 'You said last week that teams lose their setup when the old admin leaves. Sending it by itself is the choice that keeps that from happening. What makes you hesitate?',
    ago: 47,
  },
]
const KEPT = ['Ask who loses out if the checklist goes by itself', 'Open the call with the three teams that finished']

function space(now: number): PersonalSpace {
  const at = (minutes: number) => new Date(now - minutes * MINUTE).toISOString()
  const turns = SAID.map(({ author, text, ago }, i): PersonalTurn => ({
    id: id(i + 1),
    seq: i + 1,
    author,
    text,
    createdAt: at(ago),
    replyTo: author === 'sophia' ? id(i) : null,
    reply: author === 'person' ? 'answered' : null,
    suggestion: null,
  }))
  const notes = KEPT.map((text, i): PersonalNote => ({
    id: id(i + 11),
    text,
    keptBy: 'person',
    fromTurnId: null,
    createdAt: at(45 - i),
  }))
  return { companion: 'rehearsal', revision: 1, turns, earlier: false, notes, releases: [], epoch: 1, days: 1 }
}

const ERASED: PersonalReceipt = {
  operation: 'erase',
  revision: 2,
  turnId: null,
  seq: null,
  suggestionId: null,
  noteId: null,
  releaseId: null,
  projectId: null,
  erased: { turns: SAID.length, notes: KEPT.length, suggestions: 0 },
}

const json = (value: unknown) =>
  Promise.resolve(new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } }))

/** What a write says, of what this page takes. */
function wordsOf(body: unknown): { text?: string; decision?: string } {
  const is: unknown = typeof body === 'string' && body !== '' ? JSON.parse(body) : {}
  if (typeof is !== 'object' || is === null) return {}
  const text = 'text' in is && typeof is.text === 'string' ? { text: is.text } : {}
  return 'decision' in is && typeof is.decision === 'string' ? { ...text, decision: is.decision } : text
}

const NOTHING_ELSE: Readonly<Record<string, () => Promise<Response>>> = {
  '/api/v1/personal/turns': () => json({ revision: 1, turns: [], pending: false }),
  '/api/v1/me/invitations': () => json({ invitations: [] }),
}

const EVENINGS = ['tonight', 'first', 'taste', 'many', 'day', 'do', 'goes', 'table'] as const
/** Who stands behind the page, each asked for by its name; the first that is. */
const BEHIND: readonly { is: (one: string) => boolean; begins: (self: SelfServer, fx: ReadonlySet<string>) => void }[] =
  [
    // The same place with the real Sophia, asked by a server on this computer (live-self.ts, live/server.mjs).
    {
      is: (one) => one === 'self=live',
      begins: (self) => void import('./live-self.ts').then((m) => m.startLive(self)),
    },
    // A talk by voice and nothing more (next/self/talk): over a service that is made up, or over her real voice in the live program.
    {
      is: (one) => one.startsWith('self=talk'),
      begins: (self, fx) => void import('./talk-service.ts').then((m) => m.startTalk(self, fx)),
    },
    { is: (one) => one === 'self=voice', begins: () => void import('./live-talk.ts').then((m) => m.startVoice()) },
    // What a service keeps of what she made, laid out by the page's own code (records.ts).
    { is: (one) => one === 'self=records', begins: () => void import('./records.ts').then((m) => m.startRecords()) },
    // The same, from a service that is followed over HTTP (results-table.ts).
    {
      is: (one) => one === 'self=results',
      begins: (_, fx) => void import('./results-table.ts').then((m) => m.startResults(fx)),
    },
  ]
function startsSelf(fx: ReadonlySet<string>, first: () => PersonalSpace): SelfServer | null {
  const which = EVENINGS.find((one) => fx.has(`self=${one}`))
  const behind = BEHIND.find(({ is }) => [...fx].some(is))
  if (!which && !behind && !fx.has('self')) return null
  const self = new SelfServer(fx, first())
  if (behind) behind.begins(self, fx)
  else void import('./self-strip.ts').then((m) => (which ? m.startEvening(which, self) : m.startServer(self)))
  return self
}

/** The answer of the person's own reads and of the erasure, or null for any other request; and the space's epoch now. */
export function startPersonal(fx: ReadonlySet<string>) {
  const [on, opened] = [fx.has('map'), Date.now()]
  let epoch = 1
  const self = startsSelf(fx, () => space(opened))
  // Nobody has written in it yet (`self=new`), or not since all of it went.
  const bare = () => ({ ...space(opened), turns: [], notes: [], days: 0 })
  const now = (): PersonalSpace =>
    epoch === 1 ? (self?.space() ?? (fx.has('self=new') ? bare() : space(opened))) : { ...bare(), revision: 2, epoch }
  const goesOn = (pathname: string, method: string, search: string, init?: RequestInit): Promise<Response> | null => {
    const [, path] = /^\/api\/v1\/personal\/(.+)$/u.exec(pathname) ?? []
    if (!self || !path || epoch > 1) return null
    if (method === 'GET') return path === 'turns' ? self.page(Number(new URLSearchParams(search).get('after'))) : null
    const key = new Headers(init?.headers).get('idempotency-key') ?? ''
    return self.wrote(path, wordsOf(init?.body), { key, signal: init?.signal ?? null })
  }
  const isDown = (pathname: string, method: string) =>
    method === 'GET' && pathname.startsWith('/api/v1/personal') ? self?.isDown() : null
  const serve = (pathname: string, method: string, search = '', init?: RequestInit): Promise<Response> | null => {
    if (!on) return null
    const answer = isDown(pathname, method) ?? goesOn(pathname, method, search, init)
    if (answer) return answer
    if (method === 'POST' && pathname === '/api/v1/personal/erasure') {
      epoch = 2
      return json(ERASED)
    }
    if (method !== 'GET') return null
    return pathname === '/api/v1/personal' ? json(now()) : (NOTHING_ELSE[pathname]?.() ?? null)
  }
  return { serve, epoch: () => epoch }
}
