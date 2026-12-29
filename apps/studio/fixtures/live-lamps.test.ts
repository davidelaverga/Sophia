import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lightAsked } from './live-lamps-said.ts'

describe('the light, by its own words', () => {
  it('goes out, or on, where that is all that was asked', () => {
    for (const says of [
      'Good night',
      'good night, Sophia.',
      'Turn off the lights please',
      'Lights out!',
      'make it dark',
    ])
      assert.equal(lightAsked(says), 'dark', says)
    for (const says of ['Good morning, Sophia', 'turn on the light', 'Lights on', 'switch to light mode'])
      assert.equal(lightAsked(says), 'light', says)
  })
  it('stays as it is where they only talk of it', () => {
    for (const says of [
      'I said good night to my mother',
      'Write a good night story',
      'Is the light off in the hall?',
      'A dark red picture',
    ])
      assert.equal(lightAsked(says), null, says)
  })
})
