// The people in the room as the figures they made (docs/plans/table-figures.md), where the map's prototype is offered: its
// parts are a chunk of their own, asked for once, and until they are here, or without it, the room is as it was.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { NEXT } from '../../app/next.ts'
import type * as InRoom from '../figure/in-room.ts'
import type { RoomParticipant } from './room-view.ts'

type Parts = typeof InRoom

const load = import.meta.env.VITE_SOPHIA_MAP === '1' && NEXT ? () => import('../figure/in-room.ts') : null

let here: Parts | null = null

export function useFigureParts(): Parts | null {
  const [parts, setParts] = useState(here)
  useEffect(() => {
    if (parts || !load) return
    // Without them people keep their initial: nothing to say of it.
    void load()
      .then((loaded) => setParts((here = loaded)))
      .catch(() => undefined)
  }, [parts])
  return parts
}

/** This person's account, by which their own figure is kept: the call knows them by another id. */
export const Account = createContext('')

export const figureIn = (account: string) => (person: Pick<RoomParticipant, 'local' | 'identity'>) =>
  person.local ? account : person.identity

/** Someone without a picture: their figure, or `children`. */
export function InPlace({
  person,
  still = false,
  children,
}: {
  person: RoomParticipant
  still?: boolean
  children: ReactNode
}) {
  const parts = useFigureParts()
  const account = useContext(Account)
  if (!parts) return children
  const Shown = still ? parts.StillFace : parts.Face
  return <Shown id={figureIn(account)(person)}>{children}</Shown>
}
