// The feedback log (the study's fourth part): what Home showed and what the person did with it, so a decision can later
// be measured against it. Kept in the browser only, capped, as ids, kinds, places and times: never a title, a name or a
// word of a message. No service takes it yet (backend request 12), so nothing here leaves the page: simulated.
import type { CandidateKind } from './candidates.ts'

export type FeedbackWhat = 'shown' | 'acted' | 'pinned' | 'unpinned' | 'aside' | 'back' | 'moved'

export interface FeedbackEntry {
  at: number
  what: FeedbackWhat
  /** The candidate's id: its kind and its record id. */
  id: string
  kind: CandidateKind
  /** Where it stood among the cards in front, the lead being 0; null when it was not in front. */
  place: number | null
  /** How the order it stood in came about. */
  order: 'decision' | 'default'
}

export interface FeedbackLog {
  record: (entry: FeedbackEntry) => void
  entries: () => readonly FeedbackEntry[]
}

/** The most entries kept: the oldest go first. */
export const FEEDBACK_KEPT = 200
export const feedbackKey = (account: string): string => `sophia.next.home.feedback:${account}`

export function memoryLog(cap = FEEDBACK_KEPT): FeedbackLog {
  let kept: FeedbackEntry[] = []
  return {
    record: (entry) => {
      kept = [...kept, entry].slice(-cap)
    },
    entries: () => kept,
  }
}

const WHATS: readonly string[] = ['shown', 'acted', 'pinned', 'unpinned', 'aside', 'back', 'moved']

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

function isEntry(e: unknown): e is FeedbackEntry {
  if (!isRecord(e)) return false
  return (
    typeof e.at === 'number' && typeof e.id === 'string' && typeof e.kind === 'string' && WHATS.includes(String(e.what))
  )
}

/** The log over a browser's localStorage (or anything shaped like it). A store that refuses keeps the page's own. */
export function storedLog(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key: string,
  cap = FEEDBACK_KEPT,
): FeedbackLog {
  const read = (): FeedbackEntry[] => {
    try {
      const value: unknown = JSON.parse(storage.getItem(key) ?? '[]')
      return Array.isArray(value) ? value.filter(isEntry) : []
    } catch {
      return []
    }
  }
  // What this page wrote and the store would not keep.
  let unkept: FeedbackEntry[] = []
  const entries = () => [...read(), ...unkept].slice(-cap)
  return {
    // Read again each time: another tab writes the same log.
    record: (entry) => {
      const all = [...entries(), entry].slice(-cap)
      try {
        storage.setItem(key, JSON.stringify(all))
        unkept = []
      } catch {
        unkept = [...unkept, entry].slice(-cap)
      }
    },
    entries,
  }
}
