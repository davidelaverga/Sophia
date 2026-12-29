// Three people at the door of the page's project (`fx=door=three`), one of whom keeps asking: each is answered on their own, and the door knows how. Simulated.
import type { LobbyEntry } from '@sophia/contracts'

const at = (ms: number) => new Date(Date.now() - ms).toISOString()
const one = (n: number, displayName: string, waited: number, knocks = 1): LobbyEntry => ({
  id: `00000000-0000-4000-8000-0000000000f${String(n)}`,
  displayName,
  status: 'waiting',
  requestedAt: at(waited),
  decidedAt: null,
  knocks,
})
let door: readonly LobbyEntry[] = [
  one(1, 'Ana Ruiz', 20_000),
  one(2, 'Rosa Medina', 6 * 60_000, 3),
  one(3, 'Iván Costa', 2 * 60_000),
]
export const threeAtDoor = (): readonly LobbyEntry[] => door

const BECOMES = { admit: 'admitted', deny: 'denied', block: 'blocked', unblock: 'denied' } as const
/** What was decided of them, as the press sent it. */
function decided(init: RequestInit | undefined): LobbyEntry['status'] {
  const said: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  const decision = typeof said === 'object' && said && 'decision' in said ? said.decision : null
  return decision === 'deny' || decision === 'block' || decision === 'unblock' ? BECOMES[decision] : BECOMES.admit
}
/** One of them is answered: the entry as it is then; null for anybody else's. */
export function answersOne(pathname: string, init: RequestInit | undefined): LobbyEntry | null {
  const id = pathname.split('/').at(-2)
  const entry = door.find((e) => e.id === id)
  if (!entry) return null
  const now: LobbyEntry = { ...entry, status: decided(init), decidedAt: at(0) }
  door = door.map((e) => (e === entry ? now : e))
  setTimeout(() => window.dispatchEvent(new Event('fixture.publish')), 60)
  return now
}
