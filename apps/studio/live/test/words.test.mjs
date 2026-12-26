import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chosen, kept } from '../ask.mjs'
import { isSaid, settled, unsaid } from '../words.mjs'

const turns = [
  {
    id: 'm1',
    text: 'We haven’t really talked since August. I cancelled on her twice, and then it felt too late to call.',
  },
  { id: 'm2', text: 'I miss the way she laughs at her own jokes before she finishes them.' },
]
const letter = [
  { id: 'p1', idea: false, parts: [{ t: 'Dear Inés,' }] },
  {
    id: 'p2',
    idea: false,
    parts: [{ t: 'I miss the way you laugh at your own jokes before you finish them.', from: 'm2' }],
  },
  { id: 'p3', idea: false, parts: [{ t: 'Come to the sea with me in January.' }] },
]
const change = (is, more = {}) =>
  kept({ changes: [], out: [], said: 'Done.', ...is }, { letter, part: null, turns, how: 'shorter', ...more })

test('what was said is known again when it is turned to the other person', () => {
  assert.ok(isSaid('I miss the way you laugh at your own jokes before you finish them.', turns[1].text))
  assert.ok(!isSaid('I miss our long summers by the sea.', turns[1].text))
})
test('a part is marked as theirs only where they said it, whatever the model claims', () => {
  const is = settled(
    { id: 'p1', idea: false, parts: [{ t: 'I think of you every single morning.', from: 'm2' }] },
    turns,
  )
  assert.deepEqual(is.parts, [{ t: 'I think of you every single morning.' }])
})
test('the line it comes from is found where the model named another', () => {
  const [part] = settled(
    {
      id: 'p1',
      idea: false,
      parts: [{ t: 'I cancelled on you twice, and then it felt too late to call.', from: 'm2' }],
    },
    turns,
  ).parts
  assert.equal(part.from, 'm1')
})
test('a place, a day or a number nobody gave makes it her own idea', () => {
  assert.deepEqual(
    unsaid(
      'Shall we meet in Tarragona on 4 January?',
      turns.map(({ text }) => text),
    ),
    ['Tarragona', '4', 'January'],
  )
  assert.ok(
    settled({ id: 'p1', idea: false, parts: [{ t: 'Come to the sea with me in January.', from: null }] }, turns).idea,
  )
  assert.ok(
    !settled({ id: 'p1', idea: true, parts: [{ t: 'We haven’t really talked since August.', from: 'm1' }] }, turns)
      .idea,
  )
})
test('an idea that was kept does not become an idea again by being changed', () => {
  const [is] = change({
    changes: [{ id: 'p3', after: null, idea: true, parts: [{ t: 'Come to the sea in January.', from: null }] }],
  }).changes
  assert.equal(is.idea, false)
  const [other] = change({
    changes: [{ id: 'p3', after: null, idea: false, parts: [{ t: 'Come to Lisbon in January.', from: null }] }],
  }).changes
  assert.equal(other.idea, true)
})
test('only the part they mean is changed, and what is as it was is no change', () => {
  const changes = [
    { id: 'p1', after: null, idea: false, parts: [{ t: 'Hi Inés,', from: null }] },
    { id: 'p2', after: null, idea: false, parts: [{ t: 'I miss how you laugh at your own jokes.', from: 'm2' }] },
    { id: 'p9', after: null, idea: false, parts: [{ t: 'There is no such part.', from: null }] },
  ]
  assert.deepEqual(
    change({ changes }, { part: 'p2' }).changes.map(({ id }) => id),
    ['p2'],
  )
  assert.equal(change({ changes: [{ ...changes[0], parts: [{ t: 'Dear Inés,', from: null }] }] }).changes.length, 0)
})
test('a new part gets a name of its own and a place, and what they just asked for is no idea of hers', () => {
  const [is] = change(
    { changes: [{ id: 'new', after: 'p2', idea: false, parts: [{ t: 'I found your blue scarf.', from: null }] }] },
    { how: 'Add that I found her blue scarf' },
  ).changes
  assert.deepEqual([is.id, is.after, is.idea], ['p4', 'p2', false])
})
test('a text is never left empty', () => {
  assert.deepEqual(change({ out: ['p1', 'p2', 'p3'] }).out, [])
  assert.deepEqual(change({ out: ['p3', 'p7'] }).out, ['p3'])
})
const said = (name, value, probability) => ({ name, value, probabilities: [{ value, probability }] })
test('unsure what is meant, she talks and does nothing', () => {
  assert.equal(chosen([said('action', 'write', 0.4)], []).action, 'talk')
  assert.deepEqual(
    chosen([said('action', 'change', 0.9), said('where', 'p2', 0.8), said('answer', 'none', 0.9)], ['Yes']),
    { action: 'change', sure: 0.9, part: 'p2', answer: null },
  )
  assert.equal(chosen([said('action', 'talk', 0.9), said('answer', 'answer 2', 0.8)], ['Yes', 'Put it back']).answer, 1)
  assert.equal(
    chosen([said('action', 'talk', 0.9), said('answer', 'answer 3', 0.8)], ['Yes', 'Put it back']).answer,
    null,
  )
})
