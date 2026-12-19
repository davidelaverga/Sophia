import type { InteractiveWorkPassage, InteractiveWorkQuestion } from '@sophia/contracts'
import {
  keepHeld,
  keepTabDrafts,
  readHeld,
  readTabDrafts,
  retainExactHeld,
  type HeldAt,
} from '../../app/held-in-tab.ts'
import type { Held } from '../conversations/held-write.ts'
import { prop, uuid } from './native-design-tab.ts'

export type Question = InteractiveWorkQuestion & { relatedRunId: string }

export interface Draft {
  relatedRunId: string
  destination: string
  text: string
  passage: InteractiveWorkPassage | null
}

type SavedDraft = Draft & { editId?: string }
type SavedQuestion = Held<Question> & { deliveryId?: string; draftEdit?: string | null }
export type QuestionDelivery = SavedQuestion & { deliveryId: string }

function storedPassage(value: unknown): InteractiveWorkPassage | null | undefined {
  if (value === null) return null
  const messageId = prop(value, 'messageId')
  const sourceId = prop(value, 'sourceId')
  return uuid(messageId) && uuid(sourceId) ? { messageId, sourceId } : undefined
}

export const workPassageKey = (passage: InteractiveWorkPassage | null) =>
  passage ? `${passage.messageId}/${passage.sourceId}` : ''

export function readWorkDraft(at: HeldAt): SavedDraft | null {
  const saved = readTabDrafts(at)
  const relatedRunId = prop(saved, 'relatedRunId')
  const destination = prop(saved, 'destination')
  const text = prop(saved, 'text')
  const editId = prop(saved, 'editId')
  const passage = storedPassage(prop(saved, 'passage') ?? null)
  if (!uuid(relatedRunId) || (destination !== '' && !uuid(destination)) || typeof text !== 'string') return null
  if (passage === undefined) return null
  return { relatedRunId, destination, text, passage, ...(uuid(editId) ? { editId } : {}) }
}

export function keepWorkDraft(at: HeldAt, draft: Draft | null) {
  keepTabDrafts(at, draft && { ...draft, editId: crypto.randomUUID() })
}

export function restoredWorkQuestion(at: HeldAt, manifestSha256: string): SavedQuestion | null {
  const saved = readHeld(at)
  const key = prop(saved, 'key')
  const ask = prop(saved, 'ask')
  const conversationId = prop(ask, 'conversationId')
  const relatedRunId = prop(ask, 'relatedRunId')
  const text = prop(ask, 'text')
  const passage = storedPassage(prop(ask, 'passage'))
  if (!uuid(key) || !uuid(conversationId) || !uuid(relatedRunId) || typeof text !== 'string') return null
  if (prop(ask, 'manifestSha256') !== manifestSha256 || passage === undefined) return null
  const deliveryId = prop(saved, 'deliveryId')
  const draftEdit = prop(saved, 'draftEdit')
  return {
    key,
    ask: { conversationId, manifestSha256, relatedRunId, passage, text },
    sending: false,
    ...(uuid(deliveryId) ? { deliveryId } : {}),
    ...(uuid(draftEdit) || draftEdit === null ? { draftEdit } : {}),
  }
}

function isQuestionDraft(draft: Draft, ask: Question) {
  return (
    draft.destination === ask.conversationId &&
    draft.relatedRunId === ask.relatedRunId &&
    draft.text.trim() === ask.text &&
    workPassageKey(draft.passage) === workPassageKey(ask.passage)
  )
}

function submittedEdit(at: HeldAt, previous: SavedQuestion | null, ask: Question) {
  if (previous?.deliveryId) return previous.draftEdit
  const draft = readWorkDraft(at)
  if (!draft || !isQuestionDraft(draft, ask)) return undefined
  // An older held question can claim only a matching draft from before the tab stored edit identities.
  if (previous && draft.editId) return undefined
  return draft.editId ?? null
}

export function beginWorkQuestion(
  at: HeldAt,
  next: Held<Question>,
  held: Held<Question> | null,
): QuestionDelivery | null {
  const previous = restoredWorkQuestion(at, next.ask.manifestSha256)
  if (previous?.key !== held?.key) return null
  const draftEdit = submittedEdit(at, previous, next.ask)
  const delivery = {
    ...next,
    deliveryId: crypto.randomUUID(),
    ...(draftEdit === undefined ? {} : { draftEdit }),
  }
  if (previous) keepHeld(at, delivery)
  else if (retainExactHeld(at, delivery) !== 'retained') return null
  return ownsWorkQuestion(at, delivery) ? delivery : null
}

export function ownsWorkQuestion(at: HeldAt, delivery: QuestionDelivery) {
  const pending = restoredWorkQuestion(at, delivery.ask.manifestSha256)
  return pending?.key === delivery.key && pending.deliveryId === delivery.deliveryId
}

export function settleWorkQuestion(at: HeldAt, delivery: QuestionDelivery, retryable: boolean) {
  if (!ownsWorkQuestion(at, delivery)) return false
  keepHeld(at, retryable ? { ...delivery, sending: false } : null)
  return retryable || !ownsWorkQuestion(at, delivery)
}

/** Whether the current view can advance without leaving a newer or differently addressed draft behind. */
export function clearSubmittedWorkDraft(at: HeldAt, delivery: QuestionDelivery) {
  const draft = readWorkDraft(at)
  if (!draft) return true
  if (delivery.draftEdit !== (draft.editId ?? null) || !isQuestionDraft(draft, delivery.ask)) return false
  keepWorkDraft(at, null)
  return true
}
