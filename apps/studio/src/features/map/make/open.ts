// Which of the things Sophia makes has the board (docs/plans/made-on-the-board.md), kept while one goes about the project: whoever left the
// room as it was made comes back to it. Outside React.
import { useSyncExternalStore } from 'react'

let open: string | null = null
const told = new Set<() => void>()
export function openMaking(id: string | null): void {
  if (id === open) return
  open = id
  for (const tell of told) tell()
}
const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
export const useOpenMaking = (): string | null =>
  useSyncExternalStore(
    listen,
    () => open,
    () => null,
  )
