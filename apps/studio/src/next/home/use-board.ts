// Home as a board of pieces (docs/plans/home-board.md) is a chunk of its own, asked for only where the build turns the map on. One
// that can't be fetched is no board: Home is whole without it, as cards, until the page is loaded again (a browser that failed to
// fetch a module has it as failed from then on).
import { useEffect, useState, type ComponentType } from 'react'
import type { HomeBoardProps } from '../../features/home/HomeBoard.tsx'

type Board = ComponentType<HomeBoardProps>

let here: Board | null = null
const fetchBoard =
  import.meta.env.VITE_SOPHIA_MAP === '1'
    ? () =>
        import('../../features/home/HomeBoard.tsx').then(
          (m): Board | null => (here = m.HomeBoard),
          () => null,
        )
    : null

/** The board, on its way until it is here; null where there is none. */
export function useBoard(): Board | 'coming' | null {
  const [board, setBoard] = useState<Board | 'coming' | null>(() => here ?? (fetchBoard && 'coming'))
  useEffect(() => {
    if (here !== null || fetchBoard === null) return undefined
    let on = true
    void fetchBoard().then((found) => {
      if (on) setBoard(() => found)
    })
    return () => {
      on = false
    }
  }, [])
  return board
}
