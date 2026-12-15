// A save keeps the exact submitted text and proof. Its receipt retains only the local edit identity.
import type { ManagedExploreFeedbackRequest } from '@sophia/contracts'
import { PREVIEW_FEEDBACK_LIMIT } from '../../app/preview-feedback-draft.ts'
import { digest, prop, uuid } from './native-design-tab.ts'

export const SUBMITTED_FEEDBACK_LIMIT = 1000

export interface PreviewDraft {
  words: string
  editId: string | null
}

export interface PendingPreviewFeedback {
  kind: 'pending'
  key: string
  editId: string
  body: ManagedExploreFeedbackRequest
}

export type PreviewFeedbackRecord = PendingPreviewFeedback | { kind: 'receipt'; id: string; editId: string }

export function feedbackWordsAllowed(words: string): boolean {
  return (
    /\S/u.test(words) &&
    !words.includes('\0') &&
    !/[\uD800-\uDFFF]/u.test(words) &&
    Array.from(words).length <= SUBMITTED_FEEDBACK_LIMIT
  )
}

export function decodePreviewDraft(value: unknown): PreviewDraft {
  // #637 kept plain strings under this exact address. Retain even existing drafts above the save limit.
  if (typeof value === 'string' && value.length <= PREVIEW_FEEDBACK_LIMIT) return { words: value, editId: null }
  const words = prop(value, 'words')
  const editId = prop(value, 'editId')
  return typeof words === 'string' && words.length <= PREVIEW_FEEDBACK_LIMIT && uuid(editId)
    ? { words, editId }
    : { words: '', editId: null }
}

function decodeRequest(value: unknown): ManagedExploreFeedbackRequest | null {
  const text = prop(value, 'text')
  const target = prop(value, 'target')
  const viewId = prop(target, 'viewId')
  const manifestSha256 = prop(target, 'manifestSha256')
  const entrySha256 = prop(target, 'entrySha256')
  return typeof text === 'string' &&
    feedbackWordsAllowed(text) &&
    prop(target, 'scope') === 'version' &&
    digest(viewId) &&
    digest(manifestSha256) &&
    digest(entrySha256)
    ? { text, target: { scope: 'version', viewId, manifestSha256, entrySha256 } }
    : null
}

export function decodePreviewFeedback(value: unknown): PreviewFeedbackRecord | null {
  const kind = prop(value, 'kind')
  const editId = prop(value, 'editId')
  if (!uuid(editId)) return null
  if (kind === 'receipt') {
    const id = prop(value, 'id')
    return uuid(id) ? { kind, id, editId } : null
  }
  if (kind !== 'pending') return null
  const key = prop(value, 'key')
  const body = decodeRequest(prop(value, 'body'))
  return uuid(key) && body ? { kind, key, editId, body } : null
}

export function remainingPreviewDraft(
  draft: PreviewDraft | null,
  record: PreviewFeedbackRecord | { kind: string },
): PreviewDraft | null {
  return draft && record.kind === 'receipt' && 'editId' in record && draft.editId === record.editId
    ? { words: '', editId: null }
    : draft
}
