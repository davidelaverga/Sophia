import { useEffect, useRef, useState } from 'react'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { keepHeld, readHeld, type HeldAt } from '../../app/held-in-tab.ts'
import type { ChatTurn } from './chat-view.ts'

interface Attempt {
  id: string
  exchangeId: string
}

const RETAINED = 20

function asAttempt(value: unknown): Attempt[] {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('id' in value) ||
    !('exchangeId' in value) ||
    typeof value.id !== 'string' ||
    typeof value.exchangeId !== 'string'
  ) {
    return []
  }
  return [{ id: value.id, exchangeId: value.exchangeId }]
}

/** Live packets have no durable receipt. Keep identifiers to report uncertainty after reload, without storing words. */
export function useTypedDelivery(projectId: string, identity: Identity, turns: readonly ChatTurn[]) {
  const account = accountOf(identity)
  const scope: HeldAt = { account, project: projectId, part: 'room-typed' }
  const [pending, setPending] = useState<Attempt[]>(() => {
    const kept = readHeld(scope)
    return Array.isArray(kept) ? kept.flatMap(asAttempt).slice(-RETAINED) : []
  })
  const now = useRef(pending)
  const set = (next: Attempt[]) => {
    now.current = next
    keepHeld(scope, next.length === 0 ? null : next)
    setPending(next)
  }
  const received = (attempt: Attempt) =>
    turns.find((turn) => turn.id === attempt.id && turn.exchangeId === attempt.exchangeId)
  const unavailable = pending.filter((attempt) => !received(attempt))
  useEffect(() => {
    // Use this tab's current ledger so a reply can settle only the exact packet it answers.
    const settled = now.current.filter(({ id, exchangeId }) =>
      turns.some(
        (turn) =>
          turn.id === id && turn.exchangeId === exchangeId && (turn.state === 'complete' || turn.state === 'refused'),
      ),
    )
    if (settled.length === 0) return
    const next = now.current.filter((attempt) => !settled.includes(attempt))
    now.current = next
    keepHeld({ account, project: projectId, part: 'room-typed' }, next.length === 0 ? null : next)
    setPending(next)
  }, [account, projectId, turns])
  return {
    recovered: unavailable.length > 0,
    keep: (attempt: Attempt) => set([...now.current, attempt].slice(-RETAINED)),
    forget: (id: string) => set(now.current.filter((attempt) => attempt.id !== id)),
    dismiss: () => set(now.current.filter((attempt) => !unavailable.includes(attempt))),
  }
}
