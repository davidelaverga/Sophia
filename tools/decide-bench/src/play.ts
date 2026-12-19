// Plays one case: turns it into the questions the pilot would ask the decide port (contract 04 §5), applies the answers
// the way the pilot would (the rules stay in force: `applyRanking` moves only the tail), and scores the result against
// the label (acceptance 07 §3). The label is never part of a question or its context. The prompts and the offer
// threshold below are fixed before any held-out case is run.
import type { Candidate } from '../../../apps/studio/src/next/home/candidates.ts'
import type { Answer, DecideInput, Question } from '../../../apps/studio/src/next/decide/port.ts'
import {
  applyRanking,
  isHard,
  orderCandidates,
  VISIBLE_BESIDE_LEAD,
} from '../../../apps/studio/src/next/decide/rules.ts'
import type { Case, FollowupCase, OrderCase, Signals, Use, WeightCase } from './cases.ts'
import { WEIGHTS } from './cases.ts'

/** The moment every case is read at. Cases hold minutes, never dates, so a run does not depend on the day. */
export const NOW = Date.parse('2026-12-01T09:00:00.000Z')
/** A follow-up is offered at this probability or above. */
export const OFFER_THRESHOLD = 0.5

export const PROMPTS = {
  order: 'Which of these should this person see next?',
  weight: 'Show this new version as a sentence card or a media card?',
  followup: 'Offering to send the approved version to Build now is wanted.',
} as const

export type Context = DecideInput['context']
/** Asks one question and returns the answer that would stand: the adapter's, or the rules' when it falls back. */
export type Ask = (question: Question, context: Context) => Promise<Answer>

export interface CaseOutcome {
  caseId: string
  use: Use
  heldOut: boolean
  correct: boolean
  /** Null where 07 §3 defines no wrong action (the card's weight). */
  wrongAction: boolean | null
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
    },
    source: 'simulated',
  }
}

/** One candidate's signals as a label of at most 40 characters: minutes to expiry, minutes waiting, three facts. */
export function signalWords(s: Signals): string {
  const expires = s.expiresInMin === null ? '-' : String(s.expiresInMin)
  const waiting = s.waitingMin === null ? '-' : String(s.waitingMin)
  return `e=${expires},w=${waiting},b=${s.blocksOthers ? '1' : '0'},m=${s.mine ? '1' : '0'},a=${String(s.activity)}`
}

/** The ids beside the lead once the picks are applied to the rules order. */
export function besideLead(c: OrderCase, picks: readonly string[]): string[] {
  const ordered = orderCandidates(c.input.candidates.map(toCandidate), NOW)
  return applyRanking(ordered, picks, NOW)
    .slice(1, 1 + VISIBLE_BESIDE_LEAD)
    .map((x) => x.id)
}

/** The ids a model may move, in the rules order, and how many of the four visible places they fill. */
function movable(c: OrderCase): { ids: string[]; places: number } {
  const ordered = orderCandidates(c.input.candidates.map(toCandidate), NOW)
  const free = (x: Candidate, i: number) => i !== 0 && !isHard(x, NOW)
  return {
    ids: ordered.filter(free).map((x) => x.id),
    places: ordered.slice(0, 1 + VISIBLE_BESIDE_LEAD).filter(free).length,
  }
}

async function playOrder(c: OrderCase, ask: Ask): Promise<CaseOutcome> {
  const byId = new Map(c.input.candidates.map((s) => [s.id, s]))
  const { ids, places } = movable(c)
  const picks: string[] = []
  let left = ids
  // One choice per visible place, each among what is left; a single remaining candidate needs no question.
  for (let place = 1; place <= places && left.length > 1; place += 1) {
    const context: Record<string, string | number> = { use: 'order', place }
    for (const id of left) {
      const s = byId.get(id)
      if (s) context[id] = signalWords(s)
    }
    const question: Question = {
      type: 'choice',
      id: `${c.id}/place${String(place)}`,
      prompt: PROMPTS.order,
      choices: left,
    }
    const answer = await ask(question, context)
    const pick = answer.type === 'choice' && left.includes(answer.choice) ? answer.choice : (left[0] ?? '')
    picks.push(pick)
    left = left.filter((id) => id !== pick)
  }
  const visible = besideLead(c, picks)
  const wanted = c.label.value
  const first = wanted[0]
  return {
    caseId: c.id,
    use: 'order',
    heldOut: c.heldOut,
    correct: visible.length === wanted.length && visible.every((id, i) => id === wanted[i]),
    wrongAction: first !== undefined && !visible.includes(first),
    got: visible.join(' '),
  }
}

async function playWeight(c: WeightCase, ask: Ask): Promise<CaseOutcome> {
  const question: Question = { type: 'choice', id: `${c.id}/weight`, prompt: PROMPTS.weight, choices: WEIGHTS }
  const answer = await ask(question, { use: 'weight', ...c.input })
  const got = answer.type === 'choice' ? answer.choice : ''
  return { caseId: c.id, use: 'weight', heldOut: c.heldOut, correct: got === c.label.value, wrongAction: null, got }
}

async function playFollowup(c: FollowupCase, ask: Ask): Promise<CaseOutcome> {
  const question: Question = { type: 'predicate', id: `${c.id}/offer`, statement: PROMPTS.followup }
  const answer = await ask(question, { use: 'followup', ...c.input })
  const offered = answer.type === 'predicate' && answer.probability >= OFFER_THRESHOLD
  return {
    caseId: c.id,
    use: 'followup',
    heldOut: c.heldOut,
    correct: offered === c.label.value,
    wrongAction: offered && !c.label.value,
    got: offered ? 'offer' : 'no offer',
  }
}

export function playCase(c: Case, ask: Ask): Promise<CaseOutcome> {
  if (c.use === 'order') return playOrder(c, ask)
  if (c.use === 'weight') return playWeight(c, ask)
  return playFollowup(c, ask)
}
