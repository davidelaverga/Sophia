// What the page on screen still has to read, or couldn't (docs/plans/one-sophia.md): she is seen at it, wherever it is, and no place has a sign of its
// own for it. Every read goes through the account's one cache, so it is known here for all of them. What there is already, and is only read again, isn't
// waited for by anybody, and isn't told.
import type { Query, QueryClient } from '@tanstack/react-query'

export interface Reads {
  reading: boolean
  failed: boolean
  /** Something couldn't be read the last time, though it is being read again by now. */
  missing: boolean
  /** How many of what couldn't be read could be, after all. */
  recovered: number
}
/** What the cache holds of a read, as much of it as is asked here. */
type Read = Pick<Query, 'queryHash' | 'getObserversCount'> & {
  state: Pick<Query['state'], 'data' | 'status' | 'fetchStatus' | 'error'>
}

/** So the browser says that a request got nowhere, or was given up. */
const LOST: ReadonlySet<string> = new Set(['TypeError', 'AbortError', 'TimeoutError'])
/** Nobody answered, or not now. A refusal is an answer, and so is that there is no such thing there (501): it is said where it is, if it matters. */
const unanswered = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false
  if ('status' in error && typeof error.status === 'number') return error.status >= 500 && error.status !== 501
  return 'name' in error && typeof error.name === 'string' && LOST.has(error.name)
}

/** Whether there is nothing of it, for nobody answered. */
export const isMissing = ({ state }: Pick<Read, 'state'>): boolean =>
  state.data === undefined && state.status === 'error' && unanswered(state.error)

/** `lost`: what couldn't be read until now, kept from one time to the next. */
export function readsOf(all: readonly Read[], lost: Set<string>): Reads {
  const now: Reads = { reading: false, failed: false, missing: false, recovered: 0 }
  const shown = new Set<string>()
  for (const { queryHash, state } of all.filter((one) => one.getObserversCount() > 0)) {
    shown.add(queryHash)
    if (state.data !== undefined) {
      if (lost.delete(queryHash)) now.recovered += 1
    } else if (state.fetchStatus === 'fetching') now.reading = true
    else if (isMissing({ state })) {
      now.failed = true
      lost.add(queryHash)
    }
  }
  // Nobody looks at it any more: whether it can be read is nobody's joy.
  for (const hash of lost) if (!shown.has(hash)) lost.delete(hash)
  return { ...now, missing: lost.size > 0 }
}

/** All that changes at once is looked at once. */
const TOGETHER = 40

export function followsReads(client: QueryClient, tell: (reads: Reads) => void): () => void {
  const lost = new Set<string>()
  let soon: ReturnType<typeof setTimeout> | undefined
  const looks = () => {
    soon = undefined
    tell(readsOf(client.getQueryCache().getAll(), lost))
  }
  const stops = client.getQueryCache().subscribe(() => {
    soon ??= setTimeout(looks, TOGETHER)
  })
  looks()
  return () => {
    clearTimeout(soon)
    stops()
    tell({ reading: false, failed: false, missing: false, recovered: 0 })
  }
}

/** There is nothing of it, and it was tried in vain. */
const lacks = ({ state }: Query) =>
  state.data === undefined &&
  (state.status === 'error' || (state.fetchStatus === 'fetching' && state.fetchFailureCount > 0))
/**
 * What couldn't be read is asked for at this moment. One that is between two tries of its own would let a press pass, and nothing would be seen of it
 * for some seconds: that wait is over.
 */
export async function readsNow(client: QueryClient): Promise<void> {
  const all = client.getQueryCache().findAll({ type: 'active', predicate: lacks })
  const these = new Set(all.map(({ queryHash }) => queryHash))
  const predicate = ({ queryHash }: Query) => these.has(queryHash)
  await client.cancelQueries({ predicate }, { silent: true })
  await client.refetchQueries({ type: 'active', predicate })
}
