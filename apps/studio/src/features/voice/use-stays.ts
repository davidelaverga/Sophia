// What stays of what this person says to Sophia, for all of the room that says it: her name, what lets her hear them, and the board.
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import type { Snapshot } from '@sophia/contracts'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { useNoteConsent } from '../mission/use-note-consent.ts'
import { DOCK } from './dock-words.ts'
import type { FloorView } from './room-view.ts'
import { heardNext, notedFrom, notesOf, UNHEARD, type Heard, type Noted, type Notes } from './stays.ts'

export interface StaysHere {
  projectId: string
  identity: Identity
  notes: Notes
  noted: readonly Noted[]
  heard: Heard
  busy: boolean
  /** The last choice had no answer. */
  failed: boolean
  choose: (consent: 'accepted' | 'declined') => Promise<boolean>
  open: boolean
  setOpen: (open: boolean) => void
}

/** Null until the brief was read, for a guest, who can't read it, and in today's app. */
export const Stays = createContext<StaysHere | null>(null)
export const useStaysHere = (): StaysHere | null => useContext(Stays)

/** By project, so a look at another section doesn't lose it. */
const kept = new Map<string, Heard>()

function useHeard(projectId: string, since: number | null, exchange: string | null): Heard {
  const [heard, setHeard] = useState(() => kept.get(projectId) ?? UNHEARD)
  const next = heardNext(heard, since, exchange)
  if (next !== heard) setHeard(next)
  useEffect(() => void kept.set(projectId, heard), [projectId, heard])
  return next
}

interface Room {
  projectId: string
  identity: Identity
  snapshot: Snapshot | undefined
  floor: FloorView
  since: number | null
}

export function useStays({ projectId, identity, snapshot, floor, since }: Room): StaysHere | null {
  const reads = DOCK.said && identity.role !== 'guest'
  const { mission, busy, failed, choose } = useNoteConsent({
    projectId,
    identity,
    cursor: snapshot?.cursor,
    on: reads && snapshot !== undefined,
  })
  const exchange = floor.mine && since !== null ? (snapshot?.room.sophia.exchangeId ?? null) : null
  const heard = useHeard(projectId, since, exchange)
  const [open, setOpen] = useState(false)
  const read = reads ? mission.data : undefined
  const noted = useMemo(
    () => (read ? notedFrom(read.entries, tokenSubject(identity.token) ?? '', heard) : []),
    [read, identity.token, heard],
  )
  if (!read) return null
  return { projectId, identity, notes: notesOf(read.notePolicy), noted, heard, busy, failed, choose, open, setOpen }
}
