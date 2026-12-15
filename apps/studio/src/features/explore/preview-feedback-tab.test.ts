import assert from 'node:assert/strict'
import { it } from 'node:test'
import {
  decodePreviewDraft,
  decodePreviewFeedback,
  feedbackWordsAllowed,
  remainingPreviewDraft,
  type PendingPreviewFeedback,
} from './preview-feedback-tab.ts'

const original = '9a9ae33f-8158-45e0-8e38-1fa12d4bbdd4'
const later = '91aa22a1-039e-49fd-a292-1370717155c8'
const key = 'ddc9ae22-ed20-4299-9688-8ff3dd8c0114'
const receiptId = '653bcafe-3311-46ae-ba87-e8862eccac82'
const text = ' Finch: keep the original explanation.\nThen hand off. '
const target = {
  scope: 'version' as const,
  viewId: 'a'.repeat(64),
  manifestSha256: 'b'.repeat(64),
  entrySha256: 'c'.repeat(64),
}
const pending: PendingPreviewFeedback = { kind: 'pending', key, editId: original, body: { text, target } }

it('bounds feedback by Unicode characters while retaining the original words and proof for replay', () => {
  for (const words of ['', ' ', '\u00a0', '\t\n', '\u0000A', '\uD800A', '\uDFFFA', '💡'.repeat(1001)])
    assert.equal(feedbackWordsAllowed(words), false)
  for (const words of [text, '💡'.repeat(1000), 'ú', 'x'.repeat(1000)]) assert.equal(feedbackWordsAllowed(words), true)
  assert.deepEqual(decodePreviewFeedback(JSON.parse(JSON.stringify(pending))), pending)
  assert.equal(decodePreviewFeedback({ ...pending, body: { text, target: { ...target, scope: 'section' } } }), null)
  assert.equal(decodePreviewFeedback({ ...pending, body: { text, target: { ...target, viewId: 'unknown' } } }), null)
})

it('restores legacy text over the send limit and acknowledges only the exact submitted edit', () => {
  assert.deepEqual(decodePreviewDraft('x'.repeat(1500)), { words: 'x'.repeat(1500), editId: null })
  const acknowledged = { kind: 'receipt' as const, id: receiptId, editId: original }
  assert.deepEqual(decodePreviewFeedback(acknowledged), acknowledged)
  assert.deepEqual(remainingPreviewDraft({ words: text, editId: original }, pending), { words: text, editId: original })
  assert.deepEqual(remainingPreviewDraft({ words: text, editId: original }, acknowledged), { words: '', editId: null })
  assert.deepEqual(remainingPreviewDraft({ words: text, editId: later }, acknowledged), { words: text, editId: later })
})
