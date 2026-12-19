import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { VerificationAction, VerificationReview } from '../../api/explore-build-handoff.ts'

export interface VerificationDraft {
  target: string
  fields: FormData
  submission?: string
}

export interface VerificationDraftMemory {
  conversation: string
  draft: RefObject<VerificationDraft | null>
}

export function verificationDraftTarget(
  memory: VerificationDraftMemory | undefined,
  review: VerificationReview & { exactSourceEvidence: boolean },
) {
  return memory ? JSON.stringify([memory.conversation, review]) : undefined
}

function restoreFields(form: HTMLFormElement, fields: FormData) {
  for (const [name, value] of fields) {
    const field = form.elements.namedItem(name)
    if (
      typeof value === 'string' &&
      (field instanceof HTMLInputElement || field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement)
    ) {
      field.value = value
    }
  }
}

/** The signed route holds form values in memory while its scope check hides the authorized review. */
export function useVerificationDraft(memory: VerificationDraftMemory | undefined, target: string | undefined) {
  const form = useRef<HTMLFormElement>(null)
  const draft = memory?.draft
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => {
    const kept = draft?.current
    const node = form.current
    if (!draft || !kept || !node) return
    if (kept.target !== target) {
      draft.current = null
      return
    }
    restoreFields(node, kept.fields)
    setReady(node.checkValidity())
  }, [draft, target])

  const edit = (node: HTMLFormElement) => {
    setReady(node.checkValidity())
    if (draft && target) draft.current = { target, fields: new FormData(node) }
  }
  const submitting = (fields: FormData, action: VerificationAction) => {
    if (draft && target) draft.current = { target, fields, submission: JSON.stringify(action) }
  }
  return { form, ready, edit, submitting }
}
