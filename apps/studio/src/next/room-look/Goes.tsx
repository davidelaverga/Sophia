// And what isn't of one press alone is said at the foot of the page, for as long as it is so (docs/plans/always-known.md): that there is no
// connection and what waits for it, that nobody answers, that something takes long; and that it is over. It comes out as every notice does (rise.ts).
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { followsGoing, linkNow, onGoing, onLink, type Link } from '../../api/going.ts'
import { readsSeen, useHerNow } from '../../features/light/her/now.ts'
import { isMissing } from '../../features/light/her/reads.ts'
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
  missing: 'Part of this page couldn’t be read. We try again every few seconds.',
  back: 'You’re back online.',
  answers: 'Sophia answers again.',
  through: 'It went through.',
} as const

type Over = 'back' | 'answers' | 'through'
const SEEN = 3600
const AGAIN = 6000
const READS_AGAIN = 8000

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
function useAsksAgain(client: QueryClient, quiet: boolean) {
  useEffect(() => {
    if (!quiet) return undefined
    const again = setInterval(() => void client.refetchQueries({ type: 'active' }), AGAIN)
    return () => clearInterval(again)
  }, [quiet, client])
}

/** And what couldn't be read is read again by itself: at once as somebody answers again, and after a while where they had answered all along. */
function useReadsAgain(client: QueryClient, unread: boolean, is: Link['is']) {
  const away = useRef(false)
  useEffect(() => {
    if (is !== 'here') away.current = true
    if (is !== 'here' || !unread) return undefined
    const reads = () => {
      away.current = false
      void client.refetchQueries({ type: 'active', predicate: isMissing })
    }
    const again = setTimeout(reads, away.current ? 0 : READS_AGAIN)
    return () => clearTimeout(again)
  }, [client, unread, is])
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
  const client = useQueryClient()
  useEffect(() => readsSeen(client), [client])
  const { unread, missing } = useHerNow()
  useAsksAgain(client, link.is === 'quiet')
  useReadsAgain(client, unread, link.is)
  useTitle(over)
  const lacks = link.is === 'here' && missing
  const says = wordsOf(link) ?? (lacks ? GOES.missing : over && GOES[over])
  return (
    // The live region is always there: what comes into it is said.
    <div
      className="goes-said"
      data-rises={says ? '' : undefined}
      data-is={lacks ? 'missing' : link.is}
      data-held={link.held > 0 || undefined}
      role="status"
      aria-live="polite"
    >
      {says && (
        <>
          <i aria-hidden data-over={(link.is === 'here' && link.slow === 0 && !lacks) || undefined} />
          <span>{says}</span>
        </>
      )}
    </div>
  )
}
