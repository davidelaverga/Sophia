// Plays one case: turns it into the questions the pilot would ask the decide port (contract 04 §5), in one request, applies the answers
// the way the pilot would (the rules stay in force: `applyRanking` moves only the tail), and scores the result against
// the label (acceptance 07 §3). The label is never part of a question or its context. The prompts and the offer
// threshold below are fixed before any held-out case is run.
import type { Candidate } from '../../../apps/studio/src/next/home/candidates.ts'
import { placeQuestion } from '../../../apps/studio/src/next/decide/ask-order.ts'
import type { Answer, DecideInput, Question } from '../../../apps/studio/src/next/decide/port.ts'
import {
  applyRanking,
  isHard,
  orderCandidates,
  VISIBLE_BESIDE_LEAD,
} from '../../../apps/studio/src/next/decide/rules.ts'
import { contextFor } from '../../../apps/studio/src/next/decide/signals.ts'
import type { Visit } from '../../../apps/studio/src/next/decide/signals.ts'
import type { Case, FollowupCase, OrderCase, Signals, Use, WeightCase } from './cases.ts'
import { WEIGHTS } from './cases.ts'

/** The moment every case is read at. Cases hold minutes, never dates, so a run does not depend on the day. */
export const NOW = Date.parse('2026-12-01T09:00:00.000Z')
/** A follow-up is offered at this probability or above. */
export const OFFER_THRESHOLD = 0.5

/** The visit every order case is asked under: a case holds its items only, and the labeller was told nothing else. */
export const VISIT: Visit = { device: 'desk', place: 'home', hour: 9, inCall: false, quota: 'unknown' }

export const PROMPTS = {
  weight: 'Show this new version as a sentence card or a media card?',
  followup: 'Offering to send the approved version to Build now is wanted.',
} as const

export type Context = DecideInput['context']
/**
 * Asks the questions of one case in ONE request and returns the answers that would stand, in the order asked: the
 * adapter's, or the rules' when the request falls back. One request per case is how the product would have to call the
 * port: its deadline (400 ms) is for one round trip, so the latency and cost of a call are those of a decision.
 */
export type Ask = (questions: readonly Question[], context: Context) => Promise<readonly Answer[]>

export interface CaseOutcome {
  caseId: string
  use: Use
  heldOut: boolean
  correct: boolean
  /** Order: the item labelled first is not visible. Follow-up: an offer the label does not want. Null for the weight. */
  wrongAction: boolean | null
  /** Follow-up only: an offer the label wants was withheld. The other side of the same error. */
  withheld: boolean | null
  /** What following the answers gave, as words for the output. */
  got: string
}

const at = (minutes: number | null, sign: 1 | -1): string | null =>
  minutes === null ? null : new Date(NOW + sign * minutes * 60_000).toISOString()

/** A whole candidate from a case's signals. Only id, kind and signals are read by the rules. */
export function toCandidate(s: Signals): Candidate {
  return {
    id: s.id,
    kind: s.kind,
    ref: { projectId: null, recordId: s.id, view: 'studio' },
    scope: { kind: 'private' },
    sentence: [],
    weight: 'sentence',
    state: null,
    evidence: [],
    actions: [],
    signals: {
      expiresAt: at(s.expiresInMin, 1),
      waitingSince: at(s.waitingMin, -1),
      blocksOthers: s.blocksOthers,
      mine: s.mine,
      live: s.kind === 'room-live',
    },
    source: 'simulated',
  }
}

/**
 * The case's candidates in the rules order, with the lead the labeller was shown held in front when the case records
 * one: a label orders the cards beside that lead, so a later change of the default order must not swap it out.
 */
export function rulesOrder(c: OrderCase): Candidate[] {
  const ordered = orderCandidates(c.input.candidates.map(toCandidate), NOW)
  const lead = ordered.find((x) => x.id === c.input.lead)
  return lead ? [lead, ...ordered.filter((x) => x !== lead)] : ordered
}

/** The ids beside the lead once the picks are applied to the rules order. */
export function besideLead(c: OrderCase, picks: readonly string[]): string[] {
  const ordered = rulesOrder(c)
  return applyRanking(ordered, picks, NOW)
    .slice(1, 1 + VISIBLE_BESIDE_LEAD)
    .map((x) => x.id)
}

/** The ids a model may move, in the rules order, and how many of the four visible places they fill. */
export function movable(c: OrderCase): { ids: string[]; places: number } {
  const ordered = rulesOrder(c)
  const free = (x: Candidate, i: number) => i !== 0 && !isHard(x, NOW)
  const ids = ordered.filter(free).map((x) => x.id)
  return { ids, places: Math.min(ids.length, ordered.slice(0, 1 + VISIBLE_BESIDE_LEAD).filter(free).length) }
}

async function playOrder(c: OrderCase, ask: Ask): Promise<CaseOutcome> {
  const { ids, places } = movable(c)
  // Home's own question (`askOrder`): the same words, the same signals, items offered by position ("c0" is the first in
  // the rules order) and never by id. One choice per free visible place, all in one request. A pick named twice counts
  // once, as `applyRanking` reads it. A case's count of events in the project is not sent: Home does not know it.
  const offered = rulesOrder(c).filter((x) => ids.includes(x.id))
  const byChoice = new Map(offered.map((x, i) => [`c${String(i)}`, x.id]))
  const context = { use: 'order', ...contextFor(VISIT, offered, NOW) }
  const questions: Question[] = []
  for (let place = 1; place <= places && ids.length > 1; place += 1)
    questions.push({ ...placeQuestion(place, [...byChoice.keys()]), id: `${c.id}/place${String(place)}` })
  const answers = questions.length === 0 ? [] : await ask(questions, context)
  const picks = answers.flatMap((a) => (a.type === 'choice' ? [byChoice.get(a.choice) ?? ''] : [])).filter(Boolean)
  const visible = besideLead(c, picks)
  const wanted = c.label.value
  const first = wanted[0]
  return {
    caseId: c.id,
    use: 'order',
    heldOut: c.heldOut,
    correct: visible.length === wanted.length && visible.every((id, i) => id === wanted[i]),
    wrongAction: first !== undefined && !visible.includes(first),
    withheld: null,
    got: visible.join(' '),
  }
}

async function playWeight(c: WeightCase, ask: Ask): Promise<CaseOutcome> {
  const question: Question = { type: 'choice', id: `${c.id}/weight`, prompt: PROMPTS.weight, choices: WEIGHTS }
  const [answer] = await ask([question], { use: 'weight', ...c.input })
  const got = answer?.type === 'choice' ? answer.choice : ''
  return {
    caseId: c.id,
    use: 'weight',
    heldOut: c.heldOut,
    correct: got === c.label.value,
    wrongAction: null,
    withheld: null,
    got,
  }
}

async function playFollowup(c: FollowupCase, ask: Ask): Promise<CaseOutcome> {
  const question: Question = { type: 'predicate', id: `${c.id}/offer`, statement: PROMPTS.followup }
  const [answer] = await ask([question], { use: 'followup', ...c.input })
  const offered = answer?.type === 'predicate' && answer.probability >= OFFER_THRESHOLD
  return {
    caseId: c.id,
    use: 'followup',
    heldOut: c.heldOut,
    correct: offered === c.label.value,
    wrongAction: offered && !c.label.value,
    withheld: !offered && c.label.value,
    got: offered ? 'offer' : 'no offer',
  }
}

export function playCase(c: Case, ask: Ask): Promise<CaseOutcome> {
  if (c.use === 'order') return playOrder(c, ask)
  if (c.use === 'weight') return playWeight(c, ask)
  return playFollowup(c, ask)
}
