import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chosen, fact, kept, told } from '../ask.mjs'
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
const stays = (id) => ({ id, same: true, idea: false, parts: [] })
const says = (id, t, from = null, idea = false) => ({ id, same: false, idea, parts: [{ t, from }] })
const change = (text, more = {}) =>
  kept({ text, said: 'Done.' }, { letter, part: null, turns, how: 'shorter', ...more })
const ids = (is) => is.paragraphs.map(({ id }) => id)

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
test('a paragraph goes where it is put, and its words are as they were', () => {
  const is = change([stays('p1'), stays('p3'), stays('p2')])
  assert.deepEqual(ids(is), ['p1', 'p3', 'p2'])
  assert.deepEqual(is.paragraphs[1], letter[2])
  assert.ok(is.differs)
  assert.equal(fact(letter, is.paragraphs), '“Come to the sea with me…” comes after “Dear Inés,” now.')
})
test('several new ones stand in the order they were given', () => {
  const is = change([
    stays('p1'),
    says('new', 'First.'),
    says('new', 'Then.'),
    says('new', 'Last.'),
    stays('p2'),
    stays('p3'),
  ])
  assert.deepEqual(ids(is), ['p1', 'p4', 'p5', 'p6', 'p2', 'p3'])
})
test('what is as it was is no change, whatever is said of it', () => {
  const is = change([stays('p1'), says('p2', letter[1].parts[0].t, 'm2'), stays('p3')])
  assert.equal(is.differs, false)
  assert.equal(
    told({ ...is, said: 'The sea comes first now.', done: true, isTrue: true }, letter).said,
    'Nothing is different.',
  )
})
test('she says of a change only what is so', () => {
  const is = change([stays('p1'), stays('p3'), stays('p2')])
  assert.equal(
    told({ ...is, said: 'The sea comes second now.', done: true, isTrue: true }, letter).said,
    'The sea comes second now.',
  )
  assert.match(
    told({ ...is, said: 'The apology is gone.', done: true, isTrue: false }, letter).said,
    /comes after “Dear Inés,” now/u,
  )
  assert.equal(told({ ...is, done: false, isTrue: true }, letter).done, false)
})
test('an idea that was kept does not become an idea again by being changed', () => {
  const one = (t, idea) => change([stays('p1'), stays('p2'), says('p3', t, null, idea)]).paragraphs[2]
  assert.equal(one('Come to the sea in January.', true).idea, false)
  assert.equal(one('Come to Lisbon in January.', false).idea, true)
})
test('only the part they have pressed is changed or goes', () => {
  const all = [says('p1', 'Hi Inés,'), says('p2', 'I miss how you laugh at your own jokes.', 'm2'), stays('p3')]
  const is = change(all, { part: 'p2' }).paragraphs
  assert.deepEqual(
    is.map((p) => p.parts[0].t),
    ['Dear Inés,', 'I miss how you laugh at your own jokes.', letter[2].parts[0].t],
  )
  assert.deepEqual(ids(change([stays('p1'), stays('p3')], { part: 'p2' })), ['p1', 'p3'])
  assert.deepEqual(ids(change([stays('p1')], { part: 'p2' })), ['p1', 'p2', 'p3'])
})
test('what they just asked for is no idea of hers', () => {
  const is = change([stays('p1'), stays('p2'), says('new', 'I found your blue scarf.'), stays('p3')], {
    how: 'Add that I found her blue scarf',
  })
  assert.deepEqual([is.paragraphs[2].id, is.paragraphs[2].idea], ['p4', false])
})
test('a text is never left empty, and nothing stands twice', () => {
  assert.deepEqual(ids(change([])), ['p1', 'p2', 'p3'])
  assert.deepEqual(ids(change([stays('p1'), stays('p2'), stays('p2'), stays('p3')])), ['p1', 'p2', 'p3'])
})
const said = (name, value, probability) => ({ name, value, probabilities: [{ value, probability }] })
test('unsure what is meant, she talks and does nothing', () => {
  assert.equal(chosen([said('action', 'write', 0.4)], []).action, 'talk')
  assert.deepEqual(
    chosen([said('action', 'change', 0.9), said('where', 'p2', 0.8), said('answer', 'none', 0.9)], ['Yes']),
    {
      action: 'change',
      also: null,
      sure: 0.9,
      enough: true,
      part: 'p2',
      finished: true,
      place: null,
      on: false,
      about: null,
      isClose: false,
      known: false,
      thing: null,
      unsure: [],
      option: null,
      pair: null,
      answer: null,
    },
  )
  assert.equal(chosen([said('action', 'talk', 0.9), said('answer', 'answer 2', 0.8)], ['Yes', 'Put it back']).answer, 1)
  assert.equal(
    chosen([said('action', 'talk', 0.9), said('answer', 'answer 3', 0.8)], ['Yes', 'Put it back']).answer,
    null,
  )
})
const share = (name, all) => ({
  name,
  value: null,
  probabilities: Object.entries(all).map(([value, probability]) => ({ value, probability })),
})
test('with a text there, a new one is only written for who wants one besides it', () => {
  const heard = share('action', { write: 0.8, picture: 0.2 })
  assert.equal(chosen([heard, share('besides', { yes: 0.1, no: 0.9 })], []).action, 'picture')
  assert.equal(chosen([heard, share('besides', { yes: 0.9, no: 0.1 })], []).action, 'write')
  assert.equal(chosen([share('action', { write: 1 }), share('besides', { yes: 0.1, no: 0.9 })], []).action, 'talk')
})
test('what is about the words on the picture changes neither the letter nor the painting', () => {
  const about = share('lettered', { yes: 0.95, no: 0.05 })
  assert.equal(chosen([share('action', { change: 0.6, words: 0.4 }), about], []).action, 'words')
  assert.equal(chosen([share('action', { mail: 0.6, words: 0.4 }), about], []).action, 'mail')
})
test('a paragraph is moved at once only where it is clear which, where to, and that nothing else is wanted', () => {
  const asks = (only, which, to) =>
    chosen(
      [
        said('action', 'change', 0.9),
        said('only', 'yes', only),
        said('which', 'p3', which),
        said('to', 'before 1', to),
        said('finished', 'yes', 0.9),
      ],
      [],
    )
  assert.deepEqual([asks(0.9, 0.9, 0.9).part, asks(0.9, 0.9, 0.9).place], ['p3', 1])
  for (const unsure of [asks(0.4, 0.9, 0.9), asks(0.9, 0.4, 0.9), asks(0.9, 0.9, 0.4)]) assert.equal(unsure.place, null)
})
test('in the middle of a sentence it is known that they have not finished', () => {
  assert.equal(chosen([said('action', 'change', 0.9), said('finished', 'yes', 0.2)], []).finished, false)
})
