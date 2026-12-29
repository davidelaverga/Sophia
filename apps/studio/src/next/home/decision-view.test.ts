import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { BoardDecision, BoardView } from '../../features/work/planning/board-view.ts'
import {
  answersHere,
  decisionIdOf,
  decisionOn,
  DECISION_SAID,
  dispositionOf,
  phaseOf,
  questionBeside,
  standsChosen,
} from './decision-view.ts'
import type { Candidate } from './candidates.ts'

const NOW = Date.parse('2026-12-21T12:00:00Z')
const decision = (over: Partial<BoardDecision> = {}): BoardDecision => ({
  decision_id: 'd1',
  revision: 1,
  work_id: 'w1',
  plan_id: 'p1',
  plan_revision: 1,
  candidate_version_ref: null,
  question: 'Ship the retry with the hotfix?',
  decider_id: 'mara',
  choices: [
    { key: 'ship', label: 'Ship it' },
    { key: 'hold', label: 'Hold it' },
  ],
  expires_at: '2026-12-21T12:20:00Z',
  state: 'proposed',
  selected_choice: null,
  choice_receipt_id: null,
  plan_reaction: 'not_needed',
  ...over,
})
const board = (...goals: BoardDecision[][]): BoardView =>
  ({ goals: goals.map((decisions, at) => ({ goal_id: `g${String(at)}`, decisions })) }) as unknown as BoardView
const card = (ref: Partial<Candidate['ref']>): Candidate =>
  ({ ref: { projectId: 'p', recordId: 'decision:d1', view: 'work', ...ref } }) as Candidate

describe('the decision a card is about', () => {
  it('is the one its need points at, else its record id without its kind', () => {
    assert.equal(decisionIdOf(card({ at: { decisionId: 'd9' } })), 'd9')
    assert.equal(decisionIdOf(card({})), 'd1')
    assert.equal(decisionIdOf(card({ recordId: 'plain' })), 'plain')
  })

  it('is found in whichever goal holds it, at its latest revision', () => {
    const b = board([decision({ decision_id: 'other' })], [decision({ revision: 1 }), decision({ revision: 2 })])
    assert.equal(decisionOn(b, 'd1')?.revision, 2)
    assert.equal(decisionOn(b, 'missing'), null)
    assert.equal(decisionOn(board(), 'd1'), null)
  })
})

describe('who answers a decision on Home', () => {
  it('its decider, while it is proposed and not past its expiry', () => {
    assert.equal(answersHere(decision(), 'mara', NOW), true)
  })

  it('no one else, and no one signed out', () => {
    assert.equal(answersHere(decision(), 'luis', NOW), false)
    assert.equal(answersHere(decision(), null, NOW), false)
  })

  it('no one once it is answered, superseded or past its expiry, nor when it is not on the board', () => {
    assert.equal(answersHere(decision({ state: 'accepted' }), 'mara', NOW), false)
    assert.equal(answersHere(decision({ state: 'superseded' }), 'mara', NOW), false)
    assert.equal(answersHere(decision({ expires_at: '2026-12-21T11:59:00Z' }), 'mara', NOW), false)
    assert.equal(answersHere(null, 'mara', NOW), false)
  })
})

const receipt = (admission: string, rejection: string | null = null) =>
  ({ admission, rejection }) as Parameters<typeof dispositionOf>[0]

describe('how an answer went', () => {
  it('reads the receipt as the Work view does', () => {
    assert.equal(dispositionOf(receipt('recorded')), 'recorded')
    assert.equal(dispositionOf(receipt('unknown')), 'unknown')
    assert.equal(dispositionOf(receipt('rejected', 'denied')), 'denied')
    assert.equal(dispositionOf(receipt('rejected', 'expired')), 'expired')
    assert.equal(dispositionOf(receipt('rejected', 'stale_revision')), 'conflict')
  })

  it('marks only a recorded choice as done; anything else is not done, and a send is going', () => {
    assert.equal(phaseOf('sending'), 'sending')
    assert.equal(phaseOf('recorded'), 'done')
    for (const state of ['unknown', 'conflict', 'denied', 'expired'] as const) assert.equal(phaseOf(state), 'refused')
  })

  it('puts the whole question beside the choices when the card’s sentence does not carry it', () => {
    const saying = (...texts: string[]): Candidate => ({ ...card({}), sentence: texts.map((text) => ({ text })) })
    const whole = decision()
    assert.equal(questionBeside(whole, saying('A decision is waiting: “', whole.question, '”')), null)
    // Cut at the sentence's limit: the card says only its start.
    const long = decision({ question: `${'Ship the retry with the hotfix '.repeat(8)}or hold it?` })
    assert.equal(
      questionBeside(long, saying('A decision is waiting: “', `${long.question.slice(0, 159)}…`, '”')),
      long.question,
    )
    // The need is of an earlier revision than the board's.
    const revised = decision({ revision: 2, question: 'Ship the retry without the export fix?' })
    assert.equal(questionBeside(revised, saying('A decision is waiting: “', whole.question, '”')), revised.question)
    assert.equal(questionBeside(decision({ question: '  ' }), saying('A decision is waiting.')), null)
  })

  it('leaves no choice looking pressed under a refusal, which says nothing was chosen', () => {
    for (const state of ['sending', 'recorded', 'unknown'] as const) assert.equal(standsChosen(state), true)
    for (const state of ['conflict', 'denied', 'expired'] as const) {
      assert.equal(standsChosen(state), false)
      assert.match(DECISION_SAID[state], /[Nn]othing/)
    }
  })

  it('never says a choice was recorded unless it was, and says how to find out while that is not known', () => {
    assert.match(DECISION_SAID.recorded, /recorded/)
    for (const state of ['conflict', 'denied', 'expired'] as const) assert.match(DECISION_SAID[state], /[Nn]othing/)
    assert.match(DECISION_SAID.unknown, /couldn’t confirm.*Press it again/)
  })
})
