// And what isn't of one press alone is said at the foot of the page, for as long as it is so (docs/plans/always-known.md): that there is no
// connection and what waits for it, that nobody answers, that something takes long; and that it is over. It comes out as every notice does (rise.ts).
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { followsGoing, linkNow, onGoing, onLink, type Link } from '../../api/going.ts'
import { drops } from './drops.ts'
import { saysHowItGoes } from './goes.ts'
import './drops.css'
import './goes.css'

export const GOES = {
  offline: 'You’re offline. You can go on reading; what you press goes as soon as you’re back.',
  one: 'You’re offline. What you pressed goes as soon as you’re back.',
  many: (n: number) => `You’re offline. The ${String(n)} things you pressed go as soon as you’re back.`,
  quiet: 'Sophia isn’t answering. We try again every few seconds.',
  slow: 'This is taking longer than usual. It’s still going, and you can go on with something else.',
  back: 'You’re back online.',
  answers: 'Sophia answers again.',
  through: 'It went through.',
} as const

type Over = 'back' | 'answers' | 'through'
const SEEN = 3600
const AGAIN = 6000

const wordsOf = ({ is, held, slow }: Link): string | null => {
  if (is === 'offline') return held === 0 ? GOES.offline : held === 1 ? GOES.one : GOES.many(held)
  if (is === 'quiet') return GOES.quiet
  return slow > 0 ? GOES.slow : null
}

/** That it is over, for a moment. */
function useOver(link: Link): Over | null {
  const [over, setOver] = useState<{ is: Over; n: number } | null>(null)
  const [was, setWas] = useState(link.is)
  if (was !== link.is) {
    setWas(link.is)
    if (link.is === 'here') setOver({ is: was === 'offline' ? 'back' : 'answers', n: (over?.n ?? 0) + 1 })
  }
  useEffect(
    () =>
      onGoing(({ is, long, by }) => {
        if (long && by && is === 'done') setOver((last) => ({ is: 'through', n: (last?.n ?? 0) + 1 }))
      }),
    [],
  )
  useEffect(() => {
    if (!over) return undefined
    const goes = setTimeout(() => setOver(null), SEEN)
    return () => clearTimeout(goes)
  }, [over])
  return over?.is ?? null
}

/** While nobody answers, what the page shows is asked for again: that is how it is known that somebody does. */
function useAsksAgain(quiet: boolean) {
  const client = useQueryClient()
  useEffect(() => {
    if (!quiet) return undefined
    const again = setInterval(() => void client.refetchQueries({ type: 'active' }), AGAIN)
    return () => clearInterval(again)
  }, [quiet, client])
}

/** In another tab, the page's own name says that it is over, until one is back. */
function useTitle(over: Over | null) {
  useEffect(() => {
    if (!over || !document.hidden) return undefined
    const was = document.title
    const says = `✓ ${GOES[over]}`
    document.title = says
    const back = () => {
      if (document.hidden) return
      if (document.title === says) document.title = was
      document.removeEventListener('visibilitychange', back)
    }
    document.addEventListener('visibilitychange', back)
    return undefined
  }, [over])
}

export function Goes() {
  useEffect(followsGoing, [])
  useEffect(saysHowItGoes, [])
  useEffect(drops, [])
  const link = useSyncExternalStore(onLink, linkNow)
  const over = useOver(link)
  useAsksAgain(link.is === 'quiet')
  useTitle(over)
  const says = wordsOf(link) ?? (over && GOES[over])
  return (
    // The live region is always there: what comes into it is said.
    <div
      className="goes-said"
      data-rises={says ? '' : undefined}
      data-is={link.is}
      data-held={link.held > 0 || undefined}
      role="status"
      aria-live="polite"
    >
      {says && (
        <>
          <i aria-hidden data-over={(link.is === 'here' && link.slow === 0) || undefined} />
          <span>{says}</span>
        </>
      )}
    </div>
  )
}
