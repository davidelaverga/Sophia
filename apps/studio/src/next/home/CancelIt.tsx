// The way back from a meeting that was just called with one press (Begin.tsx, AfterMeeting.tsx): under what Home says of it, for as
// long as this page has it. It is called off by the Studio's own action.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { RoomSession } from '@sophia/contracts'
import { cancelSession } from '../../api/access.ts'

export const CANCELS = { go: 'Cancel this meeting', going: 'Cancelling it…' } as const

interface Props {
  session: Pick<RoomSession, 'id'>
  token: string
  viewer: string
  onCancelled: () => void
}

export function CancelIt({ session, token, viewer, onCancelled }: Props) {
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState('')
  const cancel = async () => {
    if (busy) return
    setBusy(true)
    setWrong('')
    try {
      await cancelSession(token, session.id)
      // Its project has all of its meetings, and the list the next one.
      void client.invalidateQueries({ queryKey: ['snapshot'] })
      await client.invalidateQueries({ queryKey: ['projects', viewer] })
      onCancelled()
    } catch (error: unknown) {
      setWrong(error instanceof Error ? error.message : 'We couldn’t confirm it was cancelled. Try again: it’s safe.')
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" className="hb-later" aria-busy={busy || undefined} onClick={() => void cancel()}>
        {busy ? CANCELS.going : CANCELS.go}
      </button>
      <p className="hb-said-of" role="status">
        {wrong}
      </p>
    </>
  )
}
