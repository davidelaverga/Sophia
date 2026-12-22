// The person's own space on the pilot's fixture page with the map (`fx=map`, next-app.tsx), as it is read: a morning's
// words with Sophia and two notes kept from them, and no invitation waiting. Read only: what is said here is taken by the
// page's own composer route. Simulated.
import type { PersonalNote, PersonalSpace, PersonalTurn } from '@sophia/contracts'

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

const json = (value: unknown) =>
  Promise.resolve(new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } }))

/** The answer of the person's own reads, or null for any other request. */
export function startPersonal(fx: ReadonlySet<string>) {
  const [on, opened] = [fx.has('map'), Date.now()]
  return (pathname: string, method: string): Promise<Response> | null => {
    if (!on || method !== 'GET') return null
    if (pathname === '/api/v1/personal') return json(space(opened))
    if (pathname === '/api/v1/personal/turns') return json({ revision: 1, turns: [], pending: false })
    return pathname === '/api/v1/me/invitations' ? json({ invitations: [] }) : null
  }
}
