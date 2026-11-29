import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

// «Ask Sophia in a new conversation» (docs/plans/ask-sophia-served.md) starts one through the served conversations
// (POST /projects/{id}/conversations), so it is offered wherever Conversations is among the project's views: the
// conversations flag, which the vision flag also sets. Read from the source.
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8')

describe('ask Sophia in a new conversation, served', () => {
  it('is offered with saved conversations, not only under the vision flag', () => {
    const go = read('./project-go.tsx')
    assert.match(go, /if \(!go \|\| !CONVERSATIONS\) return null/)
    assert.doesNotMatch(go, /\bVISION\b/)
  })

  it('goes where the conversations flag shows Conversations', () => {
    assert.match(read('../../app/vision.ts'), /export const CONVERSATIONS = VISION \|\| /)
  })
})
