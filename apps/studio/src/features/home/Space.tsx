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

export function Space({ identity, onPersonal }: Props) {
  const last = useSpace(identity).is?.turns.findLast((t) => t.author === 'sophia')
  return (
    <button type="button" className="hb-piece hb-space" data-moves="space" data-about="" onClick={onPersonal}>
      <Mark size={26} />
      <span className="hb-said">{last ? lastOf(last.text) : 'Write to Sophia about anything'}</span>
      <span className="hb-only">Only you and Sophia see this</span>
    </button>
  )
}

/** The end of what she said last: that is where one goes on from. */
const lastOf = (text: string): string =>
  text
    .trim()
    .split(/(?<=[.?!])\s+/u)
    .slice(-2)
    .join(' ')

export function Notes({ identity, onPersonal }: Props) {
  const notes = useSpace(identity).is?.notes ?? []
  if (notes.length === 0) return null
  return (
    <button type="button" className="hb-piece hb-notes" data-moves="notes" onClick={onPersonal} aria-label="Your notes">
      {notes.slice(0, 3).map(({ id, text }) => (
        <span key={id} data-about="">
          {text}
        </span>
      ))}
    </button>
  )
}
