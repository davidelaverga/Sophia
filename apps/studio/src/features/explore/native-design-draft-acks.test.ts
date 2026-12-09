import assert from 'node:assert/strict'
import { it } from 'node:test'
import { draftsKey, type HeldAt } from '../../app/held-in-tab.ts'
import { acknowledgeDraft, observeDraftAcknowledgment } from './native-design-draft-acks.ts'
import {
  canonicalFeedbackBody,
  feedbackLength,
  feedbackTab,
  feedbackText,
  isFeedbackBlank,
  type HeldFeedback,
} from './native-design-followup-tab.ts'

const scope = (account: string, project: string, actor: string, version: string): HeldAt => ({
  account,
  part: 'native-static-design',
  project: JSON.stringify([[project, actor, 'admission', 'artifact', 'version'], version, 'rendition', 'feedback']),
})

it('delivers an acknowledgment only to the mounted original draft scope', () => {
  const relevant = scope('account', 'project', 'actor', 'B1')
  const unrelated = [
    scope('another account', 'project', 'actor', 'B1'),
    scope('account', 'another project', 'actor', 'B1'),
    scope('account', 'project', 'another actor', 'B1'),
    scope('account', 'project', 'actor', 'B2'),
  ]
  const pending: HeldFeedback = {
    kind: 'pending',
    key: 'original-key',
    draft: { words: 'old text', editId: 'earlier edit' },
    body: {
      text: 'old text',
      target: {
        artifactId: 'artifact',
        versionId: 'B1',
        sourceDigest: 'digest',
        sourceSha256: 'source',
        renditionSourceId: 'rendition-id',
        renditionSha256: 'rendition',
        sectionId: 'earlier section',
      },
    },
  }
  const exact: HeldFeedback[] = []
  const other: HeldFeedback[] = []
  const stops = unrelated.map((at) => observeDraftAcknowledgment(draftsKey(at), (value) => other.push(value)))
  const original = observeDraftAcknowledgment(draftsKey(relevant), (value) => other.push(value))
  original()
  const back = observeDraftAcknowledgment(draftsKey(relevant), (value) => exact.push(value))
  try {
    acknowledgeDraft(draftsKey(relevant), pending)
    assert.deepEqual(exact, [pending])
    assert.deepEqual(other, [])
  } finally {
    back()
    for (const stop of stops) stop()
  }
})

it('matches A79 whitespace and length counting for astral and combining characters', () => {
  const normalized = feedbackText(' \t\r\n\f😀e\u0301\u00a0 ')
  assert.equal(normalized, '😀e\u0301\u00a0')
  assert.equal(feedbackLength(normalized), 4)
  assert.equal(feedbackLength('😀'.repeat(1000)), 1000)
})

it('validates the wire limit before trimming and recovers Unicode whitespace accepted by A79', () => {
  for (const emptyBody of ['', ' ', '\t', '\n', '\r\f', ' \t\n ']) {
    assert.equal(canonicalFeedbackBody(emptyBody), null)
    assert.equal(isFeedbackBlank(emptyBody), true)
  }
  for (const unicodeSpace of ['\u00a0', '\u0085', '\u2003', '\u202f']) {
    assert.equal(canonicalFeedbackBody(` \t${unicodeSpace}\n`), unicodeSpace)
    assert.equal(isFeedbackBlank(unicodeSpace), true)
  }
  const astral = '😀'.repeat(1000)
  assert.equal(isFeedbackBlank(astral), false)
  assert.equal(canonicalFeedbackBody(astral), astral)
  assert.equal(canonicalFeedbackBody(`${astral}😀`), null)
  assert.equal(canonicalFeedbackBody(` ${astral}`), null)

  const id = '10000000-0000-4000-8000-000000000001'
  const hash = 'a'.repeat(64)
  for (const text of ['\u00a0', ' \t\u00a0\n', astral]) {
    const original: HeldFeedback = {
      kind: 'pending',
      key: id,
      body: {
        text,
        target: {
          artifactId: id,
          versionId: id,
          sourceDigest: hash,
          sourceSha256: hash,
          renditionSourceId: id,
          renditionSha256: hash,
          sectionId: 'earlier-section',
        },
      },
    }
    assert.deepEqual(feedbackTab(original), original)
    const withDraft: HeldFeedback = { ...original, draft: { words: text, editId: id } }
    assert.deepEqual(feedbackTab(withDraft), withDraft)
  }
})

it('retains a valid pending feedback choice as local metadata while preserving the original wire body', () => {
  const id = '10000000-0000-4000-8000-000000000001'
  const chosen = '10000000-0000-4000-8000-000000000002'
  const hash = 'a'.repeat(64)
  const original: HeldFeedback = {
    kind: 'pending',
    key: id,
    body: {
      text: 'Keep the earlier vessel instruction.',
      target: {
        artifactId: id,
        versionId: id,
        sourceDigest: hash,
        sourceSha256: hash,
        renditionSourceId: id,
        renditionSha256: hash,
        sectionId: 'earlier-section',
      },
    },
  }
  assert.deepEqual(feedbackTab({ ...original, pickedFeedbackId: chosen }), { ...original, pickedFeedbackId: chosen })
  assert.deepEqual(feedbackTab({ ...original, pickedFeedbackId: 'unreadable choice' }), original)
})
