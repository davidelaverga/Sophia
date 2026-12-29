// A project that opens, or that couldn't be opened (docs/plans/one-sophia.md). She is in the middle, as in the person's own space, and by her it is said
// how it goes and what can be done; once it is there she goes from here to where the section has her. The same for every section: there is one way to
// wait for a project, and one for what went wrong.
import { triesAgain } from '../light/her/now.ts'
import { useState, type ReactNode } from 'react'
import { useSlow } from '../../app/useSlow.ts'
import { useOnline } from '../personal/online.ts'
import { HerLamp } from './HerLamp.tsx'
import { useLampOf } from './world/lamp.ts'
import './opens.css'

export type Shut = 'expired' | 'denied' | 'unreachable'
export interface OpensProps {
  /** Why it can't be shown; null while it opens. */
  shut: Shut | null
  who: string
  /** What else happened as it was closed: that the call ended. */
  also: string | null
  acts: Readonly<Record<'leave' | 'retry' | 'signin', () => void>>
  /** Where this can't be fetched, what is said without it. */
  plain?: ReactNode
}
interface Says {
  words: string
  more: string | null
  act: { words: string; does: keyof OpensProps['acts'] } | null
}

const AGAIN = { words: 'Try again', does: 'retry' } as const
const OFFLINE: Says = {
  words: 'You’re offline',
  more: 'Connect to the internet and your project opens by itself.',
  act: null,
}
const SHUT: Readonly<Record<Shut, (who: string) => Says>> = {
  expired: () => ({
    words: 'You’ve been signed out',
    more: 'Sign in again to go on.',
    act: { words: 'Sign in again', does: 'signin' },
  }),
  denied: (who) => ({
    words: 'You aren’t in this project',
    more: `${who} isn’t a member. Ask a project admin to add you, or open another project.`,
    act: { words: 'Back to projects', does: 'leave' },
  }),
  unreachable: () => ({
    words: 'Couldn’t open your project',
    more: 'Nothing was changed. We try again every few seconds.',
    act: AGAIN,
  }),
}
export function opensSays(shut: Shut | null, who: string, { online, late }: { online: boolean; late: boolean }): Says {
  if (!online && (shut === null || shut === 'unreachable')) return OFFLINE
  if (shut) return SHUT[shut](who)
  return late
    ? { words: 'Still opening your project', more: 'The connection is slow, or our side is.', act: AGAIN }
    : { words: 'Opening your project', more: null, act: null }
}

/**
 * It is tried again by itself every few seconds, and each of those begins as an opening does: what is said stays, with what can be done, until it is open or
 * the person tries it, and then that is what is seen.
 */
function useStays(shut: Shut | null): { is: Shut | null; tries: () => void } {
  const [stays, setStays] = useState<'no' | 'failed' | 'tried'>('no')
  if (shut === 'unreachable' && stays === 'no') setStays('failed')
  if (shut === null && stays === 'tried') setStays('no')
  if (shut !== null && shut !== 'unreachable' && stays !== 'no') setStays('no')
  const is = stays === 'failed' ? 'unreachable' : stays === 'tried' ? null : shut
  return { is, tries: () => setStays('tried') }
}

export function Opens({ shut: now, who, also, acts }: OpensProps) {
  const { is: shut, tries } = useStays(now)
  const online = useOnline()
  const late = useSlow(shut === null)
  useLampOf('.opens-her')
  const { words, more, act } = opensSays(shut, who, { online, late })
  return (
    <main
      className="opens"
      data-content
      data-shut={shut ?? undefined}
      data-says-link={shut !== null || !online || undefined}
    >
      <HerLamp className="opens-her" mode={shut === 'expired' ? 'wait' : 'rest'} comes={shut === null} />
      <div className="opens-says" role={shut === null ? 'status' : 'alert'}>
        <h2 key={words}>{words}</h2>
        {more && <p>{more}</p>}
        {also && <p>{also}</p>}
      </div>
      {act && (
        <button
          type="button"
          className="pill primary"
          onClick={() => {
            if (act.does === 'retry') {
              tries()
              triesAgain()
            }
            acts[act.does]()
          }}
        >
          {act.words}
        </button>
      )}
    </main>
  )
}
