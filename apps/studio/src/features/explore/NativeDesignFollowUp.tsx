import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type {
  MissionFrame,
  NativeTask,
  NativeStaticDesignFeedbackAddress,
  NativeStaticDesignFeedback,
  NativeStaticDesignRevisionReceipt,
} from '@sophia/contracts'
import type { NativeDesignRevisionScope } from '../../api/native-static-design-revision.ts'
import type { Identity } from '../../app/dev-identity.ts'
import type { HeldAt } from '../../app/held-in-tab.ts'
import type { PageSection } from '../artifacts/page-sections.ts'
import { fencedNow } from '../artifacts/report-read.ts'
import {
  FEEDBACK_LIMIT,
  canSendFeedback,
  feedbackLength,
  feedbackText,
  isFeedbackBlank,
  sameTarget,
  type FeedbackDraftWords,
  type HeldFeedback,
} from './native-design-followup-tab.ts'
import { statusOf, useDesignTasks } from './native-design-progress.ts'
import { useNativeDesignFeedback, type FeedbackSaved } from './useNativeDesignFeedback.ts'
import { followUpAt, useNativeDesignRevision } from './useNativeDesignRevision.ts'

interface Props {
  at: HeldAt
  scope: NativeDesignRevisionScope
  target: Omit<NativeStaticDesignFeedbackAddress, 'sectionId'>
  actorId: string
  identity: Identity
  visible: boolean
  brief: MissionFrame | null
  draft: FeedbackDraftWords & { sectionId: string }
  sections: readonly PageSection[]
  clearDraft: (submitted: HeldFeedback) => void
  viewedVersion: string
}

export function NativeDesignFollowUp(props: Props) {
  const { at, scope, target, visible, draft, clearDraft, sections } = props
  const feedback = useNativeDesignFeedback({ at: followUpAt(at, scope.requestId, 'feedback'), scope, target, visible })
  const [picked, pick] = useState(() => feedback.restored)
  // The server lists the most recently saved feedback first.
  const selected = feedback.items.find((item) => item.id === picked?.id) ?? feedback.items[0]
  const choose = (id: string) => {
    const choice = feedback.choose(id)
    if (choice) pick(choice)
  }
  const saved: FeedbackSaved = (submitted, received) => {
    clearDraft(submitted)
    pick((current) =>
      current?.pendingKey === submitted.key ? current : { id: submitted.pickedFeedbackId ?? received.id },
    )
  }
  if (!visible || feedback.refused) return null
  const valid = sections.some((section) => section.id === draft.sectionId)
  return (
    <div className="native-design-follow-up">
      <SaveFeedback {...{ feedback, valid, target, draft, saved }} />
      {feedback.unkeptChoice && <p role="status">This tab couldn’t keep that feedback choice.</p>}
      <SavedFeedback {...props} items={feedback.items} feedback={selected} choose={choose} />
    </div>
  )
}

type Feedback = ReturnType<typeof useNativeDesignFeedback>

function SaveFeedback({
  feedback,
  valid,
  target,
  draft,
  saved,
}: Pick<Props, 'target' | 'draft'> & {
  feedback: Feedback
  saved: FeedbackSaved
  valid: boolean
}) {
  if (feedback.record.kind === 'blocked') return <p role="status">This tab can’t recover the original feedback.</p>
  if (feedback.record.kind === 'pending') {
    return feedback.sending ? (
      <p role="status">Saving feedback…</p>
    ) : (
      <>
        <p role="status">Not confirmed.</p>
        <button type="button" className="text-button" onClick={() => feedback.retry(saved)}>
          Check original feedback
        </button>
      </>
    )
  }
  if (feedback.list.isError) return <p role="status">Saved feedback is unavailable. Your draft is still here.</p>
  const text = feedbackText(draft.words)
  const length = feedbackLength(text)
  const overLimit = length > FEEDBACK_LIMIT
  const blank = isFeedbackBlank(text)
  return (
    <>
      <p className="muted">{`${length.toLocaleString('en-US')} of ${FEEDBACK_LIMIT.toLocaleString('en-US')} characters for saved feedback.`}</p>
      {overLimit && <p className="muted">Shorten the feedback to save it. Your draft stays here.</p>}
      {blank && draft.words && <p className="muted">Enter a change before saving.</p>}
      {feedback.denied && <p role="status">Feedback couldn’t be saved.</p>}
      <button
        type="button"
        className="pill"
        disabled={!valid || !canSendFeedback(text) || !feedback.list.isSuccess || feedback.list.isFetching}
        onClick={() =>
          feedback.save(
            { target: { ...target, sectionId: draft.sectionId }, text },
            { words: draft.words, ...(draft.editId ? { editId: draft.editId } : {}) },
            saved,
          )
        }
      >
        Save feedback
      </button>
    </>
  )
}

function SavedFeedback(
  props: Props & {
    items: readonly NativeStaticDesignFeedback[]
    feedback: NativeStaticDesignFeedback | undefined
    choose: (id: string) => void
  },
) {
  const { items, sections, feedback, choose } = props
  return (
    <>
      {items.length > 0 && (
        <label className="native-design-select">
          Saved feedback
          <select value={feedback?.id} onChange={(event) => choose(event.target.value)}>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {sections.find((section) => section.id === item.target.sectionId)?.label ?? item.target.sectionId}
                {' · '}
                {item.text.slice(0, 60)}
              </option>
            ))}
          </select>
        </label>
      )}
      {feedback && <p>{feedback.text}</p>}
      <RequestRevision {...props} feedback={feedback} />
    </>
  )
}

function RequestRevision(props: Props & { feedback: NativeStaticDesignFeedback | undefined }) {
  const { at, scope, feedback, brief, visible, target } = props
  const state = useNativeDesignRevision({
    at: followUpAt(at, scope.requestId, 'revision'),
    scope,
    feedback,
    brief,
    visible,
  })
  if (state.record.kind === 'blocked') return <p role="status">This tab can’t recover the original revision request.</p>
  if (state.record.kind === 'pending') {
    const original = state.record.target
    if (!sameTarget(original, { ...target, sectionId: original.sectionId }))
      return <p role="status">The original revision’s target is unavailable.</p>
    return state.sending ? (
      <p role="status">Sending the revision request…</p>
    ) : (
      <>
        <p role="status">Not confirmed.</p>
        <button type="button" className="text-button" onClick={state.retry}>
          Check original revision request
        </button>
      </>
    )
  }
  if (state.record.kind === 'receipt') {
    const receipt = state.receipt
    if (receipt && sameTarget(receipt.target, { ...target, sectionId: receipt.target.sectionId }))
      return <RevisionStatus {...props} receipt={receipt} currentReceipt={state.currentReceipt} forget={state.forget} />
    if (state.read.isError)
      return (
        <button className="text-button" type="button" onClick={() => void state.read.refetch()}>
          Check revision receipt
        </button>
      )
    return <p role="status">Checking the revision receipt…</p>
  }
  if (!feedback) return null
  if (!brief) return <p className="muted">Accept a newer Brief before starting this revision.</p>
  return <RevisionTerms state={state} brief={brief} />
}

type RevisionState = ReturnType<typeof useNativeDesignRevision>

function RevisionTerms({ state, brief }: { state: RevisionState; brief: MissionFrame }) {
  const [checked, check] = useState<string | null>(null)
  const ready = state.requested ? state.ready : null
  return (
    <>
      {state.notice === 'changed' && <p role="status">The revision terms changed. Check them again.</p>}
      {state.notice === 'refused' && <p role="status">The revision request was refused.</p>}
      {ready && (
        <>
          <p>
            Accepted Brief {ready.brief.revision} · {brief.statement}
          </p>
          <p>
            {ready.resource.label} · {ready.resource.payerLabel}
          </p>
          <p>
            {ready.resource.routeId} · {ready.resource.currency} {ready.resource.capUsd} cap
          </p>
          <label className="native-design-confirm">
            <input
              type="checkbox"
              checked={checked === ready.termsId}
              onChange={(event) => check(event.target.checked ? ready.termsId : null)}
            />
            Use these revision terms
          </label>
          <button
            type="button"
            className="pill"
            disabled={checked !== ready.termsId}
            onClick={() => state.start(ready.termsId)}
          >
            Start static revision
          </button>
        </>
      )}
      {state.requested && !ready && !state.quote.isFetching && <p role="status">Revision terms are unavailable.</p>}
      <button
        type="button"
        className="text-button"
        disabled={state.requested && state.quote.isFetching}
        onClick={() => {
          check(null)
          state.check()
        }}
      >
        Check revision terms
      </button>
    </>
  )
}

const settledTask = (task: NativeTask) =>
  task.state === 'failed' || task.state === 'cancelled' || task.state === 'succeeded'

function matchingSettlement(run: ReturnType<typeof useDesignTasks>, actorId: string, artifactId: string): boolean {
  const research = run.research
  if (!research || !settledTask(research.task)) return false
  if (research.task.artifactId && research.task.artifactId !== artifactId) return false
  if (!research.research?.html?.designTaskId) return true
  const child = run.child.detail?.task
  return run.artifactId === artifactId && child?.actorId === actorId && settledTask(child)
}

function RevisionStatus(
  props: Pick<Props, 'at' | 'scope' | 'actorId' | 'identity' | 'visible' | 'target' | 'viewedVersion'> & {
    receipt: NativeStaticDesignRevisionReceipt
    currentReceipt: RevisionState['currentReceipt']
    forget: RevisionState['forget']
  },
) {
  const { at, scope, actorId, identity, visible, target, receipt, viewedVersion, currentReceipt, forget } = props
  const client = useQueryClient()
  const run = useDesignTasks({ at, projectId: scope.projectId, actorId, identity, visible, receipt })
  const version =
    run.design?.state === 'published' && run.artifactId === target.artifactId
      ? run.design.publishedVersionId
      : undefined
  useEffect(() => {
    if (version)
      void client.invalidateQueries({
        queryKey: ['report-versions', target.artifactId, 'native-static-design', at.account],
        exact: true,
      })
  }, [at.account, client, target.artifactId, version])
  if (version) return <p role="status">Revision published. You’re still viewing {viewedVersion}.</p>
  const outcome = statusOf(run)
  const status = run.design?.state === 'published' ? 'The revision result is unavailable.' : outcome.message
  const settled = outcome.clear && matchingSettlement(run, actorId, target.artifactId)
  const canClear = () =>
    settled && run.current() && currentReceipt(receipt) && !fencedNow({ client, artifactId: target.artifactId })
  return (
    <>
      <p role="status">Revision · {status}</p>
      {settled && (
        <button
          className="text-button"
          type="button"
          disabled={!canClear()}
          onClick={() => {
            if (canClear()) forget(receipt)
          }}
        >
          Clear this revision from the workspace
        </button>
      )}
    </>
  )
}
