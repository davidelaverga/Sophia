import { ApiError } from '../../api/client.ts'
import type {
  NativeStaticDesignBrief,
  NativeStaticDesignFeedbackAddress,
  NativeStaticDesignFeedbackStart,
  NativeStaticDesignFeedbackTarget,
  NativeStaticDesignRevisionStart,
} from '@sophia/contracts'
import { digest, prop, uuid } from './native-design-tab.ts'

export interface FeedbackDraftWords {
  words: string
  editId?: string
}

export interface HeldFeedback {
  kind: 'pending'
  key: string
  body: NativeStaticDesignFeedbackStart
  draft?: FeedbackDraftWords
  pickedFeedbackId?: string
}

export interface PendingRevision {
  kind: 'pending'
  key: string
  body: NativeStaticDesignRevisionStart
  target: NativeStaticDesignFeedbackTarget
  brief: NativeStaticDesignBrief
}

export type HeldRevision = PendingRevision | { kind: 'receipt'; id: string }

export function designTarget(value: unknown): NativeStaticDesignFeedbackAddress | null {
  const artifactId = prop(value, 'artifactId')
  const versionId = prop(value, 'versionId')
  const sourceDigest = prop(value, 'sourceDigest')
  const sourceSha256 = prop(value, 'sourceSha256')
  const renditionSourceId = prop(value, 'renditionSourceId')
  const renditionSha256 = prop(value, 'renditionSha256')
  const sectionId = prop(value, 'sectionId')
  if (
    !uuid(artifactId) ||
    !uuid(versionId) ||
    !digest(sourceDigest) ||
    !digest(sourceSha256) ||
    !uuid(renditionSourceId) ||
    !digest(renditionSha256) ||
    typeof sectionId !== 'string' ||
    !/^[a-z][a-z0-9-]{0,63}$/u.test(sectionId)
  )
    return null
  return { artifactId, versionId, sourceDigest, sourceSha256, renditionSourceId, renditionSha256, sectionId }
}

export function sameTarget(a: NativeStaticDesignFeedbackAddress, b: NativeStaticDesignFeedbackAddress): boolean {
  return (
    a.artifactId === b.artifactId &&
    a.versionId === b.versionId &&
    a.sourceDigest === b.sourceDigest &&
    a.sourceSha256 === b.sourceSha256 &&
    a.renditionSourceId === b.renditionSourceId &&
    a.renditionSha256 === b.renditionSha256 &&
    a.sectionId === b.sectionId
  )
}

export const FEEDBACK_LIMIT = 1000

/** A79 trims these ASCII characters and counts Unicode code points in the submitted text. */
export function feedbackText(words: string): string {
  return words.replace(/^[ \t\n\r\f]+|[ \t\n\r\f]+$/gu, '')
}

export const feedbackLength = (text: string) => Array.from(text).length

// The wire limit applies before PostgreSQL trims. Keep the original payload for retries.
export function canonicalFeedbackBody(text: string): string | null {
  const canonical = feedbackText(text)
  return canonical.length > 0 && feedbackLength(text) <= FEEDBACK_LIMIT ? canonical : null
}

// New drafts need visible content. Held requests must still be able to recover anything A79 accepted.
export const isFeedbackBlank = (text: string) => /^[\p{White_Space}\uFEFF]*$/u.test(text)

export const canSendFeedback = (text: string) => canonicalFeedbackBody(text) !== null && !isFeedbackBlank(text)

function submittedDraft(value: unknown, text: string): FeedbackDraftWords | null {
  const words = prop(value, 'words')
  const editId = prop(value, 'editId')
  if (typeof words !== 'string' || words.length > 2000) return null
  if (feedbackText(words) !== text && words.trim() !== text) return null
  if (editId === undefined) return { words }
  return uuid(editId) ? { words, editId } : null
}

export function feedbackTab(value: unknown): HeldFeedback | null {
  const key = prop(value, 'key')
  const body = prop(value, 'body')
  const target = designTarget(prop(body, 'target'))
  const text = prop(body, 'text')
  if (prop(value, 'kind') !== 'pending' || !uuid(key) || !target || typeof text !== 'string') return null
  const canonical = canonicalFeedbackBody(text)
  if (canonical === null) return null
  const draft = submittedDraft(prop(value, 'draft'), canonical)
  const pickedFeedbackId = prop(value, 'pickedFeedbackId')
  return {
    kind: 'pending',
    key,
    body: { target, text },
    ...(draft ? { draft } : {}),
    ...(uuid(pickedFeedbackId) ? { pickedFeedbackId } : {}),
  }
}

function boundBrief(value: unknown): NativeStaticDesignBrief | null {
  const revision = prop(value, 'revision')
  const decisionId = prop(value, 'decisionId')
  const sourceId = prop(value, 'sourceId')
  const sha256 = prop(value, 'sha256')
  return typeof revision === 'number' &&
    Number.isSafeInteger(revision) &&
    revision > 0 &&
    uuid(decisionId) &&
    uuid(sourceId) &&
    digest(sha256)
    ? { revision, decisionId, sourceId, sha256 }
    : null
}

function pendingRevision(value: unknown): PendingRevision | null {
  const key = prop(value, 'key')
  const body = prop(value, 'body')
  const feedbackId = prop(body, 'feedbackId')
  const grantId = prop(body, 'grantId')
  const termsId = prop(body, 'termsId')
  const brief = boundBrief(prop(value, 'brief'))
  const raw = prop(value, 'target')
  const target = designTarget(raw)
  const sectionSha256 = prop(raw, 'sectionSha256')
  if (
    !uuid(key) ||
    !uuid(feedbackId) ||
    !uuid(grantId) ||
    !digest(termsId) ||
    !brief ||
    !target ||
    !digest(sectionSha256)
  )
    return null
  if (prop(body, 'briefRevision') !== brief.revision || prop(body, 'decisionId') !== brief.decisionId) return null
  return {
    kind: 'pending',
    key,
    body: { feedbackId, briefRevision: brief.revision, decisionId: brief.decisionId, grantId, termsId },
    target: { ...target, sectionSha256 },
    brief,
  }
}

export function revisionTab(value: unknown): HeldRevision | null {
  if (prop(value, 'kind') === 'pending') return pendingRevision(value)
  const id = prop(value, 'id')
  return prop(value, 'kind') === 'receipt' && uuid(id) ? { kind: 'receipt', id } : null
}

/** A refusal of a fresh command can release its key. A failed replay can still hide an earlier acceptance. */
export function freshRefusal(error: unknown, replay: boolean): boolean {
  return error instanceof ApiError && !replay && error.retry !== 'same_admission_key' && error.status < 500
}
