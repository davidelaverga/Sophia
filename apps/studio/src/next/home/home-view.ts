// What Home shows and says, pure (02 section 5.1, 04 section 4): the lead, the four beside it, "Everything waiting",
// and the words around them. Order is the rules' (decide/rules.ts); no model is asked in this slice.
import { orderCandidates, place, split } from '../decide/rules.ts'
import type { Candidate } from './candidates.ts'
import { phase } from './expired.ts'

export interface HomeView {
  lead: Candidate | null
  /** Up to four beside the lead. */
  beside: Candidate[]
  /** "Everything waiting": the rest in order, then the expired ones that are kept. */
  waiting: Candidate[]
  /** Needs not shown because who can see them is not known (counted by toCandidates). */
  dropped: number
  /** Expired past the keeping time, or let go: not shown. */
  gone: number
  /** The order of the active candidates, to give back as `previousOrder` so a new arrival is placed, not re-sorted. */
  order: string[]
  /** Ids that arrived since `previousOrder`: shown with a "new" mark until the next recompute. */
  fresh: string[]
}

export interface HomeInput {
  candidates: readonly Candidate[]
  dropped: number
  now: number
  letGo: ReadonlySet<string>
  /** The order shown before, when this is a refresh between recomputes (rule 5); omit on load. */
  previousOrder?: readonly string[] | undefined
}

export function homeView({ candidates, dropped, now, letGo, previousOrder }: HomeInput): HomeView {
  const { active, expired, gone } = phase(candidates, now, letGo)
  const placed = previousOrder ? place(previousOrder, active, now) : { order: orderCandidates(active, now), fresh: [] }
  const { lead, visible, waiting } = split(placed.order)
  return {
    lead,
    beside: visible,
    waiting: [...waiting, ...expired],
    dropped,
    gone: gone.length,
    order: placed.order.map((c) => c.id),
    fresh: placed.fresh,
  }
}

/** Every candidate in one plain ordered list, as the List view shows it: the same order as the cards, then the kept. */
export const listOf = (view: HomeView): Candidate[] => [
  ...(view.lead ? [view.lead] : []),
  ...view.beside,
  ...view.waiting,
]

// ---- Words -----------------------------------------------------------------------------------------------------

export const waitingHeading = (count: number): string => `Everything waiting (${count})`
/** «3 things wait on you»; «Nothing waits on you right now» with none. */
const waitingWords = (count: number): string => {
  if (count === 0) return 'Nothing waits on you right now'
  return count === 1 ? '1 thing waits on you' : `${String(count)} things wait on you`
}
export const EMPTY_LINE = waitingWords(0)
export const LIST_VIEW = 'List view'
/** Shown once the person has moved a card: their arrangement is given back for Sophia's. */
export const SOPHIAS_ORDER = 'Back to Sophia’s order'
/** Said to a screen reader once a card was moved by the keyboard: where it stands now. */
export const movedWords = (to: number, of: number): string => `Moved to place ${String(to)} of ${String(of)}.`
export const CARD_VIEW = 'Card view'
export const NEW_MARK = 'new'
export const LET_GO = 'Let it go'
/** While "Let it go" is held: what the row says, and the press that takes it back. Proposed copy, to be approved. */
export const LET_GO_HELD = 'Let go.'
export const UNDO = 'Undo'
/** How long the way back is offered: the six seconds the Studio's own Undo has. */
export const HELD_MS = 6000
/** How long the row folds away once its hold is over: the enter duration (240 ms) and a little room. */
export const FOLD_MS = 260
/**
 * Under "Nothing waits on you right now", where Home reads what needs the person: what will stand here, so an empty Home
 * says what it is for. Proposed copy, to be approved.
 */
export const EMPTY_TEACH = 'When a decision, a permission or a mention waits on you, it shows up here.'
/** The row's note and its press: an expired row offers to let it go, a held one says so and offers the way back. */
export const expiredRow = (held: boolean): { note: string; press: string } =>
  held ? { note: LET_GO_HELD, press: UNDO } : { note: EXPIRED_NOTE, press: LET_GO }
export const EXPIRED_NOTE = 'Past its deadline. Kept here for a few days.'
export const SOURCE_NOTE = {
  live: '',
  replayed: 'Replayed from a recording',
  simulated: 'Simulated · made-up content, no account',
} as const
export const HOME_LABEL = 'What waits on you'
export const HOME_NAME = 'Home'
export const WAITING_LABEL = 'Everything waiting'
/** The last re-read failed: the cards are the ones read before it. */
export const REFRESH_FAILED = 'Couldn’t refresh what waits on you. This is what was read last.'

/** "1 new thing arrived" for the live region: what came in since the last read, placed at the end of the visible set. */
export const newWords = (count: number): string =>
  count === 1 ? '1 new thing arrived.' : `${count} new things arrived.`

/**
 * The note for cards that could not be drawn as cards (the surface fell back to its plain list): how many times, and the
 * validator's and host's stable codes. Codes only: never a spec's words, so nothing a person wrote reaches it.
 */
export const problemsNote = (tally: ProblemTally): string =>
  `Shown as a plain list ${tally.times === 1 ? 'once' : `${tally.times} times`} (${tally.codes.join(', ')}).`

export interface ProblemTally {
  times: number
  codes: readonly string[]
}

export const NO_PROBLEMS: ProblemTally = { times: 0, codes: [] }

const CODE = /^[a-z_]{1,40}$/

/** The tally after one report from the surface: its host codes, and the validator's own for an invalid spec. */
export function tallyProblems(was: ProblemTally, problems: readonly { code: string; detail: string }[]): ProblemTally {
  const found = problems.flatMap((p) => [p.code, ...(p.code === 'spec_invalid' ? p.detail.split(', ') : [])])
  const codes = [...new Set([...was.codes, ...found.filter((c) => CODE.test(c))])].toSorted()
  return problems.length === 0 ? was : { times: was.times + 1, codes }
}

/** "3 things wait on you", for the live region. `more`: what waits and is none of these (asked.ts). */
export const countWords = (view: HomeView, more = 0): string => waitingWords(listOf(view).length + more)

export const droppedWords = (count: number): string =>
  count === 1
    ? '1 thing is not shown because who can see it is not known.'
    : `${count} things are not shown because who can see them is not known.`

export const goneWords = (count: number): string =>
  count === 1
    ? '1 older item has passed its deadline and is not shown.'
    : `${count} older items have passed their deadline and are not shown.`

export const LOADING = 'Reading what waits on you…'
export const READ_FAILED = 'Couldn’t read what waits on you.'
export const TRY_AGAIN = 'Try again'
export const STOP_WAITING = 'Stop waiting'
export const STOPPED = 'You stopped waiting. Nothing was changed.'

export interface Notice {
  title: string
  body: string
  action: 'signin' | 'retry' | null
  actionLabel: string | null
}

/** The closed door (401, 403), in the words the project's own door uses. */
export function refusedNotice(status: number): Notice {
  return status === 401
    ? {
        title: 'You’ve been signed out',
        body: 'Sign in again to continue.',
        action: 'signin',
        actionLabel: 'Sign in again',
      }
    : {
        title: 'No access to this',
        body: 'Your account isn’t allowed to read what waits on you here. Ask a project admin, or sign in again.',
        action: 'signin',
        actionLabel: 'Sign in again',
      }
}
