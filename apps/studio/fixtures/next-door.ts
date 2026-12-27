// A guest's own side of a room's door, for the pilot's app page: the link opens, the knock is taken, and nobody answers it yet. The link's words
// after `#` are any. Simulated.
import type { InvitationPreview, LobbyEntry } from '@sophia/contracts'

const at = (ms: number) => new Date(Date.now() + ms).toISOString()
const preview = (): InvitationPreview => ({
  projectTitle: 'Clinic launch',
  inviterName: 'mara@sophia.test',
  kind: 'guest',
  role: null,
  email: null,
  expiresAt: at(86_400_000),
  session: null,
  state: 'open',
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
  return entry && pathname === `/api/v1/lobby/${entry.id}` ? json(entry) : null
}
