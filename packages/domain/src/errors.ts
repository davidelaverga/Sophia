// Error classes from architecture 12 §10. The API maps them to HTTP; the retry disposition
// tells the client what is safe after the failure.
import type { Error as ApiError } from '@sophia/contracts'

export type ErrorCode =
  | 'actor_context_required'
  | 'forbidden'
  | 'invalid_request'
  | 'not_found'
  | 'stale_revision'
  | 'request_erased'
  | 'notes_full'
  | 'carried_full'
  | 'invalid_state'
  | 'idempotency_conflict'
  | 'native_design_terms_changed'
  | 'source_ineligible'
  | 'projection_unavailable'
  | 'outcome_unknown'
  | 'unavailable'
  | 'runtime_capability_required'
  | 'media_capability_required'
  | 'native_capability_unavailable'
  | 'note_policy_denied'
  | 'confirmation_required'
  | 'native_task_retired'
  | 'evidence_route_retired'
  | 'research_gate_closed'
  | 'research_limit_reached'
  | 'coordination_capability_required'
  | 'coordination_closed'
  | 'conversations_closed'
  | 'html_unavailable'
  | 'runner_admission_disabled'
  | 'runner_unqualified'
  | 'runner_operation_unsupported'
  | 'contribution_unavailable'

export type Retry = ApiError['retry']

const DISPOSITION: Record<ErrorCode, { status: number; retry: Retry }> = {
  actor_context_required: { status: 401, retry: 'reauthorize' },
  forbidden: { status: 403, retry: 'never' },
  source_ineligible: { status: 403, retry: 'never' },
  invalid_request: { status: 422, retry: 'never' },
  not_found: { status: 422, retry: 'never' },
  stale_revision: { status: 409, retry: 'never' },
  // A retry of a personal write the person has since erased (PS-01): it must never write again, under any key.
  request_erased: { status: 409, retry: 'never' },
  // A personal space keeps at most 2000 notes, and one person carries at most 2000 (PS-01): forget or take back first.
  notes_full: { status: 409, retry: 'never' },
  carried_full: { status: 409, retry: 'never' },
  invalid_state: { status: 409, retry: 'never' },
  idempotency_conflict: { status: 409, retry: 'never' },
  native_design_terms_changed: { status: 409, retry: 'never' },
  // A projection this build cannot render yet: fail loudly rather than return a false empty list.
  projection_unavailable: { status: 503, retry: 'never' },
  // The write may or may not have committed: retry with the SAME Idempotency-Key.
  outcome_unknown: { status: 503, retry: 'same_admission_key' },
  unavailable: { status: 503, retry: 'safe_read' },
  // A /v1/runtime/* call without a recognized runtime capability (A04). Never a member identity.
  runtime_capability_required: { status: 401, retry: 'reauthorize' },
  // A /v1/media/* call without the media bridge's capability (A06). Never a member identity.
  media_capability_required: { status: 401, retry: 'reauthorize' },
  // The project has no registered native runtime to run the work on: admitting it would only fail later.
  native_capability_unavailable: { status: 503, retry: 'never' },
  // Voice note capture is off for the project, or the speaker has not agreed to notes from their turns (SMC-M01).
  note_policy_denied: { status: 403, retry: 'never' },
  // A voice decision that cannot be bound to the proposal put to this speaker: put it to them again (SMC-M01).
  confirmation_required: { status: 409, retry: 'never' },
  // New brief admission is retired (SMC-M01); existing briefs stay readable and controllable.
  native_task_retired: { status: 410, retry: 'never' },
  // The bridge's own receipt numbering is retired (Codex P1 r4232908444): the service numbers each write (0087).
  evidence_route_retired: { status: 410, retry: 'never' },
  // The project has no research grant, or its gate is closed: no research is admitted and nothing is spent (SMC-M03).
  research_gate_closed: { status: 403, retry: 'never' },
  // A research call would pass its allowance, the grant's total or the source policy's limit (SMC-M03).
  research_limit_reached: { status: 409, retry: 'never' },
  // A /v1/coordination/* call without a recognized Paperclip adapter credential (A13). Never a member identity.
  coordination_capability_required: { status: 401, retry: 'reauthorize' },
  // Source review is not enabled for the project (no coordination grant, a closed one, or no spend authority, WBC-02).
  coordination_closed: { status: 403, retry: 'never' },
  // The project's conversations are not turned on, or are read-only now: no new text is kept (CON-01, 0063).
  conversations_closed: { status: 403, retry: 'never' },
  // HTML was asked for while no designer or capture renderer is ready: nothing is admitted; Markdown is offered (SDD-01).
  html_unavailable: { status: 503, retry: 'never' },
  // Owner-runner admissions are off on this API (SOPHIA_OWNER_RUNNERS is read): reads stay, nothing is admitted (A47).
  runner_admission_disabled: { status: 403, retry: 'never' },
  // The owner's native route has no current qualification for this operation: refused before any write (A47, 0092).
  runner_unqualified: { status: 403, retry: 'never' },
  // Hold, Resume, permission approval and question answers have no qualified native mapping: never emulated (A47).
  runner_operation_unsupported: { status: 422, retry: 'never' },
  // A member's API contribution cannot fund this now: paused, expired, admin-disabled, unqualified, busy or another
  // reason the message names. Nothing was admitted and no other payer was used; retry only after it changes (0094).
  contribution_unavailable: { status: 409, retry: 'never' },
}

export class DomainError extends Error {
  readonly code: ErrorCode
  readonly status: number
  readonly retry: Retry

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'DomainError'
    this.code = code
    this.status = DISPOSITION[code].status
    this.retry = DISPOSITION[code].retry
  }
}
