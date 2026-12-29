import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildsFrom, isBuildSaid } from './live-build-said.ts'

test('“build it” is that and no more', () => {
  for (const one of [
    'Build it',
    'ok, build it please',
    'Yes! Go ahead',
    'make it',
    'Let’s build this now',
    'can you build the prototype?',
    'constrúyelo',
    'Vale, hazlo ya',
  ])
    assert.equal(isBuildSaid(one), true, one)
  for (const one of [
    'Build the second one',
    'Make it bigger',
    'make it darker and build it',
    'Build me a timer',
    'How would you build it?',
    'don’t build it',
    'yes',
  ])
    assert.equal(isBuildSaid(one), false, one)
})
test('it is the one they took, or the only one', () => {
  const one = { picture64: 'x' }
  assert.equal(buildsFrom({ state: 'pick', picked: null, directions: [one] }), 0)
  assert.equal(buildsFrom({ state: 'pick', picked: null, directions: [one, one, one] }), null)
  assert.equal(buildsFrom({ state: 'pick', picked: 2, directions: [one, one, one] }), 2)
  assert.equal(buildsFrom({ state: 'painting', picked: null, directions: [one] }), null)
})
