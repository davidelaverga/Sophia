// What Home shows and says, pure (02 section 5.1, 04 section 4): the lead, the four beside it, "Everything waiting",
// and the words around them. Order is the rules' (decide/rules.ts); no model is asked in this slice.
import { needsLabel } from '../../features/personal/needs-you.ts'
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
export const EMPTY_LINE = needsLabel(0)
export const LIST_VIEW = 'List view'
export const CARD_VIEW = 'Card view'
export const NEW_MARK = 'new'
export const LET_GO = 'Let it go'
export const EXPIRED_NOTE = 'Past its deadline. Kept here for a few days.'
export const SOURCE_NOTE = {
  live: '',
  replayed: 'Replayed from a recording',
  simulated: 'Simulated · made-up content, no account',
} as const
export const HOME_LABEL = 'What needs you'

/** "3 things need you", for the live region. */
export const countWords = (view: HomeView): string => needsLabel(listOf(view).length)

export const droppedWords = (count: number): string =>
  count === 1
    ? '1 thing is not shown because who can see it is not known.'
    : `${count} things are not shown because who can see them is not known.`

export const goneWords = (count: number): string =>
  count === 1
    ? '1 older item has passed its deadline and is not shown.'
    : `${count} older items have passed their deadline and are not shown.`

export const LOADING = 'Reading what needs you…'
export const READ_FAILED = 'Couldn’t read what needs you.'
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
        body: 'Your account isn’t allowed to read what needs you here. Ask a project admin, or sign in again.',
        action: 'signin',
        actionLabel: 'Sign in again',
      }
}
