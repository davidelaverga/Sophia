import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Goal } from '@sophia/contracts'
import type { Island, ReportPiece, Standing, TaskPiece } from '../../features/map/map-model.ts'
import { answerTo } from './answers.ts'

const STATE: Readonly<Record<Standing, string>> = {
  done: 'Done',
  moving: 'Under way',
  waiting: 'Ready for review',
  yours: 'Waiting',
  stopped: 'Stopped',
  planned: 'Not started',
}
const task = (id: string, title: string, standing: Standing, more: Partial<TaskPiece> = {}): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title,
  standing,
  note: '',
  state: STATE[standing],
  doer: null,
  by: null,
  asks: standing === 'yours' ? 'Shall we?' : null,
  decisionId: null,
  waits: null,
  said: null,
  ...more,
})
const report = (id: string, title: string): ReportPiece => ({
  kind: 'report',
  key: `report:${id}`,
  id,
  title,
  standing: 'done',
  note: 'Dec 2',
  artifactId: id,
  versionId: id,
  versionNumber: 1,
  createdAt: null,
  sourceId: id,
  cited: 0,
  taskId: null,
})
const goal = (
  id: string,
  title: string,
  tasks: readonly TaskPiece[],
  results: readonly ReportPiece[] = [],
): Island => ({
  id,
  goal: { id, title, status: 'running' } as unknown as Goal,
  title,
  outcome: null,
  done: tasks.filter((t) => t.standing === 'done').length,
  total: tasks.length,
  tasks,
  results,
})

const ISLANDS: readonly Island[] = [
  goal('g1', 'Keep teams through an admin change', [
    task('a', 'Find who owns setup', 'done', { doer: 'Sophia' }),
    task('b', 'Hand the checklist to the new admin', 'yours'),
    task('c', 'Test the handover with two teams', 'planned', { after: ['b'] }),
  ]),
  goal(
    'g2',
    'Roll the new onboarding out to every region',
    [
      task('d', 'Check the translations with a local team', 'moving', { doer: 'Lucía' }),
      task('e', 'Compare activation across regions', 'planned'),
      task('f', 'Write the rollout note', 'planned', { doer: 'Lucía', after: ['d'] }),
    ],
    [report('r1', 'What changes by country'), report('r2', 'Setup checklist: five steps, one owner')],
  ),
  goal('g3', 'Reach the first report sooner', [
    task('h', 'Offer a sample report on day one', 'waiting', { doer: 'Sophia' }),
    task('i', 'Try the new help panel', 'yours'),
  ]),
]
const KNOWN = { islands: ISLANDS, fresh: null, whole: true }
const asks = (question: string) => answerTo(question, KNOWN)

describe('what a project’s own records answer', () => {
  it('says what waits on the person, the one that holds others first', () => {
    for (const question of [
      'What waits on me?',
      'what’s waiting on me',
      'Hey Sophia, what do I have to do?',
      'my tasks',
      'Where do I start?',
    ]) {
      const is = asks(question)
      assert.deepEqual(is?.stops, ['task:b', 'task:i'], question)
      assert.equal(is.says, '2 things wait on you. This one first: another task can’t begin without it.')
      assert.equal(is.view, 'work')
    }
  })
  it('says what is held up, and by whom', () => {
    for (const question of ['What’s late?', 'what is stuck', 'Is anything blocked?', 'what’s holding us up']) {
      assert.equal(asks(question)?.says, '3 things are held up, 2 of them by you.', question)
    }
  })
  it('says who is at what', () => {
    assert.equal(asks('What’s under way?')?.says, 'One thing is under way, with Lucía.')
    assert.equal(asks('who is working on what')?.stops[0], 'task:d')
    assert.equal(asks('What is Lucía working on?')?.says, 'Lucía is on this one, and one more after.')
    assert.deepEqual(asks('what are you doing?')?.stops, ['task:h'])
    assert.equal(asks('Who has the translations?')?.says, 'Lucía is on it.')
    assert.equal(asks('who’s on the activation across regions')?.says, 'Nobody has it yet.')
  })
  it('says what can begin: nothing that comes after what isn’t done', () => {
    assert.deepEqual(asks('What’s next?')?.stops, ['task:e'])
  })
  it('says how a goal goes, by its name, and all of them', () => {
    const is = asks('How is the admin change going?')
    assert.equal(is?.says, '1 of 3 done. “Hand the checklist to the new admin” waits on you.')
    assert.deepEqual([is.stops, is.view], [['task:b'], 'goals'])
    assert.equal(asks('Thanks. How is the reaching goal going?')?.view, 'goals')
    assert.equal(asks('How are we doing?')?.says, 'Of 3 goals, 2 wait on you and 1 is under way.')
  })
  it('goes to what is looked for, in the section that has it', () => {
    assert.deepEqual(asks('Where is the report by country?'), {
      says: 'Here it is.',
      stops: ['report:r1'],
      view: 'knowledge',
    })
    assert.equal(asks('show me the rollout note')?.view, 'work')
    assert.equal(asks('Can you show me the report about countries?')?.stops[0], 'report:r1')
    assert.deepEqual(asks('take me to the goals'), { says: '', stops: [], view: 'goals' })
  })
  it('knows what is new only once that was read, and else goes where it is said', () => {
    assert.deepEqual(asks('What’s new?'), { says: '', stops: [], view: 'updates' })
    const is = answerTo('anything new since yesterday?', { ...KNOWN, fresh: new Set(['report:r2']) })
    assert.deepEqual([is?.says, is?.stops], ['One thing is new since you last looked.', ['report:r2']])
    assert.equal(answerTo('what’s new', { ...KNOWN, fresh: new Set() })?.says, 'Nothing new since you last looked.')
  })
  it('leaves everything else to whoever answers today', () => {
    for (const question of [
      'How should we price it for small teams?',
      'Why do admins leave?',
      'what is the best way to translate a checklist',
      'How is the weather?',
      'mark the checklist as done',
      'who should own the setup when an admin leaves?',
      'research what other tools charge',
      '',
    ])
      assert.equal(asks(question), null, question)
  })
  it('says nothing of how many there are before all of it was read', () => {
    assert.equal(answerTo('what waits on me?', { ...KNOWN, whole: false }), null)
  })
})
