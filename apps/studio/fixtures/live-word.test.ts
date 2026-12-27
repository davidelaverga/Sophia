import assert from 'node:assert/strict'
import { test } from 'node:test'
import { promiseIn } from './live-word.ts'

test('what she says she will do is heard as a promise', () => {
  for (const [says, is] of [
    ['That sounds reasonable. I’ll check the event details.', 'I’ll check the event details.'],
    ["I'll look into some details of the event.", "I'll look into some details of the event."],
    ['Okay, I’ll use the one in Savona for the lunch stop.', 'Okay, I’ll use the one in Savona for the lunch stop.'],
    ['You’re right, it isn’t shown there yet. I’ll add it to the trip.', 'I’ll add it to the trip.'],
    ['Three options. I’m still checking which one best fits 2:30.', 'I’m still checking which one best fits 2:30.'],
    ['Let me see what there is.', 'Let me see what there is.'],
    ['I’m going to pull up the menu.', 'I’m going to pull up the menu.'],
    ['Sure, I’m looking for it now.', 'Sure, I’m looking for it now.'],
    [
      'Right, sorry—I’m working out whether it falls in that window.',
      'Right, sorry—I’m working out whether it falls in that window.',
    ],
    [
      'Not yet—I’m still trying to pin down the route timing.',
      'Not yet—I’m still trying to pin down the route timing.',
    ],
    ['I’ll figure out when you’d be there.', 'I’ll figure out when you’d be there.'],
  ] as const)
    assert.equal(promiseIn(says), is)
})
test('an offer, a remark, or what she did is none', () => {
  for (const says of [
    'Shall I look for a place on the way?',
    'Should I add it there?',
    'I’ll let you think about it.',
    'I’ll get it ready once you tell me the hour.',
    'The lunch is in the plan at 14:30.',
    'I looked it up: it opens at nine.',
    'I’m glad you like it.',
    'I’m listening.',
    '',
  ])
    assert.equal(promiseIn(says), null, says)
})
