// The person's own space, on their Home: where they left it with Sophia, and what they kept. Only they see it, and it says so.
// It is their space's own read (useSpaceGlance), so it goes when that does; while it can't be read, the way there is still here.
import type { SpaceRead } from '../../api/personal.ts'
import { Mark } from '../../app/Mark.tsx'

/** Their own words, by which they know it again: what she answered says nothing out of its place. */
export function Space({ space, onPersonal }: { space: SpaceRead | undefined; onPersonal: () => void }) {
  const last = space?.turns.findLast((t) => t.author === 'person')
  if (!last) return null
  return (
    <button type="button" className="hb-piece hb-space" data-moves="space" data-about="" onClick={onPersonal}>
      <Mark size={26} />
      <span className="hb-only">Your conversation with Sophia</span>
      <span className="hb-said">{`“${last.text.trim()}”`}</span>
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
