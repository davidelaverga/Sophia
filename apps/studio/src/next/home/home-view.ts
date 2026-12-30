// What Home shows and says, pure (02 section 5.1, 04 section 4): the lead, the four beside it, "Everything waiting",
// and the words around them. Order is the rules' (decide/rules.ts); no model is asked in this slice.
import { needsLabel } from '../../features/personal/needs-you.ts'
import { applyCorrections, guardOrder } from '../decide/guarantees.ts'
import type { Basis, Corrections, Guarded } from '../decide/guarantees.ts'
import { isHard, orderCandidates, place, split } from '../decide/rules.ts'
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
  /** Ids the person set aside ("not this"): they wait in "Everything waiting" until brought back. */
  aside: string[]
  /** Whether a decision shaped the order Home opened on, and which ids it placed. */
  source: 'decision' | 'default'
  suggested: string[]
  /** What the opening order rests on, for the words under Home. */
  basis: Basis
}

/** The adaptive part of Home (GUARANTEES.md): the person's corrections, and what a decision proposed on opening. */
export interface Adaptive {
  corrections: Corrections
  /** Ids a decision ranked, best first; null when none stands (it was late, unsure or absent). */
  proposal: readonly string[] | null
  /** The order the last visit ended on, for the bound on change; null where it is not kept. */
  lastVisit: readonly string[] | null
}

export interface HomeInput {
  candidates: readonly Candidate[]
  dropped: number
  now: number
  letGo: ReadonlySet<string>
  /** The order shown before, when this is a refresh between recomputes (rule 5); omit on load. */
  previousOrder?: readonly string[] | undefined
  /** Omitted: the rules order alone, as before. */
  adaptive?: Adaptive | undefined
}

/** What may stand in front: not expired, and not set aside ("not this" never hides an item a hard rule holds). */
export function frontOf(
  candidates: readonly Candidate[],
  now: number,
  letGo: ReadonlySet<string>,
  corrections: Corrections | undefined,
) {
  const { active, expired, gone } = phase(candidates, now, letGo)
  const set = new Set(corrections?.aside ?? [])
  const aside = active.filter((c) => set.has(c.id) && !isHard(c, now))
  return { front: aside.length === 0 ? active : active.filter((c) => !aside.includes(c)), aside, expired, gone }
}

/** How an order that no decision was asked for came about. */
const BY_RULE: Omit<Guarded, 'order'> = { source: 'default', suggested: [], basis: 'default' }

export function homeView({ candidates, dropped, now, letGo, previousOrder, adaptive }: HomeInput): HomeView {
  const { front, aside, expired, gone } = frontOf(candidates, now, letGo, adaptive?.corrections)
  const opened = !previousOrder && adaptive ? guardOrder({ ...adaptive, candidates: front, now }) : null
  const placed = previousOrder ? place(previousOrder, front, now) : { order: orderCandidates(front, now), fresh: [] }
  const settled = adaptive ? applyCorrections(placed.order, now, adaptive.corrections) : placed.order
  const { order, source, suggested, basis } = opened ?? { ...BY_RULE, order: settled }
  const { lead, visible, waiting } = split(order)
  return {
    lead,
    beside: visible,
    waiting: [...waiting, ...aside, ...expired],
    dropped,
    gone: gone.length,
    order: order.map((c) => c.id),
    fresh: placed.fresh,
    aside: aside.map((c) => c.id),
    source,
    suggested,
    basis,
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
export const MORE_LABEL = 'About this card'
export const WHY_LABEL = 'Why this'
export const PIN = 'Pin'
export const UNPIN = 'Unpin'
export const PINNED_MARK = 'Pinned'
export const NOT_THIS = 'Not this'
export const MOVE_EARLIER = 'Move earlier'
export const MOVE_LATER = 'Move later'
export const DRAG_HINT = 'Drag to move'
export const BRING_BACK = 'Bring back'
export const UNDO = 'Undo'
export const ASIDE_NOTE = 'Set aside by you.'
export const ASIDE_SAID = 'Set aside. It waits under Everything waiting.'
export const DECIDING = 'Arranging what needs you…'
/** How the order came about, said only where a decider is in use. `label` is how real it is ("Simulated"). */
export const orderNote = (label: string, basis: Basis): string => `${label}: ${ORDER_WORDS[basis]}`
const ORDER_WORDS: Readonly<Record<Basis, string>> = {
  decision: 'a decider suggested this order, inside the guarantees.',
  unchanged: 'a decider left this order as it was.',
  default: 'no suggestion was used, so this is the default order.',
  'last-visit': 'no suggestion was used, so this stays close to your last visit.',
}
/** Said after a correction, for someone who does not see the cards move. */
export const placeWords = (at: number, count: number): string => `Now in place ${at} of ${count}.`
export const OUT_OF_FRONT = 'Now under Everything waiting.'
export const LET_GO = 'Let it go'
export const EXPIRED_NOTE = 'Past its deadline. Kept here for a few days.'
export const SOURCE_NOTE = {
  live: '',
  replayed: 'Replayed from a recording',
  simulated: 'Simulated · made-up content, no account',
} as const
export const HOME_LABEL = 'What needs you'
export const HOME_NAME = 'Home'
export const WAITING_LABEL = 'Everything waiting'
/** The last re-read failed: the cards are the ones read before it. */
export const REFRESH_FAILED = 'Couldn’t refresh what needs you. This is what was read last.'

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
