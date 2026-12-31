// The Home composer's state: the draft kept on the device (the Personal composer's own record, so a refresh keeps it and
// the Personal space shows the same words), one send at a time, and how the last one went. The send is
// `sendPersonalTurn` through `sendWords`; this adds nothing of its own to the wire.
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState } from 'react'
import { sendPersonalTurn } from '../../api/personal.ts'
import { WRITE_TIMEOUT_MS } from '../../api/client.ts'
import { draftOf, goingOut, keptOnDevice, onOpening, oneAtATime, readKept } from '../../features/personal/draft.ts'
import type { Draft, Kept } from '../../features/personal/draft.ts'
import { sendWords, settle } from './composer-send.ts'
import { canSend, IDLE, outShown } from './composer-view.ts'
import type { Out, Phase } from './composer-view.ts'

interface Args {
  /** Whose draft this is (`accountOf`). */
  account: string
  /** The account's key in the query cache (the identity's name), to read Personal again after a send. */
  name: string
  token: string
  /** The personal space's epoch, from the projects read: an erasure anywhere moves it. */
  epoch: number
}

const opened = (account: string, epoch: number) => onOpening(readKept(account, epoch), Date.now())

export function useComposer({ account, name, token, epoch }: Args) {
  const client = useQueryClient()
  const first = useState(() => opened(account, epoch))[0]
  const [draft, setDraft] = useState<Draft | null>(first.draft)
  const [phase, setPhase] = useState<Phase>(first.back ? { kind: 'failed', why: 'unconfirmed' } : IDLE)
  // The words on their way, shown over the field while they go and once they are received (I-1: the pending row, then
  // the delivered row). Words that did not go are back in the field, so they are not shown twice. Kept with the
  // epoch they were written in: an erasure takes them from sight.
  const [out, setOut] = useState<Out | null>(null)
  // The epoch the field's words were read in: a later one is an erasure, which takes the words from the field.
  const [readIn, setReadIn] = useState(epoch)
  if (epoch !== readIn) {
    setReadIn(epoch)
    const again = opened(account, epoch)
    setDraft(again.draft)
    // What went out in the erased epoch goes with it (outShown hides it at once; this lets it go for good).
    setOut(null)
  }
  // What was typed since the send began, for words that come back (an event handler writes it, never a render).
  const typed = useRef(first.draft?.text ?? '')
  const keep = useCallback(
    (change: (kept: Kept) => Kept): Kept => {
      const now = change(readKept(account, epoch))
      keptOnDevice(account, now, epoch)
      return now
    },
    [account, epoch],
  )
  const change = useCallback(
    (text: string) => {
      typed.current = text
      const next = text ? draftOf(text) : null
      setDraft(next)
      keep((kept) => ({ ...kept, draft: next }))
      setPhase((was) => (was.kind === 'sending' ? was : IDLE))
    },
    [keep],
  )
  const text = draft?.text ?? ''
  const send = useCallback(async (): Promise<void> => {
    if (!draft || !canSend({ epoch, text, phase })) return
    const words = { text: draft.text.trim(), key: draft.key }
    // I-1: said at once, in the press itself, before anything is asked of the service.
    setPhase({ kind: 'sending' })
    setOut({ text: words.text, epoch })
    const outcome = await oneAtATime(account, async (taken) => {
      if (taken) return 'taken' as const
      keep((kept) => goingOut(kept, words, Date.now() + WRITE_TIMEOUT_MS))
      typed.current = ''
      setDraft(null)
      return sendWords({ send: (key, body) => sendPersonalTurn(token, key, epoch, body) }, words)
    })
    if (outcome === 'taken') {
      setPhase({ kind: 'waiting' })
      setOut(null)
      return
    }
    const after = settle(readKept(account, epoch), words, outcome, typed.current)
    keptOnDevice(account, after.kept, epoch)
    typed.current = after.draft?.text ?? ''
    setDraft(after.draft)
    setPhase(outcome === 'sent' ? { kind: 'sent' } : { kind: 'failed', why: outcome })
    if (outcome !== 'sent') setOut(null)
    // What she may now answer is read again where Personal next looks.
    if (outcome === 'sent') void client.invalidateQueries({ queryKey: ['personal', name], exact: true })
  }, [draft, epoch, text, phase, account, keep, token, client, name])
  return { text, phase, out: outShown(out, phase, epoch), change, send }
}
