// Forgetting a note with its messages, as the page carries it out (docs/plans/personal-forget-words.md). It is a promise
// about words being gone, so the page never guesses: with no clear answer it reads what stands and says that. What went
// leaves the page at once, by the ids the person was shown, before the space is read again.
import type { QueryClient } from '@tanstack/react-query'
import type { PersonalReceipt, PersonalSpace } from '@sophia/contracts'
import { isControlled, type SpaceRead } from '../../api/personal.ts'
import { replyLost } from '../../api/reply-lost.ts'
import { once } from './once.ts'
import { ForgetRefused, movedOn, refusedAsErased } from './write-words.ts'

/** Ids of what this page forgot in the account's conversation, for what was read back of it: ids only, no words. */
export const forgottenKey = (name: string) => ['personal', name, 'forgotten'] as const

/** Whether the note is still kept, by a read made now; null when none could be made (offline, or it failed). */
async function stillKept(client: QueryClient, name: string, noteId: string): Promise<boolean | null> {
  const queryKey = ['personal', name]
  try {
    await client.invalidateQueries({ queryKey, exact: true }, { throwOnError: true })
  } catch {
    return null
  }
  // Offline, the read waits instead of failing: what is cached is still marked as not read again.
  const state = client.getQueryState<SpaceRead>(queryKey)
  if (!state?.data || state.isInvalidated || state.fetchStatus !== 'idle') return null
  return state.data.notes.some((n) => n.id === noteId)
}

/** The space without the note and what went with it: messages, and suggestions under those that stay. */
function without(space: PersonalSpace, noteId: string, gone: ReadonlySet<string>): PersonalSpace {
  return {
    ...space,
    notes: space.notes
      .filter((n) => n.id !== noteId)
      .map((n) => (n.fromTurnId && gone.has(n.fromTurnId) ? { ...n, fromTurnId: null } : n)),
    turns: space.turns
      .filter((t) => !gone.has(t.id))
      .map((t) => (t.suggestion && gone.has(t.suggestion.id) ? { ...t, suggestion: null } : t)),
  }
}

/**
 * What went leaves everything this page keeps, then the space is read again: a read that fails shows none of it, and
 * the page stands meanwhile (what is being typed stays). A controlled space's read is one whole (its views and windows
 * hold together), so it goes and is read afresh instead. So does Home's list, which shows her unseen replies.
 */
async function letGo(client: QueryClient, name: string, noteId: string, gone: ReadonlySet<string>): Promise<void> {
  const queryKey = ['personal', name]
  await client.cancelQueries({ queryKey })
  const space = client.getQueryData<SpaceRead>(queryKey)
  void client.resetQueries({ queryKey: ['vision', 'needs'] })
  void client.resetQueries({ queryKey: ['mentions', 'needs'] })
  if (!space || isControlled(space)) {
    await client.resetQueries({ queryKey })
    return
  }
  client.removeQueries({ queryKey: [...queryKey, 'waiting'] })
  client.setQueryData<ReadonlySet<string>>(forgottenKey(name), (before) => new Set([...(before ?? []), ...gone]))
  client.setQueryData<SpaceRead>(queryKey, without(space, noteId, gone))
  await client.invalidateQueries({ queryKey, exact: true })
}

/** Forgets the note: resolves once it is gone and out of the page, or fails with what is true (ForgetRefused). */
export async function forgetNote(
  client: QueryClient,
  name: string,
  what: { noteId: string; gone: ReadonlySet<string> },
  send: (key: string) => Promise<PersonalReceipt>,
): Promise<void> {
  // Once an attempt got no answer it may have gone, whatever a later attempt says.
  const sent = { lost: false }
  try {
    await once((key) =>
      send(key).catch((err: unknown) => {
        sent.lost ||= replyLost(err)
        throw err
      }),
    )
  } catch (err: unknown) {
    if (refusedAsErased(err)) {
      await client.resetQueries({ queryKey: ['personal', name] })
      throw err
    }
    if (!sent.lost && !movedOn(err)) throw err
    const kept = await stillKept(client, name, what.noteId)
    if (!sent.lost) throw new ForgetRefused(kept === false ? 'already-gone' : 'changed')
    if (kept !== false) throw new ForgetRefused(kept === null ? 'unknown' : 'still-here')
  }
  await letGo(client, name, what.noteId, what.gone)
}
