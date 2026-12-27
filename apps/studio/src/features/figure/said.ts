// What someone in the room just wrote, over their head for as long as it takes to read (docs/plans/studio-room.md). It is
// the room's own discussion, which the chat keeps: here only what comes while one is looking, one from each person.
import { useEffect, useRef, useState } from 'react'
import type { DiscussionEntry } from '@sophia/contracts'

export interface Note {
  id: string
  /** Who wrote it, as the call knows them. */
  by: string
  text: string
  asks: boolean
  /** It is for Sophia: it goes to her light. */
  toSophia: boolean
  since: number
}

/** As much of it as is read at a glance; the chat has all of it. */
const MOST = 96
const READS = { least: 3600, each: 48, most: 8000 }
export const readFor = (text: string) => Math.min(READS.most, READS.least + Math.min(MOST, text.length) * READS.each)

/** Whether what someone wrote asks. */
export const asksIn = (text: string): boolean => /[?？]["'»”)]*$/.test(text.trim())

export function noteOf(entry: DiscussionEntry, since: number): Note {
  const words = entry.text.replace(/\s+/g, ' ').trim()
  return {
    id: entry.id,
    by: entry.actorId,
    text: words.length > MOST ? `${words.slice(0, MOST - 1).trimEnd()}…` : words,
    asks: asksIn(words),
    toSophia: entry.intent === 'ask_sophia',
    since,
  }
}

/** What came since: written, not said aloud, and by someone who is here. */
export const fresh = (seen: ReadonlySet<string>, entries: readonly DiscussionEntry[], here: ReadonlySet<string>) =>
  entries.filter((e) => !seen.has(e.id) && e.origin === 'composer' && here.has(e.actorId))

/** One from each, their last; and what was taken back isn't shown. */
export const notesAfter = (was: readonly Note[], came: readonly Note[]): Note[] => {
  const last = new Map([...was, ...came].map((n) => [n.by, n]))
  return [...last.values()]
}

export function useNotes(entries: readonly DiscussionEntry[] | undefined, people: readonly string[]): readonly Note[] {
  const [notes, setNotes] = useState<readonly Note[]>([])
  // What was written before one came is the chat's.
  const seen = useRef<Set<string> | null>(null)
  const here = people.join(' ')
  useEffect(() => {
    if (!entries) return
    const known = seen.current
    seen.current = new Set(entries.map((e) => e.id))
    if (!known) return
    const now = performance.now()
    const came = fresh(known, entries, new Set(here.split(' '))).map((e) => noteOf(e, now))
    const still = seen.current
    setNotes((was) => {
      const next = notesAfter(was, came).filter((n) => still.has(n.id))
      return next.length === was.length && next.every((n, i) => n === was[i]) ? was : next
    })
    for (const note of came)
      setTimeout(() => setNotes((was) => was.filter((n) => n.id !== note.id)), readFor(note.text))
  }, [entries, here])
  return notes
}

/** Someone's head, as the stage has it: the middle of it, its top, and how wide they are. */
export interface Head {
  x: number
  top: number
  wide: number
}

const NOTE = { wide: 208, tall: 56, air: 10, edge: 12 }

/**
 * How far over their head each note is, and how far to a side: over every head it would hide and every note already there,
 * and on the stage.
 */
export function placesOf(
  heads: ReadonlyMap<string, Head>,
  notes: readonly Pick<Note, 'by'>[],
  stage: number,
): ReadonlyMap<string, { up: number; aside: number }> {
  const taken: { x: number; top: number }[] = []
  const all = [...heads.values()]
  return new Map(
    notes.flatMap(({ by }) => {
      const head = heads.get(by)
      if (!head) return []
      const half = NOTE.wide / 2
      const x = Math.max(NOTE.edge + half, Math.min(stage - NOTE.edge - half, head.x))
      const under = all.filter((h) => Math.abs(h.x - x) < half + h.wide / 2).map((h) => h.top)
      let foot = Math.min(head.top, ...under) - NOTE.air
      for (const t of taken.toSorted((a, b) => b.top - a.top))
        if (Math.abs(t.x - x) < NOTE.wide + NOTE.air && foot > t.top - NOTE.air && foot - NOTE.tall < t.top + NOTE.tall)
          foot = t.top - NOTE.air
      taken.push({ x, top: foot - NOTE.tall })
      return [[by, { up: head.top - foot, aside: x - head.x }] as const]
    }),
  )
}
