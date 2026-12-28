// A guest's own side of a room's door, for the pilot's app page: the link opens, the knock is taken, and nobody answers it yet. The link's words
// after `#` are any. `door=member`: a member's; `door=expired|revoked|used_up`: a closed one; `door=meets`: for a meeting;
// `door=admitted|denied|blocked`: how the room answers the first time it is asked. Simulated.
import type { InvitationPreview, LobbyEntry } from '@sophia/contracts'

const at = (ms: number) => new Date(Date.now() + ms).toISOString()
const door = new URLSearchParams(window.location.search).get('door') ?? ''
const STATES: readonly InvitationPreview['state'][] = ['open', 'expired', 'revoked', 'used_up']
const ANSWERS: readonly LobbyEntry['status'][] = ['admitted', 'denied', 'blocked']
const MEETS = { id: '00000000-0000-4000-8000-0000000000c9', title: 'Launch review', timeZone: 'UTC' }
const preview = (): InvitationPreview => ({
  projectTitle: 'Clinic launch',
  inviterName: 'mara@sophia.test',
  kind: door === 'member' ? 'member' : 'guest',
  role: door === 'member' ? 'editor' : null,
  email: door === 'member' ? 'ana@sophia.test' : null,
  expiresAt: at(86_400_000),
  session: door === 'meets' ? { ...MEETS, startsAt: at(20 * 60_000), endsAt: at(80 * 60_000) } : null,
  state: STATES.find((one) => one === door) ?? 'open',
})
const json = (body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } }))

let entry: LobbyEntry | null = null
function knocked(init: RequestInit | undefined): LobbyEntry {
  const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  const said = typeof body === 'object' && body && 'displayName' in body ? body.displayName : null
  return {
    id: '00000000-0000-4000-8000-0000000000c8',
    displayName: typeof said === 'string' ? said : 'Guest',
    status: 'waiting',
    requestedAt: at(0),
    decidedAt: null,
    knocks: 1,
  }
}

export function serveJoin(pathname: string, init: RequestInit | undefined): Promise<Response> | null {
  if (pathname === '/api/v1/join/preview') return json(preview())
  if (pathname === '/api/v1/join/knock') return json((entry = knocked(init)))
  if (!entry || pathname !== `/api/v1/lobby/${entry.id}`) return null
  const status = ANSWERS.find((one) => one === door)
  if (status && entry.status === 'waiting') entry = { ...entry, status, decidedAt: at(0) }
  return json(entry)
}
