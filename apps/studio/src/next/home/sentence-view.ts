// The words on a Home card, from typed fields with fixed templates (04 section 1: no model writes card text). Pure.
// Where today's Home already has words for the same need (NEED_WORDS, untilWords, guestWaited) they are imported, so the
// pilot never says something different for the same need. Other people's words appear only as quoted text.
import { NEED_WORDS, guestWaited, untilWords } from '../../features/personal/needs-you.ts'
import type { Candidate } from './candidates.ts'
import type { NeedFacts } from './to-candidates.ts'

/** The most a sentence may hold (the catalog's limit, 04 section 2). */
export const SENTENCE_MAX = 160
const HOUR = 3_600_000
const QUOTE_MIN = 12

type Parts = Candidate['sentence'][number][]

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/**
 * `text` cut to at most `max` UTF-16 units, at a character boundary (a whole emoji, a letter with its combining marks),
 * ending in an ellipsis when it was cut.
 */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text
  if (max <= 1) return max === 1 ? '…' : ''
  let out = ''
  for (const { segment } of graphemes.segment(text)) {
    if (out.length + segment.length > max - 1) break
    out += segment
  }
  return `${out.trimEnd()}…`
}

/** A lead-in, then the record's words in quotes (cut to fit), then an optional tail. Never longer than SENTENCE_MAX. */
function quoting(lead: string, quote: string, tail = ''): Parts {
  const head = cutText(lead, SENTENCE_MAX - QUOTE_MIN - 2 - tail.length)
  const room = SENTENCE_MAX - head.length - tail.length - 2
  const parts: Parts = [{ text: head }, { text: `“${cutText(quote, room)}”`, strong: true }]
  return tail === '' ? parts : [...parts, { text: tail }]
}

export const NOTHING = 'Something is waiting for you.'
const LETS = ['Let ', ' into the call?'] as const

/** The sentence for a need: a fixed template per kind over its typed fields. */
export function sentenceFor(need: NeedFacts): Parts {
  const title = need.title.trim()
  if (title === '') return [{ text: NOTHING }]
  switch (need.kind) {
    case 'decision':
      return quoting('A decision is waiting: ', title)
    case 'permission':
      return quoting('Permission is asked: ', title)
    case 'mention':
      // The words themselves are the card's evidence (evidence-view.ts): the sentence says only who.
      return [
        { text: cutText(need.detail?.trim() || 'You were mentioned', SENTENCE_MAX - 1), strong: true },
        { text: '.' },
      ]
    // The service gives a guest's name alone, and the first words of what Sophia wrote.
    case 'guest':
      return [
        { text: LETS[0] },
        { text: cutText(title, SENTENCE_MAX - LETS.join('').length), strong: true },
        { text: LETS[1] },
      ]
    case 'reply':
      return quoting('Sophia replied: ', title)
    default:
      return quoting('Something is waiting: ', title)
  }
}

/** Where a need's expiry stands, in the words of today's Home ("expires in 20 min", "expired"). */
function expiryState(at: number, now: number, kind: NeedFacts['kind']): NonNullable<Candidate['state']> {
  const left = at - now
  if (left <= 0) return { tone: 'stop', words: 'Expired' }
  const tone = left <= HOUR ? 'stop' : 'wait'
  // What is asked of them says so, and in how long: with no answer by then nothing is chosen.
  if (kind === 'decision') return { tone, words: `Answer ${untilWords(at, now).replace(/^in (?!a )/u, 'within ')}` }
  return { tone, words: `Expires ${untilWords(at, now)}` }
}

/** The state beside the scope: the deadline when there is one, a guest's wait, else that it waits on the person. */
export function stateFor(need: NeedFacts, now: number): Candidate['state'] {
  const at = need.expiresAt === null ? Number.NaN : Date.parse(need.expiresAt)
  if (!Number.isNaN(at)) return expiryState(at, now, need.kind)
  if (need.kind === 'guest') {
    const waited = guestWaited(need.at, now)
    if (waited !== null) return { tone: 'wait', words: waited }
  }
  return need.kind === 'reply' || need.kind === 'mention' ? null : { tone: 'wait', words: 'Waiting on you' }
}

/** The press that opens a permission's task: the Resources sheet's own words for it. */
export const OPEN_IN_TASKS = 'Open in Tasks'
const PILL_MAX = 40

/** "Open Onboarding pilot": the press that goes to the project's room, where its door stands. */
const openProject = (need: NeedFacts): string => {
  const title = need.projectTitle?.trim() ?? ''
  return title === '' ? 'Open' : cutText(`Open ${title}`, PILL_MAX)
}

/**
 * What a press can do: the need's own word (today's NEED_WORDS), and for a reply, Mark seen. Plain: Open only.
 *
 * Two kinds say what their press does here, not today's word. A permission is answered in the tool that asked: the
 * Studio only shows it, on the task that waits for it, so its press says where it goes and «Allow or refuse» is not
 * offered. A guest is let in where the card stands (`letIn`, handlers.ts); the door's other answers are in the room,
 * one press away.
 */
export function actionsFor(need: NeedFacts): Candidate['actions'] {
  switch (need.kind) {
    case 'permission':
      return [{ name: 'openRecord', label: OPEN_IN_TASKS, primary: true }]
    case 'guest':
      return [
        { name: 'openRecord', label: openProject(need), primary: false },
        { name: 'letIn', label: NEED_WORDS.guest, primary: true },
      ]
    case 'decision':
    case 'mention':
      return [{ name: 'openRecord', label: NEED_WORDS[need.kind], primary: true }]
    case 'reply':
      return [
        { name: 'openRecord', label: NEED_WORDS.reply, primary: false },
        { name: 'markSeen', label: 'Mark seen', primary: true },
      ]
    default:
      return [{ name: 'openRecord', label: 'Open', primary: true }]
  }
}
