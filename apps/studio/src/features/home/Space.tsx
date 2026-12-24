// The person's own space, on their Home: where they left it with Sophia, and what they kept. Only they see it, and it says so.
// It is read as their space itself is; while it can't be, the way there is still here.
import { useQuery } from '@tanstack/react-query'
import type { PersonalSpace } from '@sophia/contracts'
import { getPersonalSpace } from '../../api/personal.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { Mark } from '../../app/Mark.tsx'

interface Props {
  identity: Identity
  onPersonal: () => void
}

const FRESH = 30_000
export function useSpace(identity: Identity): { is: PersonalSpace | undefined; read: boolean } {
  const { token } = identity
  const { data, failureCount } = useQuery({
    queryKey: ['home-space', accountOf(identity)],
    queryFn: ({ signal }) => getPersonalSpace(token, null, signal),
    staleTime: FRESH,
    retry: 1,
  })
  return { is: data, read: data !== undefined || failureCount > 0 }
}

/** Their own words, by which they know it again: what she answered says nothing out of its place. */
export function Space({ identity, onPersonal }: Props) {
  const last = useSpace(identity).is?.turns.findLast((t) => t.author === 'person')
  if (!last) return null
  return (
    <button type="button" className="hb-piece hb-space" data-moves="space" data-about="" onClick={onPersonal}>
      <Mark size={26} />
      <span className="hb-only">Your conversation with Sophia</span>
      <span className="hb-said">{`“${last.text.trim()}”`}</span>
    </button>
  )
}

export function Notes({ identity, onNotes }: { identity: Identity; onNotes: () => void }) {
  const notes = useSpace(identity).is?.notes ?? []
  if (notes.length === 0) return null
  return (
    <button type="button" className="hb-piece hb-notes" data-moves="notes" onClick={onNotes}>
      <strong>Your notes</strong>
      {notes.slice(0, 3).map(({ id, text }) => (
        <span key={id} data-about="">
          {text}
        </span>
      ))}
    </button>
  )
}
