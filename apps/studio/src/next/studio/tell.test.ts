import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tellHeld, type Busy } from './tell.ts'

const QUIET: Busy = { saving: false, unanswered: false, asking: false, unpinned: false, live: false, proposed: false }

test('with nothing under way on Build, the words may go to the chat', () => {
  assert.equal(tellHeld(QUIET), null)
})

test('each thing a page load would lose holds the words back, and says which', () => {
  assert.match(tellHeld({ ...QUIET, saving: true }) ?? '', /being saved/)
  assert.match(tellHeld({ ...QUIET, unanswered: true }) ?? '', /no reply/)
  assert.match(tellHeld({ ...QUIET, asking: true }) ?? '', /new version is being asked for/)
  assert.match(tellHeld({ ...QUIET, unpinned: true }) ?? '', /not pinned yet/)
  assert.match(tellHeld({ ...QUIET, live: true }) ?? '', /would end it/)
  assert.match(tellHeld({ ...QUIET, proposed: true }) ?? '', /proposed pin is waiting/)
})

test('a save in flight is named before anything else: it is the one that cannot be had back', () => {
  assert.match(tellHeld({ ...QUIET, saving: true, live: true, unpinned: true }) ?? '', /being saved/)
})
