// The person's own space, on their Home: where they left it with Sophia, and what they kept. Only they see it, and it says so.
// It is their space's own read (useSpaceGlance), so it goes when that does; while it can't be read, the way there is still here.
import type { SpaceRead } from '../../api/personal.ts'
import { Mark } from '../../app/Mark.tsx'
import { browserStore, seenOf, standsOf } from '../personal/face/answered.ts'
import { useMaking, type Making } from '../personal/face/making.ts'
import { readKept } from '../personal/draft.ts'

interface Left {
  /** What of it isn't over, or is new; null where it was only left there. */
  says: string | null
  words: string
  is?: 'thinking' | 'answered' | 'failed' | 'unsent'
}
/**
 * Their own words, by which they know it again: what she answered says nothing out of its place, but where it is new. What was written
 * and never sent comes first: nobody else knows of it.
 */
function leftOf(space: SpaceRead | undefined, account: string): Left | null {
  const last = space?.turns.findLast((t) => t.author === 'person')
  if (!space || !last) return null
  const draft = readKept(account, space.epoch).draft?.text.trim()
  if (draft) return { is: 'unsent', says: 'You left this unsent', words: draft }
  const stands = standsOf(space, seenOf(browserStore(), account, space.epoch))
  if (stands?.is === 'answered') return { is: 'answered', says: 'Sophia answered you', words: stands.text }
  const words = last.text
  if (stands?.is === 'thinking') return { is: 'thinking', says: 'Sophia is thinking', words }
  return stands ? { is: 'failed', says: 'Sophia couldn’t answer this one', words } : { says: null, words }
}

/** What she is making there, or made while one was here. */
const MADE = { making: 'thinking', ready: 'answered', stuck: 'failed' } as const
const madeAs = ({ is, says, name }: Making): Left => ({ is: MADE[is], says, words: name })

interface SpaceProps {
  space: SpaceRead | undefined
  account: string
  onPersonal: () => void
}
export function Space({ space, account, onPersonal }: SpaceProps) {
  const making = useMaking()
  const left = making ? madeAs(making) : leftOf(space, account)
  if (!left) return null
  return (
    <button
      type="button"
      className="hb-piece hb-space"
      data-moves="space"
      data-about=""
      data-is={left.is}
      onClick={onPersonal}
    >
      <Mark size={26} />
      <span className="hb-only">{left.says ?? 'Your conversation with Sophia'}</span>
      <span className="hb-said">{making || left.is === 'answered' ? left.words : `“${left.words.trim()}”`}</span>
    </button>
  )
}

export function Notes({ space, onNotes }: { space: SpaceRead | undefined; onNotes: () => void }) {
  const notes = space?.notes ?? []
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
