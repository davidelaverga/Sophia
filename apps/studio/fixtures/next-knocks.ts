// Three people at the door of the page's project (`fx=door=three`), one of whom keeps asking: each is answered on their own, and leaves it. Simulated.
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
let waiting: readonly LobbyEntry[] = [
  one(1, 'Ana Ruiz', 20_000),
  one(2, 'Rosa Medina', 6 * 60_000, 3),
  one(3, 'Iván Costa', 2 * 60_000),
]
export const threeAtDoor = (): readonly LobbyEntry[] => waiting

/** One of them is answered: the entry as it is then; null for anybody else's. */
export function answersOne(pathname: string): LobbyEntry | null {
  const id = pathname.split('/').at(-2)
  const entry = waiting.find((e) => e.id === id)
  if (!entry) return null
  waiting = waiting.filter((e) => e !== entry)
  setTimeout(() => window.dispatchEvent(new Event('fixture.publish')), 60)
  return { ...entry, status: 'admitted', decidedAt: at(0) }
}
